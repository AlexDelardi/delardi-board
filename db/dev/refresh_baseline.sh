#!/usr/bin/env bash
# Makes a fresh baseline from the local test database, in one command:  db/dev/refresh_baseline.sh   (as root)
#
# The baseline is two files. db/schema.sql is the structure of schema public as it is now, with its rights.
# db/dev/baseline_rows.sql holds the rows a freshly built local database has (settings, the list of tools and the
# like; all of them come from migrations in this repository, none from production). db/dev/local_db.sh builds the
# local database from these two files and then applies only the migrations in db/migrations/.
#
# What this script does, in order:
#   0. refuses if git shows any change under db/ or qa/ that is not committed (the baseline is made from what is
#      committed, and the undo below would throw such work away), or if an archived migration is not as
#      db/migrations/archive/MANIFEST records it;
#   1. refuses if a migration in db/migrations/ is not named in qa/applied-migrations.txt: the baseline must
#      never run ahead of production. And refuses unless the row production itself gave to db/checks/drift.sql,
#      saved with the day it was read in db/checks/drift.production, equals the line in db/checks/drift.expected.
#      The script does not read production: that saved row is all it knows of it;
#   2. rebuilds the local database (so it is exactly "just started", whatever was run on it before) and refuses
#      unless qa/drift.sh --expect db/checks/drift.expected says equal;
#   3. writes db/schema.sql and db/dev/baseline_rows.sql from that database;
#   4. moves every migration in db/migrations/ to db/migrations/archive/ (git mv), names the last one in
#      db/schema.version, takes the moved names off qa/applied-migrations.txt (an archived migration is
#      applied by definition), and writes db/migrations/archive/MANIFEST: one line per archived migration, its
#      sha256 and its name. Only this script writes that file; qa/test_public_check.py fails when an archived
#      migration is no longer what the line says;
#   5. rebuilds the local database from the new files alone and checks that nothing was lost: the drift line is
#      still equal, and the structure and the rows, dumped again, are the same text as before, byte for byte.
# Run twice in a row it changes nothing the second time. It commits nothing: look at git status, then commit.
# If step 5 fails the new files are left for you to look at; "git restore --staged --worktree db qa" undoes it.
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
# shellcheck source=db/dev/env.sh
. "$ROOT/db/dev/env.sh"
cd "$ROOT"

if [ "$(id -u)" -ne 0 ]; then
  echo "run as root (it rebuilds the local database, see db/dev/local_db.sh)" >&2
  exit 2
fi
if [ $# -ne 0 ]; then echo "usage: $0   (no arguments)" >&2; exit 2; fi

work="$(mktemp -d)"; trap 'rm -rf "$work"' EXIT
SCRATCH=baseline_scratch
DUMP=("$PGBIN/pg_dump" -h "$PGDIR" -p "$PGPORT" -U postgres --no-owner -N extensions)

# pg_dump's text without what differs from one run or one machine to the next: the two \restrict lines (a random
# key each time; psql does not need them here) and the two lines that name the PostgreSQL version.
steady() {
  sed -e '/^\\restrict /d' -e '/^\\unrestrict /d' -e '/^-- Dumped from database version /d' -e '/^-- Dumped by pg_dump version /d'
}

# The structure: everything in the database except the schema "extensions" (db/dev/local_db.sh makes that one, as
# Supabase does). Owners are left out, since everything belongs to postgres, who also loads the file; the drift
# check would name an object with another owner. Rights and default rights are in.
dump_schema() {
  "${DUMP[@]}" -d postgres --schema-only 2>"$work/dump.err" | steady
}

# The rows: every table's rows as INSERT lines, and every sequence's position. To give the rows a fixed order, a
# copy of the database is made, each table in it is rewritten in the order of its primary key, and the copy is
# dumped. Triggers are off while the file loads, so a row is stored as it is written and nothing else is touched.
dump_rows() {
  # Every step must work: a failed one would leave a file with rows missing, so the function stops at the first.
  PGOPTIONS="-c client_min_messages=warning" "${PSQL_CMD[@]}" -v ON_ERROR_STOP=1 -q -c "drop database if exists $SCRATCH" -c "create database $SCRATCH template postgres" >/dev/null || return 1
  psql -h "$PGDIR" -p "$PGPORT" -U postgres -d "$SCRATCH" -X -v ON_ERROR_STOP=1 -q -At >/dev/null <<'SQL' || return 1
select format('cluster %s using %I', i.indrelid::regclass, c.relname)
  from pg_catalog.pg_index i
  join pg_catalog.pg_class c on c.oid = i.indexrelid
  join pg_catalog.pg_class t on t.oid = i.indrelid
 where i.indisprimary and t.relnamespace = 'public'::regnamespace and t.relkind = 'r'
 order by 1
\gexec
SQL
  # pg_dump warns about foreign keys that point at each other; with triggers off the order does not matter
  "${DUMP[@]}" -d "$SCRATCH" --data-only --column-inserts --disable-triggers 2>"$work/dump.err" | steady || return 1
  "${PSQL_CMD[@]}" -v ON_ERROR_STOP=1 -q -c "drop database $SCRATCH" >/dev/null || return 1
}

# The same without the tables that have no rows: a block of exactly this shape, with nothing between the two
# ALTER TABLE lines, is left out. Every sequence keeps its line.
without_empty_tables() {
  perl -0pe 's/--\n-- Data for Name: [^\n]*\n--\n\nALTER TABLE [^\n]* DISABLE TRIGGER ALL;\n\n\n\nALTER TABLE [^\n]* ENABLE TRIGGER ALL;\n\n//g'
}

rebuild() {
  (db/dev/local_db.sh stop; db/dev/local_db.sh start) >"$work/db.log" 2>&1 \
    || { echo "refresh_baseline: the local database does not build:" >&2; tail -15 "$work/db.log" >&2; exit 1; }
}

# The lines db/migrations/archive/MANIFEST must hold for the archive as it is: "sha256  name", sorted by name.
MANIFEST=db/migrations/archive/MANIFEST
manifest_now() { (cd db/migrations/archive && sha256sum -- *.sql); }

# ---------------------------------------------------------------- 0. nothing uncommitted, the archive untouched
if ! git rev-parse --is-inside-work-tree >/dev/null 2>&1; then
  echo "refresh_baseline: this is not a git checkout; the script moves files with git and its undo is a git command. Nothing was changed" >&2
  exit 1
fi
uncommitted="$(git status --porcelain -- db qa)"
if [ -n "$uncommitted" ]; then
  echo "refresh_baseline: there are changes under db/ or qa/ that are not committed:" >&2
  sed 's/^/  /' <<<"$uncommitted" >&2
  echo "The baseline must be made from committed files only, and undoing a failed refresh (git restore) would" >&2
  echo "throw such work away. Commit or remove them, then run again; nothing was changed" >&2
  exit 1
fi
if [ ! -f "$MANIFEST" ] || [ "$(manifest_now)" != "$(cat "$MANIFEST")" ]; then
  echo "refresh_baseline: db/migrations/archive/ is not what $MANIFEST records (a file added, removed or" >&2
  echo "edited by hand; an archived migration is never edited). Nothing was changed. The lines that differ:" >&2
  diff <(cat "$MANIFEST" 2>/dev/null) <(manifest_now) | grep '^[<>]' | head -10 >&2
  exit 1
fi

# ---------------------------------------------------------------- 1. only migrations production already has
# A line of qa/applied-migrations.txt that starts with # is a comment.
missing=""
shopt -s nullglob
new_migrations=(db/migrations/*.sql)
shopt -u nullglob
for f in "${new_migrations[@]}"; do
  grep -qxF -- "$(basename "$f")" qa/applied-migrations.txt || missing="$missing $(basename "$f")"
done
if [ -n "$missing" ]; then
  echo "refresh_baseline: not named in qa/applied-migrations.txt, so not applied to production yet:$missing" >&2
  echo "the baseline must not run ahead of production; nothing was changed" >&2
  exit 1
fi

# Production's own row. It is saved by hand after db/checks/drift.sql was run on production, with the day it was
# read in a line "# read: YYYY-MM-DD". It must equal the line the repository expects.
data_line() { grep -v -e '^#' -e '^[[:space:]]*$' "$1" | head -1; }
PRODUCTION=db/checks/drift.production
if [ ! -f "$PRODUCTION" ]; then
  echo "refresh_baseline: $PRODUCTION is missing: run db/checks/drift.sql on production and save its row there with a line '# read: YYYY-MM-DD'; nothing was changed" >&2
  exit 1
fi
read_on="$(sed -nE 's/^# read: ([0-9]{4}-[0-9]{2}-[0-9]{2})[[:space:]]*$/\1/p' "$PRODUCTION" | tail -1)"
if [ -z "$read_on" ]; then
  echo "refresh_baseline: $PRODUCTION has no line '# read: YYYY-MM-DD' saying when production was read; nothing was changed" >&2
  exit 1
fi
if [ -z "$(data_line "$PRODUCTION")" ] || [ "$(data_line "$PRODUCTION")" != "$(data_line db/checks/drift.expected)" ]; then
  echo "refresh_baseline: production's row (read $read_on) is not the line the repository expects; nothing was changed" >&2
  echo "  $PRODUCTION:" >&2
  echo "    $(data_line "$PRODUCTION")" >&2
  echo "  db/checks/drift.expected:" >&2
  echo "    $(data_line db/checks/drift.expected)" >&2
  echo "  If production was changed since $read_on, run db/checks/drift.sql there again and save the new row and date." >&2
  exit 1
fi

# ---------------------------------------------------------------- 2. a just-started database, equal to the saved line
rebuild
if ! qa/drift.sh --expect db/checks/drift.expected >"$work/drift.log" 2>&1; then
  echo "refresh_baseline: the local database is not equal to db/checks/drift.expected; nothing was changed" >&2
  cat "$work/drift.log" >&2
  exit 1
fi

# ---------------------------------------------------------------- 3. the two files
dump_schema > "$work/schema.raw" || { echo "refresh_baseline: pg_dump failed: $(cat "$work/dump.err")" >&2; exit 1; }
dump_rows > "$work/rows.raw" || { echo "refresh_baseline: the rows could not be dumped (a step of dump_rows failed): $(cat "$work/dump.err" 2>/dev/null)" >&2; exit 1; }
if grep -q '^\\' "$work/schema.raw" "$work/rows.raw"; then
  echo "refresh_baseline: the dump holds a psql command (a line starting with a backslash) this script does not know; nothing was changed" >&2
  exit 1
fi

{
  cat <<HEAD
-- The structure of the database (schema public) as it is now: tables, views, functions, sequences, triggers,
-- indexes, and who may use what. Written by db/dev/refresh_baseline.sh from the local test database. What was
-- checked when it was written: the fingerprint line of that database (qa/drift.sh) equalled
-- db/checks/drift.expected, and that line equalled the row production gave to db/checks/drift.sql when it was
-- last read, on $read_on (db/checks/drift.production). Production itself was not read by the script.
-- Do not edit by hand: a change is a migration in db/migrations/, and a function's text is changed in its file
-- in db/functions/ (db/README.md).
-- The schema "extensions" with pg_trgm, and the roles named here, must exist before this file is loaded
-- (db/dev/local_db.sh makes them).

HEAD
  cat "$work/schema.raw"
} > "$work/schema.sql"
{
  cat <<'HEAD'
-- The rows a freshly built local test database holds, before any test runs: settings, the list of tools, the
-- task scopes, the training set, one made-up person and the one store. Every row comes from a migration in this
-- repository (db/migrations/archive/) or from the old test seed; none is copied from production.
-- Written by db/dev/refresh_baseline.sh. Do not edit by hand: a new row is added by a migration in db/migrations/.
-- Tables without rows are left out; every sequence has its line.

HEAD
  without_empty_tables < "$work/rows.raw"
} > "$work/baseline_rows.sql"

cp "$work/schema.sql" db/schema.sql
cp "$work/baseline_rows.sql" db/dev/baseline_rows.sql

# ---------------------------------------------------------------- 4. the migrations the baseline now contains
mkdir -p db/migrations/archive
last=""
for f in "${new_migrations[@]}"; do
  name="$(basename "$f")"
  if [ -e "db/migrations/archive/$name" ]; then echo "refresh_baseline: db/migrations/archive/$name exists already" >&2; exit 1; fi
  # git mv only: a plain move would lose the file's history, and a failure here means something is not as step 0 saw it
  if ! git mv "$f" "db/migrations/archive/$name"; then
    echo "refresh_baseline: git could not move $f to db/migrations/archive/; stopped. Undo with: git restore --staged --worktree db qa" >&2
    exit 1
  fi
  grep -vxF -- "$name" qa/applied-migrations.txt > "$work/applied" || true
  cat "$work/applied" > qa/applied-migrations.txt
  last="$name"
  echo "archived $name"
done
if [ -n "$last" ]; then echo "$last" > db/schema.version; fi
# The record of the archive: every file in it, old and new, with its sha256. The old lines stay as they were
# (step 0 saw that the files are unchanged), the moved migrations get theirs.
manifest_now > "$work/manifest" || { echo "refresh_baseline: could not fingerprint db/migrations/archive/; stopped. Undo with: git restore --staged --worktree db qa" >&2; exit 1; }
cat "$work/manifest" > "$MANIFEST"

# ---------------------------------------------------------------- 5. built from the new files alone, nothing is lost
rebuild
fail=0
if ! qa/drift.sh --expect db/checks/drift.expected >"$work/drift.log" 2>&1; then
  echo "refresh_baseline: built from the new baseline, the database is NOT equal to db/checks/drift.expected:" >&2
  cat "$work/drift.log" >&2; fail=1
fi
dump_schema > "$work/schema.again" || { echo "refresh_baseline: pg_dump failed: $(cat "$work/dump.err")" >&2; exit 1; }
dump_rows > "$work/rows.again" || { echo "refresh_baseline: the rows could not be dumped (a step of dump_rows failed): $(cat "$work/dump.err" 2>/dev/null)" >&2; exit 1; }
if ! cmp -s "$work/schema.raw" "$work/schema.again"; then
  echo "refresh_baseline: built from the new baseline, the structure is NOT what it was:" >&2
  diff "$work/schema.raw" "$work/schema.again" | head -20 >&2; fail=1
fi
if ! cmp -s "$work/rows.raw" "$work/rows.again"; then
  echo "refresh_baseline: built from the new baseline, the rows or sequences are NOT what they were:" >&2
  diff "$work/rows.raw" "$work/rows.again" | head -20 | cut -c1-300 >&2; fail=1
fi
if [ "$fail" -ne 0 ]; then
  echo "refresh_baseline: FAILED. The new files are left as written; undo with: git restore --staged --worktree db qa" >&2
  exit 1
fi

echo "refresh_baseline: db/schema.sql and db/dev/baseline_rows.sql are current (drift equal to db/checks/drift.expected and to production's row read $read_on; structure and rows the same after a rebuild)"
echo "refresh_baseline: baseline holds migrations up to $(tr -d '[:space:]' < db/schema.version)"

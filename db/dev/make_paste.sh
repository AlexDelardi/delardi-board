#!/usr/bin/env bash
# Makes the one text to paste into the Supabase SQL Editor for a migration.
#   db/dev/make_paste.sh [-o FILE] <migration file> [db/functions/<file>.sql ...]
# It prints (or writes to FILE) a text that stands on its own:
#   a header comment, "begin;", "set local lock_timeout = '5s';", the migration's own statements with every
#   "-- include: db/functions/<file>.sql" line replaced by that file, then the function files named after the
#   migration (each loaded as if it were one more include line), "commit;" and "notify pgrst, 'reload schema';".
# So a migration that changes a function holds only the include line, and the function's text lives once, in
# db/functions/. Keep the paste with the owner's records, outside this repository: it is the text production was
# given (a later change to the same function changes what the include stands for here; see db/functions/README.md).
# Rules for the migration file:
#   * no "begin;", "commit;", "rollback;" or "start transaction;" of its own (the paste adds the one transaction);
#     a line that is only such a word is refused;
#   * its own first "set local lock_timeout = '5s';" is left out, because the paste already has it. Another value
#     is kept: it comes later and so wins.
# The header also lists, for every included function, the fingerprint of its text (md5 of prosrc, as
# db/checks/drift.sql reads it), found by loading the files into the local test database in a transaction that is
# rolled back; the last lines of the paste hold a query that prints the same on production, to compare after the
# paste has run. Without the local database (db/dev/local_db.sh start) the paste is still made, and says so.
set -euo pipefail
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
# shellcheck source=db/dev/env.sh
. "$ROOT/db/dev/env.sh"

usage() { echo "usage: $0 [-o FILE] <migration file> [db/functions/<file>.sql ...]" >&2; exit 2; }
out=""
if [ "${1:-}" = "-o" ]; then out="${2:-}"; [ -n "$out" ] || usage; shift 2; fi
mig="${1:-}"; [ -n "$mig" ] || usage; shift
if [ ! -f "$mig" ]; then echo "make_paste: no such file: $mig" >&2; exit 2; fi

# a path as the repository writes it, when the file is inside it
rel() { local a; a="$(cd "$(dirname "$1")" && pwd)/$(basename "$1")"; case "$a" in "$ROOT"/*) echo "${a#"$ROOT"/}" ;; *) echo "$1" ;; esac; }

work="$(mktemp -d)"; trap 'rm -rf "$work"' EXIT

# The function files named on the command line become include lines after the migration's own text.
cp "$mig" "$work/migration.sql"
[ -z "$(tail -c 1 "$work/migration.sql")" ] || echo >> "$work/migration.sql"
for extra in "$@"; do
  r="$(rel "$extra")"
  if [[ ! "$r" =~ ^db/functions/[a-z0-9_]+\.sql$ ]] || [ ! -f "$ROOT/$r" ]; then
    echo "make_paste: not a function file of this repository (db/functions/<file>.sql): $extra" >&2; exit 2
  fi
  echo "-- include: $r" >> "$work/migration.sql"
done

# No transaction words of its own. Only the migration's own lines are looked at, not the included files.
own="$(grep -niE '^[[:space:]]*(begin|commit|rollback|start[[:space:]]+transaction)[[:space:]]*;' "$work/migration.sql" || true)"
if [ -n "$own" ]; then
  echo "make_paste: $(rel "$mig") has a begin/commit of its own; a migration has none (the paste adds them):" >&2
  sed 's/^/  line /' <<<"$own" >&2; exit 1
fi

included="$("$ROOT/db/dev/expand_includes.sh" --list "$work/migration.sql")" || exit 1
twice="$(sort <<<"$included" | uniq -d)"
if [ -n "$twice" ]; then echo "make_paste: included more than once: $(paste -sd' ' - <<<"$twice")" >&2; exit 1; fi

# The migration's own first lock_timeout line of 5s goes; the paste has it already.
awk -v q="'" '!done && tolower($0) ~ ("^[ \t]*set[ \t]+local[ \t]+lock_timeout[ \t]*(=|to)[ \t]*" q " *5s *" q "[ \t]*;[ \t]*$") { done = 1; next }
     { print }' "$work/migration.sql" > "$work/stripped.sql"
"$ROOT/db/dev/expand_includes.sh" "$work/stripped.sql" > "$work/body.sql"

# The fingerprints: load the included files into the local database, read the functions this transaction wrote
# (their row carries the transaction's number), roll back. Function bodies are not checked against the tables here,
# since the migration's own new tables are not there in this transaction.
prints=""; why=""
if [ -n "$included" ]; then
  if "${PSQL_CMD[@]}" -Atc 'select 1' >/dev/null 2>&1; then
    {
      echo "begin;"
      echo "set local check_function_bodies = off;"
      while IFS= read -r inc; do cat "$ROOT/$inc"; done <<<"$included"
      cat <<'SQL'
select x.fn || E'\t' || x.fp
  from (select 'public.' || quote_ident(p.proname::text) || '(' || coalesce((
                 select string_agg(pg_catalog.format_type(a.t, null), ', ' order by a.ord)
                   from unnest(p.proargtypes::oid[]) with ordinality as a(t, ord)), '') || ')' as fn,
               md5(replace(p.prosrc, E'\r', '')) as fp
          from pg_catalog.pg_proc p
         where p.pronamespace = 'public'::regnamespace and p.xmin = pg_current_xact_id()::xid) x
 order by x.fn collate "C";
rollback;
SQL
    } > "$work/prints.sql"
    if prints="$("${PSQL_CMD[@]}" -v ON_ERROR_STOP=1 -q -At -f "$work/prints.sql" 2>"$work/prints.err")"; then :; else
      prints=""; why="the included files did not load into the local database: $(grep -m1 ERROR "$work/prints.err" | cut -c1-200)"
    fi
  else
    why="the local database is not running (db/dev/local_db.sh start)"
  fi
fi

{
  echo "-- Paste for the Supabase SQL Editor, made by db/dev/make_paste.sh. Run the whole text in one go."
  echo "-- Keep this text with the owner's records: it is exactly what production was given."
  echo "-- Made from:"
  echo "--   $(rel "$mig")"
  if [ -n "$included" ]; then sed 's/^/--   /' <<<"$included"; fi
  if [ -n "$prints" ]; then
    echo "-- Fingerprint of each included function's text (md5 of prosrc), as the local test database has it after"
    echo "-- loading these files. The query in the last lines prints the same on production: compare after running."
    while IFS=$'\t' read -r fn md; do echo "--   $md  $fn"; done <<<"$prints"
  elif [ -n "$included" ]; then
    echo "-- Fingerprints of the included functions were NOT computed: $why."
  fi
  echo "begin;"
  echo "set local lock_timeout = '5s';"
  cat "$work/body.sql"
  echo "commit;"
  echo "notify pgrst, 'reload schema';"
  if [ -n "$prints" ]; then
    echo "-- Afterwards, to compare with the fingerprints at the top, run these lines without the two dashes:"
    echo "-- select p.oid::regprocedure as function, md5(replace(p.prosrc, E'\\r', '')) as fingerprint"
    echo "--   from pg_catalog.pg_proc p"
    echo "--  where p.oid in ($(cut -f1 <<<"$prints" | sed "s/.*/'&'::regprocedure/" | paste -sd'|' - | sed 's/|/, /g'))"
    echo "--  order by 1;"
  fi
} > "$work/paste.sql"

if [ -n "$out" ]; then
  cp "$work/paste.sql" "$out"
  echo "make_paste: wrote $out ($(wc -l < "$out" | tr -d ' ') lines)"
  if [ -n "$prints" ]; then while IFS=$'\t' read -r fn md; do echo "  $md  $fn"; done <<<"$prints"; fi
else
  cat "$work/paste.sql"
fi
if [ -n "$why" ]; then echo "make_paste: fingerprints not computed: $why" >&2; fi

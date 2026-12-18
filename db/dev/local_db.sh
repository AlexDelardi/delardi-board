#!/usr/bin/env bash
# Throw-away local PostgreSQL 16 for SQL tests. Never holds real data.
# Usage: db/dev/local_db.sh start|stop
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
# shellcheck source=db/dev/env.sh
. "$ROOT/db/dev/env.sh"

if [ "$(id -u)" -ne 0 ]; then
  echo "run as root (the cluster runs as user $PGUSER_OS)" >&2
  exit 2
fi

as_pgdev() {  # run a command as the OS user pgdev (postgres refuses to run as root), from /tmp
  (cd /tmp && runuser -u "$PGUSER_OS" -- "$@")
}

stop_cluster() {
  if [ -f "$PGDIR/postmaster.pid" ]; then
    as_pgdev "$PGBIN/pg_ctl" -D "$PGDIR" -m fast -w stop >/dev/null || true
  fi
}

start_cluster() {
  # db/schema.version names the last migration db/schema.sql already contains. That file lives in the archive;
  # db/migrations/ holds only what is newer. Anything else is a mistake, and the start stops before building.
  local base f name
  base=$(tr -d '[:space:]' < "$ROOT/db/schema.version")
  if [ -z "$base" ] || [ ! -f "$ROOT/db/migrations/archive/$base" ]; then
    echo "db/schema.version names '$base', which is not a file in db/migrations/archive/" >&2
    exit 1
  fi
  for f in "$ROOT"/db/migrations/*.sql; do
    [ -e "$f" ] || continue
    name=$(basename "$f")
    if [ -e "$ROOT/db/migrations/archive/$name" ]; then
      echo "db/migrations/$name is also in db/migrations/archive/: db/schema.sql already contains it, remove the copy" >&2
      exit 1
    fi
    if [[ ! "$name" > "$base" ]]; then
      echo "db/migrations/$name does not sort after $base (db/schema.version), the last migration in db/schema.sql:" >&2
      echo "a new migration must have a later name, or it would not be applied in order" >&2
      exit 1
    fi
  done

  id "$PGUSER_OS" >/dev/null 2>&1 || useradd -m "$PGUSER_OS"
  stop_cluster
  rm -rf "$PGDIR"
  mkdir -p "$PGDIR"
  chown "$PGUSER_OS" "$PGDIR"
  chmod 700 "$PGDIR"
  # UTF-8 like production, so a length or a fingerprint of a text with Cyrillic in it is the same here as there.
  # The locale C.UTF-8 makes letters outside English behave as letters, as in production: lower() and upper() change
  # Cyrillic, and "ilike" matches it whatever the case. (With the plain locale C only a-z would change case.) Sorting
  # stays byte by byte; production sorts by its own language rules, so a test must not depend on the order of texts.
  as_pgdev "$PGBIN/initdb" -D "$PGDIR" -U postgres -A trust -E UTF8 --locale=C.UTF-8 >/dev/null
  as_pgdev "$PGBIN/pg_ctl" -D "$PGDIR" -o "-p $PGPORT -k $PGDIR" \
    -l "$PGDIR/server.log" -w start >/dev/null

  "${PSQL_CMD[@]}" -v ON_ERROR_STOP=1 -q <<'SQL'
create role anon nologin;
create role authenticated nologin;
create role service_role nologin bypassrls;
create role supabase_admin superuser nologin;
-- As on Supabase: the text-search helper pg_trgm lives in a schema of its own, "extensions". db/schema.sql needs
-- it for the index cat_models_search, and does not create that schema itself.
create schema extensions;
create extension pg_trgm schema extensions;
SQL

  # The baseline: the structure with its rights (db/schema.sql), then the rows a fresh database holds
  # (db/dev/baseline_rows.sql). Both are written by db/dev/refresh_baseline.sh and load without a single error.
  "${PSQL_CMD[@]}" -v ON_ERROR_STOP=1 -q -f "$ROOT/db/schema.sql" >/dev/null
  "${PSQL_CMD[@]}" -v ON_ERROR_STOP=1 -q -f "$ROOT/db/dev/baseline_rows.sql" >/dev/null

  # Migrations newer than the baseline (all of db/migrations/*.sql, checked above), in name order.
  for f in "$ROOT"/db/migrations/*.sql; do
    [ -e "$f" ] || continue
    echo "applying ${f#"$ROOT"/}"
    # A line "-- include: db/functions/<file>.sql" stands for that file's current content (db/functions/README.md).
    # A migration without one is run from its own file, so an error names the file and the line as before.
    "$ROOT/db/dev/expand_includes.sh" "$f" > "$PGDIR/migration_expanded.sql"
    if cmp -s "$f" "$PGDIR/migration_expanded.sql"; then
      "${PSQL_CMD[@]}" -v ON_ERROR_STOP=1 -q -f "$f" >/dev/null
    else
      echo "  with includes: $("$ROOT/db/dev/expand_includes.sh" --list "$f" | paste -sd' ' -)"
      # The included text is today's, which may use a column a later migration adds: bodies are not checked
      # against the tables here. qa/functions.sh loads every file again at the end, with the check on.
      PGOPTIONS="-c check_function_bodies=off" "${PSQL_CMD[@]}" -v ON_ERROR_STOP=1 -q -f "$PGDIR/migration_expanded.sql" >/dev/null
    fi
  done

  echo "PSQL=\"${PSQL_CMD[*]}\""
}

case "${1:-}" in
  start) start_cluster ;;
  stop)  stop_cluster ;;
  *) echo "usage: $0 start|stop" >&2; exit 2 ;;
esac

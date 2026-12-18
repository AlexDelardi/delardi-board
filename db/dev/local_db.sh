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
  local base f name day after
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
      # An example that does sort after it: the day after the baseline's date, or today when that is later.
      day="$(date +%Y%m%d)"
      if [[ "$base" =~ ^([0-9]{8})_ ]]; then
        after="$(date -d "${BASH_REMATCH[1]} + 1 day" +%Y%m%d 2>/dev/null || true)"
        if [ -n "$after" ] && [[ "$after" > "$day" ]]; then day="$after"; fi
      fi
      echo "db/migrations/$name: the name must sort after $base" >&2
      echo "  (the last migration db/schema.sql contains, named in db/schema.version); names are compared byte by byte." >&2
      echo "  A name that does: ${day}_<tool>_01_<what>.sql. Rename the file; see db/migrations/README.md." >&2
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

  # Migrations newer than the baseline (all of db/migrations/*.sql, checked above), in name order. Each one is run
  # as production will get it: the transaction db/dev/make_paste.sh makes ("begin;", the lock timeout, the
  # migration with every include line replaced by its file, "commit;"), in one go, with function bodies checked.
  # So a migration that would stop in production stops here, and one that fails leaves nothing of itself behind.
  for f in "$ROOT"/db/migrations/*.sql; do
    [ -e "$f" ] || continue
    echo "applying ${f#"$ROOT"/}"
    "$ROOT/db/dev/make_paste.sh" --body "$f" > "$PGDIR/migration_paste.sql"
    if ! "${PSQL_CMD[@]}" -v ON_ERROR_STOP=1 -q -f "$PGDIR/migration_paste.sql" >/dev/null; then
      echo "${f#"$ROOT"/} did not apply; nothing of it was kept (one transaction)." >&2
      echo "  The line numbers above are those of the text that was run: $PGDIR/migration_paste.sql" >&2
      exit 1
    fi
  done

  echo "PSQL=\"${PSQL_CMD[*]}\""
}

case "${1:-}" in
  start) start_cluster ;;
  stop)  stop_cluster ;;
  *) echo "usage: $0 start|stop" >&2; exit 2 ;;
esac

#!/usr/bin/env bash
# Writes one file per function of schema public: db/functions/<name>.sql, read from the local test database
# (db/dev/local_db.sh start). The local database is built from db/schema.sql and db/migrations/, and qa/drift.sh
# proves it equal to production, so the files hold each function's current text.
#   db/dev/export_functions.sh              write db/functions/, remove the files of functions that no longer exist
#   db/dev/export_functions.sh --force      the same, also over files with changes that are not committed (see below)
#   db/dev/export_functions.sh -d DIR       write into DIR instead (qa/functions.sh compares such a copy)
#   db/dev/export_functions.sh --names      only print "file name<TAB>signature" for every function, write nothing
# A name that exists more than once (the same function name with other arguments) gets, for EVERY one of them, the
# file <name>__<argument types joined with _>.sql; "noargs" when it takes none, "[]" written as "_array".
# A procedure gets a file like a function. An aggregate is refused in one line that names it, and nothing is written.
# Each file: a three-line header, the function exactly as pg_get_functiondef() prints it and a ";", then its rights
# as revoke and grant lines made from the function's own list of rights, and "alter function ... owner to" only
# when the owner is not postgres.
# Running it twice changes nothing. It prints every file it adds, changes or removes, and one summary line.
# It does not replace or remove a file that differs from the database AND holds work git has not saved (a new file,
# or one changed since the last commit): it prints KEPT for it and exits 1. --force replaces and removes those too.
# Reads the database only; changes nothing in it.
set -euo pipefail
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
# shellcheck source=db/dev/env.sh
. "$ROOT/db/dev/env.sh"

dir="$ROOT/db/functions"; names_only=0; force=0
case "${1:-}" in
  "") ;;
  --force) force=1; [ $# -eq 1 ] || { echo "usage: $0 [--force | -d DIR | --names]" >&2; exit 2; } ;;
  --names) names_only=1; [ $# -eq 1 ] || { echo "usage: $0 [--force | -d DIR | --names]" >&2; exit 2; } ;;
  -d) dir="${2:-}"; [ -n "$dir" ] && [ $# -eq 2 ] || { echo "usage: $0 [--force | -d DIR | --names]" >&2; exit 2; } ;;
  *) echo "usage: $0 [--force | -d DIR | --names]" >&2; exit 2 ;;
esac

sql() { "${PSQL_CMD[@]}" -v ON_ERROR_STOP=1 -At -F $'\t' "$@"; }

# One row per function: oid, file name (without .sql), signature for reading, kind.
# The types in a file name are the IN argument types as PostgreSQL names them, every run of other characters made "_".
list_sql="
select x.* from (
select p.oid, p.proname::text
       || case when count(*) over (partition by p.proname) > 1
               then '__' || coalesce(nullif((
                      select string_agg(regexp_replace(replace(pg_catalog.format_type(a.t, null), '[]', '_array'),
                                                       '[^a-z0-9]+', '_', 'g'), '_' order by a.ord)
                        from unnest(p.proargtypes::oid[]) with ordinality as a(t, ord)), ''), 'noargs')
               else '' end as file,
       'public.' || p.proname::text || '(' || pg_catalog.pg_get_function_identity_arguments(p.oid) || ')',
       p.prokind
  from pg_catalog.pg_proc p
 where p.pronamespace = 'public'::regnamespace) x
 order by x.file collate \"C\""

list="$(sql -c "$list_sql")" || { echo "export_functions: cannot read the local database (db/dev/local_db.sh start)" >&2; exit 2; }
count="$(grep -c . <<<"$list" || true)"
# An empty answer would remove every file: refuse.
if [ "$count" -eq 0 ]; then echo "export_functions: the database has no function in schema public; nothing written, nothing removed" >&2; exit 1; fi

# Refuse what cannot become a safe, unique file name, or cannot be printed: one line for each, naming it. A
# procedure is written like a function ("create or replace procedure"); an aggregate cannot be.
bad="$(awk -F'\t' '$2 !~ /^[a-z0-9_]+$/ { print "export_functions: refused, nothing written: the name of " $3 " does not fit a file name (a-z, 0-9, _ only)" }
                   $4 == "a" { print "export_functions: refused, nothing written: " $3 " is an aggregate, and an aggregate cannot be written as a file here (pg_get_functiondef does not print one). Drop it, or keep it outside schema public" }' <<<"$list")"
dup="$(cut -f2 <<<"$list" | sort | uniq -d | sed 's/^/export_functions: refused, nothing written: two functions would share the file /; s/$/.sql/')"
if [ -n "$bad$dup" ]; then printf '%s\n' "$bad" "$dup" | grep . >&2; exit 1; fi

if [ "$names_only" -eq 1 ]; then awk -F'\t' '{ print $2 ".sql\t" $3 }' <<<"$list"; exit 0; fi

# The whole text of one file. The rights: every role named in the function's list of rights (or, when the list is
# empty, in PostgreSQL's default one), plus PUBLIC, anon, authenticated and service_role, is either revoked or
# granted, so loading the file gives the same rights whatever the function had before. ":oid" is the function's oid.
file_sql="
with f as (
  select p.oid, p.proowner,
         'public.' || quote_ident(p.proname::text) || '(' || coalesce((
            select string_agg(pg_catalog.format_type(a.t, null), ', ' order by a.ord)
              from unnest(p.proargtypes::oid[]) with ordinality as a(t, ord)), '') || ')' as target,
         case p.prokind when 'p' then 'procedure' else 'function' end as word,
         coalesce(p.proacl, acldefault('f', p.proowner)) as acl
    from pg_catalog.pg_proc p where p.oid = :oid),
-- who is looked at: 0 is PUBLIC
who as (
  select 0::oid as id
  union select r.oid from pg_catalog.pg_roles r where r.rolname in ('anon', 'authenticated', 'service_role')
  union select a.grantee from f, aclexplode(f.acl) a
  union select f.proowner from f),
has as (
  select w.id,
         case when w.id = 0 then 'public' else quote_ident(pg_catalog.pg_get_userbyid(w.id)::text) end as role,
         -- sorted: public first, then the names byte by byte
         case when w.id = 0 then '' else pg_catalog.pg_get_userbyid(w.id)::text end as sort,
         exists (select 1 from f, aclexplode(f.acl) a where a.grantee = w.id and a.privilege_type = 'EXECUTE') as may,
         exists (select 1 from f, aclexplode(f.acl) a where a.grantee = w.id and a.privilege_type = 'EXECUTE' and a.is_grantable) as may_pass
    from who w)
select '-- public.' || p.proname::text || '(' || pg_catalog.pg_get_function_identity_arguments(p.oid) || ')' || E'\n'
       || '-- Generated from the database by db/dev/export_functions.sh. Change the function here, then make the migration' || E'\n'
       || '-- with db/dev/make_paste.sh — see db/functions/README.md' || E'\n'
       || rtrim(pg_catalog.pg_get_functiondef(p.oid), E'\n') || ';' || E'\n'
       || coalesce((select 'revoke execute on ' || f.word || ' ' || f.target || ' from '
                           || string_agg(h.role, ', ' order by h.sort collate \"C\") || ';' || E'\n'
                      from has h where not h.may and h.id <> f.proowner), '')
       -- an owner without the right is rare; it has to be taken away by name
       || coalesce((select 'revoke execute on ' || f.word || ' ' || f.target || ' from ' || h.role || ';' || E'\n'
                      from has h where not h.may and h.id = f.proowner), '')
       || coalesce((select 'grant execute on ' || f.word || ' ' || f.target || ' to '
                           || string_agg(h.role, ', ' order by h.sort collate \"C\") || ';' || E'\n'
                      from has h where h.may and not h.may_pass and h.id <> f.proowner), '')
       || coalesce((select 'grant execute on ' || f.word || ' ' || f.target || ' to '
                           || string_agg(h.role, ', ' order by h.sort collate \"C\") || ' with grant option;' || E'\n'
                      from has h where h.may_pass and h.id <> f.proowner), '')
       || case when pg_catalog.pg_get_userbyid(f.proowner) <> 'postgres'
               then 'alter ' || f.word || ' ' || f.target || ' owner to ' || quote_ident(pg_catalog.pg_get_userbyid(f.proowner)::text) || ';' || E'\n'
               else '' end
  from f join pg_catalog.pg_proc p on p.oid = f.oid"

mkdir -p "$dir"
stage="$(mktemp -d)"; trap 'rm -rf "$stage"' EXIT
shown="${dir#"$ROOT"/}"

# Every file is first written into a folder of its own, in one psql session, then compared with what is there.
printf '%s\n' "$file_sql" > "$stage/.file.sql"
while IFS=$'\t' read -r oid name sig kind; do
  printf '\\set oid %s\n\\o %s\n\\i %s\n' "$oid" "$stage/$name.sql" "$stage/.file.sql"
done <<<"$list" > "$stage/.all.sql"
sql -q -f "$stage/.all.sql" >/dev/null

# May this file be replaced or removed without a word? Not when it holds work that is nowhere else: a file git does
# not know yet, or one changed since the last commit. (Only asked for a file that differs from the database.)
unsaved() {
  [ "$force" -eq 0 ] || return 1
  git -C "$ROOT" rev-parse --is-inside-work-tree >/dev/null 2>&1 || return 1
  [ -n "$(git -C "$ROOT" status --porcelain -- "$1" 2>/dev/null)" ]
}

new=0; changed=0; same=0; removed=0; kept=0
declare -A known=()
while IFS=$'\t' read -r oid name sig kind; do
  known[$name]=1
  file="$dir/$name.sql"; tmp="$stage/$name.sql"
  # psql ends the answer with one line end; the text itself ends with one too, so the last one is cut off again
  if [ "$(tail -c 2 "$tmp" | od -An -c | tr -d ' ')" = '\n\n' ]; then truncate -s -1 "$tmp"; fi
  # line ends: a function stored with Windows line ends would make the file differ from one machine to another
  if grep -q $'\r' "$tmp"; then echo "export_functions: $sig has Windows line ends (\\r) in its text; refused" >&2; exit 1; fi
  if [ ! -e "$file" ]; then echo "new      $shown/$name.sql"; new=$((new + 1)); cp "$tmp" "$file"
  elif cmp -s "$tmp" "$file"; then same=$((same + 1))
  elif unsaved "$file"; then echo "KEPT     $shown/$name.sql: it differs from the database and has changes that are not committed"; kept=$((kept + 1))
  else echo "changed  $shown/$name.sql"; changed=$((changed + 1)); cp "$tmp" "$file"; fi
done <<<"$list"

# A file whose function is gone is removed, and named. Only *.sql files of this folder are looked at.
for file in "$dir"/*.sql; do
  [ -e "$file" ] || continue
  base="$(basename "$file" .sql)"
  if [ -z "${known[$base]:-}" ]; then
    if unsaved "$file"; then echo "KEPT     $shown/$base.sql: no such function in the database, and the file is not committed"; kept=$((kept + 1))
    else echo "removed  $shown/$base.sql (no such function in the database)"; removed=$((removed + 1)); rm -f -- "$file"; fi
  fi
done
echo "export_functions: $count functions; $new new, $changed changed, $same unchanged, $removed removed, $kept kept"
if [ "$kept" -gt 0 ]; then
  echo "export_functions: $kept file(s) kept as they are, so that work on a function is not lost. The usual order is: change the" >&2
  echo "  file, add a migration with its include line, rebuild the local database (db/dev/local_db.sh start), then run" >&2
  echo "  this again. If the database was already rebuilt with your file (qa/functions.sh then finds its text equal), the" >&2
  echo "  file only is not in the standard form yet. To take the database's text: db/dev/export_functions.sh --force" >&2
  exit 1
fi

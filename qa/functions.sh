#!/usr/bin/env bash
# db/functions/ must hold every function of schema public exactly as the database built from the repository has it.
# Run: qa/functions.sh   (the local test database must be up and freshly built: db/dev/local_db.sh start)
# What it checks, one check per function:
#   (a) there is one file per function, and no file without a function (the names: db/dev/export_functions.sh --names);
#   (b) loading ALL the files into the database changes nothing: the fingerprints of every function's text, settings
#       (arguments, return type, owner, ...) and rights, read as db/checks/drift_detail.sql reads them, are the same
#       before and after. The files are loaded in one transaction that is rolled back;
#   (c) every file is, byte for byte, what db/dev/export_functions.sh writes, so a file holds its function and its
#       rights and nothing else.
# A difference names the function. For (b) it means the migrations and the file disagree: change the file, then
# build the migration from it (an include line; see db/functions/README.md).
# Then it tests db/dev/make_paste.sh and the include lines (db/dev/expand_includes.sh) on a migration made up in a
# temporary folder. db/dev/local_db.sh applies a migration by running what make_paste.sh --body prints, so these
# checks are also checks of how the local database is built.
# Prints "N passed, M failed" as its last line. Changes nothing in the repository or in the database.
cd "$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)" || exit 2
. db/dev/env.sh

work="$(mktemp -d)"; trap 'rm -rf "$work"' EXIT
pass=0; fail=0
good() { pass=$((pass + 1)); }
bad() { fail=$((fail + 1)); echo "FAIL $*"; }
stop() { echo "functions: $*"; echo "$pass passed, $((fail + 1)) failed"; exit 1; }

# the three function kinds of db/checks/drift_detail.sql, one line per function and kind: kind|signature|fingerprint
prints() { "${PSQL_CMD[@]}" -v ON_ERROR_STOP=1 -q -At -f db/checks/drift_detail.sql 2>"$work/err" | grep '^function_'; }

# ---------------------------------------------------------------- (a) one file per function
names="$(db/dev/export_functions.sh --names 2>"$work/err")" \
  || stop "cannot list the functions of the local database (db/dev/local_db.sh start): $(head -c 400 "$work/err")"
declare -A file_of=() sig_of=() wrong=()
while IFS=$'\t' read -r file sig; do file_of[$sig]="$file"; sig_of[$file]="$sig"; done <<<"$names"
total="${#file_of[@]}"
for sig in "${!file_of[@]}"; do
  if [ ! -f "db/functions/${file_of[$sig]}" ]; then
    wrong[$sig]=1; bad "$sig: no file db/functions/${file_of[$sig]} (a function made by a migration without its file: write the file, then build the migration from it)"
  fi
done
shopt -s nullglob
for path in db/functions/*.sql; do
  if [ -z "${sig_of[$(basename "$path")]:-}" ]; then
    bad "$path: no such function in the database (a migration must include the file, or the file must go)"
  fi
done
shopt -u nullglob

# ---------------------------------------------------------------- (b) loading the files changes nothing
before="$(prints)" || stop "cannot run db/checks/drift_detail.sql on the local database: $(head -c 400 "$work/err")"
{
  echo "begin;"
  for path in db/functions/*.sql; do echo "\\i $path"; done
  echo "\\o $work/after"
  echo "\\i db/checks/drift_detail.sql"
  echo "\\o"
  echo "rollback;"
} > "$work/load.sql"
if "${PSQL_CMD[@]}" -v ON_ERROR_STOP=1 -q -At -f "$work/load.sql" >/dev/null 2>"$work/err"; then
  # every line that is on one side only: its function is named once per kind
  diff <(sort <<<"$before") <(grep '^function_' "$work/after" | sort) | grep '^[<>]' | cut -c3- | cut -d'|' -f1,2 | sort -u > "$work/differ"
  while IFS='|' read -r kind fn; do
    [ -n "$kind" ] || continue
    # a function that exists only after loading comes from a file without a function: (a) has named that file
    grep -qF -- "$kind|$fn|" <<<"$before" || continue
    case "$kind" in function_text) what="text" ;; function_settings) what="settings (arguments, return type, owner or options)" ;; *) what="rights" ;; esac
    # drift_detail.sql names a function without "public." and without argument names
    wrong["$fn"]=1
    bad "$fn: its $what in the database and in db/functions/ differ. The migration and the file disagree: change the file, then build the migration from it"
  done < "$work/differ"
else
  bad "the files in db/functions/ do not load: $(grep -m1 -B1 -A3 'ERROR' "$work/err" | tr '\n' ' ' | cut -c1-400)"
fi
# the transaction was rolled back; a file that ends it early would have changed the database for good
if [ "$(prints)" != "$before" ]; then
  bad "loading db/functions/ changed the local database for good (a file holds a commit?): rebuild it with db/dev/local_db.sh start"
fi

# ---------------------------------------------------------------- (c) every file is as the export writes it
if db/dev/export_functions.sh -d "$work/export" >/dev/null 2>"$work/err"; then
  for sig in "${!file_of[@]}"; do
    file="${file_of[$sig]}"
    [ -f "db/functions/$file" ] || continue
    if ! cmp -s "db/functions/$file" "$work/export/$file"; then
      # already named by (b): one line per function is enough
      short="${sig#public.}"; short="${short%%(*}"
      if grep -q "^[a-z_]*|$short(" "$work/differ" 2>/dev/null; then wrong[$sig]=1; continue; fi
      wrong[$sig]=1; bad "db/functions/$file is not what db/dev/export_functions.sh writes for $sig (compare: db/dev/export_functions.sh -d /tmp/x; diff /tmp/x/$file db/functions/$file)"
    fi
  done
else
  bad "db/dev/export_functions.sh failed: $(head -c 400 "$work/err")"
fi

# a function passes when none of (a), (b), (c) named it. (b) names it as drift_detail.sql does (no "public.", no
# argument names), (a) and (c) with them; so the functions are counted through their file names.
declare -A wrong_file=()
for key in "${!wrong[@]}"; do
  if [ -n "${file_of[$key]:-}" ]; then wrong_file[${file_of[$key]}]=1; continue; fi
  # from "ses_gate(text,text)" to its file: the one whose signature has the same name and argument types
  hit="$("${PSQL_CMD[@]}" -At -c "select 'public.' || p.proname || '(' || pg_catalog.pg_get_function_identity_arguments(p.oid) || ')' from pg_catalog.pg_proc p where p.oid = to_regprocedure(\$\$public.$key\$\$)" 2>/dev/null)"
  if [ -n "$hit" ] && [ -n "${file_of[$hit]:-}" ]; then wrong_file[${file_of[$hit]}]=1; fi
done
pass=$((pass + total - ${#wrong_file[@]}))
echo "functions: $total in the database, $((total - ${#wrong_file[@]})) with a true file"

# ---------------------------------------------------------------- make_paste.sh and the include lines
# A made-up migration in a temporary folder; nothing of it is kept.
t() { if [ "$1" = ok ]; then good; else bad "make_paste: $2"; fi; }
first="$(cut -f1 <<<"$names" | head -1)"; second="$(cut -f1 <<<"$names" | sed -n 2p)"
cat > "$work/m.sql" <<SQL
-- a made-up migration
SET LOCAL lock_timeout = '5s';
comment on schema public is null;
-- include: db/functions/$first
-- a do block has a begin and an end of its own, and a comment may say commit; neither is a transaction statement
do \$\$
begin
  perform 1;
end;
\$\$;
-- commit;
-- include: db/functions/$second
SQL
paste="$work/paste.sql"
if db/dev/make_paste.sh -o "$paste" "$work/m.sql" >"$work/out" 2>"$work/err"; then
  good
  # the frame: a header, then begin and the one lock_timeout, and commit and the reload at the end
  [ "$(grep -v '^--' "$paste" | sed -n 1,2p | paste -sd' ' -)" = "begin; set local lock_timeout = '5s';" ] && t ok || t no "the paste does not start with begin; and set local lock_timeout = '5s';"
  [ "$(grep -v '^--' "$paste" | tail -2 | paste -sd' ' -)" = "commit; notify pgrst, 'reload schema';" ] && t ok || t no "the paste does not end with commit; and notify pgrst, 'reload schema';"
  [ "$(grep -ciE '^[[:space:]]*set local lock_timeout' "$paste")" = 1 ] && t ok || t no "the migration's own lock_timeout line was not left out"
  [ "$(grep -cE '^(begin|commit);$' "$paste")" = 2 ] && t ok || t no "more than one begin or commit"
  grep -q '^comment on schema public is null;$' "$paste" && t ok || t no "the migration's own statement is missing"
  ! grep -q '^-- include:' "$paste" && t ok || t no "an include line was left in the paste"
  # the header names the commit the paste was made from
  grep -qE '^-- Made at commit: ([0-9a-f]{4,}( \+ uncommitted changes)?|unknown \(not a git checkout\))$' "$paste" && t ok || t no "the header does not name the commit"
  # --body prints the transaction alone, and it is the paste's own text from begin; to commit;
  db/dev/make_paste.sh --body "$work/m.sql" 2>/dev/null > "$work/body.sql"
  sed -n '/^begin;$/,/^commit;$/p' "$paste" | cmp -s - "$work/body.sql" && [ -s "$work/body.sql" ] && t ok || t no "--body is not the paste's text from begin; to commit;"
  # both function files are there whole, in the order of their include lines
  python3 - "$paste" "db/functions/$first" "db/functions/$second" <<'PY' && t ok || t no "the two function files are not in the paste whole and in order"
import sys
paste, a, b = (open(p, encoding='utf-8', newline='').read() for p in sys.argv[1:4])
i = paste.find(a); j = paste.find(b)
sys.exit(0 if 0 <= i < j else 1)
PY
  # the fingerprints in the header are the database's own
  for file in "$first" "$second"; do
    sig="${sig_of[$file]}"
    want="$("${PSQL_CMD[@]}" -At -c "select md5(replace(p.prosrc, E'\\r', '')) from pg_catalog.pg_proc p where 'public.' || p.proname || '(' || pg_catalog.pg_get_function_identity_arguments(p.oid) || ')' = \$\$$sig\$\$")"
    [ -n "$want" ] && grep -q "^--   $want  public\." "$paste" && t ok || t no "the header has no fingerprint $want for $sig"
  done
  # the paste runs as it is (its commit made a rollback, so nothing stays), and so does its check query
  sed 's/^commit;$/rollback;/' "$paste" > "$work/run.sql"
  "${PSQL_CMD[@]}" -v ON_ERROR_STOP=1 -q -f "$work/run.sql" >/dev/null 2>"$work/err" && t ok || t no "the paste does not run: $(grep -m1 ERROR "$work/err")"
  sed -n '/^-- select p.oid::regprocedure/,$p' "$paste" | sed 's/^-- //' > "$work/check.sql"
  [ "$("${PSQL_CMD[@]}" -v ON_ERROR_STOP=1 -At -f "$work/check.sql" 2>/dev/null | wc -l | tr -d ' ')" = 2 ] && t ok || t no "the check query at the end of the paste does not give two rows"
  # made twice, the same text
  db/dev/make_paste.sh "$work/m.sql" 2>/dev/null | cmp -s - "$paste" && t ok || t no "made twice, the paste differs"
else
  bad "make_paste: failed on a plain migration: $(head -c 300 "$work/err")"
fi
# the expansion: the include line becomes the file, every other line stays
if db/dev/expand_includes.sh "$work/m.sql" > "$work/expanded.sql" 2>/dev/null \
   && { sed -n 1,3p "$work/m.sql"; cat "db/functions/$first"; sed -n 5,11p "$work/m.sql"; cat "db/functions/$second"; } | cmp -s - "$work/expanded.sql"; then t ok; else t no "expand_includes.sh does not replace the include line by the file"; fi
[ "$(db/dev/expand_includes.sh --list "$work/m.sql" 2>/dev/null | paste -sd' ' -)" = "db/functions/$first db/functions/$second" ] && t ok || t no "expand_includes.sh --list does not name the included files"
# the local database is built through the same text, with nothing that switches the checking of function bodies off
grep -q 'make_paste.sh" --body' db/dev/local_db.sh && t ok || t no "db/dev/local_db.sh no longer applies a migration through make_paste.sh --body"
! grep -q 'check_function_bodies' db/dev/local_db.sh && t ok || t no "db/dev/local_db.sh switches the checking of function bodies off"
# refused: a transaction statement of its own in any spelling, a missing file, a misspelt include line, a file
# from another folder
printf '%s\n' "begin;" "select 1;" > "$work/bad1.sql"
printf '%s\n' "select 1;" "COMMIT ;" > "$work/bad2.sql"
printf '%s\n' "-- include: db/functions/no_such_function_file.sql" > "$work/bad3.sql"
printf '%s\n' "--include: db/functions/$first" > "$work/bad4.sql"
printf '%s\n' "-- include: db/migrations/x.sql" > "$work/bad5.sql"
printf '%s\n' "Begin  Transaction;" "select 1;" > "$work/bad6.sql"
printf '%s\n' "begin work;" "select 1;" > "$work/bad7.sql"
printf '%s\n' "START" "  TRANSACTION;" "select 1;" > "$work/bad8.sql"
printf '%s\n' "select 1;" "end;" > "$work/bad9.sql"
printf '%s\n' "select 1;" "Abort;" > "$work/bad10.sql"
printf '%s\n' "select 1; rollback;" > "$work/bad11.sql"
printf '%s\n' "/* a comment */ commit" > "$work/bad12.sql"
for n in 1 2 3 4 5 6 7 8 9 10 11 12; do
  for mode in "" --body; do
    if db/dev/make_paste.sh $mode "$work/bad$n.sql" >"$work/out" 2>/dev/null || [ -s "$work/out" ]; then t no "bad$n.sql ($(head -1 "$work/bad$n.sql")) was not refused${mode:+ with $mode}"; else t ok; fi
  done
done
# a function file is taken only through an include line: one named on the command line is refused, whatever it is
if db/dev/make_paste.sh "$work/m.sql" "db/functions/$first" >"$work/out" 2>/dev/null || [ -s "$work/out" ]; then t no "a function file named on the command line was not refused"; else t ok; fi
if db/dev/make_paste.sh "$work/m.sql" qa/drift.sh >"$work/out" 2>/dev/null || [ -s "$work/out" ]; then t no "a second file on the command line was not refused"; else t ok; fi
printf '%s\n' "-- include: db/functions/$first" "-- include: db/functions/$first" > "$work/twice.sql"
if db/dev/make_paste.sh "$work/twice.sql" >"$work/out" 2>/dev/null || [ -s "$work/out" ]; then t no "the same function file included twice was not refused"; else t ok; fi

echo "$pass passed, $fail failed"
[ "$fail" -eq 0 ]

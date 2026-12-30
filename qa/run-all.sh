#!/usr/bin/env bash
# One command that runs every check in the repository, from anywhere:  qa/run-all.sh
# Prints one line per suite and a summary; exits non-zero if any suite failed (including one that crashed without
# printing a count) or if the working tree is not clean at the end (a build left a changed page behind).
# Needs: node 22.13+ with playwright (NODE_PATH is extended with /opt/npm-tools/node_modules), python3, pytest, and the local test database (run as root).
cd "$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)" || exit 2
# The packages the suites need (playwright, esbuild) live in /opt/npm-tools/node_modules; it is added to NODE_PATH
# unless already there, so a NODE_PATH set for something else does not hide them.
case ":${NODE_PATH:-}:" in *":/opt/npm-tools/node_modules:"*) ;; *) export NODE_PATH="${NODE_PATH:+$NODE_PATH:}/opt/npm-tools/node_modules" ;; esac
LOG="$(mktemp -d)"
trap 'rm -rf "$LOG"' EXIT
suites=0; failed_suites=0; known_total=0

# run NAME COMMAND...  runs one suite, reports one line, keeps the output in $LOG/NAME.log
run() {
  local name="$1"; shift
  local log="$LOG/${name//[^A-Za-z0-9._-]/_}.log" rc line p f k
  "$@" >"$log" 2>&1; rc=$?
  suites=$((suites + 1))
  # The counts, from whichever form the suite prints: "N passed, M failed[, K known]", "N ... checks passed",
  # unittest's "Ran N tests" and OK/FAILED, or the SQL runner's PASS/FAIL lines.
  line="$(grep -E '[0-9]+ passed, [0-9]+ failed' "$log" | tail -1)"
  if [ -n "$line" ]; then
    p="$(sed -E 's/^(.*[^0-9])?([0-9]+) passed, ([0-9]+) failed.*$/\2/;t;s/.*/0/' <<<"$line")"
    f="$(sed -E 's/^(.*[^0-9])?([0-9]+) passed, ([0-9]+) failed.*$/\3/;t;s/.*/0/' <<<"$line")"
    k="$(sed -nE 's/^.*, ([0-9]+) known.*$/\1/p' <<<"$line")"
  elif grep -qE '^(PASS|FAIL) ' "$log"; then
    p="$(grep -c '^PASS ' "$log")"; f="$(grep -c '^FAIL ' "$log")"; k=""
  elif grep -qE '^=*.* in [0-9.]+s' "$log" && grep -qE '[0-9]+ passed' "$log"; then
    # pytest's closing line: "N passed in 1.2s" or "M failed, N passed in 1.2s"
    p="$(grep -E ' in [0-9.]+s' "$log" | tail -1 | grep -oE '[0-9]+ passed' | grep -oE '[0-9]+')"
    f="$(grep -E ' in [0-9.]+s' "$log" | tail -1 | grep -oE '[0-9]+ failed' | grep -oE '[0-9]+')"; f="${f:-0}"; k=""
  elif grep -qE '^Ran [0-9]+ tests?' "$log"; then
    p="$(sed -nE 's/^Ran ([0-9]+) tests?.*/\1/p' "$log" | tail -1)"; f=0; k=""
    grep -qE '^FAILED' "$log" && f="$(sed -nE 's/^FAILED \((.*)\)$/\1/p' "$log" | tr -cs '0-9' '\n' | paste -sd+ | bc)"
    p=$((p - f))
  elif grep -qE '[0-9]+ [A-Za-z -]*checks passed' "$log"; then
    p="$(grep -E '[0-9]+ [A-Za-z -]*checks passed' "$log" | tail -1 | sed -E 's/^[^0-9]*([0-9]+) .*/\1/')"; f=0; k=""
  else
    p=""; f=""; k=""
  fi
  # No count found: only a check on the short list of count-less ones (OKLINE: the success line it must print) may pass;
  # for any other suite, "exit 0 and nothing countable" is a failure, since it may have run nothing.
  if [ -z "$p" ] && [ "$rc" -eq 0 ]; then
    if [ -n "${OKLINE:-}" ] && grep -qE "$OKLINE" "$log"; then :; else
      rc=99; echo "      $name: exit 0 but no count and no expected success line was printed"
    fi
  fi
  if [ -n "$k" ] && [ "$k" -gt 0 ]; then known_total=$((known_total + k)); fi
  # A suite that ran nothing ("0 passed, 0 failed") is not a pass.
  if [ "$rc" -eq 0 ] && [ -n "$p" ] && [ "$p" -eq 0 ] && [ "${f:-0}" -eq 0 ]; then rc=98; echo "      $name: it ran nothing (0 passed, 0 failed)"; fi
  if [ "$rc" -ne 0 ] || { [ -n "$f" ] && [ "$f" -gt 0 ]; }; then
    failed_suites=$((failed_suites + 1))
    if [ -n "$p" ]; then echo "FAIL  $name: $p passed, ${f:-0} failed (exit $rc)"; else echo "FAIL  $name: exit $rc, no count printed (or no expected success line)"; fi
    tail -12 "$log" | cut -c1-300 | sed 's/^/        /'
  elif [ -n "$p" ]; then
    echo "ok    $name: $p passed, ${f:-0} failed${k:+, $k known}"
  else
    echo "ok    $name: PASS"
  fi
}

# The local database, built again from the repository (stop and start in one command).
rebuild_db() {
  (db/dev/local_db.sh stop; db/dev/local_db.sh start) >"$LOG/db.log" 2>&1 || { echo "the local database does not build:"; tail -15 "$LOG/db.log"; return 1; }
}
sql_all() {
  rebuild_db || return 1
  # Every prefix is found from the file names, so a new prefix is never forgotten: db/tests/<prefix>_t1_x.sql -> <prefix>_
  local rc=0 p
  for p in $(ls db/tests/*.sql | sed -E 's#^db/tests/([A-Za-z0-9]+_).*#\1#' | sort -u); do
    db/dev/run_sql_tests.sh "$p" || rc=1
  done
  return $rc
}
run "sql ($(ls db/tests/*.sql | wc -l | tr -d ' ') files)" sql_all
# The SQL tests leave the database changed: they add rows, and some run an archived migration again and keep the
# result. The three checks below judge what the repository builds, so the database is built again first; they
# only read it, so one rebuild serves all of them.
fresh() { rebuild_db || return 1; "$@"; }
# the kit's built-in tool list must equal what the just rebuilt local database returns
run "qa/registry-parity.sh" fresh qa/registry-parity.sh
# the same database must give the saved fingerprint line: a migration that changes the schema and forgets to
# refresh db/checks/drift.expected fails here (the line names the columns that differ)
OKLINE='^drift: equal to ' run "qa/drift.sh --expect db/checks/drift.expected" qa/drift.sh --expect db/checks/drift.expected
# and the row production itself gave (db/checks/drift.production, saved by hand with the day it was read). Only
# when nothing waits for its go-live: a migration in db/migrations/ that qa/applied-migrations.txt does not name is
# not in production yet, so production rightly differs, and the comparison is left out and said so.
waiting=0
for m in db/migrations/*.sql; do
  [ -e "$m" ] || continue
  grep -qxF -- "$(basename "$m")" qa/applied-migrations.txt || waiting=$((waiting + 1))
done
drift_production() {
  if [ "$waiting" -eq 1 ]; then echo "skipped: 1 migration waits for go-live"
  elif [ "$waiting" -gt 1 ]; then echo "skipped: $waiting migrations wait for go-live"
  else qa/drift.sh --production; fi
}
OKLINE='^(drift: equal to |skipped: [0-9]+ migrations? waits? for go-live$)' run "qa/drift.sh --production$([ "$waiting" -eq 0 ] || echo " (skipped: $waiting waiting for go-live)")" drift_production
# db/functions/ holds each function's current text, one file per function: every file must load to exactly the
# function that database has (text, settings, rights), with no function without a file and no file without a function
run "qa/functions.sh" qa/functions.sh

# The tools are found from their build scripts (<tool>/src/build.py), so a new tool is never forgotten.
for b in */src/build.py; do
  t="${b%%/*}"
  # the home page (home/src/build.py writes index.html at the root) has no page suite of its own: its checks are
  # qa/hub.cjs and qa/home-tools.cjs below, and qa/check-builds.py rebuilds it
  [ "$t" = home ] && continue
  tool_suite() { (cd "$t/src" && python3 build.py >/dev/null && node qa/test.js); }
  run "$t page" tool_suite
done
for s in qa/*.cjs home/qa/api.test.cjs access/src/qa/api.test.cjs labels/src/qa/api.test.cjs labels/src/qa/qr.test.cjs labels/src/qa/tagwords.test.cjs labels/src/qa/tagdraw.test.cjs; do run "$s" node "$s"; done
run "qa/check-builds.py" python3 qa/check-builds.py
# public-check.py reads PRIVATE_WORDS itself (a file of words to refuse); the name says whether it was in force.
OKLINE='^public-check: clean' run "qa/public-check.py${PRIVATE_WORDS:+ (with PRIVATE_WORDS)}" python3 qa/public-check.py
for t in deploy/test_deploy.py qa/test_*.py ui/test_*.py; do
  if [ -f "$t" ]; then run "$t" python3 -m unittest "$t"; else echo "none  $t: no such file, nothing to run"; fi
done
# tools/tests are written for pytest
run "tools/tests (pytest)" python3 -m pytest -q -p no:cacheprovider tools/tests

# Builds must leave nothing behind: a changed built page means it was not rebuilt and committed.
dirty="$(git status --short)"
if [ -n "$dirty" ]; then failed_suites=$((failed_suites + 1)); suites=$((suites + 1)); echo "FAIL  git status: working tree not clean"; echo "$dirty" | sed 's/^/        /'
else suites=$((suites + 1)); echo "ok    git status: clean"; fi

echo
echo "run-all: $suites suites, $((suites - failed_suites)) passed, $failed_suites failed, $known_total known"
[ "$failed_suites" -eq 0 ]

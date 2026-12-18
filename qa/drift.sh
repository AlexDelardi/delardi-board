#!/usr/bin/env bash
# Prints the one-line answer of db/checks/drift.sql for the local test database:
#   relations=110:xxxxxxxx constraints=... (one "name=count:fingerprint" per kind of thing in schema public)
# It first checks that drift.sql, drift_detail.sql and drift_body.sql share one text for what they look at.
# The same query pasted into the Supabase SQL Editor gives production's row; the two must be equal.
#   qa/drift.sh                  print the line
#   qa/drift.sh --expect FILE    also compare it with the line saved in FILE (lines starting with # are skipped);
#                                exit 1 and name the columns that differ
#   qa/drift.sh --production     the same against db/checks/drift.production: the row production itself gave to
#                                db/checks/drift.sql, saved by hand with the day it was read ("# read: YYYY-MM-DD").
#                                While a migration waits for its go-live the two differ, rightly (qa/run-all.sh
#                                leaves this comparison out then)
# Reads the local test database only (db/dev/env.sh); start it first (db/dev/local_db.sh start). Changes nothing.
cd "$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)" || exit 2
. db/dev/env.sh

expect=""; production=0
case "${1:-}" in
  "") ;;
  --expect) expect="${2:-}"; [ -n "$expect" ] && [ $# -eq 2 ] || { echo "usage: qa/drift.sh [--expect FILE | --production]" >&2; exit 2; } ;;
  --production) production=1; expect=db/checks/drift.production; [ $# -eq 1 ] || { echo "usage: qa/drift.sh [--expect FILE | --production]" >&2; exit 2; } ;;
  *) echo "usage: qa/drift.sh [--expect FILE | --production]" >&2; exit 2 ;;
esac
if [ -n "$expect" ] && [ ! -f "$expect" ]; then echo "drift: no such file: $expect" >&2; exit 2; fi

# drift.sql, drift_detail.sql and drift_body.sql must look at the same things: the part between the two marker
# lines is one text in all three
shared() { sed -n '/^-- >>> shared part/,/^-- <<< shared part/p' "$1"; }
if [ -z "$(shared db/checks/drift.sql)" ]; then echo "drift: db/checks/drift.sql has no shared part (the two marker lines)" >&2; exit 2; fi
for other in db/checks/drift_detail.sql db/checks/drift_body.sql; do
  if [ ! -f "$other" ] || [ "$(shared db/checks/drift.sql)" != "$(shared "$other")" ]; then
    echo "drift: the shared part of db/checks/drift.sql and $other is not the same text" >&2; exit 2
  fi
done

err="$(mktemp)"; trap 'rm -f "$err"' EXIT
# -x prints the one row as "column|value" lines; they become "column=value" joined by spaces
out="$("${PSQL_CMD[@]}" -v ON_ERROR_STOP=1 -At -x -f db/checks/drift.sql 2>"$err")" \
  || { echo "drift: cannot run db/checks/drift.sql on the local database: $(head -c 400 "$err")" >&2; exit 2; }
line="$(tr '|' '=' <<<"$out" | paste -sd' ' -)"
if [ -z "$line" ]; then echo "drift: db/checks/drift.sql returned nothing" >&2; exit 2; fi
echo "$line"
[ -n "$expect" ] || exit 0

want="$(grep -v -e '^#' -e '^[[:space:]]*$' "$expect" | head -1)"
if [ "$line" = "$want" ]; then echo "drift: equal to $expect"; exit 0; fi
echo "drift: NOT equal to $expect"
# name each column that differs, is missing here, or is missing in the file
for pair in $line; do
  col="${pair%%=*}"; have="${pair#*=}"; saved=""
  for w in $want; do [ "${w%%=*}" = "$col" ] && saved="${w#*=}"; done
  if [ -z "$saved" ]; then echo "  $col: here $have, not in the file"
  elif [ "$saved" != "$have" ]; then echo "  $col: here $have, expected $saved"; fi
done
for w in $want; do
  case " $line " in *" ${w%%=*}="*) ;; *) echo "  ${w%%=*}: expected ${w#*=}, not in the answer here" ;; esac
done
echo "  to find the object: run db/checks/drift_detail.sql on both sides and compare the two outputs"
if [ "$production" -eq 1 ]; then
  read_on="$(sed -nE 's/^# read: ([0-9]{4}-[0-9]{2}-[0-9]{2})[[:space:]]*$/\1/p' "$expect" | tail -1)"
  echo "  $expect holds production's row as it was read on ${read_on:-an unknown day}. Never save the line above in it:"
  echo "  if a migration here has not gone live yet, the difference is expected; otherwise run db/checks/drift.sql on"
  echo "  production again and save what production answers, with the day"
else
  echo "  if the schema was changed on purpose (a new migration): save the line above in $expect"
fi
exit 1

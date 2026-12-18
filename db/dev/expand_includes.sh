#!/usr/bin/env bash
# Prints a migration with its include lines replaced by the files they name.
#   db/dev/expand_includes.sh FILE          the text, expanded
#   db/dev/expand_includes.sh --list FILE   only the included files, one per line, in order
# An include line is a whole line of exactly this form, starting in the first column:
#   -- include: db/functions/<file>.sql
# It is replaced by the CURRENT content of that file (see db/functions/README.md for what that means for an old
# migration). db/dev/local_db.sh and db/dev/make_paste.sh both expand through this script, so the local database
# and the text pasted into production are made the same way.
# A line that looks like an include but is not of that exact form, or names a file that does not exist, is refused
# (exit 1): left alone it would be an ordinary comment, and the function would silently not be loaded.
set -euo pipefail
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
export LC_ALL=C

list=0
if [ "${1:-}" = "--list" ]; then list=1; shift; fi
src="${1:-}"
if [ -z "$src" ] || [ $# -ne 1 ]; then echo "usage: $0 [--list] FILE" >&2; exit 2; fi
if [ ! -f "$src" ]; then echo "expand_includes: no such file: $src" >&2; exit 2; fi

# First pass: every include line must be well formed and name a file; nothing is printed until all are.
n=0; bad=0
while IFS= read -r line || [ -n "$line" ]; do
  n=$((n + 1))
  shopt -s nocasematch
  if [[ "$line" =~ ^[[:space:]]*--[[:space:]]*include[[:space:]]*: ]]; then
    shopt -u nocasematch
    if [[ "$line" =~ ^--\ include:\ (db/functions/[a-z0-9_]+\.sql)[[:space:]]*$ ]]; then
      if [ ! -f "$ROOT/${BASH_REMATCH[1]}" ]; then echo "expand_includes: $src line $n: no such file: ${BASH_REMATCH[1]}" >&2; bad=1; fi
    else
      echo "expand_includes: $src line $n: not of the form '-- include: db/functions/<file>.sql'" >&2; bad=1
    fi
  fi
  shopt -u nocasematch
done < "$src"
[ "$bad" -eq 0 ] || exit 1

while IFS= read -r line || [ -n "$line" ]; do
  if [[ "$line" =~ ^--\ include:\ (db/functions/[a-z0-9_]+\.sql)[[:space:]]*$ ]]; then
    if [ "$list" -eq 1 ]; then printf '%s\n' "${BASH_REMATCH[1]}"; else cat "$ROOT/${BASH_REMATCH[1]}"; fi
  elif [ "$list" -eq 0 ]; then
    printf '%s\n' "$line"
  fi
done < "$src"

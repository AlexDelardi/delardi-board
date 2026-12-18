#!/usr/bin/env bash
# Makes the one text to paste into the Supabase SQL Editor for a migration.
#   db/dev/make_paste.sh [-o FILE] <migration file>     the whole paste, printed or written to FILE
#   db/dev/make_paste.sh --body <migration file>        only the transaction, from "begin;" to "commit;"
# The paste stands on its own:
#   a header comment, "begin;", "set local lock_timeout = '5s';", the migration's own statements with every
#   "-- include: db/functions/<file>.sql" line replaced by that file, "commit;" and "notify pgrst, 'reload schema';".
# So a migration that changes a function holds only the include line, and the function's text lives once, in
# db/functions/. A function file reaches the paste only through an include line in the migration: a file named on
# the command line is refused, because the local test database would never have run it.
# db/dev/local_db.sh applies every migration in db/migrations/ by running the text of --body, so the local database
# gets a migration exactly as production will: the same statements, in one transaction, function bodies checked.
# Keep the paste with the owner's records, outside this repository: it is the text production was given (a later
# change to the same function changes what the include stands for here; see db/functions/README.md).
# Rules for the migration file:
#   * no transaction statement of its own (the paste adds the one transaction): "begin", "begin transaction",
#     "begin work", "start transaction", "commit", "end", "abort" or "rollback" as a statement is refused, in any
#     case and however it is spaced. A comment, a text in quotes and the body of a "do" block are not looked at, so
#     the "begin" and "end;" inside a do block are fine;
#   * its own first "set local lock_timeout = '5s';" is left out, because the paste already has it. Another value
#     is kept: it comes later and so wins.
# The header names the commit the paste was made from, and says so when files were changed since that commit.
# It also lists, for every included function, the fingerprint of its text (md5 of prosrc, as
# db/checks/drift.sql reads it), found by loading the files into the local test database in a transaction that is
# rolled back; the last lines of the paste hold a query that prints the same on production, to compare after the
# paste has run. Without the local database (db/dev/local_db.sh start) the paste is still made, and says so.
set -euo pipefail
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
# shellcheck source=db/dev/env.sh
. "$ROOT/db/dev/env.sh"

usage() {
  echo "usage: $0 [-o FILE] <migration file>" >&2
  echo "       $0 --body <migration file>" >&2
  echo "a function file is taken only through an include line in the migration, never from the command line" >&2
  exit 2
}
out=""; body_only=0
case "${1:-}" in
  -o) out="${2:-}"; [ -n "$out" ] || usage; shift 2 ;;
  --body) body_only=1; shift ;;
esac
mig="${1:-}"; [ -n "$mig" ] || usage; shift
if [ $# -ne 0 ]; then
  echo "make_paste: one migration file and nothing after it. A function file is not taken from the command line" >&2
  echo "  ($1): write the line '-- include: db/functions/<file>.sql' in the migration, so that the local test" >&2
  echo "  database runs the same text as production" >&2
  exit 2
fi
if [ ! -f "$mig" ]; then echo "make_paste: no such file: $mig" >&2; exit 2; fi

# a path as the repository writes it, when the file is inside it
rel() { local a; a="$(cd "$(dirname "$1")" && pwd)/$(basename "$1")"; case "$a" in "$ROOT"/*) echo "${a#"$ROOT"/}" ;; *) echo "$1" ;; esac; }

work="$(mktemp -d)"; trap 'rm -rf "$work"' EXIT

cp "$mig" "$work/migration.sql"
[ -z "$(tail -c 1 "$work/migration.sql")" ] || echo >> "$work/migration.sql"

# No transaction statement of its own. Only the migration's own text is looked at, not the included files. The text
# is read as PostgreSQL reads it: comments, texts in quotes and dollar-quoted bodies (a do block) are skipped, and
# what is left is cut into statements at each ";". A statement is refused by its first word.
own="$(python3 - "$work/migration.sql" <<'PY'
import re, sys
text = open(sys.argv[1], encoding='utf-8', errors='replace').read()
i, n, line = 0, len(text), 1
words, first_line, found = [], 0, []
depth, atomic = 0, False   # "create function ... begin atomic ... end": the ";" inside it do not end the statement

def close():
    global words, first_line, depth, atomic
    w = [x.lower() for x in words]
    if w:
        two = ' '.join(w[:2])
        if w[0] in ('begin', 'commit', 'end', 'abort') or two == 'start transaction' \
           or (w[0] == 'rollback' and two != 'rollback to'):
            found.append('%d: %s' % (first_line, ' '.join(words[:3])))
    words, first_line, depth, atomic = [], 0, 0, False

def add(word):
    global first_line
    if not first_line:
        first_line = line
    words.append(word)

while i < n:
    c = text[i]
    if c == '\n':
        line += 1; i += 1
    elif text.startswith('--', i):
        j = text.find('\n', i); i = n if j < 0 else j
    elif text.startswith('/*', i):
        level, i = 1, i + 2
        while i < n and level:
            if text.startswith('/*', i): level += 1; i += 2
            elif text.startswith('*/', i): level -= 1; i += 2
            else:
                if text[i] == '\n': line += 1
                i += 1
    elif c in '\'"':
        # E'...' also takes a backslash before a quote
        escapes = c == "'" and bool(words) and words[-1] in ('e', 'E') and text[i - 1] in 'eE'
        add("'text'")
        i += 1
        while i < n:
            if escapes and text[i] == '\\': i += 2; continue
            if text[i] == c:
                if i + 1 < n and text[i + 1] == c: i += 2; continue
                i += 1; break
            if text[i] == '\n': line += 1
            i += 1
    elif c == '$' and re.match(r'\$([A-Za-z_][A-Za-z_0-9]*)?\$', text[i:i + 70]):
        tag = re.match(r'\$([A-Za-z_][A-Za-z_0-9]*)?\$', text[i:i + 70]).group(0)
        j = text.find(tag, i + len(tag))
        j = n if j < 0 else j + len(tag)
        add('$body$')
        line += text.count('\n', i, j); i = j
    elif c == ';':
        i += 1
        if not (atomic and depth > 0): close()
    elif c.isalpha() or c == '_':
        word = re.match(r'\w+', text[i:i + 200]).group(0)
        low = word.lower()
        if low == 'atomic' and words and words[-1].lower() == 'begin' and words[0].lower() == 'create':
            atomic, depth = True, 1
        elif atomic and low == 'case': depth += 1
        elif atomic and low == 'end': depth -= 1
        add(word); i += len(word)
    elif c.isspace():
        i += 1
    else:
        add(c); i += 1
close()
print('\n'.join(found))
PY
)"
if [ -n "$own" ]; then
  echo "make_paste: $(rel "$mig") has a transaction statement of its own (begin, start transaction, commit, end," >&2
  echo "  abort or rollback); a migration has none, the paste adds the one transaction:" >&2
  sed 's/^/  line /' <<<"$own" >&2; exit 1
fi

included="$("$ROOT/db/dev/expand_includes.sh" --list "$work/migration.sql")" || exit 1
twice="$(sort <<<"$included" | uniq -d)"
if [ -n "$twice" ]; then echo "make_paste: included more than once: $(paste -sd' ' - <<<"$twice")" >&2; exit 1; fi

# The migration's own first lock_timeout line of 5s goes; the paste has it already.
awk -v q="'" '!done && tolower($0) ~ ("^[ \t]*set[ \t]+local[ \t]+lock_timeout[ \t]*(=|to)[ \t]*" q " *5s *" q "[ \t]*;[ \t]*$") { done = 1; next }
     { print }' "$work/migration.sql" > "$work/stripped.sql"
"$ROOT/db/dev/expand_includes.sh" "$work/stripped.sql" > "$work/body.sql"

# The transaction itself. db/dev/local_db.sh runs exactly this text for a migration in db/migrations/.
{
  echo "begin;"
  echo "set local lock_timeout = '5s';"
  cat "$work/body.sql"
  echo "commit;"
} > "$work/transaction.sql"
if [ "$body_only" -eq 1 ]; then cat "$work/transaction.sql"; exit 0; fi

# The commit the paste is made from, so that a kept paste can be traced to the state of the repository.
if made_at="$(git -C "$ROOT" rev-parse --short HEAD 2>/dev/null)"; then
  [ -z "$(git -C "$ROOT" status --porcelain 2>/dev/null)" ] || made_at="$made_at + uncommitted changes"
else
  made_at="unknown (not a git checkout)"
fi

# The fingerprints: load the included files into the local database, read the functions this transaction wrote
# (their row carries the transaction's number), roll back. Function bodies are not checked against the tables in
# this one step, since the migration's own new tables are not there in it; the paste itself runs with the check on.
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
  echo "-- Made at commit: $made_at"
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
  cat "$work/transaction.sql"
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

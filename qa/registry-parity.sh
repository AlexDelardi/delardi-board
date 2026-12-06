#!/usr/bin/env bash
# ui/registry.json (the kit's built-in copy of the tool list) must equal what hub_registry() returns, as parsed JSON.
# Reads the local test database (db/dev/env.sh); start it first (db/dev/local_db.sh start). Run: qa/registry-parity.sh
cd "$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)" || exit 2
. db/dev/env.sh
err="$(mktemp)"; trap 'rm -f "$err"' EXIT
db="$("${PSQL_CMD[@]}" -v ON_ERROR_STOP=1 -At -c 'select public.hub_registry()' 2>"$err")" || { echo "registry-parity: cannot read hub_registry() from the local database: $(head -c 400 "$err")"; echo "0 passed, 1 failed"; exit 1; }
if [ -z "$db" ]; then echo "registry-parity: hub_registry() returned nothing"; echo "0 passed, 1 failed"; exit 1; fi
DB_JSON="$db" python3 - <<'PY'
import json, os, sys
try:
    want = json.loads(os.environ['DB_JSON'])
except ValueError as e:
    print('registry-parity: hub_registry() did not return JSON: %s' % e)
    print('0 passed, 1 failed')
    sys.exit(1)
have = json.load(open('ui/registry.json', encoding='utf-8'))
if want == have:
    print('1 passed, 0 failed')
    sys.exit(0)
def walk(a, b, path):
    if isinstance(a, dict) and isinstance(b, dict):
        for k in sorted(set(a) | set(b)):
            if k not in a: print('only in ui/registry.json: %s.%s' % (path, k))
            elif k not in b: print('only in the database: %s.%s' % (path, k))
            else: walk(a[k], b[k], path + '.' + k)
    elif isinstance(a, list) and isinstance(b, list) and len(a) == len(b):
        for i, (x, y) in enumerate(zip(a, b)): walk(x, y, '%s[%d]' % (path, i))
    elif a != b:
        print('%s: database %s, ui/registry.json %s' % (path, json.dumps(a, ensure_ascii=False), json.dumps(b, ensure_ascii=False)))
walk(want, have, '$')
print('0 passed, 1 failed')
sys.exit(1)
PY

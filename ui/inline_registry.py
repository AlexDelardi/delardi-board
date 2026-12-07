# The tool list for the kit (ui/registry.js with ui/registry.json as its built-in copy). Every tool's build.py calls
# registry_js() and inlines the result after ui/hub.js and before ui/tools.js, the home page's (home/src/build.py) included.
import html
import json
import pathlib
import re
import sys

UI = pathlib.Path(__file__).resolve().parent
NAME = re.compile(r'^[a-z]{2,20}$')
MARK = '/*__KIT_REGISTRY__*/[]'


def registry_js():
    src = (UI / 'registry.js').read_text(encoding='utf-8')
    assert src.count(MARK) == 1, 'the registry marker must appear exactly once in ui/registry.js'
    data = json.loads((UI / 'registry.json').read_text(encoding='utf-8'))
    assert isinstance(data, list) and data, 'ui/registry.json must be a non-empty list'
    # one line; "</" and U+2028/2029 cannot end a script or a string early
    text = json.dumps(data, ensure_ascii=False, separators=(',', ':'))
    text = text.replace('</', '<\\/').replace('\u2028', '\\u2028').replace('\u2029', '\\u2029')
    return src.replace(MARK, text)


# The old addresses. A tool that was renamed keeps its old folder with one small page that goes to the new address at once
# (GitHub Pages cannot forward by itself), so bookmarks and home-screen icons never end on "page not found". There is one
# page per alias in ui/registry.json. The destination is fixed ("../<id>/"); only the query and the place of the address
# that was opened are carried over, and nothing in them decides where the page goes.
FORWARD = '''<!DOCTYPE html>
<html lang="en" translate="no">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex, nofollow">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'; base-uri 'none'; form-action 'none'">
<title>Delardi</title>
<script>location.replace("../{id}/" + location.search + location.hash);</script>
<style>body{{margin:0;padding:32px 20px;font:18px/1.5 system-ui,sans-serif;color:#001A4A;background:#EEF1F7}}a{{color:#082966}}</style>
</head>
<body>
<p><a href="../{id}/">This tool has moved, open {en} / Инструмент переехал, открыть: {ru}</a></p>
</body>
</html>
'''


def forward_pages(root=None):
    """{relative path: text} of every forwarding page the registry asks for."""
    root = pathlib.Path(root) if root else UI.parent
    data = json.loads((root / 'ui' / 'registry.json').read_text(encoding='utf-8'))
    if not isinstance(data, list):
        raise ValueError('ui/registry.json must be a list of tools')
    ids = [t.get('id') for t in data]
    for i in ids:
        if not isinstance(i, str) or not NAME.match(i):
            raise ValueError('a tool id must match ^[a-z]{2,20}$: %r' % (i,))
    seen = set()
    pages = {}
    for tool in data:
        for alias in tool.get('aliases', []):
            if not isinstance(alias, str) or not NAME.match(alias):
                raise ValueError('an alias must match ^[a-z]{2,20}$: %r' % (alias,))
            if alias in ids:
                raise ValueError('an alias must not be a tool id: %r' % (alias,))
            if alias in seen:
                raise ValueError('an alias is used twice: %r' % (alias,))
            seen.add(alias)
            en, ru = tool['short']['en'], tool['short']['ru']
            pages[alias + '/index.html'] = FORWARD.format(id=tool['id'], en=html.escape(en), ru=html.escape(ru))
    return pages


def write_forward_pages(root=None):
    """Writes <alias>/index.html for every alias in ui/registry.json; returns the paths written."""
    root = pathlib.Path(root) if root else UI.parent
    written = []
    for rel, text in forward_pages(root).items():
        p = root / rel
        p.parent.mkdir(parents=True, exist_ok=True)
        p.write_text(text, encoding='utf-8', newline='\n')
        written.append(rel)
    return written


PRODUCTION_CHECK = """select
  (select count(*) from public.app_tools where active) as registry_rows,
  (select count(*) from public.usage_logins where tool in ('sales', 'stock', 'perf'))
    + (select count(*) from public.editor_sessions where last_tool in ('sales', 'stock', 'perf')) as old_labels_left,
  (select count(*) from public.app_news) as news_rows,
  (select count(*) from public.lock_open_objects() o where o.kind = 'function') as functions_open,
  (select count(*) from public.lock_open_objects() o where o.kind = 'relation') as relations_open,
  (select count(*) from public.lock_open_objects() o where o.kind = 'sequence') as sequences_open,
  (select public.hub_registry() = '{registry}'::jsonb) as registry_matches;
"""


def production_check_sql(registry_path=None):
    """The one read-only statement for the production check: counts, and whether hub_registry() equals the registry file."""
    path = pathlib.Path(registry_path) if registry_path else UI / 'registry.json'
    data = json.loads(path.read_text(encoding='utf-8'))
    if not isinstance(data, list) or not data:
        raise ValueError('the registry file must be a non-empty list')
    text = json.dumps(data, ensure_ascii=False, separators=(',', ':')).replace("'", "''")
    return PRODUCTION_CHECK.replace('{registry}', text)


if __name__ == '__main__':
    if sys.argv[1:] == ['--production-check']:
        sys.stdout.write(production_check_sql())
        sys.exit(0)
    if sys.argv[1:]:
        sys.exit('usage: inline_registry.py [--production-check]')
    for rel in write_forward_pages():
        print('wrote', rel)

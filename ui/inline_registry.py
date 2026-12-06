# The tool list for the kit (ui/registry.js with ui/registry.json as its built-in copy). Every tool's build.py calls
# registry_js() and inlines the result after ui/hub.js and before ui/tools.js; ui/inline_hub.py puts it into the home page.
import json
import pathlib

UI = pathlib.Path(__file__).resolve().parent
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
    pages = {}
    for tool in data:
        for alias in tool.get('aliases', []):
            assert alias != tool['id'], 'an alias must differ from the tool id: ' + alias
            pages[alias + '/index.html'] = FORWARD.format(id=tool['id'], en=tool['short']['en'], ru=tool['short']['ru'])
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


if __name__ == '__main__':
    for rel in write_forward_pages():
        print('wrote', rel)

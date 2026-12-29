# Builds labels/index.html: one self-contained file — the page, its script and the
# brand marks as data URIs. Run it from this folder: python3 build.py
# Same mechanism as tasks/src/build.py.
import base64, pathlib, sys

HERE = pathlib.Path(__file__).resolve().parent
CANDIDATES = [HERE.parent.parent / 'brand', pathlib.Path('/mnt/user-data/uploads/delardi-board/brand')]
B = next((p for p in CANDIDATES if (p / 'wordmark_white.svg').exists()), None)
if B is None:
    sys.exit('brand marks not found — looked in: ' + ', '.join(str(p) for p in CANDIDATES))
uri = lambda f: ('data:image/svg+xml;base64,' if f.endswith('.svg') else 'data:image/png;base64,') + base64.b64encode((B / f).read_bytes()).decode()

t = (HERE / 'template.html').read_text(encoding='utf-8')
js = (HERE / 'app.js').read_text(encoding='utf-8')
# The shared UI kit (ui/kit.css) is inlined, never copied into this folder.
KIT = HERE.parent.parent / 'ui'
assert (KIT / 'kit.css').exists(), 'ui/kit.css must exist'
assert t.count('/*__KIT_CSS__*/') == 1, 'the kit marker must appear exactly once in template.html'
t = t.replace('/*__KIT_CSS__*/', (KIT / 'kit.css').read_text(encoding='utf-8'))
# The page's own styles: css/, a file per part, joined in this order at the marker. The list and the folder must agree, as
# MODULES and the folder must: a file nobody lists would be a style that never reaches the page.
# tags.css is the drawn tag's (tagdraw.js), preview.css the preview of the tags and the question after a print (printing.js);
# print.css comes last.
STYLES = ['base.css', 'list.css', 'tags.css', 'preview.css', 'print.css']
assert sorted(f.name for f in (HERE / 'css').glob('*.css')) == sorted(STYLES), 'STYLES in build.py and the files in css/ differ'
assert t.count('/*__TOOL_CSS__*/') == 1, 'the styles marker must appear exactly once in template.html'
t = t.replace('/*__TOOL_CSS__*/', '\n'.join((HERE / 'css' / f).read_text(encoding='utf-8').removesuffix('\n') for f in STYLES))
# In this order, before the init marker of app.js: the kit, what draws a tag (the QR, its words, the drawing), then the
# page's own: the words, the state and the calls, the screen, the preview with the print and its record.
# the tool list (ui/registry.json) goes in as ui/registry.js, after hub.js
sys.path.insert(0, str(KIT))
from inline_registry import registry_js
MODULES = ['../../ui/hub.js', '../../ui/registry.js', '../../ui/layer.js', '../../ui/dialog.js', '../../ui/confirm.js', '../../ui/undo.js', '../../ui/unsaved.js', '../../ui/back.js', '../../ui/shell.js', '../../ui/season.js', 'qr.js', 'tagwords.js', 'tagdraw.js', 'words.js', 'data.js', 'list.js', 'printing.js']
assert sorted(m for m in MODULES if '/' not in m) == sorted(f.name for f in HERE.glob('*.js') if f.name != 'app.js'), 'MODULES in build.py and the scripts of the folder differ'
parts = []
for m in MODULES:
    if m == '../../ui/registry.js':
        parts.append(registry_js())
        continue
    f = (HERE / m).resolve()
    if not f.exists():
        raise SystemExit(m + ' is required')
    parts.append(f.read_text(encoding='utf-8'))
MARK = '/* -------------------------------------------------------------------- init */'
assert js.count(MARK) == 1, 'init marker must appear exactly once in app.js'
js = js.replace(MARK, '\n'.join(parts) + '\n' + MARK)

TOKENS = {
    '__WORDMARK__': uri('wordmark_white.svg'),   # vector master, DELARDI alone (crisp at header size)
    '__FAVICON__': uri('favicon.png'),
}
for k, v in TOKENS.items():
    t = t.replace(k, v)
    js = js.replace(k, v)
assert t.count('__SCRIPT__') == 1
out = t.replace('__SCRIPT__', js)
for tok in list(TOKENS) + ['__SCRIPT__']:
    assert tok not in out, tok

# In the repository the page sits one level up (labels/index.html); in a loose
# workspace it goes to dist/, so nothing is written over by accident.
dest = HERE.parent / 'index.html' if (HERE.parent / 'index.html').exists() or HERE.name == 'src' else None
if dest is None:
    (HERE / 'dist').mkdir(exist_ok=True)
    dest = HERE / 'dist' / 'index.html'
# the Christmas images for ui/season.js (ui/season_art.py)
import sys as _sys
_sys.path.insert(0, str(HERE.parent.parent / 'ui'))
from season_art import season_inline
out = season_inline(out)
# no working notes in the shipped page: comments are taken out (ui/strip_comments.py)
from strip_comments import strip_page
out = strip_page(out)

dest.write_text(out, encoding='utf-8', newline='\n')
print('built', dest, len(out), 'bytes')

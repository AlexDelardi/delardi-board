# Builds inventory/index.html: one self-contained file — the page, its script and the
# brand marks as data URIs. Run it from this folder: python3 build.py
# Same mechanism as registry/src/build.py.
import base64, pathlib, sys

HERE = pathlib.Path(__file__).resolve().parent
CANDIDATES = [HERE.parent.parent / 'brand', pathlib.Path('/mnt/user-data/uploads/delardi-board/brand')]
B = next((p for p in CANDIDATES if (p / 'wordmark_white.svg').exists()), None)
if B is None:
    sys.exit('brand marks not found — looked in: ' + ', '.join(str(p) for p in CANDIDATES))
uri = lambda f: ('data:image/svg+xml;base64,' if f.endswith('.svg') else 'data:image/png;base64,') + base64.b64encode((B / f).read_bytes()).decode()

t = (HERE / 'template.html').read_text(encoding='utf-8')
js = (HERE / 'app.js').read_text(encoding='utf-8')
# The shared UI kit (ui/kit.css, ui/xlsx.js) is inlined, never copied into this folder.
KIT = HERE.parent.parent / 'ui'
assert (KIT / 'kit.css').exists() and (KIT / 'xlsx.js').exists(), 'ui/kit.css and ui/xlsx.js must exist'
assert t.count('/*__KIT_CSS__*/') == 1, 'the kit marker must appear exactly once in template.html'
t = t.replace('/*__KIT_CSS__*/', (KIT / 'kit.css').read_text(encoding='utf-8'))
# The tool's own styles, after the kit's, one file per screen (css/). In this order: base.css first (the page, its header
# and what several screens share), then the screens, whose rules do not touch one another, then print.css (paper).
STYLES = ['base.css', 'list.css', 'review.css', 'piece.css', 'import.css', 'print.css']
assert sorted(f.name for f in (HERE / 'css').glob('*.css')) == sorted(STYLES), 'a file in css/ is not named in STYLES, or the other way round'
assert t.count('/*__TOOL_CSS__*/') == 1, 'the marker of the tool\'s own styles must appear exactly once in template.html'
t = t.replace('/*__TOOL_CSS__*/', '\n'.join((HERE / 'css' / f).read_text(encoding='utf-8') for f in STYLES))
# In this order, before the init marker. piece.js (Task 4), review.js (Task 5)
# and export.js (Task 6) arrive later; whatever is not there yet is skipped.
# ui/xlsx.js (the kit's workbook writer) goes in just before export.js.
# the tool list (ui/registry.json) goes in as ui/registry.js, after hub.js
sys.path.insert(0, str(KIT))
from inline_registry import registry_js
MODULES = ['../../ui/hub.js', '../../ui/registry.js', '../../ui/layer.js', '../../ui/dialog.js', '../../ui/confirm.js', '../../ui/undo.js', '../../ui/unsaved.js', '../../ui/back.js', '../../ui/shell.js', '../../ui/fold.js', '../../ui/season.js', 'list.js', 'listx.js', 'piece.js', 'editor.js', 'photos.js', 'more.js', 'review.js', 'samedesign.js', 'diffs.js', '../../ui/xlsx.js', 'export.js', '../../ui/xlsxread.js', 'import.js']
parts = []
for m in MODULES:
    if m == '../../ui/registry.js':
        parts.append(registry_js())
        continue
    f = (HERE / m).resolve()
    if not f.exists():
        assert 'ui/' not in m and m not in ('list.js', 'export.js'), m + ' is required'
        print('note: skipped', m, '(not there yet)')
        continue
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

# In the repository the page sits one level up (inventory/index.html); in a loose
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

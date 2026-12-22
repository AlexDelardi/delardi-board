# Builds catalogue/index.html: one self-contained file — the page, its script
# and the brand marks as data URIs. Run it from this folder: python3 build.py
import base64, pathlib, sys

HERE = pathlib.Path(__file__).resolve().parent
CANDIDATES = [HERE.parent.parent / 'brand', pathlib.Path('/mnt/user-data/uploads/delardi-board/brand')]
B = next((p for p in CANDIDATES if (p / 'wordmark_white.svg').exists()), None)
if B is None:
    sys.exit('brand marks not found — looked in: ' + ', '.join(str(p) for p in CANDIDATES))
uri = lambda f: ('data:image/svg+xml;base64,' if f.endswith('.svg') else 'data:image/png;base64,') + base64.b64encode((B / f).read_bytes()).decode()

t = (HERE / 'template.html').read_text(encoding='utf-8')
js = (HERE / 'app.js').read_text(encoding='utf-8')
# the tool list (ui/registry.json), inlined after hub.js
sys.path.insert(0, str(HERE.parent.parent / 'ui'))
from inline_registry import registry_js
MODULES = ['list.js', 'filters.js', 'model.js', 'floor.js', 'selection.js', 'sheet.js', 'pdf.js']
# the styles, one file per part of the tool, in this order (a later file wins over an earlier one)
STYLES = ['base.css', 'grid.css', 'design.css', 'selection.css', 'panels.css']
assert t.count('/*__CSS__*/') == 1
t = t.replace('/*__CSS__*/\n', '\n'.join((HERE / 'css' / s).read_text(encoding='utf-8') for s in STYLES))
MARK = '/* -------------------------------------------------------------------- init */'
assert js.count(MARK) == 1
# the kit's sign-in, tool list, top bar, menu and dialog (ui/), as in every other tool: hub.js, registry,
# layer.js, dialog.js, confirm.js, undo.js, unsaved.js (the confirm, the undo bar, unsaved typing), shell.js
UI = HERE.parent.parent / 'ui'
kit = lambda f: (UI / f).read_text(encoding='utf-8')
js = js.replace(MARK, '\n'.join([kit('hub.js'), registry_js(), kit('layer.js'), kit('dialog.js'), kit('confirm.js'), kit('undo.js'), kit('unsaved.js'), kit('back.js'), kit('shell.js'), kit('season.js')]) + '\n' + '\n'.join((HERE / m).read_text(encoding='utf-8') for m in MODULES) + '\n' + MARK)
# __WORDMARK__: the bar's wordmark (ui/shell.js), the vector master, DELARDI alone; the navy one and the monogram are for
# the client's sheet (print and PDF)
for tok, f in [('__WORDMARK_NAVY__', 'wordmark_navy.png'), ('__WORDMARK__', 'wordmark_white.svg'), ('__MONO_NAVY__', 'monogram_navy.png')]:
    js = js.replace(tok, uri(f))
t = t.replace('__FAVICON__', uri('favicon.png'))
# The kit's styles (ui/kit.css), whole and before the page's own: css/base.css says where. The v4 look in it is off until a
# page asks for it (class="v4" on <html>, template.html).
css = kit('kit.css')
assert '/* ---- the v4 look' in css and '/* ---- end of the v4 look ---- */' in css, 'ui/kit.css: the v4 look is missing'
assert '<html lang="en" class="v4"' in t, 'template.html: the page must ask for the v4 look'
assert t.count('/*__KIT_CSS__*/') == 1
t = t.replace('/*__KIT_CSS__*/', css)
out = t.replace('__SCRIPT__', js)
for tok in ['__WORDMARK__', '__WORDMARK_NAVY__', '__FAVICON__', '__MONO_NAVY__', '__SCRIPT__', '__KIT_CSS__', '__CSS__']:
    assert tok not in out, tok

# the Christmas images for ui/season.js (ui/season_art.py)
import sys as _sys
_sys.path.insert(0, str(HERE.parent.parent / 'ui'))
from season_art import season_inline
out = season_inline(out)
# no working notes in the shipped page: comments are taken out (ui/strip_comments.py)
from strip_comments import strip_page
out = strip_page(out)

dest = HERE.parent / 'index.html'
dest.write_text(out, encoding='utf-8', newline='\n')
print('built', dest, len(out), 'bytes')

# Builds crm/index.html: one self-contained file — the page, its script and the
# brand marks as data URIs. Run it from this folder: python3 build.py
import base64, pathlib, sys

HERE = pathlib.Path(__file__).resolve().parent
# The brand marks live in the repository (crm/src -> ../../brand); a workspace
# that only holds a copy of this folder can point BRAND somewhere else.
CANDIDATES = [HERE.parent.parent / 'brand', pathlib.Path('/mnt/user-data/uploads/delardi-board/brand')]
B = next((p for p in CANDIDATES if (p / 'wordmark_white.svg').exists()), None)
if B is None:
    sys.exit('brand marks not found — looked in: ' + ', '.join(str(p) for p in CANDIDATES))
uri = lambda f: ('data:image/svg+xml;base64,' if f.endswith('.svg') else 'data:image/png;base64,') + base64.b64encode((B / f).read_bytes()).decode()

t = (HERE / 'template.html').read_text(encoding='utf-8')
# the words first: app.js reads them, the other scripts add theirs
js = (HERE / 'words.js').read_text(encoding='utf-8') + '\n' + (HERE / 'app.js').read_text(encoding='utf-8')
# The kit's stylesheet whole, then the CRM's own, one file a screen (css/), in this order: a rule for one screen stands in
# that screen's file, and the files after base.css may overrule it, not the other way round.
STYLES = ['base.css', 'list.css', 'client.css', 'forms.css', 'cockpit.css', 'insights.css', 'print.css']
assert sorted(f.name for f in (HERE / 'css').glob('*.css')) == sorted(STYLES), 'a file in css/ is not named in STYLES, or the other way round'
assert t.count('/*__TOOL_CSS__*/') == 1, 'the marker of the tool\'s own styles must appear exactly once in template.html'
t = t.replace('/*__TOOL_CSS__*/', '\n'.join((HERE / 'css' / f).read_text(encoding='utf-8').removesuffix('\n') for f in STYLES))
# the tool list (ui/registry.json), inlined after hub.js
sys.path.insert(0, str(HERE.parent.parent / 'ui'))
from inline_registry import registry_js
# After app.js, in this order: parts.js first, what every screen is built of. What a script does while it is read (a listener, a word, a push to another's list) needs
# only what stands before it: list.js and record.js before listx.js, floor.js before all that ask what device it is,
# sheet.js before personal.js, telegram.js before insights-telegram.js. Of two words for the same English the later holds.
MODULES = ['parts.js', 'list.js', 'record.js', 'insights.js', 'cockpit.js', 'refresh-words.js', 'floor.js', 'typing.js', 'quick.js', 'purchases.js', 'reservations.js', 'sheet.js', 'idle.js',
           'telegram.js', 'insights-telegram.js', 'personal.js', 'overview.js', 'listx.js', 'addclient.js', 'addlayer.js', 'xlsx.js', 'export.js']
assert sorted(f.name for f in HERE.glob('*.js')) == sorted(MODULES + ['words.js', 'app.js']), 'a script of this folder is not named in MODULES, or the other way round'
ins = '\n'.join((HERE / m).read_text(encoding='utf-8') for m in MODULES)
# the kit's sign-in, tool list, top bar, menu and dialog (ui/), as in every other tool: hub.js, registry,
# layer.js, dialog.js, confirm.js, undo.js, unsaved.js (the confirm, the undo bar, unsaved typing), shell.js
UI = HERE.parent.parent / 'ui'
kit = lambda f: (UI / f).read_text(encoding='utf-8')
ins = '\n'.join([kit('hub.js'), registry_js(), kit('layer.js'), kit('dialog.js'), kit('confirm.js'), kit('undo.js'), kit('unsaved.js'), kit('back.js'), kit('shell.js'), kit('fold.js'), kit('season.js'), ins])
MARK = '/* -------------------------------------------------------------------- init */'
assert js.count(MARK) == 1
js = js.replace(MARK, ins + '\n' + MARK)
js = js.replace('__WORDMARK__', uri('wordmark_white.svg'))   # the bar's wordmark (ui/shell.js): the vector master, DELARDI alone
t = t.replace('__FAVICON__', uri('favicon.png'))
assert t.count('/*__KIT_CSS__*/') == 1, 'the kit marker must appear exactly once in template.html'
t = t.replace('/*__KIT_CSS__*/', kit('kit.css'))
out = t.replace('__SCRIPT__', js)
for tok in ['__WORDMARK__', '__FAVICON__', '__SCRIPT__', '__KIT_CSS__', '__TOOL_CSS__']:
    assert tok not in out, tok

# In the repository the page sits one level up (crm/index.html); in a loose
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

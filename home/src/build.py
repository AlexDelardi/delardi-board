# Builds the home page, the site's index.html at the root of the repository: one self-contained file — the page, the
# kit (ui/kit.css, hub.js, the tool list, layer.js, dialog.js, confirm.js, undo.js, unsaved.js, shell.js, season.js),
# its own script and the brand marks as data URIs. Run it from anywhere: python3 home/src/build.py
# (qa/check-builds.py fails when index.html differs)
import base64, pathlib, sys

HERE = pathlib.Path(__file__).resolve().parent
ROOT = HERE.parent.parent
B = ROOT / 'brand'
UI = ROOT / 'ui'
for f in ['wordmark_white.svg', 'favicon.png', 'monogram_navy.png']:
    if not (B / f).exists():
        sys.exit('brand mark not found: ' + str(B / f))
uri = lambda f: ('data:image/svg+xml;base64,' if f.endswith('.svg') else 'data:image/png;base64,') + base64.b64encode((B / f).read_bytes()).decode()

t = (HERE / 'template.html').read_text(encoding='utf-8')
js = (HERE / 'app.js').read_text(encoding='utf-8')
css = (HERE / 'home.css').read_text(encoding='utf-8')
for m in ['kit.css', 'hub.js', 'registry.js', 'layer.js', 'dialog.js', 'confirm.js', 'undo.js', 'unsaved.js', 'back.js', 'shell.js', 'season.js']:
    assert (UI / m).exists(), 'ui/' + m + ' is required'
assert t.count('/*__KIT_CSS__*/') == 1 and t.count('/*__HOME_CSS__*/') == 1, 'the style markers must appear once each in template.html'
t = t.replace('/*__KIT_CSS__*/', (UI / 'kit.css').read_text(encoding='utf-8')).replace('/*__HOME_CSS__*/', css)

# the kit, in the order every tool inlines it, then the page's own code (at the init marker)
sys.path.insert(0, str(UI))
from inline_registry import registry_js
from season_art import season_inline
from strip_comments import strip_page
kit = lambda f: (UI / f).read_text(encoding='utf-8')
MARK = '/* -------------------------------------------------------------------- init */'
assert js.count(MARK) == 1, 'init marker must appear exactly once in app.js'
js = js.replace(MARK, '\n'.join([kit('hub.js'), registry_js(), kit('layer.js'), kit('dialog.js'), kit('confirm.js'), kit('undo.js'), kit('unsaved.js'), kit('back.js'), kit('shell.js'), kit('season.js')]) + '\n' + MARK)

TOKENS = {
    '__WORDMARK__': uri('wordmark_white.svg'),   # the bar's and the lock card's wordmark: the vector master, DELARDI alone
    '__FAVICON__': uri('favicon.png'),
    '__MONO_NAVY__': uri('monogram_navy.png'),
}
for k, v in TOKENS.items():
    t = t.replace(k, v)
    js = js.replace(k, v)
assert t.count('__SCRIPT__') == 1
out = t.replace('__SCRIPT__', js)
out = season_inline(out)   # the Christmas images for ui/season.js
for tok in list(TOKENS) + ['__SCRIPT__', '__XMAS_']:
    assert tok not in out, tok
# no working notes in the shipped page: comments are taken out (ui/strip_comments.py)
out = strip_page(out)

dest = ROOT / 'index.html'
dest.write_text(out, encoding='utf-8', newline='\n')
print('built', dest, len(out), 'bytes')

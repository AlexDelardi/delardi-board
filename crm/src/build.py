# Builds crm/index.html: one self-contained file — the page, its script and the
# brand marks as data URIs. Run it from this folder: python3 build.py
import base64, pathlib, sys

HERE = pathlib.Path(__file__).resolve().parent
# The brand marks live in the repository (crm/src -> ../../brand); a workspace
# that only holds a copy of this folder can point BRAND somewhere else.
CANDIDATES = [HERE.parent.parent / 'brand', pathlib.Path('/mnt/user-data/uploads/delardi-board/brand')]
B = next((p for p in CANDIDATES if (p / 'wordmark_white.png').exists()), None)
if B is None:
    sys.exit('brand marks not found — looked in: ' + ', '.join(str(p) for p in CANDIDATES))
uri = lambda f: 'data:image/png;base64,' + base64.b64encode((B / f).read_bytes()).decode()

t = (HERE / 'template.html').read_text(encoding='utf-8')
js = (HERE / 'app.js').read_text(encoding='utf-8')
# the tool list (ui/registry.json), inlined after hub.js and before tools.js
sys.path.insert(0, str(HERE.parent.parent / 'ui'))
from inline_registry import registry_js
MODULES = ['insights.js', 'cockpit.js', 'refresh-words.js', 'floor.js', 'mobile.js', 'telegram.js', 'personal.js', 'listx.js', 'addclient.js', 'xlsx.js', 'export.js']
ins = '\n'.join((HERE / m).read_text(encoding='utf-8') for m in MODULES)
# the shared tool switcher (ui/tools.js), as in every other tool
ins = (HERE.parent.parent / 'ui' / 'hub.js').read_text(encoding='utf-8') + '\n' + registry_js() + '\n' + (HERE.parent.parent / 'ui' / 'tools.js').read_text(encoding='utf-8') + '\n' + (HERE.parent.parent / 'ui' / 'season.js').read_text(encoding='utf-8') + '\n' + ins
MARK = '/* -------------------------------------------------------------------- init */'
assert js.count(MARK) == 1
js = js.replace(MARK, ins + '\n' + MARK)
js = js.replace('__WORDMARK__', uri('wordmark_white.png'))
t = t.replace('__FAVICON__', uri('favicon.png')).replace('__MONO_NAVY__', uri('monogram_navy.png')).replace('__MONO_WHITE__', uri('monogram_white.png'))
out = t.replace('__SCRIPT__', js)
for tok in ['__WORDMARK__', '__FAVICON__', '__MONO_NAVY__', '__MONO_WHITE__', '__SCRIPT__']:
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

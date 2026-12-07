# Puts ui/hub.js (the single sign-in) and ui/registry.js (the tool list, after it) into the home page (index.html), which has no build of its own. The tools get it
# through their own builds. Run it from anywhere after changing ui/hub.js:  python3 ui/inline_hub.py
import pathlib, sys

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent))
from inline_registry import registry_js

ROOT = pathlib.Path(__file__).resolve().parent.parent
A, B = '/* ---- ui/hub.js (built by ui/inline_hub.py) ---- */', '/* ---- end ui/hub.js ---- */'
block = A + '\n' + (ROOT / 'ui' / 'hub.js').read_text(encoding='utf-8').rstrip('\n') + '\n' + B
p = ROOT / 'index.html'
s = p.read_text(encoding='utf-8')
if A in s:
    s = s[:s.index(A)] + block + s[s.index(B) + len(B):]
else:
    i = s.index('<script>') + len('<script>\n')
    s = s[:i] + block + '\n' + s[i:]
p.write_text(s, encoding='utf-8', newline='\n')

# ui/registry.js, with its built-in copy of the tool list, goes right after the hub.js block
RA, RB = '/* ---- ui/registry.js (built by ui/inline_registry.py) ---- */', '/* ---- end ui/registry.js ---- */'
rblock = RA + '\n' + registry_js().rstrip('\n') + '\n' + RB
s = p.read_text(encoding='utf-8')
if RA in s:
    s = s[:s.index(RA)] + rblock + s[s.index(RB) + len(RB):]
else:
    i = s.index(B) + len(B)
    s = s[:i] + '\n' + rblock + s[i:]
p.write_text(s, encoding='utf-8', newline='\n')
print('hub.js and registry.js written into index.html')

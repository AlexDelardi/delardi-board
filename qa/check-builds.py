"""Rebuild and compare generated pages, restoring originals if a build drifts."""
from pathlib import Path
import importlib.util
import subprocess
import sys

root = Path(__file__).resolve().parent.parent
failed = False
# The tools are found from their build scripts (<tool>/src/build.py), as qa/run-all.sh finds them, so a new tool
# is never forgotten. The home page (home/src/build.py) is the site's own front page: it is written at the root.
for tool in sorted(b.parent.parent.name for b in root.glob('*/src/build.py')):
    page = root / 'index.html' if tool == 'home' else root / tool / 'index.html'
    before = page.read_bytes()
    try:
        subprocess.run([sys.executable, str(root / tool / 'src/build.py')], check=True)
        if page.read_bytes() != before:
            failed = True
            print(f'FAIL {tool}: generated page differs; rebuild and include it in the change.')
        else:
            print(f'PASS {tool}: generated page matches source.')
    finally:
        page.write_bytes(before)

# The old addresses: every alias in ui/registry.json must have its forwarding page, exactly as ui/inline_registry.py
# (python3 ui/inline_registry.py) writes it, so a rename cannot be forgotten. Nothing is written here.
spec = importlib.util.spec_from_file_location('inline_registry', root / 'ui' / 'inline_registry.py')
registry = importlib.util.module_from_spec(spec)
spec.loader.exec_module(registry)
try:
    forward = registry.forward_pages(root)
except (ValueError, KeyError, TypeError, OSError) as e:
    failed = True
    forward = {}
    print(f'FAIL forwarding pages: ui/registry.json is refused: {e}')
for rel, text in sorted(forward.items()):
    alias = rel.split('/')[0]
    page = root / rel
    if not page.is_file():
        failed = True
        print(f'FAIL {alias}: forwarding page is missing; run python3 ui/inline_registry.py and include it in the change.')
    elif page.read_bytes() != text.encode('utf-8'):
        failed = True
        print(f'FAIL {alias}: forwarding page differs; run python3 ui/inline_registry.py and include it in the change.')
    else:
        print(f'PASS {alias}: forwarding page matches the registry.')
sys.exit(1 if failed else 0)

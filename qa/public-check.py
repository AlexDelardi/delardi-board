"""Keeps the public repository free of what must not be public.

Run from anywhere:  python3 qa/public-check.py [folder]
Set PRIVATE_WORDS to the path of a file (one word per line) to also fail on those words as whole
words, any case. Words are read from that file only; they are never stored in the repository.

It fails (exit 1) and lists file:line and the kind of finding, never the text itself, for:
  - an IPv4 address outside the documentation ranges, 0.0.0.0 and 127.0.0.1
  - sb_secret_, a JWT-looking string (eyJ...), or a -----BEGIN block
  - an e-mail address other than noreply@anthropic.com and example domains
  - a private word, outside migrations dated before 20261213 (those are already applied
    to production and are never edited)
Its own source and test file may spell the shapes out. Skipped: .git, .superpowers, node_modules, crm/src/dist, __pycache__ and binary files.
"""
import ipaddress
import os
import pathlib
import re
import sys
from typing import NamedTuple, Optional

SKIP_DIRS = {'.git', '.superpowers', 'node_modules', '__pycache__'}
SKIP_PATHS = {'crm/src/dist'}
FIRST_CHECKED_MIGRATION = '20261213'
# the check and its tests have to spell out the shapes they look for; they are still checked for words
PATTERN_EXEMPT = {'qa/public-check.py', 'qa/test_public_check.py'}

IPV4 = re.compile(r'(?<![\w.])(?<![A-Za-z]/)(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})(?![\w]|\.\d)')
DOC_NETS = [ipaddress.ip_network(n) for n in ('192.0.2.0/24', '198.51.100.0/24', '203.0.113.0/24')]
ALLOWED_IPS = {'0.0.0.0', '127.0.0.1'}
SECRET = re.compile(r'sb_secret_|eyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{4,}|-----BEGIN')
EMAIL = re.compile(r'(?<![\w.%+-])[\w.%+-]+@([A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)+)')
EXAMPLE_DOMAINS = {'example.com', 'example.org', 'example.net'}


class Finding(NamedTuple):
    path: str
    line: int
    kind: str


def _bad_address(m) -> bool:
    octets = [int(g) for g in m.groups()]
    if any(o > 255 for o in octets):
        return False
    text = '.'.join(map(str, octets))
    if text in ALLOWED_IPS:
        return False
    addr = ipaddress.ip_address(text)
    return not any(addr in net for net in DOC_NETS)


def _bad_email(m) -> bool:
    whole = m.group(0).lower()
    domain = m.group(1).lower()
    if whole == 'noreply@anthropic.com':
        return False
    if domain in EXAMPLE_DOMAINS or domain.endswith('.example') or domain.endswith('.invalid'):
        return False
    # file names such as logo@2x.png are not addresses
    if re.search(r'\.(png|jpe?g|gif|svg|webp|css|js)$', domain):
        return False
    return True


def _load_words(path) -> list:
    out = []
    for raw in pathlib.Path(path).read_text(encoding='utf-8').splitlines():
        w = raw.strip().lower()
        if w:
            out.append((len(out) + 1, re.compile(r'(?<!\w)' + re.escape(w) + r'(?!\w)', re.I)))
    return out


def _words_exempt(rel: str) -> bool:
    parts = rel.split('/')
    return len(parts) == 3 and parts[0] == 'db' and parts[1] == 'migrations' and parts[2][:8] < FIRST_CHECKED_MIGRATION


def check(root, words_file: Optional[str] = None) -> list:
    root = pathlib.Path(root)
    words = _load_words(words_file) if words_file else []
    findings = []
    for dirpath, dirnames, filenames in os.walk(root):
        rel_dir = pathlib.Path(dirpath).relative_to(root).as_posix()
        dirnames[:] = sorted(d for d in dirnames if d not in SKIP_DIRS and (rel_dir == '.' and d or rel_dir + '/' + d) not in SKIP_PATHS)
        for name in sorted(filenames):
            p = pathlib.Path(dirpath) / name
            rel = p.relative_to(root).as_posix()
            try:
                data = p.read_bytes()
            except OSError:
                continue
            if b'\x00' in data[:8192]:
                continue
            try:
                text = data.decode('utf-8')
            except UnicodeDecodeError:
                continue
            exempt = _words_exempt(rel)
            shapes = rel not in PATTERN_EXEMPT
            for n, line in enumerate(text.split('\n'), 1):
                if shapes and any(_bad_address(m) for m in IPV4.finditer(line)):
                    findings.append(Finding(rel, n, 'address'))
                if shapes and SECRET.search(line):
                    findings.append(Finding(rel, n, 'secret'))
                if shapes and any(_bad_email(m) for m in EMAIL.finditer(line)):
                    findings.append(Finding(rel, n, 'email'))
                if not exempt:
                    for num, rx in words:
                        if rx.search(line):
                            findings.append(Finding(rel, n, f'word {num}'))
    return findings


def main(argv) -> int:
    root = pathlib.Path(argv[1]) if len(argv) > 1 else pathlib.Path(__file__).resolve().parent.parent
    found = check(root, os.environ.get('PRIVATE_WORDS') or None)
    for f in found:
        print(f'{f.path}:{f.line}: {f.kind}')
    if found:
        print(f'public-check: {len(found)} finding(s)')
        return 1
    print('public-check: clean')
    return 0


if __name__ == '__main__':
    sys.exit(main(sys.argv))

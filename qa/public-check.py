"""Keeps the public repository free of what must not be public.

Run from anywhere:  python3 qa/public-check.py [folder]
Set PRIVATE_WORDS to the path of a file (one word per line) to also fail on those words as whole
words, any case. Words are read from that file only; they are never stored in the repository.

It fails (exit 1) and lists file:line and the kind of finding, never the text itself, for:
  - an IPv4 address outside the documentation ranges, 0.0.0.0 and 127.0.0.1
  - sb_secret_, a JWT-looking string (eyJ...), or a -----BEGIN block
  - an e-mail address other than noreply@anthropic.com and example domains
  - a private word (whole word, any case; also inside camelCase and snake_case names, in its
    Russian Cyrillic spellings with up to three ending letters, and in file names), except in
    migrations already applied to production, which are never edited: every file in
    db/migrations/archive/ (contained in db/schema.sql, so applied by definition) and the files
    of db/migrations/ named in qa/applied-migrations.txt. A migration in db/migrations/ that is
    not on that list is checked, whatever its date says. Exempting the whole archive rests on
    db/migrations/archive/MANIFEST: it records the sha256 of every archived file and is written
    only by db/dev/refresh_baseline.sh, and qa/test_public_check.py fails when a file there is
    new, changed or sorts after db/schema.version. So nothing gets into the archive unchecked.
  - a token shape: sbp_, ghp_, github_pat_, sk-ant-
  - an IPv6 address other than ::1, :: and the documentation range 2001:db8::/32
A file that is not UTF-8 text is reported as a warning line and does not fail the check.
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
APPLIED_LIST = pathlib.Path(__file__).resolve().parent / 'applied-migrations.txt'
# the check and its tests have to spell out the shapes they look for; they are still checked for words
PATTERN_EXEMPT = {'qa/public-check.py', 'qa/test_public_check.py'}

IPV4 = re.compile(r'(?<![\w.])(?<![A-Za-z]/)(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})(?![\w]|\.\d)')
DOC_NETS = [ipaddress.ip_network(n) for n in ('192.0.2.0/24', '198.51.100.0/24', '203.0.113.0/24')]
ALLOWED_IPS = {'0.0.0.0', '127.0.0.1'}
SECRET = re.compile(r'sb_secret_|sbp_|ghp_|github_pat_|sk-ant-|eyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{4,}|-----BEGIN')
EMAIL = re.compile(r'(?<![\w.%+-])[\w.%+-]+@([A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)+)')
IPV6 = re.compile(r'(?<![\w:.])(?:[0-9A-Fa-f]{0,4}:){2,7}[0-9A-Fa-f]{0,4}(?:%\w+)?(?![\w:])')
DOC_V6 = ipaddress.ip_network('2001:db8::/32')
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
    # a pinned package (npm:@scope/name@1.2.3) is not an address: what stands after the @ is a version and nothing else
    if re.fullmatch(r'\d+(\.\d+)+(-[a-z0-9.]+)?', domain):
        return False
    # file names such as logo@2x.png are not addresses
    if re.search(r'\.(png|jpe?g|gif|svg|webp|css|js)$', domain):
        return False
    return True


# Latin to Russian Cyrillic, for the spellings a name may have in Russian text. Built in memory only.
_DIGRAPHS = {'sh': ['ш'], 'ch': ['ч'], 'kh': ['х'], 'zh': ['ж'], 'ts': ['ц'], 'ya': ['я'], 'yu': ['ю'], 'yo': ['ё', 'йо'], 'ye': ['е'], 'qu': ['кв', 'ку'], 'ph': ['ф'], 'th': ['т'], 'ck': ['к'], 'ee': ['и'], 'oo': ['у'], 'ie': ['и', 'ие']}
_SINGLE = {'a': ['а'], 'b': ['б'], 'c': ['к', 'с', 'ц'], 'd': ['д'], 'e': ['е', 'э'], 'f': ['ф'], 'g': ['г'], 'h': ['х', ''],
           'i': ['и', 'ы'], 'j': ['дж', 'ж', 'й'], 'k': ['к'], 'l': ['л'], 'm': ['м'], 'n': ['н'], 'o': ['о'], 'p': ['п'],
           'q': ['к'], 'r': ['р'], 's': ['с'], 't': ['т'], 'u': ['у'], 'v': ['в'], 'w': ['в'], 'x': ['кс'], 'y': ['й', 'и', 'ы'], 'z': ['з']}
_MAX_FORMS = 5000       # spellings kept per word; if a word ever needs more, check() prints a warning


def _cyrillic_forms(word: str):
    """The Russian spellings of `word` and whether the list had to be cut at _MAX_FORMS."""
    forms = {''}
    cut = False
    i = 0
    while i < len(word):
        ch = word[i]
        if i + 1 < len(word) and word[i + 1] == ch and ch in _SINGLE:      # a doubled letter: one or two
            options = [o for o in _SINGLE[ch]] + [o + o for o in _SINGLE[ch]]
            i += 2
        elif word[i:i + 2] in _DIGRAPHS:
            options = _DIGRAPHS[word[i:i + 2]]
            i += 2
        else:
            options = list(_SINGLE.get(ch, [ch]))
            if ch == 'l' and word[i + 1:i + 2] not in tuple('aeiouy'):      # a soft sign before a consonant or at the end
                options.append('ль')
            i += 1
        forms = {f + o for f in forms for o in options}
        if len(forms) > _MAX_FORMS:
            forms = set(sorted(forms)[:_MAX_FORMS])
            cut = True
    return {f for f in forms if len(f) >= 3}, cut


class _Word:
    def __init__(self, num: int, word: str):
        self.num = num
        self.word = word
        forms, self.cut = _cyrillic_forms(word)
        forms = sorted(forms, key=len, reverse=True)
        self.cyr = re.compile(r'(?<![^\W\d_])(?:' + '|'.join(re.escape(f) for f in forms) + r')[а-яё]{0,3}(?![^\W\d_])', re.I) if forms else None
        self.latin = re.compile(re.escape(word), re.I)

    def hits(self, text: str) -> bool:
        for m in self.latin.finditer(text):
            s, e = m.span()
            left = text[s - 1] if s else ''
            right = text[e] if e < len(text) else ''
            # whole word, or a name inside camelCase / snake_case: a letter next to it must be a case change
            if left.isalpha() and not (left.islower() and text[s].isupper()):
                continue
            if right.isalpha() and not (right.isupper() and text[e - 1].islower()):
                continue
            return True
        return bool(self.cyr and self.cyr.search(text))


def _load_words(path) -> list:
    out = []
    for raw in pathlib.Path(path).read_text(encoding='utf-8').splitlines():
        w = raw.strip().lower()
        if w:
            out.append(_Word(len(out) + 1, w))
    return out


def _load_applied() -> set:
    """The file names in qa/applied-migrations.txt; a line that starts with # is a comment."""
    if not APPLIED_LIST.exists():
        return set()
    lines = APPLIED_LIST.read_text(encoding='utf-8').splitlines()
    return {name for line in lines if not line.lstrip().startswith('#') for name in line.split()}


def _words_exempt(rel: str, applied) -> bool:
    parts = rel.split('/')
    if parts[:2] != ['db', 'migrations']:
        return False
    # a file straight in the archive is applied by definition; one in db/migrations/ only when the list names it
    if len(parts) == 4 and parts[2] == 'archive':
        return parts[3].endswith('.sql')
    return len(parts) == 3 and parts[2] in applied


def _bad_v6(m) -> bool:
    try:
        addr = ipaddress.IPv6Address(m.group(0).split('%')[0])
    except ValueError:
        return False
    return not (addr == ipaddress.IPv6Address('::1') or addr == ipaddress.IPv6Address('::') or addr in DOC_V6)


_DATA_URI = re.compile(r'base64,[A-Za-z0-9+/=]{20,}')
WARNINGS: list = []


def check(root, words_file: Optional[str] = None, applied=None) -> list:
    """Findings for the folder `root`. `applied` is the set of file names in db/migrations/ exempt from the word
    check (default: qa/applied-migrations.txt); db/migrations/archive/*.sql is always exempt from it. Files that
    cannot be decoded are collected in WARNINGS."""
    root = pathlib.Path(root)
    words = _load_words(words_file) if words_file else []
    applied = _load_applied() if applied is None else set(applied)
    findings = []
    WARNINGS.clear()
    for w in words:
        if w.cut:
            WARNINGS.append(Finding('word list', 0, f'spellings of word {w.num} cut at {_MAX_FORMS}, some Cyrillic forms are not checked'))
    for dirpath, dirnames, filenames in os.walk(root):
        rel_dir = pathlib.Path(dirpath).relative_to(root).as_posix()
        dirnames[:] = sorted(d for d in dirnames if d not in SKIP_DIRS and (rel_dir == '.' and d or rel_dir + '/' + d) not in SKIP_PATHS)
        for name in sorted(filenames):
            p = pathlib.Path(dirpath) / name
            rel = p.relative_to(root).as_posix()
            exempt = _words_exempt(rel, applied)
            if not exempt:
                for w in words:
                    if w.hits(rel):
                        findings.append(Finding(rel, 0, f'word {w.num} (file name)'))
            try:
                data = p.read_bytes()
            except OSError:
                continue
            if b'\x00' in data[:8192]:
                continue
            try:
                text = data.decode('utf-8')
            except UnicodeDecodeError:
                WARNINGS.append(Finding(rel, 0, 'not UTF-8, not checked'))
                continue
            shapes = rel not in PATTERN_EXEMPT
            for n, line in enumerate(text.split('\n'), 1):
                if shapes and any(_bad_address(m) for m in IPV4.finditer(line)):
                    findings.append(Finding(rel, n, 'address'))
                if shapes and any(_bad_v6(m) for m in IPV6.finditer(line)):
                    findings.append(Finding(rel, n, 'address'))
                if shapes and SECRET.search(line):
                    findings.append(Finding(rel, n, 'secret'))
                if shapes and any(_bad_email(m) for m in EMAIL.finditer(line)):
                    findings.append(Finding(rel, n, 'email'))
                if not exempt and words:
                    bare = _DATA_URI.sub('base64,', line)    # the payload of a data URI holds letter runs by chance; nothing else is blanked
                    for w in words:
                        if w.hits(bare):
                            findings.append(Finding(rel, n, f'word {w.num}'))
    return findings


def main(argv) -> int:
    root = pathlib.Path(argv[1]) if len(argv) > 1 else pathlib.Path(__file__).resolve().parent.parent
    found = check(root, os.environ.get('PRIVATE_WORDS') or None)
    for w in WARNINGS:
        print(f'warning: {w.path}: {w.kind}')
    for f in found:
        print(f'{f.path}:{f.line}: {f.kind}')
    if found:
        print(f'public-check: {len(found)} finding(s)')
        return 1
    print('public-check: clean')
    return 0


if __name__ == '__main__':
    sys.exit(main(sys.argv))

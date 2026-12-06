"""Takes the comments out of a built page, so the page ships code and no working notes.

Every tool's build.py calls strip_page() on the finished page. It is a small scanner, not a
minifier: it walks the text once, knows strings, template literals (with their ${ } code) and
regular-expression literals, and removes only real comments. Everything else is copied byte for
byte, and a line that held only a comment goes away whole. Where the scanner cannot be sure what
a slash means it keeps the text. The unit tests are in qa/test_strip_comments.py, and each page's
own test suite runs on the stripped page.
"""
import re

_WORD = re.compile(r'[A-Za-z0-9_$]|[^\x00-\x7f]')
_BEFORE_REGEX = set('(,=:[!&|?{};+-*%<>~^')
_KEYWORDS = {'return', 'typeof', 'case', 'in', 'of', 'delete', 'void', 'throw', 'new', 'else', 'do', 'yield', 'await', 'instanceof'}


def _scan(src: str, js: bool) -> str:
    out = []              # emitted pieces
    n = len(src)
    i = 0
    blank = True          # nothing but spaces so far on the current output line
    prev = ''             # last significant character emitted
    prev_word = ''        # the word it ended, if any
    prev_dot = False
    depth = 0             # code braces, to find the } that closes a ${ }
    tstack = []           # brace depth at each open ${

    def emit(s):
        nonlocal blank
        out.append(s)
        tail = s.rstrip(' \t')
        if '\n' in s:
            blank = s.rsplit('\n', 1)[1].strip(' \t') == ''
        elif tail:
            blank = False

    def trim_ws():
        # drop spaces and tabs already emitted at the end of the current line
        while out:
            last = out[-1]
            stripped = last.rstrip(' \t')
            if stripped == last:
                break
            if stripped:
                out[-1] = stripped
                break
            out.pop()

    def rest_blank(j):
        k = j
        while k < n and src[k] in ' \t\r':
            k += 1
        return k >= n or src[k] == '\n', k

    def template(i):
        # copy template text from i (just after ` or }) up to the closing ` or the next ${
        nonlocal prev, prev_word, prev_dot
        start = i
        while i < n:
            c = src[i]
            if c == '\\':
                i += 2
            elif c == '`':
                emit(src[start:i + 1])
                prev, prev_word, prev_dot = 'a', '', False
                return i + 1
            elif c == '$' and src[i + 1:i + 2] == '{':
                emit(src[start:i + 2])
                tstack.append(depth)
                prev, prev_word, prev_dot = '{', '', False
                return i + 2
            else:
                i += 1
        emit(src[start:])
        return n

    while i < n:
        c = src[i]
        two = src[i:i + 2]
        if c in '\'"':
            j = i + 1
            while j < n and src[j] != c and src[j] != '\n':
                j += 2 if src[j] == '\\' else 1
            emit(src[i:j + 1])
            i = j + 1
            prev, prev_word, prev_dot = 'a', '', False
        elif js and c == '`':
            emit('`')
            i = template(i + 1)
        elif js and two == '//':
            j = src.find('\n', i)
            j = n if j < 0 else j
            if blank:
                trim_ws()
                i = min(j + 1, n)
            else:
                trim_ws()
                i = j
        elif two == '/*':
            j = src.find('*/', i + 2)
            if j < 0:
                emit(src[i:])
                break
            j += 2
            has_nl = '\n' in src[i:j]
            ok, k = rest_blank(j)
            if blank and ok:
                trim_ws()
                i = min(k + 1, n)
            else:
                if has_nl:
                    if not blank:
                        trim_ws()
                        emit('\n')
                elif prev and prev not in ' \t\n' and j < n and src[j] not in ' \t\r\n':
                    emit(' ')
                elif out and out[-1][-1:] in ' \t' and j < n and src[j] in ' \t':
                    j += 1
                i = j
        elif js and c == '/':
            regex = (prev == '' or prev in _BEFORE_REGEX or (prev_word in _KEYWORDS and not prev_dot))
            if regex:
                j = i + 1
                in_class = False
                while j < n and src[j] != '\n':
                    d = src[j]
                    if d == '\\':
                        j += 1
                    elif d == '[':
                        in_class = True
                    elif d == ']':
                        in_class = False
                    elif d == '/' and not in_class:
                        break
                    j += 1
                j += 1
                while j < n and _WORD.match(src[j]):
                    j += 1
                emit(src[i:j])
                i = j
                prev, prev_word, prev_dot = 'a', '', False
            else:
                emit(c)
                i += 1
                prev, prev_word, prev_dot = '/', '', False
        elif _WORD.match(c):
            j = i + 1
            while j < n and _WORD.match(src[j]):
                j += 1
            word = src[i:j]
            emit(word)
            prev_dot = prev == '.'
            prev, prev_word = 'a', word
            i = j
        else:
            if js and c == '{':
                depth += 1
            elif js and c == '}':
                if tstack and tstack[-1] == depth:
                    tstack.pop()
                    emit('}')
                    i = template(i + 1)
                    continue
                depth -= 1
            emit(c)
            if c not in ' \t\r\n':
                prev, prev_word, prev_dot = c, '', False
            i += 1
    return ''.join(out)


def strip_js(src: str) -> str:
    return _scan(src, True)


def strip_css(src: str) -> str:
    return _scan(src, False)


_BLOCK = re.compile(r'(<(script|style)\b([^>]*)>)(.*?)(</\2>)', re.S | re.I)
_HTML_LINE = re.compile(r'^[ \t]*<!--.*?-->[ \t]*\n', re.S | re.M)
_HTML = re.compile(r'<!--.*?-->', re.S)


def _html(s: str) -> str:
    return _HTML.sub('', _HTML_LINE.sub('', s))


def strip_page(page: str) -> str:
    out, pos = [], 0
    for m in _BLOCK.finditer(page):
        out.append(_html(page[pos:m.start()]))
        open_tag, kind, attrs, body, close_tag = m.group(1), m.group(2).lower(), m.group(3), m.group(4), m.group(5)
        t = re.search(r'\btype\s*=\s*["\']?([^"\'\s>]+)', attrs)
        plain_js = kind == 'script' and (t is None or 'javascript' in t.group(1).lower() or t.group(1).lower() == 'module')
        if kind == 'style':
            body = strip_css(body)
        elif plain_js:
            body = strip_js(body)
        out.append(open_tag + body + close_tag)
        pos = m.end()
    out.append(_html(page[pos:]))
    return ''.join(out)

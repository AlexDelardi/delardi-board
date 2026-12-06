"""Takes the comments out of a built page, so the page ships code and no working notes.

Every tool's build.py calls strip_page() on the finished page. It is a small scanner, not a
minifier: it walks the text once, knows strings, template literals (with their ${ } code) and
regular-expression literals, and removes only real comments. Everything else is copied byte for
byte, and a line that held only a comment goes away whole. A slash is read as a regular expression
or as a division from the token before it (a ")" that closes if/while/for, a "}" that closes a block,
postfix ++ and -- are tracked). Where that is still not certain (a "}" that may close a function
body), the rest of the line is copied untouched; a comment left in is fine, code eaten is not.
Licence comments (/*!) and CSS url(...) contents are kept. The unit tests are in qa/test_strip_comments.py, and each page's
own test suite runs on the stripped page.
"""
import os
import pathlib
import re

_WORD = re.compile(r'[A-Za-z0-9_$]|[^\x00-\x7f]')
_HEADERS = {'if', 'while', 'for', 'with'}
_EXPR_WORDS = {'return', 'typeof', 'yield', 'await', 'void', 'throw', 'delete', 'in', 'of', 'instanceof', 'new'}
_BLOCK_WORDS = {'else', 'do', 'try', 'finally'}
_KEYWORDS = {'return', 'typeof', 'case', 'in', 'of', 'delete', 'void', 'throw', 'new', 'else', 'do', 'yield', 'await', 'instanceof'}


class _Bail(Exception):
    """The scanner met something it cannot be sure about; the caller keeps the text as it is."""


def _scan(src: str, js: bool) -> str:
    out = []              # emitted pieces
    n = len(src)
    i = 0
    blank = True          # nothing but spaces so far on the current output line
    prev = ''             # last significant character emitted ('a' after a word, string or regex)
    prev_word = ''        # the word it ended, if any
    prev_dot = False      # that word came right after a "."
    regex_ok = True       # may a "/" here start a regular expression?
    amb = False           # the last token was a "}" that may end a function body
    last_tok = ''
    parens = []           # for each open (: does it belong to if/while/for/with?
    braces = []           # for each open {: 'obj', 'stmt' or 'amb'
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

    def operand():
        nonlocal prev, prev_word, prev_dot, regex_ok, amb, last_tok
        prev, prev_word, prev_dot, regex_ok, amb, last_tok = 'a', '', False, False, False, 'op'

    def punct(c, ok):
        nonlocal prev, prev_word, prev_dot, regex_ok, amb, last_tok
        prev, prev_word, prev_dot, regex_ok, amb, last_tok = c, '', False, ok, False, c

    def template(i):
        # copy template text from i (just after ` or }) up to the closing ` or the next ${
        start = i
        while i < n:
            c = src[i]
            if c == '\\':
                i += 2
            elif c == '`':
                emit(src[start:i + 1])
                operand()
                return i + 1
            elif c == '$' and src[i + 1:i + 2] == '{':
                emit(src[start:i + 2])
                tstack.append(depth)
                punct('{', True)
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
            operand()
        elif js and c == '`':
            emit('`')
            i = template(i + 1)
        elif js and two == '//':
            j = src.find('\n', i)
            j = n if j < 0 else j
            trim_ws()
            i = min(j + 1, n) if blank else j
        elif two == '/*':
            j = src.find('*/', i + 2)
            if j < 0:
                emit(src[i:])
                break
            j += 2
            if src[i:i + 3] == '/*!':          # a licence comment stays
                emit(src[i:j])
                i = j
                continue
            has_nl = '\n' in src[i:j]
            ok, k = rest_blank(j)
            last = out[-1][-1:] if out else ''
            if blank and ok:
                trim_ws()
                i = min(k + 1, n)
            elif ok and not has_nl:
                trim_ws()                       # a comment that ends its line
                i = j
            else:
                if has_nl:
                    if not blank:
                        trim_ws()
                        emit('\n')
                elif last in ' \t' and j < n and src[j] in ' \t':
                    j += 1
                elif last not in ('', ' ', '\t', '\n') and j < n and src[j] not in ' \t\r\n':
                    emit(' ')
                i = j
        elif not js and c in 'uU' and src[i:i + 4].lower() == 'url(' and not (i and (src[i - 1].isalnum() or src[i - 1] in '-_')):
            # CSS url(...): its contents are data, never comments
            j = i + 4
            while j < n and src[j] != ')':
                if src[j] in '\'"':
                    q = src[j]
                    j += 1
                    while j < n and src[j] != q and src[j] != '\n':
                        j += 2 if src[j] == '\\' else 1
                j += 1
            emit(src[i:j + 1])
            i = j + 1
            prev = 'a'
        elif js and c == '/':
            if amb:
                # after a "}" that may close a function body: regex or division cannot be told apart
                j = src.find('\n', i)
                j = n if j < 0 else j
                rest = src[i:j]
                if '`' in rest or '/*' in rest or rest.endswith('\\'):
                    raise _Bail()
                emit(rest)
                i = j
                operand()
            elif regex_ok:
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
                operand()
            else:
                emit(c)
                i += 1
                punct('/', True)
        elif _WORD.match(c):
            j = i + 1
            while j < n and _WORD.match(src[j]):
                j += 1
            word = src[i:j]
            emit(word)
            dot = prev == '.'
            if word in _KEYWORDS and not dot:
                prev, prev_word, prev_dot, regex_ok, amb, last_tok = 'a', word, False, True, False, 'kw'
            else:
                prev_word_keep = word
                operand()
                prev_word, prev_dot = prev_word_keep, dot
            if word in _HEADERS or word in _BLOCK_WORDS:
                prev_word, prev_dot = word, dot
            i = j
        else:
            if c in ' \t\r\n':
                emit(c)
                i += 1
                continue
            if js and c in '+-' and src[i + 1:i + 2] == c:
                emit(two)
                i += 2
                prev, prev_word, prev_dot, regex_ok, amb, last_tok = c, '', False, False, False, 'incdec'
                continue
            if js and c == '=' and src[i + 1:i + 2] == '>':
                emit(two)
                i += 2
                punct('>', True)
                last_tok = '=>'
                continue
            if js and c == '(':
                parens.append(prev == 'a' and prev_word in _HEADERS and not prev_dot)
                emit(c)
                i += 1
                punct('(', True)
                continue
            if js and c == ')':
                header = parens.pop() if parens else False
                emit(c)
                i += 1
                punct(')', header)
                continue
            if js and c == '{':
                depth += 1
                if prev in ('', ';') or (prev == 'a' and prev_word in _BLOCK_WORDS):
                    kind = 'stmt'
                elif prev in '(,=[?!&|+-*%<>~^' and last_tok != '=>' and prev != '':
                    kind = 'obj'                    # only where an expression must start
                elif prev == 'a' and prev_word in _EXPR_WORDS:
                    kind = 'obj'
                else:
                    kind = 'amb'                    # after ")", ":", "=>", a name or a "}": a block is possible
                braces.append(kind)
                emit(c)
                i += 1
                punct('{', True)
                continue
            if js and c == '}':
                if tstack and tstack[-1] == depth:
                    tstack.pop()
                    emit('}')
                    i = template(i + 1)
                    continue
                depth -= 1
                kind = braces.pop() if braces else 'stmt'
                emit(c)
                i += 1
                punct('}', kind == 'stmt')
                if kind == 'amb':
                    amb = True
                continue
            if js and c == ']':
                emit(c)
                i += 1
                punct(']', False)
                continue
            emit(c)
            i += 1
            punct(c, True)
    return ''.join(out)


def strip_js(src: str) -> str:
    try:
        return _scan(src, True)
    except _Bail:
        return src


def strip_css(src: str) -> str:
    return _scan(src, False)


_BLOCK = re.compile(r'(<(script|style|textarea|pre)\b([^>]*)>)(.*?)(</\2>)', re.S | re.I)
# A comment, tried only where no tag starts: a tag (with quoted attribute values, which may hold "<!--")
# is skipped whole. The whole-line form is one comment only: no "-->" may sit inside it.
_COMMENT = r'<!--(?:(?!-->).)*-->'
_HTML = re.compile(
    r'(?P<tag><[A-Za-z/][^>"\']*(?:(?:"[^"]*"|\'[^\']*\')[^>"\']*)*>)'
    r'|(?P<line>^[ \t]*' + _COMMENT + r'[ \t]*\n)'
    r'|(?P<c>' + _COMMENT + r')', re.S | re.M)


def _html(s: str) -> str:
    return _HTML.sub(lambda m: m.group('tag') or '', s)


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
        out.append(_html(open_tag) + body + close_tag)
        pos = m.end()
    out.append(_html(page[pos:]))
    audit = os.environ.get('DELARDI_STRIP_AUDIT')
    if audit:
        pathlib.Path(audit).write_text(page, encoding='utf-8', newline='\n')
    return ''.join(out)

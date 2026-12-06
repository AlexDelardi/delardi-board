"""Tests for ui/strip_comments.py: comments leave, strings, regexes and templates stay."""
import pathlib
import sys
import unittest

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent.parent / 'ui'))
from strip_comments import strip_js, strip_css, strip_page


class StripJs(unittest.TestCase):
    def test_line_and_block_comments_go(self):
        src = "// head\nvar a = 1; // tail\n/* one */\nvar b = 2;\n/* two\n   lines */\nvar c = 3;\n"
        self.assertEqual(strip_js(src), "var a = 1;\nvar b = 2;\nvar c = 3;\n")

    def test_strings_keep_comment_lookalikes(self):
        src = "var u = 'http://x.test/a'; var v = \"/* not */\"; var w = 'it\\'s // fine';\n"
        self.assertEqual(strip_js(src), src)

    def test_template_literal_text_and_nested_code(self):
        src = "var t = `line\n// kept\n/* kept */ ${ a /* gone */ + `in ${b} // kept` } end`;\n"
        self.assertEqual(strip_js(src), "var t = `line\n// kept\n/* kept */ ${ a + `in ${b} // kept` } end`;\n")

    def test_regex_literals_survive(self):
        src = "var r = /[\"'`]\\/\\/x/g; var q = a / b; // gone\nif (x) { s = s.replace(/\\/\\*/g, ''); }\n"
        self.assertEqual(strip_js(src), "var r = /[\"'`]\\/\\/x/g; var q = a / b;\nif (x) { s = s.replace(/\\/\\*/g, ''); }\n")

    def test_regex_after_return_and_division_after_paren(self):
        src = "function f(s){ return /'/.test(s); }\nvar d = (a + b) / 2 / 3; // gone\n"
        self.assertEqual(strip_js(src), "function f(s){ return /'/.test(s); }\nvar d = (a + b) / 2 / 3;\n")

    def test_block_comment_with_newline_still_separates_statements(self):
        self.assertEqual(strip_js("a\n/* x\n y */b\n"), "a\nb\n")
        self.assertEqual(strip_js("a/* x */b"), "a b")

    def test_blank_lines_in_code_stay(self):
        self.assertEqual(strip_js("a\n\nb\n"), "a\n\nb\n")


class StripCss(unittest.TestCase):
    def test_comments_go_strings_stay(self):
        src = "/* head */\na { content: \"/* x */\"; color: red; /* c */ }\n"
        self.assertEqual(strip_css(src), "a { content: \"/* x */\"; color: red; }\n")


class StripPage(unittest.TestCase):
    def test_html_script_and_style(self):
        src = ("<!-- note -->\n<style>\n/* c */\na{b:c}\n</style>\n"
               "<script>\n// c\nvar x = '<!-- keep -->';\n</script>\n"
               "<script type=\"application/json\">{\"a\": \"// keep\"}</script>\n")
        out = strip_page(src)
        self.assertNotIn("note", out)
        self.assertNotIn("/* c */", out)
        self.assertNotIn("// c", out)
        self.assertIn("'<!-- keep -->'", out)
        self.assertIn('{"a": "// keep"}', out)


if __name__ == '__main__':
    unittest.main()

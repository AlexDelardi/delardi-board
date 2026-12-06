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


class Round1(unittest.TestCase):
    def test_html_line_comment_followed_by_text_does_not_eat_the_middle(self):
        src = "<!-- a --> keep\n<p>x</p>\n<!-- b -->\n<p>end</p>\n"
        self.assertEqual(strip_page(src), " keep\n<p>x</p>\n<p>end</p>\n")

    def test_division_after_postfix_operator(self):
        src = "pct = done++ / total; p = 'a/b//c'; q = 1;\n"
        self.assertEqual(strip_js(src), src)
        self.assertEqual(strip_js("x = a++ / 2; // see http://x.test/a\n"), "x = a++ / 2;\n")
        self.assertEqual(strip_js("x = a-- / 2 / 3; y = 'u//v'; // c\n"), "x = a-- / 2 / 3; y = 'u//v';\n")

    def test_regex_after_if_header_paren(self):
        src = "if (ok) /a\\//.test(s); z = 1;\n"
        self.assertEqual(strip_js(src), src)
        self.assertEqual(strip_js("while (x) /\\//.test(s); // c\n"), "while (x) /\\//.test(s);\n")

    def test_division_after_call_paren_still_division(self):
        self.assertEqual(strip_js("y = f(a) / 2; // c\n"), "y = f(a) / 2;\n")

    def test_division_after_object_literal(self):
        self.assertEqual(strip_js("y = {a: 1}.a / 2; z = 'p//q'; // c\n"), "y = {a: 1}.a / 2; z = 'p//q';\n")
        self.assertEqual(strip_js("y = ({a: 1}) / 2; z = 'p//q';\n"), "y = ({a: 1}) / 2; z = 'p//q';\n")

    def test_regex_after_block_end(self):
        src = "if (a) { b(); }\n/x\\//.test(s); k = 1;\n"
        self.assertEqual(strip_js(src), src)

    def test_ambiguous_slash_keeps_the_line_untouched(self):
        src = "var f = function () {} / 2; var s = 'a//b'; // keep\nvar t = 1; // gone\n"
        self.assertEqual(strip_js(src), "var f = function () {} / 2; var s = 'a//b'; // keep\nvar t = 1;\n")

    def test_block_then_division_statement_keeps_code(self):
        out = strip_js("{a:1} / 2 // c\n")
        self.assertTrue(out.startswith("{a:1} / 2"))

    def test_html_comment_in_textarea_pre_and_attribute_stays(self):
        src = ('<textarea><!-- keep --></textarea><pre>\n<!-- keep2 -->\n</pre>'
               '<a title="<!-- keep3 -->" href=\'<!-- keep4 -->\'>x</a><!-- gone -->\n')
        out = strip_page(src)
        for k in ('keep ', 'keep2', 'keep3', 'keep4'):
            self.assertIn(k, out)
        self.assertNotIn('gone', out)

    def test_licence_comment_stays(self):
        self.assertEqual(strip_js("/*! Lib v1 (c) */\nvar a = 1; /* gone */\n"), "/*! Lib v1 (c) */\nvar a = 1;\n")
        self.assertEqual(strip_css("/*! Lib */\na{b:c}\n"), "/*! Lib */\na{b:c}\n")

    def test_css_url_contents_untouched(self):
        src = "a{background:url(x/*y*/z)}\nb{background:url('p/*q*/r') /* gone */}\n"
        self.assertEqual(strip_css(src), "a{background:url(x/*y*/z)}\nb{background:url('p/*q*/r') }\n")


class Round2(unittest.TestCase):
    def keeps(self, src):
        self.assertEqual(strip_js(src), src)

    def test_regex_after_block_in_case_label_and_asi(self):
        self.keeps("switch(k){ case 1: {} /[//]/.test(s); y = 2; }\n")
        self.keeps("lbl: {} /[//]/.test(s); y = 2;\n")
        self.keeps("x = 1\n{}\n/[//]/.test(s); y = 2;\n")

    def test_regex_directly_after_if_block(self):
        self.keeps("if (a) { b(); } /x\\//.test(s); k = 1;\n")
        self.keeps("if (a) {} /[//]/.test(s); k = 1;\n")

    def test_object_in_expression_position_still_works(self):
        out = strip_js("a = b ? {} / 2 : 1 // c\n")
        self.assertTrue(out.startswith("a = b ? {} / 2 : 1"))
        self.assertEqual(strip_js("y = ({a: 1}) / 2; z = 'p//q'; // c\n"), "y = ({a: 1}) / 2; z = 'p//q';\n")


if __name__ == '__main__':
    unittest.main()

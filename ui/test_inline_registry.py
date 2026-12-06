"""Tests for the forwarding pages of ui/inline_registry.py, on throw-away registries with invented tools."""
import json
import pathlib
import sys
import tempfile
import unittest

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent))
import inline_registry as ir


def tool(id, aliases=(), en='Zz Tool', ru='Зз'):
    return {'id': id, 'aliases': list(aliases), 'short': {'en': en, 'ru': ru}}


class ForwardPages(unittest.TestCase):
    def root(self, data):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        r = pathlib.Path(tmp.name)
        (r / 'ui').mkdir()
        (r / 'ui' / 'registry.json').write_text(json.dumps(data), encoding='utf-8')
        return r

    def refused(self, data, word):
        r = self.root(data)
        with self.assertRaises(ValueError) as cm:
            ir.forward_pages(r)
        self.assertIn(word, str(cm.exception))
        with self.assertRaises(ValueError):
            ir.write_forward_pages(r)
        self.assertEqual(sorted(p.name for p in r.iterdir()), ['ui'], 'nothing is written when it refuses')

    def test_good_registry(self):
        pages = ir.forward_pages(self.root([tool('zznew', ['zzold']), tool('zzplain')]))
        self.assertEqual(list(pages), ['zzold/index.html'])
        self.assertIn('"../zznew/"', pages['zzold/index.html'])

    def test_alias_that_leaves_its_folder(self):
        self.refused([tool('zznew', ['../x'])], '../x')

    def test_alias_equal_to_a_tool_id(self):
        self.refused([tool('crm'), tool('zznew', ['crm'])], 'crm')

    def test_alias_used_twice(self):
        self.refused([tool('zzone', ['zzold']), tool('zztwo', ['zzold'])], 'zzold')

    def test_id_with_a_quote(self):
        self.refused([tool('zz"x', ['zzold'])], 'zz"x')

    def test_uppercase_alias(self):
        self.refused([tool('zznew', ['ZzOld'])], 'ZzOld')

    def test_names_are_escaped(self):
        page = ir.forward_pages(self.root([tool('zznew', ['zzold'], en='<b>&"', ru='<b>&"')]))['zzold/index.html']
        self.assertNotIn('<b>', page)
        self.assertIn('&lt;b&gt;&amp;&quot;', page)


if __name__ == '__main__':
    unittest.main()

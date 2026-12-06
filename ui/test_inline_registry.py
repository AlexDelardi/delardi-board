"""Tests for the forwarding pages of ui/inline_registry.py, on throw-away registries with invented tools."""
import json
import os
import pathlib
import re
import subprocess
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


COLUMNS = ['registry_rows', 'old_labels_left', 'news_rows', 'functions_open', 'relations_open', 'sequences_open', 'registry_matches']
PSQL = ['/usr/lib/postgresql/16/bin/psql', '-h', os.environ.get('PGDIR', '/tmp/delardi-pg'), '-p', os.environ.get('PGPORT', '5544'),
        '-U', 'postgres', '-d', 'postgres', '-X', '-At', '-v', 'ON_ERROR_STOP=1']
STRING = re.compile(r"'(?:[^']|'')*'")


def local_db_up():
    try:
        return subprocess.run(PSQL + ['-c', 'select 1'], capture_output=True, timeout=20).returncode == 0
    except (OSError, subprocess.SubprocessError):
        return False


class ProductionCheck(unittest.TestCase):
    def copy(self, mutate=None):
        data = json.loads((ir.UI / 'registry.json').read_text(encoding='utf-8'))
        if mutate:
            mutate(data)
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        p = pathlib.Path(tmp.name) / 'registry.json'
        p.write_text(json.dumps(data, ensure_ascii=False), encoding='utf-8')
        return p

    def test_has_every_column(self):
        sql = ir.production_check_sql()
        for c in COLUMNS:
            self.assertIn(' as ' + c, sql)

    def test_single_quote_is_doubled(self):
        def m(d):
            d[0]['name']['en'] = "Zz O'Tool"
        sql = ir.production_check_sql(self.copy(m))
        self.assertIn("Zz O''Tool", sql)
        self.assertNotIn("Zz O'Tool", sql)

    def test_one_line_json_literal(self):
        sql = ir.production_check_sql()
        lits = [x for x in STRING.findall(sql) if x.endswith("'") and len(x) > 100]
        self.assertEqual(len(lits), 1)
        self.assertNotIn('\n', lits[0])
        self.assertEqual(json.loads(lits[0][1:-1].replace("''", "'")), json.loads((ir.UI / 'registry.json').read_text(encoding='utf-8')))

    def test_read_only_single_select(self):
        sql = ir.production_check_sql()
        bare = STRING.sub("''", sql).strip()
        self.assertTrue(bare.lower().startswith('select'))
        self.assertTrue(bare.endswith(';'))
        self.assertEqual(bare.count(';'), 1)
        for w in ('insert', 'update', 'delete', 'drop', 'alter', 'create', 'truncate', 'grant'):
            self.assertIsNone(re.search(r'\b' + w + r'\b', bare, re.I), w)

    def test_command_line_prints_it_and_writes_nothing(self):
        out = subprocess.run([sys.executable, str(ir.UI / 'inline_registry.py'), '--production-check'], capture_output=True, text=True, cwd='/tmp')
        self.assertEqual(out.returncode, 0, out.stderr)
        self.assertEqual(out.stdout, ir.production_check_sql())
        self.assertNotIn('wrote', out.stdout)

    def run_sql(self, sql):
        r = subprocess.run(PSQL + ['-c', sql], capture_output=True, text=True, timeout=60)
        self.assertEqual(r.returncode, 0, r.stderr)
        return r.stdout.strip().split('|')

    @unittest.skipUnless(local_db_up(), 'the local database is not running (db/dev/local_db.sh start)')
    def test_against_the_local_database(self):
        row = self.run_sql(ir.production_check_sql())
        self.assertEqual(row, ['7', '0', '0', '0', '0', '0', 't'])

        def m(d):
            d[0]['desc']['ru'] = d[0]['desc']['ru'].replace('Продать', 'Продавать', 1)
        self.assertNotEqual(self.copy(m).read_text(encoding='utf-8'), self.copy().read_text(encoding='utf-8'))
        row = self.run_sql(ir.production_check_sql(self.copy(m)))
        self.assertEqual(row[:6], ['7', '0', '0', '0', '0', '0'])
        self.assertEqual(row[6], 'f')


if __name__ == '__main__':
    unittest.main()

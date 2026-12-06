"""Tests for qa/public-check.py, run on throw-away directories with invented words."""
import importlib.util
import pathlib
import subprocess
import sys
import tempfile
import unittest

HERE = pathlib.Path(__file__).resolve().parent
spec = importlib.util.spec_from_file_location('public_check', HERE / 'public-check.py')
pc = importlib.util.module_from_spec(spec)
spec.loader.exec_module(pc)


class PublicCheck(unittest.TestCase):
    def setUp(self):
        self._tmp = tempfile.TemporaryDirectory()
        self.root = pathlib.Path(self._tmp.name)

    def tearDown(self):
        self._tmp.cleanup()

    def put(self, rel, text, binary=False):
        p = self.root / rel
        p.parent.mkdir(parents=True, exist_ok=True)
        if binary:
            p.write_bytes(text)
        else:
            p.write_text(text, encoding='utf-8')

    def kinds(self, words=None):
        return sorted((f.path, f.line, f.kind) for f in pc.check(self.root, words))

    def test_clean_tree_passes(self):
        self.put('a.txt', 'nothing here\n127.0.0.1 0.0.0.0 203.0.113.7 198.51.100.9 192.0.2.4\nnoreply@anthropic.com a@example.com b@example.org\n')
        self.assertEqual(self.kinds(), [])

    def test_public_address_fails_with_line(self):
        self.put('a.txt', 'ok\nserver at 8.8.4.4 here\n')
        self.assertEqual(self.kinds(), [('a.txt', 2, 'address')])

    def test_version_like_numbers_are_not_addresses(self):
        self.put('a.txt', 'v1.2.3.4.5 and 300.1.1.1 and 10.1.1 and Chrome/120.0.0.0 Safari/537.36\n')
        self.assertEqual(self.kinds(), [])

    def test_secret_shapes(self):
        self.put('a.txt', 'k = "sb_secret_abcdef"\nt = "eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxIn0.sig"\n-----BEGIN PRIVATE KEY-----\n')
        self.assertEqual([k for _, _, k in self.kinds()], ['secret', 'secret', 'secret'])

    def test_email(self):
        self.put('a.txt', 'me@corp.test.invalid and ok@example.com\nx.y@gmail.com\n')
        self.assertEqual(self.kinds(), [('a.txt', 2, 'email')])

    def test_words_whole_word_case_insensitive(self):
        words = self.root.parent / (self.root.name + '-words.txt')
        words.write_text('zorbak\nquillon\n', encoding='utf-8')
        try:
            self.put('a.txt', 'Zorbak said hi\nzorbaks is another word\nxQuillon no\nQUILLON.\n')
            self.assertEqual(self.kinds(words), [('a.txt', 1, 'word 1'), ('a.txt', 4, 'word 2')])
        finally:
            words.unlink()

    def test_applied_migrations_are_exempt_for_words_only(self):
        words = self.root.parent / (self.root.name + '-words2.txt')
        words.write_text('zorbak\n', encoding='utf-8')
        try:
            self.put('db/migrations/20261212_old.sql', 'zorbak 8.8.4.4\n')
            self.put('db/migrations/20261213_new.sql', 'zorbak\n')
            self.assertEqual(self.kinds(words), [('db/migrations/20261212_old.sql', 1, 'address'),
                                                 ('db/migrations/20261213_new.sql', 1, 'word 1')])
        finally:
            words.unlink()

    def test_skipped_places(self):
        for rel in ('.git/x', '.superpowers/x', 'node_modules/x', 'crm/src/dist/x.html'):
            self.put(rel, '8.8.4.4\n')
        self.put('img.png', b'\x00\x01 8.8.4.4', binary=True)
        self.assertEqual(self.kinds(), [])

    def test_report_never_prints_the_text(self):
        self.put('a.txt', 'x 8.8.4.4 y\n')
        out = subprocess.run([sys.executable, str(HERE / 'public-check.py'), str(self.root)], capture_output=True, text=True)
        self.assertEqual(out.returncode, 1)
        self.assertIn('a.txt:1', out.stdout)
        self.assertNotIn('8.8.4.4', out.stdout + out.stderr)


if __name__ == '__main__':
    unittest.main()

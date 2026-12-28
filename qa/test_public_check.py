"""Tests for qa/public-check.py, run on throw-away directories with invented words."""
import hashlib
import importlib.util
import pathlib
import re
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

    def kinds(self, words=None, applied=()):
        return sorted((f.path, f.line, f.kind) for f in pc.check(self.root, words, applied=applied))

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

    def test_a_number_behind_an_address_does_not_hide_it(self):
        self.put('a.txt', 'zz.zz@' + 'gmail.com.2\nzz.zz@' + 'mail.ru.12\nzz.zz@' + 'gmail.com.2026\nzz@1.2.3-beta.1\n')
        self.assertEqual(self.kinds(), [('a.txt', 1, 'email'), ('a.txt', 2, 'email'), ('a.txt', 3, 'email')])

    def test_package_version_is_not_an_email(self):
        self.put('a.ts', 'import X from "npm:@zz-org/sdk@1.25.0";\nzz@mail.zz1\nzz@8.8.8.8\n')
        self.assertEqual(self.kinds(), [('a.ts', 2, 'email'), ('a.ts', 3, 'address')])

    def test_words_whole_word_case_insensitive(self):
        words = self.root.parent / (self.root.name + '-words.txt')
        words.write_text('zorbak\nquillon\n', encoding='utf-8')
        try:
            self.put('a.txt', 'Zorbak said hi\nzorbaks is another word\nxquillon no\nQUILLON.\n')
            self.assertEqual(self.kinds(words), [('a.txt', 1, 'word 1'), ('a.txt', 4, 'word 2')])
        finally:
            words.unlink()

    def test_applied_migrations_are_exempt_for_words_only(self):
        words = self.root.parent / (self.root.name + '-words2.txt')
        words.write_text('zorbak\n', encoding='utf-8')
        try:
            self.put('db/migrations/20261212_old.sql', 'zorbak 8.8.4.4\n')
            self.put('db/migrations/20261213_new.sql', 'zorbak\n')
            self.assertEqual(self.kinds(words, applied={'20261212_old.sql'}), [('db/migrations/20261212_old.sql', 1, 'address'),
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

    def words_file(self, text):
        w = self.root.parent / (self.root.name + '-w.txt')
        w.write_text(text, encoding='utf-8')
        self.addCleanup(w.unlink)
        return w

    # ---- fix round 1
    def test_old_date_alone_does_not_exempt_a_migration(self):
        w = self.words_file('zorbak\n')
        self.put('db/migrations/20261001_listed.sql', 'zorbak\n')
        self.put('db/migrations/20261001_new_one.sql', 'zorbak\n')
        self.put('db/migrations/20261213_later.sql', 'zorbak\n')
        got = self.kinds(w, applied={'20261001_listed.sql'})
        self.assertEqual(got, [('db/migrations/20261001_new_one.sql', 1, 'word 1'), ('db/migrations/20261213_later.sql', 1, 'word 1')])

    def test_archived_migrations_are_exempt_for_words_only(self):
        # db/migrations/archive/ is contained in db/schema.sql, so applied by definition: no list is needed. Only
        # .sql files straight in that folder are exempt, and only from the word check.
        w = self.words_file('zorbak\n')
        self.put('db/migrations/archive/20261001_old.sql', 'zorbak 8.8.4.4\n')
        self.put('db/migrations/archive/README.md', 'zorbak\n')
        self.put('db/migrations/archive/deeper/20261001_x.sql', 'zorbak\n')
        self.put('db/migrations/20261230_new.sql', 'zorbak\n')
        self.put('db/other/archive/20261001_old.sql', 'zorbak\n')
        got = self.kinds(w, applied=set())
        self.assertEqual(got, [('db/migrations/20261230_new.sql', 1, 'word 1'),
                               ('db/migrations/archive/20261001_old.sql', 1, 'address'),
                               ('db/migrations/archive/README.md', 1, 'word 1'),
                               ('db/migrations/archive/deeper/20261001_x.sql', 1, 'word 1'),
                               ('db/other/archive/20261001_old.sql', 1, 'word 1')])

    def test_applied_list_in_the_repository_names_only_new_migrations(self):
        # The list is for db/migrations/ only: each name listed is a file there, and none is in the archive (the
        # refresh of the baseline takes a name off when it moves the file). Comment lines start with #.
        listed = pc._load_applied()
        self.assertFalse(any(n.startswith('#') for n in listed))
        folder = HERE.parent / 'db' / 'migrations'
        new = {p.name for p in folder.glob('*.sql')}
        archived = {p.name for p in (folder / 'archive').glob('*.sql')}
        self.assertLessEqual(listed, new)
        self.assertEqual(new & archived, set())
        # db/schema.version names the last migration the baseline contains, and that file is in the archive
        base = (HERE.parent / 'db' / 'schema.version').read_text(encoding='utf-8').strip()
        self.assertIn(base, archived)
        self.assertTrue(all(n > base for n in new))

    def test_archive_is_what_its_manifest_records(self):
        # The word check exempts db/migrations/archive/ wholesale, so nothing may get in there or change there
        # unseen. db/migrations/archive/MANIFEST (written only by db/dev/refresh_baseline.sh) holds one line per
        # archived migration, "sha256  name", sorted by name. A file that is not listed, a listed file that is
        # gone, another checksum, or a name that sorts after db/schema.version, fails here.
        folder = HERE.parent / 'db' / 'migrations' / 'archive'
        base = (HERE.parent / 'db' / 'schema.version').read_text(encoding='utf-8').strip()
        lines = (folder / 'MANIFEST').read_text(encoding='utf-8').splitlines()
        recorded = {}
        for line in lines:
            m = re.fullmatch(r'([0-9a-f]{64})  ([A-Za-z0-9_.-]+\.sql)', line)
            self.assertIsNotNone(m, 'not of the form "sha256  name.sql": %r' % line[:80])
            self.assertNotIn(m.group(2), recorded, 'listed twice')
            recorded[m.group(2)] = m.group(1)
        self.assertEqual(list(recorded), sorted(recorded), 'the lines are not sorted by file name')
        actual = {p.name: hashlib.sha256(p.read_bytes()).hexdigest() for p in folder.glob('*.sql')}
        self.assertEqual(sorted(set(actual) - set(recorded)), [], 'in the archive but not in MANIFEST')
        self.assertEqual(sorted(set(recorded) - set(actual)), [], 'in MANIFEST but not in the archive')
        self.assertEqual(sorted(n for n in actual if actual[n] != recorded[n]), [], 'changed since it was archived')
        self.assertEqual(sorted(n for n in actual if n > base), [], 'sorts after db/schema.version (%s)' % base)

    def test_cyrillic_spelling_and_case_endings(self):
        w = self.words_file('zorbak\nquillon\n')
        self.put('a.txt', 'ok\nпривет Зорбак тут\nу Зорбаку есть\nКвиллон и Квилон\nзорбакианский нет\n')
        self.assertEqual(self.kinds(w), [('a.txt', 2, 'word 1'), ('a.txt', 3, 'word 1'), ('a.txt', 4, 'word 2')])

    def test_identifier_shapes(self):
        w = self.words_file('zorbak\n')
        self.put('a.js', 'getZorbakName()\nzorbak_name\nZORBAK_NAME\nuser.zorbakId\nxzorbak\nzorbakian\nunzorbak2\n')
        self.assertEqual([n for _, n, _ in self.kinds(w)], [1, 2, 3, 4])

    def test_data_uri_payload_is_not_read_as_words_but_long_urls_are(self):
        w = self.words_file('zorbak\n')
        self.put('a.html', 'src="data:image/png;base64,' + 'Qx9fK2' * 3 + 'ZorbakQ' + 'm4Tz8w' * 8 + '" ok\nZorbak here\n'
                 + 'https://x.test/' + 'a' * 30 + '/zorbak/' + 'b' * 30 + '\n' + 'thisIsAVeryLongIdentifierNameWithZorbakInsideItAndMore\n')
        self.assertEqual(self.kinds(w), [('a.html', 2, 'word 1'), ('a.html', 3, 'word 1'), ('a.html', 4, 'word 1')])

    def test_soft_sign_inside_a_word(self):
        w = self.words_file('zolbak\n')
        self.put('a.txt', 'Зольбак и Золбак и Зольбаку\nпросто текст\n')
        self.assertEqual(self.kinds(w), [('a.txt', 1, 'word 1')])

    def test_cut_spelling_list_is_reported(self):
        w = self.words_file('cicicicicici\n')
        old = pc._MAX_FORMS
        pc._MAX_FORMS = 10
        try:
            pc.check(self.root, w)
            self.assertEqual([x.kind for x in pc.WARNINGS if x.path == 'word list'], ['spellings of word 1 cut at 10, some Cyrillic forms are not checked'])
        finally:
            pc._MAX_FORMS = old

    def test_words_in_file_names(self):
        w = self.words_file('zorbak\n')
        self.put('notes/zorbak-list.txt', 'fine\n')
        self.put('Zorbak/readme.txt', 'fine\n')
        self.assertEqual(self.kinds(w), [('Zorbak/readme.txt', 0, 'word 1 (file name)'), ('notes/zorbak-list.txt', 0, 'word 1 (file name)')])

    def test_more_token_shapes(self):
        self.put('a.txt', 'a sbp_abcdef\nb ghp_abcdef\nc github_pat_abcdef\nd sk-ant-abcdef\ne nothing\n')
        self.assertEqual([n for _, n, _ in self.kinds()], [1, 2, 3, 4])

    def test_ipv6(self):
        self.put('a.txt', 'ok ::1 2001:db8::5 2001:DB8:0:0:0:0:0:1 and 12:30:45 and x::text and ::\nbad 2606:4700::1111\nbad fe80::1%eth0\nbad 2a00:1450:4001:81b:0:0:0:200e\n')
        self.assertEqual([(n, k) for _, n, k in self.kinds()], [(2, 'address'), (3, 'address'), (4, 'address')])

    def test_undecodable_file_is_reported_not_failed(self):
        self.put('bin.dat', b'\xff\xfe abc \xff', binary=True)
        findings = pc.check(self.root, None)
        self.assertEqual(findings, [])
        self.assertEqual([(w.path, w.kind) for w in pc.WARNINGS], [('bin.dat', 'not UTF-8, not checked')])
        out = subprocess.run([sys.executable, str(HERE / 'public-check.py'), str(self.root)], capture_output=True, text=True)
        self.assertEqual(out.returncode, 0)
        self.assertIn('warning: bin.dat', out.stdout)


if __name__ == '__main__':
    unittest.main()

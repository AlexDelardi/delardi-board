"""Tests for qa/check-builds.py, run on a throw-away copy of the repository layout with invented tools."""
import importlib.util
import json
import pathlib
import shutil
import subprocess
import sys
import tempfile
import unittest

HERE = pathlib.Path(__file__).resolve().parent

# A build script that writes the page it is given; {page} is filled in per tool.
BUILD = '''from pathlib import Path
(Path(__file__).resolve().parent.parent / "index.html").write_text({page!r}, encoding="utf-8")
'''


class CheckBuilds(unittest.TestCase):
    def setUp(self):
        self._tmp = tempfile.TemporaryDirectory()
        self.root = pathlib.Path(self._tmp.name)
        (self.root / 'qa').mkdir()
        shutil.copy(HERE / 'check-builds.py', self.root / 'qa' / 'check-builds.py')
        # the forwarding pages are generated from ui/registry.json by ui/inline_registry.py: an invented renamed tool
        (self.root / 'ui').mkdir()
        shutil.copy(HERE.parent / 'ui' / 'inline_registry.py', self.root / 'ui' / 'inline_registry.py')
        (self.root / 'ui' / 'registry.json').write_text(json.dumps([
            {'id': 'zznew', 'aliases': ['zzold'], 'short': {'en': 'Zz New', 'ru': 'Зз Новый'}},
            {'id': 'zzplain', 'aliases': [], 'short': {'en': 'Zz Plain', 'ru': 'Зз Простой'}}]), encoding='utf-8')
        self.forward = self.root / 'zzold' / 'index.html'
        self.write_forward()

    def tearDown(self):
        self._tmp.cleanup()

    def write_forward(self):
        spec = importlib.util.spec_from_file_location('zz_inline_registry', self.root / 'ui' / 'inline_registry.py')
        mod = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(mod)
        mod.write_forward_pages(self.root)

    def tool(self, name, committed, built):
        src = self.root / name / 'src'
        src.mkdir(parents=True)
        (src / 'build.py').write_text(BUILD.format(page=built), encoding='utf-8')
        (self.root / name / 'index.html').write_text(committed, encoding='utf-8')

    def run_check(self):
        return subprocess.run([sys.executable, str(self.root / 'qa' / 'check-builds.py')],
                              capture_output=True, text=True)

    def test_tools_come_from_their_build_scripts(self):
        # Invented tools that no hand-typed list could know: each gets exactly one line.
        self.tool('zzalpha', 'same', 'same')
        self.tool('zzbeta', 'old', 'new')
        (self.root / 'zznobuild' / 'src').mkdir(parents=True)   # a folder without build.py is not a tool
        r = self.run_check()
        lines = [l for l in r.stdout.splitlines() if l.strip() and 'forwarding' not in l]
        self.assertEqual(lines, ['PASS zzalpha: generated page matches source.',
                                 'FAIL zzbeta: generated page differs; rebuild and include it in the change.'],
                         r.stdout + r.stderr)
        self.assertEqual(r.returncode, 1)
        # the committed page is put back after the check
        self.assertEqual((self.root / 'zzbeta' / 'index.html').read_text(encoding='utf-8'), 'old')

    def test_all_matching_passes(self):
        self.tool('zzgamma', 'p', 'p')
        r = self.run_check()
        self.assertEqual(r.returncode, 0, r.stdout + r.stderr)
        self.assertEqual([l for l in r.stdout.splitlines() if 'forwarding' not in l], ['PASS zzgamma: generated page matches source.'])

    def home(self, committed, built):
        # the home page's build (home/src/build.py) writes the page at the root of the site, not home/index.html
        src = self.root / 'home' / 'src'
        src.mkdir(parents=True)
        (src / 'build.py').write_text('from pathlib import Path\n(Path(__file__).resolve().parent.parent.parent / "index.html").write_text({page!r}, encoding="utf-8")\n'.format(page=built), encoding='utf-8')
        (self.root / 'index.html').write_text(committed, encoding='utf-8')

    def test_the_home_page_is_checked_at_the_root(self):
        self.home('same', 'same')
        r = self.run_check()
        self.assertEqual(r.returncode, 0, r.stdout + r.stderr)
        self.assertIn('PASS home: generated page matches source.', r.stdout)
        self.assertFalse((self.root / 'home' / 'index.html').exists())

    def test_a_hand_edited_home_page_fails_and_is_put_back(self):
        self.home('hand edit', 'built')
        r = self.run_check()
        self.assertEqual(r.returncode, 1, r.stdout + r.stderr)
        self.assertIn('FAIL home: generated page differs', r.stdout)
        self.assertEqual((self.root / 'index.html').read_text(encoding='utf-8'), 'hand edit')

    def test_forwarding_page_in_place_passes(self):
        self.tool('zzdelta', 'p', 'p')
        r = self.run_check()
        self.assertEqual(r.returncode, 0, r.stdout + r.stderr)
        self.assertIn('PASS zzold: forwarding page matches the registry.', r.stdout)

    def test_missing_forwarding_page_fails(self):
        self.tool('zzdelta', 'p', 'p')
        self.forward.unlink()
        r = self.run_check()
        self.assertEqual(r.returncode, 1, r.stdout + r.stderr)
        self.assertIn('FAIL zzold: forwarding page is missing', r.stdout)

    def test_changed_forwarding_page_fails_and_is_left_alone(self):
        self.tool('zzdelta', 'p', 'p')
        self.forward.write_text('<html>old</html>', encoding='utf-8')
        r = self.run_check()
        self.assertEqual(r.returncode, 1, r.stdout + r.stderr)
        self.assertIn('FAIL zzold: forwarding page differs', r.stdout)
        self.assertEqual(self.forward.read_text(encoding='utf-8'), '<html>old</html>')

    def test_a_renamed_tool_without_its_page_fails(self):
        # a later rename: the registry gains an alias, nobody writes the page
        self.tool('zzdelta', 'p', 'p')
        reg = self.root / 'ui' / 'registry.json'
        data = json.loads(reg.read_text(encoding='utf-8'))
        data[1]['aliases'] = ['zzolder']
        reg.write_text(json.dumps(data), encoding='utf-8')
        r = self.run_check()
        self.assertEqual(r.returncode, 1, r.stdout + r.stderr)
        self.assertIn('FAIL zzolder: forwarding page is missing', r.stdout)

    def test_a_refused_registry_is_a_failure_not_a_crash(self):
        self.tool('zzdelta', 'p', 'p')
        reg = self.root / 'ui' / 'registry.json'
        data = json.loads(reg.read_text(encoding='utf-8'))
        data[1]['aliases'] = ['../x']
        reg.write_text(json.dumps(data), encoding='utf-8')
        r = self.run_check()
        self.assertEqual(r.returncode, 1, r.stdout + r.stderr)
        self.assertIn('FAIL forwarding pages: ui/registry.json is refused', r.stdout)
        self.assertNotIn('Traceback', r.stderr)


if __name__ == '__main__':
    unittest.main()

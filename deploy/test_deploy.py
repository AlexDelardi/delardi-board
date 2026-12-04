import os
import sys
import tempfile
import unittest

import importlib.util

_spec = importlib.util.spec_from_file_location("deploy_script", os.path.join(os.path.dirname(os.path.abspath(__file__)), "deploy.py"))
deploy = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(deploy)


def make_repo(tmp):
    for f in ("a/api/index.ts", "b/api/index.ts", "b/api/filter.ts"):
        p = os.path.join(tmp, *f.split("/"))
        os.makedirs(os.path.dirname(p), exist_ok=True)
        with open(p, "w") as fh:
            fh.write("// " + f + "\n")
    import json
    mp = os.path.join(tmp, "functions.json")
    with open(mp, "w") as fh:
        json.dump({"one-api": ["a/api/index.ts"], "two-api": ["b/api/index.ts", "b/api/filter.ts"]}, fh)
    return mp


class Recorder:
    def __init__(self):
        self.calls = []
        self.tree = None

    def __call__(self, cmd, cwd):
        self.calls.append((cmd, cwd))
        base = os.path.join(cwd, "supabase", "functions", cmd[3])
        self.tree = sorted(os.listdir(base)) if os.path.isdir(base) else None
        return 0


def git_ok(cmd, cwd):
    return "main\n" if "rev-parse" in cmd else ""


class DeployTest(unittest.TestCase):
    def setUp(self):
        self._t = tempfile.TemporaryDirectory()
        self.root = self._t.name
        self.map = make_repo(self.root)
        self.scratch = tempfile.mkdtemp(dir=self.root)

    def tearDown(self):
        self._t.cleanup()

    def run_main(self, argv, runner=None, git=git_ok):
        runner = runner or Recorder()
        code = deploy.main(argv, runner=runner, git=git, root=self.root, map_path=self.map, tmp_parent=self.scratch)
        return code, runner

    def test_one_file_layout_and_command(self):
        code, r = self.run_main(["one-api"])
        self.assertEqual(code, 0)
        self.assertEqual(r.tree, ["index.ts"])
        cmd, cwd = r.calls[0]
        self.assertEqual(cmd, ["supabase", "functions", "deploy", "one-api", "--project-ref", "hugduzqwyqwryicfzipu",
                               "--no-verify-jwt", "--use-api"])
        self.assertTrue(os.path.basename(cwd).startswith("delardi-deploy-"))
        self.assertFalse(os.path.exists(cwd), "temporary folder is removed")

    def test_two_file_layout_entry_renamed(self):
        code, r = self.run_main(["two-api"])
        self.assertEqual(code, 0)
        self.assertEqual(r.tree, ["filter.ts", "index.ts"])

    def test_layout_paths(self):
        self.assertEqual(deploy.layout("two-api", ["b/api/index.ts", "b/api/filter.ts"]),
                         [("b/api/index.ts", "supabase/functions/two-api/index.ts"),
                          ("b/api/filter.ts", "supabase/functions/two-api/filter.ts")])

    def test_entry_content_is_the_entry_file(self):
        seen = {}

        def runner(cmd, cwd):
            with open(os.path.join(cwd, "supabase", "functions", "two-api", "index.ts")) as fh:
                seen["c"] = fh.read()
            return 0
        self.run_main(["two-api"], runner=runner)
        self.assertEqual(seen["c"], "// b/api/index.ts\n")

    def test_unknown_name_refused(self):
        code, r = self.run_main(["nope-api"])
        self.assertNotEqual(code, 0)
        self.assertEqual(r.calls, [])

    def test_missing_source_refused(self):
        os.remove(os.path.join(self.root, "b", "api", "filter.ts"))
        code, r = self.run_main(["two-api"])
        self.assertNotEqual(code, 0)
        self.assertEqual(r.calls, [])

    def test_dirty_tree_refused(self):
        def git(cmd, cwd):
            return "main\n" if "rev-parse" in cmd else " M a/api/index.ts\n"
        code, r = self.run_main(["one-api"], git=git)
        self.assertNotEqual(code, 0)
        self.assertEqual(r.calls, [])

    def test_not_on_main_refused_and_force_overrides(self):
        def git(cmd, cwd):
            return "feature\n" if "rev-parse" in cmd else ""
        code, r = self.run_main(["one-api"], git=git)
        self.assertNotEqual(code, 0)
        self.assertEqual(r.calls, [])
        code, r = self.run_main(["one-api", "--force"], git=git)
        self.assertEqual(code, 0)
        self.assertEqual(len(r.calls), 1)

    def test_dry_run_runs_nothing(self):
        code, r = self.run_main(["two-api", "--dry-run"])
        self.assertEqual(code, 0)
        self.assertEqual(r.calls, [])
        self.assertEqual(os.listdir(self.scratch), [], "no temporary folder is made")

    def test_download_command(self):
        folder = os.path.join(self.root, "live")
        code, r = self.run_main(["--download", "one-api", folder])
        self.assertEqual(code, 0)
        self.assertEqual(r.calls[0][0], ["supabase", "functions", "download", "one-api", "--project-ref",
                                         "hugduzqwyqwryicfzipu"])
        self.assertEqual(r.calls[0][1], folder)

    def test_real_map_has_the_eleven_functions_and_existing_sources(self):
        fmap = deploy.load_map()
        self.assertEqual(len(fmap), 11)
        for files in fmap.values():
            deploy.check_sources(deploy.ROOT, files)


if __name__ == "__main__":
    unittest.main()

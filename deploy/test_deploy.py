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


def make_git(branch="main", dirty="", head="a" * 40, origin="a" * 40):
    def git(cmd, cwd):
        if "--abbrev-ref" in cmd:
            return branch + "\n"
        if cmd[:2] == ["git", "rev-parse"]:
            return (origin if cmd[-1] == "origin/main" else head) + "\n"
        if cmd[:2] == ["git", "status"]:
            return dirty
        return ""
    return git


git_ok = make_git()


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
                               "--no-verify-jwt", "--use-api", "--workdir", cwd])
        self.assertTrue(os.path.basename(cwd).startswith("delardi-deploy-"))
        self.assertFalse(os.path.exists(cwd), "temporary folder is removed")

    def test_yes_is_passed_on_only_when_given(self):
        code, r = self.run_main(["one-api"])
        self.assertNotIn("--yes", r.calls[0][0])
        code, r = self.run_main(["one-api", "--yes"])
        self.assertEqual(code, 0)
        cmd, cwd = r.calls[0]
        self.assertEqual(cmd, ["supabase", "functions", "deploy", "one-api", "--project-ref", "hugduzqwyqwryicfzipu",
                               "--no-verify-jwt", "--use-api", "--workdir", cwd, "--yes"])

    def test_yes_does_not_skip_the_git_checks(self):
        code, r = self.run_main(["one-api", "--yes"], git=make_git(branch="feature"))
        self.assertNotEqual(code, 0)
        self.assertEqual(r.calls, [])
        code, r = self.run_main(["one-api", "--yes"], git=make_git(dirty=" M a/api/index.ts\n"))
        self.assertNotEqual(code, 0)
        self.assertEqual(r.calls, [])

    def test_yes_with_dry_run_runs_nothing(self):
        code, r = self.run_main(["one-api", "--yes", "--dry-run"])
        self.assertEqual(code, 0)
        self.assertEqual(r.calls, [])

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
        code, r = self.run_main(["one-api"], git=make_git(dirty=" M a/api/index.ts\n"))
        self.assertNotEqual(code, 0)
        self.assertEqual(r.calls, [])

    def test_not_on_main_refused_and_force_overrides(self):
        git = make_git(branch="feature")
        code, r = self.run_main(["one-api"], git=git)
        self.assertNotEqual(code, 0)
        self.assertEqual(r.calls, [])
        code, r = self.run_main(["one-api", "--force"], git=git)
        self.assertEqual(code, 0)
        self.assertEqual(len(r.calls), 1)

    def test_clean_tree_check_covers_the_map_and_the_helper(self):
        asked = []

        def git(cmd, cwd):
            if cmd[:2] == ["git", "status"]:
                asked.extend(cmd)
            return make_git()(cmd, cwd)
        self.run_main(["one-api"], git=git)
        self.assertIn("deploy/functions.json", asked)
        self.assertIn("deploy/deploy.py", asked)
        self.assertIn("a/api/index.ts", asked)

    def test_main_behind_github_refused(self):
        code, r = self.run_main(["one-api"], git=make_git(head="b" * 40))
        self.assertNotEqual(code, 0)
        self.assertEqual(r.calls, [])

    def test_mistyped_option_never_deploys(self):
        for bad in ("--dryrun", "--dry_run", "--Dry-run", "--forse"):
            code, r = self.run_main(["one-api", bad])
            self.assertNotEqual(code, 0, bad)
            self.assertEqual(r.calls, [], bad)

    def test_project_file_and_workdir(self):
        seen = {}

        def runner(cmd, cwd):
            seen["cmd"], seen["cwd"] = cmd, cwd
            with open(os.path.join(cwd, "supabase", "config.toml")) as fh:
                seen["toml"] = fh.read()
            return 0
        code, _ = self.run_main(["one-api"], runner=runner)
        self.assertEqual(code, 0)
        self.assertEqual(seen["cmd"][-2:], ["--workdir", seen["cwd"]])
        self.assertIn('[functions.one-api]', seen["toml"])
        self.assertIn('verify_jwt = false', seen["toml"])

    def test_failed_cli_exit_code_is_returned(self):
        code, _ = self.run_main(["one-api"], runner=lambda cmd, cwd: 7)
        self.assertEqual(code, 7)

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

    def test_real_map_has_the_twelve_functions_and_existing_sources(self):
        fmap = deploy.load_map()
        self.assertEqual(len(fmap), 12)
        self.assertEqual(fmap["labels-api"], ["labels/src/api/index.ts"])
        # the retired Weekly Board's service is gone from the map and from the tree
        self.assertNotIn("board-api", fmap)
        self.assertFalse(any(f.startswith("board/") for files in fmap.values() for f in files))
        self.assertFalse(os.path.exists(os.path.join(deploy.ROOT, "board")))
        for files in fmap.values():
            deploy.check_sources(deploy.ROOT, files)


if __name__ == "__main__":
    unittest.main()

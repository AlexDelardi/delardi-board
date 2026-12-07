#!/usr/bin/env python3
"""Deploy one edge function from this repository with the Supabase CLI.

  py deploy/deploy.py <name> [--dry-run] [--force] [--yes]
  py deploy/deploy.py --list
  py deploy/deploy.py --download <name> <folder>

Standard library only. No key is read or stored here: the Supabase CLI uses its own login.
"""
import json
import os
import shutil
import subprocess
import sys
import tempfile

PROJECT_REF = "hugduzqwyqwryicfzipu"
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
MAP_FILE = os.path.join(os.path.dirname(os.path.abspath(__file__)), "functions.json")


KNOWN_FLAGS = {"--dry-run", "--force", "--list", "--download", "--yes"}


class DeployError(Exception):
    pass


def load_map(path=MAP_FILE):
    with open(path, encoding="utf-8") as fh:
        return json.load(fh)


def sources_for(fmap, name):
    if name not in fmap:
        raise DeployError("unknown function '%s' (see --list)" % name)
    return fmap[name]


def check_sources(root, files):
    missing = [f for f in files if not os.path.isfile(os.path.join(root, f))]
    if missing:
        raise DeployError("missing source file(s): " + ", ".join(missing))


def layout(name, files):
    """(repo path, path inside the temporary folder); the entry file (first) becomes index.ts."""
    base = "supabase/functions/%s/" % name
    out = []
    for i, f in enumerate(files):
        out.append((f, base + ("index.ts" if i == 0 else os.path.basename(f))))
    return out


def config_toml(name):
    """A minimal project file, so the CLI treats the temporary folder as the project root."""
    return 'project_id = "%s"\n\n[functions.%s]\nverify_jwt = false\n' % (PROJECT_REF, name)


def build_tree(root, name, files, tmp):
    os.makedirs(os.path.join(tmp, "supabase"), exist_ok=True)
    with open(os.path.join(tmp, "supabase", "config.toml"), "w", encoding="utf-8") as fh:
        fh.write(config_toml(name))
    for src, dest in layout(name, files):
        target = os.path.join(tmp, *dest.split("/"))
        os.makedirs(os.path.dirname(target), exist_ok=True)
        shutil.copyfile(os.path.join(root, src), target)


def deploy_command(name, workdir=".", yes=False):
    """The Supabase CLI asks to confirm a live deploy. Without --yes the question is left to the person at the keyboard;
    with --yes (given only on the owner's say-so for this deploy) it is answered here, so a run that cannot be asked
    (an assistant's, a script's) goes through instead of being refused."""
    cmd = ["supabase", "functions", "deploy", name, "--project-ref", PROJECT_REF, "--no-verify-jwt", "--use-api",
           "--workdir", workdir]
    return cmd + ["--yes"] if yes else cmd


def download_command(name):
    return ["supabase", "functions", "download", name, "--project-ref", PROJECT_REF]


def real_runner(cmd, cwd):
    """Runs a command, streaming its output; returns the exit code."""
    exe = shutil.which(cmd[0])
    if exe is None:
        raise DeployError("'%s' not found on PATH; install the Supabase CLI and log in" % cmd[0])
    try:
        return subprocess.call([exe] + cmd[1:], cwd=cwd)
    except OSError as err:
        raise DeployError("could not run '%s': %s" % (cmd[0], err))


def real_git(cmd, cwd):
    try:
        res = subprocess.run(cmd, cwd=cwd, capture_output=True, text=True)
    except OSError as err:
        raise DeployError("could not run git: %s" % err)
    if res.returncode != 0:
        raise DeployError("git failed: %s" % (res.stderr.strip() or " ".join(cmd)))
    return res.stdout


def check_git(git, root, files, force):
    if force:
        print("--force: skipping the clean-tree and main-branch checks")
        return
    branch = git(["git", "rev-parse", "--abbrev-ref", "HEAD"], root).strip()
    if branch != "main":
        raise DeployError("HEAD is on '%s', not main (use --force to override)" % branch)
    # the map and this helper decide WHAT is uploaded under a name, so they must be the merged ones too
    watched = list(files) + ["deploy/functions.json", "deploy/deploy.py"]
    dirty = git(["git", "status", "--porcelain", "--"] + watched, root).strip()
    if dirty:
        raise DeployError("uncommitted changes in the function's source files or in deploy/ (use --force to override):\n" + dirty)
    # what is deployed must be what is merged: this clone's main has to be the main on GitHub, not an older one
    git(["git", "fetch", "--quiet", "origin", "main"], root)
    here = git(["git", "rev-parse", "HEAD"], root).strip()
    there = git(["git", "rev-parse", "origin/main"], root).strip()
    if here != there:
        raise DeployError("this clone's main (%s) is not the main on GitHub (%s): run 'git pull' first "
                          "(use --force to override)" % (here[:7], there[:7]))
    print("deploying commit %s" % here[:7])


def main(argv, runner=real_runner, git=real_git, root=ROOT, map_path=None, tmp_parent=None):
    args = list(argv)
    flags = {a for a in args if a.startswith("--")}
    rest = [a for a in args if not a.startswith("--")]
    try:
        unknown = sorted(flags - KNOWN_FLAGS)
        if unknown:   # a mistyped --dry-run must never turn into a real deploy
            raise DeployError("unknown option %s (known: %s)" % (", ".join(unknown), ", ".join(sorted(KNOWN_FLAGS))))
        fmap = load_map(map_path or MAP_FILE)
        if "--list" in flags:
            for name, files in fmap.items():
                print("%-14s %s" % (name, " + ".join(files)))
            return 0
        if "--download" in flags:
            if len(rest) != 2:
                raise DeployError("usage: deploy.py --download <name> <folder>")
            name, folder = rest
            sources_for(fmap, name)
            os.makedirs(folder, exist_ok=True)
            cmd = download_command(name)
            print("run in %s: %s" % (folder, " ".join(cmd)))
            return runner(cmd, folder)
        if len(rest) != 1:
            raise DeployError("usage: deploy.py <name> [--dry-run] [--force] [--yes] | --list | --download <name> <folder>")
        name = rest[0]
        files = sources_for(fmap, name)
        check_sources(root, files)
        dry = "--dry-run" in flags
        yes = "--yes" in flags
        cmd = deploy_command(name, "<tmp>", yes)
        if dry:
            try:
                check_git(git, root, files, "--force" in flags)
            except DeployError as err:
                print("a real run would be refused: %s" % err)
            for src, dest in layout(name, files):
                print("copy %s -> <tmp>/%s" % (src, dest))
            print("run in <tmp>: " + " ".join(cmd))
            print("dry run: nothing copied, nothing run")
            return 0
        check_git(git, root, files, "--force" in flags)
        tmp = tempfile.mkdtemp(prefix="delardi-deploy-", dir=tmp_parent)
        try:
            build_tree(root, name, files, tmp)
            cmd = deploy_command(name, tmp, yes)
            print("run in %s: %s" % (tmp, " ".join(cmd)))
            code = runner(cmd, tmp)
            print("result: exit code %s" % code)
            return code
        finally:
            shutil.rmtree(tmp, ignore_errors=True)
    except DeployError as err:
        print("refused: %s" % err, file=sys.stderr)
        return 2


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))

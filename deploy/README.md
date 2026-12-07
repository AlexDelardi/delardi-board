# deploy

Deploys one edge function from this repository to Supabase, so what runs is what is merged.
`functions.json` maps each deployed name to its source files (entry file first).

```
py deploy/deploy.py --list
py deploy/deploy.py <name> --dry-run     # shows what it would copy and run, runs nothing
py deploy/deploy.py <name>               # deploys; refuses unless HEAD is main and the sources are committed
py deploy/deploy.py <name> --yes         # the same, and answers the Supabase CLI's "Deploy 1 Function?" question itself
py deploy/deploy.py --download <name> <folder>   # fetches the live function, to compare before a first deploy
```

The Supabase CLI asks to confirm every live deploy and refuses a run it cannot ask (an assistant's, a script's). Run by hand, answer `y`. `--yes` passes the answer on; it is given only when the owner has said yes to that deploy, and it skips none of the git checks.

The Supabase CLI must be installed and logged in on the machine that runs it. `--force` skips the git checks.
Python 3 standard library only. No key is ever stored here.

## Services and sources

The service names do not change when a tool is renamed: `sales-api`, `stock-api` and `perf-api` keep their names and their addresses. Only their sources moved: `registry/src/api/index.ts`, `inventory/src/api/index.ts` and `performance/src/api/index.ts` (see `functions.json`).

The registry and announcements change (December 2026) goes live in this order: (1) the database first (`db/README.md`, "Registry of tools": the two migrations, then the read-only check); (2) the merge (pages); (3) `py deploy/deploy.py hub-api`, straight after the merge, in the same sitting; (4) the first announcement. Between the merge and the `hub-api` deploy (a few minutes), opening the three renamed tools is not written to the sign-in log, because the old service does not know the new labels; sign-in and every tool work normally. `access-api` is not deployed for this change (its source is unchanged), and no other service needs a deploy for it; they pick up the new labels at their next ordinary deploy.

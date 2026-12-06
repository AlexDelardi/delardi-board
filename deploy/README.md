# deploy

Deploys one edge function from this repository to Supabase, so what runs is what is merged.
`functions.json` maps each deployed name to its source files (entry file first).

```
py deploy/deploy.py --list
py deploy/deploy.py <name> --dry-run     # shows what it would copy and run, runs nothing
py deploy/deploy.py <name>               # deploys; refuses unless HEAD is main and the sources are committed
py deploy/deploy.py --download <name> <folder>   # fetches the live function, to compare before a first deploy
```

The Supabase CLI must be installed and logged in on the machine that runs it. `--force` skips the git checks.
Python 3 standard library only. No key is ever stored here.

## Services and sources

The service names do not change when a tool is renamed: `sales-api`, `stock-api` and `perf-api` keep their names and their addresses. Only their sources moved: `registry/src/api/index.ts`, `inventory/src/api/index.ts` and `performance/src/api/index.ts` (see `functions.json`).

The registry and announcements change (December 2026) goes live in this order: the database first (`db/README.md`, "Registry of tools"), then `py deploy/deploy.py hub-api`, then the merge, then `py deploy/deploy.py access-api`. The other eight services need no deploy for it; they pick up the new labels at their next ordinary deploy.

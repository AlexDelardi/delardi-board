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

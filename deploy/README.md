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

## The Catalogue assistant (`assistant-api`)

Five sources from `catalogue/src/api/`: `assistant.ts` (the entry), its three parts, and `filter-v2.ts`, which `catalogue-api` also has: a change to that file means both are deployed. It calls Claude through the official SDK, whose version stands in the import line.

Who may use it: an active person with "See the Catalogue" and "Ask the assistant", both given in Access (the second since the database step `20270126_ast_02_right.sql`).

Order: (1) the database step `20270125_ast_01_assistant.sql`; (2) the merge (the pages show no button yet); (3) the key for Claude is present: the owner types it into Supabase as the function secret `ANTHROPIC_API_KEY` (never into a file, a chat or a command); (4) `py deploy/deploy.py assistant-api`; (5) last, once questions have been tried (below), it is switched on: `ast_settings.enabled` = true. Until the key is there and `ast_settings.enabled` is true, `status` answers `on: false` and the page shows no button. `{"action":"health"}` says whether the key is there (`claude`), never what it is.

Questions can be tried before it is switched on: `question_run` takes a key of 32 characters or more whose SHA-256 stands in `cat_import_tokens` with purpose `assistant_run` and an `expires_at` that has not passed. A key is good for 200 questions; after that the answer is 429 `limit`. It costs real money and counts towards the month's budget.

## Labels (`labels-api`)

One source, `labels/src/api/index.ts`; its contract is `labels/src/api/README.md`. It needs no secret of its own: it reads the database's address and key as every other service does.

Who may use it: an active person with "Print tags", given in Access. The database step gives the right to nobody, so until someone has it `start`, `list` and `record` answer 403 to everybody who is signed in.

Order: (1) the database step `20270128_lbl_02_labels_tool.sql`; (2) the merge; (3) `py deploy/deploy.py labels-api`; (4) "Print tags" is switched on in Access for whoever prints. `{"action":"health"}` answers `{ok, key}` once it runs.

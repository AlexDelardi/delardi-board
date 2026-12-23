# The database

Everything here describes one Supabase database, schema `public`: 109 tables, 14 views, 307 functions,
50 sequences and 52 triggers (counted on the database the repository builds, with the two migrations gone live
since the last refresh). This folder holds its structure as it is
now, the way a change reaches it, and the checks that keep this folder and production equal. **No data and no
keys**: backups hold client data and never go into this repository.

## What is where

| Path | What it is |
| --- | --- |
| `schema.sql` | The structure as it is now, in one file: tables, views, functions, sequences, triggers, indexes and who may use what. Read it to see the database. It is written by a script, never by hand. |
| `schema.version` | One line: the name of the last migration `schema.sql` contains. |
| `functions/` | The current text of every function, one file each. A function is read and changed here (`functions/README.md`). |
| `migrations/` | The migrations newer than `schema.sql`: changes being prepared or gone live since the last refresh. None waits today; `20270105_cat_fold_01_level.sql` (Catalogue: one card per design, step 1), the clients' two-letter names and the till's posting references are live and leave with the next refresh (`migrations/README.md`, "Clients: a name of two letters" and "Cash Registry: one reference per posting attempt"). |
| `migrations/archive/` | The migrations `schema.sql` already contains, kept for the record, with the history of November and December 2026 in its `README.md`. Nothing runs them any more, and none is ever edited: `MANIFEST` there records each file's sha256, and a test fails when a file no longer matches. |
| `rollback/` | An emergency undo for a migration, where one was written. |
| `checks/` | Read-only queries that compare production with this repository: `drift.sql`, the answer this repository gives (`drift.expected`), the answer production gave when it was last read, with the date (`drift.production`), and two helpers that find what differs. Also `sales_compare.sql`: where the CRM's copy of the sales and the reading from the tickets differ (`migrations/README.md`, "Sales side by side"), `people_links.sql`: whether the person links beside the seller and owner names still match the names (`migrations/README.md`, "People: one list"), and `reg_parity.sql`. |
| `tests/` | The SQL tests. Each runs on the local test database and ends with a row `... ok`. |
| `dev/` | The local test database and the scripts around it (`dev/README.md`). |

`schema.sql` and `functions/` say the same thing about functions in two forms: `schema.sql` holds every function
so the file builds a whole database by itself, and `functions/` holds each one where a person looks for it and
changes it. `qa/functions.sh` fails when the two disagree.

## The local test database

`db/dev/local_db.sh start` (as root) builds a throw-away PostgreSQL 16 database in a few seconds: it loads
`schema.sql`, then `dev/baseline_rows.sql` (the few rows a fresh database needs: settings, the list of tools, an
invented person), then every file in `migrations/` in name order. A migration is run there the way production
will get it: the very transaction `db/dev/make_paste.sh` makes for the paste, in one go, with function bodies
checked. It never holds real data. The SQL tests, the drift check and the function check all run on it;
`qa/run-all.sh` runs them all. Details: `dev/README.md`.

## How the database changes

Two rules:

1. **A function changes only through its file.** Its text lives in `functions/<name>.sql` and nowhere else. A
   migration that makes or changes a function holds one line, `-- include: db/functions/<file>.sql`, in place of
   the text.
2. **Nothing changes in production except by a migration from this folder**, pasted as one transaction.

The steps:

1. Write the change. For a function, change its file in `functions/` (or write a new file). Add a migration in
   `migrations/` with a name that sorts after every other one (`migrations/README.md` has the naming rule): the
   include lines, and whatever else the change needs (a column, a row, a right). No `begin;`, `commit;` or other
   transaction statement in it. Start it with
   `set local lock_timeout = '5s';`, so that it stops on a lock with nothing changed, and write it so that
   running it twice is safe.
2. Write its test in `tests/`, and an undo in `rollback/` when the change cannot be undone by hand in a minute.
   When the change is to a function, look for a test that runs an archived migration again
   (`grep -l migrations/archive db/tests/*.sql`): if that migration holds the same function, running it puts the
   old text back. Such a test is retired or rewritten in the same change.
3. Rebuild and check: `db/dev/local_db.sh stop; db/dev/local_db.sh start`, then `db/dev/export_functions.sh`
   (it puts a new or changed function's file in the standard form; `functions/README.md` has the cases), then
   `qa/run-all.sh`. The drift check fails once, on purpose: the structure changed. Print the new line with
   `qa/drift.sh`, save it in `checks/drift.expected`, and run again.
4. Make the paste: `db/dev/make_paste.sh -o <file outside the repository> db/migrations/<migration>.sql`. It is
   the one text production is given: `begin;`, the migration with every include line replaced by its file,
   `commit;`, and the line that reloads the REST schema. From `begin;` to `commit;` it is the text the local
   database ran in step 3. Its header names the commit it was made from (make it from a committed state, so the
   header does not say "+ uncommitted changes") and lists the fingerprint of every function in it, and its last
   lines hold a query that prints the same on production. Keep the paste with the owner's records.

## Going live

Always in this order, and each step only on the owner's yes:

1. **The database.** Paste the text from `make_paste.sh` into the Supabase SQL Editor and run it. Compare the
   function fingerprints its last query prints with the paste's header.
2. **The drift check**, straight after: the owner (or the read-only connector) runs `checks/drift.sql` on
   production. Its one row must equal the line saved in `checks/drift.expected`. If a column differs,
   `checks/drift_detail.sql` run on both sides names the object (`dev/README.md`, "Is the repository still equal
   to production?"). Do not go on until the row is equal.
3. **The record of that row.** Save the row production gave in `checks/drift.production`, as its one data line,
   and put the day in its line `# read: YYYY-MM-DD`. Add the migration's file name to
   `qa/applied-migrations.txt`. Commit both. The file holds only what production answered: it is never filled
   from the local line. `qa/drift.sh --production` then says equal.
4. **The merge**, only then. The pages go live with it.
5. **The services.** `deploy/deploy.py <name>` for each edge function whose source changed (`deploy/README.md`).
6. **The baseline.** Run `db/dev/refresh_baseline.sh` (next section) and commit what it wrote, after every
   go-live, so that no applied migration stays in `migrations/`.

A migration is written so that the old pages and services keep working after step 1, because the steps are
minutes apart.

While a migration waits for its go-live, `checks/drift.expected` (what the repository builds) and
`checks/drift.production` (what production last answered) differ, as they should; `qa/run-all.sh` leaves the
comparison with production out and says how many migrations wait. Once nothing waits, it compares again.

## Refreshing the baseline

After every go-live the migrations that are now live are folded into the baseline, with one command:
`db/dev/refresh_baseline.sh` (as root). Why every time: a migration left in `migrations/` is run again at each
local build, and its include lines then stand for today's function files, not for the text it was written with
(`functions/README.md`, "An include always takes the current file"). Folded into the baseline, it is no longer
run.

The command refuses unless everything under `db/` and `qa/` is committed, every migration in `migrations/` is
named in `qa/applied-migrations.txt`, the archive is as its `MANIFEST` records it, the row in
`checks/drift.production` equals the line in `checks/drift.expected` (it prints both when they differ), and the
local database gives that line too. It does not read production itself: `checks/drift.production`, with its
date, is what it knows of it, and the header of `schema.sql` names that date. Then it writes `schema.sql` and
`dev/baseline_rows.sql` again, moves the migrations to `migrations/archive/`, records them in
`migrations/archive/MANIFEST`, sets `schema.version`, and proves the result by building the database from the
new files alone and comparing it with the one before. It commits nothing. Run twice in a row, the second run
changes nothing.

## The lock

The outside roles (`anon`, `authenticated`, and `PUBLIC`, which every role belongs to) can run, read and use nothing in schema `public`, because every tool reaches the database through `service_role` from its own edge function. Since `20261213_lock_1_defaults.sql` this is also the default for whatever the migration role (`postgres`) creates, so a new table, sequence or function starts closed to them while `service_role` keeps its access. The migration ends with a check of its own: if anything `postgres` owns is still open, or `service_role` lacks a right it needs on something `postgres` owns in `public` (all four on a table, select on a view, usage/select/update on a sequence, execute on a function; a right that reached it only through `PUBLIC` would otherwise be lost by the revokes), it stops with an error and changes nothing; an object owned by another role is named in a warning, and the check below shows it.

Since follow-up 5.5 a few objects are closed to `service_role` on purpose: the frozen table `crm_purchase_history` (select only: no row is added or removed and no column changed, except its two Catalogue link columns `cat_model_id` and `cat_variant_id`, which only the Catalogue load refreshes, through the definer function `cat_link_purchase_history()`), and the switched-off Colibri loaders, the comparison functions and the view `crm_lines_copy` (nothing; each carries a comment that starts "QUARANTINED by follow-up 5.5"). The lock migration is archived and is not run again; a test that replays it gives those rights back first (`tests/fixtures/quarantine_reopen.sql`).

The check (read-only; the same text is in `tests/lock_t1_outsiders.sql`; `lock_open_objects()` lists each open object with its owner, and is what the migration's own end check uses):

```sql
select
  (select count(*) from public.lock_open_objects() o where o.kind = 'function') as functions_open,
  (select count(*) from public.lock_open_objects() o where o.kind = 'relation') as relations_open,
  (select count(*) from public.lock_open_objects() o where o.kind = 'sequence') as sequences_open,
  (select count(*) from pg_class c
    where c.relnamespace = 'public'::regnamespace and c.relkind in ('r', 'p') and not c.relrowsecurity) as tables_without_rls,
  (select count(*) from pg_policy p join pg_class c on c.oid = p.polrelid
    where c.relnamespace = 'public'::regnamespace) as policies,
  (select count(*) from storage.buckets b where b.public) as public_buckets;
```

Expected row: `0 | 0 | 0 | 0 | 0 | 1` (the one public bucket is `catalogue-photos`, for the photos on the website).

Supabase's storage area (schema `storage`) keeps its own default privileges, set by Supabase, and is outside this rule: the migration leaves them as they are and only names them in a warning.

What stays open by default: an object created by a role other than `postgres` (for example `supabase_admin`) follows that role's defaults, which this migration cannot change (on Supabase, `postgres` may not alter `supabase_admin`'s defaults). The check query catches it: it counts every object in `public` whoever made it, so such a table, sequence or function shows up as `relations_open`, `sequences_open` or `functions_open` above 0 (part (h) of the test makes some and sees the counts move). If that happens, revoke from `anon, authenticated` (and `public` for a function) and run the check again.

One more effect: the default that stops new functions running for `PUBLIC` is global (Postgres cannot take that built-in default away for one schema only), so a function made as `postgres` in another schema from now on runs only for its owner and whoever it is granted to.


# Local test database

A throw-away PostgreSQL 16 cluster for running the SQL tests in `db/tests/`
without touching production. It never holds real data: it is built from
`db/schema.sql` (a snapshot of production) plus any migration newer than that
snapshot, and is deleted and recreated on every start.

Needs PostgreSQL 16 server binaries in `/usr/lib/postgresql/16/bin`. PostgreSQL
refuses to run as root, so the cluster runs as the OS user `pgdev` (created
on first start), so the scripts must be run as root (`local_db.sh` exits 2
otherwise). It lives in `/tmp/delardi-pg`, port 5544, trust auth.

## Snapshot and `db/schema.version`

`db/schema.sql` already contains the migrations up to a certain point.
`db/schema.version` holds the one-line file name of the last migration included
in the snapshot. `start` loads `db/schema.sql`, then applies every
`db/migrations/*.sql` whose file name sorts after that name, in name order
(with `ON_ERROR_STOP=1`, byte order: `env.sh` sets `LC_ALL=C`). `start` fails
at once if `db/schema.version` does not name a file in `db/migrations/`. After refreshing `db/schema.sql`, set
`db/schema.version` to the last migration it contains; otherwise `start` fails
re-applying migrations the snapshot already has.

`db/schema.sql` is schema-only (no rows, no GRANT/REVOKE), so `start` also runs
`db/dev/snapshot_fixup.sql` before the migrations: it adds fake seed rows (the
store, Alex with the manage-stock right), sets Supabase-style default
privileges (every table, sequence and function a migration creates in
`public` is granted to `anon`, `authenticated` and `service_role`, as on
Supabase), and revokes from `anon`/`authenticated` every table and sequence
already in the snapshot and execute on its `ops_*` functions. So a migration
that forgets a revoke leaves the object granted here too, and the rights
assertions in `db/tests/` catch it. The `s2_t2`-`s2_t5` tests include
`db/tests/fixtures/s2_seed.sql` (invented catalogue, stock and CRM rows, added only to an empty
catalogue), so every test in `db/tests/` passes on this database.

## Commands

```
db/dev/local_db.sh start            # (re)create the cluster, load snapshot + newer migrations
db/dev/local_db.sh stop             # stop it
db/dev/run_sql_tests.sh [pattern]   # run db/tests/<pattern>*.sql (default: s3_)
db/dev/export_functions.sh          # write db/functions/: one file per function, from this database
db/dev/make_paste.sh FILE           # print the text to paste into the Supabase SQL Editor for a migration
```

`start` prints the connection command:
`PSQL="psql -h /tmp/delardi-pg -p 5544 -U postgres -d postgres -X"`.

`run_sql_tests.sh` prints `PASS <file>` when a test ends with its `... ok`
result row, otherwise `FAIL <file>` with the error. It exits 1 if any test
failed or if no file matches (`no tests match db/tests/<pattern>*.sql`).

Before loading `schema.sql`, `start` creates the schema `extensions` with the
extension `pg_trgm` in it, as on Supabase, so the catalogue's search index
(`cat_models_search`) is built here too. The cluster is UTF-8 with the locale
`C.UTF-8`, so letters outside English behave as in production: `lower()` and
`upper()` change Cyrillic, and `ilike` matches it whatever the case. Sorting
of texts is byte by byte here; production sorts by its own language rules, so
a test must not depend on the order of texts.

Loading `schema.sql` reports two harmless errors, and `start` whitelists
exactly these: `transaction_timeout`, `schema "public" already exists`. Any
other `ERROR:` line in `schema_load.err` fails the start. It also checks at
least 61 public tables and that `ops_load_tickets(jsonb,text)`,
`ops_link_crm_tickets(text)` and the index `cat_models_search` exist; if that
check fails it prints `schema_load.err` too.

## Is the repository still equal to production?

`db/checks/drift.sql` is one read-only query that returns one row: for each
kind of thing in schema `public` a count and a short fingerprint. The kinds:
tables and views (columns, owner, storage options), constraints, indexes,
triggers, the views' queries, sequences, policies, the text, settings and
rights of functions, the rights on tables and sequences, the rights on the
schema itself, the default rights a new object gets when the role `postgres`
creates it, and the hand-made types (domains, composite types, enums). Run on
production (paste it into the Supabase SQL Editor) and on this database, the
two rows must be equal. `qa/drift.sh` runs it here and prints the row as one
line; `qa/drift.sh --expect db/checks/drift.expected` compares it with the
saved line and names the columns that differ. `qa/run-all.sh` runs that
comparison after the SQL tests, so a schema change that forgets to refresh
the saved line fails.

When a column differs, two more files find the cause. Both return one row
with one cell, because the SQL Editor shows only the first 100 rows of an
answer:

- `db/checks/drift_detail.sql`: every object as a line
  `kind|name|fingerprint`. Run it on both sides, save the two texts and
  compare them: a line on one side only, or with another fingerprint, is the
  object that differs.
- `db/checks/drift_body.sql` (optional): the full text behind the
  fingerprints of the four small kinds `views`, `defaults`, `schema_rights`
  and `types`. It shows, for one, whether a view differs or is only printed
  differently by PostgreSQL 16 and 17.

The three files share one text for what they look at (between the two
"shared part" marker lines); `qa/drift.sh` refuses to run if they differ.

After a migration that changes the schema, the saved line changes: print the
new one with `qa/drift.sh`, save it in `db/checks/drift.expected`, and
confirm it against production once the migration is applied there.

## One file per function

`db/functions/` holds the current text of every function of schema `public`, one file each
(`db/functions/README.md` has the rule and the steps for changing a function). Three scripts here serve it:

- `db/dev/export_functions.sh` writes the files from this database: a short header, the function exactly as
  `pg_get_functiondef()` prints it, its rights as `revoke` and `grant` lines made from the function's own list of
  rights, and `alter function ... owner to` only when the owner is not `postgres`. Running it twice changes
  nothing. It prints every file it adds, changes or removes (a file whose function is gone is removed). A file
  that differs from the database and has changes git has not saved is not touched: it prints `KEPT` and exits 1;
  `--force` replaces it. `-d DIR` writes into another folder; `--names` only lists `file name<TAB>signature`.
- `db/dev/expand_includes.sh FILE` prints a migration with every line `-- include: db/functions/<file>.sql`
  replaced by that file as it is now. `start` applies every migration through it, so a migration that changes a
  function holds only the include line. A misspelt include line, or one that names a missing file, stops `start`.
  A migration with include lines is loaded without checking function bodies against the tables, because the
  included text is today's and may use a column a later migration adds; `qa/functions.sh` checks every file at
  the end.
- `db/dev/make_paste.sh [-o FILE] <migration file> [db/functions/<file>.sql ...]` makes the one text to paste into
  the Supabase SQL Editor: a header, `begin;`, `set local lock_timeout = '5s';`, the migration with its includes
  expanded (its own first `set local lock_timeout = '5s';` left out), the function files named after it,
  `commit;` and `notify pgrst, 'reload schema';`. It refuses a migration with a `begin;` or `commit;` of its own.
  With this database running, the header lists the fingerprint (md5 of the stored text) of every included
  function, and the last lines hold a query that prints the same on production, to compare after pasting.

`qa/functions.sh` (run by `qa/run-all.sh` after the drift check) fails when a file and the database disagree.

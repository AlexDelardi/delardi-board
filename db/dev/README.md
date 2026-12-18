# Local test database

A throw-away PostgreSQL 16 cluster for running the SQL tests in `db/tests/`
without touching production. It never holds real data: it is built from the
baseline (`db/schema.sql` and `db/dev/baseline_rows.sql`) plus the migrations
in `db/migrations/`, and is deleted and recreated on every start.

Needs PostgreSQL 16 server binaries in `/usr/lib/postgresql/16/bin`. PostgreSQL
refuses to run as root, so the cluster runs as the OS user `pgdev` (created
on first start), so the scripts must be run as root (`local_db.sh` exits 2
otherwise). It lives in `/tmp/delardi-pg`, port 5544, trust auth.

## The baseline and `db/schema.version`

The baseline is two files, both written by `db/dev/refresh_baseline.sh` and never by hand:

- `db/schema.sql`: the structure of schema `public` as it is now, with its rights (who may use each table,
  sequence and function, and what a new object gets by default). It is a `pg_dump --schema-only` of this
  database, taken when it was checked equal to production.
- `db/dev/baseline_rows.sql`: the rows a freshly built database holds before any test runs, as `INSERT` lines
  in the order of each table's primary key, and the position of every sequence. They are settings rows, the list
  of tools, the task scopes, the training set, one invented person (with the rights the tests use) and the one
  store. Every row comes from a migration in this repository or from the old test seed; none is copied from
  production. Triggers are off while the file loads, so each row is stored exactly as written.

`db/schema.version` holds one line: the file name of the last migration the baseline contains. That file is in
`db/migrations/archive/`, with every other migration the baseline contains; nothing runs those any more.

`start` loads the two baseline files, each with `ON_ERROR_STOP=1` (a single error stops the start), then applies
every `db/migrations/*.sql` in name order (byte order: `env.sh` sets `LC_ALL=C`), also with `ON_ERROR_STOP=1`.
It stops before building anything, and says why, when

- `db/schema.version` does not name a file in `db/migrations/archive/`;
- a file in `db/migrations/` has a name that does not sort after it (it would not be applied in order);
- a file is in both `db/migrations/` and `db/migrations/archive/`.

The rights are production's: the outside roles (`anon`, `authenticated`, `PUBLIC`) hold nothing, the service
role holds everything, and what a migration creates starts the same way (`db/README.md`, "The lock"). So a
migration is tested against the defaults it will meet in production. The `s2_t2`-`s2_t5` tests include
`db/tests/fixtures/s2_seed.sql` (invented catalogue, stock and CRM rows, added only to an empty catalogue), so
every test in `db/tests/` passes on this database.

## Refreshing the baseline

`db/dev/refresh_baseline.sh` (as root, no arguments) folds the migrations in `db/migrations/` into the baseline:

1. It refuses if one of them is not named in `qa/applied-migrations.txt`: the baseline must never run ahead of
   production.
2. It rebuilds this database and refuses unless `qa/drift.sh --expect db/checks/drift.expected` says equal.
3. It writes `db/schema.sql` and `db/dev/baseline_rows.sql` from this database.
4. It moves the migrations to `db/migrations/archive/` (with `git mv`, so their history stays), writes the last
   one's name in `db/schema.version`, and takes the moved names off `qa/applied-migrations.txt`.
5. It rebuilds this database from the new files alone and checks that nothing was lost: the drift line is still
   equal, and the structure and the rows, dumped again, are the same text as in step 3, byte for byte.

It commits nothing. Run twice in a row, the second run changes no file. The two files do not depend on the day
or the machine: the lines of `pg_dump` that name its version, and its two `\restrict` lines with a random key,
are left out. The dates inside `baseline_rows.sql` are the moment the rows were first made and stay as they are
from then on; no test depends on them.

## Commands

```
db/dev/local_db.sh start            # (re)create the cluster, load the baseline + db/migrations/
db/dev/local_db.sh stop             # stop it
db/dev/run_sql_tests.sh [pattern]   # run db/tests/<pattern>*.sql (default: s3_)
db/dev/export_functions.sh          # write db/functions/: one file per function, from this database
db/dev/make_paste.sh FILE           # print the text to paste into the Supabase SQL Editor for a migration
db/dev/refresh_baseline.sh          # write the baseline again and archive the migrations it now contains
```

`start` prints the connection command:
`PSQL="psql -h /tmp/delardi-pg -p 5544 -U postgres -d postgres -X"`.

`run_sql_tests.sh` prints `PASS <file>` when a test ends with its `... ok`
result row, otherwise `FAIL <file>` with the error. It exits 1 if any test
failed or if no file matches (`no tests match db/tests/<pattern>*.sql`).

Before loading `schema.sql`, `start` creates the roles Supabase has
(`anon`, `authenticated`, `service_role`, and `supabase_admin` for the tests) and the schema
`extensions` with the extension `pg_trgm` in it, as on Supabase, so the
catalogue's search index (`cat_models_search`) is built here too. The cluster is UTF-8 with the locale
`C.UTF-8`, so letters outside English behave as in production: `lower()` and
`upper()` change Cyrillic, and `ilike` matches it whatever the case. Sorting
of texts is byte by byte here; production sorts by its own language rules, so
a test must not depend on the order of texts.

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

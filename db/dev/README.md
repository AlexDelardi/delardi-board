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
  database, taken when its fingerprint line equalled `db/checks/drift.expected` and the row production had
  given (`db/checks/drift.production`, with the day production was read; the file's header names that day).
- `db/dev/baseline_rows.sql`: the rows a freshly built database holds before any test runs, as `INSERT` lines
  in the order of each table's primary key, and the position of every sequence. They are settings rows, the list
  of tools, the task scopes, the training set, one invented person (with the rights the tests use) and the one
  store. Every row comes from a migration in this repository or from the old test seed; none is copied from
  production. Triggers are off while the file loads, so each row is stored exactly as written.

`db/schema.version` holds one line: the file name of the last migration the baseline contains. That file is in
`db/migrations/archive/`, with every other migration the baseline contains; nothing runs those any more.

`start` loads the two baseline files, each with `ON_ERROR_STOP=1` (a single error stops the start), then applies
every `db/migrations/*.sql` in name order (byte order: `env.sh` sets `LC_ALL=C`). A migration is applied the way
production will get it: `start` runs the text `db/dev/make_paste.sh --body <migration>` prints, which is the
paste's own transaction (`begin;`, `set local lock_timeout = '5s';`, the migration with every include line
replaced by its file, `commit;`). So it runs as one transaction, with function bodies checked against the
tables as PostgreSQL does by default, and whatever `make_paste.sh` refuses (a `begin;` or `commit;` of its own,
a misspelt include line) stops the start too. When a migration fails, nothing of it is kept, and the text that
was run stays in `/tmp/delardi-pg/migration_paste.sql`: the line numbers in the error are that file's.

It stops before building anything, and says why, when

- `db/schema.version` does not name a file in `db/migrations/archive/`;
- a file in `db/migrations/` has a name that does not sort after the one in `db/schema.version` (it would not
  be applied in order). The message names what the name must sort after and gives a name that does
  (`db/migrations/README.md` has the naming rule);
- a file is in both `db/migrations/` and `db/migrations/archive/`.

The rights are production's: the outside roles (`anon`, `authenticated`, `PUBLIC`) hold nothing, the service
role holds everything, and what a migration creates starts the same way (`db/README.md`, "The lock"). So a
migration is tested against the defaults it will meet in production. The `s2_t2`-`s2_t5` tests include
`db/tests/fixtures/s2_seed.sql` (invented catalogue, stock and CRM rows, added only to an empty catalogue), so
every test in `db/tests/` passes on this database.

## Refreshing the baseline

`db/dev/refresh_baseline.sh` (as root, no arguments) folds the migrations in `db/migrations/` into the baseline:

0. It refuses if `git status --porcelain -- db qa` shows anything: the baseline is made from committed files
   only, and the undo of a failed refresh (`git restore --staged --worktree db qa`) would throw uncommitted
   work away. It also refuses if a file in `db/migrations/archive/` is not as `db/migrations/archive/MANIFEST`
   records it.
1. It refuses if one of them is not named in `qa/applied-migrations.txt`: the baseline must never run ahead of
   production. And it refuses unless the data line of `db/checks/drift.production` (the row production gave,
   saved by hand with a line `# read: YYYY-MM-DD`) equals the data line of `db/checks/drift.expected`; it prints
   both when they differ. The script never reads production: that file is all it knows of it.
2. It rebuilds this database and refuses unless `qa/drift.sh --expect db/checks/drift.expected` says equal.
3. It writes `db/schema.sql` and `db/dev/baseline_rows.sql` from this database. The header of `db/schema.sql`
   says what was checked and names the day production was read.
4. It moves the migrations to `db/migrations/archive/` (with `git mv`, so their history stays; if git cannot
   move a file it stops), writes the last one's name in `db/schema.version`, takes the moved names off
   `qa/applied-migrations.txt`, and writes `db/migrations/archive/MANIFEST` again: one line per archived
   migration, `sha256  name`, sorted by name (the form `sha256sum -c` reads).
5. It rebuilds this database from the new files alone and checks that nothing was lost: the drift line is still
   equal, and the structure and the rows, dumped again, are the same text as in step 3, byte for byte.

It commits nothing. Run twice in a row, the second run changes no file. Run it after every go-live, so that
no applied migration stays in `db/migrations/` (`db/README.md`, "Refreshing the baseline", says why). The two
files do not depend on the day or the machine (the one date in them is the day production was read): the lines of `pg_dump` that name its version, and its two `\restrict` lines with a random key,
are left out. The dates inside `baseline_rows.sql` are the moment the rows were first made and stay as they are
from then on; no test depends on them.

## Commands

```
db/dev/local_db.sh start            # (re)create the cluster, load the baseline + db/migrations/
db/dev/local_db.sh stop             # stop it
db/dev/run_sql_tests.sh [pattern]   # run db/tests/<pattern>*.sql (default: s3_)
db/dev/export_functions.sh          # write db/functions/: one file per function, from this database
db/dev/make_paste.sh FILE           # print the text to paste into the Supabase SQL Editor for a migration
db/dev/make_paste.sh --body FILE    # only its transaction, begin; to commit; (what start runs for a migration)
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
comparison on a database it has just built again (the SQL tests leave
theirs changed), so a schema change that forgets to refresh the saved line
fails.

Two files hold a saved line, and they are not the same thing:

- `db/checks/drift.expected` is what this repository builds. It is saved
  from `qa/drift.sh` whenever a migration changes the schema.
- `db/checks/drift.production` is what production answered, with the day
  it was read in a line `# read: YYYY-MM-DD`. It is saved only from
  production's own answer, at each go-live (`db/README.md`, "Going live"),
  never from the local line. `qa/drift.sh --production` compares this
  database with it. `qa/run-all.sh` runs that comparison when no migration
  waits for its go-live (every file in `db/migrations/` is named in
  `qa/applied-migrations.txt`); while one waits, production rightly
  differs, and the line of the summary says `skipped` and how many wait.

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
new one with `qa/drift.sh` and save it in `db/checks/drift.expected`. Once
the migration is applied to production, run `db/checks/drift.sql` there and
save that row, with the day, in `db/checks/drift.production`.

## One file per function

`db/functions/` holds the current text of every function of schema `public`, one file each
(`db/functions/README.md` has the rule and the steps for changing a function). Three scripts here serve it:

- `db/dev/export_functions.sh` writes the files from this database: a short header, the function exactly as
  `pg_get_functiondef()` prints it, its rights as `revoke` and `grant` lines made from the function's own list of
  rights, and `alter function ... owner to` only when the owner is not `postgres`. A procedure gets a file the
  same way; an aggregate in `public` is refused in one line that names it, and nothing is written. Running it
  twice changes nothing. It prints every file it adds, changes or removes (a file whose function is gone is removed). A file
  that differs from the database and has changes git has not saved is not touched: it prints `KEPT` and exits 1;
  `--force` replaces it. `-d DIR` writes into another folder; `--names` only lists `file name<TAB>signature`.
- `db/dev/expand_includes.sh FILE` prints a migration with every line `-- include: db/functions/<file>.sql`
  replaced by that file as it is now. `make_paste.sh` expands through it, and `start` through `make_paste.sh`,
  so a migration that changes a function holds only the include line. A misspelt include line, or one that
  names a missing file, stops both.
- `db/dev/make_paste.sh [-o FILE] <migration file>` makes the one text to paste into the Supabase SQL Editor: a
  header, `begin;`, `set local lock_timeout = '5s';`, the migration with its includes expanded (its own first
  `set local lock_timeout = '5s';` left out), `commit;` and `notify pgrst, 'reload schema';`. With `--body` it
  prints only the part from `begin;` to `commit;`, which is what `start` runs: one code path for the local
  database and for production. It takes one migration file and nothing else: a function file reaches the paste
  only through an include line in the migration (naming one on the command line is refused, since the local
  database would not have run it). It refuses a migration with a transaction statement of its own: `begin`,
  `begin transaction`, `begin work`, `start transaction`, `commit`, `end`, `abort` or `rollback`, in any case;
  comments, quoted texts and the body of a `do` block are not looked at. The header names the commit the paste
  was made from, with `+ uncommitted changes` when the working tree differs from it. With this database
  running, the header also lists the fingerprint (md5 of the stored text) of every included function, and the
  last lines hold a query that prints the same on production, to compare after pasting.

`qa/functions.sh` (run by `qa/run-all.sh` after the drift checks, on the same freshly built database) fails when
a file and the database disagree.

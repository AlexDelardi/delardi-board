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
```

`start` prints the connection command:
`PSQL="psql -h /tmp/delardi-pg -p 5544 -U postgres -d postgres -X"`.

`run_sql_tests.sh` prints `PASS <file>` when a test ends with its `... ok`
result row, otherwise `FAIL <file>` with the error. It exits 1 if any test
failed or if no file matches (`no tests match db/tests/<pattern>*.sql`).

Before loading `schema.sql`, `start` creates the schema `extensions` with the
extension `pg_trgm` in it, as on Supabase, so the catalogue's search index
(`cat_models_search`) is built here too. The cluster is UTF-8, like production.

Loading `schema.sql` reports two harmless errors, and `start` whitelists
exactly these: `transaction_timeout`, `schema "public" already exists`. Any
other `ERROR:` line in `schema_load.err` fails the start. It also checks at
least 61 public tables and that `ops_load_tickets(jsonb,text)`,
`ops_link_crm_tickets(text)` and the index `cat_models_search` exist; if that
check fails it prints `schema_load.err` too.

## Is the repository still equal to production?

`db/checks/drift.sql` is one read-only query that returns one row: for each
kind of thing in schema `public` (tables and their columns, constraints,
indexes, triggers, views, sequences, policies, the text, settings and rights
of functions, the rights on tables and sequences) a count and a short
fingerprint. Run on production (paste it into the Supabase SQL Editor) and
on this database, the two rows must be equal. `qa/drift.sh` runs it here and
prints the row as one line; `qa/drift.sh --expect db/checks/drift.expected`
compares it with the saved line and names the columns that differ. When a
column differs, run `db/checks/drift_detail.sql` on both sides (one row per
object) and compare the two outputs to find the object.

After a migration that changes the schema, the saved line changes: print the
new one with `qa/drift.sh`, save it in `db/checks/drift.expected`, and
confirm it against production once the migration is applied there.

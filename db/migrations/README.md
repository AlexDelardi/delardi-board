# Migrations

This folder holds the migrations that are newer than the baseline (`db/schema.sql`): the changes being prepared,
and the ones gone live since the baseline was last refreshed. Right now there are none.

- A new migration is a file here named `<date>_<tool>_<n>_<what>.sql`. Its name must sort after the one in
  `db/schema.version`; `db/dev/local_db.sh start` applies every file here in name order on top of the baseline,
  and stops if a name does not sort after it.
- No `begin;` or `commit;` in the file. A function is not written out in it: one line
  `-- include: db/functions/<file>.sql` stands for the function's file (`db/functions/README.md`).
- When a migration has gone live, its file name is added to `qa/applied-migrations.txt`.
- `archive/` holds the migrations the baseline already contains. `db/dev/refresh_baseline.sh` moves a migration
  there, and only one that `qa/applied-migrations.txt` names.

The steps from writing a migration to its go-live are in `db/README.md`.

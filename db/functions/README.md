# One file per database function

This folder holds the current text of every function in schema `public`: one file per function, 304 today. To
read what a function does now, open its file; there is no need to replay the migrations that built it.

## The rule

A function's text lives here and nowhere else. A migration that creates or changes a function does not repeat the
text: it holds one line,

```
-- include: db/functions/<file>.sql
```

and the local test database (`db/dev/local_db.sh start`) and the paste for production (`db/dev/make_paste.sh`)
both put the file's content in place of that line. The line must be written exactly so, from the first column.
The migrations written before this folder existed (all in `db/migrations/archive/` now) keep their own copies of
the functions and are not changed.

`qa/functions.sh` (part of `qa/run-all.sh`) keeps the files true: it fails when a function has no file, a file has
no function, or a file would load to anything other than what the database built from the repository has (text,
arguments and other settings, rights).

## What a file holds

1. Three comment lines: the signature and where the file comes from.
2. The function, exactly as PostgreSQL prints it (`pg_get_functiondef`), then `;`.
3. Its rights: who may not run it (`revoke execute ... from public, anon, authenticated;`) and who may
   (`grant execute ... to service_role;`), made from the function's own list of rights.
4. `alter function ... owner to ...;` only when the owner is not `postgres`.

Nothing else belongs in a file. A comment about the function goes inside its body.

## How overloads are named

A function whose name exists once is `<name>.sql`. When a name exists more than once (the same name with other
arguments), every one of them is `<name>__<argument types joined with _>.sql`: `ses_gate__text.sql` and
`ses_gate__text_text.sql`. No arguments is `noargs`, and `[]` is written `_array`:
`cat_apply_overlay__noargs.sql` and `cat_apply_overlay__text_array.sql`. Giving a second function an existing name
therefore renames the first one's file; `db/dev/export_functions.sh` does that.

## How to change a function

1. Change its file here. For a new function, write a new file: the function (`create or replace function
   public....`) and its `revoke` line.
2. Add a migration in `db/migrations/` with the include line (and whatever else the change needs: columns,
   data). No `begin;` or `commit;` in it. If a test in `db/tests/` runs an archived migration that holds this
   function, it would put the old text back: retire or rewrite that test in the same change (`db/README.md`).
3. Rebuild the local database: `db/dev/local_db.sh stop; db/dev/local_db.sh start`.
4. Run `db/dev/export_functions.sh`. For a changed body it reports nothing. When it prints `KEPT` (a new file,
   or a changed first line), the database already has your function and the file only is not in the standard
   form yet: run `db/dev/export_functions.sh --force`.
5. Run the tests and `qa/functions.sh`; save the new line of `qa/drift.sh` in `db/checks/drift.expected`.
6. Make the paste: `db/dev/make_paste.sh -o <file outside the repository> db/migrations/<migration>.sql`, run
   it in the Supabase SQL Editor, and compare the fingerprints it lists with the answer of the query in its last
   lines. Then run `db/checks/drift.sql` on production: the row must equal `db/checks/drift.expected`, and is
   saved with the day in `db/checks/drift.production` (`db/README.md`, "Going live").

The paste holds what the migration includes and nothing more: `make_paste.sh` takes no function file on the
command line. The local database runs the same transaction (`db/dev/make_paste.sh --body`), with function bodies
checked, so what step 3 built is what production is given.

To drop a function, the migration drops it and the file is deleted (step 4 removes it and says so). A change of
arguments or return type needs a `drop function` in the migration before the include line.

Do not run `db/dev/export_functions.sh --force` between steps 1 and 3: the database still has the old text, and
it would be written over your change.

## An include always takes the current file

The include line names a file, not a version of it. When a later migration changes the same function again, the
file changes, and from then on the earlier migration's include line stands for the newer text too when the local
database is built.

That is fine as long as applied migrations do not stay in `db/migrations/`, which is the rule: **after every
go-live the baseline is refreshed** (`db/dev/refresh_baseline.sh`), so the migrations that are live move to the
archive and are not run again. Then the only migrations that are run are the ones being prepared, and their
include lines stand for exactly the text that will be pasted. Three more reasons:

- What is tested is the end state: the database after all migrations. If an earlier migration is still there,
  the newer text is loaded early and again later, and the result is the same.
- Production never replays migrations. It got the text that was pasted at the time; that paste is kept with the
  owner's records, outside this repository.
- `qa/drift.sh --expect db/checks/drift.expected` on the repository, and the same row from `db/checks/drift.sql`
  on production, is the proof that the two are equal now.

So the history of a function's text is in git (`git log -p db/functions/<file>.sql`), not in the migrations.

What follows from it, when a function that an earlier migration in `db/migrations/` includes is changed again
(two changes to one function prepared before either goes live, or a baseline that was not refreshed):

- The newer text may use a column or table that the earlier migration does not have yet. Every migration is run
  locally as production runs it, with function bodies checked, so for a function PostgreSQL checks when it is
  made (language `sql`) the build stops at the earlier migration and names the missing column. Then refresh the
  baseline if the earlier migration is live; if both are still being prepared, make them one migration, or
  move the column into the earlier one.
- New arguments or a new return type: the newer migration drops the old function first, with
  `drop function if exists`, because locally the earlier include has already made the new one.
- The function is dropped, or its file gets another name (a second function of the same name appears): the
  earlier include line now names a file that is not there, and `db/dev/local_db.sh start` stops and names the
  line. Delete that line (or give it the new file name) in the same change. It is the one case where an applied
  migration is touched, and only its include line.

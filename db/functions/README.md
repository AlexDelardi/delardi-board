# One file per database function

This folder holds the current text of every function in schema `public`: one file per function, 285 today. To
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
   data). No `begin;` or `commit;` in it.
3. Rebuild the local database: `db/dev/local_db.sh stop; db/dev/local_db.sh start`.
4. Run `db/dev/export_functions.sh`. For a changed body it reports nothing. When it prints `KEPT` (a new file,
   or a changed first line), the database already has your function and the file only is not in the standard
   form yet: run `db/dev/export_functions.sh --force`.
5. Run the tests and `qa/functions.sh`; save the new line of `qa/drift.sh` in `db/checks/drift.expected`.
6. Make the paste: `db/dev/make_paste.sh -o <file outside the repository> db/migrations/<migration>.sql`, run
   it in the Supabase SQL Editor, and compare the fingerprints it lists with the answer of the query in its last
   lines. Then run `db/checks/drift.sql` on production: the row must equal `db/checks/drift.expected`.

To drop a function, the migration drops it and the file is deleted (step 4 removes it and says so). A change of
arguments or return type needs a `drop function` in the migration before the include line.

Do not run `db/dev/export_functions.sh --force` between steps 1 and 3: the database still has the old text, and
it would be written over your change.

## An include always takes the current file

The include line names a file, not a version of it. When a later migration changes the same function again, the
file changes, and from then on the earlier migration's include line stands for the newer text too when the local
database is built.

That is fine, for three reasons:

- What is tested is the end state: the database after all migrations. The newer text is loaded early and again
  later, and the result is the same.
- Production never replays migrations. It got the text that was pasted at the time; that paste is kept with the
  owner's records, outside this repository.
- `qa/drift.sh --expect db/checks/drift.expected` on the repository, and the same row from `db/checks/drift.sql`
  on production, is the proof that the two are equal now.

So the history of a function's text is in git (`git log -p db/functions/<file>.sql`), not in the migrations.

What follows from it, when a function that an earlier migration includes is changed again:

- The newer text may use a column or table that the earlier migration does not have yet. So that the build does
  not stop there, a migration with include lines is loaded locally without checking function bodies against the
  tables (`check_function_bodies = off`). Nothing is lost: `qa/functions.sh` loads every file again at the end,
  with the check on.
- New arguments or a new return type: the newer migration drops the old function first, with
  `drop function if exists`, because locally the earlier include has already made the new one.
- The function is dropped, or its file gets another name (a second function of the same name appears): the
  earlier include line now names a file that is not there, and `db/dev/local_db.sh start` stops and names the
  line. Delete that line (or give it the new file name) in the same change. It is the one case where an applied
  migration is touched, and only its include line.

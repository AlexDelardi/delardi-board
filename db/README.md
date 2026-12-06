# Database structure

`schema.sql` is the structure of the live Supabase database (schema `public`):
61 tables, their keys, indexes, views, triggers and 88 functions.
**No data and no keys** — it is a `pg_dump --schema-only` taken on 11 November 2026, after Sprint 2.

- It is a snapshot, not a migration history. The migrations applied so far live in the
  database itself (`supabase_migrations.schema_migrations`); Sprint 2's are also in
  `migrations/`, with their tests in `tests/` and an emergency undo in `rollback/`.
- Refresh it after every migration with the same command used for the backups
  (see `S1_Map_Reality_Report_11Nov2026.md` in the Delardi project, §7),
  adding `--schema-only -f schema.sql`, and commit it with the change.
- Full backups (`*.dump`) hold client data and never go into this repository.

## Sign-in hardening (December 2026)

Three migrations, applied to production in this order, by pasting them and then comparing each new function's definition with the one in the local database (`pg_get_functiondef`). They only add things, so they can stay if the code is rolled back.

1. `20261209_ses_1_session_check.sql` — `ses_check` (a session lives 8 hours and ends after 30 idle minutes), the `sec_notices` inbox and `sec_notice`.
2. `20261209_ses_2_tries.sql` — `ses_gate` reserves each sign-in try, `ses_record` settles it; the wrong-try limits; the `ses_known_addresses` table, seeded from the sign-in history.
3. `20261209_ses_3_last_admin.sql` — a trigger on `board_users` that refuses any change leaving no active administrator.

## Remembered devices, notices and Edit Performance (December 2026)

Three more migrations, applied to production in this order. They only add things, except that `ses_gate(text)`, `ses_record(bigint, boolean)`, `ses_outside_count(bigint)`, `acc_set_right`, `acc_snapshot`, `acc_right_keys`, `perf_save_month` and `perf_mark_ticket` are re-created (the first two as thin wrappers with the same names, arguments and answers, so the live home service keeps working until it is redeployed). There is one change of data: when the column `board_users.can_edit_performance` is added, Edit Performance is given once to active administrators who can see Performance (the one-off function that does it is dropped at the end of the file). From then on the database itself refuses a target change or a ticket mark from a person without Edit Performance ("This account cannot edit Performance."), whichever service calls it. And one table check is added, `board_users_edit_perf_needs_view` (nobody has Edit without See). Each file starts with `set local lock_timeout = '5s'` and is applied as one transaction: if it stops on a lock, nothing is changed; run it again. Apply them first, then reload the REST schema (`notify pgrst, 'reload schema';`), then redeploy the services; the go-live steps are kept with the owner's records, outside this repository.

1. `20261212_dev_1_devices.sql` — remembered devices (`ses_devices`, `ses_device_people`), the device wrong-try allowance (5 per device; 40 shared across the devices one person first signed in on in the last 24 hours, which never pauses an older device such as a shared till browser), at most 8 devices per person (a 9th forgets the least recently used one only that person has used, or is not remembered), `ses_gate(p_ip, p_device)` and `ses_settle`, and the `outside_limit` setting (`ses_settings`).
2. `20261212_dev_2_access.sql` — the Access tool's device list and security notices (`dev_*`, `ntc_*`), and the Edit Performance right (`board_users.can_edit_performance`, which needs See Performance, and is checked by `perf_save_month` and `perf_mark_ticket` too).
3. `20261212_dev_3_ticket_search.sql` — `pos_ticket_find`, the till's ticket search that does not match client names for a person without the CRM right; `pos_ticket_list` stays as it is.

The eleven edge functions all have their source here, and are deployed with `deploy/deploy.py` (see `deploy/README.md`):

| Function | Source |
|---|---|
| `hub-api` | `home/api/index.ts` |
| `access-api` | `access/src/api/index.ts` |
| `tasks-api` | `tasks/src/api/index.ts` |
| `perf-api` | `perf/src/api/index.ts` |
| `sales-api` | `sales/src/api/index.ts` |
| `stock-api` | `stock/src/api/index.ts` |
| `catalogue-api` | `catalogue/src/api/index.ts` + `filter-v2.ts` |
| `crm-api` | `crm/src/api/index.ts` |
| `crm-cockpit` | `crm/src/api-cockpit/index.ts` |
| `crm-import` | `crm/src/import-api/index.ts` |
| `board-api` | `board/src/api/index.ts` (to be retired) |

## The lock (December 2026)

The outside roles, `anon` and `authenticated`, can run, read and use nothing in schema `public`: every tool reaches the database through the service role from its own edge function. Since `20261213_lock_1_defaults.sql` this is the database's default, so a table, sequence or function that a migration creates starts closed to them (and a new function no longer runs for `PUBLIC`), while `service_role` keeps its access; migrations still revoke by hand as before, and the check below is the proof.

The check (read-only; the same text is in `tests/lock_t1_outsiders.sql`):

```sql
select
  (select count(*) from pg_proc p
    where p.pronamespace = 'public'::regnamespace
      and (has_function_privilege('anon', p.oid, 'execute')
        or has_function_privilege('authenticated', p.oid, 'execute'))) as functions_open,
  (select count(*) from pg_class c
    where c.relnamespace = 'public'::regnamespace and c.relkind in ('r', 'p', 'v', 'm', 'f')
      and (has_table_privilege('anon', c.oid, 'select,insert,update,delete,truncate,references,trigger')
        or has_table_privilege('authenticated', c.oid, 'select,insert,update,delete,truncate,references,trigger')
        or has_any_column_privilege('anon', c.oid, 'select,insert,update,references')
        or has_any_column_privilege('authenticated', c.oid, 'select,insert,update,references')
        or exists (select 1 from aclexplode(c.relacl) a
                    where a.grantee = 0 or a.grantee in (select oid from pg_roles where rolname in ('anon', 'authenticated'))))) as relations_open,
  (select count(*) from pg_class c
    where c.relnamespace = 'public'::regnamespace and c.relkind = 'S'
      and (has_sequence_privilege('anon', c.oid, 'usage,select,update')
        or has_sequence_privilege('authenticated', c.oid, 'usage,select,update'))) as sequences_open,
  (select count(*) from pg_class c
    where c.relnamespace = 'public'::regnamespace and c.relkind in ('r', 'p') and not c.relrowsecurity) as tables_without_rls,
  (select count(*) from pg_policy p join pg_class c on c.oid = p.polrelid
    where c.relnamespace = 'public'::regnamespace) as policies,
  (select count(*) from storage.buckets b where b.public) as public_buckets;
```

Expected row: `0 | 0 | 0 | 0 | 0 | 1` (the one public bucket is `catalogue-photos`, for the photos on the website).

What stays open by default: the migrations run as `postgres`, which on Supabase may not change the defaults of `supabase_admin`, so an object made as `supabase_admin` (for example a table made in the dashboard's table editor) is still opened to `anon` and `authenticated` when it is made. The check counts every object in `public` whoever made it, so such a table, its sequence or a function shows up at once as `relations_open`, `sequences_open` or `functions_open` above 0 (part (e) of the test makes one and sees the counts move). Make tables with a migration, not in the dashboard; if one was made there, revoke from `anon, authenticated` and run the check again.

One more effect: the default that stops new functions running for `PUBLIC` is global (Postgres cannot take that built-in default away for one schema only), so a function made as `postgres` in another schema from now on runs only for its owner and whoever it is granted to.

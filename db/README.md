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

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

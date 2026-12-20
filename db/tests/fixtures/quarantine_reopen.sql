-- Test helper: the rights follow-up 5.5 (20270101_ops_w5_05_freeze_copy.sql) took from service_role on purpose, given
-- back. Only for a test that runs the lock migration of 13 Dec again (archive/20261213_lock_1_defaults.sql): that
-- migration stops when service_role lacks a right on anything in public, which was true of every object then and is
-- no longer: the purchase history is read-only, and the Colibri loaders, the comparison and its view are closed
-- (quarantine). The test names these closures and checks them first, then runs this inside its own transaction, which
-- is rolled back. The freeze triggers stay on: nothing here lets a write through.
grant insert, update, delete on table public.crm_purchase_history to service_role;
grant select on table public.crm_lines_copy to service_role;
grant execute on function public.crm_import_prepare(bigint), public.crm_import_apply(bigint, text),
  public.crm_import_undo(bigint, text), public.crm_import_summary(bigint), public.crm_import_detail(bigint),
  public.crm_import_decide(bigint, text, text, text), public.ops_load_tickets(jsonb, text),
  public.ops_link_crm_tickets(text), public.ops_sales_compare(), public.ops_sales_compare_detail() to service_role;

-- public.crm_purchase_history_frozen()
-- Generated from the database by db/dev/export_functions.sh. Change the function here, then make the migration
-- with db/dev/make_paste.sh — see db/functions/README.md
CREATE OR REPLACE FUNCTION public.crm_purchase_history_frozen()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'public', 'pg_temp'
AS $function$
begin
  -- The purchase history (crm_purchase_history: the CRM's copy of the sales until follow-up 5.5) is frozen. No row
  -- is added, changed or removed, by any role, and there is no setting that lets a write through: a sale is posted
  -- through the Cash Registry and read from its ticket. Two triggers call this: one before every row written or
  -- deleted, one before a TRUNCATE.
  raise exception 'crm_purchase_history is frozen: % refused. Sales are posted through the Cash Registry and read from the tickets.', lower(tg_op);
  return null;
end $function$;
revoke execute on function public.crm_purchase_history_frozen() from public, anon, authenticated;
grant execute on function public.crm_purchase_history_frozen() to service_role;

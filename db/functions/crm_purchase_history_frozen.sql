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
  -- is added or removed and no sale is changed, by any role, and there is no setting that lets a write through: a
  -- sale is posted through the Cash Registry and read from its ticket. Two triggers call this, both ENABLE ALWAYS
  -- (they fire under session_replication_role = replica too): one before every row written or deleted, one before
  -- a TRUNCATE.
  -- One update is let through: a row in which nothing differs but its two Catalogue link columns, cat_model_id and
  -- cat_variant_id. The Catalogue load matches them again from the line's article (cat_link_purchase_history), so
  -- an old purchase follows a design loaded later. Every other column must be as it was, compared whole.
  if tg_op = 'UPDATE' then
    if (to_jsonb(new) - 'cat_model_id' - 'cat_variant_id') = (to_jsonb(old) - 'cat_model_id' - 'cat_variant_id') then
      return new;
    end if;
  end if;
  raise exception 'crm_purchase_history is frozen: % refused. Sales are posted through the Cash Registry and read from the tickets.', lower(tg_op);
  return null;
end $function$;
revoke execute on function public.crm_purchase_history_frozen() from public, anon, authenticated;
grant execute on function public.crm_purchase_history_frozen() to service_role;

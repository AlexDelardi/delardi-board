-- public.crm_import_discard(p_batch bigint, p_actor text)
-- Generated from the database by db/dev/export_functions.sh. Change the function here, then make the migration
-- with db/dev/make_paste.sh — see db/functions/README.md
CREATE OR REPLACE FUNCTION public.crm_import_discard(p_batch bigint, p_actor text)
 RETURNS void
 LANGUAGE plpgsql
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare b crm_import_batches%rowtype;
begin
  select * into b from crm_import_batches where id = p_batch for update;
  if not found or b.status <> 'staged' then perform crm_fail('Only a refresh waiting for a decision can be discarded.'); end if;
  update crm_import_batches set status = 'discarded', decided_at = now(), decided_by = p_actor where id = p_batch;
  delete from crm_import_buyers where batch_id = p_batch;
  delete from crm_import_sales where batch_id = p_batch;
  delete from crm_import_cards where batch_id = p_batch;
  delete from crm_import_lines where batch_id = p_batch;
end $function$;
revoke execute on function public.crm_import_discard(bigint, text) from public, anon, authenticated;
grant execute on function public.crm_import_discard(bigint, text) to service_role;

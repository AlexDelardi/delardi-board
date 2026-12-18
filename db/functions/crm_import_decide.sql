-- public.crm_import_decide(p_batch bigint, p_name_key text, p_decision text, p_actor text)
-- Generated from the database by db/dev/export_functions.sh. Change the function here, then make the migration
-- with db/dev/make_paste.sh — see db/functions/README.md
CREATE OR REPLACE FUNCTION public.crm_import_decide(p_batch bigint, p_name_key text, p_decision text, p_actor text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare b crm_import_batches%rowtype; n int;
begin
  select * into b from crm_import_batches where id = p_batch for update;
  if not found or b.status <> 'staged' then perform crm_fail('This refresh is no longer waiting for a decision.'); end if;
  if p_decision not in ('new','skip','clear') and not exists (
       select 1 from crm_import_lines l join crm_clients c on c.client_id = p_decision
       where l.batch_id = p_batch and l.name_key = p_name_key and p_decision = any(l.candidates)
         and c.record_state not in ('merged','deleted','to_delete')) then
    perform crm_fail('Choose one of the suggested clients, a new client, or leave the line out.');
  end if;
  update crm_import_lines set decision = nullif(p_decision, 'clear')
  where batch_id = p_batch and name_key = p_name_key and candidates is not null and dup_tx_id is null;
  get diagnostics n = row_count;
  if n = 0 then perform crm_fail('There is nothing to decide for that name.'); end if;
  return crm_import_prepare(p_batch);
end $function$;
revoke execute on function public.crm_import_decide(bigint, text, text, text) from public, anon, authenticated;
grant execute on function public.crm_import_decide(bigint, text, text, text) to service_role;

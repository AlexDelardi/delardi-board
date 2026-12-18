-- public.crm_clear_duplicate(p_id text, p_other text, p_actor text)
-- Generated from the database by db/dev/export_functions.sh. Change the function here, then make the migration
-- with db/dev/make_paste.sh — see db/functions/README.md
CREATE OR REPLACE FUNCTION public.crm_clear_duplicate(p_id text, p_other text, p_actor text)
 RETURNS void
 LANGUAGE plpgsql
 SET search_path TO 'public', 'pg_temp'
AS $function$
begin
  if p_id = p_other then perform crm_fail('Choose two different records.'); end if;
  perform 1 from crm_clients where client_id = p_id;
  if not found then perform crm_fail('No record with that reference.'); end if;
  perform 1 from crm_clients where client_id = p_other;
  if not found then perform crm_fail('No record with that reference.'); end if;
  insert into crm_events (client_id, actor, action, new_value, note) values
    (p_id, p_actor, 'duplicate_cleared', p_other, 'Checked: not the same person as ' || p_other || '.'),
    (p_other, p_actor, 'duplicate_cleared', p_id, 'Checked: not the same person as ' || p_id || '.');
end $function$;
revoke execute on function public.crm_clear_duplicate(text, text, text) from public, anon, authenticated;
grant execute on function public.crm_clear_duplicate(text, text, text) to service_role;

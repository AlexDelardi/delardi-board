-- public.crm_missed_set(p_id text, p_missed bigint, p_status text, p_actor text)
-- Generated from the database by db/dev/export_functions.sh. Change the function here, then make the migration
-- with db/dev/make_paste.sh — see db/functions/README.md
CREATE OR REPLACE FUNCTION public.crm_missed_set(p_id text, p_missed bigint, p_status text, p_actor text)
 RETURNS void
 LANGUAGE plpgsql
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare m crm_missed_demand%rowtype;
begin
  perform crm_open_record(p_id);
  if p_status not in ('open','followed_up','closed') then perform crm_fail('Choose open, followed up or closed.'); end if;
  select * into m from crm_missed_demand where id = p_missed and client_id = p_id for update;
  if not found then perform crm_fail('No such request on this record.'); end if;
  if m.status = p_status then return; end if;
  update crm_missed_demand set status = p_status, status_by = p_actor, status_at = now() where id = p_missed;
  insert into crm_events (client_id, actor, action, old_value, new_value, note)
  values (p_id, p_actor, 'missed_demand_set', m.status, p_status, m.kind || coalesce(':' || m.brand, ''));
end $function$;
revoke execute on function public.crm_missed_set(text, bigint, text, text) from public, anon, authenticated;
grant execute on function public.crm_missed_set(text, bigint, text, text) to service_role;

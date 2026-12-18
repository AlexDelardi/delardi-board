-- public.crm_open_record(p_id text)
-- Generated from the database by db/dev/export_functions.sh. Change the function here, then make the migration
-- with db/dev/make_paste.sh — see db/functions/README.md
CREATE OR REPLACE FUNCTION public.crm_open_record(p_id text)
 RETURNS crm_clients
 LANGUAGE plpgsql
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare r crm_clients%rowtype;
begin
  select * into r from crm_clients where client_id = p_id for update;
  if not found then perform crm_fail('No record with that reference.'); end if;
  if r.record_state = 'merged' then perform crm_fail('This record was merged into another one and cannot be changed.'); end if;
  if r.record_state in ('deleted','to_delete') then perform crm_fail('This record is deleted. Restore it before changing it.'); end if;
  return r;
end $function$;
revoke execute on function public.crm_open_record(text) from public, anon, authenticated;
grant execute on function public.crm_open_record(text) to service_role;

-- public.crm_date_remove(p_id text, p_date bigint, p_actor text)
-- Generated from the database by db/dev/export_functions.sh. Change the function here, then make the migration
-- with db/dev/make_paste.sh — see db/functions/README.md
CREATE OR REPLACE FUNCTION public.crm_date_remove(p_id text, p_date bigint, p_actor text)
 RETURNS void
 LANGUAGE plpgsql
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare x crm_important_dates%rowtype;
begin
  perform crm_open_record(p_id);
  select * into x from crm_important_dates where id = p_date and client_id = p_id for update;
  if not found then perform crm_fail('No such date on this record.'); end if;
  delete from crm_important_dates where id = p_date;
  insert into crm_events (client_id, actor, action, field, new_value, note) values (p_id, p_actor, 'date_removed', 'personal', x.kind, x.label);
end $function$;
revoke execute on function public.crm_date_remove(text, bigint, text) from public, anon, authenticated;
grant execute on function public.crm_date_remove(text, bigint, text) to service_role;

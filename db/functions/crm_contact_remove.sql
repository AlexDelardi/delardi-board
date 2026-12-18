-- public.crm_contact_remove(p_id text, p_contact bigint, p_actor text)
-- Generated from the database by db/dev/export_functions.sh. Change the function here, then make the migration
-- with db/dev/make_paste.sh — see db/functions/README.md
CREATE OR REPLACE FUNCTION public.crm_contact_remove(p_id text, p_contact bigint, p_actor text)
 RETURNS void
 LANGUAGE plpgsql
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare x crm_contacts%rowtype;
begin
  perform crm_open_record(p_id);
  select * into x from crm_contacts where id = p_contact and client_id = p_id for update;
  if not found then perform crm_fail('No such contact on this record.'); end if;
  if x.created_by <> p_actor then perform crm_fail('Only the person who logged a contact can remove it.'); end if;
  if x.created_at < now() - interval '15 minutes' then perform crm_fail('A contact can be removed only within 15 minutes of logging it.'); end if;
  delete from crm_contacts where id = p_contact;
  insert into crm_events (client_id, actor, action, new_value, note) values (p_id, p_actor, 'contact_removed', x.channel, to_char(x.contacted_on, 'YYYY-MM-DD'));
end $function$;
revoke execute on function public.crm_contact_remove(text, bigint, text) from public, anon, authenticated;
grant execute on function public.crm_contact_remove(text, bigint, text) to service_role;

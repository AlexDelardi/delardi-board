-- public.crm_reset_field(p_id text, p_field text, p_actor text)
-- Generated from the database by db/dev/export_functions.sh. Change the function here, then make the migration
-- with db/dev/make_paste.sh — see db/functions/README.md
CREATE OR REPLACE FUNCTION public.crm_reset_field(p_id text, p_field text, p_actor text)
 RETURNS void
 LANGUAGE plpgsql
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare r crm_clients%rowtype; v_old text;
begin
  r := crm_open_record(p_id);
  if p_field = 'name' then
    v_old := r.name_confirmed; update crm_clients set name_flag = 'none', name_confirmed = null where client_id = p_id;
  elsif p_field = 'gender' then
    v_old := r.gender_confirmed; update crm_clients set gender_flag = 'none', gender_confirmed = null where client_id = p_id;
  elsif p_field = 'dob' then
    v_old := to_char(r.dob_confirmed, 'YYYY-MM-DD'); update crm_clients set dob_flag = 'none', dob_confirmed = null where client_id = p_id;
  elsif p_field = 'phone' then
    v_old := null; update crm_clients set phone_flag = 'none', phone_confirmed = null where client_id = p_id;
  else perform crm_fail('Unknown field.'); end if;
  perform crm_recompute_flags(p_id);
  insert into crm_events (client_id, actor, action, field, old_value, note)
  values (p_id, p_actor, 'field_reset', p_field, v_old, 'Back to the automatic comparison.');
end $function$;
revoke execute on function public.crm_reset_field(text, text, text) from public, anon, authenticated;
grant execute on function public.crm_reset_field(text, text, text) to service_role;

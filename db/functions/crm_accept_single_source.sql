-- public.crm_accept_single_source(p_id text, p_actor text)
-- Generated from the database by db/dev/export_functions.sh. Change the function here, then make the migration
-- with db/dev/make_paste.sh — see db/functions/README.md
CREATE OR REPLACE FUNCTION public.crm_accept_single_source(p_id text, p_actor text)
 RETURNS integer
 LANGUAGE plpgsql
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare r crm_clients%rowtype; v_fields text[] := '{}';
begin
  r := crm_open_record(p_id);
  if r.name_flag = 'gap' then
    update crm_clients set name_confirmed = coalesce(crm_blank(name_colibri), crm_blank(name_marketing)), name_flag = 'rule' where client_id = p_id;
    v_fields := array_append(v_fields, 'name');
  end if;
  if r.phone_flag = 'gap' then
    update crm_clients set phone_confirmed = coalesce(crm_blank(phone_colibri), crm_blank(phone_marketing)), phone_flag = 'rule' where client_id = p_id;
    v_fields := array_append(v_fields, 'phone');
  end if;
  if r.gender_flag = 'gap' then
    update crm_clients set gender_confirmed = coalesce(crm_blank(gender_colibri), crm_blank(gender_marketing)), gender_flag = 'rule' where client_id = p_id;
    v_fields := array_append(v_fields, 'gender');
  end if;
  if r.dob_flag = 'gap' then
    update crm_clients set dob_confirmed = coalesce(dob_colibri, dob_marketing), dob_flag = 'rule' where client_id = p_id;
    v_fields := array_append(v_fields, 'dob');
  end if;
  if cardinality(v_fields) = 0 then perform crm_fail('Nothing on this record is held by one source only.'); end if;
  insert into crm_events (client_id, actor, action, new_value, note)
  values (p_id, p_actor, 'single_source_accepted', array_to_string(v_fields, ','), 'Values held by one source only were accepted as they are.');
  return cardinality(v_fields);
end $function$;
revoke execute on function public.crm_accept_single_source(text, text) from public, anon, authenticated;
grant execute on function public.crm_accept_single_source(text, text) to service_role;

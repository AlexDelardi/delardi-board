-- public.crm_resolve_field(p_id text, p_field text, p_source text, p_value text, p_basis text, p_actor text)
-- Generated from the database by db/dev/export_functions.sh. Change the function here, then make the migration
-- with db/dev/make_paste.sh — see db/functions/README.md
CREATE OR REPLACE FUNCTION public.crm_resolve_field(p_id text, p_field text, p_source text, p_value text, p_basis text, p_actor text)
 RETURNS void
 LANGUAGE plpgsql
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare r crm_clients%rowtype; v_new text; v_old text; v_date date;
begin
  r := crm_open_record(p_id);
  if p_field not in ('name','gender','dob','phone') then perform crm_fail('Unknown field.'); end if;
  if p_source not in ('colibri','marketing','value','telegram') then perform crm_fail('Choose where the value comes from.'); end if;
  if p_source = 'telegram' and p_field <> 'phone' then perform crm_fail('Only a phone number can come from Telegram.'); end if;
  if p_basis not in ('client','delardi') then perform crm_fail('Say how the value was confirmed.'); end if;

  if p_field = 'name' then
    v_old := r.name_confirmed;
    v_new := case p_source when 'colibri' then crm_blank(r.name_colibri)
                           when 'marketing' then crm_blank(r.name_marketing) else crm_blank(p_value) end;
    if v_new is null then perform crm_fail('There is no value to confirm.'); end if;
    v_new := regexp_replace(v_new, '\s+', ' ', 'g');
    if char_length(v_new) < 2 or char_length(v_new) > 120 then perform crm_fail('A name must be 2 to 120 characters.'); end if;
    update crm_clients set name_confirmed = v_new, name_flag = p_basis where client_id = p_id;

  elsif p_field = 'gender' then
    v_old := r.gender_confirmed;
    v_new := case p_source when 'colibri' then crm_blank(r.gender_colibri)
                           when 'marketing' then crm_blank(r.gender_marketing) else upper(crm_blank(p_value)) end;
    if v_new is null then perform crm_fail('There is no value to confirm.'); end if;
    if v_new not in ('F','M') then perform crm_fail('Gender must be F or M.'); end if;
    update crm_clients set gender_confirmed = v_new, gender_flag = p_basis where client_id = p_id;

  elsif p_field = 'dob' then
    v_old := to_char(r.dob_confirmed, 'YYYY-MM-DD');
    if p_source = 'colibri' then v_date := r.dob_colibri;
    elsif p_source = 'marketing' then v_date := r.dob_marketing;
    else
      begin
        v_date := to_date(crm_blank(p_value), 'YYYY-MM-DD');
      exception when others then
        perform crm_fail('A date of birth must be a real date, written YYYY-MM-DD.');
      end;
    end if;
    if v_date is null then perform crm_fail('There is no value to confirm.'); end if;
    if v_date < date '1920-01-01' or v_date > current_date - interval '14 years' then
      perform crm_fail('That date of birth is outside the plausible range.');
    end if;
    v_new := to_char(v_date, 'YYYY-MM-DD');
    update crm_clients set dob_confirmed = v_date, dob_flag = p_basis where client_id = p_id;

  else
    v_old := r.phone_confirmed;
    if p_source = 'value' then
      v_new := crm_phone_norm(p_value);
      if v_new is null or length(regexp_replace(v_new, '\D', '', 'g')) > 15 then perform crm_fail('That is not a phone number.'); end if;
    else
      v_new := case p_source when 'colibri' then crm_blank(split_part(coalesce(r.phone_colibri, ''), ';', 1))
                             when 'marketing' then crm_blank(r.phone_marketing)
                             else crm_blank(r.phone_telegram) end;
      if v_new is null then perform crm_fail('There is no number on file from that source.'); end if;
    end if;
    update crm_clients set phone_confirmed = v_new, phone_flag = p_basis,
      match_phone = coalesce(match_phone, crm_phone_norm(v_new)) where client_id = p_id;
  end if;

  insert into crm_events (client_id, actor, action, field, old_value, new_value, note)
  values (p_id, p_actor, 'field_resolved', p_field, v_old, v_new, p_basis || ':' || p_source);
end $function$;
revoke execute on function public.crm_resolve_field(text, text, text, text, text, text) from public, anon, authenticated;
grant execute on function public.crm_resolve_field(text, text, text, text, text, text) to service_role;

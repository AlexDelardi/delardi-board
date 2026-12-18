-- public.crm_date_add(p_id text, p_kind text, p_label text, p_month integer, p_day integer, p_year integer, p_actor text)
-- Generated from the database by db/dev/export_functions.sh. Change the function here, then make the migration
-- with db/dev/make_paste.sh — see db/functions/README.md
CREATE OR REPLACE FUNCTION public.crm_date_add(p_id text, p_kind text, p_label text, p_month integer, p_day integer, p_year integer, p_actor text)
 RETURNS bigint
 LANGUAGE plpgsql
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare v_label text := crm_blank(p_label); v_id bigint;
begin
  perform crm_open_record(p_id);
  if p_kind is null or p_kind not in ('anniversary','partner_birthday','child_birthday','other') then perform crm_fail('Say what the date is.'); end if;
  if p_kind = 'other' and v_label is null then perform crm_fail('Name the date.'); end if;
  if v_label is not null and char_length(v_label) > 80 then perform crm_fail('Keep the name under 80 characters.'); end if;
  if p_month is null or p_day is null or p_month not between 1 and 12 or p_day not between 1 and 31 then perform crm_fail('That is not a real date.'); end if;
  if p_year is not null and (p_year < 1900 or p_year > extract(year from now())::int + 1) then perform crm_fail('That year is out of range.'); end if;
  begin
    perform make_date(coalesce(p_year, 2000), p_month, p_day);
  exception when others then perform crm_fail('That is not a real date.'); end;
  if (select count(*) from crm_important_dates where client_id = p_id) >= 12 then perform crm_fail('Keep it to twelve dates per client.'); end if;
  insert into crm_important_dates (client_id, kind, label, month, day, year, created_by)
  values (p_id, p_kind, v_label, p_month, p_day, p_year, p_actor) returning id into v_id;
  insert into crm_events (client_id, actor, action, field, new_value, note) values (p_id, p_actor, 'date_added', 'personal', p_kind, v_label);
  return v_id;
end $function$;
revoke execute on function public.crm_date_add(text, text, text, integer, integer, integer, text) from public, anon, authenticated;
grant execute on function public.crm_date_add(text, text, text, integer, integer, integer, text) to service_role;

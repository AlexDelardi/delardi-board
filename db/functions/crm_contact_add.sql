-- public.crm_contact_add(p_id text, p_on date, p_by text, p_channel text, p_note text, p_actor text)
-- Generated from the database by db/dev/export_functions.sh. Change the function here, then make the migration
-- with db/dev/make_paste.sh — see db/functions/README.md
CREATE OR REPLACE FUNCTION public.crm_contact_add(p_id text, p_on date, p_by text, p_channel text, p_note text, p_actor text)
 RETURNS bigint
 LANGUAGE plpgsql
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare v_note text := crm_blank(p_note); v_id bigint; v_today date := (now() at time zone 'Asia/Tashkent')::date;
begin
  perform crm_open_record(p_id);
  if p_on is null then perform crm_fail('Say when the contact was.'); end if;
  if p_on > v_today then perform crm_fail('A contact cannot be in the future.'); end if;
  if p_on < date '2020-01-01' then perform crm_fail('That date is too far back.'); end if;
  if p_channel is null or p_channel not in ('visit','call','telegram','whatsapp','email','other') then perform crm_fail('Say how the contact was made.'); end if;
  if crm_blank(p_by) is null then perform crm_fail('Say who made the contact.'); end if;
  if v_note is not null and char_length(v_note) > 500 then perform crm_fail('Keep the note under 500 characters.'); end if;
  insert into crm_contacts (client_id, contacted_on, by_name, channel, note, created_by)
  values (p_id, p_on, btrim(p_by), p_channel, v_note, p_actor) returning id into v_id;
  insert into crm_events (client_id, actor, action, new_value, note) values (p_id, p_actor, 'contact_logged', p_channel, to_char(p_on, 'YYYY-MM-DD'));
  return v_id;
end $function$;
revoke execute on function public.crm_contact_add(text, date, text, text, text, text) from public, anon, authenticated;
grant execute on function public.crm_contact_add(text, date, text, text, text, text) to service_role;

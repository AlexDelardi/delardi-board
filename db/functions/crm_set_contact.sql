-- public.crm_set_contact(p_id text, p_do_not_contact boolean, p_contact_note text, p_referred_by text, p_actor text)
-- Generated from the database by db/dev/export_functions.sh. Change the function here, then make the migration
-- with db/dev/make_paste.sh — see db/functions/README.md
CREATE OR REPLACE FUNCTION public.crm_set_contact(p_id text, p_do_not_contact boolean, p_contact_note text, p_referred_by text, p_actor text)
 RETURNS void
 LANGUAGE plpgsql
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare r crm_clients%rowtype; v_note text := crm_blank(p_contact_note); v_ref text := crm_blank(p_referred_by); v_changed boolean := false;
begin
  r := crm_open_record(p_id);
  if v_note is not null and char_length(v_note) > 300 then perform crm_fail('Keep the contact note under 300 characters.'); end if;
  if v_ref is not null and char_length(v_ref) > 120 then perform crm_fail('Keep "referred by" under 120 characters.'); end if;
  if p_do_not_contact is not null and p_do_not_contact is distinct from r.do_not_contact then
    insert into crm_events (client_id, actor, action, field, old_value, new_value, note)
    values (p_id, p_actor, 'do_not_contact_set', 'do_not_contact', r.do_not_contact::text, p_do_not_contact::text, v_note);
    v_changed := true;
  end if;
  if v_note is distinct from r.contact_note and not v_changed then
    insert into crm_events (client_id, actor, action, field, old_value, new_value)
    values (p_id, p_actor, 'contact_note_set', 'contact_note', r.contact_note, v_note);
    v_changed := true;
  end if;
  if v_ref is distinct from r.referred_by then
    insert into crm_events (client_id, actor, action, field, old_value, new_value)
    values (p_id, p_actor, 'referred_by_set', 'referred_by', r.referred_by, v_ref);
    v_changed := true;
  end if;
  if not v_changed then perform crm_fail('Nothing has changed.'); end if;
  update crm_clients set
    do_not_contact = coalesce(p_do_not_contact, r.do_not_contact),
    contact_note = v_note, referred_by = v_ref
  where client_id = p_id;
end $function$;
revoke execute on function public.crm_set_contact(text, boolean, text, text, text) from public, anon, authenticated;
grant execute on function public.crm_set_contact(text, boolean, text, text, text) to service_role;

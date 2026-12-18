-- public.crm_add_note(p_id text, p_note text, p_actor text)
-- Generated from the database by db/dev/export_functions.sh. Change the function here, then make the migration
-- with db/dev/make_paste.sh — see db/functions/README.md
CREATE OR REPLACE FUNCTION public.crm_add_note(p_id text, p_note text, p_actor text)
 RETURNS void
 LANGUAGE plpgsql
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare v_note text := crm_blank(p_note);
begin
  perform 1 from crm_clients where client_id = p_id;
  if not found then perform crm_fail('No record with that reference.'); end if;
  if v_note is null or char_length(v_note) < 2 then perform crm_fail('Write the note first.'); end if;
  if char_length(v_note) > 1000 then perform crm_fail('Keep a note under 1,000 characters.'); end if;
  insert into crm_events (client_id, actor, action, note) values (p_id, p_actor, 'note', v_note);
end $function$;
revoke execute on function public.crm_add_note(text, text, text) from public, anon, authenticated;
grant execute on function public.crm_add_note(text, text, text) to service_role;

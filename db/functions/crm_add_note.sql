-- public.crm_add_note(p_id text, p_note text, p_actor text)
-- Generated from the database by db/dev/export_functions.sh. Change the function here, then make the migration
-- with db/dev/make_paste.sh — see db/functions/README.md
CREATE OR REPLACE FUNCTION public.crm_add_note(p_id text, p_note text, p_actor text)
 RETURNS void
 LANGUAGE plpgsql
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare v_note text := crm_blank(p_note); v_state text; v_kept text;
begin
  -- the lock waits for a merge of this record that is still running (crm_merge holds the row)
  select record_state into v_state from crm_clients where client_id = p_id for key share;
  if not found then perform crm_fail('No record with that reference.'); end if;
  if v_note is null or char_length(v_note) < 2 then perform crm_fail('Write the note first.'); end if;
  if char_length(v_note) > 1000 then perform crm_fail('Keep a note under 1,000 characters.'); end if;
  -- wave 6.7: a merged record takes no note, it would be missing on the one that was kept: the end of the chain of merges.
  -- A deleted record takes one.
  if v_state = 'merged' then
    with recursive chain as (
      select c.client_id, c.record_state, c.merged_into from crm_clients c where c.client_id = p_id
      union
      select c.client_id, c.record_state, c.merged_into from chain h join crm_clients c on c.client_id = h.merged_into where h.record_state = 'merged'
    )
    select client_id into v_kept from chain where record_state <> 'merged';
    perform crm_fail('This record was merged into ' || coalesce(v_kept, 'another one') || '. Write the note there.');
  end if;
  insert into crm_events (client_id, actor, action, note) values (p_id, p_actor, 'note', v_note);
end $function$;
revoke execute on function public.crm_add_note(text, text, text) from public, anon, authenticated;
grant execute on function public.crm_add_note(text, text, text) to service_role;

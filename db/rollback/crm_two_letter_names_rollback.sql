-- Rollback of 20270103_crm_01_two_letter_names: crm_client_add gets its text of before back, byte for byte (a name of
-- three characters at least). No record, sale or right changes: a client added meanwhile with a two-letter name stays.
-- FIRST revert the pages of 6.4: they let «Ян» through, and the function of before refuses it when the sale is posted
-- (nothing is posted then; the sale comes back with "Write the client's name."). A suspended sale that holds such a
-- name needs a longer one before it can be posted.
-- Safe to run twice. Then notify pgrst, 'reload schema';
begin;
set local lock_timeout = '5s';

CREATE OR REPLACE FUNCTION public.crm_client_add(p jsonb, p_actor text)
 RETURNS text
 LANGUAGE plpgsql
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare
  v_name text := crm_blank(p->>'name');
  v_phone text := crm_blank(p->>'phone');
  v_norm text;
  v_gender text := crm_blank(p->>'gender');
  v_dob date;
  v_owner text := crm_blank(p->>'owner');
  v_src text;
  v_person uuid;
  v_how text := crm_blank(p->>'how_met');
  v_note text := crm_blank(p->>'note');
  v_force boolean := coalesce((p->>'force')::boolean, false);
  v_id text;
  v_dups text[];
begin
  if v_name is null or char_length(v_name) < 3 then perform crm_fail('Write the client''s name.'); end if;
  if char_length(v_name) > 120 then perform crm_fail('Keep the name under 120 characters.'); end if;
  if v_gender is not null and v_gender not in ('M', 'F') then perform crm_fail('Gender must be M or F.'); end if;
  if v_how is not null and char_length(v_how) > 80 then perform crm_fail('Keep how you met under 80 characters.'); end if;
  if v_note is not null and char_length(v_note) > 500 then perform crm_fail('Keep the note under 500 characters.'); end if;
  begin
    v_dob := nullif(p->>'dob', '')::date;
  exception when others then perform crm_fail('That is not a date.');
  end;
  if v_dob is not null and crm_plausible_dob(v_dob, current_date) is null then
    perform crm_fail('That date of birth is outside the plausible range.');
  end if;
  if v_phone is not null then
    v_norm := crm_phone_norm(v_phone);
    if v_norm is null or length(regexp_replace(v_norm, '\D', '', 'g')) > 15 then perform crm_fail('That is not a phone number.'); end if;
  end if;

  -- The owner (wave 5, slice 5.3b): none sent is the store; else a switched-on seller by label or by a Colibri
  -- spelling, or the store (acc_seller_pick). The record stores the person's name and link ('Unassigned' and no link
  -- for the store); the history shows the label.
  if v_owner is not null then
    v_person := acc_seller_pick(v_owner, 'Choose a current sales rep or the shared list.');
  end if;
  v_src := coalesce((select u.name from board_users u where u.id = v_person), 'Unassigned');

  if not v_force then
    select array_agg(x order by x) into v_dups from (
      select c.client_id x from crm_clients c
      where c.record_state not in ('merged', 'deleted')
        and ( (v_norm is not null and c.client_id = any (crm_phone_ids(regexp_replace(v_norm, '\D', '', 'g'))))
              or crm_name_key(coalesce(c.name_confirmed, c.name_colibri, c.name_marketing)) = crm_name_key(v_name) )
      limit 5) d;
    if v_dups is not null then
      perform crm_fail('Already on file: ' || array_to_string(v_dups, ', ') || '. Open that record, or say it is a different person.');
    end if;
  end if;

  -- wave 3.4: the next number from the PRS sequence (two adds at the same moment no longer get the same one)
  v_id := crm_next_client_id('PRS');

  insert into crm_clients (client_id, record_type, record_state, in_colibri, in_marketing,
    name_marketing, phone_marketing, gender_marketing, dob_marketing, match_phone,
    client_owner, client_owner_id, assigned_owner, assigned_owner_id, assigned_by, assigned_at, assignment_reason,
    added_by_hand, how_met)
  values (v_id, 'prospect', 'open', false, true,
    v_name, v_phone, v_gender, v_dob, v_norm,
    v_src, v_person, v_src, v_person, p_actor, now(), 'manual: added by hand',
    true, v_how);

  perform crm_recompute_flags(v_id);
  insert into crm_events (client_id, actor, action, field, new_value, note)
    values (v_id, p_actor, 'created_by_hand', null, coalesce(acc_seller_label(v_person), 'Shared (store)'), v_how);
  if v_note is not null then perform crm_add_note(v_id, v_note, p_actor); end if;
  return v_id;
end $function$;
revoke execute on function public.crm_client_add(jsonb, text) from public, anon, authenticated;
grant execute on function public.crm_client_add(jsonb, text) to service_role;
commit;

-- public.crm_assign_owner(p_id text, p_owner text, p_reason text, p_actor text)
-- Generated from the database by db/dev/export_functions.sh. Change the function here, then make the migration
-- with db/dev/make_paste.sh — see db/functions/README.md
CREATE OR REPLACE FUNCTION public.crm_assign_owner(p_id text, p_owner text, p_reason text, p_actor text)
 RETURNS void
 LANGUAGE plpgsql
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare
  r crm_clients%rowtype; v_new uuid; v_name text; v_old text; v_old_id uuid; v_old_label text; v_new_label text;
  v_reason text := crm_blank(p_reason);
begin
  r := crm_open_record(p_id);
  -- The owner picked (wave 5, slice 5.3b): a switched-on seller, by label or by a Colibri spelling (the crm-api of
  -- before 5.3b sends the seller list's source name), or the store (no one). The record stores the person's name and
  -- link, the store as 'Unassigned' with no link. The history shows labels.
  v_new := acc_seller_pick(p_owner, 'Choose a current sales rep or the shared list.');
  v_name := coalesce((select u.name from board_users u where u.id = v_new), 'Unassigned');
  v_new_label := coalesce(acc_seller_label(v_new), 'Shared (store)');
  if r.assigned_owner is not null then
    v_old := r.assigned_owner; v_old_id := r.assigned_owner_id;
  else
    v_old := r.client_owner; v_old_id := r.client_owner_id;
  end if;
  if v_old is not null and v_old_id is not distinct from v_new
     and (v_new is not null or lower(btrim(v_old)) in ('unassigned', 'shared (store)')) then
    perform crm_fail('That is already the owner.');
  end if;
  if v_reason is not null and char_length(v_reason) > 300 then perform crm_fail('Keep the reason under 300 characters.'); end if;
  v_old_label := case when v_old is not null then coalesce(acc_seller_label(v_old_id),
                                                        case when v_old_id is null and lower(btrim(v_old)) in ('unassigned', 'shared (store)') then 'Shared (store)' end,
                                                        'Former owner') end;
  update crm_clients set assigned_owner = v_name, assigned_owner_id = v_new, assigned_by = p_actor, assigned_at = now(),
    assignment_reason = 'manual' || coalesce(': ' || v_reason, '')
  where client_id = p_id;
  insert into crm_events (client_id, actor, action, field, old_value, new_value, note)
  values (p_id, p_actor, 'owner_assigned', 'owner', v_old_label, v_new_label, coalesce(v_reason, 'Reassigned by hand.'));
end $function$;
revoke execute on function public.crm_assign_owner(text, text, text, text) from public, anon, authenticated;
grant execute on function public.crm_assign_owner(text, text, text, text) to service_role;

-- public.acc_switch_off(p_actor text, p_person uuid, p_take uuid)
-- Generated from the database by db/dev/export_functions.sh. Change the function here, then make the migration
-- with db/dev/make_paste.sh — see db/functions/README.md
CREATE OR REPLACE FUNCTION public.acc_switch_off(p_actor text, p_person uuid, p_take uuid DEFAULT NULL::uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare
  me jsonb := acc_me(p_actor); u board_users%rowtype; k board_users%rowtype; v_take text; v_rights jsonb; r record;
  v_name text; v_owner text; v_owner_id uuid; v_helper text; v_changed text[];
  v_moved integer := 0; v_unassigned integer := 0; v_cleared integer := 0; v_person jsonb; v_kept integer := 0; v_gone integer := 0;
begin
  select * into u from board_users where id = p_person for update;
  if not found then raise exception 'That person was not found.'; end if;
  if u.id = (me->>'person_id')::uuid then raise exception 'You cannot switch yourself off.'; end if;
  if p_take is not null then
    if p_take = u.id then raise exception 'A person cannot take their own tasks. Choose someone else.'; end if;
    select * into k from board_users where id = p_take for share;
    if not found then raise exception 'The person to take the tasks was not found.'; end if;
    if not k.active then raise exception 'That person is switched off and cannot take tasks. Choose someone else.'; end if;
    if not (k.can_use_floor_tasks or k.can_use_backoffice_tasks) then
      raise exception 'That person does not use the task tracker. Choose someone else.';
    end if;
    v_take := k.name; v_rights := tsk_me(k.name);
  end if;
  v_name := lower(btrim(u.name));

  -- the tasks the person owns, by the person link (wave 5, slice 5.3b), and the ones they help on, by name (the helper
  -- is free text, with no link)
  for r in select t.task_id, t.owner, t.owner_id, t.helper, t.sensitive, s.ribbon from tsk_tasks t join tsk_scopes s on s.scope_id = t.scope_id
            where not t.archived and t.status <> 'done' and (t.owner_id = u.id or lower(btrim(t.helper)) = v_name)
            order by t.task_id for update of t loop
    v_owner := r.owner; v_owner_id := r.owner_id; v_helper := r.helper; v_changed := '{}';
    if r.owner_id = u.id then
      -- handed over with its link, or left with no owner
      if v_take is not null and tsk_can_see(v_rights, r.ribbon, r.sensitive) then
        v_owner := v_take; v_owner_id := k.id; v_moved := v_moved + 1;
      else
        v_owner := null; v_owner_id := null; v_unassigned := v_unassigned + 1;
      end if;
      v_changed := array_append(v_changed, 'owner'::text);
    end if;
    if lower(btrim(r.helper)) = v_name then
      v_helper := null; v_changed := array_append(v_changed, 'helper'::text); v_cleared := v_cleared + 1;
    elsif v_owner is not null and v_owner is distinct from r.owner and lower(btrim(v_helper)) = lower(btrim(v_owner)) then
      -- the taker was helping on this task and now owns it: nobody helps themself
      v_helper := null; v_changed := array_append(v_changed, 'helper'::text);
    end if;
    update tsk_tasks set owner = v_owner, owner_id = v_owner_id, helper = v_helper, updated_at = now() where task_id = r.task_id;
    insert into tsk_log(task_id, action, actor, payload) values (r.task_id, 'changed', p_actor, jsonb_build_object('changed', to_jsonb(v_changed)));
  end loop;

  -- the browsers this person was the first to sign in on (wave 6): one that other active people use goes over to the
  -- one of them who used it last, and stays remembered; the others go with the person, as before
  if u.active then
    for r in select h.device_id, h.heir from dev_heirs(u.name) h order by h.device_id loop
      if r.heir is null then
        v_gone := v_gone + 1;
      else
        update ses_devices set created_by = r.heir, handed_over = true where id = r.device_id;
        v_kept := v_kept + 1;
      end if;
    end loop;
  end if;

  v_person := acc_save_person(p_actor, jsonb_build_object('person_id', u.id, 'active', false));
  return jsonb_build_object('person', v_person, 'moved', v_moved, 'unassigned', v_unassigned, 'helper_cleared', v_cleared, 'devices_kept', v_kept, 'devices_gone', v_gone);
end $function$;
revoke execute on function public.acc_switch_off(text, uuid, uuid) from public, anon, authenticated;
grant execute on function public.acc_switch_off(text, uuid, uuid) to service_role;

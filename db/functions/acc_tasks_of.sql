-- public.acc_tasks_of(p_actor text, p_person uuid, p_take uuid)
-- Generated from the database by db/dev/export_functions.sh. Change the function here, then make the migration
-- with db/dev/make_paste.sh — see db/functions/README.md
CREATE OR REPLACE FUNCTION public.acc_tasks_of(p_actor text, p_person uuid, p_take uuid DEFAULT NULL::uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare me jsonb := acc_me(p_actor); u board_users%rowtype; k board_users%rowtype; v_name text; v_out jsonb;
begin
  select * into u from board_users where id = p_person;
  if not found then raise exception 'That person was not found.'; end if;
  v_name := lower(btrim(u.name));
  -- owned: by the person link (wave 5, slice 5.3b); helped: by name (the helper is free text, with no link)
  v_out := jsonb_build_object(
    'owns',  (select count(*) from tsk_tasks t where not t.archived and t.status <> 'done' and t.owner_id = p_person),
    'helps', (select count(*) from tsk_tasks t where not t.archived and t.status <> 'done' and lower(btrim(t.helper)) = v_name))
    -- the browsers that stay remembered and those that go when the person is switched off (wave 6); already off: none
    || (select jsonb_build_object('devices_kept', count(h.heir), 'devices_gone', count(*) - count(h.heir)) from dev_heirs(u.name) h where u.active);
  if p_take is not null then
    if p_take = p_person then raise exception 'A person cannot take their own tasks. Choose someone else.'; end if;
    select * into k from board_users where id = p_take;
    if not found then raise exception 'The person to take the tasks was not found.'; end if;
    if not k.active then raise exception 'That person is switched off and cannot take tasks. Choose someone else.'; end if;
    if not (k.can_use_floor_tasks or k.can_use_backoffice_tasks) then
      raise exception 'That person does not use the task tracker. Choose someone else.';
    end if;
    v_out := v_out || jsonb_build_object('cannot_see',
      (select count(*) from tsk_tasks t join tsk_scopes s on s.scope_id = t.scope_id
        where not t.archived and t.status <> 'done' and t.owner_id = p_person
          and not tsk_can_see(tsk_me(k.name), s.ribbon, t.sensitive)));
  end if;
  return v_out;
end $function$;
revoke execute on function public.acc_tasks_of(text, uuid, uuid) from public, anon, authenticated;
grant execute on function public.acc_tasks_of(text, uuid, uuid) to service_role;

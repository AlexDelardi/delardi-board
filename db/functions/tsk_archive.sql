-- public.tsk_archive(p_user text, p_task_id uuid, p_on boolean)
-- Generated from the database by db/dev/export_functions.sh. Change the function here, then make the migration
-- with db/dev/make_paste.sh — see db/functions/README.md
CREATE OR REPLACE FUNCTION public.tsk_archive(p_user text, p_task_id uuid, p_on boolean)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare me jsonb := tsk_me(p_user); v_ribbon text; v_sens boolean;
begin
  select s.ribbon, t.sensitive into v_ribbon, v_sens from tsk_tasks t join tsk_scopes s on s.scope_id = t.scope_id where t.task_id = p_task_id;
  if not found or not tsk_can_see(me, v_ribbon, v_sens) then raise exception 'That task was not found.'; end if;
  if not (me->>'manage')::boolean then raise exception 'Only a manager can archive a task.'; end if;
  update tsk_tasks set archived = coalesce(p_on, true), updated_at = now() where task_id = p_task_id;
  insert into tsk_log(task_id, action, actor) values (p_task_id, case when coalesce(p_on, true) then 'archived' else 'restored' end, p_user);
  return tsk_task_json(p_task_id, me);
end $function$;
revoke execute on function public.tsk_archive(text, uuid, boolean) from public, anon, authenticated;
grant execute on function public.tsk_archive(text, uuid, boolean) to service_role;

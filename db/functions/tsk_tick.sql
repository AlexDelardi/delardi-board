-- public.tsk_tick(p_user text, p_item_id bigint, p_done boolean)
-- Generated from the database by db/dev/export_functions.sh. Change the function here, then make the migration
-- with db/dev/make_paste.sh — see db/functions/README.md
CREATE OR REPLACE FUNCTION public.tsk_tick(p_user text, p_item_id bigint, p_done boolean)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare me jsonb := tsk_me(p_user); v_task uuid; v_ribbon text; v_sens boolean; v_arch boolean;
begin
  select t.task_id, s.ribbon, t.sensitive, t.archived into v_task, v_ribbon, v_sens, v_arch
    from tsk_checklist c join tsk_tasks t on t.task_id = c.task_id join tsk_scopes s on s.scope_id = t.scope_id where c.item_id = p_item_id;
  if not found or not tsk_can_see(me, v_ribbon, v_sens) then raise exception 'That task was not found.'; end if;
  if v_arch then raise exception 'This task is archived. Restore it to change it.'; end if;
  update tsk_checklist set done = coalesce(p_done, false), done_by = case when p_done then p_user end, done_at = case when p_done then now() end where item_id = p_item_id;
  update tsk_tasks set updated_at = now() where task_id = v_task;
  return tsk_task_json(v_task, me);
end $function$;
revoke execute on function public.tsk_tick(text, bigint, boolean) from public, anon, authenticated;
grant execute on function public.tsk_tick(text, bigint, boolean) to service_role;

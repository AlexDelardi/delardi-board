-- public.tsk_comment(p_user text, p_task_id uuid, p_body text)
-- Generated from the database by db/dev/export_functions.sh. Change the function here, then make the migration
-- with db/dev/make_paste.sh — see db/functions/README.md
CREATE OR REPLACE FUNCTION public.tsk_comment(p_user text, p_task_id uuid, p_body text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare me jsonb := tsk_me(p_user); v_ribbon text; v_sens boolean;
begin
  select s.ribbon, t.sensitive into v_ribbon, v_sens from tsk_tasks t join tsk_scopes s on s.scope_id = t.scope_id where t.task_id = p_task_id;
  if not found or not tsk_can_see(me, v_ribbon, v_sens) then raise exception 'That task was not found.'; end if;
  if btrim(coalesce(p_body, '')) = '' then raise exception 'Write the comment first.'; end if;
  insert into tsk_comments(task_id, body, author) values (p_task_id, left(btrim(p_body), 4000), p_user);
  update tsk_tasks set updated_at = now() where task_id = p_task_id;
  return tsk_task(p_user, p_task_id);
end $function$;
revoke execute on function public.tsk_comment(text, uuid, text) from public, anon, authenticated;
grant execute on function public.tsk_comment(text, uuid, text) to service_role;

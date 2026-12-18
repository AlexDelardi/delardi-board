-- public.tsk_task(p_user text, p_task_id uuid)
-- Generated from the database by db/dev/export_functions.sh. Change the function here, then make the migration
-- with db/dev/make_paste.sh — see db/functions/README.md
CREATE OR REPLACE FUNCTION public.tsk_task(p_user text, p_task_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare me jsonb := tsk_me(p_user); v_ribbon text; v_sens boolean;
begin
  select s.ribbon, t.sensitive into v_ribbon, v_sens from tsk_tasks t join tsk_scopes s on s.scope_id = t.scope_id where t.task_id = p_task_id;
  if not found or not tsk_can_see(me, v_ribbon, v_sens) then raise exception 'That task was not found.'; end if;
  return tsk_task_json(p_task_id, me) || jsonb_build_object(
    'comment_list', coalesce((select jsonb_agg(jsonb_build_object('comment_id', m.comment_id, 'body', m.body, 'author', m.author, 'at', m.created_at) order by m.created_at, m.comment_id)
                                from tsk_comments m where m.task_id = p_task_id), '[]'::jsonb),
    'history', coalesce((select jsonb_agg(z.j order by z.at desc) from (
                   select jsonb_build_object('action', l.action, 'actor', l.actor, 'at', l.at, 'what', l.payload) j, l.at
                     from tsk_log l where l.task_id = p_task_id order by l.at desc, l.log_id desc limit 40) z), '[]'::jsonb));
end $function$;
revoke execute on function public.tsk_task(text, uuid) from public, anon, authenticated;
grant execute on function public.tsk_task(text, uuid) to service_role;

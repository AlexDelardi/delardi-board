-- public.tsk_archived(p_user text)
-- Generated from the database by db/dev/export_functions.sh. Change the function here, then make the migration
-- with db/dev/make_paste.sh — see db/functions/README.md
CREATE OR REPLACE FUNCTION public.tsk_archived(p_user text)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare me jsonb := tsk_me(p_user);
begin
  if not (me->>'manage')::boolean then raise exception 'Only a manager can see the archive.'; end if;
  return (
    with seen as (
      select t.task_id, t.updated_at, l.actor, l.at
        from tsk_tasks t join tsk_scopes s on s.scope_id = t.scope_id
        left join lateral (select g.actor, g.at from tsk_log g where g.task_id = t.task_id and g.action = 'archived'
                            order by g.at desc, g.log_id desc limit 1) l on true
       where t.archived and tsk_can_see(me, s.ribbon, t.sensitive))
    select jsonb_build_object(
      'tasks', coalesce((select jsonb_agg(tsk_task_json(z.task_id, me) || jsonb_build_object('archived_by', z.actor, 'archived_at', z.at)
                                          order by z.at desc nulls last, z.updated_at desc, z.task_id)
                           from (select * from seen order by at desc nulls last, updated_at desc, task_id limit 200) z), '[]'::jsonb),
      'total', (select count(*) from seen)));
end $function$;
revoke execute on function public.tsk_archived(text) from public, anon, authenticated;
grant execute on function public.tsk_archived(text) to service_role;

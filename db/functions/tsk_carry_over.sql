-- public.tsk_carry_over(p_actor text)
-- Generated from the database by db/dev/export_functions.sh. Change the function here, then make the migration
-- with db/dev/make_paste.sh — see db/functions/README.md
CREATE OR REPLACE FUNCTION public.tsk_carry_over(p_actor text)
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare r record; v_task uuid; n integer := 0;
begin
  for r in select tp.* from topics tp where not tp.archived and tp.status in ('not_started', 'in_progress', 'blocked', 'needs_decision')
             and not exists (select 1 from tsk_tasks t where t.source_topic_id = tp.id) order by tp.pillar_id, tp.sort_order, tp.created_at loop
    insert into tsk_tasks(scope_id, title, notes, owner, helper, due_on, priority, status, sensitive, source_topic_id, created_by)
    values ((10 + r.pillar_id)::smallint, left(r.title, 200), nullif(left(btrim(coalesce(r.detail, '')), 8000), ''),
            nullif(btrim(coalesce(r.owner, '')), ''), nullif(left(btrim(coalesce(r.supporting, '')), 80), ''), r.due_date,
            case when r.priority = 'high' then 'high' else 'normal' end,
            case r.status when 'not_started' then 'todo' when 'in_progress' then 'in_progress' else 'waiting' end,
            coalesce(r.sensitive, false), r.id, p_actor)
    returning task_id into v_task;
    if r.status in ('blocked', 'needs_decision') then
      insert into tsk_comments(task_id, body, author) values (v_task, 'On the Weekly Board this was "' || case r.status when 'blocked' then 'Blocked' else 'Needs decision' end || '".', p_actor);
    end if;
    if nullif(btrim(coalesce(r.next_step, '')), '') is not null then
      insert into tsk_comments(task_id, body, author) values (v_task, 'Next step: ' || left(btrim(r.next_step), 3900), p_actor);
    end if;
    insert into tsk_log(task_id, action, actor, payload) values (v_task, 'carried_over', p_actor, jsonb_build_object('topic', r.id));
    n := n + 1;
  end loop;
  return n;
end $function$;
revoke execute on function public.tsk_carry_over(text) from public, anon, authenticated;
grant execute on function public.tsk_carry_over(text) to service_role;

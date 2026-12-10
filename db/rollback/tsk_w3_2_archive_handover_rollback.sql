-- Rollback of 20261218_tsk_w3_2_archive_handover: the suggestions inbox is back, and the archive list and the
-- hand-over on switch-off are gone. One transaction.
-- tsk_me and tsk_snapshot are restored exactly as they were, and tsk_suggestion_visible, tsk_inbox and
-- tsk_inbox_decide are created again exactly as they were (from 20261124_tsk_1_tasks.sql). tsk_archived, acc_tasks_of
-- and acc_switch_off are dropped.
-- It changes no data. Tasks that were handed over stay with their new owner: the history of each task says who moved
-- it and when. A person who was switched off stays switched off.
-- Order of going back: revert the merge (pages); deploy the previous tasks-api and access-api; run this file. The
-- services of this slice call the three functions dropped here.
begin;
set local lock_timeout = '5s';

CREATE OR REPLACE FUNCTION public.tsk_me(p_user text)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare u board_users%rowtype;
begin
  select * into u from board_users where name = p_user and active;
  if not found or not (u.can_use_floor_tasks or u.can_use_backoffice_tasks) then
    raise exception 'This account does not have access to the task tracker.';
  end if;
  return jsonb_build_object('name', u.name, 'floor', u.can_use_floor_tasks, 'backoffice', u.can_use_backoffice_tasks,
    'manage', u.can_manage_tasks, 'sensitive', u.can_view_sensitive and u.can_use_backoffice_tasks, 'crm', u.can_view_crm,
    -- the suggestions inbox was the Board's; it stays with whoever had it there, on the backoffice side
    'inbox', u.can_view_email_suggestions and u.can_use_backoffice_tasks);
end $function$;
revoke execute on function public.tsk_me(text) from public, anon, authenticated;

CREATE OR REPLACE FUNCTION public.tsk_suggestion_visible(p_topic_id uuid, p_me jsonb)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
  select coalesce((p_me->>'sensitive')::boolean, false)
      or not (coalesce((select tp.sensitive from topics tp where tp.id = p_topic_id), false)
              or exists (select 1 from tsk_tasks t where t.source_topic_id = p_topic_id and t.sensitive))
$function$;
revoke execute on function public.tsk_suggestion_visible(uuid, jsonb) from public, anon, authenticated;

CREATE OR REPLACE FUNCTION public.tsk_snapshot(p_user text)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare me jsonb := tsk_me(p_user);
begin
  return jsonb_build_object(
    'me', me,
    'scopes', coalesce((select jsonb_agg(jsonb_build_object('scope_id', s.scope_id, 'ribbon', s.ribbon, 'slug', s.slug, 'name_en', s.name_en, 'name_ru', s.name_ru)
                          order by s.ribbon desc, s.sort_order) from tsk_scopes s where (me->>s.ribbon)::boolean), '[]'::jsonb),
    'people', coalesce((select jsonb_agg(jsonb_build_object('name', u.name, 'floor', u.can_use_floor_tasks, 'backoffice', u.can_use_backoffice_tasks) order by u.name)
                          from board_users u where u.active and (u.can_use_floor_tasks or u.can_use_backoffice_tasks)), '[]'::jsonb),
    'tasks', coalesce((select jsonb_agg(tsk_task_json(t.task_id, me) order by t.due_on nulls last, t.created_at)
                         from tsk_tasks t join tsk_scopes s on s.scope_id = t.scope_id
                        where not t.archived and tsk_can_see(me, s.ribbon, t.sensitive)
                          and (t.status <> 'done' or t.done_at > now() - interval '60 days')), '[]'::jsonb),
    'inbox', case when (me->>'inbox')::boolean then (select count(*) from suggestions g where g.state = 'pending' and tsk_suggestion_visible(g.target_topic_id, me)) else 0 end);
end $function$;
revoke execute on function public.tsk_snapshot(text) from public, anon, authenticated;

CREATE OR REPLACE FUNCTION public.tsk_inbox(p_user text)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare me jsonb := tsk_me(p_user);
begin
  if not (me->>'inbox')::boolean then raise exception 'This account has no suggestions inbox.'; end if;
  return coalesce((select jsonb_agg(jsonb_build_object('id', g.id, 'kind', g.kind, 'title', coalesce(g.title, tp.title), 'note', g.note, 'next_step', g.next_step,
             'owner', g.owner, 'channel', g.channel, 'source', g.source_meeting, 'source_date', g.source_date, 'evidence', g.evidence,
             'scope_id', 10 + coalesce(g.pillar_id, tp.pillar_id), 'task_id', tk.task_id, 'task_title', tk.title) order by g.source_date desc nulls last, g.created_at desc)
      from suggestions g left join topics tp on tp.id = g.target_topic_id left join tsk_tasks tk on tk.source_topic_id = g.target_topic_id and not tk.archived
     where g.state = 'pending' and tsk_suggestion_visible(g.target_topic_id, me)), '[]'::jsonb);
end $function$;
revoke execute on function public.tsk_inbox(text) from public, anon, authenticated;

CREATE OR REPLACE FUNCTION public.tsk_inbox_decide(p_user text, p_suggestion_id uuid, p_accept boolean, p_scope_id smallint DEFAULT NULL::smallint)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare me jsonb := tsk_me(p_user); g suggestions%rowtype; v_task uuid; v_scope smallint; v_title text; v_body text; v_sens boolean;
begin
  if not (me->>'inbox')::boolean then raise exception 'This account has no suggestions inbox.'; end if;
  select * into g from suggestions where id = p_suggestion_id for update;
  if not found or not tsk_suggestion_visible(g.target_topic_id, me) then raise exception 'That suggestion was not found.'; end if;
  if g.state <> 'pending' then raise exception 'That suggestion was already decided.'; end if;
  if coalesce(p_accept, false) then
    select task_id into v_task from tsk_tasks where source_topic_id = g.target_topic_id and not archived;
    v_body := concat_ws(E'\n', nullif(btrim(coalesce(g.note, '')), ''), case when nullif(btrim(coalesce(g.next_step, '')), '') is not null then 'Next step: ' || btrim(g.next_step) end,
                        case when g.source_meeting is not null then '(' || g.source_meeting || coalesce(', ' || to_char(g.source_date, 'DD Mon YYYY'), '') || ')' end);
    if v_task is not null then
      if v_body <> '' then insert into tsk_comments(task_id, body, author) values (v_task, left(v_body, 4000), p_user); end if;
      update tsk_tasks set updated_at = now() where task_id = v_task;
      insert into tsk_log(task_id, action, actor, payload) values (v_task, 'suggestion_accepted', p_user, jsonb_build_object('suggestion', g.id));
    else
      v_title := coalesce(nullif(btrim(coalesce(g.title, '')), ''), (select title from topics where id = g.target_topic_id), 'Suggestion');
      v_scope := coalesce(p_scope_id, (10 + coalesce(g.pillar_id, (select pillar_id from topics where id = g.target_topic_id)))::smallint);
      if not exists (select 1 from tsk_scopes where scope_id = v_scope and ribbon = 'backoffice') then raise exception 'Choose a backoffice scope for the task.'; end if;
      -- what was sensitive on the Board stays sensitive here: a topic that was not carried over, or whose task is archived
      v_sens := coalesce((select tp.sensitive from topics tp where tp.id = g.target_topic_id), false)
                or exists (select 1 from tsk_tasks t where t.source_topic_id = g.target_topic_id and t.sensitive);
      insert into tsk_tasks(scope_id, title, notes, owner, sensitive, created_by) values (v_scope, left(v_title, 200), nullif(left(v_body, 8000), ''), p_user, v_sens, p_user) returning task_id into v_task;
      insert into tsk_log(task_id, action, actor, payload) values (v_task, 'created', p_user, jsonb_build_object('suggestion', g.id));
    end if;
  end if;
  update suggestions set state = case when coalesce(p_accept, false) then 'accepted' else 'dismissed' end, decided_by = p_user, decided_at = now() where id = g.id;
  return jsonb_build_object('task_id', v_task, 'left', (select count(*) from suggestions where state = 'pending'));
end $function$;
revoke execute on function public.tsk_inbox_decide(text, uuid, boolean, smallint) from public, anon, authenticated;

drop function if exists public.tsk_archived(text);
drop function if exists public.acc_tasks_of(text, uuid, uuid);
drop function if exists public.acc_switch_off(text, uuid, uuid);

commit;

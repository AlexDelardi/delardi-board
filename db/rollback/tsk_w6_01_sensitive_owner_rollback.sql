-- Rollback of 20270109_tsk_w6_01_sensitive_owner: tsk_snapshot and tsk_save as they were, byte for byte. Functions only: no task
-- is touched. The list of people says no more who may see sensitive tasks, and a sensitive task can again be given to somebody
-- who cannot see it. The page may stay: without that word in the list it asks nothing before saving. No service to deploy.
-- Safe to run twice.
begin;
set local lock_timeout = '5s';
-- public.tsk_snapshot(p_user text)
-- Generated from the database by db/dev/export_functions.sh. Change the function here, then make the migration
-- with db/dev/make_paste.sh — see db/functions/README.md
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
    -- the suggestions inbox is gone; the key stays, always 0, for a page that still reads it
    'inbox', 0);
end $function$;
revoke execute on function public.tsk_snapshot(text) from public, anon, authenticated;
grant execute on function public.tsk_snapshot(text) to service_role;
-- public.tsk_save(p_user text, p_task jsonb)
-- Generated from the database by db/dev/export_functions.sh. Change the function here, then make the migration
-- with db/dev/make_paste.sh — see db/functions/README.md
CREATE OR REPLACE FUNCTION public.tsk_save(p_user text, p_task jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare
  me jsonb := tsk_me(p_user); v_manage boolean := (me->>'manage')::boolean;
  v_id uuid := nullif(p_task->>'task_id', '')::uuid; t tsk_tasks%rowtype; v_new boolean := false;
  v_ribbon text; v_scope smallint; v_scope_ribbon text; v_owner text; v_owner_id uuid; v_status text; v_changed text[] := '{}';
  v_title text; v_item jsonb; v_pos int := 0; v_keep bigint[] := '{}'; v_item_id bigint; v_body text; v_done boolean; v_c text; v_ids text[];
begin
  if v_id is null then
    v_new := true;
    v_scope := (p_task->>'scope_id')::smallint;
    select ribbon into v_ribbon from tsk_scopes where scope_id = v_scope;
    if v_ribbon is null then raise exception 'Choose a scope for the task.'; end if;
    if not coalesce((me->>v_ribbon)::boolean, false) then raise exception 'This account cannot add tasks there.'; end if;
    v_title := btrim(coalesce(p_task->>'title', ''));
    if v_title = '' then raise exception 'Give the task a title.'; end if;
    -- the owner is the person saving it (wave 5, slice 5.3b: the link is stored beside the name)
    select u.id into v_owner_id from board_users u where u.name = p_user;
    insert into tsk_tasks(scope_id, title, owner, owner_id, created_by) values (v_scope, left(v_title, 200), p_user, v_owner_id, p_user) returning * into t;
    v_changed := array['created'];
  else
    select * into t from tsk_tasks where task_id = v_id for update;
    if found then select ribbon into v_ribbon from tsk_scopes where scope_id = t.scope_id; end if;
    if not found or not tsk_can_see(me, v_ribbon, t.sensitive) then raise exception 'That task was not found.'; end if;
    if t.archived then raise exception 'This task is archived. Restore it to change it.'; end if;
    if p_task ? 'title' then
      v_title := btrim(coalesce(p_task->>'title', ''));
      if v_title = '' then raise exception 'Give the task a title.'; end if;
      if left(v_title, 200) is distinct from t.title then t.title := left(v_title, 200); v_changed := array_append(v_changed, 'title'::text); end if;
    end if;
    if p_task ? 'scope_id' and (p_task->>'scope_id')::smallint is distinct from t.scope_id then
      select ribbon into v_scope_ribbon from tsk_scopes where scope_id = (p_task->>'scope_id')::smallint;
      if v_scope_ribbon is distinct from v_ribbon then raise exception 'A task stays on its ribbon: choose one of its scopes.'; end if;
      t.scope_id := (p_task->>'scope_id')::smallint; v_changed := array_append(v_changed, 'scope'::text);
    end if;
  end if;

  if p_task ? 'owner' then
    v_owner := nullif(btrim(coalesce(p_task->>'owner', '')), '');
    if v_owner is distinct from t.owner then
      if v_owner is distinct from p_user and not v_manage then raise exception 'Only a manager can give a task to someone else.'; end if;
      if v_owner is not null then
        select u.id into v_owner_id from board_users u where u.name = v_owner and u.active
           and case v_ribbon when 'floor' then u.can_use_floor_tasks else u.can_use_backoffice_tasks end;
        if v_owner_id is null then
          raise exception 'That person does not use this part of the tracker.';
        end if;
      end if;
      -- the link to the person checked here (wave 5, slice 5.3b); no one when the task is given to nobody
      t.owner := v_owner; t.owner_id := v_owner_id; v_changed := array_append(v_changed, 'owner'::text);
    end if;
  end if;
  if p_task ? 'helper' and nullif(btrim(coalesce(p_task->>'helper', '')), '') is distinct from t.helper then
    t.helper := left(nullif(btrim(coalesce(p_task->>'helper', '')), ''), 80); v_changed := array_append(v_changed, 'helper'::text);
  end if;
  if p_task ? 'notes' and nullif(btrim(coalesce(p_task->>'notes', '')), '') is distinct from t.notes then
    t.notes := left(nullif(btrim(coalesce(p_task->>'notes', '')), ''), 8000); v_changed := array_append(v_changed, 'notes'::text);
  end if;
  if p_task ? 'due_on' and nullif(p_task->>'due_on', '')::date is distinct from t.due_on then
    t.due_on := nullif(p_task->>'due_on', '')::date; v_changed := array_append(v_changed, 'due'::text);
  end if;
  if p_task ? 'priority' and (p_task->>'priority') is distinct from t.priority then
    if (p_task->>'priority') not in ('normal', 'high') then raise exception 'Priority is normal or high.'; end if;
    t.priority := p_task->>'priority'; v_changed := array_append(v_changed, 'priority'::text);
  end if;
  if p_task ? 'status' and (p_task->>'status') is distinct from t.status then
    v_status := p_task->>'status';
    if v_status not in ('todo', 'in_progress', 'waiting', 'done') then raise exception 'That is not a status.'; end if;
    t.done_at := case when v_status = 'done' then now() end;
    t.status := v_status; v_changed := array_append(v_changed, ('status:' || v_status)::text);
  end if;
  if p_task ? 'sensitive' and coalesce((p_task->>'sensitive')::boolean, false) is distinct from t.sensitive then
    if v_ribbon <> 'backoffice' or not (me->>'sensitive')::boolean then raise exception 'This account cannot mark a task sensitive.'; end if;
    t.sensitive := coalesce((p_task->>'sensitive')::boolean, false); v_changed := array_append(v_changed, 'sensitive'::text);
  end if;
  if p_task ? 'piece_ref' and nullif(btrim(coalesce(p_task->>'piece_ref', '')), '') is distinct from t.piece_ref then
    t.piece_ref := left(nullif(btrim(coalesce(p_task->>'piece_ref', '')), ''), 80); v_changed := array_append(v_changed, 'piece'::text);
  end if;

  update tsk_tasks set scope_id = t.scope_id, title = t.title, notes = t.notes, owner = t.owner, owner_id = t.owner_id, helper = t.helper, due_on = t.due_on, priority = t.priority,
         status = t.status, done_at = t.done_at, sensitive = t.sensitive, piece_ref = t.piece_ref, updated_at = now() where task_id = t.task_id;

  if p_task ? 'clients' then
    if not (me->>'crm')::boolean then raise exception 'Tagging a client needs CRM access.'; end if;
    if jsonb_typeof(p_task->'clients') <> 'array' then raise exception 'clients must be a list.'; end if;
    select coalesce(array_agg(distinct x), '{}') into v_ids from jsonb_array_elements_text(p_task->'clients') x;
    if coalesce(array_length(v_ids, 1), 0) > 30 then raise exception 'A task takes up to 30 clients.'; end if;
    foreach v_c in array v_ids loop
      if not exists (select 1 from crm_clients k where k.client_id = v_c) then raise exception 'That client was not found.'; end if;
    end loop;
    if exists (select 1 from tsk_task_clients k where k.task_id = t.task_id and not (k.client_id = any(v_ids)))
       or exists (select 1 from unnest(v_ids) x where not exists (select 1 from tsk_task_clients k where k.task_id = t.task_id and k.client_id = x)) then
      delete from tsk_task_clients k where k.task_id = t.task_id and not (k.client_id = any(v_ids));
      insert into tsk_task_clients(task_id, client_id, added_by) select t.task_id, x, p_user from unnest(v_ids) x on conflict do nothing;
      v_changed := array_append(v_changed, 'clients'::text);
    end if;
  end if;

  if p_task ? 'checklist' then
    if jsonb_typeof(p_task->'checklist') <> 'array' then raise exception 'checklist must be a list.'; end if;
    if jsonb_array_length(p_task->'checklist') > 40 then raise exception 'A checklist takes up to 40 steps.'; end if;
    for v_item in select * from jsonb_array_elements(p_task->'checklist') loop
      v_pos := v_pos + 1;
      v_body := left(btrim(coalesce(v_item->>'body', '')), 300); v_done := coalesce((v_item->>'done')::boolean, false);
      if v_body = '' then continue; end if;
      v_item_id := nullif(v_item->>'item_id', '')::bigint;
      if v_item_id is not null and exists (select 1 from tsk_checklist c where c.item_id = v_item_id and c.task_id = t.task_id) then
        update tsk_checklist c set body = v_body, sort_order = v_pos,
               done_by = case when v_done and not c.done then p_user when not v_done then null else c.done_by end,
               done_at = case when v_done and not c.done then now() when not v_done then null else c.done_at end, done = v_done
         where c.item_id = v_item_id;
      else
        insert into tsk_checklist(task_id, body, done, sort_order, done_by, done_at)
        values (t.task_id, v_body, v_done, v_pos, case when v_done then p_user end, case when v_done then now() end) returning item_id into v_item_id;
      end if;
      v_keep := array_append(v_keep, v_item_id);
    end loop;
    delete from tsk_checklist c where c.task_id = t.task_id and not (c.item_id = any(v_keep));
    v_changed := array_append(v_changed, 'checklist'::text);
  end if;

  if array_length(v_changed, 1) > 0 then
    insert into tsk_log(task_id, action, actor, payload) values (t.task_id, case when v_new then 'created' else 'changed' end, p_user, jsonb_build_object('changed', to_jsonb(v_changed)));
  end if;
  return tsk_task_json(t.task_id, me);
end $function$;
revoke execute on function public.tsk_save(text, jsonb) from public, anon, authenticated;
grant execute on function public.tsk_save(text, jsonb) to service_role;
commit;
notify pgrst, 'reload schema';

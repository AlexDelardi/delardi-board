-- Rollback of 20261230_acc_w5_03b5_tasks_list: back to after wave 5, slice 5.3b step 4 (03b4). One transaction. Then
-- notify pgrst, 'reload schema';
-- ORDER: 5.3b is undone in reverse: this one first, then db/rollback/acc_w5_03b4_crm_rollback.sql,
-- db/rollback/acc_w5_03b3_perf_rollback.sql, db/rollback/acc_w5_03b2_till_rollback.sql and
-- db/rollback/acc_w5_03b1_foundation_rollback.sql (and only then, if 5.3a is to go too, the 5.3a rollback). No service
-- to deploy: no service changed in this step.
--   * The view crm_sales_reps and its write trigger (acc_seller_list_write) are dropped, and the table crm_rep_names is
--     renamed crm_sales_reps again, with its two triggers; its rows stay as they are (the stored labels and "active").
--   * The five functions go back to their texts after 03b4 (copied below from db/functions/ at commit 6f0f276), with
--     their rights: tsk_save, acc_tasks_of, acc_switch_off (by name again), acc_rep_person and
--     acc_fill_seller_list_links (which again works a row's link out anew when a person's label or "active" changes).
--     acc_person_of and acc_save_person read the stored labels from crm_rep_names while it exists, else from the table
--     crm_sales_reps: the table again, with the same rows. acc_seller_pick reads crm_sales_reps by name: the table again.
--   * Kept: the task owner links the new functions wrote (the same the link trigger fills from the name), and the line
--     links filled again. A sales rep name changed in Access since 03b5 left the list's stored label as it was: the
--     old trigger then unlinks such a row at the person's next change in Access (db/checks/people_links.sql, as it
--     was before 5.3b5, shows it).
-- Safe to run twice.
begin;
set local lock_timeout = '5s';
-- the same tables, in the same order, as the migration takes them
lock table public.pos_drafts, public.pos_draft_lines, public.ops_tickets, public.ops_ticket_lines, public.tsk_tasks, public.board_users
  in exclusive mode;
-- the seller list: its stored rows (crm_rep_names, behind the view crm_sales_reps; a second run finds them as the
-- table crm_sales_reps again; a LOCK on the view would lock what it reads, board_users included, in access exclusive
-- mode), then the old spellings
do $$
begin
  if to_regclass('public.crm_rep_names') is null then
    lock table public.crm_sales_reps in access exclusive mode;
  else
    lock table public.crm_rep_names in access exclusive mode;
  end if;
end $$;
lock table public.crm_rep_aliases in access exclusive mode;

-- ---------------------------------------------------------------------------------------------------------------
-- The view goes, and the table takes its name back (once: a second run finds the table under the old name)
do $$
begin
  if to_regclass('public.crm_rep_names') is not null then
    -- acc_seller_names reads the stored rows, as 03b1 made it (were 03b1 run again after this step, it would read the
    -- view; it is put back on the table first, so the view can go)
    create or replace view public.acc_seller_names with (security_invoker = true) as
    with s(spelling) as (
      select lower(btrim(u.name)) from public.board_users u
      union
      select lower(btrim(u.crm_rep_label)) from public.board_users u
      union
      select lower(btrim(r.source_name)) from public.crm_rep_names r where r.person_id is not null
      union
      select lower(btrim(r.label)) from public.crm_rep_names r where r.person_id is not null
      union
      select lower(btrim(a.alias)) from public.crm_rep_aliases a where a.person_id is not null
    ), k as (
      select s.spelling,
             coalesce(public.acc_person_of(s.spelling, 'seller'),
                      (select case when count(*) = 1 then (array_agg(u.id))[1] end
                         from public.board_users u
                        where lower(btrim(u.crm_rep_label)) = s.spelling
                          and not exists (select 1 from public.crm_rep_names r
                                           where s.spelling in (lower(btrim(r.source_name)), lower(btrim(r.label))))
                          and not exists (select 1 from public.crm_rep_aliases a where lower(btrim(a.alias)) = s.spelling))
             ) as person_id
        from s where coalesce(s.spelling, '') not in ('', 'unassigned', 'shared (store)')
    )
    select k.spelling,
           k.person_id,
           coalesce(nullif(btrim(u.crm_rep_label), ''), u.name) as label
      from k
      join public.board_users u on u.id = k.person_id;
    drop view if exists public.crm_sales_reps;
    alter table public.crm_rep_names rename to crm_sales_reps;
    alter trigger crm_rep_names_person_link on public.crm_sales_reps rename to crm_sales_reps_person_link;
    alter trigger crm_rep_names_alias_links on public.crm_sales_reps rename to crm_sales_reps_alias_links;
  end if;
end $$;
drop function if exists public.acc_seller_list_write();

-- ---------------------------------------------------------------------------------------------------------------
-- The five functions, as they were after 03b4 (db/functions/ at commit 6f0f276)
CREATE OR REPLACE FUNCTION public.tsk_save(p_user text, p_task jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare
  me jsonb := tsk_me(p_user); v_manage boolean := (me->>'manage')::boolean;
  v_id uuid := nullif(p_task->>'task_id', '')::uuid; t tsk_tasks%rowtype; v_new boolean := false;
  v_ribbon text; v_scope smallint; v_scope_ribbon text; v_owner text; v_status text; v_changed text[] := '{}';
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
    insert into tsk_tasks(scope_id, title, owner, created_by) values (v_scope, left(v_title, 200), p_user, p_user) returning * into t;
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
      if v_owner is not null and not exists (select 1 from board_users u where u.name = v_owner and u.active
             and case v_ribbon when 'floor' then u.can_use_floor_tasks else u.can_use_backoffice_tasks end) then
        raise exception 'That person does not use this part of the tracker.';
      end if;
      t.owner := v_owner; v_changed := array_append(v_changed, 'owner'::text);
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

  update tsk_tasks set scope_id = t.scope_id, title = t.title, notes = t.notes, owner = t.owner, helper = t.helper, due_on = t.due_on, priority = t.priority,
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

CREATE OR REPLACE FUNCTION public.acc_tasks_of(p_actor text, p_person uuid, p_take uuid DEFAULT NULL::uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare me jsonb := acc_me(p_actor); k board_users%rowtype; v_name text; v_out jsonb;
begin
  select lower(btrim(name)) into v_name from board_users where id = p_person;
  if not found then raise exception 'That person was not found.'; end if;
  v_out := jsonb_build_object(
    'owns',  (select count(*) from tsk_tasks t where not t.archived and t.status <> 'done' and lower(btrim(t.owner)) = v_name),
    'helps', (select count(*) from tsk_tasks t where not t.archived and t.status <> 'done' and lower(btrim(t.helper)) = v_name));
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
        where not t.archived and t.status <> 'done' and lower(btrim(t.owner)) = v_name
          and not tsk_can_see(tsk_me(k.name), s.ribbon, t.sensitive)));
  end if;
  return v_out;
end $function$;
revoke execute on function public.acc_tasks_of(text, uuid, uuid) from public, anon, authenticated;
grant execute on function public.acc_tasks_of(text, uuid, uuid) to service_role;

CREATE OR REPLACE FUNCTION public.acc_switch_off(p_actor text, p_person uuid, p_take uuid DEFAULT NULL::uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare
  me jsonb := acc_me(p_actor); u board_users%rowtype; k board_users%rowtype; v_take text; v_rights jsonb; r record;
  v_name text; v_owner text; v_helper text; v_changed text[];
  v_moved integer := 0; v_unassigned integer := 0; v_cleared integer := 0; v_person jsonb;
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

  for r in select t.task_id, t.owner, t.helper, t.sensitive, s.ribbon from tsk_tasks t join tsk_scopes s on s.scope_id = t.scope_id
            where not t.archived and t.status <> 'done' and (lower(btrim(t.owner)) = v_name or lower(btrim(t.helper)) = v_name)
            order by t.task_id for update of t loop
    v_owner := r.owner; v_helper := r.helper; v_changed := '{}';
    if lower(btrim(r.owner)) = v_name then
      if v_take is not null and tsk_can_see(v_rights, r.ribbon, r.sensitive) then
        v_owner := v_take; v_moved := v_moved + 1;
      else
        v_owner := null; v_unassigned := v_unassigned + 1;
      end if;
      v_changed := array_append(v_changed, 'owner'::text);
    end if;
    if lower(btrim(r.helper)) = v_name then
      v_helper := null; v_changed := array_append(v_changed, 'helper'::text); v_cleared := v_cleared + 1;
    elsif v_owner is not null and v_owner is distinct from r.owner and lower(btrim(v_helper)) = lower(btrim(v_owner)) then
      -- the taker was helping on this task and now owns it: nobody helps themself
      v_helper := null; v_changed := array_append(v_changed, 'helper'::text);
    end if;
    update tsk_tasks set owner = v_owner, helper = v_helper, updated_at = now() where task_id = r.task_id;
    insert into tsk_log(task_id, action, actor, payload) values (r.task_id, 'changed', p_actor, jsonb_build_object('changed', to_jsonb(v_changed)));
  end loop;

  v_person := acc_save_person(p_actor, jsonb_build_object('person_id', u.id, 'active', false));
  return jsonb_build_object('person', v_person, 'moved', v_moved, 'unassigned', v_unassigned, 'helper_cleared', v_cleared);
end $function$;
revoke execute on function public.acc_switch_off(text, uuid, uuid) from public, anon, authenticated;
grant execute on function public.acc_switch_off(text, uuid, uuid) to service_role;

CREATE OR REPLACE FUNCTION public.acc_rep_person(p_source text, p_label text)
 RETURNS uuid
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
  -- The person a row of the seller list (crm_sales_reps) stands for (wave 5, slice 5.3a): the person whose seller
  -- label (board_users.crm_rep_label) is the row's label, without case and outer spaces; a switched-on person before
  -- a switched-off one. No one (null) for 'Unassigned' ("Shared (store)", the store as a whole), for an empty label,
  -- when no person has the label, and when two people have it (among the switched-on, or, with none switched on,
  -- among the switched-off): it never guesses.
  select case when count(*) = 1 then (array_agg(x.id))[1] end
    from (select u.id, u.active, bool_or(u.active) over () as any_on
            from board_users u
           where lower(btrim(coalesce(p_source, ''))) <> 'unassigned'
             and lower(btrim(coalesce(p_label, ''))) not in ('', 'shared (store)')
             and lower(btrim(u.crm_rep_label)) = lower(btrim(p_label))) x
   where x.active = x.any_on
$function$;
revoke execute on function public.acc_rep_person(text, text) from public, anon, authenticated;
grant execute on function public.acc_rep_person(text, text) to service_role;

CREATE OR REPLACE FUNCTION public.acc_fill_seller_list_links()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
-- Keeps the seller list's person links current (wave 5, slice 5.3a). One function for four triggers:
--   * crm_sales_reps, before an insert or an update of source_name or label: the row's person is the person whose
--     seller label is its label (acc_rep_person), unless the same statement sets person_id itself;
--   * crm_sales_reps, after an update that changed person_id: every old spelling of that seller takes the new person;
--   * crm_rep_aliases, before an insert or an update of source_name: the old spelling's person is its seller's
--     person, unless the same statement sets person_id itself;
--   * board_users, after an insert, a delete, or an update of crm_rep_label or active: the seller list rows whose
--     label is the old or the new label are worked out again (a switched-on person comes before a switched-off one).
-- No "last changed" date is written (these tables have none, and board_users is not written).
declare
  v_labels text[];
begin
  if tg_table_name = 'crm_sales_reps' and tg_when = 'BEFORE' then
    if tg_op = 'INSERT' and new.person_id is not null then return new; end if;
    if tg_op = 'UPDATE' and new.person_id is distinct from old.person_id then return new; end if;
    new.person_id := acc_rep_person(new.source_name, new.label);
    return new;
  elsif tg_table_name = 'crm_sales_reps' then
    update crm_rep_aliases a set person_id = new.person_id
     where a.source_name = new.source_name and a.person_id is distinct from new.person_id;
    return null;
  elsif tg_table_name = 'crm_rep_aliases' then
    if tg_op = 'INSERT' and new.person_id is not null then return new; end if;
    if tg_op = 'UPDATE' and new.person_id is distinct from old.person_id then return new; end if;
    new.person_id := (select r.person_id from crm_sales_reps r where r.source_name = new.source_name);
    return new;
  elsif tg_table_name = 'board_users' then
    if tg_op <> 'DELETE' then v_labels := array[lower(btrim(new.crm_rep_label))]; else v_labels := '{}'; end if;
    if tg_op <> 'INSERT' then
      if tg_op = 'UPDATE' and lower(btrim(new.crm_rep_label)) is not distinct from lower(btrim(old.crm_rep_label))
         and new.active is not distinct from old.active then
        return null;
      end if;
      v_labels := v_labels || lower(btrim(old.crm_rep_label));
    end if;
    update crm_sales_reps r set person_id = acc_rep_person(r.source_name, r.label)
     where lower(btrim(r.label)) = any (v_labels)
       and r.person_id is distinct from acc_rep_person(r.source_name, r.label);
    return null;
  end if;
  raise exception 'acc_fill_seller_list_links: not made for %', tg_table_name;
end $function$;
revoke execute on function public.acc_fill_seller_list_links() from public, anon, authenticated;
grant execute on function public.acc_fill_seller_list_links() to service_role;

-- ---------------------------------------------------------------------------------------------------------------
-- End check (counts only; no name is printed)
do $$
declare
  v text; n integer;
begin
  -- the seller list is a table again, with its link triggers; no view and no write trigger
  if (select c.relkind from pg_class c where c.oid = 'public.crm_sales_reps'::regclass) <> 'r' or to_regclass('public.crm_rep_names') is not null then
    raise exception 'crm_sales_reps is not the table again';
  end if;
  if to_regprocedure('public.acc_seller_list_write()') is not null then raise exception 'acc_seller_list_write is still there'; end if;
  select count(*) into n from pg_trigger t
   where not t.tgisinternal and t.tgfoid = 'public.acc_fill_seller_list_links()'::regprocedure
     and t.tgrelid in ('public.crm_sales_reps'::regclass, 'public.crm_rep_aliases'::regclass, 'public.board_users'::regclass);
  if n <> 4 then raise exception 'the seller list triggers: % of 4', n; end if;
  -- no function reads crm_rep_names, but where it first asks whether the table is there (acc_person_of and
  -- acc_save_person read the stored labels from it while it exists, else from crm_sales_reps)
  select count(*) into n from pg_proc p where p.pronamespace = 'public'::regnamespace and p.prosrc like '%crm_rep_names%'
     and p.prosrc not like '%to_regclass(''public.crm_rep_names'') is null then%';
  if n > 0 then raise exception '% function(s) still read crm_rep_names', n; end if;
  -- the rights: the table and the functions service_role only; nothing open to the outside roles
  if not has_table_privilege('service_role', 'public.crm_sales_reps', 'select') or has_table_privilege('anon', 'public.crm_sales_reps', 'select')
     or has_table_privilege('authenticated', 'public.crm_sales_reps', 'select') or has_table_privilege('public', 'public.crm_sales_reps', 'select') then
    raise exception 'crm_sales_reps: the rights are not service_role only';
  end if;
  foreach v in array array['public.tsk_save(text, jsonb)', 'public.acc_tasks_of(text, uuid, uuid)', 'public.acc_switch_off(text, uuid, uuid)',
                           'public.acc_rep_person(text, text)', 'public.acc_fill_seller_list_links()'] loop
    if not has_function_privilege('service_role', v, 'execute') or has_function_privilege('anon', v, 'execute')
       or has_function_privilege('authenticated', v, 'execute') or has_function_privilege('public', v, 'execute') then
      raise exception '%: the rights are not service_role only', v;
    end if;
  end loop;
  select count(*) into n from public.lock_open_objects();
  if n > 0 then raise exception '% object(s) open to the outside roles', n; end if;
end $$;

commit;

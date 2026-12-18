-- Tasks, wave 3, slice 2: the archive can be read, a person's open tasks are handed over when the person is switched
-- off, and the suggestions inbox is removed. Needs 20261124_tsk_1_tasks.sql and 20261125_acc_1_access.sql.
-- Like every migration here, this file has no "begin" and "commit" of its own (the tests put them around it; the
-- local loader runs it statement by statement on a throw-away database). In the Supabase SQL Editor run it in one go
-- as:  begin;  <this whole file>  commit;   Without the "begin", "set local" does nothing and a failure half-way
-- would leave the first statements applied.
set local lock_timeout = '5s';

-- Until now:
--   * tsk_archive() archived and restored a task, but nothing listed the archived tasks, so a task archived by
--     mistake could not be found again from the page.
--   * Access switched a person off and their open tasks stayed in their name. tsk_save() refuses an owner who is
--     switched off, so those tasks belonged to nobody who could work them.
--   * the inbox read the retired Board's tables (suggestions, topics). Nothing has fed it since the Board's feeds
--     stopped.
--
-- What this adds:
--   * tsk_archived(user): the archived tasks a manager may see, newest archive first, with who archived each and when.
--   * acc_tasks_of(actor, person, take): how many open tasks a person owns and how many they help on, and how many of
--     the owned ones "take" could not see. Counts only, for the confirm box in Access.
--   * acc_switch_off(actor, person, take): hands the person's open tasks to "take" (the ones "take" cannot see, or all
--     of them with no "take", are left with no owner), takes the person off as helper, then switches the person off
--     the way Access always did. All or nothing.
--
-- What this removes:
--   * the inbox. tsk_me() answers 'inbox': false for everybody and tsk_snapshot() answers 'inbox': 0. Both keys stay,
--     so a page that still reads them simply shows no inbox. tsk_inbox(), tsk_inbox_decide() and
--     tsk_suggestion_visible() are dropped.
--
-- "Open" means not archived and not done. Done and archived tasks keep the person's name: history is not rewritten.
-- Switching a person back on does not move tasks back.
-- No data changes here. The tables suggestions and topics are not touched, and no row in them is changed.
-- Everything here is called with the service role; nobody else may execute it. Safe to run twice.

-- ---------------------------------------------------------------- who is asking
-- The person's rights as they stand now. Refuses a login with neither ribbon.
create or replace function public.tsk_me(p_user text) returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare u board_users%rowtype;
begin
  select * into u from board_users where name = p_user and active;
  if not found or not (u.can_use_floor_tasks or u.can_use_backoffice_tasks) then
    raise exception 'This account does not have access to the task tracker.';
  end if;
  return jsonb_build_object('name', u.name, 'floor', u.can_use_floor_tasks, 'backoffice', u.can_use_backoffice_tasks,
    'manage', u.can_manage_tasks, 'sensitive', u.can_view_sensitive and u.can_use_backoffice_tasks, 'crm', u.can_view_crm,
    -- the suggestions inbox is gone; the key stays, always false, for a page that still reads it
    'inbox', false);
end $$;
revoke execute on function public.tsk_me(text) from public, anon, authenticated;

-- ------------------------------------------------------------------- reading
-- Everything the page opens with: who I am, the scopes and people of my ribbons, the live tasks.
-- A finished task stays in the list for 60 days, then is found only by opening it.
create or replace function public.tsk_snapshot(p_user text) returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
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
end $$;
revoke execute on function public.tsk_snapshot(text) from public, anon, authenticated;

-- The archive: the archived tasks this manager may see (the same ribbon and sensitive rules as the lists), the newest
-- archive first. Each task is as the page reads any task, plus who archived it and when, from the task's history.
-- At most 200 tasks are given; "total" is how many there are in all.
create or replace function public.tsk_archived(p_user text) returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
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
end $$;
revoke execute on function public.tsk_archived(text) from public, anon, authenticated;

-- ---------------------------------------------------------------- Access: a person's open tasks
-- Whose task is it. owner and helper are free text on a task; a task is the person's when the field, with the spaces
-- around it trimmed and capitals ignored, is the person's name ("ZZ NAME " is "Zz Name"). Nothing else is matched: a
-- field that holds several names or other words ("Zz Name, Zz Other", "Zz Name Jr", "the whole team") belongs to no
-- person here, is not counted and is not changed by a hand-over. Such a task has to be edited by hand in the tracker.

-- How many open tasks this person owns and how many they help on. Counts only: Access never reads a task. Sensitive
-- tasks are counted like any other (a number, never a title), whatever the actor may see in the tracker.
-- It works for a person who is already switched off (see the race below).
--   p_take   optional: the person who would take the tasks, checked exactly as acc_switch_off checks them. When given,
--            the answer adds "cannot_see": how many of the open tasks the person owns the taker cannot see (wrong
--            ribbon, or sensitive without the right). Those would be left with no owner.
drop function if exists public.acc_tasks_of(text, uuid);   -- an earlier draft of this file had two arguments
create or replace function public.acc_tasks_of(p_actor text, p_person uuid, p_take uuid default null) returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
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
end $$;
revoke execute on function public.acc_tasks_of(text, uuid, uuid) from public, anon, authenticated;

-- Switch a person off and hand their open tasks over, in one go: if any step fails, nothing is changed.
--   p_take   the person who takes the tasks: active, not the person themself, with a Tasks right on either ribbon.
--            Null leaves the tasks with no owner.
-- On each open task the person owns, the owner becomes the taker when the taker can see that task (its ribbon and
-- its sensitive flag against the taker's rights, as tsk_me gives them and tsk_can_see reads them). A task the taker
-- cannot see is left with no owner instead: nobody ends up owning a task they cannot open. With no taker every task
-- is left with no owner. On each open task where the person helps, the helper is cleared. If the taker was the
-- helper of a task they now own, the helper is cleared there too.
-- Each changed task gets one "changed" line in its history, in the actor's name, shaped as tsk_save() writes it.
-- The person is then switched off through acc_save_person(), so their sessions end and the Access log is written
-- exactly as before. Done and archived tasks are not touched.
-- The answer: "moved" (given to the taker), "unassigned" (left with no owner: all of them with no taker, otherwise
-- the ones the taker cannot see), "helper_cleared" (tasks the person helped on).
--
-- A known race, not closed here: a save in the tracker that was already in flight when the person is switched off
-- (tsk_save checked "the owner is active" before this function's change was committed) can still put a task in the
-- person's name after the hand-over. Nothing is lost: the task is in the lists under their name. Calling this
-- function again for the person, who is then already off, hands over whatever is still in their name and writes no
-- Access line; acc_tasks_of() counts for a switched-off person for the same reason.
create or replace function public.acc_switch_off(p_actor text, p_person uuid, p_take uuid default null) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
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
end $$;
revoke execute on function public.acc_switch_off(text, uuid, uuid) from public, anon, authenticated;

-- ------------------------------------------------------------------ the inbox
-- Removed. Nothing in the database calls these three any more (tsk_me and tsk_snapshot above were the only readers).
drop function if exists public.tsk_inbox(text);
drop function if exists public.tsk_inbox_decide(text, uuid, boolean, smallint);
drop function if exists public.tsk_suggestion_visible(uuid, jsonb);

-- People, wave 5, slice 3b, step 5 (20261230_acc_w5_03b5_tasks_list.sql): Tasks by the owner's person link.
-- tsk_save stores the link with the name (a new task: the person saving it; a task given to someone: that person;
-- given to nobody: no link); acc_tasks_of counts a person's open tasks by the link, and acc_switch_off hands them over
-- by the link, storing the taker's name and link (or neither). The helper stays matched by name. Invented fixtures
-- only (people "Zz Tk ..."). Everything is rolled back.
\set QUIET on
set client_min_messages = warning;
begin;
do $$
declare
  d jsonb; v_admin uuid; v_boss uuid; v_leaver uuid; v_taker uuid; v_rep uuid;
  t1 uuid; t2 uuid; t3 uuid; t4 uuid; t5 uuid; t6 uuid;
begin
  -- ---- fixtures: an Access admin, a task manager, a leaver (a seller whose sales rep name is not her name), a taker
  insert into board_users(name, signin_hash, active, can_manage_access, can_use_floor_tasks, can_use_backoffice_tasks, can_manage_tasks, sells, crm_rep_label) values
    ('Zz Tk Admin',  'zz-tk-1', true, true,  true,  false, false, false, null),
    ('Zz Tk Boss',   'zz-tk-2', true, false, true,  true,  true,  false, null),
    ('Zz Tk Leaver', 'zz-tk-3', true, false, true,  false, false, true,  'Zz Tk Lea'),
    ('Zz Tk Taker',  'zz-tk-4', true, false, true,  false, false, false, null),
    ('Zz Tk Rep',    'zz-tk-5', true, false, true,  false, false, false, null);
  select id into v_admin  from board_users where name = 'Zz Tk Admin';
  select id into v_boss   from board_users where name = 'Zz Tk Boss';
  select id into v_leaver from board_users where name = 'Zz Tk Leaver';
  select id into v_taker  from board_users where name = 'Zz Tk Taker';
  select id into v_rep    from board_users where name = 'Zz Tk Rep';

  -- ---- tsk_save: a new task is the saver's, with the link
  t1 := (tsk_save('Zz Tk Leaver', '{"scope_id": 2, "title": "Zz tk one"}')->>'task_id')::uuid;
  assert (select owner = 'Zz Tk Leaver' and owner_id = v_leaver from tsk_tasks where task_id = t1), 'a new task: the saver''s name and link';
  -- given to someone by a manager: that person's name and link
  t2 := (tsk_save('Zz Tk Boss', '{"scope_id": 2, "title": "Zz tk two"}')->>'task_id')::uuid;
  perform tsk_save('Zz Tk Boss', jsonb_build_object('task_id', t2, 'owner', 'Zz Tk Leaver'));
  assert (select owner = 'Zz Tk Leaver' and owner_id = v_leaver from tsk_tasks where task_id = t2), 'given to the leaver: her name and link';
  perform tsk_save('Zz Tk Boss', jsonb_build_object('task_id', t2, 'owner', 'Zz Tk Rep'));
  assert (select owner = 'Zz Tk Rep' and owner_id = v_rep from tsk_tasks where task_id = t2), 'given to another: the other''s name and link';
  perform tsk_save('Zz Tk Boss', jsonb_build_object('task_id', t2, 'owner', ''));
  assert (select owner is null and owner_id is null from tsk_tasks where task_id = t2), 'given to nobody: no name, no link';
  perform tsk_save('Zz Tk Boss', jsonb_build_object('task_id', t2, 'owner', 'Zz Tk Leaver'));
  -- a change that is not the owner keeps the link
  perform tsk_save('Zz Tk Boss', jsonb_build_object('task_id', t2, 'title', 'Zz tk two, renamed'));
  assert (select owner = 'Zz Tk Leaver' and owner_id = v_leaver from tsk_tasks where task_id = t2), 'another change: the owner and link stay';
  -- the refusal is as before
  begin
    perform tsk_save('Zz Tk Boss', jsonb_build_object('task_id', t2, 'owner', 'Zz Tk Admin Nobody'));
    assert false, 'an unknown owner is refused';
  exception when raise_exception then
    assert sqlerrm = 'That person does not use this part of the tracker.', 'the refusal: ' || sqlerrm;
  end;

  -- the leaver's task stored under her sales rep name (a spelling of hers, kept as written beside her link), and a
  -- task under her name but linked to someone else (made with the triggers off: no writer does it any more)
  insert into tsk_tasks(scope_id, title, owner, owner_id, created_by) values (2, 'Zz tk three', 'Zz Tk Lea', v_leaver, 'Zz Tk Boss') returning task_id into t3;
  assert (select owner = 'Zz Tk Lea' and owner_id = v_leaver from tsk_tasks where task_id = t3), 'fixture: a task under her sales rep name, linked to her';
  set local session_replication_role = replica;
  insert into tsk_tasks(scope_id, title, owner, owner_id, created_by) values (2, 'Zz tk four', 'Zz Tk Leaver', v_rep, 'Zz Tk Boss') returning task_id into t4;
  set local session_replication_role = origin;
  -- one she helps on, and one done
  insert into tsk_tasks(scope_id, title, owner, helper, created_by) values (2, 'Zz tk five', 'Zz Tk Rep', 'Zz Tk Leaver', 'Zz Tk Boss') returning task_id into t5;
  insert into tsk_tasks(scope_id, title, owner, status, done_at, created_by) values (2, 'Zz tk six', 'Zz Tk Leaver', 'done', now(), 'Zz Tk Boss') returning task_id into t6;

  -- ---- acc_tasks_of: owned by the link (t1, t2, t3; not t4, which only has her name; not the done one), helped by name
  d := acc_tasks_of('Zz Tk Admin', v_leaver);
  assert d = '{"owns": 3, "helps": 1, "devices_kept": 0, "devices_gone": 0}'::jsonb, format('the leaver''s counts, by the link: %s', d);
  d := acc_tasks_of('Zz Tk Admin', v_rep);
  assert d = '{"owns": 2, "helps": 0, "devices_kept": 0, "devices_gone": 0}'::jsonb, format('the task linked to Rep counts as his, whatever its name: %s', d);
  d := acc_tasks_of('Zz Tk Admin', v_leaver, v_taker);
  assert d = '{"owns": 3, "helps": 1, "cannot_see": 0, "devices_kept": 0, "devices_gone": 0}'::jsonb, format('with a taker: %s', d);

  -- ---- acc_switch_off: hands over by the link, the taker's name and link stored together
  d := acc_switch_off('Zz Tk Admin', v_leaver, v_taker);
  assert (d->>'moved')::int = 3 and (d->>'unassigned')::int = 0 and (d->>'helper_cleared')::int = 1, format('the hand-over: %s', d);
  assert (select string_agg(title || ':' || coalesce(owner, '-') || ':' || case owner_id when v_taker then 'taker' when v_leaver then 'leaver' when v_rep then 'rep' else '-' end, ', ' order by title)
            from tsk_tasks where title like 'Zz tk %')
       = 'Zz tk five:Zz Tk Rep:rep, Zz tk four:Zz Tk Leaver:rep, Zz tk one:Zz Tk Taker:taker, Zz tk six:Zz Tk Leaver:leaver, Zz tk three:Zz Tk Taker:taker, Zz tk two, renamed:Zz Tk Taker:taker',
         'moved by the link with the taker''s name; the task linked to someone else stays; the done one stays: '
         || (select string_agg(title || ':' || coalesce(owner, '-') || ':' || coalesce(owner_id::text, '-'), ', ' order by title) from tsk_tasks where title like 'Zz tk %');
  assert (select helper is null from tsk_tasks where task_id = t5), 'the helper, by name, is cleared';
  assert (select count(*) from tsk_log where task_id in (t1, t2, t3) and action = 'changed' and actor = 'Zz Tk Admin' and payload->'changed' ? 'owner') = 3,
         'one history line per task moved, in the actor''s name';
  assert not (select active from board_users where id = v_leaver), 'and she is switched off';
  -- with no taker: no name and no link
  d := acc_switch_off('Zz Tk Admin', v_taker);
  assert (d->>'unassigned')::int = 3 and (select count(*) from tsk_tasks where task_id in (t1, t2, t3) and owner is null and owner_id is null) = 3,
         format('no taker: unassigned, no name and no link: %s', d);
  -- every link is the person of its name, but the task made with the triggers off
  assert (select count(*) from tsk_tasks where task_id <> t4 and owner_id is distinct from acc_person_of(owner, 'person')) = 0, 'the links match the names';
end $$;
\set QUIET off
select 'tsk_t4 ok' as result;
rollback;

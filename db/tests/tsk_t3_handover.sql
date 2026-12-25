-- Tasks, wave 3, slice 2 (20261218_tsk_w3_2_archive_handover.sql): a person's open tasks counted, and handed over
-- when the person is switched off. Invented fixtures only (people "Zz Ho …"). Rolled back.
begin;
do $$
declare
  d jsonb; x jsonb; ok boolean; v_t text; n int; v_logs int; v_acc int;
  v_admin uuid; v_leaver uuid; v_taker uuid; v_off uuid; v_plain uuid; v_other uuid; v_second uuid;
  w1 uuid; w2 uuid; w3 uuid; w4 uuid; w5 uuid; v_vara uuid; v_clerk uuid; v_two uuid;
  t1 uuid; t2 uuid; t3 uuid; t4 uuid; t5 uuid; t6 uuid; t7 uuid; t8 uuid; t9 uuid; t10 uuid; t11 uuid; t12 uuid;
  v_past constant timestamptz := timestamptz '2026-01-05 10:00+00';
begin
  -- ---- fixtures
  insert into board_users(name, signin_hash, active, can_manage_access, can_use_floor_tasks, can_use_backoffice_tasks, can_view_sensitive) values
    ('Zz Ho Admin',  'zz-ho-1', true,  true,  true,  false, false),
    ('Zz Ho Leaver', 'zz-ho-2', true,  false, true,  true,  true),
    ('Zz Ho Taker',  'zz-ho-3', true,  false, true,  false, false),
    ('Zz Ho Off',    'zz-ho-4', false, false, true,  true,  false),
    ('Zz Ho Plain',  'zz-ho-5', true,  false, false, false, false),
    ('Zz Ho Other',  'zz-ho-6', true,  false, false, true,  false),
    ('Zz Ho Second', 'zz-ho-7', true,  false, true,  false, false),
    ('Zz Ho Clerk',  'zz-ho-8', true,  false, true,  true,  false);
  select id into v_admin  from board_users where name = 'Zz Ho Admin';
  select id into v_leaver from board_users where name = 'Zz Ho Leaver';
  select id into v_taker  from board_users where name = 'Zz Ho Taker';
  select id into v_off    from board_users where name = 'Zz Ho Off';
  select id into v_plain  from board_users where name = 'Zz Ho Plain';
  select id into v_other  from board_users where name = 'Zz Ho Other';
  select id into v_second from board_users where name = 'Zz Ho Second';

  -- the leaver's tasks, and some that must not move (scope 2 is on the floor, 12 and 14 are backoffice)
  insert into tsk_tasks(scope_id, title, owner, helper, status, created_by) values (2, 'Zz 1 owns', 'Zz Ho Leaver', null, 'todo', 'Zz Ho Admin') returning task_id into t1;
  insert into tsk_tasks(scope_id, title, owner, helper, status, created_by) values (2, 'Zz 2 owns, the taker helps', 'Zz Ho Leaver', 'Zz Ho Taker', 'in_progress', 'Zz Ho Admin') returning task_id into t2;
  insert into tsk_tasks(scope_id, title, owner, helper, status, created_by) values (12, 'Zz 3 helps', 'Zz Ho Other', 'Zz Ho Leaver', 'waiting', 'Zz Ho Admin') returning task_id into t3;
  insert into tsk_tasks(scope_id, title, owner, helper, status, created_by) values (2, 'Zz 4 owns and helps', 'Zz Ho Leaver', 'Zz Ho Leaver', 'todo', 'Zz Ho Admin') returning task_id into t4;
  insert into tsk_tasks(scope_id, title, owner, helper, status, done_at, created_by) values (2, 'Zz 5 done', 'Zz Ho Leaver', 'Zz Ho Leaver', 'done', v_past, 'Zz Ho Admin') returning task_id into t5;
  insert into tsk_tasks(scope_id, title, owner, helper, status, archived, created_by) values (2, 'Zz 6 archived', 'Zz Ho Leaver', 'Zz Ho Leaver', 'todo', true, 'Zz Ho Admin') returning task_id into t6;
  insert into tsk_tasks(scope_id, title, owner, helper, status, sensitive, created_by) values (14, 'Zz 7 owns, backoffice, sensitive', 'Zz Ho Leaver', null, 'todo', true, 'Zz Ho Admin') returning task_id into t7;
  insert into tsk_tasks(scope_id, title, owner, helper, status, created_by) values (12, 'Zz 8 somebody else''s', 'Zz Ho Other', 'Zz Ho Taker', 'todo', 'Zz Ho Admin') returning task_id into t8;
  insert into tsk_tasks(scope_id, title, owner, helper, status, created_by) values (12, 'Zz 9 owns, another helps', 'Zz Ho Leaver', 'Zz Ho Other', 'todo', 'Zz Ho Admin') returning task_id into t9;
  insert into tsk_tasks(scope_id, title, owner, helper, status, created_by) values (2, 'Zz 10 of a person already off', 'Zz Ho Off', null, 'todo', 'Zz Ho Admin') returning task_id into t10;
  insert into tsk_tasks(scope_id, title, owner, helper, status, created_by) values (2, 'Zz 11 second owns, the taker helps', 'Zz Ho Second', 'Zz Ho Taker', 'todo', 'Zz Ho Admin') returning task_id into t11;
  insert into tsk_tasks(scope_id, title, owner, helper, status, created_by) values (2, 'Zz 12 second helps', 'Zz Ho Taker', 'Zz Ho Second', 'todo', 'Zz Ho Admin') returning task_id into t12;
  update tsk_tasks set updated_at = v_past where title like 'Zz %';
  insert into editor_sessions(token, display_name, expires_at) values ('zz-ho-token-1', 'Zz Ho Leaver', now() + interval '1 hour'), ('zz-ho-token-2', 'Zz Ho Leaver', now() + interval '1 hour'),
    ('zz-ho-token-3', 'Zz Ho Taker', now() + interval '1 hour');

  -- ---- the counts
  d := acc_tasks_of('Zz Ho Admin', v_leaver);
  assert d = '{"owns": 5, "helps": 2, "devices_kept": 0, "devices_gone": 0}'::jsonb, format('open tasks only; done and archived are not counted: %s', d);
  assert acc_tasks_of('Zz Ho Admin', v_plain) = '{"owns": 0, "helps": 0, "devices_kept": 0, "devices_gone": 0}'::jsonb and acc_tasks_of('Zz Ho Admin', v_off) = '{"owns": 1, "helps": 0, "devices_kept": 0, "devices_gone": 0}'::jsonb, 'nobody''s tasks, and those of a person already off';
  begin perform acc_tasks_of('Zz Ho Clerk', v_leaver); ok := false; exception when others then ok := sqlerrm = 'This account does not have access to the Access tool.'; end;
  assert ok, 'the counts are for the Access tool only';
  begin perform acc_tasks_of('Zz Ho Admin', gen_random_uuid()); ok := false; exception when others then ok := sqlerrm = 'That person was not found.'; end;
  assert ok, 'the counts: an unknown person';
  begin perform acc_tasks_of('Zz Ho Admin', null); ok := false; exception when others then ok := sqlerrm = 'That person was not found.'; end;
  assert ok, 'the counts: no person';
  -- with the person who would take them: how many of the owned tasks that person cannot see
  -- (the taker is on the floor only: the two backoffice tasks, one of them sensitive, are out of their sight)
  d := acc_tasks_of('Zz Ho Admin', v_leaver, v_taker);
  assert d = '{"owns": 5, "helps": 2, "cannot_see": 2, "devices_kept": 0, "devices_gone": 0}'::jsonb, format('the counts with a taker: %s', d);
  assert acc_tasks_of('Zz Ho Admin', v_leaver, v_other) = '{"owns": 5, "helps": 2, "cannot_see": 4, "devices_kept": 0, "devices_gone": 0}'::jsonb, 'a backoffice taker without the sensitive right sees one of the five';
  assert acc_tasks_of('Zz Ho Admin', v_leaver, null) = '{"owns": 5, "helps": 2, "devices_kept": 0, "devices_gone": 0}'::jsonb, 'no taker: no third count';
  assert acc_tasks_of('Zz Ho Admin', v_off, v_taker) = '{"owns": 1, "helps": 0, "cannot_see": 0, "devices_kept": 0, "devices_gone": 0}'::jsonb, 'the counts for a person already off, with a taker';
  begin perform acc_tasks_of('Zz Ho Admin', v_leaver, v_off); ok := false; exception when others then ok := sqlerrm = 'That person is switched off and cannot take tasks. Choose someone else.'; end;
  assert ok, 'the counts: the taker is switched off';
  begin perform acc_tasks_of('Zz Ho Admin', v_leaver, v_leaver); ok := false; exception when others then ok := sqlerrm = 'A person cannot take their own tasks. Choose someone else.'; end;
  assert ok, 'the counts: the taker is the person';
  begin perform acc_tasks_of('Zz Ho Admin', v_leaver, v_plain); ok := false; exception when others then ok := sqlerrm = 'That person does not use the task tracker. Choose someone else.'; end;
  assert ok, 'the counts: the taker has no Tasks right';
  begin perform acc_tasks_of('Zz Ho Admin', v_leaver, gen_random_uuid()); ok := false; exception when others then ok := sqlerrm = 'The person to take the tasks was not found.'; end;
  assert ok, 'the counts: the taker is unknown';

  -- ---- refused, and nothing changes
  v_logs := (select count(*) from tsk_log); v_acc := (select count(*) from acc_log);
  begin perform acc_switch_off('Zz Ho Clerk', v_leaver, v_taker); ok := false; exception when others then ok := sqlerrm = 'This account does not have access to the Access tool.'; end;
  assert ok, 'only the Access tool switches a person off';
  begin perform acc_switch_off('Zz Ho Admin', v_admin, v_taker); ok := false; exception when others then ok := sqlerrm = 'You cannot switch yourself off.'; end;
  assert ok, 'not yourself, as before';
  begin perform acc_switch_off('Zz Ho Admin', gen_random_uuid(), null); ok := false; exception when others then ok := sqlerrm = 'That person was not found.'; end;
  assert ok, 'an unknown person';
  begin perform acc_switch_off('Zz Ho Admin', v_leaver, v_off); ok := false; exception when others then ok := sqlerrm = 'That person is switched off and cannot take tasks. Choose someone else.'; end;
  assert ok, 'the taker is switched off';
  begin perform acc_switch_off('Zz Ho Admin', v_leaver, v_leaver); ok := false; exception when others then ok := sqlerrm = 'A person cannot take their own tasks. Choose someone else.'; end;
  assert ok, 'the taker is the person';
  begin perform acc_switch_off('Zz Ho Admin', v_leaver, v_plain); ok := false; exception when others then ok := sqlerrm = 'That person does not use the task tracker. Choose someone else.'; end;
  assert ok, 'the taker has no Tasks right';
  begin perform acc_switch_off('Zz Ho Admin', v_leaver, gen_random_uuid()); ok := false; exception when others then ok := sqlerrm = 'The person to take the tasks was not found.'; end;
  assert ok, 'the taker is unknown';
  assert (select active from board_users where id = v_leaver) and (select count(*) from editor_sessions where display_name = 'Zz Ho Leaver') = 2
     and (select count(*) from tsk_log) = v_logs and (select count(*) from acc_log) = v_acc
     and (select count(*) from tsk_tasks where title like 'Zz %' and updated_at = v_past) = 12 and acc_tasks_of('Zz Ho Admin', v_leaver) = '{"owns": 5, "helps": 2, "devices_kept": 0, "devices_gone": 0}'::jsonb,
         'a refused switch-off changes nothing';

  -- ---- with a taker
  d := acc_switch_off('Zz Ho Admin', v_leaver, v_taker);
  -- the taker is on the floor only: the three floor tasks are theirs, the two backoffice ones are left with no owner
  assert (d->>'moved')::int = 3 and (d->>'unassigned')::int = 2 and (d->>'helper_cleared')::int = 2 and (d->>'devices_kept')::int = 0 and (d->>'devices_gone')::int = 0 and (select count(*) from jsonb_object_keys(d)) = 6, format('the answer: %s', d - 'person');
  assert d->'person' = acc_person_json(v_leaver) and d->'person'->>'name' = 'Zz Ho Leaver' and not (d->'person'->>'active')::boolean, format('the person, as Access reads them, now off: %s', d->'person');
  assert not (select active from board_users where id = v_leaver), 'the person is switched off';
  assert (select count(*) from editor_sessions where display_name = 'Zz Ho Leaver') = 0 and (select count(*) from editor_sessions where display_name = 'Zz Ho Taker') = 1, 'their sessions end, nobody else''s';
  assert (select count(*) from acc_log) = v_acc + 1
     and (select actor || '/' || person || '/' || action || '/' || field || '/' || old_value || '/' || new_value from acc_log where person_id = v_leaver order by log_id desc limit 1)
         = 'Zz Ho Admin/Zz Ho Leaver/active/active/true/false', 'the Access log has its one line, as before';
  assert (select string_agg(coalesce(owner, '-') || '/' || coalesce(helper, '-'), ', ' order by title) from tsk_tasks where task_id in (t1, t2, t3, t4, t7, t9))
         = 'Zz Ho Taker/-, Zz Ho Taker/-, Zz Ho Other/-, Zz Ho Taker/-, -/-, -/Zz Ho Other',
         format('owners and helpers after: %s', (select string_agg(title || ': ' || coalesce(owner, '-') || '/' || coalesce(helper, '-'), ', ' order by title) from tsk_tasks where task_id in (t1, t2, t3, t4, t7, t9)));
  assert (select bool_and(updated_at = now()) from tsk_tasks where task_id in (t1, t2, t3, t4, t7, t9)), 'each changed task is dated now';
  -- the taker owns nothing they cannot see
  assert not exists (select 1 from tsk_tasks t join tsk_scopes s on s.scope_id = t.scope_id
                      where t.owner = 'Zz Ho Taker' and not tsk_can_see(tsk_me('Zz Ho Taker'), s.ribbon, t.sensitive)), 'the taker owns no task out of their sight';
  begin perform tsk_task('Zz Ho Taker', t7); ok := false; exception when others then ok := sqlerrm = 'That task was not found.'; end;
  assert ok, 'the sensitive backoffice task is still closed to the taker';
  -- done, archived and other people's tasks are as they were
  assert (select count(*) from tsk_tasks where task_id in (t5, t6) and owner = 'Zz Ho Leaver' and helper = 'Zz Ho Leaver' and updated_at = v_past) = 2, 'done and archived tasks keep the name';
  assert (select owner = 'Zz Ho Other' and helper = 'Zz Ho Taker' and updated_at = v_past from tsk_tasks where task_id = t8), 'a task the taker helps on, owned by somebody else, is not touched';
  assert (select count(*) from tsk_tasks where task_id in (t10, t11, t12) and updated_at = v_past) = 3, 'nor are the others';
  -- the history: one line per changed task, shaped as tsk_save writes it
  assert (select count(*) from tsk_log) = v_logs + 6 and (select count(*) from tsk_log where task_id in (t5, t6, t8, t10, t11, t12)) = 0, 'six tasks changed, six lines';
  assert (select bool_and(action = 'changed' and actor = 'Zz Ho Admin') and count(*) = 6 and count(distinct task_id) = 6 from tsk_log where task_id in (t1, t2, t3, t4, t7, t9)), 'each line is "changed", in the actor''s name';
  assert (select payload from tsk_log where task_id = t1) = '{"changed": ["owner"]}'::jsonb and (select payload from tsk_log where task_id = t7) = '{"changed": ["owner"]}'::jsonb
     and (select payload from tsk_log where task_id = t9) = '{"changed": ["owner"]}'::jsonb and (select payload from tsk_log where task_id = t3) = '{"changed": ["helper"]}'::jsonb
     and (select payload from tsk_log where task_id = t2) = '{"changed": ["owner", "helper"]}'::jsonb and (select payload from tsk_log where task_id = t4) = '{"changed": ["owner", "helper"]}'::jsonb,
         format('what changed: %s', (select jsonb_agg(payload) from tsk_log where task_id in (t1, t2, t3, t4, t7, t9)));
  -- the same shape as a change of owner through the tracker
  update board_users set can_manage_tasks = true where id = v_taker;
  perform tsk_save('Zz Ho Taker', jsonb_build_object('task_id', t12, 'owner', 'Zz Ho Second'));
  assert (select jsonb_build_object('action', action, 'payload', payload) from tsk_log where task_id = t12)
       = (select jsonb_build_object('action', action, 'payload', payload) from tsk_log where task_id = t1), 'tsk_save writes the same line for a new owner';
  perform tsk_save('Zz Ho Taker', jsonb_build_object('task_id', t12, 'owner', 'Zz Ho Taker'));
  delete from tsk_log where task_id = t12;
  update board_users set can_manage_tasks = false where id = v_taker;
  -- the tracker shows it
  x := tsk_task('Zz Ho Taker', t1);
  assert x->>'owner' = 'Zz Ho Taker' and x->'history'->0->>'action' = 'changed' and x->'history'->0->>'actor' = 'Zz Ho Admin' and x->'history'->0->'what' = '{"changed": ["owner"]}'::jsonb,
         format('the task''s history in the tracker: %s', x->'history');
  assert acc_tasks_of('Zz Ho Admin', v_leaver) = '{"owns": 0, "helps": 0, "devices_kept": 0, "devices_gone": 0}'::jsonb, 'nothing open is left in their name';
  -- the tracker refuses to give a task back to a person who is off
  update board_users set can_manage_tasks = true where id = v_taker;
  begin perform tsk_save('Zz Ho Taker', jsonb_build_object('task_id', t1, 'owner', 'Zz Ho Leaver')); ok := false; exception when others then ok := sqlerrm like '%does not use this part of the tracker%'; end;
  assert ok, 'a switched-off person cannot be made owner again';
  update board_users set can_manage_tasks = false where id = v_taker;

  -- ---- switched on again: the tasks do not move back
  d := acc_save_person('Zz Ho Admin', jsonb_build_object('person_id', v_leaver, 'active', true));
  assert (d->>'active')::boolean and (select owner from tsk_tasks where task_id = t1) = 'Zz Ho Taker' and acc_tasks_of('Zz Ho Admin', v_leaver) = '{"owns": 0, "helps": 0, "devices_kept": 0, "devices_gone": 0}'::jsonb, 'switching on moves nothing back';

  -- ---- with nobody to take them: the tasks are left with no owner
  v_logs := (select count(*) from tsk_log);
  d := acc_switch_off('Zz Ho Admin', v_second);
  assert (d->>'moved')::int = 0 and (d->>'unassigned')::int = 1 and (d->>'helper_cleared')::int = 1 and not (d->'person'->>'active')::boolean, format('no taker: %s', d - 'person');
  assert (select owner is null and helper = 'Zz Ho Taker' and updated_at = now() from tsk_tasks where task_id = t11), 'the task has no owner; its helper stays';
  assert (select owner = 'Zz Ho Taker' and helper is null from tsk_tasks where task_id = t12), 'and they no longer help';
  assert (select count(*) from tsk_log) = v_logs + 2 and (select payload from tsk_log where task_id = t11) = '{"changed": ["owner"]}'::jsonb
     and (select payload from tsk_log where task_id = t12) = '{"changed": ["helper"]}'::jsonb, 'two lines';
  assert exists (select 1 from jsonb_array_elements(tsk_snapshot('Zz Ho Taker')->'tasks') z where (z->>'task_id')::uuid = t11 and z->>'owner' is null), 'an unowned task is still in the lists';

  -- ---- a person with no open tasks: switched off as before
  v_logs := (select count(*) from tsk_log);
  d := acc_switch_off('Zz Ho Admin', v_plain, v_taker);
  assert (d->>'moved')::int = 0 and (d->>'unassigned')::int = 0 and (d->>'helper_cleared')::int = 0 and not (d->'person'->>'active')::boolean and (select count(*) from tsk_log) = v_logs, format('nothing to move: %s', d - 'person');

  -- ---- a person already off: their leftover tasks are handed over, and the Access log gets no new line
  v_acc := (select count(*) from acc_log);
  d := acc_switch_off('Zz Ho Admin', v_off, v_taker);
  assert (d->>'moved')::int = 1 and (select owner from tsk_tasks where task_id = t10) = 'Zz Ho Taker' and not (d->'person'->>'active')::boolean
     and (select count(*) from acc_log) = v_acc, format('already off: %s', d - 'person');
  d := acc_switch_off('Zz Ho Admin', v_off, v_taker);
  assert (d->>'moved')::int = 0 and (d->>'unassigned')::int = 0 and (d->>'helper_cleared')::int = 0, 'a second time moves nothing';
  -- the known race: a save that was in flight during the switch-off leaves a task in the name of a person now off.
  -- The counts still see it, and the hand-over run again moves it.
  update tsk_tasks set owner = 'Zz Ho Leaver', updated_at = v_past where task_id = t1;
  update tsk_tasks set owner = 'Zz Ho Other', helper = 'Zz Ho Leaver', updated_at = v_past where task_id = t7;
  update board_users set active = false where id = v_leaver;
  delete from tsk_log where task_id in (t1, t7);
  v_acc := (select count(*) from acc_log);
  assert acc_tasks_of('Zz Ho Admin', v_leaver) = '{"owns": 1, "helps": 1, "devices_kept": 0, "devices_gone": 0}'::jsonb
     and acc_tasks_of('Zz Ho Admin', v_leaver, v_taker) = '{"owns": 1, "helps": 1, "cannot_see": 0, "devices_kept": 0, "devices_gone": 0}'::jsonb, 'a person already off: what is left in their name is counted';
  d := acc_switch_off('Zz Ho Admin', v_leaver, v_taker);
  assert (d->>'moved')::int = 1 and (d->>'unassigned')::int = 0 and (d->>'helper_cleared')::int = 1 and not (d->'person'->>'active')::boolean
     and (select owner from tsk_tasks where task_id = t1) = 'Zz Ho Taker' and (select owner = 'Zz Ho Other' and helper is null from tsk_tasks where task_id = t7)
     and (select count(*) from acc_log) = v_acc and (select count(*) from tsk_log where task_id in (t1, t7) and action = 'changed' and actor = 'Zz Ho Admin') = 2
     and acc_tasks_of('Zz Ho Admin', v_leaver) = '{"owns": 0, "helps": 0, "devices_kept": 0, "devices_gone": 0}'::jsonb, format('the hand-over again for a person already off: %s', d - 'person');
  update tsk_tasks set owner = 'Zz Ho Leaver', helper = null where task_id = t7;   -- as it was, for the parts below

  -- ---- whose task it is: the name with spaces trimmed and capitals ignored, and nothing else
  -- (Zz Ho Clerk has both ribbons and not the sensitive right)
  insert into board_users(name, signin_hash, active, can_use_floor_tasks, can_use_backoffice_tasks, can_view_sensitive) values ('Zz Ho Vara', 'zz-ho-10', true, true, true, true);
  select id into v_vara from board_users where name = 'Zz Ho Vara';
  select id into v_clerk from board_users where name = 'Zz Ho Clerk';
  insert into tsk_tasks(scope_id, title, owner, helper, created_by) values (2, 'Zz w1 small letters, the taker helps', 'zz ho vara', 'ZZ HO CLERK ', 'Zz Ho Admin') returning task_id into w1;
  insert into tsk_tasks(scope_id, title, owner, helper, sensitive, created_by) values (14, 'Zz w2 a space after, sensitive', 'Zz Ho Vara ', null, true, 'Zz Ho Admin') returning task_id into w2;
  insert into tsk_tasks(scope_id, title, owner, helper, created_by) values (12, 'Zz w3 helps, capitals', null, '  ZZ HO VARA', 'Zz Ho Admin') returning task_id into w3;
  insert into tsk_tasks(scope_id, title, owner, helper, created_by) values (12, 'Zz w4 two names', 'Zz Ho Vara, Zz Ho Other', 'Zz Ho Vara, Zz Ho Other', 'Zz Ho Admin') returning task_id into w4;
  insert into tsk_tasks(scope_id, title, owner, helper, created_by) values (2, 'Zz w5 a longer name', 'Zz Ho Vara Jr', 'Zz Ho Vara Jr', 'Zz Ho Admin') returning task_id into w5;
  update tsk_tasks set updated_at = v_past where task_id in (w1, w2, w3, w4, w5);
  d := acc_tasks_of('Zz Ho Admin', v_vara, v_clerk);
  assert d = '{"owns": 2, "helps": 1, "cannot_see": 1, "devices_kept": 0, "devices_gone": 0}'::jsonb, format('capitals and outer spaces match; two names and a longer name do not: %s', d);
  -- the sensitive task is counted for an actor who has no Tasks right at all: a number only
  assert (select not can_view_sensitive and not can_use_backoffice_tasks from board_users where id = v_admin), 'fixture: the actor does not see sensitive tasks';
  v_logs := (select count(*) from tsk_log);
  d := acc_switch_off('Zz Ho Admin', v_vara, v_clerk);
  assert (d->>'moved')::int = 1 and (d->>'unassigned')::int = 1 and (d->>'helper_cleared')::int = 1, format('name variants handed over: %s', d - 'person');
  assert (select owner = 'Zz Ho Clerk' and helper is null from tsk_tasks where task_id = w1), 'small letters: moved, under the taker''s name as Access spells it; the taker no longer helps on their own task';
  assert (select owner is null and helper is null from tsk_tasks where task_id = w2), 'a sensitive backoffice task the taker cannot see is left with no owner';
  assert (select owner is null and helper is null from tsk_tasks where task_id = w3), 'capitals and spaces before: the helper is cleared';
  assert (select count(*) from tsk_tasks where task_id in (w4, w5) and owner like 'Zz Ho Vara_%' and helper = owner and updated_at = v_past) = 2, 'two names in one field, and a longer name, are nobody''s here: not touched';
  assert (select count(*) from tsk_log) = v_logs + 3 and (select payload from tsk_log where task_id = w1) = '{"changed": ["owner", "helper"]}'::jsonb
     and (select payload from tsk_log where task_id = w2) = '{"changed": ["owner"]}'::jsonb and (select payload from tsk_log where task_id = w3) = '{"changed": ["helper"]}'::jsonb, 'three lines';
  begin perform tsk_task('Zz Ho Clerk', w2); ok := false; exception when others then ok := sqlerrm = 'That task was not found.'; end;
  assert ok and tsk_task('Zz Ho Clerk', w1)->>'owner' = 'Zz Ho Clerk', 'the taker opens what they were given, and not the sensitive one';

  -- ---- all or nothing: if the switch-off itself fails, no task has moved
  -- (a trigger made for this test refuses the change; it is rolled back with the rest)
  create function pg_temp.zz_ho_refuse() returns trigger language plpgsql as $f$ begin raise exception 'Zz refused for the test.'; end $f$;
  create trigger zz_ho_refuse before update of active on board_users for each row when (old.name = 'Zz Ho Other') execute function pg_temp.zz_ho_refuse();
  v_logs := (select count(*) from tsk_log); v_acc := (select count(*) from acc_log);
  assert acc_tasks_of('Zz Ho Admin', v_other) = '{"owns": 2, "helps": 1, "devices_kept": 0, "devices_gone": 0}'::jsonb, format('fixture: the tasks of Zz Ho Other: %s', acc_tasks_of('Zz Ho Admin', v_other));
  begin perform acc_switch_off('Zz Ho Admin', v_other, v_taker); ok := false; exception when others then ok := sqlerrm = 'Zz refused for the test.'; end;
  assert ok, 'the switch-off fails';
  assert (select active from board_users where id = v_other) and acc_tasks_of('Zz Ho Admin', v_other) = '{"owns": 2, "helps": 1, "devices_kept": 0, "devices_gone": 0}'::jsonb
     and (select count(*) from tsk_log) = v_logs and (select count(*) from acc_log) = v_acc, 'and their tasks are still theirs';
  drop trigger zz_ho_refuse on board_users;

  -- ---- the last administrator: the database's own guard stops the switch-off, and no task has moved
  -- Between the check of the actor and the switch-off, every other administrator loses the right (here a trigger made
  -- for this test does it; in life, another session). The guard board_users_keep_last_admin then refuses.
  insert into board_users(name, signin_hash, active, can_manage_access) values ('Zz Ho Admin Two', 'zz-ho-9', true, true);
  select id into v_two from board_users where name = 'Zz Ho Admin Two';
  update tsk_tasks set owner = 'Zz Ho Admin Two', helper = null, updated_at = v_past where task_id = t2;
  update tsk_tasks set helper = 'Zz Ho Admin Two', updated_at = v_past where task_id = t8;
  create function pg_temp.zz_ho_alone() returns trigger language plpgsql as $f$
    begin update board_users set can_manage_access = false where can_manage_access and id <> old.id; return new; end $f$;
  create trigger zz_ho_alone before update of active on board_users for each row when (old.name = 'Zz Ho Admin Two') execute function pg_temp.zz_ho_alone();
  v_logs := (select count(*) from tsk_log); v_acc := (select count(*) from acc_log); n := (select count(*) from board_users where active and can_manage_access);
  assert acc_tasks_of('Zz Ho Admin', v_two, v_taker) = '{"owns": 1, "helps": 1, "cannot_see": 0, "devices_kept": 0, "devices_gone": 0}'::jsonb, 'fixture: the tasks of Zz Ho Admin Two';
  begin perform acc_switch_off('Zz Ho Admin', v_two, v_taker); ok := false; exception when others then ok := sqlerrm = 'This is the last administrator. Give the right to someone else first.'; v_t := sqlerrm; end;
  assert ok, format('the last administrator is not switched off: %s', v_t);
  assert (select active and can_manage_access from board_users where id = v_two) and (select count(*) from board_users where active and can_manage_access) = n
     and acc_tasks_of('Zz Ho Admin', v_two) = '{"owns": 1, "helps": 1, "devices_kept": 0, "devices_gone": 0}'::jsonb
     and (select owner = 'Zz Ho Admin Two' and updated_at = v_past from tsk_tasks where task_id = t2) and (select helper = 'Zz Ho Admin Two' and updated_at = v_past from tsk_tasks where task_id = t8)
     and (select count(*) from tsk_log) = v_logs and (select count(*) from acc_log) = v_acc, 'and the whole hand-over is undone: no task moved, no line written';
  drop trigger zz_ho_alone on board_users;

  -- ---- one administrator switches another off: the same hand-over
  update tsk_tasks set owner = 'Zz Ho Admin' where task_id = t1;
  d := acc_switch_off('Zz Ho Admin Two', v_admin, v_taker);
  assert (d->>'moved')::int = 1 and (select owner from tsk_tasks where task_id = t1) = 'Zz Ho Taker' and not (select active from board_users where id = v_admin),
         format('an administrator hands over like anybody else: %s', d - 'person');

  raise notice 'tsk_t3 ok';
end $$;
rollback;

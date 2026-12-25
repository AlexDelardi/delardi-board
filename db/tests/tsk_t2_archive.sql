-- Tasks, wave 3, slice 2 (20261218_tsk_w3_2_archive_handover.sql): the archive list, and the inbox removed.
-- Invented fixtures only (people "Zz Arc …"). The main block is rolled back. The last part runs the rollback file for
-- real, reads the functions, and applies the migration again, so the database ends as it began.
-- The hand-over on switch-off is in tsk_t3_handover.sql.
begin;
do $$
declare
  d jsonb; x jsonb; ok boolean; v_t text; i int;
  v_f1 uuid; v_b1 uuid; v_s1 uuid; v_f2 uuid; v_f3 uuid; v_x1 uuid; v_id uuid;
  f constant text[] := array['tsk_archived(text)', 'acc_tasks_of(text,uuid,uuid)', 'acc_switch_off(text,uuid,uuid)', 'tsk_me(text)', 'tsk_snapshot(text)'];
begin
  -- ---- the rights
  foreach v_t in array f loop
    assert not has_function_privilege('anon', 'public.' || v_t, 'execute') and not has_function_privilege('authenticated', 'public.' || v_t, 'execute')
       and not has_function_privilege('public', 'public.' || v_t, 'execute') and has_function_privilege('service_role', 'public.' || v_t, 'execute'),
           format('%s is for service_role only', v_t);
    assert (select prosecdef and proconfig = array['search_path=public, pg_temp'] from pg_proc where oid = ('public.' || v_t)::regprocedure),
           format('%s runs as its owner, with a fixed search path', v_t);
  end loop;
  assert (select count(*) from lock_open_objects()) = 0, format('nothing open to the outside roles: %s', (select jsonb_agg(to_jsonb(o)) from lock_open_objects() o));

  -- ---- fixtures
  delete from tsk_tasks;   -- the list and its total are counted whole; rolled back with the rest
  insert into board_users(name, signin_hash, active, can_use_floor_tasks, can_use_backoffice_tasks, can_manage_tasks, can_view_sensitive, can_view_email_suggestions) values
    ('Zz Arc Boss', 'zz-arc-1', true, true,  true,  true,  true,  true),
    ('Zz Arc Lead', 'zz-arc-2', true, true,  false, true,  false, false),
    ('Zz Arc Back', 'zz-arc-3', true, false, true,  true,  false, true),
    ('Zz Arc Rep',  'zz-arc-4', true, true,  false, false, false, false),
    ('Zz Arc None', 'zz-arc-5', true, false, false, true,  true,  true);
  v_f1 := (tsk_save('Zz Arc Lead', '{"scope_id": 2,  "title": "Zz floor one", "checklist": [{"body": "Zz step"}]}')->>'task_id')::uuid;
  v_b1 := (tsk_save('Zz Arc Boss', '{"scope_id": 12, "title": "Zz back one"}')->>'task_id')::uuid;
  v_s1 := (tsk_save('Zz Arc Boss', '{"scope_id": 14, "title": "Zz back secret", "sensitive": true}')->>'task_id')::uuid;
  v_f2 := (tsk_save('Zz Arc Rep',  '{"scope_id": 1,  "title": "Zz floor two"}')->>'task_id')::uuid;
  v_f3 := (tsk_save('Zz Arc Rep',  '{"scope_id": 1,  "title": "Zz floor live"}')->>'task_id')::uuid;
  v_x1 := (tsk_save('Zz Arc Rep',  '{"scope_id": 3,  "title": "Zz floor no history"}')->>'task_id')::uuid;

  -- nothing archived yet
  d := tsk_archived('Zz Arc Boss');
  assert d = '{"tasks": [], "total": 0}'::jsonb, format('an empty archive: %s', d);

  perform tsk_archive('Zz Arc Lead', v_f1, true);
  perform tsk_archive('Zz Arc Boss', v_b1, true);
  perform tsk_archive('Zz Arc Boss', v_s1, true);
  perform tsk_archive('Zz Arc Lead', v_f2, true);    -- archived, restored, archived again by somebody else
  perform tsk_archive('Zz Arc Lead', v_f2, false);
  perform tsk_archive('Zz Arc Boss', v_f2, true);
  update tsk_tasks set archived = true where task_id = v_x1;   -- archived with no line in its history
  -- one transaction gives every line the same time: spread them out, as real archives are
  update tsk_log set at = now() - interval '3 days' where task_id = v_f1 and action = 'archived';
  update tsk_log set at = now() - interval '2 days' where task_id = v_b1 and action = 'archived';
  update tsk_log set at = now() - interval '1 day'  where task_id = v_s1 and action = 'archived';
  update tsk_log set at = now() - interval '5 days' where task_id = v_f2 and action = 'archived' and actor = 'Zz Arc Lead';
  update tsk_log set at = now() - interval '4 days' where task_id = v_f2 and action = 'restored';
  update tsk_log set at = now() - interval '1 hour' where task_id = v_f2 and action = 'archived' and actor = 'Zz Arc Boss';

  -- ---- who may read it
  begin perform tsk_archived('Zz Arc Rep'); ok := false; exception when others then ok := sqlerrm = 'Only a manager can see the archive.'; end;
  assert ok, 'without the manage right: refused';
  foreach v_t in array array['Zz Arc None', 'Nobody'] loop
    begin perform tsk_archived(v_t); ok := false; exception when others then ok := sqlerrm like '%does not have access to the task tracker%'; end;
    assert ok, format('no ribbon or unknown: refused (%s)', v_t);
  end loop;

  -- ---- what each manager sees
  d := tsk_archived('Zz Arc Boss');
  assert (d->>'total')::int = 5 and (select string_agg(z->>'title', ',' order by o) from jsonb_array_elements(d->'tasks') with ordinality q(z, o))
         = 'Zz floor two,Zz back secret,Zz back one,Zz floor one,Zz floor no history', format('both ribbons and sensitive, newest archive first: %s', d);
  x := d->'tasks'->0;
  assert x->>'archived_by' = 'Zz Arc Boss' and (x->>'archived_at')::timestamptz = (select max(at) from tsk_log where task_id = v_f2 and action = 'archived')
     and (x->>'archived')::boolean and x->>'ribbon' = 'floor' and x->>'owner' = 'Zz Arc Rep' and x ? 'checklist' and x ? 'scope_id' and x ? 'updated_at',
         format('a task as the page reads it, with the latest archive: %s', x);
  x := d->'tasks'->3;
  assert x->>'archived_by' = 'Zz Arc Lead' and jsonb_array_length(x->'checklist') = 1, format('who archived it: %s', x);
  x := d->'tasks'->4;
  assert x ? 'archived_by' and x ? 'archived_at' and x->>'archived_by' is null and x->>'archived_at' is null, format('no history line: the keys are there, empty, and it comes last: %s', x);
  d := tsk_archived('Zz Arc Lead');
  assert (d->>'total')::int = 3 and (select string_agg(z->>'title', ',' order by o) from jsonb_array_elements(d->'tasks') with ordinality q(z, o))
         = 'Zz floor two,Zz floor one,Zz floor no history', format('the floor only: %s', d);
  d := tsk_archived('Zz Arc Back');
  assert (d->>'total')::int = 1 and d->'tasks'->0->>'title' = 'Zz back one', format('backoffice without the sensitive right: no sensitive task, and it is not counted: %s', d);
  assert not exists (select 1 from jsonb_array_elements(tsk_snapshot('Zz Arc Boss')->'tasks') z where (z->>'archived')::boolean), 'the lists still leave archived tasks out';

  -- ---- restore: the task leaves the archive
  perform tsk_archive('Zz Arc Lead', v_f1, false);
  d := tsk_archived('Zz Arc Lead');
  assert (d->>'total')::int = 2 and not exists (select 1 from jsonb_array_elements(d->'tasks') z where (z->>'task_id')::uuid = v_f1), 'restored: gone from the archive';
  assert exists (select 1 from jsonb_array_elements(tsk_snapshot('Zz Arc Lead')->'tasks') z where (z->>'task_id')::uuid = v_f1), 'and back in the lists';

  -- ---- at most 200, with the full count
  for i in 1..203 loop
    insert into tsk_tasks(scope_id, title, owner, archived, created_by) values (2, 'Zz many ' || i, 'Zz Arc Rep', true, 'Zz Arc Rep') returning task_id into v_id;
    insert into tsk_log(task_id, action, actor, at) values (v_id, 'archived', 'Zz Arc Lead', now() - interval '10 days' - make_interval(mins => i));
  end loop;
  d := tsk_archived('Zz Arc Lead');
  assert (d->>'total')::int = 205 and jsonb_array_length(d->'tasks') = 200, format('200 given, 205 counted: %s given, %s counted', jsonb_array_length(d->'tasks'), d->>'total');
  assert d->'tasks'->0->>'title' = 'Zz floor two' and d->'tasks'->1->>'title' = 'Zz many 1' and d->'tasks'->199->>'title' = 'Zz many 199',
         format('the newest 200: first %s, then %s, last %s', d->'tasks'->0->>'title', d->'tasks'->1->>'title', d->'tasks'->199->>'title');
  assert (tsk_archived('Zz Arc Back')->>'total')::int = 1, 'the count is of what this person may see';

  -- ---- the inbox is gone
  update suggestions set state = 'dismissed' where state = 'pending';
  insert into pillars(id, slug, name, sort_order, accent) values (1, 'marketing', 'Marketing', 1, '#000') on conflict do nothing;
  insert into suggestions(kind, pillar_id, title, note, source_meeting, state, channel) values ('new', 1, 'Zz idea', 'Zz note', 'Zz call', 'pending', 'zoom');
  foreach v_t in array array['Zz Arc Boss', 'Zz Arc Back', 'Zz Arc Rep'] loop
    d := tsk_snapshot(v_t);
    assert d->'me'->'inbox' = 'false'::jsonb and d->'inbox' = '0'::jsonb and tsk_me(v_t)->'inbox' = 'false'::jsonb,
           format('%s: the inbox key stays, false, and counts nothing: %s / %s', v_t, d->'me', d->'inbox');
  end loop;
  assert (select count(*) from suggestions where state = 'pending') = 1, 'the suggestion itself is not touched';
  assert to_regprocedure('public.tsk_inbox(text)') is null and to_regprocedure('public.tsk_inbox_decide(text,uuid,boolean,smallint)') is null
     and to_regprocedure('public.tsk_suggestion_visible(uuid,jsonb)') is null, 'the three inbox functions are dropped';
  assert not exists (select 1 from pg_proc p where p.pronamespace = 'public'::regnamespace and p.prosrc ~ 'tsk_inbox|tsk_suggestion_visible'),
         format('nothing in the database calls them: %s', (select string_agg(p.proname, ', ') from pg_proc p where p.pronamespace = 'public'::regnamespace and p.prosrc ~ 'tsk_inbox|tsk_suggestion_visible'));
  assert to_regclass('public.suggestions') is not null and to_regclass('public.topics') is not null, 'the Board''s tables stay';
end $$;
rollback;

-- ---- applying the migration a second time changes nothing
-- Wave 5, slice 5.3b step 5 (20261230_acc_w5_03b5_tasks_list.sql) changed acc_tasks_of and acc_switch_off again (the
-- task owner by its person link). Its rollback file runs first (it commits), so that what follows is about this
-- migration's own texts; 5.3b5's migration runs again at the very end, and the six functions must then be the ones
-- the repository builds (the tests after this one read them). Wave 6, slice 6.6
-- (20270109_tsk_w6_01_sensitive_owner.sql) changed tsk_snapshot and tsk_save after that: it is undone before 5.3b5 and
-- applied again after it, in the same way.
\set QUIET on
set client_min_messages = warning;
\set w6_body `db/dev/make_paste.sh --body "$(ls db/migrations/20270109_tsk_w6_01_sensitive_owner.sql db/migrations/archive/20270109_tsk_w6_01_sensitive_owner.sql 2>/dev/null | head -1)" | sed -E '/^(begin|commit);[[:space:]]*$/d'`
\set b5_body `db/dev/make_paste.sh --body "$(ls db/migrations/20261230_acc_w5_03b5_tasks_list.sql db/migrations/archive/20261230_acc_w5_03b5_tasks_list.sql 2>/dev/null | head -1)" | sed -E '/^(begin|commit);[[:space:]]*$/d'`
select string_agg(p.proname || ' ' || md5(p.prosrc) || ' ' || length(p.prosrc), ', ' order by p.proname) as fn_built from pg_proc p
 where p.pronamespace = 'public'::regnamespace and p.proname in ('tsk_me', 'tsk_snapshot', 'tsk_archived', 'acc_tasks_of', 'acc_switch_off', 'tsk_save') \gset
\i db/rollback/tsk_w6_01_sensitive_owner_rollback.sql
\i db/rollback/acc_w5_03b5_tasks_list_rollback.sql
select string_agg(p.proname || ' ' || md5(p.prosrc) || ' ' || length(p.prosrc), ', ' order by p.proname) as fn_1 from pg_proc p
 where p.pronamespace = 'public'::regnamespace and p.proname in ('tsk_me', 'tsk_snapshot', 'tsk_archived', 'acc_tasks_of', 'acc_switch_off') \gset
begin;
\i db/migrations/archive/20261218_tsk_w3_2_archive_handover.sql
commit;
select string_agg(p.proname || ' ' || md5(p.prosrc) || ' ' || length(p.prosrc), ', ' order by p.proname) = :'fn_1' as fn_twice from pg_proc p
 where p.pronamespace = 'public'::regnamespace and p.proname in ('tsk_me', 'tsk_snapshot', 'tsk_archived', 'acc_tasks_of', 'acc_switch_off') \gset

-- ---- the rollback file restores the five old functions byte for byte and drops the three new ones. It commits, so it
-- runs outside the block above; the migration is then applied again.
\i db/rollback/tsk_w3_2_archive_handover_rollback.sql
select string_agg(p.proname || ' ' || md5(p.prosrc) || ' ' || length(p.prosrc), ', ' order by p.proname) as rb_fn from pg_proc p
 where p.pronamespace = 'public'::regnamespace and p.proname in ('tsk_me', 'tsk_snapshot', 'tsk_inbox', 'tsk_inbox_decide', 'tsk_suggestion_visible') \gset
select (select count(*) from lock_open_objects()) as rb_open,
       (select count(*) from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname in ('tsk_archived', 'acc_tasks_of', 'acc_switch_off')) as rb_new,
       (select bool_and(p.prosecdef and p.proconfig = array['search_path=public, pg_temp'] and has_function_privilege('service_role', p.oid, 'execute')
                        and not has_function_privilege('anon', p.oid, 'execute') and not has_function_privilege('authenticated', p.oid, 'execute')
                        and not has_function_privilege('public', p.oid, 'execute'))
          from pg_proc p where p.pronamespace = 'public'::regnamespace
           and p.proname in ('tsk_me', 'tsk_snapshot', 'tsk_inbox', 'tsk_inbox_decide', 'tsk_suggestion_visible')) as rb_closed,
       (select string_agg(p.proname || ' ' || p.provolatile::text, ', ' order by p.proname) from pg_proc p where p.pronamespace = 'public'::regnamespace
           and p.proname in ('tsk_me', 'tsk_snapshot', 'tsk_inbox', 'tsk_inbox_decide', 'tsk_suggestion_visible')) as rb_kind \gset
begin;
\i db/migrations/archive/20261218_tsk_w3_2_archive_handover.sql
commit;
select string_agg(p.proname || ' ' || md5(p.prosrc) || ' ' || length(p.prosrc), ', ' order by p.proname) = :'fn_1' as fn_again from pg_proc p
 where p.pronamespace = 'public'::regnamespace and p.proname in ('tsk_me', 'tsk_snapshot', 'tsk_archived', 'acc_tasks_of', 'acc_switch_off') \gset
select (select count(*) from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname in ('tsk_inbox', 'tsk_inbox_decide', 'tsk_suggestion_visible')) as again_old,
       (select count(*) from lock_open_objects()) as again_open \gset
-- 5.3b5 again on top, then 6.6: the functions the repository builds
begin;
:b5_body
;
commit;
begin;
:w6_body
;
commit;
select string_agg(p.proname || ' ' || md5(p.prosrc) || ' ' || length(p.prosrc), ', ' order by p.proname) = :'fn_built' as fn_b5 from pg_proc p
 where p.pronamespace = 'public'::regnamespace and p.proname in ('tsk_me', 'tsk_snapshot', 'tsk_archived', 'acc_tasks_of', 'acc_switch_off', 'tsk_save') \gset
-- the values are those of the functions as they were before this migration (the local database's, built from the
-- migrations before this one; compare them with production's before applying, with \r stripped)
select case when :'rb_fn' = 'tsk_inbox 41ed3af98235db814e7e6185eb8172b2 878, tsk_inbox_decide 936121e9107aea0e367fb1d18d8eea5e 2862, '
                         || 'tsk_me 3db2784c96b6516f566928dc73d00fea 699, tsk_snapshot 0a5724de9025e13817e215f62e730cb7 1259, '
                         || 'tsk_suggestion_visible c871f39c3f864e6ba236d90a198dee0a 256'
             and :rb_open = 0 and :rb_new = 0 and :'rb_closed' = 't'
             and :'rb_kind' = 'tsk_inbox s, tsk_inbox_decide v, tsk_me s, tsk_snapshot s, tsk_suggestion_visible s'
             and :'fn_twice' = 't' and :'fn_again' = 't' and :again_old = 0 and :again_open = 0 and :'fn_b5' = 't'
            then 'tsk_t2 ok'
            else 'tsk_t2 FAILED: rollback gave ' || :'rb_fn' || '; open ' || :rb_open::text || ', new functions left ' || :rb_new::text
                 || ', closed ' || :'rb_closed' || ', kinds ' || :'rb_kind' || '; migration run twice the same ' || :'fn_twice'
                 || ', applied again the same ' || :'fn_again' || ', old functions left ' || :again_old::text || ', open ' || :again_open::text
                 || ', 5.3b5 and 6.6 again the built functions ' || :'fn_b5' end as result;

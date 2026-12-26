-- Tasks, wave 6, slice 6.7 (20270121_tsk_w6_02_helper_crm_requests.sql): "With" follows the rule of the owner. A sensitive task does
-- not name somebody beside the owner who cannot see sensitive tasks (the owner of the shop, 25 Dec 2026).
--   1. tsk_save refuses it when the save changes "With" or the mark: naming, marking, both at once, a new task. Nobody there, and a task
--      that already stood that way (its other fields, its owner), are fine;
--   2. the name is text, not a link: whom it means is asked as acc_switch_off asks it (capitals and spaces at the ends do not count),
--      and a name that is nobody here cannot see the task either;
--   3. the owner is looked at first, with the sentence of before; the person under "With" has a sentence of their own;
--   4. the other ways a task changes hands: a person switched off, the Weekly Board's topics, the Archive;
--   5. the row is looked at under the lock: two saves at the same moment (real second sessions, dblink);
--   6. the rollback twice and the migration twice, for everything in the step (the Cockpit, the CRM's note and the tool table too): the
--      texts of before and of now, no task touched, no other word in the tool table.
-- The sessions need committed rows, so the test runs in a scratch copy of the local test database (zz_tsk_t7), which is dropped at the
-- end. That every other answer is the same as before: db/tests/tsk_t8_same_answers.sql. The Cockpit's part: crm_t1_cockpit.sql; the
-- note's: crm_t6_note_merged.sql.
-- Invented people only ("Zz Sh ..."): Boss manages and sees, Anna and Olga see, Clara manages and does not see, Boris does not see, Dina
-- has the right to see but no Backoffice, Gus is on the floor, Fay has no Tasks at all, Emil saw and is switched off.
\set QUIET on
set client_min_messages = warning;
\set home :DBNAME
\set migration_body `db/dev/make_paste.sh --body "$(ls db/migrations/20270121_tsk_w6_02_helper_crm_requests.sql db/migrations/archive/20270121_tsk_w6_02_helper_crm_requests.sql 2>/dev/null | head -1)" 2>/dev/null`
\set rollback_body `cat db/rollback/tsk_w6_02_helper_crm_requests_rollback.sql`
\c template1
set client_min_messages = warning;
drop database if exists zz_tsk_t7 with (force);
create database zz_tsk_t7 template :"home";
\c zz_tsk_t7
set client_min_messages = warning;
create extension if not exists dblink;

-- ---------------------------------------------------------------- fixtures and helpers
insert into board_users(name, signin_hash, active, can_use_floor_tasks, can_use_backoffice_tasks, can_manage_tasks, can_view_sensitive, can_view_crm, can_manage_access) values
  ('Zz Sh Boss',  'zz-sh-1', true,  true,  true,  true,  true,  true,  true),
  ('Zz Sh Anna',  'zz-sh-2', true,  false, true,  false, true,  false, false),
  ('Zz Sh Olga',  'zz-sh-9', true,  false, true,  false, true,  false, false),
  ('Zz Sh Clara', 'zz-sh-3', true,  true,  true,  true,  false, false, false),
  ('Zz Sh Boris', 'zz-sh-4', true,  false, true,  false, false, false, false),
  ('Zz Sh Dina',  'zz-sh-5', true,  true,  false, false, true,  false, false),
  ('Zz Sh Gus',   'zz-sh-6', true,  true,  false, false, false, false, false),
  ('Zz Sh Fay',   'zz-sh-7', true,  false, false, false, true,  false, false),
  ('Zz Sh Emil',  'zz-sh-8', false, true,  true,  false, true,  false, false);

-- a task as it stands in the table, whatever the rule says today; gives its number
create function zz_stand(p_title text, p_owner text, p_helper text, p_sensitive boolean) returns uuid language sql as $$
  insert into tsk_tasks(scope_id, title, owner, helper, sensitive, created_by) values (14, p_title, p_owner, p_helper, p_sensitive, 'Zz Sh Boss') returning task_id $$;
-- a save: 'ok', or the sentence of the refusal
create function zz_try(p_who text, p_id uuid, p_task jsonb) returns text language plpgsql as $$
begin
  perform tsk_save(p_who, case when p_id is null then '{"scope_id": 14}'::jsonb else jsonb_build_object('task_id', p_id) end || p_task);
  return 'ok';
exception when raise_exception then return sqlerrm;
end $$;
-- everything a save writes, as one fingerprint
create function zz_all() returns text language sql volatile as $$
  select md5(coalesce((select string_agg(t::text, '|' order by t.task_id) from tsk_tasks t), '') || '/' || coalesce((select string_agg(c::text, '|' order by c.item_id) from tsk_checklist c), '')
          || '/' || coalesce((select string_agg(k::text, '|' order by k.task_id, k.client_id) from tsk_task_clients k), '') || '/' || (select count(*) || ':' || coalesce(max(log_id), 0) from tsk_log)) $$;
create function zz_owner_no() returns text language sql immutable as $$ select 'That person cannot see sensitive tasks. Choose another person.' $$;
create function zz_with_no() returns text language sql immutable as $$ select 'The person under "With" cannot see sensitive tasks. Choose another person.' $$;
-- a refusal, word for word, with nothing written
create function zz_refused(p_what text, p_why text, p_who text, p_id uuid, p_task jsonb) returns void language plpgsql as $$
declare v_before text := zz_all(); v text := zz_try(p_who, p_id, p_task);
begin
  assert v = p_why, format('%s: %s', p_what, v);
  assert zz_all() = v_before, format('%s: a refused save writes nothing', p_what);
end $$;
-- a save that goes through: owner, "With" and mark afterwards
create function zz_saved(p_what text, p_who text, p_id uuid, p_task jsonb, p_owner text, p_helper text, p_sensitive boolean) returns void language plpgsql as $$
declare v text := zz_try(p_who, p_id, p_task); r record;
begin
  assert v = 'ok', format('%s: %s', p_what, v);
  select t.owner, t.helper, t.sensitive into r from tsk_tasks t
   where t.task_id = coalesce(p_id, (select l.task_id from tsk_log l where l.action = 'created' order by l.log_id desc limit 1));
  assert r.owner is not distinct from p_owner and r.helper is not distinct from p_helper and r.sensitive = p_sensitive,
         format('%s: owner %s, with %s, sensitive %s', p_what, coalesce(r.owner, 'nobody'), coalesce(r.helper, 'nobody'), r.sensitive);
end $$;

-- ---------------------------------------------------------------- 1. to 3. the save
do $$
declare t uuid; n bigint; v text; x jsonb; w constant text := zz_with_no(); o constant text := zz_owner_no();
begin
  -- ---- naming somebody on a sensitive task
  t := zz_stand('Zz with', 'Zz Sh Boss', null, true);
  perform zz_refused('with somebody without the right', w, 'Zz Sh Boss', t, '{"helper": "Zz Sh Boris"}');
  perform zz_refused('with a manager without the right', w, 'Zz Sh Boss', t, '{"helper": "Zz Sh Clara"}');
  perform zz_refused('with other changes: none of them is kept', w, 'Zz Sh Boss', t,
                     '{"helper": "Zz Sh Boris", "title": "Zz other", "status": "done", "checklist": [{"body": "Zz step"}], "clients": []}');
  perform zz_saved('with somebody who may see it', 'Zz Sh Boss', t, '{"helper": "Zz Sh Anna"}', 'Zz Sh Boss', 'Zz Sh Anna', true);
  perform zz_refused('changed to somebody without the right', w, 'Zz Sh Boss', t, '{"helper": "Zz Sh Boris"}');
  perform zz_saved('with nobody', 'Zz Sh Boss', t, '{"helper": ""}', 'Zz Sh Boss', null, true);
  perform zz_saved('blanks are nobody', 'Zz Sh Boss', t, '{"helper": "   "}', 'Zz Sh Boss', null, true);
  perform zz_refused('named by a person who is no manager', w, 'Zz Sh Anna', t, '{"helper": "Zz Sh Boris"}');
  perform zz_saved('the owner beside themselves: no rule against it, as before', 'Zz Sh Boss', t, '{"helper": "Zz Sh Boss"}', 'Zz Sh Boss', 'Zz Sh Boss', true);
  -- people who do not even see that ribbon, who are switched off, who are nobody here: they cannot see the task either
  foreach v in array array['Zz Sh Dina', 'Zz Sh Gus', 'Zz Sh Fay', 'Zz Sh Emil', 'Zz Away', 'Zz the workshop', 'Zz Sh Anna, Zz Sh Olga', 'Zz Sh'] loop
    perform zz_refused(v || ' cannot see it', w, 'Zz Sh Boss', t, jsonb_build_object('helper', v));
  end loop;
  -- capitals and spaces at the ends do not make another person of a name
  perform zz_saved('a name in small letters', 'Zz Sh Boss', t, '{"helper": " zz sh anna "}', 'Zz Sh Boss', 'zz sh anna', true);
  perform zz_refused('and one that is refused', w, 'Zz Sh Boss', t, '{"helper": "zz sh BORIS"}');
  -- a person who may not see the task is told nothing of the reason
  assert zz_try('Zz Sh Boris', t, '{"helper": "Zz Sh Boris"}') = 'That task was not found.', 'Boris cannot see it: the sentence of before';
  -- a plain task takes any name, also of somebody outside
  t := zz_stand('Zz plain', 'Zz Sh Boss', null, false);
  foreach v in array array['Zz Sh Boris', 'Zz Sh Gus', 'Zz Sh Emil', 'Zz the workshop'] loop
    perform zz_saved('a plain task: ' || v, 'Zz Sh Boss', t, jsonb_build_object('helper', v), 'Zz Sh Boss', v, false);
  end loop;
  insert into tsk_tasks(scope_id, title, owner, created_by) values (2, 'Zz floor', 'Zz Sh Gus', 'Zz Sh Boss') returning task_id into t;
  perform zz_saved('a task of the shop floor', 'Zz Sh Gus', t, '{"helper": "Zz Sh Boris"}', 'Zz Sh Gus', 'Zz Sh Boris', false);

  -- ---- marking a task
  t := zz_stand('Zz mark', 'Zz Sh Boss', 'Zz Sh Boris', false);
  perform zz_refused('marked while somebody without the right is with it', w, 'Zz Sh Boss', t, '{"sensitive": true}');
  perform zz_refused('the same with "With" sent along, unchanged', w, 'Zz Sh Boss', t, '{"sensitive": true, "helper": "Zz Sh Boris"}');
  perform zz_refused('marked by a person who is no manager', w, 'Zz Sh Anna', t, '{"sensitive": true}');
  assert zz_try('Zz Sh Clara', t, '{"sensitive": true}') = 'This account cannot mark a task sensitive.', 'a person without the right: the sentence of before';
  perform zz_saved('marked, who is with it may see it', 'Zz Sh Boss', zz_stand('Zz mark 2', 'Zz Sh Boss', 'Zz Sh Anna', false), '{"sensitive": true}', 'Zz Sh Boss', 'Zz Sh Anna', true);
  perform zz_refused('marked while a name from outside is with it', w, 'Zz Sh Boss', zz_stand('Zz mark 3', 'Zz Sh Boss', 'Zz the workshop', false), '{"sensitive": true}');
  perform zz_refused('no owner, but somebody with it', w, 'Zz Sh Boss', zz_stand('Zz mark 4', null, 'Zz Sh Boris', false), '{"sensitive": true}');
  -- ---- "With" and the mark at once
  perform zz_saved('marked and taken off that person', 'Zz Sh Boss', t, '{"sensitive": true, "helper": ""}', 'Zz Sh Boss', null, true);
  perform zz_saved('the mark taken off and the person named in one save', 'Zz Sh Boss', t, '{"sensitive": false, "helper": "Zz Sh Boris"}', 'Zz Sh Boss', 'Zz Sh Boris', false);
  perform zz_saved('marked and changed to somebody who may', 'Zz Sh Boss', t, '{"sensitive": true, "helper": "Zz Sh Olga"}', 'Zz Sh Boss', 'Zz Sh Olga', true);
  perform zz_refused('a plain task marked and the person named', w, 'Zz Sh Boss', zz_stand('Zz both', 'Zz Sh Boss', null, false), '{"sensitive": true, "helper": "Zz Sh Boris"}');

  -- ---- both wrong at once: the owner's sentence, then the other one
  t := zz_stand('Zz two', 'Zz Sh Clara', 'Zz Sh Boris', false);
  perform zz_refused('both wrong: the owner first', o, 'Zz Sh Boss', t, '{"sensitive": true}');
  perform zz_refused('the owner put right: now the other', w, 'Zz Sh Boss', t, '{"sensitive": true, "owner": "Zz Sh Anna"}');
  perform zz_refused('the other put right: now the owner', o, 'Zz Sh Boss', t, '{"sensitive": true, "helper": "Zz Sh Olga"}');
  perform zz_saved('both put right', 'Zz Sh Boss', t, '{"sensitive": true, "owner": "Zz Sh Anna", "helper": "Zz Sh Olga"}', 'Zz Sh Anna', 'Zz Sh Olga', true);
  perform zz_refused('both given to such people', o, 'Zz Sh Boss', t, '{"owner": "Zz Sh Boris", "helper": "Zz Sh Clara"}');
  perform zz_refused('the same person as both', o, 'Zz Sh Boss', t, '{"owner": "Zz Sh Boris", "helper": "Zz Sh Boris"}');

  -- ---- a new task
  n := (select count(*) from tsk_tasks);
  perform zz_refused('a new sensitive task with somebody without the right', w, 'Zz Sh Boss', null, '{"title": "Zz new", "sensitive": true, "helper": "Zz Sh Boris"}');
  perform zz_refused('both wrong', o, 'Zz Sh Boss', null, '{"title": "Zz new", "sensitive": true, "owner": "Zz Sh Boris", "helper": "Zz Sh Boris"}');
  assert (select count(*) from tsk_tasks) = n, 'and no task is left behind';
  perform zz_saved('with somebody who may', 'Zz Sh Boss', null, '{"title": "Zz new", "sensitive": true, "helper": "Zz Sh Anna"}', 'Zz Sh Boss', 'Zz Sh Anna', true);
  perform zz_saved('with nobody', 'Zz Sh Anna', null, '{"title": "Zz new", "sensitive": true, "helper": ""}', 'Zz Sh Anna', null, true);
  perform zz_saved('a plain one with anybody', 'Zz Sh Boss', null, '{"title": "Zz new", "sensitive": false, "helper": "Zz Sh Boris"}', 'Zz Sh Boss', 'Zz Sh Boris', false);

  -- ---- a task that already stands that way: named before this step, or the right was taken away since
  foreach v in array array['Zz Sh Boris', 'Zz the workshop', 'Zz Sh Emil'] loop
    t := zz_stand('Zz old', 'Zz Sh Boss', v, true);
    foreach x in array array['{"title": "Zz old, renamed"}', '{"status": "waiting"}', '{"status": "done"}', '{"priority": "high"}', '{"due_on": "2031-06-20"}', '{"notes": "Zz note"}',
                             '{"piece_ref": "ZZ-1"}', '{"scope_id": 12}', '{"clients": []}', '{"checklist": [{"body": "Zz step"}]}']::jsonb[] loop
      perform zz_saved('it stands that way: ' || x::text, 'Zz Sh Boss', t, x, 'Zz Sh Boss', v, true);
      -- a page that sends every field: "With" and mark as they are
      perform zz_saved('the same with "With" and mark sent as they are', 'Zz Sh Boss', t, x || jsonb_build_object('helper', v, 'owner', 'Zz Sh Boss', 'sensitive', true, 'title', 'Zz old'), 'Zz Sh Boss', v, true);
    end loop;
    perform zz_saved('a new owner who may see it: only the owner is asked about', 'Zz Sh Boss', t, '{"owner": "Zz Sh Anna"}', 'Zz Sh Anna', v, true);
    perform zz_refused('a new owner who may not', o, 'Zz Sh Boss', t, '{"owner": "Zz Sh Clara"}');
    perform zz_refused('another person without the right', w, 'Zz Sh Boss', t, '{"helper": "Zz Sh Clara"}');
    perform zz_saved('the mark taken off', 'Zz Sh Boss', t, '{"sensitive": false}', 'Zz Sh Anna', v, false);
    perform zz_refused('and set again', w, 'Zz Sh Boss', t, '{"sensitive": true}');
    perform zz_saved('put right: nobody with it, and marked', 'Zz Sh Boss', t, '{"helper": "", "sensitive": true}', 'Zz Sh Anna', null, true);
  end loop;
  -- the owner stands that way and "With" is changed: only "With" is asked about
  perform zz_saved('the owner lost the right: "With" may be somebody who sees', 'Zz Sh Boss', zz_stand('Zz old owner', 'Zz Sh Boris', null, true), '{"helper": "Zz Sh Anna"}', 'Zz Sh Boris', 'Zz Sh Anna', true);
  perform zz_refused('and not somebody who does not', w, 'Zz Sh Boss', zz_stand('Zz old owner 2', 'Zz Sh Boris', null, true), '{"helper": "Zz Sh Clara"}');
  -- the right is read at the moment of the save
  t := zz_stand('Zz right', 'Zz Sh Boss', null, true);
  update board_users set can_view_sensitive = true where name = 'Zz Sh Boris';
  perform zz_saved('the right given: he may be named', 'Zz Sh Boss', t, '{"helper": "Zz Sh Boris"}', 'Zz Sh Boss', 'Zz Sh Boris', true);
  update board_users set can_view_sensitive = false where name = 'Zz Sh Boris';
  perform zz_saved('and taken away: the task stands, its other fields are fine', 'Zz Sh Boss', t, '{"notes": "Zz note"}', 'Zz Sh Boss', 'Zz Sh Boris', true);
end $$;

-- ---------------------------------------------------------------- 4. the other ways a task changes hands
begin;
do $$
declare v_boss uuid; v_olga uuid; v_anna uuid; v_boris uuid; a uuid; b uuid; c uuid; e uuid; g uuid; d jsonb; n int; v_topic uuid;
begin
  select id into v_boss from board_users where name = 'Zz Sh Boss';
  select id into v_olga from board_users where name = 'Zz Sh Olga';
  select id into v_anna from board_users where name = 'Zz Sh Anna';
  select id into v_boris from board_users where name = 'Zz Sh Boris';
  -- a person is switched off: they leave "With"; what they own goes to somebody who may see it, or to nobody. Nothing new stands wrong
  delete from tsk_tasks;
  a := zz_stand('Zz she helps', 'Zz Sh Boss', 'zz sh olga', true);
  b := zz_stand('Zz she owns', 'Zz Sh Olga', 'Zz Sh Anna', true);
  c := zz_stand('Zz she owns, Boris from before', 'Zz Sh Olga', 'Zz Sh Boris', true);
  d := acc_switch_off('Zz Sh Boss', v_olga, v_anna);
  assert (d->>'moved')::int = 2 and (d->>'helper_cleared')::int = 1, format('switched off: %s', d);
  assert (select owner = 'Zz Sh Boss' and helper is null and sensitive from tsk_tasks where task_id = a), 'she leaves "With"';
  assert (select owner = 'Zz Sh Anna' and helper is null and sensitive from tsk_tasks where task_id = b), 'the taker owns it and is not with it as well';
  assert (select owner = 'Zz Sh Anna' and helper = 'Zz Sh Boris' and sensitive from tsk_tasks where task_id = c), 'what stood that way stands that way, as with an owner';
  update tsk_tasks set owner = 'Zz Sh Anna' where task_id = a;
  d := acc_switch_off('Zz Sh Boss', v_anna, v_boris);
  assert (d->>'moved')::int = 0 and (d->>'unassigned')::int = 3 and not exists (select 1 from tsk_tasks where sensitive and owner is not null), format('the taker may not see them: to nobody: %s', d);

  -- a topic of the Weekly Board is carried over as it stands there: neither the owner nor "With" is asked about, as before
  insert into pillars(id, slug, name, sort_order, accent) values (4, 'steering', 'Company Steering', 4, '#000') on conflict do nothing;
  insert into topics(pillar_id, title, owner, supporting, sensitive, status) values (4, 'Zz topic', 'Zz Sh Boris', 'Zz Sh Clara', true, 'in_progress') returning id into v_topic;
  n := tsk_carry_over('Zz Sh Boss');
  select task_id into e from tsk_tasks where source_topic_id = v_topic;
  assert n >= 1 and (select owner = 'Zz Sh Boris' and helper = 'Zz Sh Clara' and sensitive from tsk_tasks where task_id = e), 'carried over as it stands';
  perform zz_saved('and its other fields can be changed', 'Zz Sh Boss', e, '{"notes": "Zz note"}', 'Zz Sh Boris', 'Zz Sh Clara', true);

  -- the Archive and back: nothing is asked, as for the owner
  g := zz_stand('Zz archive', 'Zz Sh Boss', 'Zz Sh Boris', true);
  perform tsk_archive('Zz Sh Boss', g, true); perform tsk_archive('Zz Sh Boss', g, false);
  assert (select helper = 'Zz Sh Boris' and not archived from tsk_tasks where task_id = g), 'restored as it was';
  -- a task is only ever written by tsk_save, tsk_carry_over (new ones), acc_switch_off, tsk_archive, tsk_comment and tsk_tick: a tool that starts to make tasks shows here
  assert (select string_agg(p.proname, ',' order by p.proname) from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname not like 'zz\_%' and p.prosrc ~ '(insert\s+into|update)\s+(public\.)?tsk_tasks')
       = 'acc_switch_off,tsk_archive,tsk_carry_over,tsk_comment,tsk_save,tsk_tick', 'who writes tasks';
end $$;
rollback;

-- ---------------------------------------------------------------- 5. two saves at the same moment
create function zz_save(p_id uuid, p_task jsonb) returns text language sql as $$
  select format('select tsk_save(%L, %L::jsonb)', 'Zz Sh Boss', jsonb_build_object('task_id', p_id) || p_task) $$;
-- a (in a transaction of its own) saves first; b sends its save and waits for the row; a commits; gives b's answer
create table zz_pids (conn text primary key, pid int);
create function zz_meet(p_id uuid, p_first jsonb, p_second jsonb) returns jsonb language plpgsql as $$
declare x jsonb; v_waits boolean := false;
begin
  perform dblink_exec('a', 'begin');
  select r.x into x from dblink('a', zz_save(p_id, p_first)) as r(x jsonb);
  assert dblink_send_query('b', zz_save(p_id, p_second)) = 1, 'the second is sent';
  for i in 1 .. 200 loop
    v_waits := exists (select 1 from pg_locks where pid = (select pid from zz_pids where conn = 'b') and not granted);
    exit when v_waits;
    perform pg_sleep(0.01);
  end loop;
  assert v_waits, 'the second waits for the row';
  perform dblink_exec('a', 'commit');
  begin
    select r.x into x from dblink_get_result('b') as r(x jsonb);
  exception when others then x := jsonb_build_object('error', sqlerrm);
  end;
  perform 1 from dblink_get_result('b') as r(x jsonb);   -- the closing empty result, so the session can be used again
  return x;
end $$;
select format('host=%s port=%s dbname=%s user=%s', split_part(current_setting('unix_socket_directories'), ',', 1), current_setting('port'), current_database(), current_user) as conninfo \gset
select dblink_connect('a', :'conninfo') as x, dblink_connect('b', :'conninfo') as y \gset
select dblink_exec('a', 'set statement_timeout = ''8s''') as x, dblink_exec('b', 'set statement_timeout = ''8s''') as y \gset
insert into zz_pids select 'a', x from dblink('a', 'select pg_backend_pid()') r(x int);
insert into zz_pids select 'b', x from dblink('b', 'select pg_backend_pid()') r(x int);
create table zz_t as select 1 as n, zz_stand('Zz meet 1', 'Zz Sh Boss', null, false) as id union all select 2, zz_stand('Zz meet 2', 'Zz Sh Boss', null, false);
do $$
declare x jsonb; no constant jsonb := jsonb_build_object('error', zz_with_no());
begin
  x := zz_meet((select id from zz_t where n = 1), '{"helper": "Zz Sh Boris"}', '{"sensitive": true}');
  assert x = no and (select helper = 'Zz Sh Boris' and not sensitive from tsk_tasks where task_id = (select id from zz_t where n = 1)), format('named, and marked by another in the same moment: %s', x);
  x := zz_meet((select id from zz_t where n = 2), '{"sensitive": true}', '{"helper": "Zz Sh Boris"}');
  assert x = no and (select helper is null and sensitive from tsk_tasks where task_id = (select id from zz_t where n = 2)), format('marked, and somebody named by another in the same moment: %s', x);
end $$;
select dblink_disconnect('a') as x, dblink_disconnect('b') as y \gset

-- ---------------------------------------------------------------- 6. the rollback twice, the migration twice
-- the text and the rights of the three functions, one line
create function zz_fn() returns text language sql volatile as $$
  select string_agg(p.proname || ' ' || md5(p.prosrc) || ' ' || p.provolatile::text || ' ' || p.prosecdef || ' ' || p.proconfig::text || ' ' || p.proacl::text, ', ' order by p.proname)
    from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname in ('tsk_save', 'crm_cockpit', 'crm_add_note') $$;
-- the tool table: Inventory's description in both languages, and the rest of the table
create function zz_tool() returns text language sql volatile as $$ select desc_en || ' | ' || desc_ru from app_tools where id = 'inventory' $$;
create function zz_tools() returns text language sql volatile as $$
  select md5(string_agg((case when t.id = 'inventory' then to_jsonb(t) - 'desc_ru' - 'desc_en' else to_jsonb(t) end)::text, '|' order by t.id)) from app_tools t $$;
create table zz_s (n int primary key, fn text, every text, says text, tool text, tools text);
-- says: what a sensitive task answers to a name that may not see it; undone again
create function zz_note(p_n int) returns void language plpgsql as $$
declare v text; v_id uuid := (select id from zz_t where n = 2);
begin
  begin
    v := zz_try('Zz Sh Boss', v_id, '{"helper": "Zz Sh Boris"}');
    raise exception using errcode = 'ZZRAN', message = 'undone';
  exception when sqlstate 'ZZRAN' then null;
  end;
  insert into zz_s select p_n, zz_fn(), zz_all(), v, zz_tool(), zz_tools();
end $$;
select zz_note(0) as x \gset
:rollback_body
select zz_note(1) as x \gset
:rollback_body
select zz_note(2) as x \gset
:migration_body
select zz_note(3) as x \gset
:migration_body
select zz_note(4) as x \gset
do $$
declare v text;
begin
  select string_agg(n || ' ' || (says = zz_with_no()), ', ' order by n) into v from zz_s;
  assert v = '0 true, 1 false, 2 false, 3 true, 4 true' and (select says from zz_s where n = 1) = 'ok', 'the rule, with the step and without it: ' || v;
  assert (select count(distinct fn) from zz_s where n in (0, 3, 4)) = 1 and (select count(distinct fn) from zz_s where n in (1, 2)) = 1, 'one text with the step, one without';
  -- the texts of before this step (production's on 25 Dec 2026)
  select fn into v from zz_s where n = 1;
  assert v like '%crm_cockpit bae91e898591c3676e5816d7f257afca %' and v like '%tsk_save 27d4fb488f08ccdc854c11e35a449cb8 %', 'the rollback gives the texts of before: ' || v;
  assert v like 'crm_add_note 763c3a06ecd3c4ed663154c82197fcf2 %', 'and the CRM''s note: ' || v;
  assert (select count(distinct every) from zz_s) = 1, 'no task is touched';
  select string_agg(n || ' ' || coalesce(tool, 'nothing'), '; ' order by n) into v from zz_s where tool is distinct from
    'Every piece and where it is: in stock, reserved, ' || case when n in (1, 2) then 'out' else 'with marketing' end || ' or in transit. | '
    || 'Каждое изделие и где оно: в наличии, в резерве, ' || case when n in (1, 2) then 'выдано' else 'в маркетинге' end || ' или в пути.';
  assert v is null, 'Inventory in both languages, with the step and without it: ' || v;
  assert (select count(distinct tools) from zz_s) = 1, 'nothing else in the tool table is touched';
  assert (select count(*) from lock_open_objects()) = 0, 'nothing is open to the outside roles';
end $$;

\c template1
set client_min_messages = warning;
drop database zz_tsk_t7 with (force);
\set QUIET off
select 'tsk_t7 ok' as result;

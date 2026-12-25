-- Tasks, wave 6, slice 6.6 (20270109_tsk_w6_01_sensitive_owner.sql): a sensitive task is not given to somebody who cannot see
-- sensitive tasks (the owner, 25 Dec 2026).
--   1. the list of people says who may see sensitive tasks ("sensitive"), only to a person who may see them too;
--   2. tsk_save refuses a sensitive task with such an owner when the save changes the owner or the mark: giving, marking, both at
--      once, a new task. Nobody, a take-over and a task that already stood that way (its other fields) are fine;
--   3. the row is looked at under the lock: two saves at the same moment (real second sessions, dblink);
--   4. the rollback twice and the migration twice: the texts of before and of now, no task touched.
-- The sessions need committed rows, so the test runs in a scratch copy of the local test database (zz_tsk_t5), which is dropped at
-- the end. That every other answer is the same as before: db/tests/tsk_t6_same_answers.sql.
-- Invented people only ("Zz Sn ..."): Boss manages and sees, Anna sees, Clara manages and does not see, Boris does not see, Dina has
-- the right to see but no Backoffice, Gus is on the floor, Fay has no Tasks at all, Emil saw and is switched off.
\set QUIET on
set client_min_messages = warning;
\set home :DBNAME
\set migration_body `db/dev/make_paste.sh --body "$(ls db/migrations/20270109_tsk_w6_01_sensitive_owner.sql db/migrations/archive/20270109_tsk_w6_01_sensitive_owner.sql 2>/dev/null | head -1)" 2>/dev/null`
\set rollback_body `cat db/rollback/tsk_w6_01_sensitive_owner_rollback.sql`
\c template1
set client_min_messages = warning;
drop database if exists zz_tsk_t5 with (force);
create database zz_tsk_t5 template :"home";
\c zz_tsk_t5
set client_min_messages = warning;
create extension if not exists dblink;

-- ---------------------------------------------------------------- fixtures and helpers
insert into board_users(name, signin_hash, active, can_use_floor_tasks, can_use_backoffice_tasks, can_manage_tasks, can_view_sensitive, can_view_crm) values
  ('Zz Sn Boss',  'zz-sn-1', true,  true,  true,  true,  true,  true),
  ('Zz Sn Anna',  'zz-sn-2', true,  false, true,  false, true,  false),
  ('Zz Sn Clara', 'zz-sn-3', true,  true,  true,  true,  false, false),
  ('Zz Sn Boris', 'zz-sn-4', true,  false, true,  false, false, false),
  ('Zz Sn Dina',  'zz-sn-5', true,  true,  false, false, true,  false),
  ('Zz Sn Gus',   'zz-sn-6', true,  true,  false, false, false, false),
  ('Zz Sn Fay',   'zz-sn-7', true,  false, false, false, true,  false),
  ('Zz Sn Emil',  'zz-sn-8', false, true,  true,  false, true,  false);

-- a task as it stands in the table, whatever the rule says today; gives its number
create function zz_stand(p_title text, p_owner text, p_sensitive boolean) returns uuid language sql as $$
  insert into tsk_tasks(scope_id, title, owner, sensitive, created_by) values (14, p_title, p_owner, p_sensitive, 'Zz Sn Boss') returning task_id $$;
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
-- the refusal of this step, word for word, with nothing written
create function zz_refused(p_what text, p_who text, p_id uuid, p_task jsonb) returns void language plpgsql as $$
declare v_before text := zz_all(); v text := zz_try(p_who, p_id, p_task);
begin
  assert v = 'That person cannot see sensitive tasks. Choose another person.', format('%s: %s', p_what, v);
  assert zz_all() = v_before, format('%s: a refused save writes nothing', p_what);
end $$;
-- a save that goes through: owner and mark afterwards
create function zz_saved(p_what text, p_who text, p_id uuid, p_task jsonb, p_owner text, p_sensitive boolean) returns void language plpgsql as $$
declare v text := zz_try(p_who, p_id, p_task); r record;
begin
  assert v = 'ok', format('%s: %s', p_what, v);
  select t.owner, t.owner_id, t.sensitive, u.id as want_id into r from tsk_tasks t left join board_users u on u.name = p_owner
   where t.task_id = coalesce(p_id, (select l.task_id from tsk_log l where l.action = 'created' order by l.log_id desc limit 1));
  assert r.owner is not distinct from p_owner and r.owner_id is not distinct from r.want_id and r.sensitive = p_sensitive,
         format('%s: owner %s, sensitive %s', p_what, coalesce(r.owner, 'nobody'), r.sensitive);
end $$;

-- ---------------------------------------------------------------- 1. the list of people
do $$
declare d jsonb; v_who text; v_keys text;
begin
  -- to a person who may see sensitive tasks (a manager or not): everybody in the list, true or false
  foreach v_who in array array['Zz Sn Boss', 'Zz Sn Anna'] loop
    d := tsk_snapshot(v_who)->'people';
    assert (select string_agg(substr(z->>'name', 7) || ' ' || coalesce(z->>'sensitive', 'none'), ', ' order by z->>'name') from jsonb_array_elements(d) z where z->>'name' like 'Zz Sn %')
         = 'Anna true, Boris false, Boss true, Clara false, Dina false, Gus false', format('who may see sensitive tasks, told to %s: %s', v_who, d);
    -- the same word as each of them gets about themselves
    assert (select bool_and(z->'sensitive' = tsk_me(z->>'name')->'sensitive') from jsonb_array_elements(d) z), format('the same rule as tsk_me: %s', d);
    select string_agg(distinct (select string_agg(k, ',' order by k) from jsonb_object_keys(z) k), ' / ') into v_keys from jsonb_array_elements(d) z;
    assert v_keys = 'backoffice,floor,name,sensitive', format('one new key and nothing else: %s', v_keys);
  end loop;
  -- to everybody else: no word of it, not even about themselves or an empty key
  foreach v_who in array array['Zz Sn Clara', 'Zz Sn Boris', 'Zz Sn Dina', 'Zz Sn Gus'] loop
    d := tsk_snapshot(v_who)->'people';
    select string_agg(distinct (select string_agg(k, ',' order by k) from jsonb_object_keys(z) k), ' / ') into v_keys from jsonb_array_elements(d) z;
    assert jsonb_array_length(d) >= 6 and v_keys = 'backoffice,floor,name', format('%s is told nothing: %s', v_who, v_keys);
  end loop;
  -- the rights are read each time, the reader's and the others'
  update board_users set can_view_sensitive = true where name = 'Zz Sn Boris';
  assert (select z->>'sensitive' from jsonb_array_elements(tsk_snapshot('Zz Sn Anna')->'people') z where z->>'name' = 'Zz Sn Boris') = 'true'
     and (select z->>'sensitive' from jsonb_array_elements(tsk_snapshot('Zz Sn Boris')->'people') z where z->>'name' = 'Zz Sn Anna') = 'true', 'the right given: both ways at once';
  update board_users set can_view_sensitive = false where name = 'Zz Sn Boris';
  assert not (tsk_snapshot('Zz Sn Boris')->'people'->0 ? 'sensitive'), 'and taken away again';
end $$;

-- ---------------------------------------------------------------- 2. the save
do $$
declare t uuid; t2 uuid; n bigint; v text; x jsonb;
begin
  -- ---- giving a sensitive task
  t := zz_stand('Zz give', 'Zz Sn Boss', true);
  perform zz_refused('given to somebody without the right', 'Zz Sn Boss', t, '{"owner": "Zz Sn Boris"}');
  perform zz_refused('given to a manager without the right', 'Zz Sn Boss', t, '{"owner": "Zz Sn Clara"}');
  perform zz_refused('with other changes: none of them is kept', 'Zz Sn Boss', t,
                     '{"owner": "Zz Sn Boris", "title": "Zz other", "status": "done", "checklist": [{"body": "Zz step"}], "clients": []}');
  perform zz_saved('given to somebody with the right', 'Zz Sn Boss', t, '{"owner": "Zz Sn Anna"}', 'Zz Sn Anna', true);
  perform zz_saved('given to nobody', 'Zz Sn Boss', t, '{"owner": ""}', null, true);
  perform zz_refused('from nobody to somebody without the right', 'Zz Sn Boss', t, '{"owner": "Zz Sn Boris"}');
  -- the refusals of before come first, with their own sentences
  foreach v in array array['Zz Sn Dina', 'Zz Sn Gus', 'Zz Sn Fay', 'Zz Sn Emil', 'Zz Sn Nobody'] loop
    assert zz_try('Zz Sn Boss', t, jsonb_build_object('owner', v)) = 'That person does not use this part of the tracker.', format('%s: the sentence of before', v);
  end loop;
  assert zz_try('Zz Sn Anna', t, '{"owner": "Zz Sn Boris"}') = 'Only a manager can give a task to someone else.', 'no manager: the sentence of before';
  -- ---- a take-over
  perform zz_saved('taken over by a person with the right', 'Zz Sn Anna', t, '{"owner": "Zz Sn Anna"}', 'Zz Sn Anna', true);
  perform zz_saved('and by the manager', 'Zz Sn Boss', t, '{"owner": "Zz Sn Boss"}', 'Zz Sn Boss', true);
  foreach v in array array['Zz Sn Boris', 'Zz Sn Clara'] loop
    assert zz_try(v, t, jsonb_build_object('owner', v)) = 'That task was not found.', format('%s cannot see it: the sentence of before, and no word of the reason', v);
  end loop;

  -- ---- marking a task
  t := zz_stand('Zz mark', 'Zz Sn Boris', false);
  perform zz_refused('marked while its owner has no right', 'Zz Sn Boss', t, '{"sensitive": true}');
  perform zz_refused('the same with the owner sent along, unchanged', 'Zz Sn Boss', t, '{"sensitive": true, "owner": "Zz Sn Boris"}');
  assert zz_try('Zz Sn Boris', t, '{"sensitive": true}') = 'This account cannot mark a task sensitive.', 'a person without the right: the sentence of before';
  perform zz_saved('marked, the owner has the right', 'Zz Sn Boss', zz_stand('Zz mark 2', 'Zz Sn Anna', false), '{"sensitive": true}', 'Zz Sn Anna', true);
  perform zz_saved('marked, nobody owns it', 'Zz Sn Anna', zz_stand('Zz mark 3', null, false), '{"sensitive": true}', null, true);
  perform zz_refused('marked by a person who is no manager', 'Zz Sn Anna', t, '{"sensitive": true}');
  -- ---- both at once
  perform zz_saved('marked and taken from that person', 'Zz Sn Boss', t, '{"sensitive": true, "owner": "Zz Sn Anna"}', 'Zz Sn Anna', true);
  perform zz_saved('the mark taken off and given in one save', 'Zz Sn Boss', t, '{"sensitive": false, "owner": "Zz Sn Boris"}', 'Zz Sn Boris', false);
  perform zz_saved('marked and left to nobody', 'Zz Sn Boss', t, '{"sensitive": true, "owner": ""}', null, true);
  perform zz_saved('marked and taken over', 'Zz Sn Anna', zz_stand('Zz both', 'Zz Sn Boris', false), '{"sensitive": true, "owner": "Zz Sn Anna"}', 'Zz Sn Anna', true);
  perform zz_refused('a plain task marked and given', 'Zz Sn Boss', zz_stand('Zz both 2', 'Zz Sn Boss', false), '{"sensitive": true, "owner": "Zz Sn Boris"}');

  -- ---- a new task
  n := (select count(*) from tsk_tasks);
  perform zz_refused('a new sensitive task for somebody without the right', 'Zz Sn Boss', null, '{"title": "Zz new", "sensitive": true, "owner": "Zz Sn Boris"}');
  assert (select count(*) from tsk_tasks) = n, 'and no task is left behind';
  perform zz_saved('for somebody with the right', 'Zz Sn Boss', null, '{"title": "Zz new", "sensitive": true, "owner": "Zz Sn Anna"}', 'Zz Sn Anna', true);
  perform zz_saved('for oneself', 'Zz Sn Anna', null, '{"title": "Zz new", "sensitive": true}', 'Zz Sn Anna', true);
  perform zz_saved('for nobody', 'Zz Sn Boss', null, '{"title": "Zz new", "sensitive": true, "owner": ""}', null, true);
  perform zz_saved('a plain one for anybody', 'Zz Sn Boss', null, '{"title": "Zz new", "sensitive": false, "owner": "Zz Sn Boris"}', 'Zz Sn Boris', false);
  assert zz_try('Zz Sn Clara', null, '{"title": "Zz new", "sensitive": true, "owner": "Zz Sn Boris"}') = 'This account cannot mark a task sensitive.', 'a manager without the right: the sentence of before';

  -- ---- a task that already stands that way: Anna loses the right and keeps a sensitive task
  t := zz_stand('Zz old', 'Zz Sn Anna', true);
  update board_users set can_view_sensitive = false where name = 'Zz Sn Anna';
  foreach x in array array['{"title": "Zz old, renamed"}', '{"status": "waiting"}', '{"status": "done"}', '{"priority": "high"}', '{"due_on": "2031-06-20"}', '{"notes": "Zz note"}', '{"helper": "Zz Sn Boris"}',
                           '{"piece_ref": "ZZ-1"}', '{"scope_id": 12}', '{"clients": []}', '{"checklist": [{"body": "Zz step"}]}']::jsonb[] loop
    perform zz_saved('it stands that way: ' || x::text, 'Zz Sn Boss', t, x, 'Zz Sn Anna', true);
    -- a page that sends every field: owner and mark as they are
    perform zz_saved('the same with owner and mark sent as they are', 'Zz Sn Boss', t, x || '{"owner": "Zz Sn Anna", "sensitive": true, "title": "Zz old"}', 'Zz Sn Anna', true);
  end loop;
  perform zz_refused('given on to another without the right', 'Zz Sn Boss', t, '{"owner": "Zz Sn Clara"}');
  perform zz_saved('the mark taken off', 'Zz Sn Boss', t, '{"sensitive": false}', 'Zz Sn Anna', false);
  perform zz_refused('and set again', 'Zz Sn Boss', t, '{"sensitive": true}');
  t2 := zz_stand('Zz old 2', 'Zz Sn Anna', true);
  perform zz_saved('put right: to nobody', 'Zz Sn Boss', t2, '{"owner": ""}', null, true);
  update board_users set can_view_sensitive = true where name = 'Zz Sn Anna';
  perform zz_saved('the right given back: she may have it again', 'Zz Sn Boss', t2, '{"owner": "Zz Sn Anna"}', 'Zz Sn Anna', true);

  -- ---- an owner who is switched off, one who left Backoffice, and a name that is nobody here
  t := zz_stand('Zz off', 'Zz Sn Emil', true);
  perform zz_saved('a sensitive task of a person switched off: other fields', 'Zz Sn Boss', t, '{"title": "Zz off, renamed", "status": "waiting"}', 'Zz Sn Emil', true);
  perform zz_saved('and given to somebody who may see it', 'Zz Sn Boss', t, '{"owner": "Zz Sn Anna"}', 'Zz Sn Anna', true);
  perform zz_refused('a plain task of a person switched off is not marked: they see nothing', 'Zz Sn Boss', zz_stand('Zz off 2', 'Zz Sn Emil', false), '{"sensitive": true}');
  perform zz_refused('an owner with the right and without Backoffice', 'Zz Sn Boss', zz_stand('Zz off 3', 'Zz Sn Dina', false), '{"sensitive": true}');
  t := zz_stand('Zz off 4', 'Zz Away', false);
  assert (select owner = 'Zz Away' and owner_id is null from tsk_tasks where task_id = t), 'fixture: a name from the old Board, nobody here';
  perform zz_refused('an owner who is nobody here', 'Zz Sn Boss', t, '{"sensitive": true}');
  assert zz_try('Zz Sn Boss', t, '{"title": "Zz off 4, renamed"}') = 'ok', 'its other fields are fine';
end $$;

-- ---------------------------------------------------------------- 3. two saves at the same moment
create function zz_save(p_id uuid, p_task jsonb) returns text language sql as $$
  select format('select tsk_save(%L, %L::jsonb)', 'Zz Sn Boss', jsonb_build_object('task_id', p_id) || p_task) $$;
-- runs it in another session, as a request of its own; an error comes back as {error}
create function zz_run(p_conn text, p_sql text) returns jsonb language plpgsql as $$
declare x jsonb;
begin
  select r.x into x from dblink(p_conn, p_sql) as r(x jsonb);
  return x;
exception when others then return jsonb_build_object('error', sqlerrm);
end $$;
-- a (in a transaction of its own) saves first; b sends its save and waits for the row; a ends; gives b's answer
create table zz_pids (conn text primary key, pid int);
create function zz_meet(p_id uuid, p_first jsonb, p_second jsonb, p_end text) returns jsonb language plpgsql as $$
declare x jsonb; v_waits boolean := false;
begin
  perform dblink_exec('a', 'begin');
  x := zz_run('a', zz_save(p_id, p_first));
  assert not (x ? 'error'), format('the first save: %s', x);
  assert dblink_send_query('b', zz_save(p_id, p_second)) = 1, 'the second is sent';
  for i in 1 .. 200 loop
    v_waits := exists (select 1 from pg_locks where pid = (select pid from zz_pids where conn = 'b') and not granted);
    exit when v_waits;
    perform pg_sleep(0.01);
  end loop;
  assert v_waits, 'the second waits for the row';
  perform dblink_exec('a', p_end);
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
create table zz_t as select 1 as n, zz_stand('Zz meet 1', 'Zz Sn Boss', false) as id union all select 2, zz_stand('Zz meet 2', 'Zz Sn Boss', false)
  union all select 3, zz_stand('Zz meet 3', 'Zz Sn Boss', false) union all select 4, zz_stand('Zz meet 4', 'Zz Sn Boss', true);
do $$
declare x jsonb; no constant jsonb := '{"error": "That person cannot see sensitive tasks. Choose another person."}';
begin
  x := zz_meet((select id from zz_t where n = 1), '{"owner": "Zz Sn Boris"}', '{"sensitive": true}', 'commit');
  assert x = no and (select owner = 'Zz Sn Boris' and not sensitive from tsk_tasks where task_id = (select id from zz_t where n = 1)), format('given, and marked by another in the same moment: %s', x);
  x := zz_meet((select id from zz_t where n = 2), '{"sensitive": true}', '{"owner": "Zz Sn Boris"}', 'commit');
  assert x = no and (select owner = 'Zz Sn Boss' and sensitive from tsk_tasks where task_id = (select id from zz_t where n = 2)), format('marked, and given by another in the same moment: %s', x);
  x := zz_meet((select id from zz_t where n = 3), '{"sensitive": true}', '{"owner": "Zz Sn Boris"}', 'rollback');
  assert x->>'owner' = 'Zz Sn Boris' and x->>'sensitive' = 'false', format('the mark did not come through: given: %s', x);
  x := zz_meet((select id from zz_t where n = 4), '{"sensitive": false}', '{"owner": "Zz Sn Boris"}', 'commit');
  assert x->>'owner' = 'Zz Sn Boris' and x->>'sensitive' = 'false', format('the mark was taken off just before: given: %s', x);
end $$;
select dblink_disconnect('a') as x, dblink_disconnect('b') as y \gset

-- ---------------------------------------------------------------- 4. the rollback twice, the migration twice
-- the text and the rights of the two functions, one line
create function zz_fn() returns text language sql volatile as $$
  select string_agg(p.proname || ' ' || md5(p.prosrc) || ' ' || p.provolatile::text || ' ' || p.prosecdef || ' ' || p.proconfig::text || ' ' || p.proacl::text, ', ' order by p.proname)
    from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname in ('tsk_save', 'tsk_snapshot') $$;
create table zz_s (n int primary key, fn text, every text, word boolean);
create function zz_note(p_n int) returns void language sql volatile as $$
  insert into zz_s select p_n, zz_fn(), zz_all(), (tsk_snapshot('Zz Sn Boss')->'people'->0) ? 'sensitive' $$;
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
  select string_agg(n || ' ' || word, ', ' order by n) into v from zz_s;
  assert v = '0 true, 1 false, 2 false, 3 true, 4 true', 'the word in the list of people: ' || v;
  assert (select count(distinct fn) from zz_s where word) = 1 and (select count(distinct fn) from zz_s where not word) = 1, 'one text with the step, one without';
  -- the texts of before this step (production's on 25 Dec 2026)
  select fn into v from zz_s where n = 1;
  assert v like '%tsk_save 14a1f0663eb5767a717cc75b4dbf01b7 %' and v like '%tsk_snapshot d9367b673305d592a87cef1d1f8dc48b %', 'the rollback gives the texts of before: ' || v;
  assert (select count(distinct every) from zz_s) = 1, 'no task is touched';
  assert (select count(*) from lock_open_objects()) = 0, 'nothing is open to the outside roles';
end $$;

\c template1
set client_min_messages = warning;
drop database zz_tsk_t5 with (force);
\set QUIET off
select 'tsk_t5 ok' as result;

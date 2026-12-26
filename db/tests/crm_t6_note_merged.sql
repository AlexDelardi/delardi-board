-- CRM, wave 6, slice 6.7 (20270121_tsk_w6_02_helper_crm_requests.sql): crm_add_note refuses a record that was merged into another
-- one. Before, a note written while somebody else merged the client was stored on the merged record and missing on the one kept.
--   1. the sentence names the record that was kept, at the end of a chain of merges; nothing is stored;
--   2. every other record takes a note as before, a deleted one too, and the refusals about the text come first, as before;
--   3. a note sent while the merge is still running waits for its end and is refused (real second sessions, dblink); a merge that
--      is given up lets the note through.
-- The sessions need committed rows, so the test runs in a scratch copy of the local test database (zz_crm_t6), which is dropped at the
-- end. That every other answer is the same as before: db/tests/tsk_t8_same_answers.sql. The step twice and its rollback twice:
-- db/tests/tsk_t7_sensitive_helper.sql. Invented clients only ("ZZN-...").
\set QUIET on
set client_min_messages = warning;
\set home :DBNAME
\c template1
set client_min_messages = warning;
drop database if exists zz_crm_t6 with (force);
create database zz_crm_t6 template :"home";
\c zz_crm_t6
set client_min_messages = warning;
create extension if not exists dblink;

-- a note: 'ok', or the sentence of the refusal
create function zz_note(p_id text, p_note text default 'Zz likes sapphires') returns text language plpgsql as $$
begin
  perform crm_add_note(p_id, p_note, 'Zz Clerk');
  return 'ok';
exception when raise_exception then return sqlerrm;
end $$;
create function zz_no(p_id text) returns text language sql immutable as $$ select 'This record was merged into ' || p_id || '. Write the note there.' $$;
create function zz_notes(p_id text) returns bigint language sql as $$ select count(*) from crm_events where client_id = p_id and action = 'note' $$;

insert into crm_clients(client_id, record_type, record_state, name_confirmed)
  select 'ZZN-' || x, 'client', 'open', 'Zz Note ' || x from unnest(array['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H', 'I']) x;
insert into crm_clients(client_id, record_type, record_state, name_confirmed) values
  ('ZZN-confirmed', 'client', 'confirmed', 'Zz Checked'), ('ZZN-parked', 'client', 'parked', 'Zz Aside'),
  ('ZZN-to_delete', 'prospect', 'to_delete', 'Zz Going'), ('ZZN-deleted', 'prospect', 'deleted', 'Zz Gone');

---------------------------------------------------------------- 1. merged
do $$
declare v text;
begin
  assert zz_note('ZZN-A') = 'ok' and zz_notes('ZZN-A') = 1, 'before the merge the note is stored';
  perform crm_merge('ZZN-B', 'ZZN-A', null, 'Zz Boss');
  v := zz_note('ZZN-A');
  assert v = zz_no('ZZN-B'), 'merged: ' || v;
  assert zz_notes('ZZN-A') = 1 and zz_notes('ZZN-B') = 0, 'and nothing is stored, on neither of the two';
  assert zz_note('ZZN-B') = 'ok' and zz_notes('ZZN-B') = 1, 'the record kept takes it';

  -- the record kept is merged in its turn: both name the last one
  perform crm_merge('ZZN-C', 'ZZN-B', null, 'Zz Boss');
  assert zz_note('ZZN-A') = zz_no('ZZN-C') and zz_note('ZZN-B') = zz_no('ZZN-C'), 'merged twice: ' || zz_note('ZZN-A') || ' / ' || zz_note('ZZN-B');

  -- a chain as old merges left it, one record pointing at the next: the end of it, from every place in it
  update crm_clients set record_state = 'merged', merged_into = 'ZZN-E' where client_id = 'ZZN-D';
  update crm_clients set record_state = 'merged', merged_into = 'ZZN-F' where client_id = 'ZZN-E';
  update crm_clients set record_state = 'merged', merged_into = 'ZZN-G' where client_id = 'ZZN-F';
  assert zz_note('ZZN-D') = zz_no('ZZN-G') and zz_note('ZZN-E') = zz_no('ZZN-G') and zz_note('ZZN-F') = zz_no('ZZN-G'), 'a chain: ' || zz_note('ZZN-D');
  -- the record kept was deleted since: it takes a note, so it is the one named
  update crm_clients set record_state = 'deleted' where client_id = 'ZZN-G';
  assert zz_note('ZZN-D') = zz_no('ZZN-G') and zz_note('ZZN-G') = 'ok', 'the end of the chain is deleted: ' || zz_note('ZZN-D');

  -- damaged rows, which no function writes: refused all the same, and the search for the end comes to an end
  update crm_clients set record_state = 'merged', merged_into = 'ZZN-I' where client_id = 'ZZN-H';
  update crm_clients set record_state = 'merged', merged_into = 'ZZN-H' where client_id = 'ZZN-I';
  assert zz_note('ZZN-H') = zz_no('another one'), 'two that point at each other: ' || zz_note('ZZN-H');
  update crm_clients set merged_into = null where client_id = 'ZZN-I';
  assert zz_note('ZZN-I') = zz_no('another one') and zz_note('ZZN-H') = zz_no('another one'), 'merged into nobody: ' || zz_note('ZZN-I');
  assert (select count(*) from crm_events where action = 'note' and client_id in ('ZZN-D', 'ZZN-E', 'ZZN-F', 'ZZN-H', 'ZZN-I')) = 0, 'nothing stored on a merged record';
end $$;

---------------------------------------------------------------- 2. everybody else, and the text
do $$
declare s text; v text;
begin
  foreach s in array array['confirmed', 'parked', 'to_delete', 'deleted'] loop
    v := zz_note('ZZN-' || s);
    assert v = 'ok' and zz_notes('ZZN-' || s) = 1, format('%s: a note is stored: %s', s, v);
  end loop;
  assert zz_note('ZZN-nobody') = 'No record with that reference.', 'nobody: ' || zz_note('ZZN-nobody');
  foreach s in array array['ZZN-C', 'ZZN-deleted', 'ZZN-A'] loop
    assert zz_note(s, ' ') = 'Write the note first.' and zz_note(s, repeat('z', 1001)) = 'Keep a note under 1,000 characters.', s || ': the text is asked about first, as before';
  end loop;
  -- a new client with a note, which goes through the same function
  v := crm_client_add('{"name": "Zz Note New", "note": "Zz asked for a ring", "force": true}', 'Zz Clerk');
  assert zz_notes(v) = 1, 'a new client keeps the note';
end $$;

---------------------------------------------------------------- 3. at the same moment
create table zz_pid (pid int);
create function zz_meet(p_id text, p_keep text, p_end text) returns text language plpgsql as $$
declare v text; v_waits boolean := false;
begin
  perform dblink_exec('a', 'begin');
  perform 1 from dblink('a', format('select crm_merge(%L, %L, null, %L)::text', p_keep, p_id, 'Zz Boss')) as r(x text);
  assert dblink_send_query('b', format('select zz_note(%L)', p_id)) = 1, 'the note is sent';
  for i in 1 .. 200 loop
    v_waits := exists (select 1 from pg_locks where pid = (select pid from zz_pid) and not granted);
    exit when v_waits or dblink_is_busy('b') = 0;
    perform pg_sleep(0.01);
  end loop;
  perform dblink_exec('a', p_end);
  select r.x into v from dblink_get_result('b') as r(x text);
  perform 1 from dblink_get_result('b') as r(x text);   -- the closing empty result, so the session can be used again
  return case when v_waits then 'waited, ' else 'did not wait, ' end || v;
end $$;
select format('host=%s port=%s dbname=%s user=%s', split_part(current_setting('unix_socket_directories'), ',', 1), current_setting('port'), current_database(), current_user) as conninfo \gset
insert into crm_clients(client_id, record_type, record_state, name_confirmed) select 'ZZN-r' || x, 'client', 'open', 'Zz Meet ' || x from generate_series(1, 3) x;
select dblink_connect('a', :'conninfo') as x, dblink_connect('b', :'conninfo') as y \gset
select dblink_exec('a', 'set statement_timeout = ''8s''') as x, dblink_exec('b', 'set statement_timeout = ''8s''') as y \gset
insert into zz_pid select x from dblink('b', 'select pg_backend_pid()') r(x int);
do $$
declare v text;
begin
  v := zz_meet('ZZN-r1', 'ZZN-r2', 'commit');
  assert v = 'waited, ' || zz_no('ZZN-r2') and zz_notes('ZZN-r1') = 0, 'a note during the merge: ' || v;
  v := zz_meet('ZZN-r2', 'ZZN-r3', 'rollback');
  assert v = 'waited, ok' and zz_notes('ZZN-r2') = 1, 'a merge that is given up: ' || v;
end $$;
select dblink_disconnect('a') as x, dblink_disconnect('b') as y \gset

\c template1
set client_min_messages = warning;
drop database zz_crm_t6 with (force);
\set QUIET off
select 'crm_t6 ok' as result;

-- The Catalogue assistant's own right (20270126_ast_02_right.sql): "Ask the assistant" opens it with "See the Catalogue",
-- "Manage the Catalogue" no longer does; the step's first run gives it to whoever had the assistant and a second run does
-- not give it again; the right in Access; the undo twice and the step once more. Invented people only (Zz). Rolled back:
-- nothing here commits.
\set QUIET on
\set rollback_body `sed -E '/^(begin|commit);[[:space:]]*$/d; /^notify /d' db/rollback/ast_02_right_rollback.sql`
\set migration_body `db/dev/make_paste.sh --body "$(ls db/migrations/20270126_ast_02_right.sql db/migrations/archive/20270126_ast_02_right.sql 2>/dev/null | head -1)" | sed -E '/^(begin|commit);[[:space:]]*$/d'`
begin;
set local client_min_messages = warning;

-- ---- as it was before the step: no column
:rollback_body
;
:rollback_body
;
do $$
begin
  assert not exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'board_users' and column_name = 'can_ask_assistant'), 'undo: the column is gone';
  assert not 'can_ask_assistant' = any (acc_right_keys()), 'undo: the right is gone';
end $$;
create temp table zz_before on commit drop as select p.oid::regprocedure::text n, md5(p.prosrc) h from pg_proc p where p.pronamespace = 'public'::regnamespace;
insert into board_users(name, signin_hash, active, can_view_catalogue, can_manage_catalogue) values
  ('Zz Had', 'zz-hash-ar-1', true, true, true), ('Zz Taken', 'zz-hash-ar-2', true, true, true),
  ('Zz Looks', 'zz-hash-ar-3', true, true, false), ('Zz Blind', 'zz-hash-ar-4', true, false, true);

-- ---- the first run: whoever sees and manages the Catalogue gets the right, nobody else
:migration_body
;
do $$
begin
  assert (select column_default = 'false' and is_nullable = 'NO' from information_schema.columns where table_schema = 'public' and table_name = 'board_users' and column_name = 'can_ask_assistant'), 'off by default';
  assert (select string_agg(name, ',' order by name) from board_users where name like 'Zz %' and can_ask_assistant) = 'Zz Had,Zz Taken', 'who had it keeps it';
  assert not exists (select 1 from board_users where can_ask_assistant and not (can_view_catalogue and can_manage_catalogue)), 'nobody else';
  assert (select count(*) from pg_proc p join zz_before z on z.n = p.oid::regprocedure::text where p.pronamespace = 'public'::regnamespace and z.h <> md5(p.prosrc)) = 3, 'three functions change';
end $$;

-- ---- the right in Access, in the Catalogue's group
do $$
begin
  assert array_position(acc_right_keys(), 'can_ask_assistant') = array_position(acc_right_keys(), 'can_reserve_pieces') + 1, 'its place in Access';
end $$;

-- ---- taken away, and the step run again: not given again, to them or to a new holder of "Manage the Catalogue"
update board_users set can_ask_assistant = false where name = 'Zz Taken';
insert into board_users(name, signin_hash, active, can_view_catalogue, can_manage_catalogue) values ('Zz Later', 'zz-hash-ar-5', true, true, true);
:migration_body
;
do $$
begin
  assert (select string_agg(name, ',' order by name) from board_users where name like 'Zz %' and can_ask_assistant) = 'Zz Had', 'the step again gives nothing';
end $$;

-- ---- who may ask
do $$
declare t text;
begin
  update ast_settings set enabled = true, daily_limit = 40, monthly_usd = 20;
  delete from ast_log;
  insert into board_users(name, signin_hash, active, can_view_catalogue, can_manage_catalogue, can_ask_assistant) values
    ('Zz Asks', 'zz-hash-ar-6', true, true, false, true), ('Zz Unseeing', 'zz-hash-ar-7', true, false, true, true),
    ('Zz Gone', 'zz-hash-ar-8', false, true, true, true);
  assert ast_status('Zz Asks') = '{"on":true,"left":40}', 'view and ask: ' || ast_status('Zz Asks')::text;
  assert (ast_begin('Zz Asks', gen_random_uuid(), 'en', 'Zz question')->>'ok')::boolean, 'view and ask may ask';
  -- manage without ask; no view; switched off
  foreach t in array array['Zz Taken', 'Zz Later', 'Zz Looks', 'Zz Unseeing', 'Zz Gone'] loop
    assert ast_status(t) = '{"on":false,"left":0}' and ast_begin(t, gen_random_uuid(), 'en', 'Zz question') = '{"ok":false,"reason":"right"}', 'no right: ' || t;
  end loop;
end $$;

-- ---- given and taken in Access, at once, and written down
do $$
declare v_id uuid := (select id from board_users where name = 'Zz Looks'); j jsonb;
begin
  insert into board_users(name, signin_hash, active, can_manage_access) values ('Zz Admin', 'zz-hash-ar-9', true, true);
  j := acc_set_right('Zz Admin', v_id, 'can_ask_assistant', true);
  assert (j->'rights'->>'can_ask_assistant')::boolean, 'Access shows it: ' || j::text;
  assert (ast_status('Zz Looks')->>'on')::boolean, 'given in Access';
  perform acc_set_right('Zz Admin', v_id, 'can_ask_assistant', false);
  assert not (ast_status('Zz Looks')->>'on')::boolean, 'taken in Access';
  assert (select count(*) from acc_log where person_id = v_id and field = 'can_ask_assistant') = 2, 'both in the history';
  assert (select count(*) from lock_open_objects()) = 0, 'nothing open';
end $$;

-- ---- the undo: the old rule holds again (view and manage); the step once more
:rollback_body
;
do $$
declare t text;
begin
  assert not exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'board_users' and column_name = 'can_ask_assistant'), 'undo after use: the column is gone';
  assert not 'can_ask_assistant' = any (acc_right_keys()), 'undo after use: the right is gone';
  -- sees and manages: may ask, also who had "Ask the assistant" taken away
  foreach t in array array['Zz Had', 'Zz Taken', 'Zz Later'] loop
    assert (ast_status(t)->>'on')::boolean, 'undo, view and manage is on: ' || t;
    assert (ast_begin(t, gen_random_uuid(), 'en', 'Zz question')->>'ok')::boolean, 'undo, view and manage may ask: ' || t;
  end loop;
  -- view without manage (also who was given the right); no view; switched off
  foreach t in array array['Zz Looks', 'Zz Asks', 'Zz Unseeing', 'Zz Gone'] loop
    assert ast_status(t) = '{"on":false,"left":0}' and ast_begin(t, gen_random_uuid(), 'en', 'Zz question') = '{"ok":false,"reason":"right"}', 'undo, no right: ' || t;
  end loop;
end $$;
:migration_body
;
do $$
begin
  assert 'can_ask_assistant' = any (acc_right_keys()) and (select count(*) from lock_open_objects()) = 0, 'the step after an undo';
end $$;
\set QUIET off
select 'ast_t2_right ok' as result;
rollback;

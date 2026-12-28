-- The Catalogue assistant, the database step (20270125_ast_01_assistant.sql): the switch, the right, the daily limit and
-- the Tashkent day, the month's budget, the earlier turns of a conversation, a question run, feedback, the 90 days of the
-- log, the lock; then the step run again, the undo twice and the step once more. Invented people and words only (Zz).
-- A time of day is tested with rows written with their own "at". Rolled back: nothing here commits.
\set QUIET on
\set rollback_body `sed -E '/^(begin|commit);[[:space:]]*$/d; /^notify /d' db/rollback/ast_01_assistant_rollback.sql`
\set migration_body `db/dev/make_paste.sh --body "$(ls db/migrations/20270125_ast_01_assistant.sql db/migrations/archive/20270125_ast_01_assistant.sql 2>/dev/null | head -1)" | sed -E '/^(begin|commit);[[:space:]]*$/d'`
begin;
set local client_min_messages = warning;
-- a line of the log as it would stand: who, when, the month's money, the conversation and its answer
create function pg_temp.zz_row(p_actor text, p_at timestamptz, p_usd numeric default 0, p_conv uuid default gen_random_uuid(),
  p_question text default 'Zz question', p_answer text default null) returns bigint language sql as $$
  insert into public.ast_log(at, actor, conversation, lang, model, question, answer, usd)
  values (p_at, p_actor, p_conv, 'en', 'claude-sonnet-5-6', p_question, p_answer, p_usd) returning id $$;
create function pg_temp.zz_ask(p_actor text, p_conv uuid default gen_random_uuid(), p_model text default null) returns jsonb language sql as $$
  select public.ast_begin(p_actor, p_conv, 'en', 'Zz question', p_model) $$;
create function pg_temp.zz_questions(p jsonb) returns text language sql as $$
  select coalesce(string_agg(t->>'question', ',' order by n), '') from jsonb_array_elements(p->'turns') with ordinality x(t, n) $$;

do $$
declare
  -- the start of today in Tashkent
  day0 constant timestamptz := date_trunc('day', now() at time zone 'Asia/Tashkent') at time zone 'Asia/Tashkent';
  month0 constant timestamptz := date_trunc('month', now() at time zone 'Asia/Tashkent') at time zone 'Asia/Tashkent';
  c constant uuid := '00000000-0000-4000-8000-000000000001';
  j jsonb; n int; v_id bigint; v_other bigint; t text;
begin
  insert into board_users(name, signin_hash, active, can_view_catalogue, can_manage_catalogue, can_ask_assistant) values
    ('Zz Asker', 'zz-hash-ast-1', true, true, true, true), ('Zz Second', 'zz-hash-ast-2', true, true, false, true),
    ('Zz Viewer', 'zz-hash-ast-3', true, true, true, false), ('Zz Blind', 'zz-hash-ast-4', true, false, true, true),
    ('Zz Gone', 'zz-hash-ast-5', false, true, true, true);

  -- ---- closed to the outside, the service's own
  foreach t in array array['ast_status(text)', 'ast_begin(text,uuid,text,text,text)', 'ast_finish(bigint,jsonb)', 'ast_feedback(bigint,text,boolean,text)'] loop
    assert not has_function_privilege('anon', 'public.' || t, 'execute') and not has_function_privilege('authenticated', 'public.' || t, 'execute')
       and has_function_privilege('service_role', 'public.' || t, 'execute'), 'who may run ' || t;
  end loop;
  assert (select count(*) from lock_open_objects()) = 0, 'nothing open';
  assert (select count(*) from pg_class where oid in ('public.ast_settings'::regclass, 'public.ast_notes'::regclass, 'public.ast_log'::regclass) and relrowsecurity) = 3, 'row security';

  -- ---- off by default
  assert (select count(*) = 1 and bool_and(not enabled and model = 'claude-sonnet-5-6' and daily_limit = 40 and monthly_usd = 20) from ast_settings), 'the one row';
  assert ast_status('Zz Asker') = '{"on":false,"left":0}', 'off: ' || ast_status('Zz Asker')::text;
  assert pg_temp.zz_ask('Zz Asker') = '{"ok":false,"reason":"off"}', 'off: ' || pg_temp.zz_ask('Zz Asker')::text;
  assert (select count(*) from ast_log) = 0, 'a refused question is not logged';

  -- ---- the right: "See the Catalogue", the assistant's own and an active person
  update ast_settings set enabled = true;
  foreach t in array array['Zz Viewer', 'Zz Blind', 'Zz Gone', 'Zz Nobody'] loop
    assert pg_temp.zz_ask(t) = '{"ok":false,"reason":"right"}' and ast_status(t) = '{"on":false,"left":0}', 'no right: ' || t;
  end loop;
  assert (select count(*) from ast_log) = 0, 'nothing logged without the right';

  -- ---- an accepted question: the answer, the log line, the lock on the settings row
  assert ast_status('Zz Asker') = '{"on":true,"left":40}', 'on: ' || ast_status('Zz Asker')::text;
  delete from ast_settings; insert into ast_settings(id, enabled) values (1, true);  -- a new row, locked by nobody (an update keeps this transaction's earlier lock)
  assert (select xmax::text = '0' from ast_settings), 'the row is not locked yet';
  j := ast_begin('Zz Asker', c, 'ru', 'Zz first question');
  assert (select xmax::text <> '0' from ast_settings), 'ast_begin locks the settings row';
  assert j - 'id' = '{"ok":true,"left":39,"model":"claude-sonnet-5-6","turns":[]}', 'accepted: ' || j::text;
  assert (select actor = 'Zz Asker' and conversation = c and lang = 'ru' and model = 'claude-sonnet-5-6' and question = 'Zz first question'
            and answer is null and usd = 0 and at = now() from ast_log where id = (j->>'id')::bigint), 'the line';

  -- ---- 40 a day: the 41st is refused, another person is not
  for n in 2..40 loop
    j := pg_temp.zz_ask('Zz Asker');
    assert (j->>'ok')::boolean and (j->>'left')::int = 40 - n, format('question %s: %s', n, j);
  end loop;
  assert pg_temp.zz_ask('Zz Asker') = '{"ok":false,"reason":"limit"}', 'the 41st';
  assert ast_status('Zz Asker') = '{"on":true,"left":0}', 'the button stays, none left';
  assert (select count(*) from ast_log where actor = 'Zz Asker') = 40, 'forty lines';
  assert (ast_status('Zz Second')->>'left')::int = 40, 'each person their own';

  -- ---- the Tashkent day: 23:59 and 00:01 are two days
  delete from ast_log;
  update ast_settings set daily_limit = 2;
  perform pg_temp.zz_row('Zz Asker', day0 - interval '1 minute');
  perform pg_temp.zz_row('Zz Asker', day0 - interval '1 minute');
  perform pg_temp.zz_row('Zz Asker', day0 + interval '1 minute');
  assert (ast_status('Zz Asker')->>'left')::int = 1, 'yesterday does not count: ' || ast_status('Zz Asker')::text;
  assert (pg_temp.zz_ask('Zz Asker')->>'left')::int = 0, 'the second of today';
  assert pg_temp.zz_ask('Zz Asker')->>'reason' = 'limit', 'the third of today';
  update ast_settings set daily_limit = 40;

  -- ---- the month's money, everybody's together; last month's does not count
  delete from ast_log;
  perform pg_temp.zz_row('Zz Second', month0 - interval '1 minute', 100);
  perform pg_temp.zz_row('Zz Second', month0 + interval '1 minute', 12.5);
  perform pg_temp.zz_row('Zz Gone', now(), 7.49);
  update ast_log set status = 'ok';
  j := pg_temp.zz_ask('Zz Asker');
  assert (j->>'ok')::boolean, 'under 20';
  perform ast_finish((j->>'id')::bigint, '{"status":"ok"}');
  assert (ast_status('Zz Asker')->>'on')::boolean, 'a button under 20';
  perform pg_temp.zz_row('Zz Gone', now(), 0.01);
  update ast_log set status = 'ok';
  assert pg_temp.zz_ask('Zz Asker') = '{"ok":false,"reason":"budget"}', 'at 20';
  assert not (ast_status('Zz Asker')->>'on')::boolean, 'no button without money';
  assert pg_temp.zz_ask('Zz Run', c, 'claude-haiku-5-5') = '{"ok":false,"reason":"budget"}', 'a question run has the same budget';

  -- ---- a question not finished yet holds 0.10 of the month's money until ast_finish puts its cost there
  delete from ast_log;
  perform pg_temp.zz_row('Zz Gone', now(), 19.89);
  update ast_log set status = 'ok';
  v_id := (pg_temp.zz_ask('Zz Asker')->>'id')::bigint;
  assert (ast_status('Zz Second')->>'on')::boolean, 'one on its way: 19.99';
  v_other := (pg_temp.zz_ask('Zz Second')->>'id')::bigint;
  assert v_id is not null and v_other is not null, 'under 20 with one on its way';
  assert pg_temp.zz_ask('Zz Asker') = '{"ok":false,"reason":"budget"}', 'two on their way: 20.09';
  assert not (ast_status('Zz Asker')->>'on')::boolean, 'no button while the money is held';
  perform ast_finish(v_id, '{"status":"error","usd":0}');
  perform ast_finish(v_other, '{"status":"slow","usd":0.02}');
  assert (ast_status('Zz Asker')->>'on')::boolean, 'a button again at 19.91';
  -- the budget nearly used: the second is refused while the first is unfinished, accepted after it cost little
  update ast_log set usd = 19.95 where actor = 'Zz Gone';
  update ast_log set usd = 0 where actor <> 'Zz Gone';
  v_id := (pg_temp.zz_ask('Zz Asker')->>'id')::bigint;
  assert v_id is not null, 'the first at 19.95';
  assert pg_temp.zz_ask('Zz Second') = '{"ok":false,"reason":"budget"}', 'the second while the first is on its way';
  perform ast_finish(v_id, '{"answer":"Zz","status":"ok","usd":0.01}');
  assert (pg_temp.zz_ask('Zz Second')->>'ok')::boolean, 'the next after a small cost';

  -- ---- turns: the last 6 answered of this conversation, this actor, 8 hours; oldest first
  delete from ast_log;
  for n in 1..8 loop
    perform pg_temp.zz_row('Zz Asker', now() - (9 - n) * interval '10 minutes', 0, c, 'q' || n, 'a' || n);
  end loop;
  perform pg_temp.zz_row('Zz Asker', now() - interval '1 minute', 0, c, 'unanswered');
  perform pg_temp.zz_row('Zz Asker', now() - interval '1 minute', 0, gen_random_uuid(), 'another conversation', 'x');
  perform pg_temp.zz_row('Zz Second', now() - interval '1 minute', 0, c, 'another person', 'x');
  j := pg_temp.zz_ask('Zz Asker', c);
  assert pg_temp.zz_questions(j) = 'q3,q4,q5,q6,q7,q8', 'turns: ' || pg_temp.zz_questions(j);
  assert j->'turns'->0 = '{"question":"q3","answer":"a3","found_ids":[]}', 'a turn: ' || (j->'turns'->0)::text;
  assert pg_temp.zz_questions(pg_temp.zz_ask('Zz Second', c)) = 'another person', 'never another actor''s';
  update ast_log set at = now() - interval '8 hours 1 minute' where question in ('q1', 'q2', 'q3', 'q4', 'q5', 'q6', 'q7');
  j := pg_temp.zz_ask('Zz Asker', c);
  assert pg_temp.zz_questions(j) = 'q8', 'eight hours: ' || pg_temp.zz_questions(j);

  -- ---- finish
  delete from ast_log;
  v_id := (pg_temp.zz_ask('Zz Asker', c)->>'id')::bigint;
  perform ast_finish(v_id, '{"answer":"Zz answer","status":"ok","card_ids":["ZZ-A"],"found_ids":["ZZ-A","ZZ-B"],"lookups":[{"tool":"find_pieces"}],"usd":0.0123,"ms":4200}');
  assert (select answer = 'Zz answer' and status = 'ok' and card_ids = '{ZZ-A}' and found_ids = '{ZZ-A,ZZ-B}' and lookups = '[{"tool":"find_pieces"}]'
            and usd = 0.0123 and ms = 4200 from ast_log where id = v_id), 'what finish writes';
  assert pg_temp.zz_ask('Zz Asker', c)->'turns' = '[{"question":"Zz question","answer":"Zz answer","found_ids":["ZZ-A","ZZ-B"]}]', 'the next question sees it';
  v_other := (pg_temp.zz_ask('Zz Second')->>'id')::bigint;
  perform ast_finish(v_other, '{"status":"slow","card_ids":null}');
  assert (select answer is null and status = 'slow' and card_ids = '{}' and found_ids = '{}' and lookups is null and usd = 0 and ms is null from ast_log where id = v_other), 'a question without an answer';

  -- ---- feedback: one's own answer only
  assert ast_feedback(v_id, 'Zz Second', false, 'Zz not mine') = false, 'another person''s';
  assert (select helpful is null and feedback is null from ast_log where id = v_id), 'nothing changed';
  assert ast_feedback(-1, 'Zz Asker', true, null) = false, 'no such line';
  assert ast_feedback(v_id, 'Zz Asker', false, ' Zz wrong size '), 'one''s own';
  assert (select not helpful and feedback = 'Zz wrong size' from ast_log where id = v_id), 'not right, and why';
  assert ast_feedback(v_id, 'Zz Asker', true, null), 'again';
  assert (select helpful and feedback is null from ast_log where id = v_id), 'changed their mind';

  -- ---- a question run: no switch, no right, no daily limit; the actor as given, the model asked for
  update ast_settings set enabled = false, daily_limit = 0;
  j := pg_temp.zz_ask('Zz Run', c, 'claude-haiku-5-5');
  assert (j->>'ok')::boolean and j->>'model' = 'claude-haiku-5-5' and (j->>'left')::int = 0 and j->'turns' = '[]', 'a run: ' || j::text;
  assert (select actor = 'Zz Run' and model = 'claude-haiku-5-5' from ast_log where id = (j->>'id')::bigint), 'as given';
  assert (pg_temp.zz_ask('Zz Run', c, 'claude-sonnet-5-6')->>'ok')::boolean, 'the other model';
  n := (select count(*) from ast_log);
  begin
    perform pg_temp.zz_ask('Zz Run', c, 'zz-model');
    raise exception using errcode = 'ZZRAN';
  exception when raise_exception then assert sqlerrm = 'Unknown model.', sqlerrm; end;
  assert (select count(*) from ast_log) = n, 'nothing logged for an unknown model';
  -- without the settings row everything is off, a question run too
  delete from ast_settings;
  assert pg_temp.zz_ask('Zz Run', c, 'claude-haiku-5-5') = '{"ok":false,"reason":"off"}', 'a run without the row: ' || pg_temp.zz_ask('Zz Run', c, 'claude-haiku-5-5')::text;
  assert pg_temp.zz_ask('Zz Second') = '{"ok":false,"reason":"off"}' and ast_status('Zz Second') = '{"on":false,"left":0}', 'a person without the row';
  assert (select count(*) from ast_log) = n, 'nothing logged without the row';
  insert into ast_settings(id) values (1);
  -- the model of the settings row
  update ast_settings set enabled = true, daily_limit = 40, model = 'claude-haiku-5-5';
  assert pg_temp.zz_ask('Zz Second')->>'model' = 'claude-haiku-5-5', 'the chosen model';

  -- ---- the log is kept 90 days
  delete from ast_log;
  perform pg_temp.zz_row('Zz Second', now() - interval '91 days', 0, c, 'old');
  perform pg_temp.zz_row('Zz Second', now() - interval '89 days', 0, c, 'kept');
  perform ast_status('Zz Nobody');
  assert (select string_agg(question, ',') from ast_log) = 'kept', 'ninety days: ' || (select string_agg(question, ',') from ast_log);
end $$;

-- ---- the service's own role can do it all
update ast_settings set enabled = true;
set local role service_role;
do $$
declare v_id bigint := (ast_begin('Zz Asker', gen_random_uuid(), 'en', 'Zz question')->>'id')::bigint;
begin
  perform ast_finish(v_id, '{"answer":"Zz","status":"ok"}');
  assert ast_feedback(v_id, 'Zz Asker', true, null) and (ast_status('Zz Asker')->>'on')::boolean, 'as the service';
end $$;
reset role;

-- ---- the step again keeps what is there; the undo twice; the step once more
create temp table zz_fns on commit drop as select p.oid::regprocedure::text n, md5(p.prosrc) h, p.proacl::text a from pg_proc p where p.pronamespace = 'public'::regnamespace;
insert into ast_notes(key, title, body_en, body_ru) values ('zz-note', 'Zz note', 'Zz words', 'Zz слова');
:migration_body
;
do $$
begin
  assert (select enabled and model = 'claude-haiku-5-5' from ast_settings) and (select not approved from ast_notes where key = 'zz-note') and (select count(*) from ast_log) = 2, 'the step again changes nothing';
end $$;
:rollback_body
;
:rollback_body
;
do $$
begin
  assert to_regclass('public.ast_settings') is null and to_regclass('public.ast_notes') is null and to_regclass('public.ast_log') is null
     and not exists (select 1 from pg_proc where pronamespace = 'public'::regnamespace and proname like 'ast\_%'), 'undo: gone';
end $$;
:migration_body
;
do $$
begin
  assert (select count(*) from pg_proc p join zz_fns z on z.n = p.oid::regprocedure::text and z.h = md5(p.prosrc) and z.a is not distinct from p.proacl::text where p.pronamespace = 'public'::regnamespace) = (select count(*) from zz_fns), 'the step after an undo: the same functions';
  assert (select not enabled from ast_settings) and (select count(*) from lock_open_objects()) = 0, 'off again, and closed';
end $$;
\set QUIET off
select 'ast_t1_assistant ok' as result;
rollback;

-- Access, wave 6 (20270110_acc_w6_01_access.sql), part 3: the whole History, the Logins figures, the tool table.
-- Invented fixtures only (people "Zz T9 ..."). Each part is its own transaction, rolled back.
create function pg_temp.zz_err(p_sql text) returns text language plpgsql as $$
begin execute p_sql; return null; exception when others then return sqlerrm; end $$;
create function pg_temp.zz_id(p_name text) returns uuid language sql as $$ select id from board_users where name = p_name $$;
create function pg_temp.zz_people() returns void language plpgsql as $$
begin
  insert into board_users(name, signin_hash, active, can_manage_access, can_view_logins) values
    ('Zz T9 Boss', 'zz-t9-hash-1', true, true, true), ('Zz T9 Rita', 'zz-t9-hash-3', true, false, false), ('QA Zz T9 Till', 'zz-t9-hash-4', true, false, false), ('Claude Zz T9', 'zz-t9-hash-5', true, false, false);
  delete from acc_log; delete from usage_logins;
end $$;

-- ---- 6. History
begin;
do $$
declare d jsonb; a jsonb; seen bigint[] := '{}'; b bigint; n int := 0; r uuid; boss uuid;
begin
  perform pg_temp.zz_people();
  r := pg_temp.zz_id('Zz T9 Rita'); boss := pg_temp.zz_id('Zz T9 Boss');
  insert into acc_log (at, actor, person_id, person, action, field, old_value, new_value)
    select now() - make_interval(mins => 400 - g), 'Zz T9 Boss', case when g % 2 = 0 then r else boss end, case when g % 2 = 0 then 'Zz T9 Rita' else 'Zz T9 Boss' end, 'profile', 'role', g::text, (g + 1)::text
      from generate_series(1, 277) g;
  d := acc_snapshot('Zz T9 Boss');
  assert jsonb_array_length(d->'history') = 200 and (d->>'log_total')::int = 277, 'the first answer: 200 lines and how many there are: ' || coalesce(d->>'log_total', 'no total');
  assert (select array_agg(k order by k) from jsonb_object_keys(d) k) = array['history', 'log_total', 'me', 'people', 'rights'], 'and nothing else is new in it';
  -- from the end of the first answer on
  a := acc_history('Zz T9 Boss', null, (d->'history'->199->>'log_id')::bigint);
  assert jsonb_array_length(a->'rows') = 77 and a->'rows'->0->>'old_value' = '77' and (a->>'total')::int = 277, 'the rest: ' || jsonb_array_length(a->'rows');
  assert (select array_agg(k order by k) from jsonb_object_keys(a->'rows'->0) k) = (select array_agg(k order by k) from jsonb_object_keys(d->'history'->0) k), 'a line is the same in both';
  -- from the start, 100 at a time
  for g in 1 .. 5 loop
    a := acc_history('Zz T9 Boss', null, b);
    exit when jsonb_array_length(a->'rows') = 0;
    n := n + 1;
    seen := seen || (select array_agg((x->>'log_id')::bigint order by o) from jsonb_array_elements(a->'rows') with ordinality t(x, o)); b := seen[cardinality(seen)];
  end loop;
  assert n = 3 and seen = (select array_agg(log_id order by at desc, log_id desc) from acc_log), 'three answers hold every line once, in order: ' || cardinality(seen);
  -- one person
  a := acc_history('Zz T9 Boss', r, null);
  assert jsonb_array_length(a->'rows') = 100 and (a->>'total')::int = 138 and not exists (select 1 from jsonb_array_elements(a->'rows') x where x->>'person_id' <> r::text), 'one person''s: ' || (a->>'total');
  a := acc_history('Zz T9 Boss', r, (a->'rows'->99->>'log_id')::bigint);
  assert jsonb_array_length(a->'rows') = 38, 'and the rest of them';
  assert pg_temp.zz_err(format('select acc_history(%L, %L, null)', 'Zz T9 Boss', gen_random_uuid())) = 'That person was not found.', 'an unknown person';
  assert pg_temp.zz_err('select acc_history(''Zz T9 Rita'', null, null)') like '%does not have access%' and pg_temp.zz_err(format('select acc_history(%L, %L, null)', 'Zz T9 Rita', r)) like '%does not have access%'
     and pg_temp.zz_err('select acc_history(''Nobody'', null, null)') like '%does not have access%', 'only for administrators, one''s own lines too';
  assert not has_function_privilege('anon', 'public.acc_history(text,uuid,bigint)', 'execute') and not has_function_privilege('authenticated', 'public.acc_history(text,uuid,bigint)', 'execute'), 'closed to the page';
  raise notice 'part 6 ok';
end $$;
rollback;

-- ---- 7. Logins
begin;
do $$
declare d jsonb; x jsonb; t timestamptz := now();
begin
  perform pg_temp.zz_people();
  insert into usage_logins (at, who, tool, is_test) values
    (t - interval '40 days', 'Zz T9 Rita', 'crm', false), (t - interval '3 days', 'Zz T9 Rita', 'tasks', false), (t - interval '1 minute', 'Zz T9 Boss', 'access', false),
    -- test logins: marked, or written before the mark; none counts, whatever the mark says
    (t - interval '90 days', 'QA Zz T9 Till', 'registry', false), (t - interval '1 day', 'QA Zz T9 Till', 'registry', false), (t - interval '2 days', 'QA Zz T9 Gone', 'crm', false),
    (t - interval '80 days', 'Claude Zz T9', 'crm', false), (t - interval '1 day', 'Claude Zz T9', 'crm', true), (t - interval '2 days', 'claude zz t9 old', 'crm', false);
  d := usage_report(7);
  assert (select jsonb_agg(r->>'who' order by o) from jsonb_array_elements(d->'recent') with ordinality z(r, o)) = '["Zz T9 Boss", "Zz T9 Rita"]', 'the latest sign-ins keep to the period: ' || (d->'recent')::text;
  assert jsonb_array_length(usage_report(90)->'recent') = 3, 'a longer period has the older one';
  assert not exists (select 1 from jsonb_array_elements(d->'people') r where r->>'name' ~* '^(qa|claude) '), 'no test login among the people: ' || (select string_agg(r->>'name', ', ') from jsonb_array_elements(d->'people') r);
  assert (select sum((r->>'logins')::int) from jsonb_array_elements(d->'daily') r) = 2 and (select sum((r->>'people')::int) from jsonb_array_elements(d->'daily') r) = 2, 'nor in the days: ' || (d->'daily')::text;
  assert (d->>'since')::timestamptz = t - interval '40 days', 'nor in the first day of the log: ' || (d->>'since');
  select r into x from jsonb_array_elements(d->'people') r where r->>'name' = 'Zz T9 Rita';
  assert (x->>'logins_n')::int = 1 and x->>'last_tool' = 'tasks' and (x->'tools'->'crm'->>'last_at')::timestamptz = t - interval '40 days', 'a person''s last visit is of the whole log, as before: ' || x::text;
  raise notice 'part 7 ok';
end $$;
rollback;

-- ---- 11. The tool table
begin;
do $$
declare a app_tools%rowtype;
begin
  select * into a from app_tools where id = 'access';
  assert a.no_right = 'grey' and a.active and a.open_rights = '{can_manage_access}', 'Access is greyed, not hidden, for those without the right; the right is the same: ' || a.no_right;
  assert (select desc_ru from app_tools where id = 'tasks') = 'Кто что делает и к какому сроку, в бутике и в бэк-офисе.', 'Tasks in Russian';
  assert not exists (select 1 from app_tools t where to_jsonb(t)::text ~ '[—–]'), 'no long dash in the table';
  raise notice 'part 11 ok';
end $$;
rollback;
select 'acc_t9_history_logins_tools ok' as result;

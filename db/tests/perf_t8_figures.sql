-- Performance, wave 6, slice 6.5b (20270108_perf_w6_01_figures): the three changes the owner asked for on 24 Dec 2026.
--   1. one new client, one bonus, from January 2027 on: the first receipt of the client's first day, and its seller;
--   2. My performance shows dollars at 12 000, whatever rate the month has typed;
--   3. a year is complete only when it is over (Tashkent).
-- Then perf_periods, the rights, the undo file and the step twice. That everything else is as it was: perf_t9_same_answers.
-- Invented people, clients and sums (Zz8 names). The programme is read from the month, so the days are those of December
-- 2026 and January 2027 on purpose. Rolled back.
\set QUIET on
\set rollback_figures_body `sed -E '/^(begin|commit);[[:space:]]*$/d; /^notify /d' db/rollback/perf_w6_01_figures_rollback.sql`
\set figures_body `db/dev/make_paste.sh --body "$(ls db/migrations/20270108_perf_w6_01_figures.sql db/migrations/archive/20270108_perf_w6_01_figures.sql 2>/dev/null | head -1)" | sed -E '/^(begin|commit);[[:space:]]*$/d'`
begin;
set local client_min_messages = warning;

insert into board_users(name, signin_hash, active, sells, crm_rep_label, can_view_performance, can_edit_performance, can_view_my_performance, can_view_manager_kpis) values
  ('Zz8 Chief', 'zz8-h-0', true, false, null, true, true, true, true), ('Zz8 Ann', 'zz8-h-1', true, true, 'Ann Zz8', false, false, true, false), ('Zz8 Bee', 'zz8-h-2', true, true, 'Bee Zz8', false, false, true, false);
insert into crm_clients(client_id, record_type, name_colibri) select 'ZZ8-' || g, 'client', 'Zz8 Client ' || g from generate_series(1, 20) g;
insert into perf_basis_rules(kind, pattern, basis) values ('note', 'zz8staff', 'staff');
insert into perf_schemes(valid_from, name, rules) values ('2026-10-01', 'Zz8 scheme', '{"bands":[],"programmes":[
  {"key":"newc","label":"New client","pays":100000,"max":20,"rule":{"kind":"lifecycle","value":"new"}},
  {"key":"ret","label":"Repeat client","pays":10000,"max":20,"rule":{"kind":"lifecycle","value":"returning"}},
  {"key":"back","label":"Client back","pays":50000,"max":20,"rule":{"kind":"lifecycle","value":"recaptured"}}]}');

-- one ticket with one line; p_at is when it reached the database: for the till the moment of posting
create function pg_temp.tk(p_no text, p_day date, p_who text, p_cl text, p_net numeric default 10000000, p_src text default 'delardi', p_at timestamptz default null, p_kind text default 'sale', p_note text default null)
returns uuid language plpgsql as $$
declare t uuid;
begin
  insert into ops_tickets(store_id, source, ticket_no, sold_at, status, seller, client_id, loaded_at, note) values (1, p_src, p_no, p_day, 'posted', p_who, p_cl, coalesce(p_at, now()), p_note) returning ticket_id into t;
  insert into ops_ticket_lines(ticket_id, line_no, kind, item_name, qty, price_current, net, brand_raw) values (t, 1, p_kind, 'Zz', 1, p_net, p_net, 'Zz8 Brand');
  return t;
end $$;
-- what a programme counts from the tickets: "Ann n, Bee n"
create function pg_temp.auto(p_month date, p_key text) returns text language sql as $$
  select string_agg(split_part(s->>'seller', ' ', 1) || ' ' || (p->>'auto'), ', ' order by s->>'seller')
    from jsonb_array_elements(perf_incentive(p_month)->'sellers') s, jsonb_array_elements(s->'programmes') p where p->>'key' = p_key and s->>'seller' like '%Zz8' $$;
create function pg_temp.managers_new(p_month date) returns int language plpgsql as $$
declare c bigint; n int;
begin
  insert into perf_manager_cards(person_id, month, bonus, updated_by) select id, p_month, 1000000, 'Zz8 Chief' from board_users where name = 'Zz8 Chief' returning card_id into c;
  insert into perf_manager_lines(card_id, pos, kind, config, weight_pct) values (c, 1, 'new_clients', '{"target":1}', 100);
  n := (select (l->>'actual')::int from jsonb_array_elements(perf_managers('Zz8 Chief', p_month)->'cards') k, jsonb_array_elements(k->'lines') l where (k->>'card_id')::bigint = c);
  delete from perf_manager_cards where card_id = c;
  return n;
end $$;

-- ================================================================ 1. one new client, one bonus
do $$
declare d jsonb; m jsonb; t uuid; t2 uuid; v_life jsonb;
begin
  -- the same three clients in December 2026 and in January 2027
  for d in select jsonb_build_object('day', x.day, 'c', x.c, 'p', x.p) from (values ('2026-12-10', 0, 'A'), ('2027-01-10', 3, 'B')) x(day, c, p) loop
    -- one: two receipts, one seller. two: two receipts, two sellers. three: one receipt, and another a day later
    perform pg_temp.tk('Z8-' || (d->>'p') || '1', (d->>'day')::date, 'Zz8 Ann', 'ZZ8-' || ((d->>'c')::int + 1), 60000000, 'delardi', ((d->>'day') || ' 12:00+05')::timestamptz);
    perform pg_temp.tk('Z8-' || (d->>'p') || '2', (d->>'day')::date, 'Zz8 Ann', 'ZZ8-' || ((d->>'c')::int + 1), 20000000, 'delardi', ((d->>'day') || ' 12:05+05')::timestamptz);
    perform pg_temp.tk('Z8-' || (d->>'p') || '3', (d->>'day')::date, 'Zz8 Bee', 'ZZ8-' || ((d->>'c')::int + 2), 5000000, 'delardi', ((d->>'day') || ' 13:00+05')::timestamptz);
    perform pg_temp.tk('Z8-' || (d->>'p') || '4', (d->>'day')::date, 'Zz8 Ann', 'ZZ8-' || ((d->>'c')::int + 2), 7000000, 'delardi', ((d->>'day') || ' 15:00+05')::timestamptz);
    perform pg_temp.tk('Z8-' || (d->>'p') || '5', (d->>'day')::date, 'Zz8 Ann', 'ZZ8-' || ((d->>'c')::int + 3), 9000000, 'delardi', ((d->>'day') || ' 16:00+05')::timestamptz);
    perform pg_temp.tk('Z8-' || (d->>'p') || '6', (d->>'day')::date + 1, 'Zz8 Bee', 'ZZ8-' || ((d->>'c')::int + 3), 9000000);
    -- a walk-in without a client card
    perform pg_temp.tk('Z8-' || (d->>'p') || '7', (d->>'day')::date, 'Zz8 Ann', null, 1000000);
  end loop;
  assert pg_temp.auto('2026-12-01', 'newc') = 'Ann 4, Bee 1' and pg_temp.auto('2026-12-01', 'ret') = 'Ann 0, Bee 1', 'December 2026 stays: every receipt of the first day counts: ' || pg_temp.auto('2026-12-01', 'newc');
  assert pg_temp.auto('2027-01-01', 'newc') = 'Ann 2, Bee 1', 'from January 2027 a client counts once, for the seller of the first receipt: ' || pg_temp.auto('2027-01-01', 'newc');
  assert pg_temp.auto('2027-01-01', 'ret') = 'Ann 0, Bee 1', 'the second receipt of the day is no repeat client either, the next day''s is: ' || pg_temp.auto('2027-01-01', 'ret');
  assert pg_temp.managers_new('2026-12-01') = 3 and pg_temp.managers_new('2027-01-01') = 3, 'Managers counts each client once, as before; from January the sellers'' lines add up to the same 3';
  -- what it pays, and the same in My performance
  d := (select s from jsonb_array_elements(perf_incentive('2027-01-01')->'sellers') s where s->>'seller' = 'Ann Zz8');
  assert (d->>'programmes_total')::numeric = 200000 and (d->>'tickets')::int = 5 and (d->>'net')::numeric = 97000000, 'two bonuses, five tickets and all their sales: ' || d::text;
  perform perf_save_month(jsonb_build_object('month', '2027-01-01', 'plan_uzs', 200000000, 'fx', 13000, 'sellers', jsonb_build_array(
    jsonb_build_object('person_id', (select id from board_users where name = 'Zz8 Ann'), 'share_pct', 60), jsonb_build_object('person_id', (select id from board_users where name = 'Zz8 Bee'), 'share_pct', 40))), 'Zz8 Chief');
  assert perf_my('Zz8 Ann', '2027-01-01')->'programmes'->0 @> '{"key":"newc","count":2,"amount":200000}', 'My performance says the same: ' || (perf_my('Zz8 Ann', '2027-01-01')->'programmes')::text;
  -- the figures of the Month screen are about receipts and do not change
  m := perf_month('2027-01-01'); v_life := m->'cur'->'lifecycle';
  assert v_life->'new' = '{"tickets":5,"net":101000000}'::jsonb and v_life->'returning' = '{"tickets":1,"net":9000000}'::jsonb and v_life->'no_record' = '{"tickets":1,"net":1000000}'::jsonb and (m->'cur'->>'clients')::int = 3,
    'five receipts of new clients, as before: ' || v_life::text;
  assert (select count(*) from jsonb_array_elements(m->'tickets') x where x->>'lifecycle' = 'new') = 5, 'and in the list of tickets';
  assert v_life = perf_month('2026-12-01')->'cur'->'lifecycle', 'the same receipts, the same figures in both months';

  -- a count typed by hand still wins
  perform perf_save_payout('{"month":"2027-01-01","seller":"Zz8 Ann","programme_counts":{"newc":7}}', 'Zz8 Chief');
  assert (select p->>'auto' || ' ' || (p->>'count') from jsonb_array_elements(perf_incentive('2027-01-01')->'sellers') s, jsonb_array_elements(s->'programmes') p where s->>'seller' = 'Ann Zz8' and p->>'key' = 'newc') = '2 7', 'the typed count';

  -- ---- which receipt of the day is the first (February 2027: nothing but these)
  -- the till: the moment of posting, not the number
  perform pg_temp.tk('D-000900', '2027-02-01', 'Zz8 Ann', 'ZZ8-7', 1000000, 'delardi', '2027-02-01 11:00+05');
  perform pg_temp.tk('D-000901', '2027-02-01', 'Zz8 Bee', 'ZZ8-7', 1000000, 'delardi', '2027-02-01 10:59+05');
  assert pg_temp.auto('2027-02-01', 'newc') = 'Ann 0, Bee 1', 'posted first is first: ' || pg_temp.auto('2027-02-01', 'newc');
  -- posted in one moment: the number
  update ops_tickets set loaded_at = '2027-02-01 11:00+05' where ticket_no in ('D-000900', 'D-000901');
  assert pg_temp.auto('2027-02-01', 'newc') = 'Ann 1, Bee 0', 'the same moment: the lower number: ' || pg_temp.auto('2027-02-01', 'newc');
  -- Colibri comes in loads and has no time: the number, read as a number (999 before 1000), whenever it was loaded
  perform pg_temp.tk('1000', '2027-02-02', 'Zz8 Ann', 'ZZ8-8', 1000000, 'colibri', '2027-02-03 09:00+05');
  perform pg_temp.tk('999', '2027-02-02', 'Zz8 Bee', 'ZZ8-8', 1000000, 'colibri', '2027-02-04 09:00+05');
  assert pg_temp.auto('2027-02-01', 'newc') = 'Ann 1, Bee 1', 'the lower Colibri number is first: ' || pg_temp.auto('2027-02-01', 'newc');
  -- three receipts, three times: one bonus
  perform pg_temp.tk('D-000902', '2027-02-03', 'Zz8 Bee', 'ZZ8-9', 1000000, 'delardi', '2027-02-03 11:00+05'), pg_temp.tk('D-000903', '2027-02-03', 'Zz8 Ann', 'ZZ8-9', 1000000, 'delardi', '2027-02-03 12:00+05'),
          pg_temp.tk('D-000904', '2027-02-03', 'Zz8 Ann', 'ZZ8-9', 1000000, 'delardi', '2027-02-03 13:00+05');
  assert pg_temp.auto('2027-02-01', 'newc') = 'Ann 1, Bee 2', 'three receipts of a day, one bonus: ' || pg_temp.auto('2027-02-01', 'newc');
  -- voided: the receipt that stays is the first
  update ops_tickets set status = 'void', void_reason = 'zz', voided_by = 'Zz8 Chief', voided_at = now() where ticket_no = 'D-000902';
  assert pg_temp.auto('2027-02-01', 'newc') = 'Ann 2, Bee 1', 'a voided receipt is none: ' || pg_temp.auto('2027-02-01', 'newc');
  -- a refund or a staff sale before it is no purchase
  perform pg_temp.tk('D-000905', '2027-02-04', 'Zz8 Bee', 'ZZ8-10', 1000000, 'delardi', '2027-02-04 10:00+05', 'refund'), pg_temp.tk('D-000906', '2027-02-04', 'Zz8 Bee', 'ZZ8-10', 1000000, 'delardi', '2027-02-04 11:00+05', 'sale', 'zz8staff'),
          pg_temp.tk('D-000907', '2027-02-04', 'Zz8 Ann', 'ZZ8-10', 1000000, 'delardi', '2027-02-04 12:00+05');
  assert pg_temp.auto('2027-02-01', 'newc') = 'Ann 3, Bee 1', 'the first purchase counts, not what was left out before it: ' || pg_temp.auto('2027-02-01', 'newc');
  -- the first receipt has no seller: nobody's bonus until the ticket is corrected
  t := pg_temp.tk('D-000908', '2027-02-05', null, 'ZZ8-11', 1000000, 'delardi', '2027-02-05 10:00+05'); t2 := pg_temp.tk('D-000909', '2027-02-05', 'Zz8 Ann', 'ZZ8-11', 1000000, 'delardi', '2027-02-05 12:00+05');
  assert pg_temp.auto('2027-02-01', 'newc') = 'Ann 3, Bee 1' and pg_temp.managers_new('2027-02-01') = 5, 'no seller on the first receipt: in no line, the store still has the client: ' || pg_temp.auto('2027-02-01', 'newc');
  perform perf_mark_ticket(t, '{"seller":"Bee Zz8"}', 'Zz8 Chief');
  assert pg_temp.auto('2027-02-01', 'newc') = 'Ann 3, Bee 2' and pg_temp.managers_new('2027-02-01') = 5, 'corrected: the store''s and the sellers'' counts agree: ' || pg_temp.auto('2027-02-01', 'newc');
  -- a client back after a long time, two receipts a day: as before, only "new client" changes
  perform pg_temp.tk('990', '2026-03-01', 'Zz8 Ann', 'ZZ8-12', 1000000, 'colibri'), pg_temp.tk('D-000910', '2027-02-06', 'Zz8 Ann', 'ZZ8-12', 1000000), pg_temp.tk('D-000911', '2027-02-06', 'Zz8 Ann', 'ZZ8-12', 1000000);
  assert pg_temp.auto('2027-02-01', 'back') = 'Ann 2, Bee 0', 'a client back is counted by receipt, as before';
end $$;

-- ================================================================ 2. dollars at 12 000, 3. the year
do $$
declare d jsonb; y int := extract(year from now() at time zone 'Asia/Tashkent')::int; i int;
begin
  d := perf_my('Zz8 Ann', '2027-01-01');
  assert (d->>'fx')::numeric = 12000 and (d->>'target_usd')::numeric = 10000 and (d->>'sold_usd')::numeric = round(97000000 / 12000.0) and (d->>'to_go_usd')::numeric = round(23000000 / 12000.0), 'dollars at 12 000 in a month with 13 000 typed: ' || d::text;
  d := perf_month('2027-01-01');
  assert (d->>'fx')::numeric = 13000 and (d->>'large_from_uzs')::numeric = 130000000, 'the line of a large ticket keeps the month''s rate';

  -- the running year with a sale on its last day: compared whole, and not complete until it is over
  perform pg_temp.tk('Z8-Y0', make_date(y, 12, 31), 'Zz8 Ann', null, 3000000), pg_temp.tk('Z8-Y1', make_date(y - 1, 12, 31), 'Zz8 Ann', null, 2000000), pg_temp.tk('Z8-Y2', make_date(y - 30, 10, 5), 'Zz8 Ann', null, 1000000);
  d := perf_year(y);
  assert not (d->>'complete')::boolean and d->>'through' = make_date(y, 12, 1)::text and d->'ly' = d->'ly_full', 'the running year: ' || (d - 'months')::text;
  assert (perf_year(y - 1)->>'complete')::boolean, 'last year is over';
  assert not (perf_year(y - 30)->>'complete')::boolean and perf_year(y - 30)->>'through' = make_date(y - 30, 10, 1)::text, 'a year that is over and has no sale after October is compared to October, as before';
  assert (perf_year(y - 40)->>'complete')::boolean and not (perf_year(y + 5)->>'complete')::boolean, 'a year without a sale: whole when it is past, not when it is to come';

  -- ---- several periods in one reading are the periods one by one
  for i in 1..5 loop
    assert (select k.doc from perf_periods('{2027-01-01,2026-12-01,2026-12-10,2020-01-01,2027-03-01}', '{2027-02-01,2027-02-01,2026-12-11,2020-02-01,2027-03-01}') k where k.n = i)
         = perf_period((array['2027-01-01', '2026-12-01', '2026-12-10', '2020-01-01', '2027-03-01']::date[])[i], (array['2027-02-01', '2027-02-01', '2026-12-11', '2020-02-01', '2027-03-01']::date[])[i]), 'period ' || i;
  end loop;
  assert (select count(*) from perf_periods('{2027-01-01,2027-01-01}', '{2027-02-01,2027-02-01}')) = 2 and (select count(*) from perf_periods('{}', '{}')) = 0, 'one row per period asked for';
  assert (perf_period('2027-03-01', '2027-04-01') - 'lifecycle') @> '{"net":0,"tickets":0,"atv":null,"clients":0,"excluded":{"net":0,"tickets":0}}' and (select count(*) from jsonb_object_keys(perf_period('2027-03-01', '2027-04-01')->'lifecycle')) = 4, 'an empty month is zeros';

  -- ---- rights: the service only
  assert not has_function_privilege('anon', 'public.perf_periods(date[],date[],smallint)', 'execute') and not has_function_privilege('authenticated', 'public.perf_periods(date[],date[],smallint)', 'execute')
     and has_function_privilege('service_role', 'public.perf_periods(date[],date[],smallint)', 'execute'), 'perf_periods: the service only';
  assert not exists (select 1 from lock_open_objects() o where o.kind = 'function'), 'nothing is open to the outside roles';
  assert (select bool_and(p.prosecdef and p.provolatile = 's' and p.proconfig @> array['search_path=public, pg_temp']) from pg_proc p
           where p.pronamespace = 'public'::regnamespace and p.proname in ('perf_tickets', 'perf_periods', 'perf_period', 'perf_incentive', 'perf_month', 'perf_year', 'perf_brands', 'perf_my')), 'read-only, with a fixed search path';
end $$;

-- ================================================================ the undo file, and the step twice
create temp table z8_text on commit drop as select p.oid::regprocedure::text as f, md5(p.prosrc) as h from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname like 'perf\_%';
:rollback_figures_body
do $$ begin
  assert to_regprocedure('public.perf_periods(date[],date[],smallint)') is null and pg_temp.auto('2027-01-01', 'newc') = 'Ann 4, Bee 1'
     and (select (s->'programmes'->0->>'auto')::int from jsonb_array_elements(perf_incentive('2027-01-01')->'sellers') s where s->>'seller' = 'Ann Zz8') = 4, 'undone: every receipt of the first day again';
  assert (select count(*) from z8_text z join pg_proc p on p.oid = to_regprocedure(z.f) where md5(p.prosrc) <> z.h) = 7, 'seven functions as they were before';
end $$;
:figures_body
:figures_body
do $$ begin
  assert not exists (select 1 from z8_text z left join pg_proc p on p.oid = to_regprocedure(z.f) where p.oid is null or md5(p.prosrc) <> z.h), 'the step again, twice: today''s texts';
  assert not exists (select 1 from lock_open_objects() o where o.kind = 'function') and pg_temp.auto('2027-01-01', 'newc') = 'Ann 2, Bee 1', 'and today''s counts';
end $$;
select 'perf_t8_figures ok' as result;
rollback;

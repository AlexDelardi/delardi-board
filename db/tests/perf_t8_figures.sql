-- Performance, wave 6, slice 6.5b (20270108_perf_w6_01_figures): the changes the owner asked for on 24 and 25 Dec 2026.
--   1. one new client, one bonus, from January 2027 on: the first receipt of the client's first day, and its seller;
--      and the same for a client who is back after a long time (recaptured): the first receipt of the day of return;
--   2. My performance shows dollars at 12 000, whatever rate the month has typed;
--   3. a year is complete only when it is over (Tashkent), and a year that is over is compared whole, also when its last
--      months had no sale: the bridge, the plan and last year's figure start from the same sums as "the whole year", and
--      Brands sets such a year against the same whole last year as the Year screen;
--   4. My performance cuts the store's share of its target to two decimals of a percent and never rounds it up: 84.996% is
--      not 85%, the step of the factor beside it (Managers cuts the same way; the estimate itself stays as it was).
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
insert into crm_clients(client_id, record_type, name_colibri) select 'ZZ8-' || g, 'client', 'Zz8 Client ' || g from generate_series(1, 42) g;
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
create function pg_temp.managers(p_month date, p_kind text) returns int language plpgsql as $$
declare c bigint; n int;
begin
  insert into perf_manager_cards(person_id, month, bonus, updated_by) select id, p_month, 1000000, 'Zz8 Chief' from board_users where name = 'Zz8 Chief' returning card_id into c;
  insert into perf_manager_lines(card_id, pos, kind, config, weight_pct) values (c, 1, p_kind, '{"target":1}', 100);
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
  assert pg_temp.managers('2026-12-01', 'new_clients') = 3 and pg_temp.managers('2027-01-01', 'new_clients') = 3, 'Managers counts each client once, as before; from January the sellers'' lines add up to the same 3';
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
  assert pg_temp.auto('2027-02-01', 'newc') = 'Ann 3, Bee 1' and pg_temp.managers('2027-02-01', 'new_clients') = 5, 'no seller on the first receipt: in no line, the store still has the client: ' || pg_temp.auto('2027-02-01', 'newc');
  perform perf_mark_ticket(t, '{"seller":"Bee Zz8"}', 'Zz8 Chief');
  assert pg_temp.auto('2027-02-01', 'newc') = 'Ann 3, Bee 2' and pg_temp.managers('2027-02-01', 'new_clients') = 5, 'corrected: the store''s and the sellers'' counts agree: ' || pg_temp.auto('2027-02-01', 'newc');
end $$;

-- ================================================================ 1b. a client back after a long time, the same rule
do $$
declare d jsonb; m jsonb; t uuid; v_life jsonb; k text;
begin
  -- four clients in December 2026 and four like them in March 2027, each with a purchase 300 days before
  for d in select jsonb_build_object('day', x.day, 'c', x.c, 'p', x.p) from (values ('2026-12-20', 20, 'R'), ('2027-03-10', 24, 'S')) x(day, c, p) loop
    k := 'Z8-' || (d->>'p');
    perform pg_temp.tk(k || '0' || g, (d->>'day')::date - 300, 'Zz8 Ann', 'ZZ8-' || ((d->>'c')::int + g), 1000000) from generate_series(1, 4) g;
    -- one: two receipts, one seller. two: two receipts, two sellers. three: one receipt, and another a day later
    perform pg_temp.tk(k || '1', (d->>'day')::date, 'Zz8 Ann', 'ZZ8-' || ((d->>'c')::int + 1), 60000000, 'delardi', ((d->>'day') || ' 12:00+05')::timestamptz);
    perform pg_temp.tk(k || '2', (d->>'day')::date, 'Zz8 Ann', 'ZZ8-' || ((d->>'c')::int + 1), 20000000, 'delardi', ((d->>'day') || ' 12:05+05')::timestamptz);
    perform pg_temp.tk(k || '4', (d->>'day')::date, 'Zz8 Bee', 'ZZ8-' || ((d->>'c')::int + 2), 5000000, 'delardi', ((d->>'day') || ' 13:00+05')::timestamptz);
    perform pg_temp.tk(k || '3', (d->>'day')::date, 'Zz8 Ann', 'ZZ8-' || ((d->>'c')::int + 2), 7000000, 'delardi', ((d->>'day') || ' 15:00+05')::timestamptz);
    perform pg_temp.tk(k || '5', (d->>'day')::date, 'Zz8 Ann', 'ZZ8-' || ((d->>'c')::int + 3), 9000000, 'delardi', ((d->>'day') || ' 16:00+05')::timestamptz);
    perform pg_temp.tk(k || '6', (d->>'day')::date + 1, 'Zz8 Bee', 'ZZ8-' || ((d->>'c')::int + 3), 9000000);
    -- four: not away for long (a purchase 200 days before): a returning client, two receipts of a day
    perform pg_temp.tk(k || '7', (d->>'day')::date - 200, 'Zz8 Ann', 'ZZ8-' || ((d->>'c')::int + 4), 1000000);
    perform pg_temp.tk(k || g, (d->>'day')::date, 'Zz8 Bee', 'ZZ8-' || ((d->>'c')::int + 4), 1000000) from generate_series(8, 9) g;
  end loop;
  -- (December holds the three clients of part 1 as well: their next-day receipt is one of Bee's returning ones)
  assert pg_temp.auto('2026-12-01', 'back') = 'Ann 4, Bee 1' and pg_temp.auto('2026-12-01', 'ret') = 'Ann 0, Bee 4', 'December 2026 stays: every receipt of the day of return counts: ' || pg_temp.auto('2026-12-01', 'back');
  assert pg_temp.auto('2027-03-01', 'back') = 'Ann 2, Bee 1', 'from January 2027 a client who is back counts once, for the seller of the first receipt: ' || pg_temp.auto('2027-03-01', 'back');
  assert pg_temp.auto('2027-03-01', 'newc') = 'Ann 0, Bee 0' and pg_temp.auto('2027-03-01', 'ret') = 'Ann 0, Bee 3', 'the second receipt of the day is no new and no repeat client either; a returning client is counted by receipt, as before: ' || pg_temp.auto('2027-03-01', 'ret');
  assert pg_temp.managers('2026-12-01', 'recaptured') = 3 and pg_temp.managers('2027-03-01', 'recaptured') = 3, 'Managers counts each client who is back once, as before; from January the sellers'' lines add up to the same 3';
  -- what it pays, and the same in My performance
  d := (select s from jsonb_array_elements(perf_incentive('2027-03-01')->'sellers') s where s->>'seller' = 'Ann Zz8');
  assert (d->>'programmes_total')::numeric = 100000 and (d->>'tickets')::int = 4 and (d->>'net')::numeric = 96000000, 'two bonuses, four tickets and all their sales: ' || d::text;
  perform perf_save_month(jsonb_build_object('month', '2027-03-01', 'plan_uzs', 200000000, 'sellers', jsonb_build_array(
    jsonb_build_object('person_id', (select id from board_users where name = 'Zz8 Ann'), 'share_pct', 60), jsonb_build_object('person_id', (select id from board_users where name = 'Zz8 Bee'), 'share_pct', 40))), 'Zz8 Chief');
  assert perf_my('Zz8 Ann', '2027-03-01')->'programmes'->2 @> '{"key":"back","count":2,"amount":100000}', 'My performance says the same: ' || (perf_my('Zz8 Ann', '2027-03-01')->'programmes')::text;
  -- the figures of the Month screen are about receipts and do not change
  m := perf_month('2027-03-01'); v_life := m->'cur'->'lifecycle';
  assert v_life->'recaptured' = '{"tickets":5,"net":101000000}'::jsonb and v_life->'returning' = '{"tickets":3,"net":11000000}'::jsonb and v_life->'new' = '{"tickets":0,"net":0}'::jsonb and (m->'cur'->>'clients')::int = 4,
    'five receipts of clients who are back, as before: ' || v_life::text;
  assert (select count(*) from jsonb_array_elements(m->'tickets') x where x->>'lifecycle' = 'recaptured') = 5, 'and in the list of tickets';
  assert v_life->'recaptured' = perf_month('2026-12-01')->'cur'->'lifecycle'->'recaptured', 'the same receipts, the same figures in both months';
  -- a count typed by hand still wins
  perform perf_save_payout('{"month":"2027-03-01","seller":"Zz8 Ann","programme_counts":{"back":5}}', 'Zz8 Chief');
  assert (select p->>'auto' || ' ' || (p->>'count') from jsonb_array_elements(perf_incentive('2027-03-01')->'sellers') s, jsonb_array_elements(s->'programmes') p where s->>'seller' = 'Ann Zz8' and p->>'key' = 'back') = '2 5', 'the typed count';

  -- ---- which receipt of the day is the first (April 2027: nothing but these)
  perform pg_temp.tk('Z8-T' || g, '2026-06-01', 'Zz8 Ann', 'ZZ8-' || g, 1000000) from generate_series(29, 34) g;
  -- a refund and a staff sale before it are no purchase
  perform pg_temp.tk('D-000920', '2027-04-01', 'Zz8 Bee', 'ZZ8-29', 1000000, 'delardi', '2027-04-01 10:00+05', 'refund'), pg_temp.tk('D-000921', '2027-04-01', 'Zz8 Bee', 'ZZ8-29', 1000000, 'delardi', '2027-04-01 11:00+05', 'sale', 'zz8staff'),
          pg_temp.tk('D-000922', '2027-04-01', 'Zz8 Ann', 'ZZ8-29', 1000000, 'delardi', '2027-04-01 12:00+05'), pg_temp.tk('D-000923', '2027-04-01', 'Zz8 Bee', 'ZZ8-29', 1000000, 'delardi', '2027-04-01 13:00+05');
  assert pg_temp.auto('2027-04-01', 'back') = 'Ann 1, Bee 0', 'the first purchase counts, not what was left out before it: ' || pg_temp.auto('2027-04-01', 'back');
  -- Colibri: the lower number, whenever it was loaded
  perform pg_temp.tk('2000', '2027-04-02', 'Zz8 Ann', 'ZZ8-30', 1000000, 'colibri', '2027-04-03 09:00+05'), pg_temp.tk('998', '2027-04-02', 'Zz8 Bee', 'ZZ8-30', 1000000, 'colibri', '2027-04-04 09:00+05');
  assert pg_temp.auto('2027-04-01', 'back') = 'Ann 1, Bee 1', 'the lower Colibri number is first: ' || pg_temp.auto('2027-04-01', 'back');
  -- three receipts, then the first voided: the next one is the first
  perform pg_temp.tk('D-000924', '2027-04-03', 'Zz8 Bee', 'ZZ8-31', 1000000, 'delardi', '2027-04-03 11:00+05'), pg_temp.tk('D-000925', '2027-04-03', 'Zz8 Ann', 'ZZ8-31', 1000000, 'delardi', '2027-04-03 12:00+05'),
          pg_temp.tk('D-000926', '2027-04-03', 'Zz8 Ann', 'ZZ8-31', 1000000, 'delardi', '2027-04-03 13:00+05');
  assert pg_temp.auto('2027-04-01', 'back') = 'Ann 1, Bee 2', 'three receipts of a day, one bonus: ' || pg_temp.auto('2027-04-01', 'back');
  update ops_tickets set status = 'void', void_reason = 'zz', voided_by = 'Zz8 Chief', voided_at = now() where ticket_no = 'D-000924';
  assert pg_temp.auto('2027-04-01', 'back') = 'Ann 2, Bee 1', 'a voided receipt is none: ' || pg_temp.auto('2027-04-01', 'back');
  -- the first receipt has no seller: nobody's bonus until the ticket is corrected
  t := pg_temp.tk('D-000927', '2027-04-04', null, 'ZZ8-32', 1000000, 'delardi', '2027-04-04 10:00+05'); perform pg_temp.tk('D-000928', '2027-04-04', 'Zz8 Ann', 'ZZ8-32', 1000000, 'delardi', '2027-04-04 12:00+05');
  assert pg_temp.auto('2027-04-01', 'back') = 'Ann 2, Bee 1' and pg_temp.managers('2027-04-01', 'recaptured') = 4, 'no seller on the first receipt: in no line, Managers still has the client: ' || pg_temp.auto('2027-04-01', 'back');
  perform perf_mark_ticket(t, '{"seller":"Bee Zz8"}', 'Zz8 Chief');
  assert pg_temp.auto('2027-04-01', 'back') = 'Ann 2, Bee 2' and pg_temp.managers('2027-04-01', 'recaptured') = 4, 'corrected: Managers'' and the sellers'' counts agree: ' || pg_temp.auto('2027-04-01', 'back');
  -- a receipt corrected to another client who is back that day is that client's third; new clients and clients back do not mix
  t := pg_temp.tk('D-000929', '2027-04-04', 'Zz8 Ann', 'ZZ8-33', 1000000, 'delardi', '2027-04-04 15:00+05');
  assert pg_temp.auto('2027-04-01', 'back') = 'Ann 3, Bee 2', 'another client of the same day has a bonus of its own: ' || pg_temp.auto('2027-04-01', 'back');
  perform perf_mark_ticket(t, '{"client_id":"ZZ8-32"}', 'Zz8 Chief');
  assert pg_temp.auto('2027-04-01', 'back') = 'Ann 2, Bee 2' and pg_temp.managers('2027-04-01', 'recaptured') = 4, 'the client corrected: one more receipt of the client already counted: ' || pg_temp.auto('2027-04-01', 'back');
  perform pg_temp.tk('D-000930', '2027-04-04', 'Zz8 Ann', 'ZZ8-40', 1000000, 'delardi', '2027-04-04 09:00+05'), pg_temp.tk('D-000931', '2027-04-04', 'Zz8 Bee', 'ZZ8-40', 1000000, 'delardi', '2027-04-04 09:30+05');
  assert pg_temp.auto('2027-04-01', 'newc') = 'Ann 1, Bee 0' and pg_temp.auto('2027-04-01', 'back') = 'Ann 2, Bee 2' and pg_temp.auto('2027-04-01', 'ret') = 'Ann 0, Bee 0', 'a new client of that day: one bonus, apart from the clients who are back';
  -- the line is 250 days: 250 is returning (by receipt), 251 is back (one bonus)
  perform pg_temp.tk('D-000932', date '2027-04-20' - 250, 'Zz8 Ann', 'ZZ8-41', 1000000), pg_temp.tk('D-000933', '2027-04-20', 'Zz8 Ann', 'ZZ8-41', 1000000), pg_temp.tk('D-000934', '2027-04-20', 'Zz8 Ann', 'ZZ8-41', 1000000),
          pg_temp.tk('D-000935', date '2027-04-20' - 251, 'Zz8 Ann', 'ZZ8-42', 1000000), pg_temp.tk('D-000936', '2027-04-20', 'Zz8 Ann', 'ZZ8-42', 1000000), pg_temp.tk('D-000937', '2027-04-20', 'Zz8 Ann', 'ZZ8-42', 1000000);
  assert pg_temp.auto('2027-04-01', 'back') = 'Ann 3, Bee 2' and pg_temp.auto('2027-04-01', 'ret') = 'Ann 2, Bee 0' and pg_temp.managers('2027-04-01', 'recaptured') = 5, '250 days and 251: ' || pg_temp.auto('2027-04-01', 'back') || ' / ' || pg_temp.auto('2027-04-01', 'ret');
end $$;

-- ================================================================ 2. dollars at 12 000, 3. the year
do $$
declare d jsonb; b jsonb; y int := extract(year from now() at time zone 'Asia/Tashkent')::int; i int; z int;
begin
  d := perf_my('Zz8 Ann', '2027-01-01');
  assert (d->>'fx')::numeric = 12000 and (d->>'target_usd')::numeric = 10000 and (d->>'sold_usd')::numeric = round(97000000 / 12000.0) and (d->>'to_go_usd')::numeric = round(23000000 / 12000.0), 'dollars at 12 000 in a month with 13 000 typed: ' || d::text;
  d := perf_month('2027-01-01');
  assert (d->>'fx')::numeric = 13000 and (d->>'large_from_uzs')::numeric = 130000000, 'the line of a large ticket keeps the month''s rate';

  -- the running year with a sale on its last day: compared whole, and not complete until it is over
  perform pg_temp.tk('Z8-Y0', make_date(y, 12, 31), 'Zz8 Ann', null, 3000000), pg_temp.tk('Z8-Y1', make_date(y - 1, 12, 31), 'Zz8 Ann', null, 2000000);
  d := perf_year(y);
  assert not (d->>'complete')::boolean and d->>'through' = make_date(y, 12, 1)::text and d->'ly' = d->'ly_full', 'the running year: ' || (d - 'months')::text;
  assert (perf_year(y - 1)->>'complete')::boolean, 'last year is over';
  b := perf_brands(make_date(y, 1, 1), make_date(y + 1, 1, 1));
  assert b->>'through' = make_date(y, 12, 1)::text and b->'total'->'ly_net' = d->'ly_full'->'net', 'Brands of the running year with a sale in December: ' || (b->'total')::text;
  assert (perf_year(y - 40)->>'complete')::boolean and not (perf_year(y + 5)->>'complete')::boolean, 'a year without a sale: whole when it is past, not when it is to come';

  -- ---- a year that is over and has no sale after October; the year before it sold in December. Every month has a target.
  z := y - 30;
  perform pg_temp.tk('Z8-Z1', make_date(z, 3, 5), 'Zz8 Ann', null, 30000000), pg_temp.tk('Z8-Z2', make_date(z, 10, 5), 'Zz8 Ann', null, 90000000),
          pg_temp.tk('Z8-Z3', make_date(z - 1, 3, 5), 'Zz8 Ann', null, 40000000), pg_temp.tk('Z8-Z4', make_date(z - 1, 10, 31), 'Zz8 Ann', null, 20000000), pg_temp.tk('Z8-Z5', make_date(z - 1, 12, 24), 'Zz8 Ann', null, 70000000);
  insert into perf_months(store_id, month, plan_uzs, updated_by) select 1, make_date(z, g, 1), 20000000, 'Zz8 Chief' from generate_series(1, 12) g;
  d := perf_year(z);
  assert (d->'ly_full'->>'net')::numeric = 130000000 and d->'ly' = d->'ly_full', 'a year that is over stands against the whole of last year, December too: ' || (d->'ly')::text;
  assert (d->'bridge'->'ly'->>'from')::numeric = 130000000 and (d->'bridge'->'ly'->>'to')::numeric = 120000000 and (d->'cur'->>'net')::numeric = 120000000, 'its bridge starts at the same sum as the headline: ' || (d->'bridge')::text;
  assert d->>'through' = make_date(z, 12, 1)::text and (d->>'complete')::boolean, 'through December, and complete: ' || (d - 'months')::text;
  assert (select count(*) from jsonb_array_elements(d->'months') m where (m->>'in_period')::boolean) = 12, 'all twelve months count';
  assert d->'plan' @> '{"to_date":240000000,"full":240000000,"net_planned_months":120000000,"attainment":0.5}', 'the target of all twelve months: ' || (d->'plan')::text;
  -- Brands: the same whole last year, also a brand that sold in its last months only
  update ops_ticket_lines l set brand_raw = 'Zz8 Late' from ops_tickets t where t.ticket_id = l.ticket_id and t.ticket_no = 'Z8-Z5';
  b := perf_brands(make_date(z, 1, 1), make_date(z + 1, 1, 1));
  assert b->>'through' = make_date(z, 12, 1)::text and (b->'total'->>'ly_net')::numeric = 130000000 and (b->'total'->>'net')::numeric = 120000000, 'Brands sets a year that is over against the whole of last year, as Year does: ' || (b->>'through') || ' ' || (b->'total')::text;
  assert (select string_agg(concat_ws(' ', x->>'brand', x->>'net', x->>'ly_net', x->>'ly_units'), ', ' order by x->>'brand') from jsonb_array_elements(b->'brands') x where (x->>'net')::numeric <> 0 or (x->>'ly_net')::numeric <> 0)
         = 'Zz8 Brand 120000000 60000000 2, Zz8 Late 0 70000000 1', 'brand by brand, December too: ' || (b->'brands')::text;
  -- its months are what they were: each against the same month
  b := perf_brands(make_date(z, 10, 1), make_date(z, 11, 1));
  assert b->>'through' = make_date(z, 10, 1)::text and (b->'total'->>'ly_net')::numeric = 20000000, 'October against October: ' || (b->'total')::text;
  b := perf_brands(make_date(z, 12, 1), make_date(z + 1, 1, 1));
  assert b->>'through' = make_date(z, 12, 1)::text and (b->'total'->>'ly_net')::numeric = 70000000 and (b->'total'->>'net')::numeric = 0, 'December, without a sale, against December: ' || (b->'total')::text;
  -- with targets only up to October it is judged on those ten
  update perf_months set plan_uzs = null where store_id = 1 and month in (make_date(z, 11, 1), make_date(z, 12, 1));
  assert perf_year(z)->'plan' @> '{"to_date":200000000,"full":200000000,"net_planned_months":120000000,"attainment":0.6}', 'only the months with a target: ' || (perf_year(z)->'plan')::text;
  -- a year that is not over ends with the last month that has a ticket, as before: the running one (a second store, a sale in
  -- January only) and one to come
  insert into ops_stores(store_id, code, name) values (908, 'ZZ-8', 'Zz8 Second Store');
  perform pg_temp.tk('Z8-X1', make_date(y, 1, 5), 'Zz8 Ann', null, 30000000), pg_temp.tk('Z8-X2', make_date(y - 1, 1, 9), 'Zz8 Ann', null, 40000000), pg_temp.tk('Z8-X3', make_date(y - 1, 12, 9), 'Zz8 Ann', null, 50000000);
  update ops_tickets set store_id = 908 where ticket_no like 'Z8-X_';
  insert into perf_months(store_id, month, plan_uzs, updated_by) select 908, make_date(y, g, 1), 20000000, 'Zz8 Chief' from generate_series(1, 12) g;
  d := perf_year(y, 908::smallint);
  assert d->>'through' = make_date(y, 1, 1)::text and not (d->>'complete')::boolean and (d->'ly'->>'net')::numeric = 40000000 and (d->'ly_full'->>'net')::numeric = 90000000 and (d->'bridge'->'ly'->>'from')::numeric = 40000000
     and d->'plan' @> '{"to_date":20000000,"full":240000000,"net_planned_months":30000000,"attainment":1.5}' and (select count(*) from jsonb_array_elements(d->'months') m where (m->>'in_period')::boolean) = 1,
    'the running year is compared over the months it has, as before: ' || (d - 'months')::text;
  b := perf_brands(make_date(y, 1, 1), make_date(y + 1, 1, 1), 908::smallint);
  assert b->>'through' = make_date(y, 1, 1)::text and (b->'total'->>'ly_net')::numeric = 40000000 and (b->'total'->>'net')::numeric = 30000000, 'Brands of the running year too: ' || (b->'total')::text;
  assert (perf_year(y - 1, 908::smallint)->>'complete')::boolean, 'its last year had a sale in December';
  perform pg_temp.tk('Z8-W1', make_date(y + 20, 10, 5), 'Zz8 Ann', null, 1000000);
  assert perf_year(y + 20)->>'through' = make_date(y + 20, 10, 1)::text and not (perf_year(y + 20)->>'complete')::boolean
     and perf_brands(make_date(y + 20, 1, 1), make_date(y + 21, 1, 1))->>'through' = make_date(y + 20, 10, 1)::text, 'a year to come too';

  -- ---- several periods in one reading are the periods one by one
  for i in 1..5 loop
    assert (select k.doc from perf_periods('{2027-01-01,2026-12-01,2026-12-10,2020-01-01,2027-03-01}', '{2027-02-01,2027-02-01,2026-12-11,2020-02-01,2027-03-01}') k where k.n = i)
         = perf_period((array['2027-01-01', '2026-12-01', '2026-12-10', '2020-01-01', '2027-03-01']::date[])[i], (array['2027-02-01', '2027-02-01', '2026-12-11', '2020-02-01', '2027-03-01']::date[])[i]), 'period ' || i;
  end loop;
  assert (select count(*) from perf_periods('{2027-01-01,2027-01-01}', '{2027-02-01,2027-02-01}')) = 2 and (select count(*) from perf_periods('{}', '{}')) = 0, 'one row per period asked for';
  assert (perf_period('2027-06-01', '2027-07-01') - 'lifecycle') @> '{"net":0,"tickets":0,"atv":null,"clients":0,"excluded":{"net":0,"tickets":0}}' and (select count(*) from jsonb_object_keys(perf_period('2027-06-01', '2027-07-01')->'lifecycle')) = 4, 'an empty month is zeros';

  -- ---- rights: the service only
  assert not has_function_privilege('anon', 'public.perf_periods(date[],date[],smallint)', 'execute') and not has_function_privilege('authenticated', 'public.perf_periods(date[],date[],smallint)', 'execute')
     and has_function_privilege('service_role', 'public.perf_periods(date[],date[],smallint)', 'execute'), 'perf_periods: the service only';
  assert not exists (select 1 from lock_open_objects() o where o.kind = 'function'), 'nothing is open to the outside roles';
  assert (select bool_and(p.prosecdef and p.provolatile = 's' and p.proconfig @> array['search_path=public, pg_temp']) from pg_proc p
           where p.pronamespace = 'public'::regnamespace and p.proname in ('perf_tickets', 'perf_periods', 'perf_period', 'perf_incentive', 'perf_month', 'perf_year', 'perf_brands', 'perf_my')), 'read-only, with a fixed search path';
end $$;

-- ================================================================ 4. the store's share is cut, never rounded up
do $$
declare d jsonb; i jsonb; r record;
begin
  -- August 2027: nothing but one receipt. The factor's step is at 85%, so a share of 85% beside the factor below it is a wrong figure.
  update perf_schemes set rules = rules || '{"guardrail":[{"from":0.85,"factor":0.95},{"from":0,"factor":0.83}]}' where name = 'Zz8 scheme';
  perform perf_save_month(jsonb_build_object('month', '2027-08-01', 'plan_uzs', 100000000, 'sellers', jsonb_build_array(
    jsonb_build_object('person_id', (select id from board_users where name = 'Zz8 Ann'), 'share_pct', 60), jsonb_build_object('person_id', (select id from board_users where name = 'Zz8 Bee'), 'share_pct', 40))), 'Zz8 Chief');
  perform pg_temp.tk('Z8-V1', '2027-08-05', 'Zz8 Ann', null, 84996000);
  for r in select * from (values (84996000, '0.8499', '0.83', '0.8500'), (84999999, '0.8499', '0.83', '0.8500'), (85000000, '0.8500', '0.95', '0.8500'), (85000001, '0.8500', '0.95', '0.8500'),
                                 (99999999, '0.9999', '0.95', '1.0000'), (100000000, '1.0000', '0.95', '1.0000'), (123456789, '1.2345', '0.95', '1.2346'), (0, '0.0000', '0.83', '0.0000')) v(net, share, factor, estimate) loop
    update ops_ticket_lines l set net = r.net, price_current = r.net from ops_tickets t where t.ticket_id = l.ticket_id and t.ticket_no = 'Z8-V1';
    d := perf_my('Zz8 Ann', '2027-08-01'); i := perf_incentive('2027-08-01')->'store';
    assert d->'store'->>'attainment' = r.share and d->'store'->>'guardrail' = r.factor, format('the store at %s of 100 000 000: %s expected, %s', r.net, r.share, d->'store');
    assert i->>'attainment' = r.estimate and i->>'guardrail' = r.factor, format('the estimate stays as it was, %s: %s', r.net, i);
    assert (select array_agg(k order by k) from jsonb_object_keys(d->'store') k) = array['attainment', 'guardrail'], 'a share and a factor, no sum of the store';
  end loop;
  -- a person with a target in a month without the store's: no share, as before
  update perf_months set plan_uzs = null where month = '2027-08-01' and store_id = 1;
  assert perf_my('Zz8 Ann', '2027-08-01') @> '{"state":"ok","store":{"attainment":null,"guardrail":1}}', 'no target of the store, no share: ' || (perf_my('Zz8 Ann', '2027-08-01'))::text;
  update perf_months set plan_uzs = 0 where month = '2027-08-01' and store_id = 1;
  assert perf_my('Zz8 Ann', '2027-08-01')->'store'->'attainment' = 'null'::jsonb, 'nor with a target of 0';
end $$;

-- ================================================================ the undo file, and the step twice
create temp table z8_text on commit drop as select p.oid::regprocedure::text as f, md5(p.prosrc) as h from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname like 'perf\_%';
:rollback_figures_body
do $$ begin
  assert to_regprocedure('public.perf_periods(date[],date[],smallint)') is null and pg_temp.auto('2027-01-01', 'newc') = 'Ann 4, Bee 1' and pg_temp.auto('2027-03-01', 'back') = 'Ann 4, Bee 1'
     and (select (s->'programmes'->0->>'auto')::int from jsonb_array_elements(perf_incentive('2027-01-01')->'sellers') s where s->>'seller' = 'Ann Zz8') = 4, 'undone: every receipt of the first day and of the day of return again';
  assert (select count(*) from z8_text z join pg_proc p on p.oid = to_regprocedure(z.f) where md5(p.prosrc) <> z.h) = 7, 'seven functions as they were before';
end $$;
:figures_body
:figures_body
do $$ begin
  assert not exists (select 1 from z8_text z left join pg_proc p on p.oid = to_regprocedure(z.f) where p.oid is null or md5(p.prosrc) <> z.h), 'the step again, twice: today''s texts';
  assert not exists (select 1 from lock_open_objects() o where o.kind = 'function') and pg_temp.auto('2027-01-01', 'newc') = 'Ann 2, Bee 1' and pg_temp.auto('2027-03-01', 'back') = 'Ann 2, Bee 1', 'and today''s counts';
end $$;
select 'perf_t8_figures ok' as result;
rollback;

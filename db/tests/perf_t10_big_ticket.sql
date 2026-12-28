-- Performance, the big ticket bonus (20270124_perf_big_01_ticket): a receipt above the threshold of the month's scheme pays
-- its seller a share of the whole receipt (rules.big_ticket {"over_usd", "rate"}).
--   1. which receipts count, and what they pay: beside the commission, the programmes, their cap and the store's factor;
--      a return of its own later; a name with no person; a void;
--   2. My performance: the person's own part, with the rule;
--   3. the seller corrected by hand: the bonus goes to the other person;
--   4. the order of a person's receipts;
--   5. a rule that is not valid is no rule, and the month answers;
--   6. without the rule: the answers of the functions of before, as text. The undo file, the step twice, the rights.
-- Invented people, clients, sums and rule (Zz10 names, 7 000 USD, 2%), in 2041. Everything is rolled back.
\set QUIET on
\set big_rollback `sed -E '/^(begin|commit);[[:space:]]*$/d; /^notify /d' db/rollback/perf_big_01_ticket_rollback.sql`
\set big_body `db/dev/make_paste.sh --body "$(ls db/migrations/20270124_perf_big_01_ticket.sql db/migrations/archive/20270124_perf_big_01_ticket.sql 2>/dev/null | head -1)" | sed -E '/^(begin|commit);[[:space:]]*$/d'`
begin;
set local client_min_messages = warning;

insert into board_users(name, signin_hash, active, sells, crm_rep_label, can_view_performance, can_edit_performance, can_view_my_performance) values
  ('Zz10 Chief', 'zz10-h-0', true, false, null, true, true, true),
  ('Zz10 Ann', 'zz10-h-1', true, true, 'Ann Zz10', false, false, true), ('Zz10 Bee', 'zz10-h-2', true, true, 'Bee Zz10', false, false, true),
  ('Zz10 Cee', 'zz10-h-3', true, true, 'Cee Zz10', false, false, true), ('Zz10 Dee', 'zz10-h-4', true, true, 'Dee Zz10', false, false, true);
insert into crm_clients(client_id, record_type, name_colibri) select 'ZZ10-' || g, 'client', 'Zz10 Client ' || g from generate_series(1, 3) g;
insert into perf_basis_rules(kind, pattern, basis) values ('note', 'zz10founder', 'founder'), ('note', 'zz10staff', 'staff');
-- the same scheme twice: without the rule for February, with it from March on
insert into perf_schemes(valid_from, name, rules) values
  ('2041-01-01', 'Zz10 before', '{"bands":[{"from":0,"rate":0.01},{"from":1,"rate":0.03}],"guardrail":[{"from":1,"factor":1},{"from":0,"factor":0.5}],"person_cap":150000,
     "programmes":[{"key":"newc","label":"New client","pays":100000,"max":20,"rule":{"kind":"lifecycle","value":"new"}}]}');
insert into perf_schemes(valid_from, name, rules)
  select '2041-03-01', 'Zz10 scheme', rules || '{"big_ticket":{"over_usd":7000,"rate":0.02}}' from perf_schemes where name = 'Zz10 before';

-- one ticket with one line, and one more with p_back given back on the same ticket
create function pg_temp.tk(p_no text, p_day date, p_who text, p_net numeric, p_cl text default null, p_kind text default 'sale', p_back numeric default null, p_note text default null, p_src text default 'delardi')
returns uuid language plpgsql as $$
declare t uuid;
begin
  insert into ops_tickets(store_id, source, ticket_no, sold_at, status, seller, client_id, note) values (1, p_src, p_no, p_day, 'posted', p_who, p_cl, p_note) returning ticket_id into t;
  insert into ops_ticket_lines(ticket_id, line_no, kind, item_name, qty, price_current, net, brand_raw) values (t, 1, p_kind, 'Zz', 1, p_net, p_net, 'Zz10 Brand');
  if p_back is not null then
    insert into ops_ticket_lines(ticket_id, line_no, kind, item_name, qty, price_current, net, brand_raw) values (t, 2, 'refund', 'Zz', 1, p_back, p_back, 'Zz10 Brand');
  end if;
  return t;
end $$;
create function pg_temp.person(p_who text) returns uuid language sql as $$ select id from board_users where name = 'Zz10 ' || p_who $$;
create function pg_temp.line(p_who text, p_month date default '2041-03-01') returns jsonb language sql as $$
  select s from jsonb_array_elements(perf_incentive(p_month)->'sellers') s where (s->>'person_id')::uuid = pg_temp.person(p_who) $$;
create function pg_temp.save(p_month date) returns void language sql as $$
  select perf_save_month(jsonb_build_object('month', p_month, 'plan_uzs', 2000000000, 'fx', 13000, 'sellers', jsonb_build_array(
    jsonb_build_object('person_id', pg_temp.person('Ann'), 'share_pct', 50), jsonb_build_object('person_id', pg_temp.person('Bee'), 'share_pct', 30, 'commission', false),
    jsonb_build_object('person_id', pg_temp.person('Cee'), 'share_pct', 20, 'eligible', false))), 'Zz10 Chief') $$;

-- March 2041. The threshold is 7 000 x 12 000 = 84 000 000; the month has 13 000 typed, which would make it 91 000 000
select pg_temp.save('2041-03-01') \g /dev/null
do $$ begin
  -- Ann: the later receipt is written first; at the threshold, one so'm above it, and far above
  perform pg_temp.tk('Z10-3', '2041-03-12', 'Zz10 Ann', 200000000, 'ZZ10-1');
  perform pg_temp.tk('Z10-1', '2041-03-04', 'Zz10 Ann', 84000000);
  perform pg_temp.tk('Z10-2', '2041-03-05', 'Zz10 Ann', 84000001, 'ZZ10-2');
  -- two receipts of one client on one day are not added
  perform pg_temp.tk('Z10-4', '2041-03-13', 'Zz10 Ann', 50000000, 'ZZ10-3'), pg_temp.tk('Z10-5', '2041-03-13', 'Zz10 Ann', 50000000, 'ZZ10-3');
  -- a refund on the ticket brings it under the threshold; a ticket that is a refund only
  perform pg_temp.tk('Z10-6', '2041-03-14', 'Zz10 Ann', 100000000, p_back => 20000000), pg_temp.tk('Z10-7', '2041-03-15', 'Zz10 Ann', 90000000, p_kind => 'refund');
  -- left out of the retail figures
  perform pg_temp.tk('Z10-8', '2041-03-16', 'Zz10 Ann', 300000000, p_note => 'zz10founder'), pg_temp.tk('Z10-9', '2041-03-16', 'Zz10 Ann', 300000000, p_note => 'zz10staff'),
          pg_temp.tk('Z10-10', '2041-03-16', 'Zz10 Ann', 300000000, p_src => 'training');
  -- nobody's receipt
  perform pg_temp.tk('Z10-11', '2041-03-17', null, 300000000);
  perform pg_temp.tk('Z10-12', '2041-03-18', 'Zz10 Bee', 120000000), pg_temp.tk('Z10-13', '2041-03-18', 'Zz10 Cee', 120000000), pg_temp.tk('Z10-14', '2041-03-18', 'Zz10 Dee', 90000000);
end $$;

-- ================================================================ 1. which receipts, and what they pay
do $$
declare i jsonb := perf_incentive('2041-03-01'); d jsonb;
begin
  d := pg_temp.line('Ann');
  assert d->'big_ticket' = '{"amount":5680000,"tickets":[{"ticket_no":"Z10-2","sold_at":"2041-03-05","net":84000001,"amount":1680000},
    {"ticket_no":"Z10-3","sold_at":"2041-03-12","net":200000000,"amount":4000000}]}'::jsonb, 'Ann: two receipts above 84 000 000, by day, and none of the others: ' || coalesce((d->'big_ticket')::text, 'no big_ticket');
  -- the cap of the programmes and the factor of the store leave it whole
  assert (d->>'net')::numeric = 458000001 and (d->>'guardrail')::numeric = 0.5 and (d->>'commission')::numeric = 2290000, 'her commission is cut by the factor: ' || d::text;
  assert (d->>'programmes_before_cap')::numeric > 150000 and (d->>'programmes_total')::numeric = 150000, 'her programmes are at the cap: ' || d::text;
  assert (d->>'total')::numeric = 2290000 + 150000 + 5680000, 'her total has all three: ' || d::text;
  -- a return posted later as a receipt of its own (Z10-7, a refund only) lowers her sales, and the big receipt of before keeps its bonus
  assert (select sum(t.net) from perf_tickets('2041-03-01', '2041-04-01') t where t.seller_id = pg_temp.person('Ann') and t.basis = 'retail' and t.has_sale) - (d->>'net')::numeric = 90000000,
    'a later return: her net sales drop by it: ' || d::text;
  assert d->'big_ticket'->'tickets' @> '[{"ticket_no":"Z10-3","net":200000000,"amount":4000000}]', 'a later return: the big receipt keeps its bonus: ' || (d->'big_ticket')::text;
  d := pg_temp.line('Bee');
  assert (d->>'commission')::numeric = 0 and not (d->>'commission_applies')::boolean and (d->'big_ticket'->>'amount')::numeric = 2400000 and (d->>'total')::numeric = 2400000, 'Bee has no commission and gets it: ' || d::text;
  d := pg_temp.line('Cee');
  assert d->'big_ticket' = '{"tickets":[],"amount":0}'::jsonb and (d->>'commission')::numeric = 600000 and (d->>'total')::numeric = 600000, 'Cee is not eligible: ' || d::text;
  d := pg_temp.line('Dee');
  assert not (d->>'in_split')::boolean and (d->'big_ticket'->>'amount')::numeric = 1800000 and (d->>'total')::numeric = 1800000, 'Dee is outside the split and gets it: ' || d::text;
  assert (i->'store'->>'net')::numeric = 1088000001, 'the receipt with no seller is in the store''s sales, those left out are not: ' || (i->'store')::text;
  assert jsonb_array_length(i->'sellers') = 4, 'and in no line';
  assert i->'total' @> '{"commission":2890000,"programmes":150000,"big_ticket":9880000,"total":12920000,"pct_of_sales":0.0119}', 'the total: ' || (i->'total')::text;
  assert i->'scheme'->'rules'->'big_ticket' = '{"over_usd":7000,"rate":0.02}'::jsonb, 'the rule is sent as it is stored';
  assert perf_month('2041-03-01')->'incentive' = i, 'the month document carries the same';
end $$;

-- April 2041, a month of their own: a seller who is a name with no person, and a receipt that is voided
do $$
declare i jsonb; d jsonb; t uuid;
begin
  perform pg_temp.tk('Z10-30', '2041-04-03', 'Zz10 Stranger', 100000000);
  t := pg_temp.tk('Z10-31', '2041-04-04', 'Zz10 Ann', 300000000);
  i := perf_incentive('2041-04-01');
  select s into d from jsonb_array_elements(i->'sellers') s where s->>'seller' = 'Zz10 Stranger';
  assert d->'person_id' = 'null'::jsonb and d->'big_ticket' = '{"amount":2000000,"tickets":[{"ticket_no":"Z10-30","sold_at":"2041-04-03","net":100000000,"amount":2000000}]}'::jsonb,
    'a name with no person: a line of its own with its receipt: ' || coalesce(d::text, 'no line');
  assert (i->'total'->>'big_ticket')::numeric = 8000000 and (pg_temp.line('Ann', '2041-04-01')->'big_ticket'->>'amount')::numeric = 6000000, 'the name is in the total, beside Ann''s: ' || (i->'total')::text;
  update ops_tickets set status = 'void' where ticket_id = t;
  i := perf_incentive('2041-04-01');
  assert not jsonb_path_exists(i, '$.sellers[*].big_ticket.tickets[*] ? (@.ticket_no == "Z10-31")'), 'a void: in nobody''s list: ' || (i->'sellers')::text;
  assert (i->'total'->>'big_ticket')::numeric = 2000000, 'a void pays nothing: ' || (i->'total')::text;
end $$;

-- ================================================================ 2. My performance
do $$
declare d jsonb;
begin
  select pg_temp.save('2041-02-01') into d;
  perform pg_temp.tk('Z10-20', '2041-02-05', 'Zz10 Ann', 200000000);
  d := perf_my('Zz10 Ann', '2041-03-01');
  assert d->>'state' = 'ok' and d->'big_ticket' = (pg_temp.line('Ann')->'big_ticket') || '{"over_usd":7000,"rate":0.02}'::jsonb, 'Ann''s own receipts and the rule: ' || d::text;
  d := perf_my('Zz10 Cee', '2041-03-01');
  assert d->>'state' = 'ok' and not (d->>'eligible')::boolean and not d ? 'big_ticket', 'not eligible, no such key: ' || d::text;
  d := perf_my('Zz10 Dee', '2041-03-01');
  assert d->>'state' = 'no_target' and not d ? 'big_ticket', 'no target, no such key: ' || d::text;
  d := perf_my('Zz10 Ann', '2041-02-01');
  assert d->>'state' = 'ok' and not d ? 'big_ticket', 'a month whose scheme has no rule: ' || d::text;
end $$;

-- ================================================================ 3. the seller corrected
do $$
declare t uuid;
begin
  select ticket_id into t from ops_tickets where ticket_no = 'Z10-3';
  perform perf_mark_ticket(t, '{"seller":"Bee Zz10"}', 'Zz10 Chief');
  assert (pg_temp.line('Ann')->'big_ticket'->>'amount')::numeric = 1680000 and (pg_temp.line('Bee')->'big_ticket'->>'amount')::numeric = 6400000
     and pg_temp.line('Bee')->'big_ticket'->'tickets'->0->>'ticket_no' = 'Z10-3', 'the bonus goes with the receipt: ' || (pg_temp.line('Bee')->'big_ticket')::text;
  assert (perf_incentive('2041-03-01')->'total'->>'big_ticket')::numeric = 9880000, 'the store''s sum stays';
  perform perf_mark_ticket(t, '{}', 'Zz10 Chief');
  assert (pg_temp.line('Ann')->'big_ticket'->>'amount')::numeric = 5680000, 'the correction taken back';
end $$;

-- ================================================================ 4. the order: day, then the receipt's number read as a number
do $$ begin
  perform pg_temp.tk('1000', '2041-05-06', 'Zz10 Ann', 90000000, p_src => 'colibri'), pg_temp.tk('999', '2041-05-06', 'Zz10 Ann', 90000000, p_src => 'colibri'),
          pg_temp.tk('1001', '2041-05-05', 'Zz10 Ann', 90000000, p_src => 'colibri');
  assert (select string_agg(x->>'ticket_no', ' ' order by n) from jsonb_array_elements(pg_temp.line('Ann', '2041-05-01')->'big_ticket'->'tickets') with ordinality j(x, n)) = '1001 999 1000',
    'the order: ' || (pg_temp.line('Ann', '2041-05-01')->'big_ticket')::text;
end $$;

-- ================================================================ 5. a rule that is not valid is no rule
do $$
declare v_rules jsonb; r jsonb; none jsonb; none_my jsonb; i jsonb;
begin
  select rules into v_rules from perf_schemes where name = 'Zz10 scheme';
  update perf_schemes set rules = v_rules - 'big_ticket' where name = 'Zz10 scheme';
  none := perf_incentive('2041-03-01'); none_my := perf_my('Zz10 Ann', '2041-03-01');
  for r in select * from jsonb_array_elements('["x", {}, null, 5, [7000, 0.02], {"over_usd":7000}, {"rate":0.02}, {"over_usd":7000,"rate":"x"}, {"over_usd":"x","rate":0.02}, {"over_usd":7000,"rate":"0.02"},
      {"over_usd":7000,"rate":null}, {"over_usd":7000,"rate":0}, {"over_usd":7000,"rate":-0.02}, {"over_usd":7000,"rate":2}, {"over_usd":0,"rate":0.02}, {"over_usd":-1,"rate":0.02}]') loop
    update perf_schemes set rules = v_rules || jsonb_build_object('big_ticket', r) where name = 'Zz10 scheme';
    i := perf_incentive('2041-03-01');
    assert not exists (select 1 from jsonb_array_elements(i->'sellers') s where s ? 'big_ticket') and not i->'total' ? 'big_ticket', format('%s: no key', r);
    assert (i - 'scheme')::text = (none - 'scheme')::text and perf_my('Zz10 Ann', '2041-03-01')::text = none_my::text, format('%s: the month answers as with no rule', r);
  end loop;
  -- a rate of 1 is the most there is
  update perf_schemes set rules = v_rules || '{"big_ticket":{"over_usd":7000,"rate":1}}' where name = 'Zz10 scheme';
  assert (pg_temp.line('Dee')->'big_ticket'->>'amount')::numeric = 90000000, 'a rate of 1 is valid';
  update perf_schemes set rules = v_rules where name = 'Zz10 scheme';
end $$;

-- ================================================================ 6. without the rule as before; the undo file, the step twice, the rights
create temp table z10_text on commit drop as select p.oid::regprocedure::text as f, md5(p.prosrc) as h from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname like 'perf\_%';
-- every answer of the two months with no rule in either, as text
create function pg_temp.answers() returns text language plpgsql as $$
declare v_rules jsonb; v text;
begin
  select rules into v_rules from perf_schemes where name = 'Zz10 scheme';
  update perf_schemes set rules = v_rules - 'big_ticket' where name = 'Zz10 scheme';
  select string_agg(concat_ws(E'\n', perf_incentive(m)::text, (perf_month(m)->'incentive')::text, (select string_agg(perf_my('Zz10 ' || w, m)::text, E'\n' order by w) from unnest('{Ann,Bee,Cee,Dee}'::text[]) w)), E'\n' order by m)
    into v from unnest('{2041-02-01,2041-03-01}'::date[]) m;
  update perf_schemes set rules = v_rules where name = 'Zz10 scheme';
  return v;
end $$;
create temp table z10_now on commit drop as select pg_temp.answers() as v;
:big_rollback
do $$ begin
  assert (select count(*) from z10_text z join pg_proc p on p.oid = to_regprocedure(z.f) where md5(p.prosrc) <> z.h) = 2, 'undone: two functions as they were before';
  assert not perf_incentive('2041-03-01')->'total' ? 'big_ticket' and (pg_temp.line('Ann')->>'total')::numeric = 2440000, 'and no bonus, also with the rule in the scheme';
  assert (select v from z10_now) = pg_temp.answers(), 'without the rule the answers are those of the functions of before, as text';
end $$;
:big_body
:big_body
do $$
declare f text;
begin
  assert not exists (select 1 from z10_text z left join pg_proc p on p.oid = to_regprocedure(z.f) where p.oid is null or md5(p.prosrc) <> z.h), 'the step again, twice: today''s texts';
  assert (pg_temp.line('Ann')->'big_ticket'->>'amount')::numeric = 5680000, 'and today''s bonus';
  foreach f in array array['public.perf_incentive(date,smallint)', 'public.perf_my(text,date,uuid,smallint)'] loop
    assert not has_function_privilege('public', f, 'execute') and not has_function_privilege('anon', f, 'execute') and not has_function_privilege('authenticated', f, 'execute')
       and has_function_privilege('service_role', f, 'execute'), f || ': the service only';
  end loop;
end $$;
select 'perf_t10_big_ticket ok' as result;
rollback;

-- Performance, wave 4.1: the managers' scorecards (perf_managers, perf_save_manager_card, perf_delete_manager_card).
-- Invented people, clients, amounts and thresholds only (Zz names), in 2036 and 2037 so no other test's tickets fall
-- in the periods. Rolled back; the last part runs the rollback file and the migration again.
begin;
do $$
declare
  d jsonb; c jsonb; l jsonb; e text; t uuid; i int; r record;
  chief uuid; ped uuid; m1 uuid; m2 uuid; poff uuid; v_card bigint; v_card2 bigint;
  base jsonb; lines jsonb; v_n int;
  sell jsonb := '{"kind":"sellout","config":{"bands":[{"from":0.7,"pays":110},{"from":0.85,"pays":240},{"from":1,"pays":410}]}}';
  disc jsonb := '{"kind":"discount","config":{"amount":130,"max_pct":4.76}}';
  kpi  jsonb := '{"kind":"kpi","label":"Zz clients back","label_ru":"Зз клиенты","config":{"amount":170,"target":2,"count":"recaptured"}}';
  fn text;
begin
  -- ================================================================ fixtures
  insert into board_users(name, signin_hash, active, can_view_performance, can_edit_performance, can_view_manager_kpis)
    values ('Zz Chief', 'zz-hash-mg-0', true, true, true, true) returning id into chief;
  insert into board_users(name, signin_hash, active, can_view_performance, can_edit_performance, can_view_my_performance)
    values ('Zz Editor', 'zz-hash-mg-1', true, true, true, true) returning id into ped;
  insert into board_users(name, signin_hash, active) values ('Zz Mgr One', 'zz-hash-mg-2', true) returning id into m1;
  insert into board_users(name, signin_hash, active) values ('Zz Mgr Two', 'zz-hash-mg-3', true) returning id into m2;
  insert into board_users(name, signin_hash, active, can_view_performance, can_view_manager_kpis) values ('Zz Off', 'zz-hash-mg-4', false, true, true) returning id into poff;
  insert into ops_stores(store_id, code, name) values (902, 'ZZ-2', 'Zz Second Store');
  insert into crm_clients(client_id, record_type, name_colibri) values
    ('DLD-9801', 'client', 'Zztest Back One'), ('DLD-9802', 'client', 'Zztest Back Two'), ('DLD-9803', 'client', 'Zztest New'),
    ('DLD-9804', 'client', 'Zztest Back Four'), ('DLD-9805', 'client', 'Zztest Trade'), ('DLD-9806', 'client', 'Zztest Other Store');
  insert into perf_basis_rules(kind, pattern, basis) values ('note', 'zzmgrtrade', 'trade');
  -- purchases long ago: more than 250 days before March 2036
  for r in select * from (values ('MG-H1', '2035-01-10'::date, 'DLD-9801'), ('MG-H2', '2035-02-01', 'DLD-9802'), ('MG-H4', '2035-03-01', 'DLD-9804')) v(no, at, cl) loop
    insert into ops_tickets(store_id, source, ticket_no, sold_at, status, seller, client_id) values (1, 'colibri', r.no, r.at, 'posted', 'Zz Ann', r.cl) returning ticket_id into t;
    insert into ops_ticket_lines(ticket_id, line_no, kind, item_name, qty, price_current, net, brand_raw) values (t, 1, 'sale', 'Zz', 1, 1000000, 1000000, 'Zz Brand');
  end loop;
  -- March 2036, store 1, retail: net 200 000 000 on list 210 000 000 (discount 10 ÷ 210 = 4.76%).
  -- Back after a long gap: 9801 (two tickets on the day), 9802, 9804. New: 9803. One ticket with no client. One trade ticket (left out).
  for r in select * from (values
      ('MG-1', '2036-03-04'::date, 'DLD-9801', 50000000, 46000000, null), ('MG-2', '2036-03-04', 'DLD-9801', 20000000, 20000000, null),
      ('MG-3', '2036-03-12', 'DLD-9802', 60000000, 54000000, null), ('MG-4', '2036-03-20', 'DLD-9803', 40000000, 40000000, null),
      ('MG-5', '2036-03-25', 'DLD-9804', 30000000, 30000000, null), ('MG-6', '2036-03-26', null, 10000000, 10000000, null),
      ('MG-7', '2036-03-27', 'DLD-9805', 90000000, 90000000, 'ZZMGRTRADE order')) v(no, at, cl, list, net, note) loop
    insert into ops_tickets(store_id, source, ticket_no, sold_at, status, seller, client_id, note) values (1, 'colibri', r.no, r.at, 'posted', 'Zz Ann', r.cl, r.note) returning ticket_id into t;
    insert into ops_ticket_lines(ticket_id, line_no, kind, item_name, qty, price_current, net, brand_raw) values (t, 1, 'sale', 'Zz', 1, r.list, r.net, 'Zz Brand');
  end loop;
  -- the second store: one ticket, a new client, 40 000 000 at list
  insert into ops_tickets(store_id, source, ticket_no, sold_at, status, seller, client_id) values (902, 'colibri', 'MG-S1', '2036-03-15', 'posted', 'Zz Ann', 'DLD-9806') returning ticket_id into t;
  insert into ops_ticket_lines(ticket_id, line_no, kind, item_name, qty, price_current, net, brand_raw) values (t, 1, 'sale', 'Zz', 1, 40000000, 40000000, 'Zz Brand');
  insert into perf_months(store_id, month, plan_uzs, updated_by) values (1, '2036-03-01', 200000000, 'Zz');
  delete from perf_input_log;

  -- ================================================================ the right, inside the database
  -- Edit Performance alone is not enough; nor a switched-off holder, an unknown name, or no name.
  foreach e in array array['Zz Editor', 'Zz Mgr One', 'Zz Off', 'Zz Unknown', ''] loop
    foreach fn in array array[
      'select perf_managers($1, ''2036-03-01'')', 'select perf_save_manager_card(''{}''::jsonb, $1)', 'select perf_delete_manager_card(1, $1)',
      'select perf_manager_card_json(1, $1)', 'select perf_manager_card_stored(1, $1)', 'select perf_manager_gate($1)'] loop
      begin execute fn using e; d := null; exception when raise_exception then d := to_jsonb(sqlerrm); end;
      assert d = '"This account does not have access to the managers'' KPIs."'::jsonb, format('refused (%s) %s: %s', e, fn, coalesce(d::text, 'no error'));
    end loop;
  end loop;
  begin perform perf_managers(null, '2036-03-01'); e := null; exception when raise_exception then e := sqlerrm; end;
  assert e like '%does not have access to the managers%', 'no actor at all';
  assert not exists (select 1 from perf_manager_cards) and not exists (select 1 from perf_input_log), 'a refusal writes nothing';

  -- ================================================================ an empty month
  d := perf_managers('Zz Chief', '2036-03-17');
  assert d->>'month' = '2036-03-01' and d->'cards' = '[]'::jsonb and not (d->>'month_over')::boolean, 'no cards yet: ' || d::text;
  assert (select count(*) from jsonb_array_elements(d->'people') p where p->>'name' like 'Zz %') = 4, 'the active people can be chosen';
  assert not exists (select 1 from jsonb_array_elements(d->'people') p where p->>'name' = 'Zz Off'), 'a switched-off person cannot';
  assert exists (select 1 from jsonb_array_elements(d->'stores') s where (s->>'store_id')::int = 902), 'the stores are listed';
  assert (perf_managers('Zz Chief', '2020-01-01')->>'month_over')::boolean, 'a past month is over';
  assert perf_managers('Zz Chief')->>'month' = to_char(date_trunc('month', now() at time zone 'Asia/Tashkent'), 'YYYY-MM-DD'), 'no month: the current one';

  -- ================================================================ a placeholder card
  d := perf_save_manager_card(jsonb_build_object('month', '2036-03-01', 'person_id', m2, 'lines', '[]'::jsonb), 'Zz Chief');
  c := d->'cards'->0;
  assert jsonb_array_length(d->'cards') = 1 and (c->>'placeholder')::boolean and c->'lines' = '[]'::jsonb and c->>'name' = 'Zz Mgr Two'
     and (c->>'subtotal')::numeric = 0 and (c->>'total')::numeric = 0 and c->'paid' = 'null'::jsonb and c->'difference' = 'null'::jsonb
     and c->>'currency' = 'USD' and c->'stores' = '[1]'::jsonb, 'a card with no lines: ' || c::text;
  v_card2 := (c->>'card_id')::bigint;
  assert (select count(*) from perf_input_log where what = 'manager_card' and ref = '2036-03-01 Zz Mgr Two' and old is null and new->'lines' = '[]'::jsonb) = 1, 'logged';

  -- ================================================================ a full card: three lines, whole month
  base := jsonb_build_object('month', '2036-03', 'person_id', m1);
  begin perform perf_save_manager_card(base || jsonb_build_object('lines', jsonb_build_array(sell)), 'Zz Chief'); e := null; exception when raise_exception then e := sqlerrm; end;
  assert e = 'The month must be a date.', 'the month as a full date: ' || coalesce(e, 'no error');
  base := jsonb_build_object('month', '2036-03-09', 'person_id', m1);
  d := perf_save_manager_card(base || jsonb_build_object('lines', jsonb_build_array(sell, disc, kpi), 'note', '  Zz note  ', 'currency', ' EUR '), 'Zz Chief');
  assert jsonb_array_length(d->'cards') = 2 and d->'cards'->0->>'name' = 'Zz Mgr One' and d->>'month' = '2036-03-01', 'two cards, by name';
  c := d->'cards'->0; v_card := (c->>'card_id')::bigint;
  assert not (c->>'placeholder')::boolean and c->>'note' = 'Zz note' and c->>'currency' = 'EUR' and c->>'updated_by' = 'Zz Chief', 'the card: ' || c::text;
  -- sell-out: 200 000 000 of 200 000 000, exactly on the top band
  l := c->'lines'->0;
  assert l->>'kind' = 'sellout' and (l->>'actual')::numeric = 200000000 and (l->>'target')::numeric = 200000000 and (l->>'attainment')::numeric = 1
     and l->>'result' = 'band' and l->'band' = '{"from":1,"pays":410}'::jsonb and (l->>'payout')::numeric = 410 and (l->>'amount')::numeric = 410
     and l->'stores_counted' = '[1]'::jsonb, 'sell-out exactly on a band pays it: ' || l::text;
  assert l->'config' = '{"amount":410,"bands":[{"from":0.7,"pays":110},{"from":0.85,"pays":240},{"from":1,"pays":410}]}'::jsonb, 'the full amount is the top band';
  -- discount: the Month screen's own figure, exactly on the ceiling
  l := c->'lines'->1;
  assert (l->>'actual')::numeric = 4.76 and (l->>'actual')::numeric = (perf_period('2036-03-01', '2036-04-01', 1::smallint)->>'discount_pct')::numeric * 100
     and (l->>'target')::numeric = 4.76 and l->>'result' = 'met' and (l->>'payout')::numeric = 130, 'discount exactly on the ceiling pays: ' || l::text;
  -- the KPI: three clients back (one of them with two tickets on the day), the trade ticket and the no-client ticket not counted
  l := c->'lines'->2;
  assert (l->>'actual')::numeric = 3 and (l->>'target')::numeric = 2 and l->>'result' = 'met' and (l->>'payout')::numeric = 170 and (l->>'attainment')::numeric = 1.5
     and l->>'from' = '2036-03-01' and l->>'to' = '2036-03-31' and l->>'label' = 'Zz clients back' and l->>'label_ru' = 'Зз клиенты', 'the KPI counts clients, not tickets: ' || l::text;
  assert (select count(*) from perf_tickets('2036-03-01', '2036-04-01', 1::smallint) where lifecycle = 'recaptured') = 4, 'while the tickets are four';
  assert (c->>'subtotal')::numeric = 710 and (c->>'total')::numeric = 710
     and c->'proration' = '{"from":"2036-03-01","to":"2036-03-31","days":31,"days_in_month":31,"factor":1.0000}'::jsonb, 'whole month: ' || (c->'proration')::text;
  assert (select count(*) from perf_input_log where what = 'manager_card' and ref = '2036-03-01 Zz Mgr One' and old is null and jsonb_array_length(new->'lines') = 3) = 1, 'the new card is logged';

  -- ================================================================ saving again: the card id, replace, the log
  begin perform perf_save_manager_card(base || jsonb_build_object('lines', '[]'::jsonb), 'Zz Chief'); e := null; exception when raise_exception then e := sqlerrm; end;
  assert e = 'This person already has a card for this month.', 'a second card is refused: ' || coalesce(e, 'no error');
  begin perform perf_save_manager_card(base || jsonb_build_object('card_id', v_card2, 'lines', '[]'::jsonb), 'Zz Chief'); e := null; exception when raise_exception then e := sqlerrm; end;
  assert e like 'This card has changed%', 'another person''s card id is refused: ' || coalesce(e, 'no error');
  begin perform perf_save_manager_card(jsonb_build_object('month', '2036-04-01', 'person_id', m1, 'card_id', v_card, 'lines', '[]'::jsonb), 'Zz Chief'); e := null; exception when raise_exception then e := sqlerrm; end;
  assert e like 'This card has changed%', 'a card id of another month is refused';
  assert (select count(*) from perf_manager_lines where card_id = v_card) = 3, 'nothing was replaced by the refused saves';
  base := base || jsonb_build_object('card_id', v_card);

  -- ---- sell-out: the band edges, by moving the plan
  -- the attainment sent for the screen is cut, not rounded: just under a band never reads as that band's threshold
  for r in select * from (values (200000001, 'band', 240, 0.9999), (235294117, 'band', 240, 0.8500), (235294118, 'band', 110, 0.8499), (250000000, 'band', 110, 0.8000),
                                 (285714285, 'band', 110, 0.7000), (285714286, 'not', 0, 0.6999), (150000000, 'band', 410, 1.3333)) v(plan, res, pay, att) loop
    update perf_months set plan_uzs = r.plan where store_id = 1 and month = '2036-03-01';
    l := perf_manager_card_json(v_card, 'Zz Chief')->'lines'->0;
    assert l->>'result' = r.res and (l->>'payout')::numeric = r.pay and (l->>'attainment')::numeric = r.att, format('plan %s: %s', r.plan, l);
    assert (r.res = 'not') = (l->'band' = 'null'::jsonb), 'the band reached is named';
  end loop;
  update perf_months set plan_uzs = null where store_id = 1 and month = '2036-03-01';
  l := perf_manager_card_json(v_card, 'Zz Chief')->'lines'->0;
  assert l->>'result' = 'no_target' and (l->>'payout')::numeric = 0 and l->'target' = 'null'::jsonb and l->'attainment' = 'null'::jsonb
     and (l->>'actual')::numeric = 200000000 and l->'stores_counted' = '[]'::jsonb, 'no plan: nothing paid, sales still shown: ' || l::text;
  update perf_months set plan_uzs = 200000000 where store_id = 1 and month = '2036-03-01';

  -- ---- discount: just under the figure pays nothing; an empty month has no figure
  d := perf_save_manager_card(base || jsonb_build_object('lines', jsonb_build_array(jsonb_set(disc, '{config,max_pct}', '4.75'), jsonb_set(disc, '{config,max_pct}', '4.77'))), 'Zz Chief');
  c := d->'cards'->0;
  assert c->'lines'->0->>'result' = 'not' and (c->'lines'->0->>'payout')::numeric = 0 and c->'lines'->1->>'result' = 'met' and (c->>'subtotal')::numeric = 130, 'the ceiling: ' || (c->'lines')::text;
  assert (select count(*) from perf_input_log where what = 'manager_card' and ref = '2036-03-01 Zz Mgr One' and jsonb_array_length(old->'lines') = 3
             and jsonb_array_length(new->'lines') = 2 and old->>'currency' = 'EUR' and new->>'currency' = 'USD' and old->>'note' = 'Zz note' and new->'note' = 'null'::jsonb) = 1,
    'a replace is logged with the card before and after';
  assert (select count(*) from perf_manager_lines where card_id = v_card) = 2 and (select count(*) from perf_manager_cards where person_id = m1) = 1, 'replaced whole, still one card';
  d := perf_save_manager_card(jsonb_build_object('month', '2036-05-01', 'person_id', m1, 'lines', jsonb_build_array(disc, sell)), 'Zz Chief');
  c := d->'cards'->0;
  assert c->'lines'->0->>'result' = 'no_data' and c->'lines'->0->'actual' = 'null'::jsonb and (c->'lines'->0->>'payout')::numeric = 0
     and c->'lines'->1->>'result' = 'no_target' and (c->>'total')::numeric = 0, 'a month with no sales and no plan: ' || (c->'lines')::text;

  -- ---- the KPI: its own dates, new clients, by hand
  lines := jsonb_build_array(
    jsonb_set(kpi, '{config}', kpi->'config' || '{"from":"2036-03-05","target":4}'),                       -- 5 to 31 March: two back
    jsonb_set(kpi, '{config}', kpi->'config' || '{"from":"2036-03-04","to":"2036-03-12","target":2}'),     -- both ends count: two back
    jsonb_set(kpi, '{config}', kpi->'config' || '{"count":"new","target":1,"amount":60}'),                 -- one new (the trade client is out)
    jsonb_set(kpi, '{config}', kpi->'config' || '{"count":"new","target":2}'),
    jsonb_set(kpi, '{config}', kpi->'config' || '{"count":"manual","target":5}'),                          -- by hand, not typed yet
    jsonb_set(kpi, '{config}', kpi->'config' || '{"count":"manual","target":5,"actual_manual":5,"amount":90}'),
    jsonb_set(kpi, '{config}', kpi->'config' || '{"count":"manual","target":5,"actual_manual":4}'),
    jsonb_set(kpi, '{config}', kpi->'config' || '{"count":"recaptured","actual_manual":99,"zz_extra":1}'));
  d := perf_save_manager_card(base || jsonb_build_object('lines', lines), 'Zz Chief');
  c := d->'cards'->0;
  assert (select jsonb_agg((x->>'result') || ':' || coalesce(x->>'actual', '-') || ':' || (x->>'payout') order by (x->>'pos')::int) from jsonb_array_elements(c->'lines') x)
       = '["not:2:0", "met:2:170", "met:1:60", "not:1:0", "pending:-:0", "met:5:90", "not:4:0", "met:3:170"]'::jsonb, 'the KPI lines: ' || (c->'lines')::text;
  assert c->'lines'->0->>'from' = '2036-03-05' and c->'lines'->0->>'to' = '2036-03-31' and c->'lines'->1->>'to' = '2036-03-12', 'the dates counted are told';
  assert (c->'lines'->6->>'attainment')::numeric = 0.8 and c->'lines'->4->'attainment' = 'null'::jsonb, 'attainment of a count';
  assert c->'lines'->7->'config' = '{"amount":170,"target":2,"count":"recaptured","from":null,"to":null,"actual_manual":null}'::jsonb,
    'a count typed by hand is kept only for a KPI counted by hand; unknown settings are dropped: ' || (c->'lines'->7->'config')::text;
  assert (c->>'subtotal')::numeric = 490, 'eight lines add up';

  -- ================================================================ part month
  -- 12 to 31 March: 20 of 31 days. 710 × 20 ÷ 31 = 458.06 → 458. Sell-out and discount stay measured on the whole month.
  d := perf_save_manager_card(base || jsonb_build_object('lines', jsonb_build_array(sell, disc, kpi), 'start_date', '2036-03-12', 'paid', 400), 'Zz Chief');
  c := d->'cards'->0;
  assert (c->>'subtotal')::numeric = 710 and (c->>'total')::numeric = 458 and (c->>'paid')::numeric = 400 and (c->>'difference')::numeric = -58
     and c->'proration' = '{"from":"2036-03-12","to":"2036-03-31","days":20,"days_in_month":31,"factor":0.6452}'::jsonb, 'from the 12th: ' || c::text;
  assert (c->'lines'->0->>'actual')::numeric = 200000000 and (c->'lines'->2->>'actual')::numeric = 3, 'the lines are not cut to the days counted';
  -- 12 to 25 March: 14 days. 710 × 14 ÷ 31 = 320.6 → 321
  c := perf_save_manager_card(base || jsonb_build_object('lines', jsonb_build_array(sell, disc, kpi), 'start_date', '2036-03-12', 'end_date', '2036-03-25', 'paid', 321), 'Zz Chief')->'cards'->0;
  assert (c->>'total')::numeric = 321 and (c->'proration'->>'days')::int = 14 and (c->>'difference')::numeric = 0, 'a first and a last day: ' || c::text;
  -- one day; and only a last day
  c := perf_save_manager_card(base || jsonb_build_object('lines', jsonb_build_array(sell, disc, kpi), 'start_date', '2036-03-31', 'end_date', '2036-03-31'), 'Zz Chief')->'cards'->0;
  assert (c->>'total')::numeric = 23 and (c->'proration'->>'days')::int = 1 and c->'paid' = 'null'::jsonb, 'one day: 710 ÷ 31 = 22.9 → 23; Paid left out is cleared';
  c := perf_save_manager_card(base || jsonb_build_object('lines', jsonb_build_array(sell, disc, kpi), 'end_date', '2036-03-10'), 'Zz Chief')->'cards'->0;
  assert (c->>'total')::numeric = 229 and c->'proration'->>'from' = '2036-03-01' and (c->'proration'->>'days')::int = 10, 'only a last day: 710 × 10 ÷ 31 = 229.03';
  -- a half rounds up: February 2037 has 28 days; 7 × 2 ÷ 28 = 0.5 → 1
  c := perf_save_manager_card(jsonb_build_object('month', '2037-02-01', 'person_id', m1, 'start_date', '2037-02-27', 'currency', 'UZS',
         'lines', jsonb_build_array('{"kind":"kpi","label":"Zz by hand","config":{"amount":7,"target":1,"count":"manual","actual_manual":1}}'::jsonb)), 'Zz Chief')->'cards'->0;
  assert (c->>'subtotal')::numeric = 7 and (c->>'total')::numeric = 1 and (c->'proration'->>'days')::int = 2 and (c->'proration'->>'days_in_month')::int = 28
     and c->>'currency' = 'UZS', 'a half rounds up: ' || c::text;

  -- ================================================================ several stores
  -- Both stores on the card. The second has no plan: only the first is measured (200 of 200), its sales are left out.
  c := perf_save_manager_card(base || jsonb_build_object('lines', jsonb_build_array(sell, disc, jsonb_set(kpi, '{config,count}', '"new"')), 'stores', '[902, 1, 902]'::jsonb), 'Zz Chief')->'cards'->0;
  assert c->'stores' = '[1, 902]'::jsonb and c->'lines'->0->'stores_counted' = '[1]'::jsonb and (c->'lines'->0->>'attainment')::numeric = 1
     and (c->'lines'->0->>'payout')::numeric = 410, 'a store without a plan is not in the sell-out: ' || (c->'lines'->0)::text;
  -- discount and the KPI read every store of the card: list 250, paid 240 → 4.00%; two new clients
  assert (c->'lines'->1->>'actual')::numeric = 4 and (c->'lines'->2->>'actual')::numeric = 2, 'discount and KPI over both stores: ' || (c->'lines')::text;
  -- With a plan of 100 000 000 for the second: (200 + 40) ÷ (200 + 100) = 0.8, each store weighing by its plan.
  insert into perf_months(store_id, month, plan_uzs, updated_by) values (902, '2036-03-01', 100000000, 'Zz');
  l := perf_manager_card_json(v_card, 'Zz Chief')->'lines'->0;
  assert (l->>'actual')::numeric = 240000000 and (l->>'target')::numeric = 300000000 and (l->>'attainment')::numeric = 0.8 and (l->>'payout')::numeric = 110
     and l->'stores_counted' = '[1, 902]'::jsonb, 'two stores: sum of sales ÷ sum of plans: ' || l::text;
  -- the second store alone
  c := perf_save_manager_card(base || jsonb_build_object('lines', jsonb_build_array(sell, disc), 'stores', '[902]'::jsonb), 'Zz Chief')->'cards'->0;
  assert (c->'lines'->0->>'attainment')::numeric = 0.4 and c->'lines'->0->>'result' = 'not' and (c->'lines'->1->>'actual')::numeric = 0 and c->'lines'->1->>'result' = 'met',
    'one other store: ' || (c->'lines')::text;

  -- ================================================================ what the save refuses
  v_n := (select count(*) from perf_input_log);
  for r in select * from (values
    ('{"month":null}', 'Say which month the card is for.'),
    ('{"month":"March"}', 'The month must be a date.'),
    ('{"month":"2036-02-30"}', 'The month must be a date.'),
    ('{"person_id":"nobody"}', 'Choose the person the card is for.'),
    ('{"person_id":"00000000-0000-4000-8000-00000000zz00"}', 'Choose the person the card is for.'),
    ('{"person_id":"00000000-0000-4000-8000-000000000999","card_id":null}', 'That person was not found.'),
    ('{"card_id":"7"}', 'The card reference must be a number.'),
    ('{"currency":"ZZZZZZZZZ"}', 'The currency is too long.'),
    ('{"start_date":"2036-02-29"}', 'The days counted must be inside the month.'),
    ('{"end_date":"2036-04-01"}', 'The days counted must be inside the month.'),
    ('{"start_date":"2036-03-20","end_date":"2036-03-19"}', 'The first day counted cannot be after the last.'),
    ('{"start_date":"12 March"}', 'The first day counted must be a date.'),
    ('{"end_date":20360312}', 'The last day counted must be a date.'),
    ('{"stores":[]}', 'Choose at least one store.'),
    ('{"stores":"1"}', 'Choose at least one store.'),
    ('{"stores":[1, 903]}', 'That store was not found.'),
    ('{"stores":[1.5]}', 'A store must be a whole number.'),
    ('{"paid":-1}', 'The paid amount cannot be below zero.'),
    ('{"paid":10.5}', 'The paid amount must be a whole number.'),
    ('{"paid":"10"}', 'The paid amount must be a number.'),
    ('{"paid":10000000000000}', 'The paid amount is too large.'),
    ('{"lines":null}', 'The lines must be a list.'),
    ('{"lines":{}}', 'The lines must be a list.'),
    ('{"lines":["Zz"]}', 'Line 1: it must be an object.'),
    ('{"lines":[{"kind":"bonus","config":{}}]}', 'Line 1: choose what kind of line it is.'),
    ('{"lines":[{"config":{}}]}', 'Line 1: choose what kind of line it is.'),
    ('{"lines":[{"kind":"discount"}]}', 'Line 1: its settings are missing.'),
    ('{"lines":[{"kind":"discount","config":{"amount":1,"max_pct":5}},{"kind":"discount","config":{"max_pct":5}}]}', 'Line 2: say what the line pays.'),
    ('{"lines":[{"kind":"discount","config":{"amount":-1,"max_pct":5}}]}', 'Line 1: the amount cannot be below zero.'),
    ('{"lines":[{"kind":"discount","config":{"amount":1.5,"max_pct":5}}]}', 'Line 1: the amount must be a whole number.'),
    ('{"lines":[{"kind":"discount","config":{"amount":1}}]}', 'Line 1: say the highest discount that still pays.'),
    ('{"lines":[{"kind":"discount","config":{"amount":1,"max_pct":100.5}}]}', 'Line 1: the highest discount is too large.'),
    ('{"lines":[{"kind":"discount","config":{"amount":1,"max_pct":4.125}}]}', 'Line 1: the highest discount can have at most 2 decimals.'),
    ('{"lines":[{"kind":"sellout","config":{}}]}', 'Line 1: add at least one band.'),
    ('{"lines":[{"kind":"sellout","config":{"bands":[]}}]}', 'Line 1: add at least one band.'),
    ('{"lines":[{"kind":"sellout","config":{"bands":[1]}}]}', 'Line 1: a band must be an object.'),
    ('{"lines":[{"kind":"sellout","config":{"bands":[{"from":0,"pays":5}]}}]}', 'Line 1: each band starts above 0% of the target.'),
    ('{"lines":[{"kind":"sellout","config":{"bands":[{"pays":5}]}}]}', 'Line 1: each band starts above 0% of the target.'),
    ('{"lines":[{"kind":"sellout","config":{"bands":[{"from":0.5}]}}]}', 'Line 1: say what each band pays.'),
    ('{"lines":[{"kind":"sellout","config":{"bands":[{"from":0.5,"pays":-5}]}}]}', 'Line 1: what a band pays cannot be below zero.'),
    ('{"lines":[{"kind":"sellout","config":{"bands":[{"from":11,"pays":5}]}}]}', 'Line 1: a band''s share of the target is too large.'),
    ('{"lines":[{"kind":"sellout","config":{"bands":[{"from":0.6,"pays":5},{"from":0.4,"pays":9}]}}]}', 'Line 1: the bands must go up, each starting higher than the one before.'),
    ('{"lines":[{"kind":"sellout","config":{"bands":[{"from":0.6,"pays":5},{"from":0.6,"pays":9}]}}]}', 'Line 1: the bands must go up, each starting higher than the one before.'),
    ('{"lines":[{"kind":"sellout","config":{"bands":[{"from":0.6,"pays":9},{"from":0.7,"pays":5}]}}]}', 'Line 1: a band cannot pay less than the band under it.'),
    ('{"lines":[{"kind":"discount","label":{"zz":1},"config":{"amount":5,"max_pct":3}}]}', 'Line 1: the name must be text.'),
    ('{"lines":[{"kind":"discount","label_ru":["zz"],"config":{"amount":5,"max_pct":3}}]}', 'Line 1: the name must be text.'),
    ('{"currency":{"zz":1}}', 'The currency and the note must be text.'),
    ('{"note":["zz"]}', 'The currency and the note must be text.'),
    ('{"currency":7}', 'The currency and the note must be text.'),
    ('{"lines":[{"kind":"sellout","config":{"bands":[{"from":0.1,"pays":1},{"from":0.2,"pays":1},{"from":0.3,"pays":1},{"from":0.4,"pays":1},{"from":0.5,"pays":1},{"from":0.6,"pays":1},{"from":0.7,"pays":1}]}}]}', 'Line 1: at most 6 bands.'),
    ('{"lines":[{"kind":"kpi","config":{"amount":1,"target":1,"count":"new"}}]}', 'Line 1: give the KPI a name.'),
    ('{"lines":[{"kind":"kpi","label":"Zz","config":{"amount":1,"target":1,"count":"tickets"}}]}', 'Line 1: choose how the KPI is counted.'),
    ('{"lines":[{"kind":"kpi","label":"Zz","config":{"amount":1,"target":0,"count":"new"}}]}', 'Line 1: the target must be 1 or more.'),
    ('{"lines":[{"kind":"kpi","label":"Zz","config":{"amount":1,"count":"new"}}]}', 'Line 1: the target must be 1 or more.'),
    ('{"lines":[{"kind":"kpi","label":"Zz","config":{"amount":1,"target":2.5,"count":"new"}}]}', 'Line 1: the target must be a whole number.'),
    ('{"lines":[{"kind":"kpi","label":"Zz","config":{"amount":1,"target":1,"count":"new","from":"2036-02-28"}}]}', 'Line 1: the dates must be inside the month.'),
    ('{"lines":[{"kind":"kpi","label":"Zz","config":{"amount":1,"target":1,"count":"new","to":"2036-04-02"}}]}', 'Line 1: the dates must be inside the month.'),
    ('{"lines":[{"kind":"kpi","label":"Zz","config":{"amount":1,"target":1,"count":"new","from":"2036-03-09","to":"2036-03-08"}}]}', 'Line 1: the first day cannot be after the last.'),
    ('{"lines":[{"kind":"kpi","label":"Zz","config":{"amount":1,"target":1,"count":"new","from":"soon"}}]}', 'Line 1: the first day must be a date.'),
    ('{"lines":[{"kind":"kpi","label":"Zz","config":{"amount":1,"target":1,"count":"manual","actual_manual":-2}}]}', 'Line 1: the count typed by hand cannot be below zero.')
  ) v(patch, msg) loop
    begin perform perf_save_manager_card(base || jsonb_build_object('lines', jsonb_build_array(sell)) || r.patch::jsonb, 'Zz Chief'); e := null; exception when raise_exception then e := sqlerrm; end;
    assert e = r.msg, format('refused %s: wanted "%s", got "%s"', r.patch, r.msg, coalesce(e, 'no error'));
  end loop;
  begin perform perf_save_manager_card(base || jsonb_build_object('lines', jsonb_build_array(disc, disc, disc, disc, disc, disc, disc, disc, disc)), 'Zz Chief'); e := null; exception when raise_exception then e := sqlerrm; end;
  assert e = 'A card can have at most 8 lines.', 'nine lines: ' || coalesce(e, 'no error');
  begin perform perf_save_manager_card(base || jsonb_build_object('lines', jsonb_build_array(sell || jsonb_build_object('label', repeat('z', 81)))), 'Zz Chief'); e := null; exception when raise_exception then e := sqlerrm; end;
  assert e = 'Line 1: the name can be at most 80 characters.', 'a long name: ' || coalesce(e, 'no error');
  begin perform perf_save_manager_card(base || jsonb_build_object('lines', '[]'::jsonb, 'note', repeat('z', 501)), 'Zz Chief'); e := null; exception when raise_exception then e := sqlerrm; end;
  assert e = 'The note can be at most 500 characters.', 'a long note: ' || coalesce(e, 'no error');
  begin perform perf_save_manager_card('[]'::jsonb, 'Zz Chief'); e := null; exception when raise_exception then e := sqlerrm; end;
  assert e = 'The card must be an object.', 'not an object: ' || coalesce(e, 'no error');
  begin perform perf_save_manager_card(jsonb_build_object('month', '2036-03-01', 'person_id', poff, 'lines', '[]'::jsonb), 'Zz Chief'); e := null; exception when raise_exception then e := sqlerrm; end;
  assert e = 'That person is switched off.', 'no new card for a switched-off person: ' || coalesce(e, 'no error');
  assert (select count(*) from perf_input_log) = v_n and (select count(*) from perf_manager_lines where card_id = v_card) = 2, 'a refused save changes and logs nothing';
  -- a person switched off later keeps the card, and it can still be corrected
  update board_users set active = false where id = m2;
  c := perf_save_manager_card(jsonb_build_object('month', '2036-03-01', 'person_id', m2, 'card_id', v_card2, 'lines', jsonb_build_array(disc)), 'Zz Chief');
  assert jsonb_array_length(c->'cards') = 2 and c->'cards'->1->>'name' = 'Zz Mgr Two' and not (c->'cards'->1->>'placeholder')::boolean, 'a card of a person since switched off';
  update board_users set active = true where id = m2;

  -- ================================================================ taking the right away closes it at once
  update board_users set can_view_manager_kpis = false where id = chief;
  begin perform perf_managers('Zz Chief', '2036-03-01'); e := null; exception when raise_exception then e := sqlerrm; end;
  assert e = 'This account does not have access to the managers'' KPIs.', 'the right is read on every call';
  update board_users set can_view_manager_kpis = true where id = chief;

  -- ================================================================ delete
  begin perform perf_delete_manager_card(-5, 'Zz Chief'); e := null; exception when raise_exception then e := sqlerrm; end;
  assert e = 'That card was not found. Open the month again.', 'no such card: ' || coalesce(e, 'no error');
  d := perf_delete_manager_card(v_card, 'Zz Chief');
  assert d->>'month' = '2036-03-01' and jsonb_array_length(d->'cards') = 1 and d->'cards'->0->>'name' = 'Zz Mgr Two', 'the month without the card: ' || d::text;
  assert not exists (select 1 from perf_manager_cards where card_id = v_card) and not exists (select 1 from perf_manager_lines where card_id = v_card), 'card and lines are gone';
  assert (select count(*) from perf_input_log where what = 'manager_card_delete' and ref = '2036-03-01 Zz Mgr One' and actor = 'Zz Chief'
             and jsonb_array_length(old->'lines') = 2 and new is null) = 1, 'the delete is logged with the card as it was';
  assert (select count(*) from perf_manager_cards where person_id = m1) = 2, 'the other months'' cards stay';

  -- ================================================================ nothing else moved, and the page cannot reach it
  assert perf_incentive('2036-03-01') is not distinct from perf_incentive('2036-03-01') and (perf_month('2036-03-01')->'cur'->>'net')::numeric = 200000000, 'the month screen reads as before';
  for r in select p.oid::regprocedure as f, p.prosecdef, p.proconfig from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname like 'perf\_manager%' or p.proname in ('perf_managers', 'perf_save_manager_card', 'perf_delete_manager_card') loop
    assert not has_function_privilege('anon', r.f, 'execute') and not has_function_privilege('authenticated', r.f, 'execute')
       and not has_function_privilege('public', r.f, 'execute') and has_function_privilege('service_role', r.f, 'execute'), format('%s: closed to the page, open to the service', r.f);
    assert r.proconfig @> array['search_path=public, pg_temp'], format('%s: fixed search path', r.f);
    i := coalesce(i, 0) + 1;
  end loop;
  assert i = 8, 'eight functions: ' || i;
  for r in select c2.oid::regclass as t, c2.relrowsecurity from pg_class c2 where c2.relnamespace = 'public'::regnamespace and c2.relname in ('perf_manager_cards', 'perf_manager_lines') loop
    assert r.relrowsecurity, format('%s: row security on', r.t);
    foreach e in array array['select', 'insert', 'update', 'delete'] loop
      assert not has_table_privilege('anon', r.t, e) and not has_table_privilege('authenticated', r.t, e) and has_table_privilege('service_role', r.t, e), format('%s: %s', r.t, e);
    end loop;
  end loop;
  assert not exists (select 1 from lock_open_objects() o where o.name like '%perf_%'), 'nothing of Performance is open to the outside roles';
end $$;
rollback;

-- ---------------------------------------------------------------- the rollback file, then the migration again
-- The rollback drops the eight functions and keeps the two tables with their rows; the migration applied again gives
-- the same functions and finds the card still there.
insert into board_users(name, signin_hash, active, can_view_performance, can_view_manager_kpis) values ('Zz Chief Keep', 'zz-hash-mg-keep', true, true, true);
select perf_save_manager_card(jsonb_build_object('month', '2037-06-01', 'person_id', (select id from board_users where name = 'Zz Chief Keep'),
         'lines', '[{"kind":"discount","config":{"amount":55,"max_pct":3.5}}]'::jsonb), 'Zz Chief Keep') is not null as saved \gset
select string_agg(p.proname || ' ' || md5(p.prosrc), ', ' order by p.proname) as fn_new from pg_proc p
 where p.pronamespace = 'public'::regnamespace and (p.proname like 'perf\_manager%' or p.proname in ('perf_save_manager_card', 'perf_delete_manager_card')) \gset
\i db/rollback/perf_w4_1c_managers_rollback.sql
select count(*) as rb_fns from pg_proc p
 where p.pronamespace = 'public'::regnamespace and (p.proname like 'perf\_manager%' or p.proname in ('perf_save_manager_card', 'perf_delete_manager_card')) \gset
select (select count(*) from lock_open_objects()) as rb_open,
       (select count(*) from perf_manager_cards c join perf_manager_lines l using (card_id) where c.month = '2037-06-01') as rb_rows \gset
begin;
\i db/migrations/20261221_perf_w4_1c_managers.sql
commit;
select string_agg(p.proname || ' ' || md5(p.prosrc), ', ' order by p.proname) as fn_again from pg_proc p
 where p.pronamespace = 'public'::regnamespace and (p.proname like 'perf\_manager%' or p.proname in ('perf_save_manager_card', 'perf_delete_manager_card')) \gset
select (select count(*) from lock_open_objects()) as again_open,
       (perf_managers('Zz Chief Keep', '2037-06-01')->'cards'->0->'lines'->0->'config'->>'amount') as again_amount \gset
-- tidy up: this part is committed
delete from perf_manager_cards where person_id = (select id from board_users where name = 'Zz Chief Keep');
delete from perf_input_log where actor = 'Zz Chief Keep';
delete from board_users where name = 'Zz Chief Keep';
select set_config('zz.fn_new', :'fn_new', false) as s1, set_config('zz.fn_again', :'fn_again', false) as s2,
       set_config('zz.counts', :'rb_fns' || ' ' || :'rb_open' || ' ' || :'rb_rows' || ' ' || :'again_open' || ' ' || :'again_amount', false) as s3 \gset
do $$ begin
  assert current_setting('zz.counts') = '0 0 1 0 55', 'functions left after the rollback, open objects, the card kept, open objects after applying again, the card read again: ' || current_setting('zz.counts');
  assert current_setting('zz.fn_again') = current_setting('zz.fn_new'), 'applied again, the functions are the same';
  assert not exists (select 1 from board_users where name = 'Zz Chief Keep') and not exists (select 1 from perf_manager_cards where month = '2037-06-01'), 'tidied up';
end $$;
select ' ok' as result;

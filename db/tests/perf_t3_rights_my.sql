-- Performance, wave 4.1: the two new rights ("My performance", "Managers' KPIs") through the Access tool and the
-- tool registry, and perf_my(): one person's own month, never anybody else's.
-- Invented people and amounts only (Zz names), in 2034 so no other test's tickets fall in the periods. Rolled back.
begin;
do $$
declare
  d jsonb; a jsonb; p jsonb; e text; t uuid; j int; v_this date := date_trunc('month', (now() at time zone 'Asia/Tashkent'))::date;
  boss uuid; pa uuid; pb uuid; pc uuid; ped uuid; pvw uuid; ppl uuid; v_new uuid;
  ok_keys text[] := array['attainment', 'commission', 'commission_applies', 'days_left', 'eligible', 'estimate', 'fx', 'month', 'month_over', 'months', 'name',
    'person_cap', 'preview', 'programmes', 'programmes_total', 'sold_usd', 'sold_uzs', 'state', 'store', 'target_usd', 'target_uzs', 'this_month', 'to_go_usd', 'to_go_uzs'];
  bare_keys text[] := array['days_left', 'estimate', 'month', 'month_over', 'months', 'name', 'preview', 'state', 'this_month'];
begin
  -- ================================================================ the rights
  assert (select bool_and(is_nullable = 'NO' and column_default = 'false' and data_type = 'boolean') and count(*) = 2 from information_schema.columns
           where table_schema = 'public' and table_name = 'board_users' and column_name in ('can_view_my_performance', 'can_view_manager_kpis')), 'two columns, off by default';
  insert into board_users(name, signin_hash, active, can_manage_access, can_view_logins, can_view_performance, can_edit_performance, can_view_manager_kpis, can_view_my_performance, can_view_cost)
    values ('Zz Boss', 'zz-hash-my-0', true, true, true, true, true, true, true, true) returning id into boss;
  insert into crm_sales_reps(source_name, label, active) values ('Zz Ann', 'Ann Zz', true), ('Zz Bee', 'Bee Zz', true), ('Zz Cee', 'Cee Zz', true);
  insert into board_users(name, signin_hash, active, sells, crm_rep_label) values ('Zz Person Ann', 'zz-hash-my-a', true, true, 'Ann Zz') returning id into pa;
  insert into board_users(name, signin_hash, active, sells, crm_rep_label, can_view_my_performance) values ('Zz Person Bee', 'zz-hash-my-b', true, true, 'Bee Zz', true) returning id into pb;
  insert into board_users(name, signin_hash, active, sells, crm_rep_label) values ('Zz Person Cee', 'zz-hash-my-c', true, true, 'Cee Zz') returning id into pc;
  insert into board_users(name, signin_hash, active, can_view_performance, can_edit_performance, can_view_my_performance) values ('Zz Editor', 'zz-hash-my-d', true, true, true, true) returning id into ped;
  insert into board_users(name, signin_hash, active, can_view_performance, can_view_my_performance) values ('Zz Viewer', 'zz-hash-my-e', true, true, true) returning id into pvw;
  insert into board_users(name, signin_hash, active, can_view_my_performance) values ('Zz Plain', 'zz-hash-my-f', true, true) returning id into ppl;
  insert into board_users(name, signin_hash, active, crm_rep_label, can_view_my_performance) values ('Zz Gone', 'zz-hash-my-g', false, 'Cee Zz', true);
  assert not (select can_view_my_performance or can_view_manager_kpis from board_users where id = pa), 'a new person has neither';
  delete from acc_log;

  -- the managers' right cannot be stored without view, by any path
  begin update board_users set can_view_manager_kpis = true where id = pa; e := null; exception when check_violation then e := 'check'; end;
  assert e = 'check', 'the table refuses the managers'' right without view';
  begin update board_users set can_view_performance = false where id = boss; e := null; exception when check_violation then e := 'check'; end;
  assert e = 'check', 'and view cannot go while it is held';

  -- the Access tool lists both, after Edit Performance
  d := acc_snapshot('Zz Boss');
  assert (select jsonb_agg(r) from jsonb_array_elements_text(d->'rights') r where r like '%perf%' or r like '%kpis')
       = '["can_view_performance", "can_edit_performance", "can_view_manager_kpis", "can_view_my_performance"]'::jsonb, 'the list: ' || (d->'rights')::text;
  select z into p from jsonb_array_elements(d->'people') z where z->>'name' = 'Zz Boss';
  assert (p->'rights'->>'can_view_manager_kpis')::boolean and (p->'rights'->>'can_view_my_performance')::boolean, 'each person carries both';

  -- "My performance" stands alone: no view needed, switched on and off, logged
  p := acc_set_right('Zz Boss', pa, 'can_view_my_performance', true);
  assert (p->'rights'->>'can_view_my_performance')::boolean and not (p->'rights'->>'can_view_performance')::boolean, 'my performance without view';
  assert (select count(*) from acc_log where person_id = pa and field = 'can_view_my_performance' and old_value = 'false' and new_value = 'true') = 1, 'logged';
  -- "Managers' KPIs" needs view
  begin perform acc_set_right('Zz Boss', pa, 'can_view_manager_kpis', true); e := null; exception when raise_exception then e := sqlerrm; end;
  assert e = 'Give the right to see Performance first.' and not (select can_view_manager_kpis from board_users where id = pa), 'managers without view: ' || coalesce(e, 'no error');
  perform acc_set_right('Zz Boss', pa, 'can_view_performance', true);
  perform acc_set_right('Zz Boss', pa, 'can_edit_performance', true);
  p := acc_set_right('Zz Boss', pa, 'can_view_manager_kpis', true);
  assert (p->'rights'->>'can_view_manager_kpis')::boolean, 'managers on once view is on';
  -- taking view takes edit and the managers' right, each logged; "My performance" stays
  p := acc_set_right('Zz Boss', pa, 'can_view_performance', false);
  assert not (p->'rights'->>'can_view_performance')::boolean and not (p->'rights'->>'can_edit_performance')::boolean and not (p->'rights'->>'can_view_manager_kpis')::boolean
     and (p->'rights'->>'can_view_my_performance')::boolean, 'view off: edit and managers go, my performance stays: ' || (p->'rights')::text;
  assert (select count(*) from acc_log where person_id = pa and old_value = 'true' and new_value = 'false'
             and field in ('can_view_performance', 'can_edit_performance', 'can_view_manager_kpis')) = 3, 'all three written down';
  perform acc_set_right('Zz Boss', pa, 'can_view_performance', false);
  assert (select count(*) from acc_log where person_id = pa and field = 'can_view_manager_kpis') = 2, 'nothing more when it was already off';
  -- somebody without the Access tool changes nothing
  begin perform acc_set_right('Zz Person Ann', pa, 'can_view_manager_kpis', true); e := null; exception when raise_exception then e := sqlerrm; end;
  assert e like '%does not have access%', 'only the Access tool''s people switch rights';

  -- the boss's rights are not copied to a new person (wave 6: they are given one by one): not those of Performance either
  begin perform acc_save_person('Zz Boss', jsonb_build_object('name', 'Zz Copy', 'copy_from', boss), 'zz-hash-my-h', 'zz-enc-my-h'); e := null; exception when raise_exception then e := sqlerrm; end;
  assert e = 'Rights are given one by one. Add the person without them.' and not exists (select 1 from board_users where name = 'Zz Copy'), 'copying is refused: ' || coalesce(e, 'added');
  p := acc_save_person('Zz Boss', jsonb_build_object('name', 'Zz Copy'), 'zz-hash-my-h', 'zz-enc-my-h');
  v_new := (p->>'person_id')::uuid;
  assert not exists (select 1 from jsonb_each_text(p->'rights') r where r.value <> 'false'), 'a new person has none of them: ' || (p->'rights')::text;
  assert not exists (select 1 from acc_log where person_id = v_new and field = 'can_view_manager_kpis'), 'and no log line says otherwise';

  -- the tool opens with either right; the log names the tool
  assert (select open_rights from app_tools where id = 'performance') = '{can_view_performance,can_view_my_performance}', 'the tool row: either right';
  assert (hub_tools('Zz Person Ann')->>'performance')::boolean and not (hub_tools('Zz Person Ann') ? 'perf'), 'my performance alone opens the tool';
  assert (hub_tools('Zz Viewer')->>'performance')::boolean and (hub_tools('Zz Boss')->>'performance')::boolean, 'view opens it as before';
  assert not (hub_tools('Zz Person Cee')->>'performance')::boolean, 'neither right: closed';
  assert hub_open('Zz Person Ann', 'performance'), 'my performance alone: the tool opens';
  assert (select count(*) from usage_logins where who = 'Zz Person Ann' and tool = 'performance') = 1, 'opening is logged under the tool';
  assert hub_open('Zz Person Ann', 'perf'), 'the old label too';
  assert (select count(*) from usage_logins where who = 'Zz Person Ann') = 1, 'one line an hour';
  assert not hub_open('Zz Person Cee', 'performance'), 'closed: not opened';
  assert not exists (select 1 from usage_logins where who = 'Zz Person Cee'), 'and not logged';
  select z into p from jsonb_array_elements(usage_report(30)->'people') z where z->>'name' = 'Zz Person Ann';
  assert (p->'tools'->'performance'->>'allowed')::boolean and (p->'tools'->'performance'->>'logins')::int = 1, 'the usage report counts it: ' || (p->'tools'->'performance')::text;

  -- ================================================================ perf_my
  insert into perf_schemes(valid_from, name, rules) values ('2034-01-01', 'Zz my scheme', '{"bands":[{"from":0.8,"rate":0.01},{"from":1.0,"rate":0.02},{"from":1.2,"rate":0.03}],
    "guardrail":[{"from":0,"factor":0.5},{"from":1,"factor":1}], "person_cap":400000,
    "programmes":[{"key":"two_piece","label":"Two-piece ticket","label_ru":"Чек из двух изделий","pays":100000,"max":2,"rule":{"kind":"multi_item"}}]}');
  -- May 2034. Ann: three two-piece tickets, 102 000 000 in all. Bee: one, 46 913 578.
  for j in 1..3 loop
    insert into ops_tickets(store_id, source, ticket_no, sold_at, status, seller, client_raw) values (1, 'colibri', 'MY-A' || j, '2034-05-10', 'posted', 'Zz Ann', 'Zzclient Secret')
      returning ticket_id into t;
    insert into ops_ticket_lines(ticket_id, line_no, kind, item_name, qty, price_current, net, brand_raw) values
      (t, 1, 'sale', 'Zz', 1, 17000000, 17000000, 'Zz Brand'), (t, 2, 'sale', 'Zz', 1, 17000000, 17000000, 'Zz Brand');
  end loop;
  insert into ops_tickets(store_id, source, ticket_no, sold_at, status, seller) values (1, 'colibri', 'MY-B1', '2034-05-11', 'posted', 'Zz Bee') returning ticket_id into t;
  insert into ops_ticket_lines(ticket_id, line_no, kind, item_name, qty, price_current, net, brand_raw) values
    (t, 1, 'sale', 'Zz', 1, 23456789, 23456789, 'Zz Brand'), (t, 2, 'sale', 'Zz', 1, 23456789, 23456789, 'Zz Brand');
  perform perf_save_month(('{"month":"2034-05-01","plan_uzs":300000000,"sellers":[{"person_id":"' || pa || '","share_pct":40},{"person_id":"' || pb
    || '","share_pct":60,"eligible":false}]}')::jsonb, 'Zz Editor');
  perform perf_save_payout('{"month":"2034-05-01","seller":"Zz Ann","paid_uzs":777777}', 'Zz Editor');
  perform perf_save_payout('{"month":"2034-05-01","seller":"Zz Bee","paid_uzs":666666}', 'Zz Editor');

  -- ---- refused without the right, whoever asks
  for e in select unnest(array['Zz Person Cee', 'Zz Gone', 'Zz Unknown', '']) loop
    begin perform perf_my(e, '2034-05-01'); d := null; exception when raise_exception then d := to_jsonb(sqlerrm); end;
    assert d = '"This account does not have access to My performance."'::jsonb, 'refused without the right (' || e || '): ' || coalesce(d::text, 'no error');
  end loop;
  begin perform perf_my(null, '2034-05-01'); e := null; exception when raise_exception then e := sqlerrm; end;
  assert e = 'This account does not have access to My performance.', 'no name: refused';

  -- ---- a seller gets her own row, and nothing else
  a := perf_my('Zz Person Ann', '2034-05-20');
  assert (select array_agg(k order by k) from jsonb_object_keys(a) k) = ok_keys, 'exactly these keys: ' || (select string_agg(k, ',' order by k) from jsonb_object_keys(a) k);
  assert a->>'state' = 'ok' and a->>'month' = '2034-05-01' and a->>'name' = 'Ann Zz' and not (a->>'preview')::boolean and (a->>'estimate')::boolean, 'whose and when: ' || a::text;
  assert (a->>'target_uzs')::numeric = 120000000 and (a->>'sold_uzs')::numeric = 102000000 and (a->>'to_go_uzs')::numeric = 18000000 and (a->>'attainment')::numeric = 0.85,
    'target, sold, to go, attainment: ' || a::text;
  assert (a->>'fx')::numeric = 12000 and (a->>'target_usd')::numeric = 10000 and (a->>'sold_usd')::numeric = 8500 and (a->>'to_go_usd')::numeric = 1500, 'USD at the month''s rate (12 000 by default)';
  assert (a->>'commission_applies')::boolean and a->'commission' = '{"rate":0.01,"next_at":1.0,"next_rate":0.02,"to_next_uzs":18000000}'::jsonb, 'the band and the next step: ' || (a->'commission')::text;
  assert (select array_agg(k order by k) from jsonb_object_keys(a->'commission') k) = array['next_at', 'next_rate', 'rate', 'to_next_uzs'], 'no commission amount';
  -- (148 913 578 of 300 000 000 is 49.638%: cut since wave 6.5b, not rounded up; perf_t8_figures has the edges)
  assert a->'store' = '{"attainment":0.4963,"guardrail":0.5}'::jsonb, 'the store as a ratio and a factor only: ' || (a->'store')::text;
  assert (a->>'eligible')::boolean and a->'programmes' = '[{"key":"two_piece","label":"Two-piece ticket","label_ru":"Чек из двух изделий","count":3,"paid_count":2,"max":2,"pays":100000,"amount":200000}]'::jsonb
     and (a->>'programmes_total')::numeric = 200000 and (a->>'person_cap')::numeric = 400000, 'programmes: counted, cap, pays, earned: ' || (a->'programmes')::text;
  -- nothing of anybody else, of the store, of the clients, of what was paid
  foreach e in array array['Bee', 'Cee', 'Editor', 'Person', 'Zzclient', '180000000', '46913578', '23456789', '300000000', '148913578', '777777', '666666',
                           'share', 'paid_uzs', 'MY-A', 'ticket_', 'client', 'view_as', 'seller', 'person_id', '"total"', '"plan"', '"net"', 'scheme', 'rules'] loop
    assert position(e in a::text) = 0, 'the answer must not hold "' || e || '": ' || a::text;
  end loop;
  -- a count typed over the tickets is the one shown
  perform perf_save_payout('{"month":"2034-05-01","seller":"Zz Ann","programme_counts":{"two_piece":1}}', 'Zz Editor');
  d := perf_my('Zz Person Ann', '2034-05-01');
  assert (d->'programmes'->0->>'count')::int = 1 and (d->'programmes'->0->>'amount')::numeric = 100000 and (d->>'programmes_total')::numeric = 100000, 'the count after the correction: ' || (d->'programmes')::text;
  perform perf_save_payout('{"month":"2034-05-01","seller":"Zz Ann","programme_counts":{}}', 'Zz Editor');

  -- ---- not eligible: the flag, and no programme lines
  d := perf_my('Zz Person Bee', '2034-05-01');
  assert d->>'state' = 'ok' and d->>'name' = 'Bee Zz' and (d->>'target_uzs')::numeric = 180000000 and (d->>'sold_uzs')::numeric = 46913578
     and not (d->>'eligible')::boolean and d->'programmes' = '[]'::jsonb and (d->>'programmes_total')::numeric = 0, 'not eligible: ' || d::text;
  assert position('Ann' in d::text) = 0 and position('102000000' in d::text) = 0 and position('120000000' in d::text) = 0, 'and nothing of Ann';

  -- ---- "View as": refused for anyone who cannot edit Performance, whatever they send
  for e in select unnest(array['Zz Person Ann', 'Zz Viewer', 'Zz Plain']) loop
    for t in select unnest(array[pb, pa, ped]) loop
      begin perform perf_my(e, '2034-05-01', t); d := null; exception when raise_exception then d := to_jsonb(sqlerrm); end;
      assert d = '"This account cannot look at another person''s figures."'::jsonb, 'view as refused for ' || e || ': ' || coalesce(d::text, 'no error');
    end loop;
  end loop;
  -- an editor sees the person's tab as the person does, marked as a preview, with the list to choose from
  d := perf_my('Zz Editor', '2034-05-01', pa);
  assert (d->>'preview')::boolean and d->>'name' = 'Ann Zz' and (d - 'preview' - 'view_as') = (a - 'preview'), 'view as: the same figures: ' || d::text;
  assert (select jsonb_agg(x) from jsonb_array_elements(d->'view_as') x where x->>'name' like '% Zz')
       = jsonb_build_array(jsonb_build_object('person_id', pa, 'name', 'Ann Zz'), jsonb_build_object('person_id', pb, 'name', 'Bee Zz'), jsonb_build_object('person_id', pc, 'name', 'Cee Zz')),
    'the list for "View as": id and name only: ' || (d->'view_as')::text;
  for t in select unnest(array[ped, ppl, gen_random_uuid()]) loop
    begin perform perf_my('Zz Editor', '2034-05-01', t); e := null; exception when raise_exception then e := sqlerrm; end;
    assert e = 'That person is not on the list of salespeople.', 'view as: only a person on the list: ' || coalesce(e, 'no error');
  end loop;
  -- an editor without "My performance" has no tab to preview from
  update board_users set can_view_my_performance = false where id = ped;
  begin perform perf_my('Zz Editor', '2034-05-01', pa); e := null; exception when raise_exception then e := sqlerrm; end;
  assert e = 'This account does not have access to My performance.', 'the tab''s own right comes first';
  update board_users set can_view_my_performance = true where id = ped;

  -- ---- nobody's seller: a plain document, with the list only for an editor
  d := perf_my('Zz Editor', '2034-05-01');
  assert d->>'state' = 'no_target' and d->>'name' = 'Zz Editor' and d->'months' = jsonb_build_array(v_this) and jsonb_array_length(d->'view_as') >= 3
     and (select array_agg(k order by k) from jsonb_object_keys(d - 'view_as') k) = bare_keys, 'an editor who sells nothing: ' || d::text;
  d := perf_my('Zz Plain', '2034-05-01');
  assert d->>'state' = 'no_target' and d->>'name' = 'Zz Plain' and (select array_agg(k order by k) from jsonb_object_keys(d) k) = bare_keys, 'a person with no sales-rep name: ' || d::text;
  d := perf_my('Zz Viewer', '2034-05-01');
  assert not d ? 'view_as', 'seeing Performance is not enough for the list';

  -- ---- a month with no target for them
  d := perf_my('Zz Person Ann', '2034-07-01');
  assert d->>'state' = 'no_target' and d->>'month' = '2034-07-01' and (select array_agg(k order by k) from jsonb_object_keys(d) k) = bare_keys, 'no target: ' || d::text;
  -- a sale without a target row: still "no target" (the administrator has not set the month)
  insert into ops_tickets(store_id, source, ticket_no, sold_at, status, seller) values (1, 'colibri', 'MY-A9', '2034-03-05', 'posted', 'Zz Ann') returning ticket_id into t;
  insert into ops_ticket_lines(ticket_id, line_no, kind, item_name, qty, price_current, net, brand_raw) values (t, 1, 'sale', 'Zz', 1, 5000000, 5000000, 'Zz Brand');
  assert perf_my('Zz Person Ann', '2034-03-01')->>'state' = 'no_target', 'sales but no target row';
  -- a month saved the old way (typed plan, no person on the row) is hers by the seller name
  insert into perf_months(store_id, month, plan_uzs, updated_by) values (1, '2034-02-01', 91000000, 'Zz Editor');
  insert into perf_seller_months(store_id, month, seller, plan_uzs) values (1, '2034-02-01', 'Zz Ann', 50000000), (1, '2034-02-01', 'Zz Bee', 41000000);
  d := perf_my('Zz Person Ann', '2034-02-01');
  assert d->>'state' = 'ok' and (d->>'target_uzs')::numeric = 50000000 and (d->>'sold_uzs')::numeric = 0 and (d->>'to_go_uzs')::numeric = 50000000
     and position('41000000' in d::text) = 0 and position('91000000' in d::text) = 0, 'an old month: ' || d::text;
  assert (d->'commission'->>'rate')::numeric = 0 and (d->'commission'->>'next_at')::numeric = 0.8 and (d->'commission'->>'to_next_uzs')::numeric = 40000000, 'below the first band: the first step';
  -- a row carrying her seller name but tied to somebody else is not hers
  insert into perf_months(store_id, month, plan_uzs, updated_by) values (1, '2034-08-01', 70000000, 'Zz Editor');
  insert into perf_seller_months(store_id, month, seller, plan_uzs, person_id, share_pct, pos) values (1, '2034-08-01', 'Zz Ann', 70000000, pc, 100, 1);
  assert perf_my('Zz Person Ann', '2034-08-01')->>'state' = 'no_target', 'a row tied to another person is never read';

  -- ---- the months to choose from: a row of hers (tied to her, or saved the old way under her name) and the current
  -- month; newest first. A month with a sale and no target (March) is not offered, nor a row tied to somebody else (August).
  d := perf_my('Zz Person Ann', '2034-05-01');
  assert d->'months' = (select jsonb_agg(m order by m desc) from (select unnest(array['2034-02-01', '2034-05-01']::date[]) m union select v_this) x),
    'months: ' || (d->'months')::text;

  -- ---- two active people with one sales-rep name: neither reads a month saved the old way, and a month of the split
  -- is read only by the person its row is tied to
  insert into board_users(name, signin_hash, active, crm_rep_label, can_view_my_performance) values ('Zz Person Twin', 'zz-hash-my-t', true, 'Bee Zz', true);
  d := perf_my('Zz Person Twin', '2034-02-01');
  assert d->>'state' = 'no_target' and d->'months' = jsonb_build_array(v_this) and position('41000000' in d::text) = 0, 'a shared name, an old month: nothing for the twin: ' || d::text;
  d := perf_my('Zz Person Twin', '2034-05-01');
  assert d->>'state' = 'no_target' and position('180000000' in d::text) = 0 and position('46913578' in d::text) = 0, 'a shared name, a month of the split: not the twin''s row: ' || d::text;
  d := perf_my('Zz Person Bee', '2034-05-01');
  -- since 5.3b1 a month saved the old way is linked from its seller name when written (here before the twin came):
  -- it is read by that person, as a month of the split is, and never by the twin
  assert d->>'state' = 'ok' and (d->>'target_uzs')::numeric = 180000000
     and d->'months' = (select jsonb_agg(m order by m desc) from (select unnest(array['2034-02-01', '2034-05-01']::date[]) m union select v_this) x),
    'the person the row is tied to still reads it, and the old month linked to them: ' || d::text;
  assert perf_my('Zz Person Bee', '2034-02-01')->>'state' = 'ok', 'the old month: open to the person it is linked to';
  delete from board_users where name = 'Zz Person Twin';
  assert perf_my('Zz Person Bee', '2034-02-01')->>'state' = 'ok', 'and open again once the name is one person''s';
  assert d->>'this_month' = v_this::text and perf_my('Zz Person Ann')->>'month' = v_this::text and perf_my('Zz Person Ann', null)->>'state' = 'no_target', 'no month given: the current one';

  -- ---- days left, Tashkent time
  d := perf_my('Zz Person Ann', '2020-01-20');
  assert (d->>'days_left')::int = 0 and (d->>'month_over')::boolean and d->>'month' = '2020-01-01', 'a past month: none left';
  d := perf_my('Zz Person Ann', '2099-02-10');
  assert (d->>'days_left')::int = 28 and not (d->>'month_over')::boolean, 'a month to come: all of it';
  d := perf_my('Zz Person Ann', v_this);
  assert (d->>'days_left')::int = ((v_this + interval '1 month')::date - 1) - (now() at time zone 'Asia/Tashkent')::date and not (d->>'month_over')::boolean, 'this month: the days after today';

  -- ---- commission: the top band has no next step; without the tick there is no commission block
  insert into ops_tickets(store_id, source, ticket_no, sold_at, status, seller) values (1, 'colibri', 'MY-A7', '2034-06-05', 'posted', 'Zz Ann') returning ticket_id into t;
  insert into ops_ticket_lines(ticket_id, line_no, kind, item_name, qty, price_current, net, brand_raw) values (t, 1, 'sale', 'Zz', 1, 13000000, 13000000, 'Zz Brand');
  perform perf_save_month(('{"month":"2034-06-01","plan_uzs":10000000,"fx":13000,"sellers":[{"person_id":"' || pa || '","share_pct":100}]}')::jsonb, 'Zz Editor');
  d := perf_my('Zz Person Ann', '2034-06-01');
  assert d->'commission' = '{"rate":0.03,"next_at":null,"next_rate":null,"to_next_uzs":null}'::jsonb and (d->>'to_go_uzs')::numeric = 0 and (d->>'attainment')::numeric = 1.3
     and d->'store' = '{"attainment":1.3,"guardrail":1}'::jsonb, 'the top band: ' || d::text;
  -- (wave 6.5b: the internal rate, as on the other tabs, although this month has 13 000 typed)
  assert (d->>'fx')::numeric = 12000 and (d->>'sold_usd')::numeric = 1083 and (d->>'target_usd')::numeric = 833 and (d->>'to_go_usd')::numeric = 0, 'USD at 12 000: ' || d::text;
  perform perf_save_month(('{"month":"2034-06-01","plan_uzs":10000000,"sellers":[{"person_id":"' || pa || '","share_pct":100,"commission":false}]}')::jsonb, 'Zz Editor');
  d := perf_my('Zz Person Ann', '2034-06-01');
  assert not (d->>'commission_applies')::boolean and d->'commission' = 'null'::jsonb and d->>'state' = 'ok', 'no commission tick: no commission block: ' || d::text;

  -- ---- it changes nothing, and the page cannot call it
  assert (select provolatile = 's' and prosecdef and proconfig @> array['search_path=public, pg_temp'] from pg_proc where oid = 'public.perf_my(text,date,uuid,smallint)'::regprocedure),
    'read-only, security definer, fixed search path';
  assert not has_function_privilege('anon', 'public.perf_my(text,date,uuid,smallint)', 'execute')
     and not has_function_privilege('authenticated', 'public.perf_my(text,date,uuid,smallint)', 'execute')
     and not has_function_privilege('public', 'public.perf_my(text,date,uuid,smallint)', 'execute')
     and has_function_privilege('service_role', 'public.perf_my(text,date,uuid,smallint)', 'execute'), 'closed to the page, open to the service';
  assert not has_function_privilege('anon', 'public.acc_save_person(text,jsonb,text,text)', 'execute') and not has_function_privilege('authenticated', 'public.acc_set_right(text,uuid,text,boolean)', 'execute')
     and not has_function_privilege('anon', 'public.acc_right_keys()', 'execute'), 'the Access functions stay closed';
end $$;
select ' ok' as result;
rollback;

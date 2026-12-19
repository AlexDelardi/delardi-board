-- Performance, wave 4.1: the target split by person and share, the "eligible for programmes" mark, the separate save
-- for programme counts and "Paid", caps per person, and months saved the old way.
-- Invented people and amounts only (Zz names), in 2033 so no other test's tickets fall in the periods. Rolled back.
begin;
do $$
declare
  d jsonb; i jsonb; s jsonb; e text; f text; n int; t uuid; k int; who text;
  pa uuid; pb uuid; pc uuid; p_off uuid; p_norep uuid; p_deadrep uuid; p_none uuid;
  head text := '{"month":"2033-03-01","plan_uzs":100000000';
begin
  insert into board_users(name, signin_hash, active, can_view_performance, can_edit_performance) values
    ('Zz Editor', 'zz-hash-ts-1', true, true, true), ('Zz Viewer', 'zz-hash-ts-2', true, true, false), ('Zz Nobody', 'zz-hash-ts-3', true, false, false);
  -- the tickets carry the rep's source name; the people are tied to the rep's label. Since 5.3b the sellers' names are
  -- their source names (as in production, pre-check P4) and the screens show them by label
  insert into crm_sales_reps(source_name, label, active) values
    ('Zz Ann', 'Ann Zz', true), ('Zz Bee', 'Bee Zz', true), ('Zz Cee', 'Cee Zz', true), ('Zz Off', 'Off Zz', true),
    ('Zz Shared', 'Zz Shared (store)', true), ('Zz Dead', 'Dead Zz', false);
  insert into board_users(name, signin_hash, active, sells, crm_rep_label) values ('Zz Ann', 'zz-hash-ts-a', true, true, 'Ann Zz') returning id into pa;
  insert into board_users(name, signin_hash, active, sells, crm_rep_label) values ('Zz Bee', 'zz-hash-ts-b', true, true, ' Bee Zz ') returning id into pb;
  insert into board_users(name, signin_hash, active, sells, crm_rep_label) values ('Zz Cee', 'zz-hash-ts-c', true, true, 'Cee Zz') returning id into pc;
  insert into board_users(name, signin_hash, active, sells, crm_rep_label) values ('Zz Off', 'zz-hash-ts-d', false, true, 'Off Zz') returning id into p_off;
  insert into board_users(name, signin_hash, active, crm_rep_label) values ('Zz Person Norep', 'zz-hash-ts-e', true, 'Nobody Zz') returning id into p_norep;
  insert into board_users(name, signin_hash, active, crm_rep_label) values ('Zz Person Deadrep', 'zz-hash-ts-f', true, 'Dead Zz') returning id into p_deadrep;
  insert into board_users(name, signin_hash, active) values ('Zz Person None', 'zz-hash-ts-g', true) returning id into p_none;

  -- ---- who can be given a target: since 5.3b, a switched-on person with the Sells tick (Norep, Deadrep and None do not
  -- sell; Off sells and is switched off), shown and keyed by label
  d := perf_sellers();
  assert (select jsonb_agg(x->>'label' order by x->>'label') from jsonb_array_elements(d) x where x->>'label' like '%Zz%') = '["Ann Zz","Bee Zz","Cee Zz"]'::jsonb,
    'the list: three people; not the shared entry, a switched-off seller, people without the Sells tick: ' || d::text;
  assert (select x->>'seller' from jsonb_array_elements(d) x where (x->>'person_id')::uuid = pb) = 'Bee Zz'
     and (select x->>'name' from jsonb_array_elements(d) x where (x->>'person_id')::uuid = pb) = 'Zz Bee', 'each person comes with their label (since 5.3b)';
  assert not exists (select 1 from jsonb_array_elements(d) x where x->>'label' like '%Shared%'), 'the shared store entry is not a person';

  -- ---- the split is refused unless it is whole and clean; a refusal writes nothing
  for e, f in select * from (values
    ('{"month":"2033-03-01","sellers":[{"person_id":"' || pa || '","share_pct":100}]}', 'Set the store target before splitting it between people.'),
    ('{"month":"2033-03-01","plan_uzs":0,"sellers":[{"person_id":"' || pa || '","share_pct":100}]}', 'Set the store target before splitting it between people.'),
    (head || ',"sellers":[{"person_id":"' || pa || '","share_pct":50},{"person_id":"' || pb || '","share_pct":30}]}', 'Shares must add up to 100%.'),
    (head || ',"sellers":[{"person_id":"' || pa || '","share_pct":50},{"person_id":"' || pb || '","share_pct":50.01}]}', 'Shares must add up to 100%.'),
    (head || ',"sellers":[{"person_id":"' || pa || '","share_pct":99.99}]}', 'Shares must add up to 100%.'),
    (head || ',"sellers":[{"person_id":"' || pa || '","share_pct":70},{"person_id":"' || pb || '","share_pct":50}]}', 'Shares must add up to 100%.'),
    (head || ',"sellers":[{"person_id":"' || pa || '","share_pct":100},{"person_id":"' || pb || '","share_pct":0}]}', 'A share is a number above 0 and up to 100, with at most two decimals.'),
    (head || ',"sellers":[{"person_id":"' || pa || '","share_pct":101}]}', 'A share is a number above 0 and up to 100, with at most two decimals.'),
    (head || ',"sellers":[{"person_id":"' || pa || '","share_pct":33.333},{"person_id":"' || pb || '","share_pct":66.667}]}', 'A share is a number above 0 and up to 100, with at most two decimals.'),
    (head || ',"sellers":[{"person_id":"' || pa || '","share_pct":-5},{"person_id":"' || pb || '","share_pct":105}]}', 'A share is a number above 0 and up to 100, with at most two decimals.'),
    (head || ',"sellers":[{"person_id":"' || pa || '"},{"person_id":"' || pb || '","share_pct":100}]}', 'A share is a number above 0 and up to 100, with at most two decimals.'),
    (head || ',"sellers":[{"person_id":"' || pa || '","share_pct":50},{"person_id":"' || pa || '","share_pct":50}]}', 'A person can be in the split only once.'),
    (head || ',"sellers":[{"person_id":"' || pa || '","share_pct":50},{"person_id":"' || p_off || '","share_pct":50}]}', 'That person is not on the list of salespeople.'),
    (head || ',"sellers":[{"person_id":"' || pa || '","share_pct":50},{"person_id":"' || p_norep || '","share_pct":50}]}', 'That person is not on the list of salespeople.'),
    (head || ',"sellers":[{"person_id":"' || pa || '","share_pct":50},{"person_id":"' || p_deadrep || '","share_pct":50}]}', 'That person is not on the list of salespeople.'),
    (head || ',"sellers":[{"person_id":"' || pa || '","share_pct":50},{"person_id":"' || p_none || '","share_pct":50}]}', 'That person is not on the list of salespeople.'),
    (head || ',"sellers":[{"person_id":"' || gen_random_uuid() || '","share_pct":100}]}', 'That person is not on the list of salespeople.'),
    (head || ',"sellers":[{"seller":"Zz Ann","plan_uzs":100000000}]}', 'Choose each person from the list.'),
    (head || ',"sellers":[{"person_id":"not-a-person","share_pct":100}]}', 'Choose each person from the list.'),
    (head || ',"sellers":["Zz Ann"]}', 'Choose each person from the list.'),
    (head || ',"sellers":{"person_id":"' || pa || '","share_pct":100}}', 'Choose each person from the list.')) v(a, b)
  loop
    begin perform perf_save_month(e::jsonb, 'Zz Editor'); who := 'no error'; exception when raise_exception then who := sqlerrm; end;
    assert who = f, 'refused with "' || f || '", got "' || who || '" for ' || e;
  end loop;
  assert not exists (select 1 from perf_months where month = '2033-03-01') and not exists (select 1 from perf_seller_months where month = '2033-03-01')
     and not exists (select 1 from perf_input_log where ref like '2033-03-01%'), 'a refused save writes nothing';

  -- ---- personal targets: store plan x share, the last row takes the rounding, the order is the one sent
  d := perf_save_month(('{"month":"2033-03-15","plan_uzs":100000001,"sellers":[{"person_id":"' || pc || '","share_pct":33.33,"eligible":false},{"person_id":"' || pa
    || '","share_pct":"33.33","commission":false},{"person_id":"' || pb || '","share_pct":33.34}]}')::jsonb, 'Zz Editor');
  s := d->'inputs'->'sellers';
  assert (select jsonb_agg(x->>'seller') from jsonb_array_elements(s) x) = '["Zz Cee","Zz Ann","Zz Bee"]'::jsonb, 'the rows come back in the order sent: ' || s::text;
  assert (s->0->>'plan_uzs')::numeric = 33330000 and (s->1->>'plan_uzs')::numeric = 33330000 and (s->2->>'plan_uzs')::numeric = 33340001, 'rounded, the last row takes the rest: ' || s::text;
  assert (select sum(plan_uzs) from perf_seller_months where month = '2033-03-01') = 100000001, 'the rows add up to the store plan exactly';
  assert (s->0->>'share_pct')::numeric = 33.33 and not (s->0->>'share_derived')::boolean and not (s->0->>'eligible')::boolean and (s->0->>'commission')::boolean
     and (s->1->>'eligible')::boolean and not (s->1->>'commission')::boolean and (s->2->>'person_id')::uuid = pb and s->2->>'name' = 'Bee Zz', 'share, ticks, person and name come back: ' || s::text;
  assert d->'inputs'->'people' = perf_sellers(), 'the month carries the people who can be chosen';
  assert (select count(*) from perf_input_log where what = 'month' and ref = '2033-03-01' and actor = 'Zz Editor') = 1, 'the save is logged';
  -- a split that cannot be cut evenly still adds up (three thirds of 100)
  perform perf_save_month(('{"month":"2033-03-01","plan_uzs":100,"sellers":[{"person_id":"' || pa || '","share_pct":33.33},{"person_id":"' || pb
    || '","share_pct":33.33},{"person_id":"' || pc || '","share_pct":33.34}]}')::jsonb, 'Zz Editor');
  assert (select sum(plan_uzs) from perf_seller_months where month = '2033-03-01') = 100
     and (select array_agg(plan_uzs order by pos) from perf_seller_months where month = '2033-03-01') = array[33, 33, 34]::numeric[], 'a small plan adds up too';

  -- ---- the split left out of a save stays; its targets follow the store plan; the plan cannot be cleared under it
  perform perf_save_month(('{"month":"2033-03-01","plan_uzs":200000000,"sellers":[{"person_id":"' || pa || '","share_pct":50},{"person_id":"' || pb
    || '","share_pct":30,"commission":false},{"person_id":"' || pc || '","share_pct":20,"eligible":false}]}')::jsonb, 'Zz Editor');
  d := perf_save_month('{"month":"2033-03-01","plan_uzs":300000001,"visits":9}', 'Zz Editor');
  s := d->'inputs'->'sellers';
  assert jsonb_array_length(s) = 3 and (s->0->>'plan_uzs')::numeric = 150000001 and (s->1->>'plan_uzs')::numeric = 90000000 and (s->2->>'plan_uzs')::numeric = 60000000
     and not (s->1->>'commission')::boolean and not (s->2->>'eligible')::boolean and (d->'inputs'->>'visits')::int = 9, 'no split sent: it stays and follows the new store plan: ' || s::text;
  begin perform perf_save_month('{"month":"2033-03-01","visits":9}', 'Zz Editor'); who := 'no error'; exception when raise_exception then who := sqlerrm; end;
  assert who = 'The store target cannot be cleared while it is split between people.', 'the plan cannot go while it is split: ' || who;
  assert (select plan_uzs from perf_months where month = '2033-03-01') = 300000001, 'and nothing changed';
  perform perf_save_month(('{"month":"2033-03-01","plan_uzs":200000000,"sellers":[{"person_id":"' || pa || '","share_pct":50},{"person_id":"' || pb
    || '","share_pct":30,"commission":false},{"person_id":"' || pc || '","share_pct":20,"eligible":false}]}')::jsonb, 'Zz Editor');

  -- ---- programme counts and "Paid": their own save, with the edit right, logged
  begin perform perf_save_payout('{"month":"2033-03-01","seller":"Zz Ann","paid_uzs":5}', 'Zz Viewer'); who := 'no error'; exception when raise_exception then who := sqlerrm; end;
  assert who = 'This account cannot edit Performance.', 'payout: view-only refused, got ' || who;
  for e in select unnest(array['Zz Nobody', 'Zz Unknown']) loop
    begin perform perf_save_payout('{"month":"2033-03-01","seller":"Zz Ann","paid_uzs":5}', e); who := 'no error'; exception when raise_exception then who := sqlerrm; end;
    assert who = 'Your account cannot open Performance.', 'payout: ' || e || ' gets the no-access sentence, got ' || who;
  end loop;
  begin perform perf_save_payout('{"month":"2033-03-01","seller":"Zz Stranger","paid_uzs":5}', 'Zz Editor'); who := 'no error'; exception when raise_exception then who := sqlerrm; end;
  assert who = 'That person is not in this month''s target split. Add them on the Inputs screen first.', 'payout: a name outside the split is refused: ' || who;
  begin perform perf_save_payout('{"month":"2033-03-01","seller":"Zz Ann","paid_uzs":-1}', 'Zz Editor'); who := 'no error'; exception when raise_exception then who := sqlerrm; end;
  assert who = 'A figure cannot be below zero.', 'payout: a negative amount is refused: ' || who;
  begin perform perf_save_payout('{"seller":"Zz Ann","paid_uzs":1}', 'Zz Editor'); who := 'no error'; exception when raise_exception then who := sqlerrm; end;
  assert who = 'Say which month.', 'payout: the month is needed: ' || who;
  assert not exists (select 1 from perf_input_log where what = 'payout') and (select paid_uzs from perf_seller_months where month = '2033-03-01' and seller = 'Zz Ann') is null, 'a refused payout writes nothing';
  d := perf_save_payout('{"month":"2033-03-20","seller":" Zz Ann ","programme_counts":{"two_piece":4,"newc":null,"bad":"x","focus":""},"paid_uzs":700000}', 'Zz Editor');
  assert (select programme_counts from perf_seller_months where month = '2033-03-01' and seller = 'Zz Ann') = '{"two_piece":4}'::jsonb
     and (select paid_uzs from perf_seller_months where month = '2033-03-01' and seller = 'Zz Ann') = 700000, 'payout saved; an empty or odd count is left to the tickets';
  assert d->>'month' = '2033-03-01' and (select (x->>'paid_uzs')::numeric from jsonb_array_elements(d->'inputs'->'sellers') x where x->>'seller' = 'Zz Ann') = 700000, 'the month comes back recomputed';
  assert (select count(*) from perf_input_log where what = 'payout' and ref = '2033-03-01 Zz Ann' and actor = 'Zz Editor'
             and old = '{"programme_counts":{},"paid_uzs":null}'::jsonb and new = '{"programme_counts":{"two_piece":4},"paid_uzs":700000}'::jsonb) = 1, 'the payout is logged with before and after';
  perform perf_save_payout('{"month":"2033-03-01","seller":"Zz Ann","programme_counts":{"two_piece":4},"paid_uzs":700000}', 'Zz Editor');
  assert (select count(*) from perf_input_log where what = 'payout') = 1, 'the same again logs nothing';
  -- a key that is left out is not touched
  perform perf_save_payout('{"month":"2033-03-01","seller":"Zz Ann","paid_uzs":800000}', 'Zz Editor');
  assert (select programme_counts from perf_seller_months where month = '2033-03-01' and seller = 'Zz Ann') = '{"two_piece":4}'::jsonb, 'only "Paid" sent: the counts stay';
  perform perf_save_payout('{"month":"2033-03-01","seller":"Zz Ann","programme_counts":{"two_piece":3}}', 'Zz Editor');
  assert (select paid_uzs from perf_seller_months where month = '2033-03-01' and seller = 'Zz Ann') = 800000, 'only the counts sent: "Paid" stays';

  -- ---- a plan save keeps the counts and "Paid" of the people who stay
  perform perf_save_month(('{"month":"2033-03-01","plan_uzs":240000000,"sellers":[{"person_id":"' || pb || '","share_pct":40},{"person_id":"' || pa
    || '","share_pct":35},{"person_id":"' || pc || '","share_pct":25}]}')::jsonb, 'Zz Editor');
  assert (select programme_counts from perf_seller_months where month = '2033-03-01' and seller = 'Zz Ann') = '{"two_piece":3}'::jsonb
     and (select paid_uzs from perf_seller_months where month = '2033-03-01' and seller = 'Zz Ann') = 800000
     and (select plan_uzs from perf_seller_months where month = '2033-03-01' and seller = 'Zz Ann') = 84000000, 'the plan save changes the target and keeps counts and "Paid"';
  -- a person with counts or "Paid" cannot leave the split until they are cleared
  f := 'A person with programme counts or a paid amount saved for this month cannot leave the split. Clear them on the Incentive screen first.';
  begin perform perf_save_month(('{"month":"2033-03-01","plan_uzs":240000000,"sellers":[{"person_id":"' || pb || '","share_pct":60},{"person_id":"' || pc || '","share_pct":40}]}')::jsonb, 'Zz Editor');
    who := 'no error'; exception when raise_exception then who := sqlerrm; end;
  assert who = f, 'leaving with "Paid" on file is refused: ' || who;
  begin perform perf_save_month('{"month":"2033-03-01","plan_uzs":240000000,"sellers":[]}', 'Zz Editor'); who := 'no error'; exception when raise_exception then who := sqlerrm; end;
  assert who = f, 'emptying the split with "Paid" on file is refused: ' || who;
  perform perf_save_payout('{"month":"2033-03-01","seller":"Zz Ann","paid_uzs":null}', 'Zz Editor');
  begin perform perf_save_month(('{"month":"2033-03-01","plan_uzs":240000000,"sellers":[{"person_id":"' || pb || '","share_pct":60},{"person_id":"' || pc || '","share_pct":40}]}')::jsonb, 'Zz Editor');
    who := 'no error'; exception when raise_exception then who := sqlerrm; end;
  assert who = f, 'leaving with a typed count on file is refused: ' || who;
  assert (select count(*) from perf_seller_months where month = '2033-03-01') = 3, 'nobody left';
  perform perf_save_payout('{"month":"2033-03-01","seller":"Zz Ann","programme_counts":{}}', 'Zz Editor');
  perform perf_save_month(('{"month":"2033-03-01","plan_uzs":240000000,"sellers":[{"person_id":"' || pb || '","share_pct":60},{"person_id":"' || pc || '","share_pct":40}]}')::jsonb, 'Zz Editor');
  assert (select array_agg(seller order by pos) from perf_seller_months where month = '2033-03-01') = array['Zz Bee', 'Zz Cee'], 'cleared, then the person leaves';
  d := perf_save_month('{"month":"2033-03-01","plan_uzs":240000000,"sellers":[]}', 'Zz Editor');
  assert d->'inputs'->'sellers' = '[]'::jsonb and (d->'inputs'->>'plan_uzs')::numeric = 240000000, 'an empty list empties the split and keeps the store plan';

  -- ---- a person who has left the list still saves in a month whose split already holds them
  perform perf_save_month(('{"month":"2033-03-01","plan_uzs":240000000,"sellers":[{"person_id":"' || pb || '","share_pct":60},{"person_id":"' || pc || '","share_pct":40}]}')::jsonb, 'Zz Editor');
  update board_users set active = false where id = pc;
  d := perf_save_month(('{"month":"2033-03-01","plan_uzs":250000000,"sellers":[{"person_id":"' || pb || '","share_pct":70},{"person_id":"' || pc || '","share_pct":30}]}')::jsonb, 'Zz Editor');
  assert (select plan_uzs from perf_seller_months where month = '2033-03-01' and seller = 'Zz Cee') = 75000000, 'a past month still saves after somebody left';
  begin perform perf_save_month(('{"month":"2033-04-01","plan_uzs":250000000,"sellers":[{"person_id":"' || pb || '","share_pct":70},{"person_id":"' || pc || '","share_pct":30}]}')::jsonb, 'Zz Editor');
    who := 'no error'; exception when raise_exception then who := sqlerrm; end;
  assert who = 'That person is not on the list of salespeople.', 'but cannot be added to another month: ' || who;
  update board_users set active = true where id = pc;

  -- ---- the incentive: eligibility, and caps per person
  insert into perf_schemes(valid_from, name, rules) values ('2033-01-01', 'Zz split scheme', '{"bands":[{"from":0.8,"rate":0.01}],
    "guardrail":[{"from":0,"factor":1}], "person_cap":400000,
    "programmes":[{"key":"two_piece","label":"Two-piece ticket","pays":100000,"max":2,"rule":{"kind":"multi_item"}},
      {"key":"newc","label":"New client","pays":150000,"max":5,"rule":{"kind":"lifecycle","value":"new"}}]}');
  -- May 2033. Ann and Bee: three two-piece tickets each, each to a new client. Cee: two two-piece tickets, no client record.
  -- (since 5.3b the estimate shows each person by label)
  n := 0;
  for who, k in select * from (values ('Zz Ann', 3), ('Zz Bee', 3), ('Zz Cee', 2)) v(a, b) loop
    for j in 1..k loop
      n := n + 1;
      if who <> 'Zz Cee' then insert into crm_clients(client_id, record_type, name_colibri) values ('DLD-97' || lpad(n::text, 2, '0'), 'client', 'Zztest Split ' || n); end if;
      insert into ops_tickets(store_id, source, ticket_no, sold_at, status, seller, client_id)
      values (1, 'colibri', 'TS-' || n, '2033-05-10', 'posted', who, case when who <> 'Zz Cee' then 'DLD-97' || lpad(n::text, 2, '0') end) returning ticket_id into t;
      insert into ops_ticket_lines(ticket_id, line_no, kind, item_name, qty, price_current, net, brand_raw) values
        (t, 1, 'sale', 'Zz', 1, 5000000, 5000000, 'Zz Brand'), (t, 2, 'sale', 'Zz', 1, 5000000, 5000000, 'Zz Brand');
    end loop;
  end loop;
  d := perf_save_month(('{"month":"2033-05-01","plan_uzs":80000000,"sellers":[{"person_id":"' || pa || '","share_pct":37.5},{"person_id":"' || pb
    || '","share_pct":37.5},{"person_id":"' || pc || '","share_pct":25}]}')::jsonb, 'Zz Editor');
  i := d->'incentive';
  assert i->'scheme'->'rules'->'programmes'->0->>'key' = 'two_piece' and (i->'scheme'->'rules'->>'person_cap')::numeric = 400000
     and jsonb_array_length(i->'scheme'->'rules'->'bands') = 1 and jsonb_array_length(i->'scheme'->'rules'->'guardrail') = 1, 'the month carries the scheme''s rules';
  for who in select unnest(array['Ann Zz', 'Bee Zz']) loop
    select x into s from jsonb_array_elements(i->'sellers') x where x->>'seller' = who;
    assert (s->'programmes'->0->>'auto')::int = 3 and (s->'programmes'->0->>'paid_count')::int = 2 and (s->'programmes'->0->>'amount')::numeric = 200000,
      who || ': the cap of a programme is her own, she is paid for two: ' || (s->'programmes')::text;
    assert (s->'programmes'->1->>'paid_count')::int = 3 and (s->>'programmes_before_cap')::numeric = 650000 and (s->>'programmes_total')::numeric = 400000,
      who || ': the cap per person applies to her alone: ' || s::text;
    assert (s->>'eligible')::boolean and (s->>'in_split')::boolean and (s->>'share_pct')::numeric = 37.5 and (s->>'commission')::numeric = 300000, who || ': flags and commission: ' || s::text;
  end loop;
  select x into s from jsonb_array_elements(i->'sellers') x where x->>'seller' = 'Cee Zz';
  assert (s->'programmes'->0->>'paid_count')::int = 2 and (s->>'programmes_total')::numeric = 200000 and (s->>'person_id')::uuid = pc, 'a third person hits the same programme cap and is paid in full too: ' || s::text;
  assert (i->'total'->>'programmes')::numeric = 1000000, 'three people, three full payouts (400 000 + 400 000 + 200 000): ' || (i->'total')::text;

  -- not eligible: the programmes pay nothing, the counts from the tickets stay, commission is untouched
  d := perf_save_month(('{"month":"2033-05-01","plan_uzs":80000000,"sellers":[{"person_id":"' || pa || '","share_pct":37.5},{"person_id":"' || pb
    || '","share_pct":37.5,"eligible":false},{"person_id":"' || pc || '","share_pct":25}]}')::jsonb, 'Zz Editor');
  i := d->'incentive';
  select x into s from jsonb_array_elements(i->'sellers') x where x->>'seller' = 'Bee Zz';
  assert not (s->>'eligible')::boolean and (s->>'programmes_total')::numeric = 0 and (s->>'programmes_before_cap')::numeric = 0 and (s->>'total')::numeric = 300000
     and (s->>'commission')::numeric = 300000, 'not eligible: programmes nil, commission as before: ' || s::text;
  assert (select jsonb_agg((x->>'key') || ':' || (x->>'auto') || ':' || (x->>'count') || ':' || (x->>'paid_count') || ':' || (x->>'amount')) from jsonb_array_elements(s->'programmes') x)
       = '["two_piece:3:3:0:0","newc:3:3:0:0"]'::jsonb, 'not eligible: the counts stay, nothing is paid: ' || (s->'programmes')::text;
  select x into s from jsonb_array_elements(i->'sellers') x where x->>'seller' = 'Ann Zz';
  assert (s->>'programmes_total')::numeric = 400000 and (i->'total'->>'programmes')::numeric = 600000, 'the others are paid as before: ' || (i->'total')::text;
  -- a typed count for a person who is not eligible still pays nothing
  perform perf_save_payout('{"month":"2033-05-01","seller":"Zz Bee","programme_counts":{"two_piece":1}}', 'Zz Editor');
  select x into s from jsonb_array_elements(perf_incentive('2033-05-01')->'sellers') x where x->>'seller' = 'Bee Zz';
  assert (s->'programmes'->0->>'count')::int = 1 and (s->'programmes'->0->>'overridden')::boolean and (s->>'programmes_total')::numeric = 0, 'a typed count does not make a person eligible';
  -- someone with sales and no row in the split: counted as before, marked as outside the split
  insert into ops_tickets(store_id, source, ticket_no, sold_at, status, seller) values (1, 'colibri', 'TS-X', '2033-05-11', 'posted', 'Zz Walk') returning ticket_id into t;
  insert into ops_ticket_lines(ticket_id, line_no, kind, item_name, qty, price_current, net, brand_raw) values (t, 1, 'sale', 'Zz', 2, 1000000, 2000000, 'Zz Brand');
  select x into s from jsonb_array_elements(perf_incentive('2033-05-01')->'sellers') x where x->>'seller' = 'Zz Walk';
  assert not (s->>'in_split')::boolean and (s->>'eligible')::boolean and (s->>'programmes_total')::numeric = 100000 and s->'person_id' = 'null'::jsonb, 'outside the split: as before: ' || s::text;

  -- ---- a month saved the old way (typed plans, no share, no person) reads and computes as before
  insert into perf_months(store_id, month, plan_uzs, visits, updated_by) values (1, '2033-06-01', 60000000, 10, 'Zz Editor');
  insert into perf_seller_months(store_id, month, seller, plan_uzs, commission, programme_counts, paid_uzs) values
    (1, '2033-06-01', 'Zz Ann', 40000000, true, '{"two_piece":1}', 250000), (1, '2033-06-01', 'Zz Bee', 15000000, false, '{}', null), (1, '2033-06-01', 'Zz Old Hand', 5000000, true, '{}', null);
  insert into ops_tickets(store_id, source, ticket_no, sold_at, status, seller) values (1, 'colibri', 'TS-J1', '2033-06-05', 'posted', 'Zz Ann') returning ticket_id into t;
  insert into ops_ticket_lines(ticket_id, line_no, kind, item_name, qty, price_current, net, brand_raw) values (t, 1, 'sale', 'Zz', 1, 36000000, 36000000, 'Zz Brand');
  d := perf_month('2033-06-01');
  s := d->'inputs'->'sellers';
  assert (select jsonb_agg((x->>'seller') || ':' || (x->>'plan_uzs') || ':' || (x->>'share_pct') || ':' || (x->>'share_derived') || ':' || (x->>'eligible') || ':' || coalesce(x->>'person_id', '-'))
            from jsonb_array_elements(s) x) = jsonb_build_array('Zz Ann:40000000:66.67:true:true:' || pa, 'Zz Bee:15000000:25.00:true:true:' || pb, 'Zz Old Hand:5000000:8.33:true:true:-'),
    -- since 5.3b1 a row saved the old way is linked from its seller name (a name that is no one stays unlinked)
    'old rows: the typed plan, a derived share marked as such, eligible, the person of the name: ' || s::text;
  select x into s from jsonb_array_elements(d->'incentive'->'sellers') x where x->>'seller' = 'Ann Zz';
  assert (s->>'plan')::numeric = 40000000 and (s->>'attainment')::numeric = 0.9 and (s->>'commission')::numeric = 360000 and (s->'programmes'->0->>'count')::int = 1
     and (s->>'programmes_total')::numeric = 100000 and (s->>'paid')::numeric = 250000 and (s->>'eligible')::boolean and (s->>'in_split')::boolean, 'old rows compute as before: ' || s::text;
  -- correcting the visits without sending the split leaves the old rows as they are
  d := perf_save_month('{"month":"2033-06-01","plan_uzs":60000000,"visits":12}', 'Zz Editor');
  assert (select jsonb_agg(to_jsonb(m) - 'store_id' - 'month' order by m.seller) from perf_seller_months m where m.month = '2033-06-01')
       = replace(replace('[{"seller":"Zz Ann","plan_uzs":40000000,"commission":true,"programme_counts":{"two_piece":1},"paid_uzs":250000,"share_pct":null,"eligible":true,"person_id":"PA","pos":null},
           {"seller":"Zz Bee","plan_uzs":15000000,"commission":false,"programme_counts":{},"paid_uzs":null,"share_pct":null,"eligible":true,"person_id":"PB","pos":null},
           {"seller":"Zz Old Hand","plan_uzs":5000000,"commission":true,"programme_counts":{},"paid_uzs":null,"share_pct":null,"eligible":true,"person_id":null,"pos":null}]', 'PA', pa::text), 'PB', pb::text)::jsonb
     and (d->'inputs'->>'visits')::int = 12, 'an old month keeps its rows when the split is not sent';
  -- a changed store plan does not touch typed plans (there is no share to follow)
  perform perf_save_month('{"month":"2033-06-01","plan_uzs":70000000,"visits":12}', 'Zz Editor');
  assert (select sum(plan_uzs) from perf_seller_months where month = '2033-06-01') = 60000000, 'typed plans stay typed';
  -- "Paid" and counts of an old row are still edited, by its seller name
  perform perf_save_payout('{"month":"2033-06-01","seller":"Zz Bee","paid_uzs":10000}', 'Zz Editor');
  assert (select paid_uzs from perf_seller_months where month = '2033-06-01' and seller = 'Zz Bee') = 10000, 'an old row takes "Paid"';
  -- turning an old month into a split: the person takes over the row of the same seller name, with its counts and "Paid"
  begin perform perf_save_month(('{"month":"2033-06-01","plan_uzs":70000000,"sellers":[{"person_id":"' || pa || '","share_pct":100}]}')::jsonb, 'Zz Editor');
    who := 'no error'; exception when raise_exception then who := sqlerrm; end;
  assert who = f, 'an old row with "Paid" does not vanish: ' || who;
  perform perf_save_month(('{"month":"2033-06-01","plan_uzs":70000000,"sellers":[{"person_id":"' || pa || '","share_pct":80},{"person_id":"' || pb || '","share_pct":20}]}')::jsonb, 'Zz Editor');
  assert (select jsonb_agg(jsonb_build_array(seller, plan_uzs, share_pct, person_id, programme_counts, paid_uzs) order by pos) from perf_seller_months where month = '2033-06-01')
       = jsonb_build_array(jsonb_build_array('Zz Ann', 56000000, 80.00, pa, '{"two_piece":1}'::jsonb, 250000), jsonb_build_array('Zz Bee', 14000000, 20.00, pb, '{}'::jsonb, 10000)),
    'converted: shares and people, counts and "Paid" kept, the empty old row gone';

  -- ---- "Copy last month": the month after carries last month's split, old rows matched to people by seller name
  insert into perf_months(store_id, month, plan_uzs, updated_by) values (1, '2033-08-01', 50000000, 'Zz Editor');
  insert into perf_seller_months(store_id, month, seller, plan_uzs, commission) values (1, '2033-08-01', 'Zz Ann', 30000000, false), (1, '2033-08-01', 'Zz Old Hand', 20000000, true);
  s := perf_month('2033-09-01')->'inputs'->'prev_sellers';
  assert s = jsonb_build_array(
      jsonb_build_object('seller', 'Zz Ann', 'person_id', pa, 'on_list', true, 'commission', false, 'eligible', true, 'share_pct', 60.00),
      jsonb_build_object('seller', 'Zz Old Hand', 'person_id', null, 'on_list', false, 'commission', true, 'eligible', true, 'share_pct', 40.00)), 'last month, saved the old way: ' || s::text;
  s := perf_month('2033-06-01')->'inputs'->'prev_sellers';
  assert (select jsonb_agg((x->>'seller') || ':' || (x->>'share_pct') || ':' || (x->>'eligible') || ':' || (x->>'on_list')) from jsonb_array_elements(s) x)
       = '["Zz Ann:37.50:true:true","Zz Bee:37.50:false:true","Zz Cee:25.00:true:true"]'::jsonb, 'last month, saved as a split, in its order: ' || s::text;
  update board_users set sells = false where id = pc;   -- (since 5.3b the list is the Sells tick)
  s := perf_month('2033-06-01')->'inputs'->'prev_sellers';
  assert (s->2->>'person_id')::uuid = pc and not (s->2->>'on_list')::boolean, 'a person no longer on the list is marked: ' || s::text;
  assert perf_month('2033-01-01')->'inputs'->'prev_sellers' = '[]'::jsonb and perf_month('2033-01-01')->'inputs'->'sellers' = '[]'::jsonb
     and perf_month('2033-01-01')->'incentive'->'scheme'->'rules'->'programmes'->1->>'key' = 'newc', 'a month with nothing typed: empty lists, and still the scheme''s rules';

  -- ---- the key of a row is the name the tickets carry, from the till and from Colibri alike
  -- A rep whose label (what the till and Access show) differs from the source name (what the tickets store), with a
  -- Colibri spelling mapped to it. The till turns the label into the source name (pos_post_sale, same lookup as
  -- pos_rep_source); the Colibri loader turns the mapped spelling into the source name. The split row carries it too.
  insert into crm_sales_reps(source_name, label, active) values ('Zz Dee Longname', 'Dee', true);
  insert into crm_rep_aliases(alias, source_name) values ('ZZ DEE L.', 'Zz Dee Longname');
  -- since wave 5, slice 5.3b the till stores the person's name and picks only a person who sells: the person is named
  -- by the Colibri spelling, as every switched-on seller is in production (pre-check P4)
  insert into board_users(name, signin_hash, active, sells, crm_rep_label) values ('Zz Dee Longname', 'zz-hash-ts-h', true, true, 'Dee') returning id into p_none;
  -- The till and the Performance list agree only since 5.3b3: both name the seller by label ('Dee') and tie the sale to the
  -- person; the ticket stores the person's name beside the link
  assert (select x->>'seller' from jsonb_array_elements(perf_sellers()) x where (x->>'person_id')::uuid = p_none) = 'Dee'
     and pos_rep_source('Dee') = 'Zz Dee Longname', 'the list shows the label the till picks; the ticket carries the person''s name';
  update pos_settings set go_live_date = null;
  d := ops_load_tickets(jsonb_build_object('tickets', jsonb_build_array(jsonb_build_object('ticket_no', 'TS-K1', 'sold_at', '2033-10-05',
         'seller_raw', 'zz dee l.', 'client_raw', null, 'note', null, 'source_file', 'ZZ-split.xlsx', 'payments', '[]'::jsonb,
         'lines', jsonb_build_array(jsonb_build_object('line_no', 1, 'kind', 'sale', 'item_name', 'Zz', 'qty', 1, 'net', 4000000, 'brand_raw', 'Zz Brand'))))), 'Zz Editor');
  assert (select seller from ops_tickets where ticket_no = 'TS-K1') = 'Zz Dee Longname', 'a Colibri ticket carries the source name: ' || d::text;
  -- a till sale is stored the same way (the till's own posting is tested in pos_t3; here the row it writes)
  insert into ops_tickets(store_id, source, ticket_no, sold_at, status, seller) values (1, 'delardi', 'TS-K2', '2033-10-06', 'posted', pos_rep_source('Dee')) returning ticket_id into t;
  insert into ops_ticket_lines(ticket_id, line_no, kind, item_name, qty, price_current, net, brand_raw) values (t, 1, 'sale', 'Zz', 1, 6000000, 6000000, 'Zz Brand');
  d := perf_save_month(('{"month":"2033-10-01","plan_uzs":20000000,"sellers":[{"person_id":"' || p_none || '","share_pct":100}]}')::jsonb, 'Zz Editor');
  assert jsonb_array_length(d->'incentive'->'sellers') = 1, 'one person, one line: the target and both tickets meet: ' || (d->'incentive'->'sellers')::text;
  s := d->'incentive'->'sellers'->0;
  assert s->>'seller' = 'Dee' and (s->>'in_split')::boolean and (s->>'person_id')::uuid = p_none and (s->>'tickets')::int = 2
     and (s->>'net')::numeric = 10000000 and (s->>'plan')::numeric = 20000000 and (s->>'attainment')::numeric = 0.5, 'the person''s target joins their sales from both sources: ' || s::text;
  assert d->'inputs'->'sellers'->0->>'name' = 'Dee', 'and the screen shows the label';

  -- ---- same security settings as the rest: security definer, fixed search path, closed to the page
  foreach f in array array['perf_save_month(jsonb,text)', 'perf_save_payout(jsonb,text)', 'perf_sellers()', 'perf_incentive(date,smallint)', 'perf_month(date,smallint)'] loop
    assert (select p.prosecdef and p.proconfig @> array['search_path=public, pg_temp'] from pg_proc p where p.oid = ('public.' || f)::regprocedure), f || ': security definer with search_path';
    assert not has_function_privilege('anon', 'public.' || f, 'execute') and not has_function_privilege('authenticated', 'public.' || f, 'execute'), f || ' is open';
  end loop;
  assert not exists (select 1 from lock_open_objects() o where o.name like '%perf_%'), 'nothing of Performance is open to the outside roles';
end $$;
rollback;

-- ---------------------------------------------------------------- the rollback file, then the migration again
-- The rollback puts back perf_save_month (as in 20261212_dev_2_access.sql), perf_incentive and perf_month (as in
-- 20261120_perf_1_performance.sql) byte for byte, and drops the two new functions; the four columns stay. It commits,
-- so it runs outside the block above; the migration is then applied again, then 5.3b3 on top (see below), and must
-- give the same functions.
select string_agg(p.proname || ' ' || md5(p.prosrc) || ' ' || length(p.prosrc), ', ' order by p.proname) as fn_new from pg_proc p
 where p.pronamespace = 'public'::regnamespace and p.proname in ('perf_save_month', 'perf_incentive', 'perf_month', 'perf_save_payout', 'perf_sellers') \gset
\i db/rollback/perf_w4_1a_target_split_rollback.sql
select string_agg(p.proname || ' ' || md5(p.prosrc) || ' ' || length(p.prosrc), ', ' order by p.proname) as fn_rb from pg_proc p
 where p.pronamespace = 'public'::regnamespace and p.proname in ('perf_save_month', 'perf_incentive', 'perf_month', 'perf_save_payout', 'perf_sellers') \gset
select (select count(*) from lock_open_objects()) as rb_open,
       (select count(*) from information_schema.columns where table_schema = 'public' and table_name = 'perf_seller_months'
           and column_name in ('share_pct', 'eligible', 'person_id', 'pos')) as rb_cols \gset
begin;
\i db/migrations/archive/20261221_perf_w4_1a_target_split.sql
commit;
-- The archived migration holds the functions as wave 4.1 wrote them; since 5.3b3 (20261230_acc_w5_03b3_perf.sql)
-- they read the person links. That step is applied again on top (as production got it: db/dev/make_paste.sh --body), so
-- the database is the built one again and the functions must be the same as before the rollback.
\set b3_body `db/dev/make_paste.sh --body "$(ls db/migrations/20261230_acc_w5_03b3_perf.sql db/migrations/archive/20261230_acc_w5_03b3_perf.sql 2>/dev/null | head -1)" | sed -E '/^(begin|commit);[[:space:]]*$/d'`
begin;
:b3_body
commit;
select string_agg(p.proname || ' ' || md5(p.prosrc) || ' ' || length(p.prosrc), ', ' order by p.proname) as fn_again from pg_proc p
 where p.pronamespace = 'public'::regnamespace and p.proname in ('perf_save_month', 'perf_incentive', 'perf_month', 'perf_save_payout', 'perf_sellers') \gset
select (select count(*) from lock_open_objects()) as again_open \gset
select set_config('zz.fn_rb', :'fn_rb', false) as s1, set_config('zz.fn_new', :'fn_new', false) as s2, set_config('zz.fn_again', :'fn_again', false) as s3,
       set_config('zz.counts', :'rb_open' || ' ' || :'rb_cols' || ' ' || :'again_open', false) as s4 \gset
do $$ begin
  assert current_setting('zz.fn_rb') = 'perf_incentive b63324cb06980dcdd63ad80959da12bf 6518, perf_month 71f75eedc256da2795e9db23197f0535 4784, '
                                    || 'perf_save_month e6a6d42a02090d968f50ea43997dc200 4291',
         'the rollback restores the three functions as they were, and the two new ones are gone: ' || current_setting('zz.fn_rb');
  assert current_setting('zz.counts') = '0 4 0', 'open objects after the rollback, columns kept, open objects after applying again: ' || current_setting('zz.counts');
  assert current_setting('zz.fn_again') = current_setting('zz.fn_new'), 'applied again with 5.3b3 on top, the functions are the same';
end $$;
select ' ok' as result;

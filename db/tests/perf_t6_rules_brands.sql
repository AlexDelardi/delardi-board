-- Performance, wave 4.1: the "Whose sale it is" rules (perf_rules, perf_rule_add, perf_rule_remove), the seller check of
-- "Correct ticket" (perf_mark_ticket) and the Brands arrivals read from the Inventory register (perf_brands).
-- Invented people, clients, brands and amounts only (Zz names). The rules part uses tickets of the last months (the
-- counts look twelve months back from today); the brands part a store of its own in 2035 and 2036.
-- Rolled back; the last part runs the rollback file and the migration again.
begin;
do $$
declare
  d jsonb; b jsonb; x jsonb; e text; t uuid; fn text; r record;
  today date := (now() at time zone 'Asia/Tashkent')::date;
  ed uuid; pa uuid; pb uuid;
  t1 uuid; t2 uuid; t3 uuid; t4 uuid; t5 uuid; t6 uuid; t7 uuid;
  id_client bigint; id_note bigint; id_sell bigint; id_old bigint; id_first bigint;
  r1 bigint; r2 bigint; r3 bigint; v_line uuid;
  n_marks int;
begin
  -- ================================================================ fixtures
  insert into board_users(name, signin_hash, active, can_view_performance, can_edit_performance) values ('Zz Editor', 'zz-hash-ru-1', true, true, true) returning id into ed;
  insert into board_users(name, signin_hash, active, can_view_performance) values ('Zz Viewer', 'zz-hash-ru-2', true, true);
  insert into board_users(name, signin_hash, active) values ('Zz Nobody', 'zz-hash-ru-3', true);
  insert into board_users(name, signin_hash, active, can_view_performance, can_edit_performance) values ('Zz Off', 'zz-hash-ru-4', false, true, true);
  insert into crm_sales_reps(source_name, label, active) values ('Zz Ann', 'Ann Zz', true), ('Zz Bee', 'Bee Zz', true), ('Zz Gone', 'Gone Zz', false);
  insert into board_users(name, signin_hash, active, crm_rep_label) values ('Zz Person Ann', 'zz-hash-ru-a', true, 'Ann Zz') returning id into pa;
  insert into board_users(name, signin_hash, active, crm_rep_label) values ('Zz Person Bee', 'zz-hash-ru-b', true, 'Bee Zz') returning id into pb;
  insert into crm_clients(client_id, record_type, name_colibri) values
    ('DLD-9701', 'client', 'Zztest Owner'), ('DLD-9702', 'client', 'Zztest Plain'), ('DLD-9703', 'client', 'Zztest Other');
  -- tickets of the last twelve months, all sold by Zz Ann
  --   t1 client 9701                       t2 note "… ZZGIFT …"            t3 client 9701 and the note "zzgift"
  --   t4 note "zzgift", corrected by hand  t5 note "zzgift", 13 months ago  t6 note "zzsold bee zzsold second"
  --   t7 note "zzsold bee", seller corrected by hand; plus a training ticket with every word
  for r in select * from (values (1, 20, 'DLD-9701', null), (2, 40, 'DLD-9702', 'paid by card; ZZGIFT for a friend'), (3, 60, 'DLD-9701', 'zzgift'),
      (4, 80, 'DLD-9702', 'zzgift'), (5, 400, 'DLD-9702', 'zzgift'), (6, 100, 'DLD-9703', 'Zzsold Bee zzsold second'), (7, 120, 'DLD-9703', 'zzsold bee')) v(i, ago, cl, note) loop
    insert into ops_tickets(store_id, source, ticket_no, sold_at, status, seller, client_id, note) values (1, 'colibri', 'RU-' || r.i, today - r.ago, 'posted', 'Zz Ann', r.cl, r.note) returning ticket_id into t;
    insert into ops_ticket_lines(ticket_id, line_no, kind, item_name, qty, price_current, net, brand_raw) values (t, 1, 'sale', 'Zz', 1, 1000000, 1000000, 'Zz Brand');
    case r.i when 1 then t1 := t; when 2 then t2 := t; when 3 then t3 := t; when 4 then t4 := t; when 5 then t5 := t; when 6 then t6 := t; else t7 := t; end case;
  end loop;
  insert into ops_tickets(store_id, source, ticket_no, sold_at, status, seller, client_id, note) values (1, 'training', 'RU-T', today - 10, 'posted', 'Zz Ann', 'DLD-9701', 'zzgift zzsold bee');
  select count(*) into n_marks from perf_ticket_marks;
  delete from perf_input_log;

  -- ================================================================ the rights, inside the database
  foreach e in array array['Zz Nobody', 'Zz Off', 'Zz Unknown', ''] loop
    foreach fn in array array['select perf_rules($1)', 'select perf_rule_add(''{"kind":"note","pattern":"zzgift","basis":"other"}''::jsonb, $1)', 'select perf_rule_remove(''basis'', 1, $1)'] loop
      begin execute fn using e; d := null; exception when raise_exception then d := to_jsonb(sqlerrm); end;
      assert d = '"Your account cannot open Performance."'::jsonb, format('refused (%s) %s: %s', e, fn, coalesce(d::text, 'no error'));
    end loop;
  end loop;
  begin perform perf_rules(null); e := null; exception when raise_exception then e := sqlerrm; end;
  assert e = 'Your account cannot open Performance.', 'no actor at all';
  -- See Performance alone reads, and is refused on both changes
  d := perf_rules('Zz Viewer');
  assert not (d->>'can_edit')::boolean and jsonb_typeof(d->'basis') = 'array' and jsonb_typeof(d->'seller') = 'array', 'a viewer reads the rules: ' || d::text;
  foreach fn in array array['select perf_rule_add(''{"kind":"note","pattern":"zzgift","basis":"other"}''::jsonb, $1)', 'select perf_rule_remove(''basis'', 1, $1)'] loop
    begin execute fn using 'Zz Viewer'; e := null; exception when raise_exception then e := sqlerrm; end;
    assert e = 'This account cannot edit Performance.', format('a viewer is refused on %s: %s', fn, coalesce(e, 'no error'));
  end loop;
  assert not exists (select 1 from perf_basis_rules where pattern ilike 'zz%') and not exists (select 1 from perf_input_log), 'a refusal writes nothing';

  -- ================================================================ what a rule must be
  for r in select * from (values
      ('{}', 'Choose what kind of rule it is.'), ('{"kind":"gift","pattern":"zzgift"}', 'Choose what kind of rule it is.'),
      ('{"kind":"client","pattern":"  ","basis":"founder"}', 'Type the client''s reference.'),
      ('{"kind":"client","pattern":"DLD-0000-NOPE","basis":"founder"}', 'No client with that reference.'),
      ('{"kind":"client","pattern":"DLD-9701","basis":"retail"}', 'Choose why the sale is left out of retail.'),
      ('{"kind":"client","pattern":"DLD-9701"}', 'Choose why the sale is left out of retail.'),
      ('{"kind":"note","pattern":" zz ","basis":"staff"}', 'The words must be at least 3 characters long.'),
      ('{"kind":"note","pattern":"","basis":"staff"}', 'The words must be at least 3 characters long.'),
      ('{"kind":"note","pattern":"zz%gift","basis":"staff"}', 'The words cannot contain %, _ or \.'),
      ('{"kind":"note","pattern":"zz_gift","basis":"staff"}', 'The words cannot contain %, _ or \.'),
      ('{"kind":"seller","pattern":"zz\\gift"}', 'The words cannot contain %, _ or \.'),
      ('{"kind":"note","pattern":"zzgift","basis":"gift"}', 'Choose why the sale is left out of retail.'),
      ('{"kind":"seller","pattern":"zzsold bee"}', 'Choose the person from the list.'),
      ('{"kind":"seller","pattern":"zzsold bee","person_id":"Zz Bee"}', 'Choose the person from the list.'),
      ('{"kind":"seller","pattern":"zz","person_id":"x"}', 'The words must be at least 3 characters long.')) v(p, msg) loop
    begin perform perf_rule_add(r.p::jsonb, 'Zz Editor'); e := null; exception when raise_exception then e := sqlerrm; end;
    assert e = r.msg, format('%s → %s (wanted %s)', r.p, coalesce(e, 'no error'), r.msg);
  end loop;
  begin perform perf_rule_add(jsonb_build_object('kind', 'note', 'basis', 'staff', 'pattern', repeat('z', 81)), 'Zz Editor'); e := null; exception when raise_exception then e := sqlerrm; end;
  assert e = 'The words can be at most 80 characters.', 'words too long: ' || coalesce(e, 'no error');
  begin perform perf_rule_add(jsonb_build_object('kind', 'seller', 'pattern', 'zzsold bee', 'person_id', ed), 'Zz Editor'); e := null; exception when raise_exception then e := sqlerrm; end;
  assert e = 'Choose the person from the list.', 'a person who is not a salesperson cannot be named: ' || coalesce(e, 'no error');
  begin perform perf_rule_add(jsonb_build_object('kind', 'note', 'basis', 'staff', 'pattern', 'zzgift', 'note', repeat('z', 201)), 'Zz Editor'); e := null; exception when raise_exception then e := sqlerrm; end;
  assert e = 'The reason can be at most 200 characters.', 'reason too long: ' || coalesce(e, 'no error');
  assert not exists (select 1 from perf_basis_rules where pattern ilike 'zz%' or pattern like 'DLD-97%') and not exists (select 1 from perf_seller_rules where pattern ilike 'zz%')
     and not exists (select 1 from perf_input_log), 'a refused rule writes nothing';

  -- ================================================================ before any rule: every ticket is retail, sold by its own seller
  assert (select count(*) from perf_tickets(today - 500, today + 1) where ticket_no like 'RU-%' and basis = 'retail' and seller = 'Zz Ann') = 7, 'no rule yet';
  -- a rule that was there before the screen: nobody is on record for it
  insert into perf_seller_rules(pattern, seller) values ('zzsold second', 'Zz Gone') returning rule_id into id_old;
  insert into perf_seller_rules(pattern, seller) values ('zzsold first', 'Zz Typed By Hand') returning rule_id into id_first;

  -- ================================================================ adding
  d := perf_rule_add('{"kind":"client","pattern":" dld-9701 ","basis":"founder","note":" Zz owner "}', 'Zz Editor');
  select rule_id into id_client from perf_basis_rules where kind = 'client' and pattern = 'DLD-9701';
  assert id_client is not null and (select basis = 'founder' and note = 'Zz owner' and added_by = 'Zz Editor' and added_at is not null from perf_basis_rules where rule_id = id_client),
    'a client rule is stored under the reference in capitals, with who added it';
  d := perf_rule_add('{"kind":"note","pattern":" ZzGift ","basis":"staff"}', 'Zz Editor');
  select rule_id into id_note from perf_basis_rules where kind = 'note' and pattern = 'ZzGift';
  assert id_note is not null, 'a note rule is stored as typed, trimmed';
  d := perf_rule_add(jsonb_build_object('kind', 'seller', 'pattern', 'zzsold bee', 'person_id', upper(pb::text), 'basis', 'founder', 'seller', 'Zz Typed'), 'Zz Editor');
  select rule_id into id_sell from perf_seller_rules where pattern = 'zzsold bee';
  assert (select seller = 'Zz Bee' and added_by = 'Zz Editor' from perf_seller_rules where rule_id = id_sell), 'a seller rule stores the name the tickets carry for the person chosen, not what the page typed';
  -- the same rule twice, whatever the case
  for r in select * from (values ('{"kind":"client","pattern":"dld-9701","basis":"trade"}'), ('{"kind":"note","pattern":"zzGIFT","basis":"other"}')) v(p) loop
    begin perform perf_rule_add(r.p::jsonb, 'Zz Editor'); e := null; exception when raise_exception then e := sqlerrm; end;
    assert e = 'There is already a rule for that.', format('twice %s: %s', r.p, coalesce(e, 'no error'));
  end loop;
  begin perform perf_rule_add(jsonb_build_object('kind', 'seller', 'pattern', 'ZZSOLD BEE', 'person_id', pa), 'Zz Editor'); e := null; exception when raise_exception then e := sqlerrm; end;
  assert e = 'There is already a rule for that.', 'the same words for another seller: ' || coalesce(e, 'no error');
  -- the same words may leave a sale out of retail and name a seller: two different rules
  perform perf_rule_add(jsonb_build_object('kind', 'seller', 'pattern', 'zzgift', 'person_id', pa), 'Zz Editor');
  perform perf_rule_remove('seller', (select rule_id from perf_seller_rules where pattern = 'zzgift'), 'Zz Editor');

  -- ================================================================ the list, with what each rule decides
  d := perf_rules('Zz Editor');
  assert (d->>'can_edit')::boolean and d->>'since' = (today - interval '12 months')::date::text, 'the editor may change; twelve months back: ' || (d - 'basis' - 'seller' - 'people')::text;
  assert (select count(*) from jsonb_array_elements(d->'people') p where p->>'seller' in ('Zz Ann', 'Zz Bee')) = 2, 'the people a seller rule can name';
  select v into x from jsonb_array_elements(d->'basis') v where (v->>'id')::bigint = id_client;
  -- t1 and t3 (the client rule wins over the note rule on t3); the training ticket never counts
  assert x->>'kind' = 'client' and x->>'pattern' = 'DLD-9701' and x->>'basis' = 'founder' and x->>'client_name' = 'Zztest Owner' and x->>'note' = 'Zz owner'
     and x->>'added_by' = 'Zz Editor' and (x->>'added_at') is not null and (x->>'tickets')::int = 2, 'the client rule: ' || x::text;
  select v into x from jsonb_array_elements(d->'basis') v where (v->>'id')::bigint = id_note;
  -- t2 and t4; t3 belongs to the client rule; t5 is older than twelve months
  assert x->>'kind' = 'note' and x->>'basis' = 'staff' and (x->>'client_name') is null and (x->>'tickets')::int = 2, 'the note rule: ' || x::text;
  select v into x from jsonb_array_elements(d->'seller') v where (v->>'id')::bigint = id_sell;
  -- t7 only: on t6 the older rule ("zzsold second") is the one perf_tickets takes
  assert x->>'seller' = 'Zz Bee' and x->>'seller_name' = 'Bee Zz' and (x->>'on_list')::boolean and (x->>'tickets')::int = 1 and x->>'added_by' = 'Zz Editor', 'the seller rule: ' || x::text;
  select v into x from jsonb_array_elements(d->'seller') v where (v->>'id')::bigint = id_old;
  assert x->>'seller' = 'Zz Gone' and x->>'seller_name' = 'Gone Zz' and not (x->>'on_list')::boolean and (x->>'tickets')::int = 1
     and (x->>'added_by') is null and (x->>'added_at') is null, 'an older rule: no one on record, its seller shown by label though off the list: ' || x::text;
  select v into x from jsonb_array_elements(d->'seller') v where (v->>'id')::bigint = id_first;
  assert x->>'seller_name' = 'Zz Typed By Hand' and not (x->>'on_list')::boolean and (x->>'tickets')::int = 0, 'a seller typed by hand long ago stays readable: ' || x::text;
  assert (d->>'marks')::int = n_marks and (d->>'marks_recent')::int >= 0, 'tickets corrected by hand: ' || (d->>'marks');
  -- the answer of an add or a remove is the same list
  d := perf_rule_add('{"kind":"note","pattern":"zzanswer","basis":"other"}', 'Zz Editor');
  assert d = perf_rules('Zz Editor') and exists (select 1 from jsonb_array_elements(d->'basis') v where v->>'pattern' = 'zzanswer'), 'an add answers with the list, the new rule in it';
  d := perf_rule_remove('basis', (select rule_id from perf_basis_rules where pattern = 'zzanswer'), 'Zz Editor');
  assert d = perf_rules('Zz Editor') and not exists (select 1 from jsonb_array_elements(d->'basis') v where v->>'pattern' = 'zzanswer'), 'a remove answers with the list, the rule gone from it';

  -- ================================================================ what the rules do to the tickets (perf_tickets is unchanged, it reads the tables)
  assert (select string_agg(ticket_no || ':' || basis || ':' || seller, ' ' order by ticket_no) from perf_tickets(today - 500, today + 1) where ticket_no like 'RU-%')
       = 'RU-1:founder:Zz Ann RU-2:staff:Zz Ann RU-3:founder:Zz Ann RU-4:staff:Zz Ann RU-5:staff:Zz Ann RU-6:retail:Zz Gone RU-7:retail:Zz Bee',
    'the rules count the tickets: ' || (select string_agg(ticket_no || ':' || basis || ':' || seller, ' ' order by ticket_no) from perf_tickets(today - 500, today + 1) where ticket_no like 'RU-%');

  -- ================================================================ a ticket corrected by hand is not the rule's any more
  perform perf_mark_ticket(t4, '{"basis":"retail"}', 'Zz Editor');
  perform perf_mark_ticket(t7, '{"seller":"Zz Ann"}', 'Zz Editor');
  d := perf_rules('Zz Editor');
  assert (select (v->>'tickets')::int from jsonb_array_elements(d->'basis') v where (v->>'id')::bigint = id_note) = 1
     and (select (v->>'tickets')::int from jsonb_array_elements(d->'seller') v where (v->>'id')::bigint = id_sell) = 0
     and (d->>'marks')::int = n_marks + 2 and (d->>'marks_recent')::int >= 2, 'hand corrections take a ticket from its rule and are counted: ' || (d - 'people')::text;
  -- a client put on a ticket by hand is the client the rule looks at
  perform perf_mark_ticket(t2, '{"client_id":"DLD-9701"}', 'Zz Editor');
  d := perf_rules('Zz Editor');
  assert (select (v->>'tickets')::int from jsonb_array_elements(d->'basis') v where (v->>'id')::bigint = id_client) = 3
     and (select (v->>'tickets')::int from jsonb_array_elements(d->'basis') v where (v->>'id')::bigint = id_note) = 0, 'the corrected client decides: ' || (d->'basis')::text;
  perform perf_mark_ticket(t2, '{}', 'Zz Editor'); perform perf_mark_ticket(t4, '{}', 'Zz Editor'); perform perf_mark_ticket(t7, '{}', 'Zz Editor');

  -- ================================================================ "Correct ticket": the seller is a known name
  perform perf_mark_ticket(t1, '{"seller":"Zz Bee"}', 'Zz Editor');                 -- a person of the list
  assert (select seller from perf_tickets(today - 30, today + 1) where ticket_id = t1) = 'Zz Bee', 'a person of the list';
  insert into ops_tickets(store_id, source, ticket_no, sold_at, status, seller) values (1, 'colibri', 'RU-OLD', today - 900, 'posted', 'Zz Left Long Ago');
  perform perf_mark_ticket(t1, '{"seller":" Zz Left Long Ago "}', 'Zz Editor');     -- not on the list, but a name tickets carry
  assert (select seller from perf_ticket_marks where ticket_id = t1) = 'Zz Left Long Ago', 'a name the tickets carry';
  foreach e in array array['Zz Nobody Sells', 'zz bee', 'Bee Zz'] loop
    begin perform perf_mark_ticket(t1, jsonb_build_object('seller', e), 'Zz Editor'); fn := null; exception when raise_exception then fn := sqlerrm; end;
    assert fn = 'Choose the seller from the list.', format('an unknown seller (%s): %s', e, coalesce(fn, 'no error'));
  end loop;
  assert (select seller from perf_ticket_marks where ticket_id = t1) = 'Zz Left Long Ago', 'a refused correction changes nothing';
  -- a correction typed before the check stays readable and can be saved again with another field changed
  update perf_ticket_marks set seller = 'Zz Typed Freely' where ticket_id = t1;
  perform perf_mark_ticket(t1, '{"seller":"Zz Typed Freely","basis":"trade","note":"Zz why"}', 'Zz Editor');
  assert (select seller = 'Zz Typed Freely' and basis = 'trade' from perf_ticket_marks where ticket_id = t1), 'the name already on the correction is kept';
  begin perform perf_mark_ticket(t3, '{"seller":"Zz Typed Freely"}', 'Zz Editor'); e := null; exception when raise_exception then e := sqlerrm; end;
  assert e = 'Choose the seller from the list.', 'but it cannot be put on another ticket';
  perform perf_mark_ticket(t1, '{}', 'Zz Editor');

  -- ================================================================ removing
  for r in select * from (values ('basis', -1, 'That rule was not found. Open the list again.'), ('seller', -1, 'That rule was not found. Open the list again.'),
      ('note', 1, 'Choose what kind of rule it is.'), (null, 1, 'Choose what kind of rule it is.')) v(k, id, msg) loop
    begin perform perf_rule_remove(r.k, r.id, 'Zz Editor'); e := null; exception when raise_exception then e := sqlerrm; end;
    assert e = r.msg, format('remove %s %s: %s', r.k, r.id, coalesce(e, 'no error'));
  end loop;
  -- a seller rule's number is not a basis rule's
  begin perform perf_rule_remove('basis', id_sell + 100000, 'Zz Editor'); e := null; exception when raise_exception then e := sqlerrm; end;
  assert e like 'That rule was not found%', 'a number of the other list';
  d := perf_rule_remove('basis', id_client, 'Zz Editor');
  assert not exists (select 1 from perf_basis_rules where rule_id = id_client) and not exists (select 1 from jsonb_array_elements(d->'basis') v where (v->>'id')::bigint = id_client), 'the client rule is gone';
  -- t3 now falls to the note rule
  assert (select (v->>'tickets')::int from jsonb_array_elements(d->'basis') v where (v->>'id')::bigint = id_note) = 3, 'the next rule takes the ticket: ' || (d->'basis')::text;
  perform perf_rule_remove('basis', id_note, 'Zz Editor');
  perform perf_rule_remove('seller', id_sell, 'Zz Editor');
  assert (select string_agg(ticket_no || ':' || basis || ':' || seller, ' ' order by ticket_no) from perf_tickets(today - 500, today + 1) where ticket_no like 'RU-%')
       = 'RU-1:retail:Zz Ann RU-2:retail:Zz Ann RU-3:retail:Zz Ann RU-4:retail:Zz Ann RU-5:retail:Zz Ann RU-6:retail:Zz Gone RU-7:retail:Zz Ann', 'without the rules the tickets are counted as before';
  begin perform perf_rule_remove('basis', id_note, 'Zz Editor'); e := null; exception when raise_exception then e := sqlerrm; end;
  assert e like 'That rule was not found%', 'removed twice';

  -- ================================================================ the log
  assert (select count(*) from perf_input_log where what = 'rule_add') = 5 and (select count(*) from perf_input_log where what = 'rule_remove') = 5, 'every add and remove is written down';
  assert (select new->>'pattern' = 'DLD-9701' and new->>'basis' = 'founder' and old is null and actor = 'Zz Editor' from perf_input_log where what = 'rule_add' and ref = 'basis:' || id_client), 'an add keeps the rule';
  assert (select old->>'pattern' = 'zzsold bee' and old->>'seller' = 'Zz Bee' and new is null from perf_input_log where what = 'rule_remove' and ref = 'seller:' || id_sell), 'a remove keeps what was removed';

  -- ================================================================ brands: arrivals from the Inventory register
  insert into ops_stores(store_id, code, name) values (903, 'ZZ-3', 'Zz Third Store');
  insert into perf_months(store_id, month, fx, updated_by) values (903, '2036-03-01', 10000, 'Zz');
  insert into ops_receipts(supplier, arrival_date) values ('Zz Supplier', '2036-03-10') returning receipt_id into r1;
  insert into ops_receipts(supplier, arrival_date, invoice_date) values ('Zz Supplier', '2036-05-02', '2036-01-15') returning receipt_id into r2;
  insert into ops_receipts(supplier, invoice_date) values ('Zz Supplier', '2036-04-01') returning receipt_id into r3;     -- an invoice date only: not an arrival date
  insert into ops_tickets(store_id, source, ticket_no, sold_at, status, seller) values (903, 'colibri', 'RB-1', '2036-03-15', 'posted', 'Zz Ann') returning ticket_id into t;
  insert into ops_ticket_lines(ticket_id, line_no, kind, item_name, qty, price_list, price_current, net, brand_raw) values (t, 1, 'sale', 'Zz', 1, 36000000, 30000000, 30000000, 'Zz Aaa') returning line_id into v_line;
  insert into ops_pieces(store_id, brand, serial, state, price_uzs, receipt_id, arrived_on, sold_line_id) values
    (903, 'Zz Aaa', 'ZZRB-01', 'in_stock', 24000000, r1, null, null),            -- March 2036 by its arrival document
    (903, 'Zz Aaa', 'ZZRB-02', 'sold', 12000000, r1, '2036-06-06', null),        -- March too: the document wins over the day typed by hand
    (903, 'Zz Aaa', 'ZZRB-03', 'reserved', 6000000, null, '2036-03-20', null),   -- March: no document, marked arrived
    (903, 'Zz Aaa', 'ZZRB-04', 'in_stock', 9000000, r3, null, null),             -- no arrival date: the invoice date is not one
    (903, 'Zz Aaa', 'ZZRB-05', 'in_transit', 5000000, r2, null, null),           -- still on its way: not an arrival
    (903, 'Zz Aaa', 'ZZRB-06', 'not_received', 5000000, r1, null, null),         -- never came
    (903, 'zz aaa ', 'ZZRB-07', 'damaged', null, r2, null, null),                -- May 2036, another spelling, no price
    (903, 'Zz Aaa', 'ZZRB-08', 'sold', null, null, '2035-11-05', v_line),        -- November 2035, valued by the line it was sold on
    (903, 'Zz Bbb', 'ZZRB-09', 'sold', 7000000, null, null, null),               -- sold, no arrival date
    (903, 'Zz Bbb', 'ZZRB-10', 'booked_out', 18000000, r2, null, null);          -- May 2036
  -- the old load is still there and no longer read
  insert into perf_arrivals(month, brand, units, rrp_usd, sold_units, left_units) values ('2036-03-01', 'Zz Aaa', 99, 99999, 9, 90), ('2036-03-01', 'Zz Ccc', 5, 500, 1, 4);

  b := perf_brands('2036-03-01', '2036-04-01', 903::smallint);
  select v into x from jsonb_array_elements(b->'brands') v where v->>'brand' = 'Zz Aaa';
  -- March: three pieces, 42 000 000 at the month's own rate of 10 000 → 4 200 USD; one sold, two still there
  assert (x->>'arr_units')::int = 3 and (x->>'arr_rrp_usd')::numeric = 4200 and (x->>'arr_sold_units')::int = 1 and (x->>'arr_left_units')::int = 2, 'arrivals of the month, from the register: ' || x::text;
  -- on hand: 01, 03, 04 and 07 (another spelling, the same brand); 05 on its way
  assert (x->>'stock_units')::int = 4 and (x->>'incoming_units')::int = 1 and (x->>'stock_value')::numeric = 39000000, 'on hand: ' || x::text;
  assert (select count(*) from jsonb_array_elements(b->'brands') v where lower(btrim(v->>'brand')) = 'zz aaa') = 1, 'one line per brand whatever the spelling';
  assert not exists (select 1 from jsonb_array_elements(b->'brands') v where v->>'brand' = 'Zz Ccc'), 'a brand that is only in the old load is not shown';
  select v into x from jsonb_array_elements(b->'brands') v where v->>'brand' = 'Zz Bbb';
  assert (x->>'arr_units') is null and (x->>'stock_units')::int = 1, 'a brand with nothing arrived in the month: ' || x::text;
  assert (b->'total'->>'arr_units')::int = 3 and (b->'total'->>'arr_rrp_usd')::numeric = 4200 and (b->'total'->>'stock_units')::int = 5 and (b->'total'->>'incoming_units')::int = 1, 'totals: ' || (b->'total')::text;
  -- month by month through 2036: March 3, May 2 (18 000 000 at 12 000 → 1 500; the piece without a price adds nothing), nothing else
  assert jsonb_array_length(b->'arrival_months') = 12
     and (select string_agg((m->>'units') || '/' || (m->>'sold_units') || '/' || (m->>'left_units') || '/' || (m->>'rrp_usd')::numeric::text, ' ' order by m->>'month') from jsonb_array_elements(b->'arrival_months') m where (m->>'units')::int > 0)
       = '3/1/2/4200.00 2/0/2/1500.00', 'arrivals by month: ' || (b->'arrival_months')::text;
  assert (b->'arrival_months'->2->>'month') = '2036-03-01' and (b->'arrival_months'->3->>'units')::int = 0, 'April has none: the invoice date is not an arrival date';
  -- by year: 2035 one piece (sold, valued by its sale line: 36 000 000 at 12 000 → 3 000), 2036 five
  assert (select string_agg((y->>'year') || ':' || (y->>'units') || '/' || (y->>'sold_units') || '/' || (y->>'left_units') || '/' || (y->>'rrp_usd')::numeric::text, ' ' order by y->>'year') from jsonb_array_elements(b->'arrival_years') y)
       = '2035:1/1/0/3000.00 2036:5/1/4/5700.00', 'arrivals by year: ' || (b->'arrival_years')::text;
  -- what the figures cover: two pieces have no arrival date (04 on hand, 09 sold); they are in no month and no year
  assert b->'arrival_cover' = jsonb_build_object('source', 'register', 'first_month', '2035-11-01', 'undated_units', 2, 'undated_sold_units', 1, 'undated_left_units', 1), 'what the arrivals cover: ' || (b->'arrival_cover')::text;
  assert (select sum((y->>'units')::int) from jsonb_array_elements(b->'arrival_years') y) + (b->'arrival_cover'->>'undated_units')::int = 8, 'every piece that reached the boutique is in a year or counted as undated';
  -- on hand by year of arrival, by the same date: 2036 has 01, 03, 07 and 10; 04 is unknown
  assert b->'on_hand_by_arrival' = '{"unknown": 1, "years": [{"year": 2036, "units": 4}]}'::jsonb, 'on hand by arrival: ' || (b->'on_hand_by_arrival')::text;
  assert (b->'on_hand_by_arrival'->>'unknown')::int + (select sum((z->>'units')::int) from jsonb_array_elements(b->'on_hand_by_arrival'->'years') z) = (b->'total'->>'stock_units')::int, 'the arrival-age split adds up to what is on hand';
  -- the year takes every month of it; a month with nothing says nothing arrived
  b := perf_brands('2036-01-01', '2037-01-01', 903::smallint);
  assert (select (v->>'arr_units')::int from jsonb_array_elements(b->'brands') v where v->>'brand' = 'Zz Aaa') = 4
     and (select (v->>'arr_units')::int from jsonb_array_elements(b->'brands') v where v->>'brand' = 'Zz Bbb') = 1 and (b->'total'->>'arr_units')::int = 5, 'the year: ' || (b->'total')::text;
  b := perf_brands('2036-04-01', '2036-05-01', 903::smallint);
  assert (b->'total'->>'arr_units')::int = 0 and not exists (select 1 from jsonb_array_elements(b->'brands') v where (v->>'arr_units') is not null), 'April: nothing arrived';
  -- sales by brand are untouched: the ticket of March is there, at its net
  b := perf_brands('2036-03-01', '2036-04-01', 903::smallint);
  assert (b->'total'->>'net')::numeric = 30000000 and b->>'through' = '2036-03-01', 'sales by brand as before: ' || (b->'total')::text;
  -- another store sees none of it
  assert not exists (select 1 from jsonb_array_elements(perf_brands('2036-03-01', '2036-04-01')->'brands') v where v->>'brand' in ('Zz Aaa', 'Zz Bbb')), 'each store has its own register';
  -- an empty register: no arrivals, and the cover says so
  delete from ops_pieces where store_id = 903;
  b := perf_brands('2036-03-01', '2036-04-01', 903::smallint);
  assert b->'arrival_years' = '[]'::jsonb and (b->'arrival_cover'->>'undated_units')::int = 0 and (b->'arrival_cover'->>'first_month') is null and jsonb_array_length(b->'arrival_months') = 12, 'an empty register: ' || (b->'arrival_cover')::text;

  -- ================================================================ closed to the outside roles
  foreach fn in array array['perf_rules(text)', 'perf_rule_add(jsonb,text)', 'perf_rule_remove(text,bigint,text)', 'perf_mark_ticket(uuid,jsonb,text)', 'perf_brands(date,date,smallint)'] loop
    foreach e in array array['anon', 'authenticated', 'public'] loop
      assert not has_function_privilege(e, 'public.' || fn, 'execute'), format('%s is open to %s', fn, e);
    end loop;
    assert has_function_privilege('service_role', 'public.' || fn, 'execute'), format('the service cannot call %s', fn);
    assert (select p.prosecdef and p.proconfig::text like '%search_path=public, pg_temp%' from pg_proc p where p.oid = ('public.' || fn)::regprocedure), format('%s: security definer with a pinned search_path', fn);
  end loop;
  assert not exists (select 1 from lock_open_objects() o where o.name like '%perf_%'), 'nothing of Performance is open to the outside roles';
end $$;
rollback;

-- ---------------------------------------------------------------- the rollback file, then the migration again
-- The rollback drops the three functions and puts perf_mark_ticket and perf_brands back; the rules stay and keep
-- counting. The migration applied again gives the same functions and still lists the rule.
insert into board_users(name, signin_hash, active, can_view_performance, can_edit_performance) values ('Zz Rules Keep', 'zz-hash-ru-keep', true, true, true);
select perf_rule_add('{"kind":"note","pattern":"zzkeep these words","basis":"other"}', 'Zz Rules Keep') is not null as added \gset
select string_agg(p.proname || ' ' || md5(p.prosrc), ', ' order by p.proname) as fn_new from pg_proc p
 where p.pronamespace = 'public'::regnamespace and p.proname in ('perf_rules', 'perf_rule_add', 'perf_rule_remove', 'perf_mark_ticket', 'perf_brands') \gset
\i db/rollback/perf_w4_1d_rules_brands_rollback.sql
select (select count(*) from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname in ('perf_rules', 'perf_rule_add', 'perf_rule_remove')) as rb_fns,
       (select count(*) from lock_open_objects()) as rb_open,
       (select count(*) from perf_basis_rules where pattern = 'zzkeep these words' and added_by = 'Zz Rules Keep') as rb_rows,
       (select (pg_get_functiondef('public.perf_brands(date,date,smallint)'::regprocedure) like '%from perf_arrivals a%')::int) as rb_brands_old,
       (select (pg_get_functiondef('public.perf_mark_ticket(uuid,jsonb,text)'::regprocedure) not like '%Choose the seller%')::int) as rb_mark_old \gset
begin;
\i db/migrations/20261221_perf_w4_1d_rules_brands.sql
commit;
select string_agg(p.proname || ' ' || md5(p.prosrc), ', ' order by p.proname) as fn_again from pg_proc p
 where p.pronamespace = 'public'::regnamespace and p.proname in ('perf_rules', 'perf_rule_add', 'perf_rule_remove', 'perf_mark_ticket', 'perf_brands') \gset
select (select count(*) from lock_open_objects()) as again_open,
       (select count(*) from jsonb_array_elements(perf_rules('Zz Rules Keep')->'basis') v where v->>'pattern' = 'zzkeep these words' and v->>'added_by' = 'Zz Rules Keep') as again_rule \gset
-- tidy up: this part is committed
delete from perf_basis_rules where pattern = 'zzkeep these words';
delete from perf_input_log where actor = 'Zz Rules Keep';
delete from board_users where name = 'Zz Rules Keep';
select set_config('zz.fn_new', :'fn_new', false) as s1, set_config('zz.fn_again', :'fn_again', false) as s2,
       set_config('zz.counts', :'rb_fns' || ' ' || :'rb_open' || ' ' || :'rb_rows' || ' ' || :'rb_brands_old' || ' ' || :'rb_mark_old' || ' ' || :'again_open' || ' ' || :'again_rule', false) as s3 \gset
do $$ begin
  assert current_setting('zz.counts') = '0 0 1 1 1 0 1', 'functions left after the rollback, open objects, the rule kept, brands and the ticket correction as before, open objects after applying again, the rule listed again: ' || current_setting('zz.counts');
  assert current_setting('zz.fn_again') = current_setting('zz.fn_new'), 'applied again, the functions are the same';
  assert not exists (select 1 from board_users where name = 'Zz Rules Keep') and not exists (select 1 from perf_basis_rules where pattern = 'zzkeep these words'), 'tidied up';
end $$;
select ' ok' as result;

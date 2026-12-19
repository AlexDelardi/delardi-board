-- Performance, wave 4.1: the "Whose sale it is" rules (perf_rules, perf_rule_add, perf_rule_remove), the seller check of
-- "Correct ticket" (perf_mark_ticket) and the earlier sellers it can name (perf_earlier_sellers). perf_brands is checked
-- to be untouched: it reads arrivals from perf_arrivals as before.
-- Invented people, clients, brands and amounts only (Zz names). The tickets are of the last months (the counts look
-- twelve months back from today).
-- Rolled back; the last part runs the rollback file and the migration again.
begin;
do $$
declare
  d jsonb; b jsonb; x jsonb; e text; t uuid; fn text; r record;
  today date := (now() at time zone 'Asia/Tashkent')::date;
  ed uuid; pa uuid; pb uuid;
  t1 uuid; t2 uuid; t3 uuid; t4 uuid; t5 uuid; t6 uuid; t7 uuid;
  id_client bigint; id_note bigint; id_sell bigint; id_old bigint; id_first bigint;
  n_marks int;
begin
  -- ================================================================ fixtures
  insert into board_users(name, signin_hash, active, can_view_performance, can_edit_performance) values ('Zz Editor', 'zz-hash-ru-1', true, true, true) returning id into ed;
  insert into board_users(name, signin_hash, active, can_view_performance) values ('Zz Viewer', 'zz-hash-ru-2', true, true);
  insert into board_users(name, signin_hash, active) values ('Zz Nobody', 'zz-hash-ru-3', true);
  insert into board_users(name, signin_hash, active, can_view_performance, can_edit_performance) values ('Zz Off', 'zz-hash-ru-4', false, true, true);
  insert into crm_sales_reps(source_name, label, active) values ('Zz Ann', 'Ann Zz', true), ('Zz Bee', 'Bee Zz', true), ('Zz Gone', 'Gone Zz', false);
  insert into board_users(name, signin_hash, active, sells, crm_rep_label) values ('Zz Ann', 'zz-hash-ru-a', true, true, 'Ann Zz') returning id into pa;
  insert into board_users(name, signin_hash, active, sells, crm_rep_label) values ('Zz Bee', 'zz-hash-ru-b', true, true, 'Bee Zz') returning id into pb;
  -- since 5.3b the sellers are the people with the Sells tick (a former seller: switched off); their names are their
  -- Colibri spellings, as in production (pre-check P4), and the screens show them by label
  insert into board_users(name, signin_hash, active, sells, crm_rep_label) values ('Zz Gone', 'zz-hash-ru-g', false, true, 'Gone Zz');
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
  assert (select count(*) from perf_tickets(today - 500, today + 1) where ticket_no like 'RU-%' and basis = 'retail' and seller = 'Ann Zz') = 7, 'no rule yet (since 5.3b the seller is shown by label)';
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
  assert (select count(*) from jsonb_array_elements(d->'people') p where p->>'seller' in ('Ann Zz', 'Bee Zz')) = 2, 'the people a seller rule can name (by label)';
  select v into x from jsonb_array_elements(d->'basis') v where (v->>'id')::bigint = id_client;
  -- t1 and t3 (the client rule wins over the note rule on t3); the training ticket never counts
  assert x->>'kind' = 'client' and x->>'pattern' = 'DLD-9701' and x->>'basis' = 'founder' and x->>'client_name' = 'Zztest Owner' and x->>'note' = 'Zz owner'
     and x->>'added_by' = 'Zz Editor' and (x->>'added_at') is not null and (x->>'tickets')::int = 2 and (x->>'tickets_all')::int = 2
     and (x->>'paid_months')::int = 0, 'the client rule: ' || x::text;
  select v into x from jsonb_array_elements(d->'basis') v where (v->>'id')::bigint = id_note;
  -- t2 and t4; t3 belongs to the client rule; t5 is older than twelve months
  -- all time it decides t5 too
  assert x->>'kind' = 'note' and x->>'basis' = 'staff' and (x->>'client_name') is null and (x->>'tickets')::int = 2 and (x->>'tickets_all')::int = 3
     and (x->>'paid_months')::int = 0, 'the note rule: ' || x::text;
  -- a payout typed as paid in the months of t2 and t5 (two people in one month are one month; a paid amount of 0 is typed
  -- too): the rule reaches two paid months. The month of t4 has a row with nothing paid: it is not one.
  insert into perf_seller_months(store_id, month, seller, paid_uzs) values
    (1, date_trunc('month', today - 40)::date, 'Zz Ann', 1000000), (1, date_trunc('month', today - 40)::date, 'Zz Bee', 0),
    (1, date_trunc('month', today - 400)::date, 'Zz Ann', 500000), (1, date_trunc('month', today - 80)::date, 'Zz Ann', null);
  d := perf_rules('Zz Editor');
  select v into x from jsonb_array_elements(d->'basis') v where (v->>'id')::bigint = id_note;
  assert (x->>'paid_months')::int = 2, 'months already paid that the note rule reaches: ' || x::text;
  select v into x from jsonb_array_elements(d->'basis') v where (v->>'id')::bigint = id_client;
  -- t1 (20 days ago) and t3 (60 days ago): paid only where they share the month of t2
  assert (x->>'paid_months')::int = (select count(distinct date_trunc('month', today - a)) from unnest(array[20, 60]) a where date_trunc('month', today - a) = date_trunc('month', today - 40)),
    'months already paid that the client rule reaches: ' || x::text;
  delete from perf_seller_months where seller in ('Zz Ann', 'Zz Bee') and month in (date_trunc('month', today - 40)::date, date_trunc('month', today - 400)::date, date_trunc('month', today - 80)::date);
  select v into x from jsonb_array_elements(d->'seller') v where (v->>'id')::bigint = id_sell;
  -- t7 only: on t6 the older rule ("zzsold second") is the one perf_tickets takes
  assert x->>'seller' = 'Zz Bee' and x->>'seller_name' = 'Bee Zz' and (x->>'on_list')::boolean and (x->>'tickets')::int = 1 and (x->>'tickets_all')::int = 1 and (x->>'paid_months')::int = 0 and x->>'added_by' = 'Zz Editor', 'the seller rule: ' || x::text;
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
       = 'RU-1:founder:Ann Zz RU-2:staff:Ann Zz RU-3:founder:Ann Zz RU-4:staff:Ann Zz RU-5:staff:Ann Zz RU-6:retail:Gone Zz RU-7:retail:Bee Zz',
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
  -- since 5.3b: a person who sells (switched on, or a former seller), by label or by a spelling an older page sends; the
  -- correction stores the link and the person's name, and the tickets show the label
  perform perf_mark_ticket(t1, '{"seller":"Zz Bee"}', 'Zz Editor');                 -- a person of the list
  assert (select seller from perf_tickets(today - 30, today + 1) where ticket_id = t1) = 'Bee Zz', 'a person of the list';
  assert (select seller = 'Zz Bee' and person_id = pb from perf_ticket_marks where ticket_id = t1), 'the correction stores the person and their name';
  insert into ops_tickets(store_id, source, ticket_no, sold_at, status, seller) values (1, 'colibri', 'RU-OLD', today - 900, 'posted', 'Zz Left Long Ago');
  perform perf_mark_ticket(t1, '{"seller":" Zz Left Long Ago "}', 'Zz Editor');     -- no person, but a name tickets carry
  assert (select seller = 'Zz Left Long Ago' and person_id is null from perf_ticket_marks where ticket_id = t1), 'a name the tickets carry, with no person: kept unlinked';
  foreach e in array array['Zz Nobody Sells', 'Zz Editor', 'zz left long ago'] loop   -- nobody; a person who does not sell; a ticket name in another case
    begin perform perf_mark_ticket(t1, jsonb_build_object('seller', e), 'Zz Editor'); fn := null; exception when raise_exception then fn := sqlerrm; end;
    assert fn = 'Choose the seller from the list.', format('an unknown seller (%s): %s', e, coalesce(fn, 'no error'));
  end loop;
  assert (select seller from perf_ticket_marks where ticket_id = t1) = 'Zz Left Long Ago', 'a refused correction changes nothing';
  -- a seller by label or by the name on their tickets, any case: stored as the person (link and name)
  foreach e in array array['Bee Zz', ' bee zz ', 'zz bee', 'ZZ BEE'] loop
    perform perf_mark_ticket(t3, jsonb_build_object('seller', e), 'Zz Editor');
    assert (select seller = 'Zz Bee' and person_id = pb from perf_ticket_marks where ticket_id = t3), format('typed as %s, stored as the person: %s', e, (select seller from perf_ticket_marks where ticket_id = t3));
    perform perf_mark_ticket(t3, '{}', 'Zz Editor');
  end loop;
  -- the earlier sellers the list offers: since 5.3b the former sellers (Sells, switched off) whose link is on a posted
  -- ticket of the last 24 months, once each, by label; a name on a ticket with no person is not offered
  insert into ops_tickets(store_id, source, ticket_no, sold_at, status, seller) values
    (1, 'colibri', 'RE-1', today - 300, 'posted', ' Zz Left Lately '), (1, 'colibri', 'RE-2', today - 500, 'posted', 'Zz Gone'),
    (1, 'colibri', 'RE-6', today - 200, 'posted', 'zz gone'),
    (1, 'colibri', 'RE-3', today - 100, 'void', 'Zz Never Posted'), (1, 'training', 'RE-4', today - 100, 'posted', 'Zz Trainee'), (1, 'colibri', 'RE-5', today - 100, 'posted', '  ');
  d := perf_earlier_sellers();
  assert (select jsonb_agg(v order by v->>'seller') from jsonb_array_elements(d) v where v->>'seller' like '%Zz%') = '[{"seller":"Gone Zz","name":"Gone Zz"}]'::jsonb,
    'earlier sellers: the former seller once, by label, under two spellings; not the people of the list, a name with no person, a void or training ticket, an empty name: ' || d::text;
  assert not exists (select 1 from jsonb_array_elements(d) v where btrim(v->>'seller') = ''), 'no empty name';
  assert perf_earlier_sellers(903::smallint) = '[]'::jsonb, 'another store has its own';
  perform perf_mark_ticket(t3, '{"seller":"Gone Zz"}', 'Zz Editor');
  assert (select seller from perf_tickets(today - 90, today + 1) where ticket_id = t3) = 'Gone Zz', 'an earlier seller can be chosen';
  assert (select seller = 'Zz Gone' and person_id is not null from perf_ticket_marks where ticket_id = t3), 'and is stored as the person';
  perform perf_mark_ticket(t3, '{"seller":"Zz Left Lately"}', 'Zz Editor');
  assert (select seller from perf_tickets(today - 90, today + 1) where ticket_id = t3) = 'Zz Left Lately', 'a name a ticket carries, with no person, as before';
  perform perf_mark_ticket(t3, '{}', 'Zz Editor');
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
       = 'RU-1:retail:Ann Zz RU-2:retail:Ann Zz RU-3:retail:Ann Zz RU-4:retail:Ann Zz RU-5:retail:Ann Zz RU-6:retail:Gone Zz RU-7:retail:Ann Zz', 'without the rules the tickets are counted as before';
  begin perform perf_rule_remove('basis', id_note, 'Zz Editor'); e := null; exception when raise_exception then e := sqlerrm; end;
  assert e like 'That rule was not found%', 'removed twice';

  -- ================================================================ the log
  assert (select count(*) from perf_input_log where what = 'rule_add') = 5 and (select count(*) from perf_input_log where what = 'rule_remove') = 5, 'every add and remove is written down';
  assert (select new->>'pattern' = 'DLD-9701' and new->>'basis' = 'founder' and old is null and actor = 'Zz Editor' from perf_input_log where what = 'rule_add' and ref = 'basis:' || id_client), 'an add keeps the rule';
  assert (select old->>'pattern' = 'zzsold bee' and old->>'seller' = 'Zz Bee' and new is null from perf_input_log where what = 'rule_remove' and ref = 'seller:' || id_sell), 'a remove keeps what was removed';

  -- ================================================================ Brands is not touched: arrivals still come from the load
  assert pg_get_functiondef('public.perf_brands(date,date,smallint)'::regprocedure) like '%from perf_arrivals a%'
     and pg_get_functiondef('public.perf_brands(date,date,smallint)'::regprocedure) not like '%arrival_cover%', 'perf_brands reads perf_arrivals as before';

  -- ================================================================ closed to the outside roles
  foreach fn in array array['perf_rules(text)', 'perf_rule_add(jsonb,text)', 'perf_rule_remove(text,bigint,text)', 'perf_mark_ticket(uuid,jsonb,text)', 'perf_earlier_sellers(smallint)'] loop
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
-- The rollback drops the four functions and puts perf_mark_ticket back; perf_brands is the same before, between and
-- after; the rules stay and keep counting. The migration applied again, with 5.3b3 on top, gives the same functions and
-- still lists the rule.
insert into board_users(name, signin_hash, active, can_view_performance, can_edit_performance) values ('Zz Rules Keep', 'zz-hash-ru-keep', true, true, true);
select perf_rule_add('{"kind":"note","pattern":"zzkeep these words","basis":"other"}', 'Zz Rules Keep') is not null as added \gset
select string_agg(p.proname || ' ' || md5(p.prosrc), ', ' order by p.proname) as fn_new from pg_proc p
 where p.pronamespace = 'public'::regnamespace and p.proname in ('perf_rules', 'perf_rule_add', 'perf_rule_remove', 'perf_mark_ticket', 'perf_earlier_sellers') \gset
select md5(pg_get_functiondef('public.perf_brands(date,date,smallint)'::regprocedure)) as brands_before \gset
\i db/rollback/perf_w4_1d_rules_rollback.sql
select (select count(*) from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname in ('perf_rules', 'perf_rule_add', 'perf_rule_remove', 'perf_earlier_sellers')) as rb_fns,
       (select count(*) from lock_open_objects()) as rb_open,
       (select count(*) from perf_basis_rules where pattern = 'zzkeep these words' and added_by = 'Zz Rules Keep') as rb_rows,
       (select (md5(pg_get_functiondef('public.perf_brands(date,date,smallint)'::regprocedure)) = :'brands_before')::int) as rb_brands_old,
       (select (pg_get_functiondef('public.perf_mark_ticket(uuid,jsonb,text)'::regprocedure) not like '%Choose the seller%')::int) as rb_mark_old \gset
begin;
\i db/migrations/archive/20261221_perf_w4_1d_rules.sql
commit;
-- The archived migration holds the functions as wave 4.1 wrote them; since 5.3b3 (20261230_acc_w5_03b3_perf.sql)
-- they read the person links. That step is applied again on top (as production got it: db/dev/make_paste.sh --body), so
-- the database is the built one again and the functions must be the same as before the rollback.
\set b3_body `db/dev/make_paste.sh --body "$(ls db/migrations/20261230_acc_w5_03b3_perf.sql db/migrations/archive/20261230_acc_w5_03b3_perf.sql 2>/dev/null | head -1)" | sed -E '/^(begin|commit);[[:space:]]*$/d'`
begin;
:b3_body
commit;
select string_agg(p.proname || ' ' || md5(p.prosrc), ', ' order by p.proname) as fn_again from pg_proc p
 where p.pronamespace = 'public'::regnamespace and p.proname in ('perf_rules', 'perf_rule_add', 'perf_rule_remove', 'perf_mark_ticket', 'perf_earlier_sellers') \gset
select md5(pg_get_functiondef('public.perf_brands(date,date,smallint)'::regprocedure)) as brands_after \gset
select (select count(*) from lock_open_objects()) as again_open,
       (select count(*) from jsonb_array_elements(perf_rules('Zz Rules Keep')->'basis') v where v->>'pattern' = 'zzkeep these words' and v->>'added_by' = 'Zz Rules Keep') as again_rule \gset
-- tidy up: this part is committed
delete from perf_basis_rules where pattern = 'zzkeep these words';
delete from perf_input_log where actor = 'Zz Rules Keep';
delete from board_users where name = 'Zz Rules Keep';
select set_config('zz.fn_new', :'fn_new', false) as s1, set_config('zz.fn_again', :'fn_again', false) as s2,
       set_config('zz.brands', case when :'brands_after' = :'brands_before' then 'same' else 'changed' end, false) as s4,
       set_config('zz.counts', :'rb_fns' || ' ' || :'rb_open' || ' ' || :'rb_rows' || ' ' || :'rb_brands_old' || ' ' || :'rb_mark_old' || ' ' || :'again_open' || ' ' || :'again_rule', false) as s3 \gset
do $$ begin
  assert current_setting('zz.counts') = '0 0 1 1 1 0 1', 'functions left after the rollback, open objects, the rule kept, brands and the ticket correction as before, open objects after applying again, the rule listed again: ' || current_setting('zz.counts');
  assert current_setting('zz.fn_again') = current_setting('zz.fn_new'), 'applied again with 5.3b3 on top, the functions are the same';
  assert current_setting('zz.brands') = 'same', 'perf_brands is the same after the migration is applied again';
  assert not exists (select 1 from board_users where name = 'Zz Rules Keep') and not exists (select 1 from perf_basis_rules where pattern = 'zzkeep these words'), 'tidied up';
end $$;
select ' ok' as result;

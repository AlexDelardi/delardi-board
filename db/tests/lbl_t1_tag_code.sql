-- Labels, part 1 (20270127_lbl_01_tag_code.sql): the 12-digit tag code of a piece. The two plain functions; which pieces
-- get a code, and when; that a code stays and that nobody writes one; the Colibri sync; the rights; the pieces from
-- before the step and the step run twice; the step's own check at its end; the undo and the step once more.
-- Invented fixtures (brand "Zz Tag", design ZZ-TAG-A, serials ZZ.TAG.*, shipments ZZ-TAG-SHIP-1 and -2, ticket
-- ZZ-TAG-D-1). Rolled back: nothing here commits.
\set QUIET on
-- the rollback file without its own "begin;", "commit;" and notify, and the migration as the paste holds it (its
-- include lines replaced by the function files), so that both run inside this test's transaction
\set rollback_body `sed -E '/^(begin|commit);[[:space:]]*$/d; /^notify /d' db/rollback/lbl_01_tag_code_rollback.sql`
\set migration_body `db/dev/make_paste.sh --body "$(ls db/migrations/20270127_lbl_01_tag_code.sql db/migrations/archive/20270127_lbl_01_tag_code.sql 2>/dev/null | head -1)" | sed -E '/^(begin|commit);[[:space:]]*$/d'`
begin;
set local client_min_messages = warning;

-- ---- the code of a running number, and whether a text is a code
do $$
declare v text; i int; d int;
begin
  assert lbl_tag_code_make(1) = '200000000011', format('1: %s', lbl_tag_code_make(1));
  assert lbl_tag_code_make(2) = '200000000028', format('2: %s', lbl_tag_code_make(2));
  assert lbl_tag_code_make(3) = '200000000035', format('3: %s', lbl_tag_code_make(3));
  assert lbl_tag_code_make(123456) = '200001234569', format('123456: %s', lbl_tag_code_make(123456));
  assert lbl_tag_code_make(9999999999) = '299999999994', format('the last one: %s', lbl_tag_code_make(9999999999));
  begin perform lbl_tag_code_make(0); assert false, 'a code for 0';
  exception when raise_exception then assert sqlerrm = 'tag code number out of range', sqlerrm; end;
  begin perform lbl_tag_code_make(10000000000); assert false, 'a code of 13 digits';
  exception when raise_exception then assert sqlerrm = 'tag code number out of range', sqlerrm; end;
  begin perform lbl_tag_code_make(null); assert false, 'a code for no number';
  exception when raise_exception then assert sqlerrm = 'tag code number out of range', sqlerrm; end;
  begin perform lbl_tag_code_make(-1); assert false, 'a code for a number below 0';
  exception when raise_exception then assert sqlerrm = 'tag code number out of range', sqlerrm; end;

  foreach v in array array['200000000011', '200000000028', '200000000035', '200001234569', '299999999994'] loop
    assert lbl_tag_code_ok(v) is true, format('a code: %s', v);
  end loop;
  -- a wrong check digit, another first digit, 11 and 13 digits, a letter, a space in front, a line end after, empty, nothing
  foreach v in array array['200000000012', '100000000011', '20000000001', '2000000000110', '20000000001A', ' 200000000011',
                           '200000000011 ', E'200000000011\n', '', null] loop
    assert lbl_tag_code_ok(v) is false, format('not a code: %L', v);
  end loop;
  -- the two functions agree, and one digit read wrong is always found
  assert (select bool_and(lbl_tag_code_ok(lbl_tag_code_make(n)) and length(lbl_tag_code_make(n)) = 12) from generate_series(1, 2000) n), 'every code made is a code';
  assert (select count(distinct lbl_tag_code_make(n)) from generate_series(1, 2000) n) = 2000, 'no code twice';
  for i in 2..12 loop
    for d in 0..9 loop
      v := overlay('200001234569' placing d::text from i for 1);
      assert lbl_tag_code_ok(v) = (v = '200001234569'), format('one digit changed: %s', v);
    end loop;
  end loop;
  assert (select count(*) from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname in ('lbl_tag_code_make', 'lbl_tag_code_ok')
            and p.provolatile = 'i') = 2, 'both are immutable';
end $$;

-- ---- which pieces get a code, and that it stays
do $$
declare res jsonb; v_p uuid; v_code text; v_c2 text; v_s text;
  rw constant jsonb := '{"Бренд":"Zz Tag","Артикул":"ZZ-TAG-A","Размер":"17"}'::jsonb;
begin
  insert into cat_models(model_id, article, brand, category, retail_category, in_stock, model_name)
    values ('ZZ-TAG-A', 'ZZ-TAG-A', 'Zz Tag', 'jewellery', 'ring', false, 'Zz Tag ring');
  insert into cat_variants(variant_id, model_id, colour_code, in_stock, sort_order) values ('ZZ-TAG-A-WG', 'ZZ-TAG-A', 'WG', false, 1);
  insert into board_users(name, signin_hash, can_manage_stock, can_edit_stock) values ('Zz Tag Editor', 'not-a-real-hash-lbl-t1', true, true);

  -- one piece in each state: out of store no code, in store a code
  insert into ops_pieces(store_id, brand, serial, article, model_id, variant_id, state) values
    (1, 'Zz Tag', 'ZZ.TAG.TRANSIT',  'ZZ-TAG-A', 'ZZ-TAG-A', 'ZZ-TAG-A-WG', 'in_transit'),
    (1, 'Zz Tag', 'ZZ.TAG.SOLD',     'ZZ-TAG-A', 'ZZ-TAG-A', 'ZZ-TAG-A-WG', 'sold'),
    (1, 'Zz Tag', 'ZZ.TAG.NOTREC',   'ZZ-TAG-A', 'ZZ-TAG-A', 'ZZ-TAG-A-WG', 'not_received'),
    (1, 'Zz Tag', 'ZZ.TAG.STOCK',    'ZZ-TAG-A', 'ZZ-TAG-A', 'ZZ-TAG-A-WG', 'in_stock'),
    (1, 'Zz Tag', 'ZZ.TAG.RESERVED', 'ZZ-TAG-A', 'ZZ-TAG-A', 'ZZ-TAG-A-WG', 'reserved'),
    (1, 'Zz Tag', 'ZZ.TAG.BOOKED',   'ZZ-TAG-A', 'ZZ-TAG-A', 'ZZ-TAG-A-WG', 'booked_out'),
    (1, 'Zz Tag', 'ZZ.TAG.DAMAGED',  'ZZ-TAG-A', 'ZZ-TAG-A', 'ZZ-TAG-A-WG', 'damaged');
  foreach v_s in array array['ZZ.TAG.TRANSIT', 'ZZ.TAG.SOLD', 'ZZ.TAG.NOTREC'] loop
    assert (select tag_code is null from ops_pieces where serial = v_s), format('out of store, no code: %s', v_s);
  end loop;
  foreach v_s in array array['ZZ.TAG.STOCK', 'ZZ.TAG.RESERVED', 'ZZ.TAG.BOOKED', 'ZZ.TAG.DAMAGED'] loop
    assert (select lbl_tag_code_ok(tag_code) from ops_pieces where serial = v_s), format('in store, a code: %s', v_s);
  end loop;

  -- three pieces written by one statement: a code each, all different
  insert into ops_pieces(store_id, brand, serial, article, model_id, variant_id, state) values
    (1, 'Zz Tag', 'ZZ.TAG.M1', 'ZZ-TAG-A', 'ZZ-TAG-A', 'ZZ-TAG-A-WG', 'in_stock'),
    (1, 'Zz Tag', 'ZZ.TAG.M2', 'ZZ-TAG-A', 'ZZ-TAG-A', 'ZZ-TAG-A-WG', 'in_stock'),
    (1, 'Zz Tag', 'ZZ.TAG.M3', 'ZZ-TAG-A', 'ZZ-TAG-A', 'ZZ-TAG-A-WG', 'reserved');
  assert (select count(distinct tag_code) = 3 and bool_and(lbl_tag_code_ok(tag_code)) from ops_pieces where serial in ('ZZ.TAG.M1', 'ZZ.TAG.M2', 'ZZ.TAG.M3')),
         'three pieces by one statement: three codes';

  -- an upload: a piece in transit has none; two pieces in stock from one file have one each
  res := stk_import(jsonb_build_object('file_name', 'lbl t1 a.xlsx', 'rows', jsonb_build_array(
    jsonb_build_object('row', 2, 'colibri', rw || '{"Серийный номер":"ZZ.TAG.0001"}'::jsonb, 'extra', '{"status":"В пути","shipment":"ZZ-TAG-SHIP-1"}'::jsonb),
    jsonb_build_object('row', 3, 'colibri', rw || '{"Серийный номер":"ZZ.TAG.0002"}'::jsonb, 'extra', '{}'::jsonb),
    jsonb_build_object('row', 4, 'colibri', rw || '{"Серийный номер":"ZZ.TAG.0003"}'::jsonb, 'extra', '{}'::jsonb))), 'Alex', true);
  assert (res->'summary'->>'create')::int = 3, format('setup: %s', res->'summary');
  select piece_id into v_p from ops_pieces where serial = 'ZZ.TAG.0001';
  assert (select state = 'in_transit' and tag_code is null from ops_pieces where piece_id = v_p), 'uploaded in transit: no code';
  assert (select count(distinct tag_code) = 2 and bool_and(lbl_tag_code_ok(tag_code) and state = 'in_stock') from ops_pieces where serial in ('ZZ.TAG.0002', 'ZZ.TAG.0003')),
         'uploaded in stock: a code each';

  -- "Arrived": the piece gets its code, and the code is not in the list of changes made by people
  perform ops_arrive(v_p, 'Alex');
  select tag_code into v_code from ops_pieces where piece_id = v_p;
  assert (select state = 'in_stock' from ops_pieces where piece_id = v_p) and lbl_tag_code_ok(v_code), format('arrived: %s', v_code);
  assert not exists (select 1 from ops_piece_changes where piece_id = v_p and field = 'tag_code'), 'arrival: no change line for the code';

  -- the code stays: reserved, sold, back in stock, back in transit, corrected in Inventory, arrived once more
  update ops_pieces set state = 'reserved', state_since = now() where piece_id = v_p;
  assert (select tag_code from ops_pieces where piece_id = v_p) = v_code, 'reserved: the same code';
  update ops_pieces set state = 'sold', state_since = now() where piece_id = v_p;
  assert (select tag_code from ops_pieces where piece_id = v_p) = v_code, 'sold: the same code';
  update ops_pieces set state = 'in_stock', state_since = now() where piece_id = v_p;
  assert (select tag_code from ops_pieces where piece_id = v_p) = v_code, 'back in stock: the same code';
  update ops_pieces set state = 'in_transit', state_since = now() where piece_id = v_p;
  assert (select tag_code from ops_pieces where piece_id = v_p) = v_code, 'back in transit: the same code';
  res := ops_edit_piece(v_p, '{"size":"18"}'::jsonb, 'Zz Tag Editor');
  assert res = '{"changed":["size"]}'::jsonb, format('the edit: %s', res);
  assert (select tag_code = v_code and size = '18' from ops_pieces where piece_id = v_p), 'edited: the same code';
  perform ops_arrive(v_p, 'Alex');
  assert (select tag_code = v_code and state = 'in_stock' from ops_pieces where piece_id = v_p), 'arrived again: the same code';
  assert (select count(*) from ops_piece_changes where piece_id = v_p) = 1
     and not exists (select 1 from ops_piece_changes where piece_id = v_p and (field = 'tag_code' or v_code in (old_value, new_value))),
         'the list of changes holds the size and nothing about the code';
  -- written back as it is (a whole row saved again): not a change
  update ops_pieces set tag_code = tag_code where piece_id = v_p;
  update ops_pieces set tag_code = v_code where piece_id = v_p;
  assert (select tag_code from ops_pieces where piece_id = v_p) = v_code, 'written back unchanged';

  -- a sold piece that never had a code comes back in stock (a sale voided): it gets one
  update ops_pieces set state = 'in_stock', state_since = now() where serial = 'ZZ.TAG.SOLD';
  assert (select lbl_tag_code_ok(tag_code) from ops_pieces where serial = 'ZZ.TAG.SOLD'), 'sold without a code, back in stock: a code';
  -- and a piece that is not received, then is: the same
  update ops_pieces set state = 'in_stock', state_since = now() where serial = 'ZZ.TAG.NOTREC';
  assert (select lbl_tag_code_ok(tag_code) from ops_pieces where serial = 'ZZ.TAG.NOTREC'), 'not received, then in stock: a code';

  -- ---- nobody writes a code
  begin
    insert into ops_pieces(store_id, brand, serial, state, tag_code) values (1, 'Zz Tag', 'ZZ.TAG.HAND1', 'in_stock', lbl_tag_code_make(5000000001));
    assert false, 'a code written with a new piece';
  exception when raise_exception then assert sqlerrm = 'A tag code is given by the register, not written by hand.', sqlerrm; end;
  begin
    insert into ops_pieces(store_id, brand, serial, state, tag_code) values (1, 'Zz Tag', 'ZZ.TAG.HAND2', 'in_transit', lbl_tag_code_make(5000000002));
    assert false, 'a code written with a new piece in transit';
  exception when raise_exception then assert sqlerrm = 'A tag code is given by the register, not written by hand.', sqlerrm; end;
  begin
    update ops_pieces set tag_code = lbl_tag_code_make(5000000003) where piece_id = v_p;
    assert false, 'a code changed to another';
  exception when raise_exception then assert sqlerrm = 'A tag code never changes.', sqlerrm; end;
  begin
    update ops_pieces set tag_code = null where piece_id = v_p;
    assert false, 'a code cleared';
  exception when raise_exception then assert sqlerrm = 'A tag code never changes.', sqlerrm; end;
  begin
    update ops_pieces set tag_code = null, state = 'sold' where piece_id = v_p;
    assert false, 'a code cleared with the sale';
  exception when raise_exception then assert sqlerrm = 'A tag code never changes.', sqlerrm; end;
  begin
    update ops_pieces set tag_code = lbl_tag_code_make(5000000004) where serial = 'ZZ.TAG.TRANSIT';
    assert false, 'a code given by hand to a piece in transit';
  exception when raise_exception then assert sqlerrm = 'A tag code is given by the register, not written by hand.', sqlerrm; end;
  begin
    update ops_pieces set tag_code = lbl_tag_code_make(5000000005), state = 'in_stock' where serial = 'ZZ.TAG.TRANSIT';
    assert false, 'a code given by hand with the arrival';
  exception when raise_exception then assert sqlerrm = 'A tag code is given by the register, not written by hand.', sqlerrm; end;
  assert (select tag_code from ops_pieces where piece_id = v_p) = v_code, 'after the refusals: the same code';
  assert (select tag_code is null and state = 'in_transit' from ops_pieces where serial = 'ZZ.TAG.TRANSIT'), 'after the refusals: still none in transit';
  assert not exists (select 1 from ops_pieces where serial like 'ZZ.TAG.HAND%'), 'after the refusals: no piece was added';

  -- ---- a code is not given again: the piece is deleted, the next piece gets a later number
  select tag_code into v_code from ops_pieces where serial = 'ZZ.TAG.DAMAGED';
  delete from ops_pieces where serial = 'ZZ.TAG.DAMAGED';
  insert into ops_pieces(store_id, brand, serial, article, model_id, variant_id, state)
    values (1, 'Zz Tag', 'ZZ.TAG.AFTER', 'ZZ-TAG-A', 'ZZ-TAG-A', 'ZZ-TAG-A-WG', 'in_stock') returning tag_code into v_c2;
  assert v_c2 <> v_code and substr(v_c2, 2, 10)::bigint > substr(v_code, 2, 10)::bigint, format('after a delete: %s then %s', v_code, v_c2);
  assert not exists (select 1 from ops_pieces where tag_code = v_code), 'the deleted piece''s code is on no piece';

  -- every code so far: valid, on one piece only, and every piece in store has one
  assert (select count(*) = count(distinct tag_code) and bool_and(lbl_tag_code_ok(tag_code)) from ops_pieces where tag_code is not null), 'every code valid, none twice';
  assert not exists (select 1 from ops_pieces where tag_code is null and state in ('in_stock', 'reserved', 'booked_out', 'damaged')), 'no piece in store without';
end $$;

-- ---- the Colibri sync (ops_sync_pieces) writes pieces too. It is driven as db/tests/upl_t6a_sync.sql drives it: rows
-- in cat_pieces (what Colibri has in stock) and in cat_incoming (its in-transit list), then the call. A piece the sync
-- creates in store or brings into store gets a code; one it creates or leaves in transit gets none; a code it finds
-- stays, whatever else it writes on the row; and the code is in neither list of changes.
do $$
declare res jsonb; v_run bigint; v_wait1 uuid; v_wait2 uuid; v_hand uuid; v_till uuid; v_tid uuid; v_line uuid;
  v_before jsonb; v_first jsonb; v_old text; v_s text;
  rw constant jsonb := '{"Бренд":"Zz Tag","Артикул":"ZZ-TAG-A","Код цвета":"WG"}'::jsonb;
  tr constant jsonb := '{"status":"В пути","shipment":"ZZ-TAG-SHIP-2"}'::jsonb;
begin
  -- the register before the sync. Two pieces the stock upload left in transit without their serials (sizes 19 and 20)
  res := stk_import(jsonb_build_object('file_name', 'lbl t1 b.xlsx', 'rows', jsonb_build_array(
    jsonb_build_object('row', 2, 'colibri', rw || '{"Размер":"19"}'::jsonb, 'extra', tr),
    jsonb_build_object('row', 3, 'colibri', rw || '{"Размер":"20"}'::jsonb, 'extra', tr))), 'Alex', true);
  assert (res->'summary'->>'create')::int = 2, format('setup: %s', res->'summary');
  select piece_id into v_wait1 from ops_pieces where shipment = 'ZZ-TAG-SHIP-2' and size = '19' and serial_pending;
  select piece_id into v_wait2 from ops_pieces where shipment = 'ZZ-TAG-SHIP-2' and size = '20' and serial_pending;
  assert v_wait1 is not null and v_wait2 is not null, 'setup: two pieces wait for their serials';
  -- a piece on its way; one a person set back to "in transit"; one in stock; and three sold: through our till, sold
  -- without ever having had a code, and sold after its time in store (so with a code)
  insert into ops_pieces(store_id, brand, serial, article, model_id, variant_id, state) values
    (1, 'Zz Tag', 'ZZ.TAG.CB.ARRIVE', 'ZZ-TAG-A', 'ZZ-TAG-A', 'ZZ-TAG-A-WG', 'in_transit'),
    (1, 'Zz Tag', 'ZZ.TAG.CB.HAND',   'ZZ-TAG-A', 'ZZ-TAG-A', 'ZZ-TAG-A-WG', 'in_transit'),
    (1, 'Zz Tag', 'ZZ.TAG.CB.HELD',   'ZZ-TAG-A', 'ZZ-TAG-A', 'ZZ-TAG-A-WG', 'in_stock'),
    (1, 'Zz Tag', 'ZZ.TAG.CB.TILL',   'ZZ-TAG-A', 'ZZ-TAG-A', 'ZZ-TAG-A-WG', 'sold'),
    (1, 'Zz Tag', 'ZZ.TAG.CB.SOLD0',  'ZZ-TAG-A', 'ZZ-TAG-A', 'ZZ-TAG-A-WG', 'sold'),
    (1, 'Zz Tag', 'ZZ.TAG.CB.SOLD1',  'ZZ-TAG-A', 'ZZ-TAG-A', 'ZZ-TAG-A-WG', 'in_stock');
  select piece_id into v_hand from ops_pieces where serial = 'ZZ.TAG.CB.HAND';
  perform ops_edit_state(v_hand, 'not_received', 'Zz Tag Editor', 'not in the parcel');
  perform ops_edit_state(v_hand, 'in_transit', 'Zz Tag Editor', 'it is coming after all');
  select piece_id into v_till from ops_pieces where serial = 'ZZ.TAG.CB.TILL';
  insert into ops_tickets(store_id, source, ticket_no, sold_at) values (1, 'delardi', 'ZZ-TAG-D-1', date '2030-05-01') returning ticket_id into v_tid;
  insert into ops_ticket_lines(ticket_id, line_no, kind, serial_raw, brand_raw, piece_id)
    values (v_tid, 1, 'sale', 'ZZ.TAG.CB.TILL', 'Zz Tag', v_till) returning line_id into v_line;
  update ops_pieces set sold_line_id = v_line where piece_id = v_till;
  update ops_pieces set state = 'sold', state_since = now() where serial = 'ZZ.TAG.CB.SOLD1';
  select tag_code into v_old from ops_pieces where serial = 'ZZ.TAG.CB.SOLD1';
  assert lbl_tag_code_ok(v_old), 'setup: sold with the code of its time in store';
  assert (select count(*) from ops_pieces where tag_code is null and (piece_id in (v_wait1, v_wait2, v_hand, v_till)
            or serial in ('ZZ.TAG.CB.ARRIVE', 'ZZ.TAG.CB.SOLD0'))) = 6, 'setup: out of store, no codes';
  select jsonb_object_agg(piece_id::text, tag_code) into v_before from ops_pieces where tag_code is not null;

  -- the first load. Colibri has in stock: the piece on its way, the serial of the first waiting piece, two serials the
  -- register has never seen, the piece set back by hand, the piece in stock (with a barcode and another price) and
  -- the three sold serials. Its in-transit list has a new serial and the serial of the second waiting piece
  insert into cat_import_runs(source_file, notes) values ('lbl t1 sync 1', 'test') returning id into v_run;
  insert into cat_pieces(serial, variant_id, size, price_uzs, import_run, barcode) values
    ('ZZ.TAG.CB.ARRIVE', 'ZZ-TAG-A-WG', null, 1000, v_run, null),
    ('ZZ.TAG.CB.DONE',   'ZZ-TAG-A-WG', '19', 1000, v_run, null),
    ('ZZ.TAG.CB.NEW1',   'ZZ-TAG-A-WG', null, 1000, v_run, null),
    ('ZZ.TAG.CB.NEW2',   'ZZ-TAG-A-WG', null, 1000, v_run, null),
    ('ZZ.TAG.CB.HAND',   'ZZ-TAG-A-WG', null, 1000, v_run, null),
    ('ZZ.TAG.CB.HELD',   'ZZ-TAG-A-WG', null, 1200, v_run, 'ZZ-TAG-BAR-1'),
    ('ZZ.TAG.CB.TILL',   'ZZ-TAG-A-WG', null, 1000, v_run, null),
    ('ZZ.TAG.CB.SOLD0',  'ZZ-TAG-A-WG', null, 1000, v_run, null),
    ('ZZ.TAG.CB.SOLD1',  'ZZ-TAG-A-WG', null, 1000, v_run, null);
  insert into cat_incoming(serial, variant_id, model_id, size, source) values
    ('ZZ.TAG.CB.WAY',  'ZZ-TAG-A-WG', 'ZZ-TAG-A', null, 'test'),
    ('ZZ.TAG.CB.WAY2', 'ZZ-TAG-A-WG', 'ZZ-TAG-A', '20', 'test');
  res := ops_sync_pieces(v_run);

  -- into store, a code each, all new: the piece that arrives, the waiting piece that takes its serial and arrives, and
  -- the two pieces the sync creates in stock
  assert (select state = 'in_stock' and lbl_tag_code_ok(tag_code) from ops_pieces where serial = 'ZZ.TAG.CB.ARRIVE'), format('the sync, an arrival: %s', res);
  assert (select serial = 'ZZ.TAG.CB.DONE' and not serial_pending and state = 'in_stock' and lbl_tag_code_ok(tag_code) from ops_pieces where piece_id = v_wait1),
         format('the sync, a waiting piece completed and arrived: %s', (select to_jsonb(o) from ops_pieces o where piece_id = v_wait1));
  assert (select count(*) = 2 and bool_and(state = 'in_stock' and lbl_tag_code_ok(tag_code) and last_seen_run = v_run) from ops_pieces
           where serial in ('ZZ.TAG.CB.NEW1', 'ZZ.TAG.CB.NEW2')), 'the sync, two pieces created in stock: a code each';
  assert (select count(distinct tag_code) = 4 and count(*) = 4 from ops_pieces o
           where o.serial in ('ZZ.TAG.CB.ARRIVE', 'ZZ.TAG.CB.DONE', 'ZZ.TAG.CB.NEW1', 'ZZ.TAG.CB.NEW2')
             and not exists (select 1 from jsonb_each_text(v_before) b where b.value = o.tag_code)), 'the sync: four new codes, all different';
  -- on its way, no code: the piece the sync creates in transit, the waiting piece that takes its serial from the
  -- in-transit list, and the piece a person set back to "in transit", which the sync leaves there though Colibri has
  -- it in stock
  assert (select count(*) = 1 and bool_and(state = 'in_transit' and tag_code is null and last_seen_run = v_run) from ops_pieces where serial = 'ZZ.TAG.CB.WAY'),
         'the sync, created in transit: no code';
  assert (select serial = 'ZZ.TAG.CB.WAY2' and not serial_pending and state = 'in_transit' and tag_code is null from ops_pieces where piece_id = v_wait2),
         'the sync, completed from the in-transit list: still on its way, no code';
  assert (select state = 'in_transit' and tag_code is null and last_seen_run = v_run from ops_pieces where piece_id = v_hand), 'the sync, kept in transit by hand: no code';
  -- sold. The sync cannot create a sold piece: a row of the load is in stock or in transit, nothing else. So what is
  -- checked is what it does with a sold serial that Colibri lists in stock again. Sold through our till: the piece
  -- stays sold, with no code, and no second piece is made (the review is "ticket_conflict"). Sold otherwise: the sold
  -- row stays as it is, and a second piece row is created in stock (the review is "serial_reused"); that row is a piece
  -- in store, so it gets a code of its own. The serial then stands on two rows: with two different codes when the sold
  -- row had one, with one code when it had none
  assert not exists (select 1 from ops_pieces where state = 'sold' and last_seen_run = v_run), 'the sync creates no sold piece';
  assert (select count(*) = 1 and bool_and(state = 'sold' and tag_code is null) from ops_pieces where serial = 'ZZ.TAG.CB.TILL'), 'the sync, sold through our till: one row, sold, no code';
  assert (select count(*) from ops_pieces where serial = 'ZZ.TAG.CB.SOLD0' and state = 'sold' and tag_code is null) = 1, 'the sync, sold without a code: the sold row has none';
  assert (select count(*) from ops_pieces where serial = 'ZZ.TAG.CB.SOLD1' and state = 'sold' and tag_code = v_old) = 1, 'the sync, sold with a code: the sold row keeps it';
  foreach v_s in array array['ZZ.TAG.CB.SOLD0', 'ZZ.TAG.CB.SOLD1'] loop
    assert (select count(*) from ops_pieces where serial = v_s) = 2
       and (select count(*) from ops_pieces o where o.serial = v_s and o.state = 'in_stock' and lbl_tag_code_ok(o.tag_code) and o.tag_code <> v_old
              and exists (select 1 from ops_review r where r.piece_id = o.piece_id and r.kind = 'serial_reused')) = 1,
           format('the sync, a sold serial in stock again: a second piece with a code of its own: %s', v_s);
  end loop;
  -- a code the sync finds stays: on the piece in stock, though the sync fills its barcode and marks it as seen, and on
  -- every other piece that had one
  assert (select barcode = 'ZZ-TAG-BAR-1' and last_seen_run = v_run and tag_code = v_before->>piece_id::text from ops_pieces where serial = 'ZZ.TAG.CB.HELD'),
         'the sync wrote on the piece in stock: the same code';
  assert not exists (select 1 from jsonb_each_text(v_before) b left join ops_pieces o on o.piece_id::text = b.key where o.tag_code is distinct from b.value),
         'the first sync: every code from before as it was';
  select jsonb_object_agg(piece_id::text, tag_code) into v_first from ops_pieces where tag_code is not null;

  -- the second load: Colibri now has a barcode for one piece, another price and another size for two more, and the
  -- two pieces that were on its in-transit list in stock
  insert into cat_import_runs(source_file, notes) values ('lbl t1 sync 2', 'test') returning id into v_run;
  update cat_pieces set barcode = 'ZZ-TAG-BAR-2' where serial = 'ZZ.TAG.CB.NEW1';
  update cat_pieces set price_uzs = 1500 where serial = 'ZZ.TAG.CB.NEW2';
  update cat_pieces set size = '18' where serial = 'ZZ.TAG.CB.ARRIVE';
  delete from cat_incoming where serial in ('ZZ.TAG.CB.WAY', 'ZZ.TAG.CB.WAY2');
  insert into cat_pieces(serial, variant_id, size, price_uzs, import_run) values
    ('ZZ.TAG.CB.WAY', 'ZZ-TAG-A-WG', null, 1000, v_run), ('ZZ.TAG.CB.WAY2', 'ZZ-TAG-A-WG', '20', 1000, v_run);
  res := ops_sync_pieces(v_run);
  -- it wrote on the pieces that have a code (the barcode, the mark of the load) and listed what Colibri says differently
  assert (select barcode = 'ZZ-TAG-BAR-2' from ops_pieces where serial = 'ZZ.TAG.CB.NEW1')
     and (select bool_and(last_seen_run = v_run) from ops_pieces where state = 'in_stock' and serial in ('ZZ.TAG.CB.ARRIVE', 'ZZ.TAG.CB.DONE', 'ZZ.TAG.CB.NEW1', 'ZZ.TAG.CB.NEW2', 'ZZ.TAG.CB.HELD')),
         format('the second sync wrote on the pieces: %s', res);
  assert (select count(*) from ops_colibri_diffs d join ops_pieces o using (piece_id) where d.status = 'open'
            and (o.serial, d.field, d.colibri) in (('ZZ.TAG.CB.NEW2', 'price', '1500'), ('ZZ.TAG.CB.ARRIVE', 'size', '18'), ('ZZ.TAG.CB.HELD', 'price', '1200'))) = 3,
         format('the differences: %s', (select jsonb_agg(jsonb_build_object('serial', o.serial, 'field', d.field, 'colibri', d.colibri))
                                          from ops_colibri_diffs d join ops_pieces o using (piece_id) where o.serial like 'ZZ.TAG.CB.%'));
  -- and every code is as it was
  assert not exists (select 1 from jsonb_each_text(v_first) b left join ops_pieces o on o.piece_id::text = b.key where o.tag_code is distinct from b.value),
         'the second sync: every code as it was';
  -- the two pieces that were on their way arrive, and only now get their codes
  assert (select count(*) = 2 and count(distinct tag_code) = 2 and bool_and(state = 'in_stock' and lbl_tag_code_ok(tag_code)) from ops_pieces o
           where o.serial in ('ZZ.TAG.CB.WAY', 'ZZ.TAG.CB.WAY2') and not exists (select 1 from jsonb_each_text(v_first) b where b.value = o.tag_code)),
         'the second sync, two arrivals: two new codes';
  assert (select state = 'in_transit' and tag_code is null from ops_pieces where piece_id = v_hand), 'the second sync: the piece kept in transit by hand has none still';
  assert (select count(*) from ops_pieces where serial in ('ZZ.TAG.CB.SOLD0', 'ZZ.TAG.CB.SOLD1', 'ZZ.TAG.CB.TILL')) = 5, 'the second sync: no further piece for a sold serial';

  -- the code is in neither list: not among the changes of a piece (the sync wrote first prices and serials there) and
  -- not among the differences with Colibri
  assert (select count(distinct c.field) from ops_piece_changes c join ops_pieces o using (piece_id)
           where o.serial like 'ZZ.TAG.CB.%' and c.source = 'colibri_first_load' and c.field in ('price', 'serial')) = 2, 'the sync wrote its changes';
  assert not exists (select 1 from ops_piece_changes c join ops_pieces o using (piece_id) where o.serial like 'ZZ.TAG.CB.%'
                      and (c.field = 'tag_code' or exists (select 1 from ops_pieces x where x.tag_code in (c.old_value, c.new_value)))),
         'the sync: no change line for a code';
  assert not exists (select 1 from ops_colibri_diffs d join ops_pieces o using (piece_id) where o.serial like 'ZZ.TAG.CB.%'
                      and (d.field = 'tag_code' or d.colibri_data::text like '%tag_code%' or exists (select 1 from ops_pieces x where x.tag_code in (d.ours, d.colibri)))),
         'the sync: no difference line for a code';
  -- and the whole register is still right: every code valid and on one piece, none missing in store
  assert (select count(*) = count(distinct tag_code) and bool_and(lbl_tag_code_ok(tag_code)) from ops_pieces where tag_code is not null), 'after the sync: every code valid, none twice';
  assert not exists (select 1 from ops_pieces where tag_code is null and state in ('in_stock', 'reserved', 'booked_out', 'damaged')), 'after the sync: no piece in store without';
end $$;

-- ---- the services' role writes pieces too: the code is given, and it may not write one either
set local role service_role;
do $$
begin
  insert into public.ops_pieces(store_id, brand, serial, state) values (1, 'Zz Tag', 'ZZ.TAG.SERVICE', 'in_stock');
  assert (select public.lbl_tag_code_ok(tag_code) from public.ops_pieces where serial = 'ZZ.TAG.SERVICE'), 'the service role: a code';
  update public.ops_pieces set state = 'in_stock', state_since = now() where serial = 'ZZ.TAG.TRANSIT';
  assert (select public.lbl_tag_code_ok(tag_code) from public.ops_pieces where serial = 'ZZ.TAG.TRANSIT'), 'the service role, an arrival: a code';
  begin
    update public.ops_pieces set tag_code = null where serial = 'ZZ.TAG.SERVICE';
    assert false, 'the service role cleared a code';
  exception when raise_exception then assert sqlerrm = 'A tag code never changes.', sqlerrm; end;
end $$;
reset role;

-- ---- the rights, and the objects as the other steps rely on them
do $$
declare r text; f text;
begin
  foreach r in array array['anon', 'authenticated'] loop
    foreach f in array array['public.lbl_tag_code_make(bigint)', 'public.lbl_tag_code_ok(text)', 'public.lbl_tag_code_trg()'] loop
      assert not has_function_privilege(r, f, 'execute'), format('%s may run %s', r, f);
    end loop;
    assert not has_sequence_privilege(r, 'public.lbl_tag_code_seq', 'usage') and not has_sequence_privilege(r, 'public.lbl_tag_code_seq', 'select')
       and not has_sequence_privilege(r, 'public.lbl_tag_code_seq', 'update'), format('%s may use the sequence', r);
    assert not has_column_privilege(r, 'public.ops_pieces', 'tag_code', 'select') and not has_column_privilege(r, 'public.ops_pieces', 'tag_code', 'update'),
           format('%s may reach the column', r);
  end loop;
  assert has_function_privilege('service_role', 'public.lbl_tag_code_make(bigint)', 'execute') and has_function_privilege('service_role', 'public.lbl_tag_code_ok(text)', 'execute')
     and has_sequence_privilege('service_role', 'public.lbl_tag_code_seq', 'usage'), 'the service role may use them';
  assert (select count(*) from lock_open_objects()) = 0, 'nothing open to the outside roles';

  assert (select data_type = 'text' and is_nullable = 'YES' and column_default is null from information_schema.columns
           where table_schema = 'public' and table_name = 'ops_pieces' and column_name = 'tag_code'), 'the column';
  assert col_description('public.ops_pieces'::regclass, (select attnum from pg_attribute where attrelid = 'public.ops_pieces'::regclass and attname = 'tag_code'))
         = 'The piece''s own 12-digit code, printed as a QR on its tag. Given by the database when the piece is first in store; never changed, never reused.', 'its comment';
  assert (select i.indisunique and i.indpred is null and pg_get_indexdef(i.indexrelid) like '%USING btree (tag_code)'
            from pg_index i where i.indexrelid = 'public.ops_pieces_tag_code_key'::regclass), 'the index: unique, on the code, every row';
  assert (select contype = 'c' and convalidated and pg_get_constraintdef(oid) = 'CHECK (((tag_code IS NULL) OR lbl_tag_code_ok(tag_code)))'
            from pg_constraint where conrelid = 'public.ops_pieces'::regclass and conname = 'ops_pieces_tag_code_check'),
         format('the check: %s', (select pg_get_constraintdef(oid) from pg_constraint where conrelid = 'public.ops_pieces'::regclass and conname = 'ops_pieces_tag_code_check'));
  assert (select start_value = 1 and min_value = 1 and max_value = 9999999999 and increment_by = 1 and not cycle
            from pg_sequences where schemaname = 'public' and sequencename = 'lbl_tag_code_seq'), 'the sequence: from 1 to 9999999999, no second round';
  assert (select pg_get_triggerdef(t.oid) = 'CREATE TRIGGER ops_pieces_tag_code BEFORE INSERT OR UPDATE ON public.ops_pieces FOR EACH ROW EXECUTE FUNCTION lbl_tag_code_trg()'
             and t.tgenabled = 'O' from pg_trigger t where t.tgrelid = 'public.ops_pieces'::regclass and t.tgname = 'ops_pieces_tag_code'),
         format('the trigger: %s', (select pg_get_triggerdef(t.oid) from pg_trigger t where t.tgrelid = 'public.ops_pieces'::regclass and t.tgname = 'ops_pieces_tag_code'));
  assert (select p.prosecdef and p.proconfig = array['search_path=public, pg_temp'] from pg_proc p where p.oid = 'public.lbl_tag_code_trg()'::regprocedure),
         'the trigger function: definer, with the search path of the others';
end $$;

-- ---- pieces from before the step: written while the trigger is off, they have no code
alter table public.ops_pieces disable trigger ops_pieces_tag_code;
insert into ops_pieces(store_id, brand, serial, article, model_id, variant_id, state) values
  (1, 'Zz Tag', 'ZZ.TAG.OLD1', 'ZZ-TAG-A', 'ZZ-TAG-A', 'ZZ-TAG-A-WG', 'in_stock'),
  (1, 'Zz Tag', 'ZZ.TAG.OLD2', 'ZZ-TAG-A', 'ZZ-TAG-A', 'ZZ-TAG-A-WG', 'reserved'),
  (1, 'Zz Tag', 'ZZ.TAG.OLD3', 'ZZ-TAG-A', 'ZZ-TAG-A', 'ZZ-TAG-A-WG', 'in_transit'),
  (1, 'Zz Tag', 'ZZ.TAG.OLD4', 'ZZ-TAG-A', 'ZZ-TAG-A', 'ZZ-TAG-A-WG', 'sold');
alter table public.ops_pieces enable trigger ops_pieces_tag_code;
create temp table zz_before on commit drop as select piece_id, state, tag_code from ops_pieces;
create temp table zz_seq on commit drop as select 'before'::text as at, last_value from lbl_tag_code_seq;
-- a wrong count on the design, on purpose: if the step made the Catalogue count again, the true one would come back
update cat_models set qty_stock = 990 where model_id = 'ZZ-TAG-A';
do $$
begin
  assert (select count(*) from ops_pieces where serial like 'ZZ.TAG.OLD%' and tag_code is null) = 4, 'from before: no codes yet';
end $$;

-- the step: the two in store get their codes, the two out of store none, and no code from before changes
:migration_body
;
insert into zz_seq select 'first', last_value from lbl_tag_code_seq;
do $$
begin
  assert (select count(distinct tag_code) = 2 and bool_and(lbl_tag_code_ok(tag_code)) from ops_pieces where serial in ('ZZ.TAG.OLD1', 'ZZ.TAG.OLD2')), 'the step: in store, a code each';
  assert (select count(*) from ops_pieces where serial in ('ZZ.TAG.OLD3', 'ZZ.TAG.OLD4') and tag_code is null) = 2, 'the step: out of store, none';
  assert (select count(*) from zz_before b join ops_pieces o using (piece_id) where b.tag_code is distinct from o.tag_code) = 2, 'the step: only those two rows got a code';
  assert not exists (select 1 from zz_before b join ops_pieces o using (piece_id) where b.tag_code is not null and o.tag_code is distinct from b.tag_code), 'the step: no code from before changed';
  assert (select count(*) from ops_pieces) = (select count(*) from zz_before), 'the step: no piece added or removed';
  assert (select count(tag_code) = count(distinct tag_code) from ops_pieces), 'the step: no code twice';
  assert (select last_value from zz_seq where at = 'first') = (select last_value from zz_seq where at = 'before') + 2, 'the step: two numbers used';
  assert (select qty_stock from cat_models where model_id = 'ZZ-TAG-A') = 990, 'the step: the Catalogue was not counted again';
end $$;

-- the step a second time: no code changes and none is made
create temp table zz_first on commit drop as select piece_id, tag_code from ops_pieces;
:migration_body
;
insert into zz_seq select 'second', last_value from lbl_tag_code_seq;
do $$
begin
  assert not exists (select 1 from zz_first b full join ops_pieces o using (piece_id) where b.tag_code is distinct from o.tag_code), 'run again: every code as it was';
  assert (select last_value from zz_seq where at = 'second') = (select last_value from zz_seq where at = 'first'), 'run again: no number used';
  assert (select qty_stock from cat_models where model_id = 'ZZ-TAG-A') = 990, 'run again: the Catalogue was not counted again';
  assert (select count(*) from pg_trigger where tgrelid = 'public.ops_pieces'::regclass and tgname = 'ops_pieces_tag_code') = 1, 'run again: one trigger';
  assert (select count(*) from lock_open_objects()) = 0, 'run again: nothing open';
end $$;

-- ---- the step's own check at its end refuses. With session_replication_role = replica no trigger fires, so a piece
-- written in store has no code and the step's statement gives it none: the step must stop. The step is run from its
-- text here, inside a block that catches the error; what the step did until then is undone with it, as the paste's
-- transaction would undo it.
create temp table zz_step on commit drop as select :'migration_body'::text as body;
set local session_replication_role = replica;
do $$
declare v_body text := (select body from zz_step); v_seq bigint := (select last_value from lbl_tag_code_seq);
begin
  assert current_setting('session_replication_role') = 'replica', 'the triggers are off';
  begin
    insert into ops_pieces(store_id, brand, serial, article, model_id, variant_id, state)
      values (1, 'Zz Tag', 'ZZ.TAG.NOTRIGGER', 'ZZ-TAG-A', 'ZZ-TAG-A', 'ZZ-TAG-A-WG', 'in_stock');
    assert (select tag_code is null from ops_pieces where serial = 'ZZ.TAG.NOTRIGGER'), 'no trigger fired: in store without a code';
    execute v_body;
    assert false, 'the step went through with a piece in store that has no code';
  exception when raise_exception then
    assert sqlerrm = 'lbl_01: 1 piece(s) in store have no tag code (nothing was changed)', sqlerrm;
  end;
  -- a code that is not one, written while lbl_tag_code_ok said yes to everything (as if its rule had been another
  -- when the code was given): the step puts the true function back, finds the code and stops
  begin
    create or replace function public.lbl_tag_code_ok(p_code text) returns boolean language sql immutable as 'select true';
    insert into ops_pieces(store_id, brand, serial, article, model_id, variant_id, state, tag_code)
      values (1, 'Zz Tag', 'ZZ.TAG.BADCODE', 'ZZ-TAG-A', 'ZZ-TAG-A', 'ZZ-TAG-A-WG', 'in_stock', '200000000012');
    execute v_body;
    assert false, 'the step went through with a code that is not one';
  exception when raise_exception then
    assert sqlerrm = 'lbl_01: 1 tag code(s) are not valid (nothing was changed)', sqlerrm;
  end;
  -- The third refusal (a piece out of store was given a code) is not made here: the step's statement writes only on
  -- pieces in store, so it would take another trigger on ops_pieces, made for the test, to bring it about.
  -- nothing of the two refused runs stays
  assert not exists (select 1 from ops_pieces where serial in ('ZZ.TAG.NOTRIGGER', 'ZZ.TAG.BADCODE')), 'refused: the two pieces went with it';
  assert not exists (select 1 from zz_first b full join ops_pieces o using (piece_id) where b.tag_code is distinct from o.tag_code), 'refused: every code as it was';
  assert (select last_value from lbl_tag_code_seq) = v_seq, 'refused: no number used';
  assert lbl_tag_code_ok('200000000011') and not lbl_tag_code_ok('200000000012'), 'refused: lbl_tag_code_ok is the true one';
  assert (select count(*) from pg_trigger where tgrelid = 'public.ops_pieces'::regclass and tgname = 'ops_pieces_tag_code' and tgenabled = 'O') = 1, 'refused: the trigger as it was';
end $$;
reset session_replication_role;
do $$
begin
  assert current_setting('session_replication_role') = 'origin', 'the triggers fire again';
end $$;

-- ---- the undo, twice: the column, the trigger, the three functions and the sequence are gone, the pieces stay
:rollback_body
;
:rollback_body
;
do $$
begin
  assert not exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'ops_pieces' and column_name = 'tag_code'), 'undo: the column is gone';
  assert not exists (select 1 from pg_trigger where tgrelid = 'public.ops_pieces'::regclass and tgname = 'ops_pieces_tag_code'), 'undo: the trigger is gone';
  -- (its own three: the functions of part 2, 20270128_lbl_02_labels_tool, are another step's, which is undone before this one)
  assert not exists (select 1 from pg_proc where pronamespace = 'public'::regnamespace and proname in ('lbl_tag_code_make', 'lbl_tag_code_ok', 'lbl_tag_code_trg')), 'undo: the functions are gone';
  assert to_regclass('public.lbl_tag_code_seq') is null, 'undo: the sequence is gone';
  assert to_regclass('public.ops_pieces_tag_code_key') is null, 'undo: the index is gone';
  assert not exists (select 1 from pg_constraint where conrelid = 'public.ops_pieces'::regclass and conname = 'ops_pieces_tag_code_check'), 'undo: the check is gone';
  assert (select count(*) from ops_pieces) = (select count(*) from zz_first), 'undo: every piece is still there';
end $$;
-- a piece written while the step is undone
insert into ops_pieces(store_id, brand, serial, article, model_id, variant_id, state) values (1, 'Zz Tag', 'ZZ.TAG.UNDONE', 'ZZ-TAG-A', 'ZZ-TAG-A', 'ZZ-TAG-A-WG', 'in_stock');

-- ---- the step once more: everything is back and every piece in store has a code. The numbers start again at 1, so
-- they are not the codes of before: this is why the undo is not for a day after tags were printed.
:migration_body
;
do $$
begin
  assert (select count(*) from pg_proc where pronamespace = 'public'::regnamespace and proname in ('lbl_tag_code_make', 'lbl_tag_code_ok', 'lbl_tag_code_trg')) = 3, 'once more: the functions';
  assert to_regclass('public.lbl_tag_code_seq') is not null and to_regclass('public.ops_pieces_tag_code_key') is not null, 'once more: the sequence and the index';
  assert exists (select 1 from pg_trigger where tgrelid = 'public.ops_pieces'::regclass and tgname = 'ops_pieces_tag_code' and tgenabled = 'O'), 'once more: the trigger';
  assert exists (select 1 from pg_constraint where conrelid = 'public.ops_pieces'::regclass and conname = 'ops_pieces_tag_code_check'), 'once more: the check';
  assert not exists (select 1 from ops_pieces where tag_code is null and state in ('in_stock', 'reserved', 'booked_out', 'damaged')), 'once more: every piece in store has a code';
  assert not exists (select 1 from ops_pieces where tag_code is not null and state not in ('in_stock', 'reserved', 'booked_out', 'damaged')), 'once more: no piece out of store has one';
  assert (select count(*) = count(distinct tag_code) and bool_and(lbl_tag_code_ok(tag_code)) from ops_pieces where tag_code is not null), 'once more: valid, none twice';
  assert (select lbl_tag_code_ok(tag_code) from ops_pieces where serial = 'ZZ.TAG.UNDONE'), 'once more: the piece written meanwhile';
  assert exists (select 1 from ops_pieces where tag_code = '200000000011'), 'once more: the numbers start again at 1';
  assert (select count(*) from lock_open_objects()) = 0, 'once more: nothing open';
end $$;
\set QUIET off
select 'lbl_t1_tag_code ok' as result;
rollback;

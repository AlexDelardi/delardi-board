-- Stock upload, release 1, task 1: a status per row; pieces in transit, with or without a serial.
-- Invented fixtures (brand "Zz Upl", reference ZZ-UPL-A, serials ZZ.UPL.*). Rolled back.
begin;
do $$
declare res jsonb; f jsonb; x jsonb; v_p uuid; n int;
  rw constant jsonb := '{"Бренд":"Zz Upl","Артикул":"ZZ-UPL-A","Размер":"17"}'::jsonb;
begin
  -- one known design with one colour
  insert into cat_models(model_id, article, brand, category, retail_category, in_stock, model_name)
    values ('ZZ-UPL-A', 'ZZ-UPL-A', 'Zz Upl', 'jewellery', 'ring', false, 'Zz Upl ring');
  insert into cat_variants(variant_id, model_id, colour_code, in_stock, sort_order) values ('ZZ-UPL-A-WG', 'ZZ-UPL-A', 'WG', false, 1);

  -- status parsing
  assert stk_row_status('{"extra":{}}') = 'in_stock', 'no status: in stock';
  assert stk_row_status('{"extra":{"status":""}}') = 'in_stock', 'empty status: in stock';
  assert stk_row_status('{"extra":{"status":" В пути "}}') = 'in_transit', 'В пути';
  assert stk_row_status('{"extra":{"status":"in transit"}}') = 'in_transit', 'in transit';
  assert stk_row_status('{"extra":{"status":"In   Transit"}}') = 'in_transit', 'case and spaces';
  assert stk_row_status('{"extra":{"status":"В наличии"}}') = 'in_stock', 'В наличии';
  assert stk_row_status('{"extra":{"status":"В ПУТИ"}}') = 'in_transit', 'В ПУТИ';
  assert stk_row_status('{"extra":{"status":"tbd"}}') = 'in_stock', 'TBD is an empty cell';
  assert stk_row_status('{"extra":{"status":"In stock"}}') = 'in_stock', 'In stock';
  begin perform stk_row_status('{"extra":{"status":"To order"}}'); assert false, 'To order accepted';
  exception when raise_exception then assert sqlerrm = 'status_later', 'To order: ' || sqlerrm; end;
  begin perform stk_row_status('{"extra":{"status":"Под заказ"}}'); assert false, 'Под заказ accepted';
  exception when raise_exception then assert sqlerrm = 'status_later', 'Под заказ: ' || sqlerrm; end;
  begin perform stk_row_status('{"extra":{"status":"xyz"}}'); assert false, 'xyz accepted';
  exception when raise_exception then assert sqlerrm = 'bad_status', 'xyz: ' || sqlerrm; end;

  -- in transit with a serial: created in transit, event 'shipped', shipment and shipped_on kept
  f := jsonb_build_object('file_name', 'upl t1 a.xlsx', 'rows', jsonb_build_array(
    jsonb_build_object('row', 2, 'colibri', rw || '{"Серийный номер":"ZZ.UPL.0001"}'::jsonb,
                       'extra', '{"status":"В пути","shipment":"ZZ-SHIP-1","shipped_on":"2026-11-20"}'::jsonb)));
  res := stk_import(f, 'Alex', false);
  x := res->'rows'->0;
  assert x->>'status' = 'create' and x->>'state' = 'in_transit' and not (x->>'serial_pending')::boolean, format('preview row: %s', x);
  assert (res->'summary'->>'in_transit')::int = 1 and (res->'summary'->>'create')::int = 1, format('preview summary: %s', res->'summary');
  res := stk_import(f, 'Alex', true);
  assert (select state = 'in_transit' and shipment = 'ZZ-SHIP-1' and shipped_on = date '2026-11-20' and not serial_pending
            from ops_pieces where serial = 'ZZ.UPL.0001'), format('piece: %s', (select to_jsonb(o) from ops_pieces o where serial = 'ZZ.UPL.0001'));
  select piece_id into v_p from ops_pieces where serial = 'ZZ.UPL.0001';
  assert (select count(*) from ops_piece_events where piece_id = v_p and from_state is null and to_state = 'in_transit' and reason = 'shipped' and actor = 'Alex') = 1,
         'its shipping is in its history';
  res := stk_import(f, 'Alex', true);
  assert (res->'summary'->>'create')::int = 0 and (select count(*) from ops_pieces where serial = 'ZZ.UPL.0001') = 1, format('loaded twice: %s', res->'summary');

  -- in transit without a serial: two rows of the same shipment, reference, colour and size -> two pieces with temporary serials
  f := jsonb_build_object('file_name', 'upl t1 b.xlsx', 'rows', jsonb_build_array(
    jsonb_build_object('row', 2, 'colibri', rw, 'extra', '{"status":"in transit","shipment":"ZZ-SHIP-2"}'::jsonb),
    jsonb_build_object('row', 3, 'colibri', rw, 'extra', '{"status":"in transit","shipment":"ZZ-SHIP-2"}'::jsonb)));
  res := stk_import(f, 'Alex', false);
  assert res->'summary'->>'error' = '0' and res->'summary'->>'in_transit' = '2' and res->'summary'->>'create' = '2', format('preview: %s', res);
  assert res->'rows'->0->>'state' = 'in_transit' and (res->'rows'->0->>'serial_pending')::boolean, format('serial-less row: %s', res->'rows'->0);
  assert not exists (select 1 from ops_pieces where shipment = 'ZZ-SHIP-2'), 'a preview creates nothing';
  res := stk_import(f, 'Alex', true);
  assert (select count(*) = 2 from ops_pieces where shipment = 'ZZ-SHIP-2' and serial_pending and serial like 'T-%' and state = 'in_transit'
            and model_id = 'ZZ-UPL-A' and variant_id = 'ZZ-UPL-A-WG' and size = '17'), 'two pieces in transit with temporary serials';
  assert (select count(*) from ops_pieces where shipment = 'ZZ-SHIP-2' and serial ~ '^T-\d{6}$') = 2, 'temporary serial format';
  assert (select count(*) from ops_piece_events e join ops_pieces o using (piece_id) where o.shipment = 'ZZ-SHIP-2' and e.reason = 'shipped') = 2, 'shipped events';
  -- loading the same file again creates nothing
  res := stk_import(f, 'Alex', false);
  assert res->'summary'->>'create' = '0' and res->'summary'->>'same' = '2' and not (res->'summary' ? 'in_transit'), format('second preview: %s', res->'summary');
  res := stk_import(f, 'Alex', true);
  assert (select count(*) = 2 from ops_pieces where shipment = 'ZZ-SHIP-2'), 'the same file twice: still two';
  -- the same file with three such rows creates one more
  f := jsonb_set(f, '{rows}', (f->'rows') || jsonb_build_array(
    jsonb_build_object('row', 4, 'colibri', rw, 'extra', '{"status":"in transit","shipment":"ZZ-SHIP-2"}'::jsonb)));
  res := stk_import(f, 'Alex', false);
  assert res->'summary'->>'create' = '1' and res->'summary'->>'same' = '2' and res->'rows'->2->>'status' = 'create', format('three rows: %s', res->'summary');
  res := stk_import(f, 'Alex', true);
  assert (select count(*) = 3 from ops_pieces where shipment = 'ZZ-SHIP-2' and serial_pending), 'one more';
  -- another shipment of the same design is its own group
  res := stk_import(jsonb_build_object('file_name', 'upl t1 c.xlsx', 'rows', jsonb_build_array(
    jsonb_build_object('row', 2, 'colibri', rw, 'extra', '{"status":"В пути","shipment":"ZZ-SHIP-3"}'::jsonb))), 'Alex', false);
  assert res->'summary'->>'create' = '1', format('other shipment: %s', res->'summary');

  -- row errors
  f := jsonb_build_object('file_name', 'upl t1 d.xlsx', 'rows', jsonb_build_array(
    -- 2: no serial, no status: no_serial, as today
    jsonb_build_object('row', 2, 'colibri', rw, 'extra', '{}'::jsonb),
    -- 3: no serial, in stock: no_serial
    jsonb_build_object('row', 3, 'colibri', rw, 'extra', '{"status":"В наличии"}'::jsonb),
    -- 4: no serial, in transit, no shipment: no_shipment
    jsonb_build_object('row', 4, 'colibri', rw, 'extra', '{"status":"В пути"}'::jsonb),
    -- 5: a status nobody knows
    jsonb_build_object('row', 5, 'colibri', rw || '{"Серийный номер":"ZZ.UPL.0005"}'::jsonb, 'extra', '{"status":"xyz"}'::jsonb),
    -- 6: to order is not in this release
    jsonb_build_object('row', 6, 'colibri', rw || '{"Серийный номер":"ZZ.UPL.0006"}'::jsonb, 'extra', '{"status":"To order"}'::jsonb),
    -- 7: a shipping date that is not a date
    jsonb_build_object('row', 7, 'colibri', rw || '{"Серийный номер":"ZZ.UPL.0007"}'::jsonb, 'extra', '{"status":"В пути","shipped_on":"20.11.2026"}'::jsonb)));
  res := stk_import(f, 'Alex', false);
  assert (res->'summary'->>'error')::int = 6, format('errors: %s', res->'summary');
  assert res->'rows'->0->'errors' = '[{"code":"no_serial"}]'::jsonb, format('row 2: %s', res->'rows'->0);
  assert res->'rows'->1->'errors' = '[{"code":"no_serial"}]'::jsonb, format('row 3: %s', res->'rows'->1);
  assert res->'rows'->2->'errors' = '[{"code":"no_shipment"}]'::jsonb, format('row 4: %s', res->'rows'->2);
  assert res->'rows'->3->'errors' = '[{"code":"bad_status"}]'::jsonb, format('row 5: %s', res->'rows'->3);
  assert res->'rows'->4->'errors' = '[{"code":"status_later"}]'::jsonb, format('row 6: %s', res->'rows'->4);
  assert res->'rows'->5->'errors' = '[{"code":"bad_date","field":"shipped_on"}]'::jsonb, format('row 7: %s', res->'rows'->5);
  n := (select count(*) from ops_pieces);
  begin perform stk_import(f, 'Alex', true); assert false, 'a file with errors loaded';
  exception when raise_exception then null; end;
  assert (select count(*) from ops_pieces) = n, 'nothing loaded';

  -- a design with two colours
  insert into cat_models(model_id, article, brand, category, retail_category, in_stock, model_name)
    values ('ZZ-UPL-B', 'ZZ-UPL-B', 'Zz Upl', 'jewellery', 'ring', false, 'Zz Upl ring two');
  insert into cat_variants(variant_id, model_id, colour_code, colour_name_en, in_stock, sort_order) values
    ('ZZ-UPL-B-WG', 'ZZ-UPL-B', 'WG', 'White gold', false, 1), ('ZZ-UPL-B-YG', 'ZZ-UPL-B', 'YG', 'Yellow gold', false, 2);

  -- in transit without a serial, design or colour that cannot be told: an error (there is no serial to wait with)
  f := jsonb_build_object('file_name', 'upl t1 f.xlsx', 'rows', jsonb_build_array(
    jsonb_build_object('row', 2, 'colibri', '{"Бренд":"Zz Upl","Артикул":"ZZ-UPL-NOPE","Размер":"17"}'::jsonb, 'extra', '{"status":"В пути","shipment":"ZZ-SHIP-4"}'::jsonb),
    jsonb_build_object('row', 3, 'colibri', '{"Бренд":"Zz Upl","Артикул":"ZZ-UPL-B","Размер":"17"}'::jsonb, 'extra', '{"status":"В пути","shipment":"ZZ-SHIP-4"}'::jsonb)));
  res := stk_import(f, 'Alex', false);
  assert (res->'summary'->>'error')::int = 2 and (res->'summary'->>'pending')::int = 0, format('unclear serial-less: %s', res->'summary');
  -- (an unknown reference creates its design from the row since upl_2; without a category it cannot)
  assert res->'rows'->0->'errors' = '[{"code":"design_needs_category"}]'::jsonb, format('unknown reference: %s', res->'rows'->0);
  assert res->'rows'->1->'errors' = '[{"code":"colour_unclear"}]'::jsonb, format('two colours, none given: %s', res->'rows'->1);
  n := (select count(*) from ops_upload_pending);
  begin perform stk_import(f, 'Alex', true); assert false, 'unclear serial-less rows loaded';
  exception when raise_exception then null; end;
  assert not exists (select 1 from ops_pieces where shipment = 'ZZ-SHIP-4') and (select count(*) from ops_upload_pending) = n, 'nothing created or stored';
  -- with a serial, the same unknown reference still waits for Colibri (unchanged)
  res := stk_import(jsonb_build_object('file_name', 'upl t1 g.xlsx', 'rows', jsonb_build_array(
    jsonb_build_object('row', 2, 'colibri', '{"Бренд":"Zz Upl","Артикул":"ZZ-UPL-NOPE","Серийный номер":"ZZ.UPL.0009"}'::jsonb, 'extra', '{"status":"В пути"}'::jsonb))), 'Alex', false);
  assert res->'rows'->0->>'status' = 'pending' and res->'rows'->0->>'reason' = 'no_design', format('serial waits: %s', res->'rows'->0);

  -- the same colour reached by its code on one row and by its name on another: one group
  f := jsonb_build_object('file_name', 'upl t1 h.xlsx', 'rows', jsonb_build_array(
    jsonb_build_object('row', 2, 'colibri', '{"Бренд":"Zz Upl","Артикул":"ZZ-UPL-B","Размер":"18","Код цвета":"WG"}'::jsonb, 'extra', '{"status":"В пути","shipment":"ZZ-SHIP-5"}'::jsonb),
    jsonb_build_object('row', 3, 'colibri', '{"Бренд":"Zz Upl","Артикул":"ZZ-UPL-B","Размер":"18","Наименование цвета":"White gold"}'::jsonb, 'extra', '{"status":"В пути","shipment":"ZZ-SHIP-5"}'::jsonb)));
  res := stk_import(f, 'Alex', false);
  assert res->'summary'->>'create' = '2' and res->'rows'->1->>'variant_id' = 'ZZ-UPL-B-WG', format('code and name: %s', res);
  -- the shipment's first piece came in an earlier file (by its code); this file adds exactly one more
  res := stk_import(jsonb_set(f, '{rows}', jsonb_build_array(f->'rows'->0)), 'Alex', true);
  assert (select count(*) from ops_pieces where shipment = 'ZZ-SHIP-5') = 1, 'first piece';
  res := stk_import(f, 'Alex', false);
  assert res->'summary'->>'create' = '1' and res->'summary'->>'same' = '1', format('one held, two in the file: %s', res->'summary');
  res := stk_import(f, 'Alex', true);
  res := stk_import(f, 'Alex', false);
  assert res->'summary'->>'create' = '0' and res->'summary'->>'same' = '2', format('code and name, second preview: %s', res->'summary');
  res := stk_import(f, 'Alex', true);
  assert (select count(*) from ops_pieces where shipment = 'ZZ-SHIP-5' and variant_id = 'ZZ-UPL-B-WG' and serial_pending) = 2
     and (select count(*) from ops_pieces where shipment = 'ZZ-SHIP-5') = 2, 'loaded twice: exactly two pieces';

  -- status in stock and a serial we do not hold: in stock, event 'arrived' (unchanged)
  res := stk_import(jsonb_build_object('file_name', 'upl t1 e.xlsx', 'rows', jsonb_build_array(
    jsonb_build_object('row', 2, 'colibri', rw || '{"Серийный номер":"ZZ.UPL.0008"}'::jsonb, 'extra', '{"status":"In stock"}'::jsonb))), 'Alex', false);
  assert res->'rows'->0->>'state' = 'in_stock' and not (res->'rows'->0->>'serial_pending')::boolean and not (res->'summary' ? 'in_transit'), format('in stock: %s', res);
  res := stk_import(jsonb_build_object('file_name', 'upl t1 e.xlsx', 'rows', jsonb_build_array(
    jsonb_build_object('row', 2, 'colibri', rw || '{"Серийный номер":"ZZ.UPL.0008"}'::jsonb, 'extra', '{"status":"In stock"}'::jsonb))), 'Alex', true);
  select piece_id into v_p from ops_pieces where serial = 'ZZ.UPL.0008';
  assert (select state = 'in_stock' and not serial_pending and shipment is null from ops_pieces where piece_id = v_p), 'in stock piece';
  assert (select count(*) from ops_piece_events where piece_id = v_p and to_state = 'in_stock' and reason = 'arrived') = 1, 'arrived event';
end $$;
select 'upl_t1 ok' as result;
rollback;

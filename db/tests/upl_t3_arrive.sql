-- Stock upload, release 1, task 3: "Arrived" — a piece in transit arrives, by hand (ops_arrive) or by an upload.
-- Invented fixtures (brand "Zz Arr", references ZZ-ARR-*, serials ZZ.ARR.*, shipments ZZ-SHIP-A*). Rolled back.
begin;
do $$
declare res jsonb; f jsonb; x jsonb; v_p uuid; v_q uuid; v_old uuid; n int; np int;
  rw constant jsonb := '{"Бренд":"Zz Arr","Артикул":"ZZ-ARR-A","Размер":"17"}'::jsonb;
begin
  insert into cat_models(model_id, article, brand, category, retail_category, in_stock, model_name)
    values ('ZZ-ARR-A', 'ZZ-ARR-A', 'Zz Arr', 'jewellery', 'ring', false, 'Zz Arr ring');
  insert into cat_variants(variant_id, model_id, colour_code, in_stock, sort_order) values ('ZZ-ARR-A-WG', 'ZZ-ARR-A', 'WG', false, 1);
  insert into board_users(name, signin_hash, can_view_stock) values ('Zz Looker', 'not-a-real-hash-upl-t3', true);

  -- one piece in transit with a serial, one without (shipment ZZ-SHIP-A1), from an upload
  res := stk_import(jsonb_build_object('file_name', 'upl t3 a.xlsx', 'rows', jsonb_build_array(
    jsonb_build_object('row', 2, 'colibri', rw || '{"Серийный номер":"ZZ.ARR.0001"}'::jsonb, 'extra', '{"status":"В пути","shipment":"ZZ-SHIP-A1"}'::jsonb),
    jsonb_build_object('row', 3, 'colibri', rw, 'extra', '{"status":"В пути","shipment":"ZZ-SHIP-A1"}'::jsonb))), 'Alex', true);
  assert (res->'summary'->>'create')::int = 2, format('setup: %s', res->'summary');
  select piece_id into v_p from ops_pieces where serial = 'ZZ.ARR.0001';
  select piece_id into v_q from ops_pieces where shipment = 'ZZ-SHIP-A1' and serial_pending;
  assert (select qty_transit = 2 and qty_stock = 0 from cat_models where model_id = 'ZZ-ARR-A'), 'catalogue: two in transit';
  assert stk_piece_arrived(v_p) is null, 'not arrived yet';

  -- actor without manage_stock: raises
  begin perform ops_arrive(v_p, 'Zz Looker'); assert false, 'a viewer marked a piece arrived';
  exception when raise_exception then assert sqlerrm = 'Your account cannot change stock.', sqlerrm; end;

  -- piece in transit with a serial: arrives, state in_stock, arrived_on = (now() at time zone 'Asia/Tashkent')::date, event in_transit -> in_stock 'arrived' 'manual'
  res := ops_arrive(v_p, 'Alex');
  assert res = jsonb_build_object('piece_id', v_p, 'serial', 'ZZ.ARR.0001'), format('answer: %s', res);
  assert (select state = 'in_stock' and arrived_on = (now() at time zone 'Asia/Tashkent')::date and state_since >= now() - interval '1 minute' from ops_pieces where piece_id = v_p), 'arrived';
  assert (select count(*) from ops_piece_events where piece_id = v_p and from_state = 'in_transit' and to_state = 'in_stock'
            and reason = 'arrived' and ref_kind = 'manual' and actor = 'Alex') = 1, 'its arrival is in its history';
  -- stk_piece_arrived(piece) = the Tashkent date afterwards
  assert stk_piece_arrived(v_p) = (now() at time zone 'Asia/Tashkent')::date, format('stk_piece_arrived: %s', stk_piece_arrived(v_p));
  -- the Catalogue follows: one in transit fewer, one in stock more
  assert (select qty_transit = 1 and qty_stock = 1 and in_stock from cat_models where model_id = 'ZZ-ARR-A'),
         format('catalogue: %s', (select jsonb_build_object('t', qty_transit, 's', qty_stock) from cat_models where model_id = 'ZZ-ARR-A'));
  assert (select qty_transit = 1 and qty_stock = 1 from cat_variants where variant_id = 'ZZ-ARR-A-WG'), 'catalogue colour';

  -- a piece not in transit: raises (and it does not arrive twice)
  begin perform ops_arrive(v_p, 'Alex'); assert false, 'arrived twice';
  exception when raise_exception then assert sqlerrm = 'The piece is not in transit.', sqlerrm; end;
  assert (select count(*) from ops_piece_events where piece_id = v_p and reason = 'arrived') = 1, 'one arrival';

  -- serial_pending piece: ops_arrive without p_serial raises 'serial needed'
  begin perform ops_arrive(v_q, 'Alex'); assert false, 'arrived without a serial';
  exception when raise_exception then assert sqlerrm = 'serial needed', sqlerrm; end;
  begin perform ops_arrive(v_q, 'Alex', '  '); assert false, 'arrived with a blank serial';
  exception when raise_exception then assert sqlerrm = 'serial needed', sqlerrm; end;
  -- p_serial that a live piece of the brand already has: raises 'serial already on file' (any case, spaces, brand spelling)
  begin perform ops_arrive(v_q, 'Alex', ' zz.arr.0001 '); assert false, 'a duplicate serial';
  exception when raise_exception then assert sqlerrm = 'serial already on file', sqlerrm; end;
  assert (select serial_pending and state = 'in_transit' from ops_pieces where piece_id = v_q), 'untouched after the refusal';
  -- with 'ZZ.ARR.0009' sets it, serial_pending false
  res := ops_arrive(v_q, 'Alex', ' ZZ.ARR.0009 ');
  assert res = jsonb_build_object('piece_id', v_q, 'serial', 'ZZ.ARR.0009'), format('answer: %s', res);
  assert (select serial = 'ZZ.ARR.0009' and not serial_pending and state = 'in_stock' and arrived_on = (now() at time zone 'Asia/Tashkent')::date
            from ops_pieces where piece_id = v_q), format('pending piece: %s', (select to_jsonb(o) from ops_pieces o where piece_id = v_q));
  assert exists (select 1 from ops_piece_changes where piece_id = v_q and field = 'serial' and old_value like 'T-%' and new_value = 'ZZ.ARR.0009'
                   and source = 'manual' and actor = 'Alex'), 'the serial change is recorded';
  assert (select qty_transit = 0 and qty_stock = 2 from cat_models where model_id = 'ZZ-ARR-A'), 'catalogue: both in stock';

  -- upload row (in stock) for a serial that is in transit: preview arrives true; applied -> in_stock
  res := stk_import(jsonb_build_object('file_name', 'upl t3 b.xlsx', 'rows', jsonb_build_array(
    jsonb_build_object('row', 2, 'colibri', rw || '{"Серийный номер":"ZZ.ARR.0002"}'::jsonb, 'extra', '{"status":"В пути","shipment":"ZZ-SHIP-A2"}'::jsonb))), 'Alex', true);
  select piece_id into v_p from ops_pieces where serial = 'ZZ.ARR.0002';
  f := jsonb_build_object('file_name', 'upl t3 c.xlsx', 'rows', jsonb_build_array(
    jsonb_build_object('row', 2, 'colibri', rw || '{"Серийный номер":"ZZ.ARR.0002"}'::jsonb, 'extra', '{}'::jsonb)));
  res := stk_import(f, 'Alex', false);
  x := res->'rows'->0;
  assert x->>'status' = 'update' and (x->>'arrives')::boolean and (x->>'piece_id')::uuid = v_p, format('preview row: %s', x);
  assert (res->'summary'->>'arrived')::int = 1 and (res->'summary'->>'update')::int = 1, format('preview summary: %s', res->'summary');
  assert (select state = 'in_transit' from ops_pieces where piece_id = v_p), 'a preview changes nothing';
  res := stk_import(f, 'Alex', true);
  assert (select state = 'in_stock' and arrived_on = (now() at time zone 'Asia/Tashkent')::date from ops_pieces where piece_id = v_p), 'applied: in stock';
  assert (select count(*) from ops_piece_events where piece_id = v_p and from_state = 'in_transit' and to_state = 'in_stock'
            and reason = 'arrived' and ref_kind = 'manual' and ref_id = 'upl t3 c.xlsx') = 1, 'upload arrival in history';
  -- the same file again: same, nothing arrives twice, no "arrived" in the summary
  res := stk_import(f, 'Alex', false);
  assert res->'rows'->0->>'status' = 'same' and not (res->'rows'->0 ? 'arrives') and not (res->'summary' ? 'arrived'), format('second preview: %s', res);
  res := stk_import(f, 'Alex', true);
  assert (select count(*) from ops_piece_events where piece_id = v_p and reason = 'arrived') = 1, 'arrived once';
  -- a file without arrivals has no "arrived" key
  assert not (res->'summary' ? 'arrived'), format('summary: %s', res->'summary');

  -- a row in transit for a serial already in stock changes nothing about the state
  res := stk_import(jsonb_build_object('file_name', 'upl t3 d.xlsx', 'rows', jsonb_build_array(
    jsonb_build_object('row', 2, 'colibri', rw || '{"Серийный номер":"ZZ.ARR.0002"}'::jsonb, 'extra', '{"status":"In transit"}'::jsonb))), 'Alex', true);
  assert (select state = 'in_stock' from ops_pieces where piece_id = v_p), 'does not go back to transit';
  assert not (res->'summary' ? 'arrived') and res->'rows'->0->>'status' = 'same', format('in transit for a piece in stock: %s', res);

  -- upload row (in stock, with serial) for shipment+reference+colour+size of a serial_pending piece and extra.shipment given:
  -- that piece takes the serial and arrives (no second piece). Two pending pieces, oldest first; a third row creates a new piece.
  res := stk_import(jsonb_build_object('file_name', 'upl t3 e.xlsx', 'rows', jsonb_build_array(
    jsonb_build_object('row', 2, 'colibri', rw, 'extra', '{"status":"В пути","shipment":"ZZ-SHIP-A3"}'::jsonb),
    jsonb_build_object('row', 3, 'colibri', rw, 'extra', '{"status":"В пути","shipment":"ZZ-SHIP-A3"}'::jsonb))), 'Alex', true);
  assert (select count(*) from ops_pieces where shipment = 'ZZ-SHIP-A3' and serial_pending) = 2, 'two pending';
  update ops_pieces set created_at = created_at - interval '1 day'
   where piece_id = (select piece_id from ops_pieces where shipment = 'ZZ-SHIP-A3' order by piece_id desc limit 1)
  returning piece_id into v_old;
  np := (select count(*) from ops_pieces);
  f := jsonb_build_object('file_name', 'upl t3 f.xlsx', 'rows', jsonb_build_array(
    jsonb_build_object('row', 2, 'colibri', rw || '{"Серийный номер":"ZZ.ARR.0031"}'::jsonb, 'extra', '{"shipment":"ZZ-SHIP-A3"}'::jsonb),
    jsonb_build_object('row', 3, 'colibri', rw || '{"Серийный номер":"ZZ.ARR.0032"}'::jsonb, 'extra', '{"status":"In stock","shipment":"ZZ-SHIP-A3"}'::jsonb),
    jsonb_build_object('row', 4, 'colibri', rw || '{"Серийный номер":"ZZ.ARR.0033"}'::jsonb, 'extra', '{"shipment":"ZZ-SHIP-A3"}'::jsonb),
    -- without extra.shipment: a new piece, as today
    jsonb_build_object('row', 5, 'colibri', rw || '{"Серийный номер":"ZZ.ARR.0034"}'::jsonb, 'extra', '{}'::jsonb)));
  res := stk_import(f, 'Alex', false);
  assert res->'rows'->0->>'status' = 'update' and (res->'rows'->0->>'arrives')::boolean and (res->'rows'->0->>'piece_id')::uuid = v_old,
         format('row 2 takes the oldest: %s', res->'rows'->0);
  assert res->'rows'->1->>'status' = 'update' and (res->'rows'->1->>'arrives')::boolean and (res->'rows'->1->>'piece_id')::uuid <> v_old,
         format('row 3 takes the other: %s', res->'rows'->1);
  assert res->'rows'->2->>'status' = 'create' and res->'rows'->2->>'state' = 'in_stock', format('row 4 creates: %s', res->'rows'->2);
  assert res->'rows'->3->>'status' = 'create', format('row 5 creates: %s', res->'rows'->3);
  assert (res->'summary'->>'arrived')::int = 2 and (res->'summary'->>'create')::int = 2 and (res->'summary'->>'update')::int = 2,
         format('summary: %s', res->'summary');
  assert (select count(*) from ops_pieces) = np, 'a preview creates nothing';
  res := stk_import(f, 'Alex', true);
  assert (select serial = 'ZZ.ARR.0031' and not serial_pending and state = 'in_stock' and arrived_on = (now() at time zone 'Asia/Tashkent')::date from ops_pieces where piece_id = v_old),
         format('oldest pending: %s', (select to_jsonb(o) from ops_pieces o where piece_id = v_old));
  assert (select count(*) from ops_pieces where shipment = 'ZZ-SHIP-A3' and not serial_pending and state = 'in_stock'
            and serial in ('ZZ.ARR.0031', 'ZZ.ARR.0032')) = 2, 'both pending pieces arrived with their serials';
  assert (select count(*) from ops_pieces) = np + 2, 'only rows 4 and 5 created pieces';
  assert (select count(*) from ops_pieces where serial = 'ZZ.ARR.0033' and state = 'in_stock') = 1, 'row 4 piece';
  -- loaded twice: nothing is created, nothing arrives twice
  res := stk_import(f, 'Alex', false);
  assert (res->'summary'->>'create')::int = 0 and not (res->'summary' ? 'arrived') and (res->'summary'->>'same')::int = 4, format('second preview: %s', res->'summary');
  res := stk_import(f, 'Alex', true);
  assert (select count(*) from ops_pieces) = np + 2, 'loaded twice: no new piece';
  assert (select count(*) from ops_piece_events e join ops_pieces o using (piece_id) where o.shipment = 'ZZ-SHIP-A3' and e.reason = 'arrived' and e.from_state = 'in_transit') = 2, 'arrived once each';

  -- closed to the API roles
  assert not has_function_privilege('anon', 'public.ops_arrive(uuid, text, text)', 'execute')
     and not has_function_privilege('authenticated', 'public.ops_arrive(uuid, text, text)', 'execute'), 'closed';
end $$;
select 'upl_t3 ok' as result;
rollback;

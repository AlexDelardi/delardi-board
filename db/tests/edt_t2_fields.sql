-- Stock editor mode, task 2: ops_edit_piece (field corrections), the change history in stk_piece_detail, stk_edit_options.
-- Invented fixtures (designs ZZ-EDT-A, ZZ-EDT-B of brand "Zz Edt", ZZ-OTH-A of brand "Zz Oth"; serials ZZ.EDT.*). Rolled back.
begin;
do $$
declare v_a uuid; v_o uuid; v_s uuid; v_p uuid; v_m uuid; v_u uuid; res jsonb; x jsonb; k text;
  qa int; qb int; qwg int; qyg int; qbwg int;
begin
  insert into cat_models(model_id, article, brand, category, retail_category, in_stock, model_name, collection)
    values ('ZZ-EDT-A', 'ZZ-EDT-A', 'Zz Edt', 'jewellery', 'ring', false, 'Zz Edt ring', 'Zz line'),
           ('ZZ-EDT-B', 'ZZ-EDT-B', 'Zz Edt', 'jewellery', 'ring', false, 'Zz Edt band', 'Zz line'),
           ('ZZ-OTH-A', 'ZZ-OTH-A', 'Zz Oth', 'jewellery', 'ring', false, 'Zz Oth ring', null);
  insert into cat_variants(variant_id, model_id, colour_code, colour_name_en, in_stock, sort_order)
    values ('ZZ-EDT-A-WG', 'ZZ-EDT-A', 'WG', 'White gold', false, 1), ('ZZ-EDT-A-YG', 'ZZ-EDT-A', 'YG', 'Yellow gold', false, 2),
           ('ZZ-EDT-B-WG', 'ZZ-EDT-B', 'WG', 'White gold', false, 1), ('ZZ-OTH-A-WG', 'ZZ-OTH-A', 'WG', 'White gold', false, 1);
  insert into board_users(name, signin_hash, can_manage_stock, can_edit_stock) values ('ZZ Editor', 'not-a-real-hash-edt-21', true, true);
  insert into board_users(name, signin_hash, can_manage_stock) values ('ZZ Manager', 'not-a-real-hash-edt-22', true);

  insert into ops_pieces(store_id, brand, serial, article, model_id, variant_id, state)
    values (1, 'Zz Edt', 'ZZ.EDT.0001', 'ZZ-EDT-A', 'ZZ-EDT-A', 'ZZ-EDT-A-WG', 'in_stock') returning piece_id into v_a;
  insert into ops_pieces(store_id, brand, serial, article, model_id, variant_id, state)
    values (1, 'Zz Edt', 'ZZ.EDT.0002', 'ZZ-EDT-A', 'ZZ-EDT-A', 'ZZ-EDT-A-WG', 'in_stock') returning piece_id into v_o;
  insert into ops_pieces(store_id, brand, serial, article, model_id, variant_id, state, price_uzs, size, shipment, arrived_on)
    values (1, 'Zz Edt', 'ZZ.EDT.0003', 'ZZ-EDT-A', 'ZZ-EDT-A', 'ZZ-EDT-A-WG', 'sold', 900000, '16', 'ZZ-SHIP-1', date '2026-01-05') returning piece_id into v_s;
  insert into ops_pieces(store_id, brand, serial, article, model_id, variant_id, state, serial_pending, temp_serial)
    values (1, 'Zz Edt', 'T-990001', 'ZZ-EDT-A', 'ZZ-EDT-A', 'ZZ-EDT-A-YG', 'in_transit', true, 'T-990001') returning piece_id into v_p;
  insert into ops_pieces(store_id, brand, serial, article, model_id, variant_id, state)
    values (1, 'Zz Edt', 'ZZ.EDT.0004', 'ZZ-EDT-A', 'ZZ-EDT-A', 'ZZ-EDT-A-YG', 'in_stock') returning piece_id into v_m;
  insert into ops_pieces(store_id, brand, serial, article, model_id, variant_id, state)
    values (1, 'Zz Edt', 'ZZ.EDT.0005', 'ZZ-EDT-B', 'ZZ-EDT-B', 'ZZ-EDT-B-WG', 'in_stock') returning piece_id into v_u;

  assert not has_function_privilege('anon', 'public.ops_edit_piece(uuid, jsonb, text)', 'execute')
     and not has_function_privilege('authenticated', 'public.ops_edit_piece(uuid, jsonb, text)', 'execute')
     and not has_function_privilege('anon', 'public.stk_edit_options(uuid, text, text)', 'execute')
     and not has_function_privilege('authenticated', 'public.stk_edit_options(uuid, text, text)', 'execute'), 'closed';

  -- refusals: right, piece, unknown key
  begin perform ops_edit_piece(v_a, '{"size":"17"}', 'ZZ Manager'); assert false, 'manager edited';
  exception when raise_exception then assert sqlerrm = 'Your account cannot edit stock records.', sqlerrm; end;
  begin perform ops_edit_piece(gen_random_uuid(), '{"size":"17"}', 'ZZ Editor'); assert false, 'no piece';
  exception when raise_exception then assert sqlerrm = 'The piece was not found.', sqlerrm; end;
  begin perform ops_edit_piece(v_a, '{"size":"17","colour":"x"}', 'ZZ Editor'); assert false, 'unknown key';
  exception when raise_exception then assert sqlerrm = 'Unknown field: colour.', sqlerrm; end;
  -- nothing to change
  begin perform ops_edit_piece(v_a, '{}', 'ZZ Editor'); assert false, 'empty';
  exception when raise_exception then assert sqlerrm = 'Nothing to change.', sqlerrm; end;
  begin perform ops_edit_piece(v_a, '{"serial":"ZZ.EDT.0001","variant_id":"ZZ-EDT-A-WG","price_uzs":null,"size":" "}', 'ZZ Editor'); assert false, 'same values';
  exception when raise_exception then assert sqlerrm = 'Nothing to change.', sqlerrm; end;
  assert (select count(*) from ops_piece_changes where piece_id = v_a) = 0, 'refusals wrote nothing';

  -- serial
  res := ops_edit_piece(v_a, '{"serial":" ZZ.EDT.0009 "}', 'ZZ Editor');
  assert res = '{"changed":["serial"]}'::jsonb, res::text;
  assert (select serial = 'ZZ.EDT.0009' and not serial_pending from ops_pieces where piece_id = v_a), 'serial stored';
  assert (select count(*) from ops_piece_changes where piece_id = v_a) = 1
     and exists (select 1 from ops_piece_changes where piece_id = v_a and field = 'serial' and old_value = 'ZZ.EDT.0001'
                   and new_value = 'ZZ.EDT.0009' and source = 'manual' and actor = 'ZZ Editor'), 'serial change row';
  begin perform ops_edit_piece(v_a, '{"serial":"  zz.edt.0002 "}', 'ZZ Editor'); assert false, 'duplicate serial';
  exception when raise_exception then assert sqlerrm = 'serial already on file', sqlerrm; end;
  foreach k in array array['', '  ', 'T-000123', 't-000123'] loop
    begin perform ops_edit_piece(v_a, jsonb_build_object('serial', k), 'ZZ Editor'); assert false, 'serial needed for ' || k;
    exception when raise_exception then assert sqlerrm = 'serial needed', sqlerrm; end;
  end loop;
  begin perform ops_edit_piece(v_a, '{"serial":null}', 'ZZ Editor'); assert false, 'null serial';
  exception when raise_exception then assert sqlerrm = 'serial needed', sqlerrm; end;
  begin perform ops_edit_piece(v_p, '{"serial":"t-990001"}', 'ZZ Editor'); assert false, 'own temp serial';
  exception when raise_exception then assert sqlerrm = 'serial needed', sqlerrm; end;
  assert (select serial = 'T-990001' and serial_pending from ops_pieces where piece_id = v_p), 'pending piece untouched';
  -- a serial set on a serial_pending piece
  res := ops_edit_piece(v_p, '{"serial":"ZZ.EDT.0010"}', 'ZZ Editor');
  assert (select serial = 'ZZ.EDT.0010' and not serial_pending and temp_serial = 'T-990001' from ops_pieces where piece_id = v_p), 'pending serial set';
  -- a row waiting in the upload list for that serial is applied
  insert into ops_upload_pending(brand_key, serial_key, brand, serial, row, file_name, actor)
    values (ops_brand_key('Zz Edt'), 'ZZ.EDT.0011', 'Zz Edt', 'ZZ.EDT.0011',
      jsonb_build_object('row', 2, 'colibri', jsonb_build_object('Бренд', 'Zz Edt', 'Артикул', 'ZZ-EDT-A', 'Серийный номер', 'ZZ.EDT.0011', 'Страна', 'Италия'),
                         'extra', jsonb_build_object('supplier', 'ZZ Supplier', 'invoice_no', 'ZZ-INV-1')), 'zz.xlsx', 'ZZ Editor');
  perform ops_edit_piece(v_m, '{"serial":"ZZ.EDT.0011"}', 'ZZ Editor');
  assert not exists (select 1 from ops_upload_pending where serial_key = 'ZZ.EDT.0011'), 'the waiting row was applied';
  assert exists (select 1 from ops_piece_colibri where piece_id = v_m), 'and it landed on the piece';

  -- price
  res := ops_edit_piece(v_a, '{"price_uzs":1500000}', 'ZZ Editor');
  assert res = '{"changed":["price_uzs"]}'::jsonb and (select price_uzs = 1500000 from ops_pieces where piece_id = v_a), 'price stored';
  assert exists (select 1 from ops_piece_changes where piece_id = v_a and field = 'price' and old_value is null and new_value = '1500000' and source = 'manual'), 'price change row';
  res := ops_edit_piece(v_a, '{"price_uzs":"1600000"}', 'ZZ Editor');
  assert (select price_uzs = 1600000 from ops_pieces where piece_id = v_a), 'price as digits';
  foreach k in array array['-1', '1.5', '"abc"', '"1.5"', 'true', '[1]'] loop
    begin perform ops_edit_piece(v_a, jsonb_build_object('price_uzs', k::jsonb), 'ZZ Editor'); assert false, 'price ' || k;
    exception when raise_exception then assert sqlerrm = 'The price must be a whole number of soums.', k || ': ' || sqlerrm; end;
  end loop;
  perform ops_edit_piece(v_a, '{"price_uzs":null}', 'ZZ Editor');
  assert (select price_uzs is null from ops_pieces where piece_id = v_a), 'price cleared';
  assert exists (select 1 from ops_piece_changes where piece_id = v_a and field = 'price' and old_value = '1600000' and new_value is null), 'clear recorded';

  -- dates
  foreach k in array array['2026-02-31', '31.02.2026', 'abc'] loop
    begin perform ops_edit_piece(v_a, jsonb_build_object('shipped_on', k), 'ZZ Editor'); assert false, 'date ' || k;
    exception when raise_exception then assert sqlerrm = 'That is not a real date.', k || ': ' || sqlerrm; end;
    begin perform ops_edit_piece(v_a, jsonb_build_object('arrived_on', k), 'ZZ Editor'); assert false, 'date ' || k;
    exception when raise_exception then assert sqlerrm = 'That is not a real date.', k || ': ' || sqlerrm; end;
  end loop;
  begin perform ops_edit_piece(v_a, '{"arrived_on":20260101}', 'ZZ Editor'); assert false, 'numeric date';
  exception when raise_exception then assert sqlerrm = 'That is not a real date.', sqlerrm; end;
  res := ops_edit_piece(v_a, '{"shipped_on":"2026-02-27","arrived_on":"2026-03-02"}', 'ZZ Editor');
  assert res = '{"changed":["shipped_on","arrived_on"]}'::jsonb, res::text;
  assert (select shipped_on = date '2026-02-27' and arrived_on = date '2026-03-02' from ops_pieces where piece_id = v_a), 'dates stored';
  assert exists (select 1 from ops_piece_changes where piece_id = v_a and field = 'arrived_on' and new_value = '2026-03-02'), 'date change row';
  perform ops_edit_piece(v_a, '{"arrived_on":""}', 'ZZ Editor');
  assert (select arrived_on is null from ops_pieces where piece_id = v_a), 'date cleared';

  -- size, barcode, shipment
  res := ops_edit_piece(v_a, '{"size":" 17 ","barcode":" 4000000000017 ","shipment":" ZZ-SHIP-9 "}', 'ZZ Editor');
  assert res = '{"changed":["barcode","size","shipment"]}'::jsonb, res::text;
  assert (select size = '17' and barcode = '4000000000017' and shipment = 'ZZ-SHIP-9' from ops_pieces where piece_id = v_a), 'free text trimmed';
  perform ops_edit_piece(v_a, '{"size":"","barcode":null,"shipment":"  "}', 'ZZ Editor');
  assert (select size is null and barcode is null and shipment is null from ops_pieces where piece_id = v_a), 'free text cleared';

  -- two fields at once: two rows, one updated_at
  update ops_pieces set updated_at = now() - interval '1 day' where piece_id = v_o;
  perform ops_edit_piece(v_o, '{"size":"18","price_uzs":2000000}', 'ZZ Editor');
  assert (select count(*) from ops_piece_changes where piece_id = v_o) = 2, 'two change rows';
  assert (select updated_at >= now() - interval '1 minute' from ops_pieces where piece_id = v_o), 'updated_at touched';

  -- colour of the same design; the Catalogue follows
  select qty_stock into qwg from cat_variants where variant_id = 'ZZ-EDT-A-WG';
  select qty_stock into qyg from cat_variants where variant_id = 'ZZ-EDT-A-YG';
  perform ops_edit_piece(v_o, '{"variant_id":"ZZ-EDT-A-YG"}', 'ZZ Editor');
  assert (select variant_id = 'ZZ-EDT-A-YG' and model_id = 'ZZ-EDT-A' from ops_pieces where piece_id = v_o), 'colour moved';
  assert (select qty_stock from cat_variants where variant_id = 'ZZ-EDT-A-WG') = qwg - 1
     and (select qty_stock from cat_variants where variant_id = 'ZZ-EDT-A-YG') = qyg + 1, 'colour counts follow';
  assert exists (select 1 from ops_piece_changes where piece_id = v_o and field = 'colour' and old_value = 'ZZ-EDT-A-WG' and new_value = 'ZZ-EDT-A-YG'), 'colour change row';
  begin perform ops_edit_piece(v_o, '{"variant_id":"ZZ-EDT-B-WG"}', 'ZZ Editor'); assert false, 'colour of another design';
  exception when raise_exception then assert sqlerrm = 'That colour is not a colour of this design.', sqlerrm; end;
  begin perform ops_edit_piece(v_o, '{"variant_id":null}', 'ZZ Editor'); assert false, 'colour cleared';
  exception when raise_exception then assert sqlerrm = 'Choose the colour.', sqlerrm; end;

  -- design
  select qty_stock into qa from cat_models where model_id = 'ZZ-EDT-A';
  select qty_stock into qb from cat_models where model_id = 'ZZ-EDT-B';
  res := ops_edit_piece(v_o, '{"model_id":"ZZ-EDT-B","variant_id":"ZZ-EDT-B-WG"}', 'ZZ Editor');
  assert res = '{"changed":["variant_id","model_id"]}'::jsonb or res = '{"changed":["model_id","variant_id"]}'::jsonb, res::text;
  assert (select model_id = 'ZZ-EDT-B' and variant_id = 'ZZ-EDT-B-WG' and article = 'ZZ-EDT-B' from ops_pieces where piece_id = v_o), 'design moved';
  assert (select qty_stock = qa - 1 from cat_models where model_id = 'ZZ-EDT-A')
     and (select qty_stock = qb + 1 and in_stock from cat_models where model_id = 'ZZ-EDT-B'), 'design counts follow';
  assert exists (select 1 from ops_piece_changes where piece_id = v_o and field = 'design' and old_value = 'ZZ-EDT-A' and new_value = 'ZZ-EDT-B' and source = 'manual'), 'design change row';
  -- design without a colour: several colours -> choose; one colour -> that one
  begin perform ops_edit_piece(v_o, '{"model_id":"ZZ-EDT-A"}', 'ZZ Editor'); assert false, 'colour not chosen';
  exception when raise_exception then assert sqlerrm = 'Choose the colour.', sqlerrm; end;
  begin perform ops_edit_piece(v_o, '{"model_id":"ZZ-OTH-A"}', 'ZZ Editor'); assert false, 'other brand';
  exception when raise_exception then assert sqlerrm = 'That design belongs to another brand.', sqlerrm; end;
  begin perform ops_edit_piece(v_o, '{"model_id":"ZZ-EDT-A","variant_id":"ZZ-EDT-B-WG"}', 'ZZ Editor'); assert false, 'colour of the old design';
  exception when raise_exception then assert sqlerrm = 'That colour is not a colour of this design.', sqlerrm; end;
  begin perform ops_edit_piece(v_o, '{"model_id":"ZZ-NOPE"}', 'ZZ Editor'); assert false, 'no such design';
  exception when raise_exception then assert sqlerrm = 'That design was not found.', sqlerrm; end;
  begin perform ops_edit_piece(v_o, '{"model_id":null}', 'ZZ Editor'); assert false, 'design cleared';
  exception when raise_exception then assert sqlerrm = 'Choose the design.', sqlerrm; end;
  perform ops_edit_piece(v_o, '{"model_id":"ZZ-EDT-A","variant_id":"ZZ-EDT-A-YG"}', 'ZZ Editor');
  begin perform ops_edit_piece(v_u, '{"model_id":"ZZ-EDT-B"}', 'ZZ Editor'); assert false, 'same design';
  exception when raise_exception then assert sqlerrm = 'Nothing to change.', sqlerrm; end;
  res := ops_edit_piece(v_m, '{"model_id":"ZZ-EDT-B"}', 'ZZ Editor');
  assert (select model_id = 'ZZ-EDT-B' and variant_id = 'ZZ-EDT-B-WG' and article = 'ZZ-EDT-B' from ops_pieces where piece_id = v_m), 'the only colour of the design';

  -- a sold piece: only barcode, size and colour
  foreach k in array array['{"serial":"ZZ.EDT.0077"}', '{"price_uzs":1}', '{"model_id":"ZZ-EDT-B","variant_id":"ZZ-EDT-B-WG"}',
                           '{"shipment":"X"}', '{"shipped_on":"2026-01-01"}', '{"arrived_on":"2026-01-01"}'] loop
    begin perform ops_edit_piece(v_s, k::jsonb, 'ZZ Editor'); assert false, 'sold piece accepted ' || k;
    exception when raise_exception then assert sqlerrm = 'A sold piece: only barcode, size and colour can be corrected.', k || ': ' || sqlerrm; end;
  end loop;
  begin perform ops_edit_piece(v_s, '{"size":"17","price_uzs":1}', 'ZZ Editor'); assert false, 'mixed';
  exception when raise_exception then assert sqlerrm like 'A sold piece:%', sqlerrm; end;
  assert (select size = '16' from ops_pieces where piece_id = v_s), 'refusal changed nothing';
  res := ops_edit_piece(v_s, '{"barcode":"4000000000024","size":"17","variant_id":"ZZ-EDT-A-YG"}', 'ZZ Editor');
  assert res = '{"changed":["barcode","size","variant_id"]}'::jsonb, res::text;
  assert (select barcode = '4000000000024' and size = '17' and variant_id = 'ZZ-EDT-A-YG' and price_uzs = 900000 and state = 'sold' from ops_pieces where piece_id = v_s), 'sold piece corrected';

  -- the history in the piece sheet
  x := stk_piece_detail(v_o);
  assert jsonb_array_length(x->'changes') = 7, 'changes listed: ' || (x->'changes')::text;
  assert x->'changes'->0 ? 'at' and x->'changes'->0 ? 'field' and x->'changes'->0 ? 'old_value' and x->'changes'->0 ? 'new_value'
     and x->'changes'->0 ? 'source' and x->'changes'->0 ? 'actor', 'change keys';
  update ops_piece_changes set at = now() - interval '1 hour' where piece_id = v_o;
  perform ops_edit_piece(v_o, '{"size":"19"}', 'ZZ Editor');
  x := stk_piece_detail(v_o);
  assert x->'changes'->0->>'field' = 'size' and x->'changes'->0->>'new_value' = '19' and x->'changes'->0->>'source' = 'manual'
     and x->'changes'->0->>'actor' = 'ZZ Editor', 'the latest change first: ' || (x->'changes'->0)::text;
  assert stk_piece_detail(v_u)->'changes' = '[]'::jsonb, 'no changes: an empty list';

  -- options for the editor
  x := stk_edit_options(v_u, 'EDT-A');
  assert x->'colours' = '[{"variant_id":"ZZ-EDT-B-WG","colour_code":"WG","colour_name_en":"White gold"}]'::jsonb, 'colours of the piece design: ' || (x->'colours')::text;
  assert exists (select 1 from jsonb_array_elements(x->'designs') d where d->>'model_id' = 'ZZ-EDT-A' and d->>'article' = 'ZZ-EDT-A'
                   and d->>'model_name' = 'Zz Edt ring' and d->>'collection' = 'Zz line'), 'designs match the article';
  x := stk_edit_options(v_u, 'EDT-B');
  assert exists (select 1 from jsonb_array_elements(x->'designs') d where d->>'model_id' = 'ZZ-EDT-B')
     and not exists (select 1 from jsonb_array_elements(x->'designs') d where d->>'model_id' = 'ZZ-OTH-A'), 'designs of EDT-B only';
  assert not exists (select 1 from jsonb_array_elements(stk_edit_options(v_u, 'ZZ')->'designs') d where d->>'model_id' = 'ZZ-OTH-A'), 'never another brand';
  assert exists (select 1 from jsonb_array_elements(stk_edit_options(v_u, 'band')->'designs') d where d->>'model_id' = 'ZZ-EDT-B'), 'matches the name, any case';
  assert stk_edit_options(v_u, 'E')->'designs' = '[]'::jsonb and stk_edit_options(v_u, null)->'designs' = '[]'::jsonb
     and stk_edit_options(v_u, '  ')->'designs' = '[]'::jsonb, 'short or no text: no designs';
  assert jsonb_array_length(stk_edit_options(v_u, '%%')->'designs') = 0, 'percent is not a wildcard';
  x := stk_edit_options(v_a, null);
  assert jsonb_array_length(x->'colours') = 2 and x->'colours'->0->>'variant_id' = 'ZZ-EDT-A-WG', 'both colours of ZZ-EDT-A: ' || (x->'colours')::text;

  -- the Catalogue is kept by the statement triggers
  assert (select qty_stock = (select count(*) from ops_pieces where model_id = 'ZZ-EDT-B' and state = 'in_stock') from cat_models where model_id = 'ZZ-EDT-B'), 'B counts';
  assert (select qty_stock = (select count(*) from ops_pieces where variant_id = 'ZZ-EDT-A-YG' and state = 'in_stock') from cat_variants where variant_id = 'ZZ-EDT-A-YG'), 'YG counts';
end $$;
select 'edt_t2_fields ok' as result;
rollback;

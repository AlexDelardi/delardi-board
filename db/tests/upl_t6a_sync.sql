-- Stock upload, release 1, final fixes (1): the Colibri sync and the pieces the upload created.
--   1a a serial Colibri brings in stock for the first time completes a serial-less piece in transit of the same brand,
--      colour and size (the oldest first) instead of a second piece being created;
--   1b a piece the upload created that Colibri has never listed raises no review (missing, dropped, overdue);
--   1c a piece with its serial that Colibri now has in stock gets its arrival date.
--   2  a serial-less piece completed by the sync still counts when the same file is loaded again.
-- Invented fixtures (brand "Zz Fx", references ZZ-FX-*, serials ZZ.FX.*, shipments ZZ-SHIP-F*). Rolled back.
begin;
do $$
declare res jsonb; n int; f jsonb; v_run bigint; v_a uuid; v_b uuid; v_c uuid; v_old uuid; v_new uuid; v_tmp text; v_today date := (now() at time zone 'Asia/Tashkent')::date;
  rw constant jsonb := '{"Бренд":"Zz Fx","Артикул":"ZZ-FX-A","Размер":"17","Код цвета":"WG"}'::jsonb;
  tr jsonb := jsonb_build_object('status', 'В пути', 'shipment', 'ZZ-SHIP-F1', 'shipped_on', to_char(current_date - 90, 'YYYY-MM-DD'));
begin
  insert into cat_models(model_id, article, brand, category, retail_category, in_stock, model_name) values
    ('ZZ-FX-A', 'ZZ-FX-A', 'Zz Fx', 'jewellery', 'ring', false, 'Zz Fx ring'),
    ('ZZ-FX-B', 'ZZ-FX-B', 'Zz Fx', 'jewellery', 'ring', false, 'Zz Fx band');
  insert into cat_variants(variant_id, model_id, colour_code, in_stock, sort_order) values
    ('ZZ-FX-A-WG', 'ZZ-FX-A', 'WG', false, 1), ('ZZ-FX-B-WG', 'ZZ-FX-B', 'WG', false, 1);

  -- the upload: one row in transit without a serial, one in transit with a serial (both shipped 90 days ago),
  -- one in stock with a serial
  f := jsonb_build_object('file_name', 'upl t6a.xlsx', 'rows', jsonb_build_array(
    jsonb_build_object('row', 2, 'colibri', rw, 'extra', tr),
    jsonb_build_object('row', 3, 'colibri', rw || '{"Серийный номер":"ZZ.FX.0002"}'::jsonb, 'extra', tr),
    jsonb_build_object('row', 4, 'colibri', rw || '{"Серийный номер":"ZZ.FX.0003"}'::jsonb, 'extra', '{}'::jsonb)));
  res := stk_import(f, 'Alex', true);
  assert (res->'summary'->>'create')::int = 3, format('setup: %s', res->'summary');
  select piece_id, serial into v_a, v_tmp from ops_pieces where brand = 'Zz Fx' and serial_pending;
  select piece_id into v_b from ops_pieces where serial = 'ZZ.FX.0002';
  select piece_id into v_c from ops_pieces where serial = 'ZZ.FX.0003';
  assert (select count(*) from ops_pieces where brand = 'Zz Fx' and from_upload) = 3, 'every piece the upload creates is marked';
  assert (select temp_serial = v_tmp and v_tmp ~ '^T-\d{6}$' from ops_pieces where piece_id = v_a), 'the temporary number is kept';
  assert (select temp_serial is null from ops_pieces where piece_id = v_b), 'a piece with its serial has no temporary number';

  -- a sync in which Colibri knows nothing about any of them: all stay as they are, no review
  insert into cat_import_runs(source_file, notes) values ('upl t6a 1', 'test') returning id into v_run;
  res := ops_sync_pieces(v_run);
  assert (select count(*) from ops_pieces where brand = 'Zz Fx') = 3, format('no piece created: %s', res);
  assert (select state from ops_pieces where piece_id = v_a) = 'in_transit' and (select state from ops_pieces where piece_id = v_b) = 'in_transit'
     and (select state from ops_pieces where piece_id = v_c) = 'in_stock', 'states unchanged';
  assert not exists (select 1 from ops_review r join ops_pieces o using (piece_id) where o.brand = 'Zz Fx'),
         format('no review: %s', (select jsonb_agg(r.kind) from ops_review r join ops_pieces o using (piece_id) where o.brand = 'Zz Fx'));

  -- Colibri brings the real serial of the first and the serial of the second, in stock
  insert into cat_import_runs(source_file, notes) values ('upl t6a 2', 'test') returning id into v_run;
  insert into cat_pieces(serial, variant_id, size, price_uzs, import_run) values
    ('ZZ.FX.0001', 'ZZ-FX-A-WG', '17', 1000, v_run), ('ZZ.FX.0002', 'ZZ-FX-A-WG', '17', 1000, v_run);
  res := ops_sync_pieces(v_run);
  assert (select count(*) from ops_pieces where brand = 'Zz Fx') = 3, format('exactly the pieces we had: %s',
         (select jsonb_agg(jsonb_build_object('serial', serial, 'state', state)) from ops_pieces where brand = 'Zz Fx'));
  assert (select serial = 'ZZ.FX.0001' and not serial_pending and temp_serial = v_tmp and state = 'in_stock' and arrived_on = v_today
                 and price_uzs = 1000 and last_seen_run = v_run from ops_pieces where piece_id = v_a),
         format('the serial-less piece is completed: %s', (select to_jsonb(o) from ops_pieces o where piece_id = v_a));
  assert (select state = 'in_stock' and arrived_on = v_today from ops_pieces where piece_id = v_b), 'the piece with its serial arrives, with its date';
  assert (select count(*) from ops_piece_events where piece_id = v_a and from_state = 'in_transit' and to_state = 'in_stock'
            and reason = 'arrived' and ref_kind = 'cat_run' and ref_id = v_run::text) = 1, 'its arrival is in its history';
  assert exists (select 1 from ops_piece_changes where piece_id = v_a and field = 'serial' and old_value = v_tmp and new_value = 'ZZ.FX.0001'),
         'the serial change is recorded';
  assert not exists (select 1 from ops_review r where r.piece_id in (v_a, v_b, v_c) and r.status = 'open'), 'no open review';
  assert not exists (select 1 from ops_colibri_diffs d where d.piece_id in (v_a, v_b) and d.status = 'open'), 'no difference to review';
  assert (res->>'arrived')::int = 2, format('sync answer: %s', res);

  -- 2: the same file again creates nothing (the completed piece still counts)
  res := stk_import(f, 'Alex', false);
  assert (res->'summary'->>'create')::int = 0, format('reload after the sync: %s', res->'summary');

  -- the same sync again changes nothing
  res := ops_sync_pieces(v_run);
  assert (select count(*) from ops_pieces where brand = 'Zz Fx') = 3 and (res->>'arrived')::int = 0, format('second sync: %s', res);

  -- 1a: two serial-less pieces of one group: the oldest takes the serial; another size or colour is not touched
  res := stk_import(jsonb_build_object('file_name', 'upl t6a b.xlsx', 'rows', jsonb_build_array(
    jsonb_build_object('row', 2, 'colibri', '{"Бренд":"Zz Fx","Артикул":"ZZ-FX-B"}'::jsonb, 'extra', '{"status":"В пути","shipment":"ZZ-SHIP-F2"}'::jsonb),
    jsonb_build_object('row', 3, 'colibri', '{"Бренд":"Zz Fx","Артикул":"ZZ-FX-B"}'::jsonb, 'extra', '{"status":"В пути","shipment":"ZZ-SHIP-F2"}'::jsonb),
    jsonb_build_object('row', 4, 'colibri', '{"Бренд":"Zz Fx","Артикул":"ZZ-FX-B","Размер":"18"}'::jsonb, 'extra', '{"status":"В пути","shipment":"ZZ-SHIP-F2"}'::jsonb))), 'Alex', true);
  assert (res->'summary'->>'create')::int = 3, format('setup b: %s', res->'summary');
  select piece_id into v_new from ops_pieces where shipment = 'ZZ-SHIP-F2' and size is null order by piece_id limit 1;
  update ops_pieces set created_at = created_at - interval '1 day'
   where piece_id = (select piece_id from ops_pieces where shipment = 'ZZ-SHIP-F2' and size is null and piece_id <> v_new)
  returning piece_id into v_old;
  insert into cat_import_runs(source_file, notes) values ('upl t6a 3', 'test') returning id into v_run;
  delete from cat_pieces where serial in ('ZZ.FX.0001', 'ZZ.FX.0002');   -- Colibri no longer lists them
  insert into cat_pieces(serial, variant_id, size, price_uzs, import_run) values ('ZZ.FX.0011', 'ZZ-FX-B-WG', null, 900, v_run);
  res := ops_sync_pieces(v_run);
  assert (select serial = 'ZZ.FX.0011' and state = 'in_stock' from ops_pieces where piece_id = v_old), 'the oldest takes the serial';
  assert (select serial_pending and state = 'in_transit' from ops_pieces where piece_id = v_new), 'the other waits';
  assert (select serial_pending and state = 'in_transit' from ops_pieces where shipment = 'ZZ-SHIP-F2' and size = '18'), 'another size is not touched';
  assert (select count(*) from ops_pieces where brand = 'Zz Fx') = 6, 'no piece created';
  assert not exists (select 1 from ops_review r join ops_pieces o using (piece_id) where o.shipment = 'ZZ-SHIP-F2'), 'no review for the new shipment';
  -- the pieces of the first run are gone from this load: Colibri listed them, so the usual review is raised for them
  assert (select count(*) from ops_review where piece_id in (v_a, v_b) and kind = 'missing_from_export' and status = 'open') = 2,
         'a piece Colibri has listed is reviewed when it goes missing, as before';
  assert not exists (select 1 from ops_review where piece_id = v_c), 'the upload piece Colibri never listed is not';

  -- a piece of the register (not from an upload) in transit and not in the list: reviewed, as before
  insert into ops_pieces(store_id, brand, serial, model_id, variant_id, state) values (1, 'Zz Fx', 'ZZ.FX.0099', 'ZZ-FX-A', 'ZZ-FX-A-WG', 'in_transit')
  returning piece_id into v_new;
  res := ops_sync_pieces(v_run);
  assert exists (select 1 from ops_review where piece_id = v_new and kind = 'dropped_from_incoming' and status = 'open'), 'a register piece is still reviewed';

  -- Colibri writes the size with a stray space: it is still the same size, and the waiting piece takes the serial
  insert into cat_pieces(serial, variant_id, size, price_uzs, import_run) values ('ZZ.FX.0018', 'ZZ-FX-B-WG', '18 ', 900, v_run);
  res := ops_sync_pieces(v_run);
  assert (select serial = 'ZZ.FX.0018' and state = 'in_stock' and not serial_pending from ops_pieces where shipment = 'ZZ-SHIP-F2' and size = '18'),
         'a size written with a stray space still completes the waiting piece';
  assert (select count(*) from ops_pieces where serial = 'ZZ.FX.0018') = 1, 'and no second piece is created';

  -- a serial that comes through the in-transit list completes a waiting piece too: it takes the serial and stays in
  -- transit; when Colibri then has it in stock it arrives, and there is never a second piece
  res := stk_import(jsonb_build_object('file_name', 'upl t6a inc.xlsx', 'rows', jsonb_build_array(
    jsonb_build_object('row', 2, 'colibri', '{"Бренд":"Zz Fx","Артикул":"ZZ-FX-A","Размер":"21"}'::jsonb,
                       'extra', '{"status":"В пути","shipment":"ZZ-SHIP-F9"}'::jsonb))), 'Alex', true);
  select piece_id into v_new from ops_pieces where shipment = 'ZZ-SHIP-F9';
  n := (select count(*) from ops_pieces where brand = 'Zz Fx');
  insert into cat_incoming(serial, variant_id, model_id, size, source) values ('ZZ.FX.0021', 'ZZ-FX-A-WG', 'ZZ-FX-A', '21', 'test');
  res := ops_sync_pieces(v_run);
  assert (select serial = 'ZZ.FX.0021' and not serial_pending and state = 'in_transit' and arrived_on is null from ops_pieces where piece_id = v_new),
         format('the in-transit list completes the serial: %s', (select to_jsonb(o) from ops_pieces o where piece_id = v_new));
  assert (select count(*) from ops_pieces where brand = 'Zz Fx') = n, 'no second piece in transit';
  delete from cat_incoming where serial = 'ZZ.FX.0021';
  insert into cat_pieces(serial, variant_id, size, price_uzs, import_run) values ('ZZ.FX.0021', 'ZZ-FX-A-WG', '21', 900, v_run);
  res := ops_sync_pieces(v_run);
  assert (select state = 'in_stock' and arrived_on is not null from ops_pieces where piece_id = v_new), 'and it arrives when Colibri has it in stock';
  assert (select count(*) from ops_pieces where brand = 'Zz Fx') = n, 'still no second piece';
end $$;
select 'upl_t6a ok' as result;
rollback;

-- Stock editor mode, review fixes (F1, F3): a serial corrected by hand stays one piece through the next Colibri loads,
-- and a load does not overwrite a shipped date we hold.
--   F1 ops_pieces.colibri_serial keeps the serial Colibri knows a piece by; ops_sync_pieces reads a loaded row of that
--      serial as the piece's own serial (seen, nothing created, no review, never handed to a serial-less piece).
--   F3 the load fills shipped_on only when ours is empty.
-- Invented fixtures (brand "Zz Rvw", design ZZ-RVW-A, serials ZZ.S*, ZZ.T*, ZZ.D*, ZZ.X*). Rolled back.
begin;
do $$
declare v_run bigint; v_a uuid; v_t uuid; v_p uuid; v_n uuid; v_s uuid; v_d uuid; v_h uuid; res jsonb;
  v_day date := (now() at time zone 'Asia/Tashkent')::date;
begin
  insert into cat_models(model_id, article, brand, category, retail_category, in_stock, model_name)
    values ('ZZ-RVW-A', 'ZZ-RVW-A', 'Zz Rvw', 'jewellery', 'ring', false, 'Zz Rvw ring');
  insert into cat_variants(variant_id, model_id, colour_code, in_stock, sort_order) values ('ZZ-RVW-A-WG', 'ZZ-RVW-A', 'WG', false, 1);
  insert into board_users(name, signin_hash, can_manage_stock, can_edit_stock) values ('ZZ Rvw Editor', 'not-a-real-hash-edt-51', true, true);

  -- the column
  assert exists (select 1 from information_schema.columns where table_name = 'ops_pieces' and column_name = 'colibri_serial'),
         'ops_pieces.colibri_serial exists';

  -- F1 reproduction: Colibri lists ZZ.S1 in stock → load → the serial is corrected to ZZ.S2 → load again
  insert into cat_import_runs(source_file, notes) values ('edt t5a 1', 'test') returning id into v_run;
  insert into cat_pieces(serial, variant_id, size, price_uzs, import_run) values ('ZZ.S1', 'ZZ-RVW-A-WG', '17', 1000, v_run);
  res := ops_sync_pieces(v_run);
  select piece_id into v_a from ops_pieces where brand = 'Zz Rvw' and serial = 'ZZ.S1';
  assert v_a is not null and (select last_seen_run from ops_pieces where piece_id = v_a) = v_run, 'setup: the load creates the piece';
  -- a serial-less piece in transit of the same colour and size waits for its serial
  insert into ops_pieces(store_id, brand, serial, article, model_id, variant_id, size, state, serial_pending, temp_serial, from_upload)
    values (1, 'Zz Rvw', 'T-995101', 'ZZ-RVW-A', 'ZZ-RVW-A', 'ZZ-RVW-A-WG', '17', 'in_transit', true, 'T-995101', true) returning piece_id into v_p;

  perform ops_edit_piece(v_a, '{"serial":"ZZ.S2"}', 'ZZ Rvw Editor');
  assert (select serial = 'ZZ.S2' and colibri_serial = 'ZZ.S1' from ops_pieces where piece_id = v_a),
         format('the old serial is kept as the Colibri serial: %s', (select to_jsonb(o) from ops_pieces o where piece_id = v_a));

  insert into cat_import_runs(source_file, notes) values ('edt t5a 2', 'test') returning id into v_run;
  update cat_pieces set import_run = v_run where serial = 'ZZ.S1';
  res := ops_sync_pieces(v_run);
  assert (select count(*) from ops_pieces where brand = 'Zz Rvw' and state = 'in_stock') = 1,
         format('one piece in stock: %s', (select jsonb_agg(jsonb_build_object('serial', serial, 'state', state)) from ops_pieces where brand = 'Zz Rvw'));
  assert not exists (select 1 from ops_pieces where brand = 'Zz Rvw' and upper(serial) = 'ZZ.S1'), 'no piece carries the old serial';
  assert (select serial = 'ZZ.S2' and state = 'in_stock' and last_seen_run = v_run from ops_pieces where piece_id = v_a),
         format('the corrected piece is seen: %s', (select to_jsonb(o) from ops_pieces o where piece_id = v_a));
  assert not exists (select 1 from ops_review where piece_id = v_a and status = 'open'), 'no open review on it';
  assert (select serial_pending and serial = 'T-995101' and state = 'in_transit' from ops_pieces where piece_id = v_p),
         'the serial-less piece of the same colour and size is not completed with the old serial';
  assert (select qty_stock from cat_variants where variant_id = 'ZZ-RVW-A-WG') = 1, 'the catalogue counts one';
  assert (select qty_stock from cat_models where model_id = 'ZZ-RVW-A') = 1, 'the catalogue design counts one';

  -- edited twice: the Colibri serial stays the first one; the next load still sees the piece
  perform ops_edit_piece(v_a, '{"serial":"ZZ.S3"}', 'ZZ Rvw Editor');
  assert (select colibri_serial from ops_pieces where piece_id = v_a) = 'ZZ.S1', 'S1 → S2 → S3 keeps S1';
  res := ops_sync_pieces(v_run);
  assert (select count(*) from ops_pieces where brand = 'Zz Rvw' and state = 'in_stock') = 1
     and (select serial from ops_pieces where piece_id = v_a) = 'ZZ.S3', 'still one piece after the second correction';
  -- back to the Colibri serial (other case, spaces): the alias is cleared
  perform ops_edit_piece(v_a, '{"serial":" zz.s1 "}', 'ZZ Rvw Editor');
  assert (select colibri_serial is null from ops_pieces where piece_id = v_a), 'editing back to the Colibri serial clears it';
  res := ops_sync_pieces(v_run);
  assert (select count(*) from ops_pieces where brand = 'Zz Rvw' and state = 'in_stock') = 1, 'and the load still sees one piece';

  -- a piece in transit listed in the incoming list
  insert into cat_incoming(serial, variant_id, model_id, size, source, shipped_on) values ('ZZ.T1', 'ZZ-RVW-A-WG', 'ZZ-RVW-A', '18', 'test', v_day - 10);
  res := ops_sync_pieces(v_run);
  select piece_id into v_t from ops_pieces where brand = 'Zz Rvw' and serial = 'ZZ.T1';
  assert (select state = 'in_transit' and last_seen_run = v_run from ops_pieces where piece_id = v_t), 'setup: the incoming list creates it';
  perform ops_edit_piece(v_t, '{"serial":"ZZ.T2"}', 'ZZ Rvw Editor');
  insert into cat_import_runs(source_file, notes) values ('edt t5a 3', 'test') returning id into v_run;
  update cat_pieces set import_run = v_run;
  res := ops_sync_pieces(v_run);
  assert (select count(*) from ops_pieces where brand = 'Zz Rvw' and state = 'in_transit' and not serial_pending) = 1,
         format('one piece in transit: %s', (select jsonb_agg(jsonb_build_object('serial', serial, 'state', state)) from ops_pieces where brand = 'Zz Rvw'));
  assert (select serial = 'ZZ.T2' and state = 'in_transit' and last_seen_run = v_run from ops_pieces where piece_id = v_t), 'the piece in transit is seen';
  assert not exists (select 1 from ops_review where piece_id = v_t and status = 'open'), 'no review on the piece in transit';
  assert (select qty_transit from cat_variants where variant_id = 'ZZ-RVW-A-WG') = 2, 'the catalogue counts it once in transit (with the serial-less piece)';
  -- when it arrives under its old serial, it is the same piece that arrives
  delete from cat_incoming where serial = 'ZZ.T1';
  insert into cat_pieces(serial, variant_id, size, price_uzs, import_run) values ('ZZ.T1', 'ZZ-RVW-A-WG', '18', 1200, v_run);
  res := ops_sync_pieces(v_run);
  assert (select serial = 'ZZ.T2' and state = 'in_stock' and arrived_on = v_day from ops_pieces where piece_id = v_t),
         format('it arrives as itself: %s', (select to_jsonb(o) from ops_pieces o where piece_id = v_t));
  assert not exists (select 1 from ops_pieces where brand = 'Zz Rvw' and upper(serial) = 'ZZ.T1'), 'no second piece on arrival';

  -- a piece Colibri has never listed gets no alias
  insert into ops_pieces(store_id, brand, serial, article, model_id, variant_id, size, state)
    values (1, 'Zz Rvw', 'ZZ.N1', 'ZZ-RVW-A', 'ZZ-RVW-A', 'ZZ-RVW-A-WG', '17', 'in_stock') returning piece_id into v_n;
  perform ops_edit_piece(v_n, '{"serial":"ZZ.N2"}', 'ZZ Rvw Editor');
  assert (select colibri_serial is null from ops_pieces where piece_id = v_n), 'a piece never seen by Colibri gets no alias';

  -- a sold piece corrected by hand: the row Colibri still lists under the old serial is read under the corrected one,
  -- so the sync's own rules for a sold piece's serial apply (here: a new piece under the corrected serial, counted as
  -- a reused serial), never a silent piece under the old serial
  insert into ops_pieces(store_id, brand, serial, article, model_id, variant_id, size, state, colibri_serial, last_seen_run)
    values (1, 'Zz Rvw', 'ZZ.X2', 'ZZ-RVW-A', 'ZZ-RVW-A', 'ZZ-RVW-A-WG', '17', 'sold', 'ZZ.X1', v_run) returning piece_id into v_s;
  insert into cat_pieces(serial, variant_id, size, price_uzs, import_run) values ('ZZ.X1', 'ZZ-RVW-A-WG', '17', 1000, v_run);
  res := ops_sync_pieces(v_run);
  assert (select serial = 'ZZ.X2' and state = 'sold' from ops_pieces where piece_id = v_s), 'the sold piece is not touched';
  assert (select count(*) from ops_pieces where brand = 'Zz Rvw' and serial = 'ZZ.X1') = 0, 'nothing is created under the old serial';
  assert (select count(*) from ops_pieces where brand = 'Zz Rvw' and serial = 'ZZ.X2' and state = 'in_stock') = 1, 'the reused serial is the corrected one';

  -- both the old and the corrected serial in the load: the aliased row is dropped, never a second piece
  insert into cat_pieces(serial, variant_id, size, price_uzs, import_run) values ('ZZ.D1', 'ZZ-RVW-A-WG', '19', 1000, v_run);
  res := ops_sync_pieces(v_run);
  select piece_id into v_d from ops_pieces where brand = 'Zz Rvw' and serial = 'ZZ.D1';
  perform ops_edit_piece(v_d, '{"serial":"ZZ.D2"}', 'ZZ Rvw Editor');
  insert into cat_pieces(serial, variant_id, size, price_uzs, import_run) values ('ZZ.D2', 'ZZ-RVW-A-WG', '19', 1000, v_run);
  insert into cat_import_runs(source_file, notes) values ('edt t5a 4', 'test') returning id into v_run;
  update cat_pieces set import_run = v_run;
  res := ops_sync_pieces(v_run);
  assert (select count(*) from ops_pieces where brand = 'Zz Rvw' and upper(serial) in ('ZZ.D1', 'ZZ.D2')) = 1,
         format('one piece for D1 and D2: %s', res);
  assert (select serial = 'ZZ.D2' and last_seen_run = v_run from ops_pieces where piece_id = v_d), 'the corrected piece is seen';

  -- F3: a shipped date corrected by hand survives the next load; an empty one is filled by the load
  insert into cat_incoming(serial, variant_id, model_id, size, source, shipped_on) values ('ZZ.H1', 'ZZ-RVW-A-WG', 'ZZ-RVW-A', '20', 'test', v_day - 20);
  res := ops_sync_pieces(v_run);
  select piece_id into v_h from ops_pieces where brand = 'Zz Rvw' and serial = 'ZZ.H1';
  assert (select shipped_on from ops_pieces where piece_id = v_h) = v_day - 20, 'setup: the load brings the shipped date';
  perform ops_edit_piece(v_h, jsonb_build_object('shipped_on', to_char(v_day - 5, 'YYYY-MM-DD')), 'ZZ Rvw Editor');
  res := ops_sync_pieces(v_run);
  assert (select shipped_on from ops_pieces where piece_id = v_h) = v_day - 5,
         format('the hand-corrected shipped date survives the load: %s', (select shipped_on from ops_pieces where piece_id = v_h));
  perform ops_edit_piece(v_h, '{"shipped_on":null}', 'ZZ Rvw Editor');
  res := ops_sync_pieces(v_run);
  assert (select shipped_on from ops_pieces where piece_id = v_h) = v_day - 20, 'an empty shipped date is filled by the load';
end $$;
select 'edt_t5a_colibri_serial ok' as result;
rollback;

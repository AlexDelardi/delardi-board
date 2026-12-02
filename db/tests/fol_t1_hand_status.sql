-- Editor follow-ups, decisions 1 and 2: a status set by hand wins over the Colibri load, and a hand status change
-- closes the reviews it answers. Invented fixtures (brand "Zz Fol", design ZZ-FOL-A, serials ZZ.H*, ZZ.R*). Rolled back.
begin;
do $$
declare v_run bigint; res jsonb; v_a uuid; v_b uuid; v_c uuid; v_d uuid; v_e uuid; v_live uuid; v_r1 uuid; v_r2 uuid; v_r3 uuid;
  v_rev bigint; v_cnt int;
begin
  insert into cat_models(model_id, article, brand, category, retail_category, in_stock, model_name)
    values ('ZZ-FOL-A', 'ZZ-FOL-A', 'Zz Fol', 'jewellery', 'ring', false, 'Zz Fol ring');
  insert into cat_variants(variant_id, model_id, colour_code, in_stock, sort_order) values ('ZZ-FOL-A-WG', 'ZZ-FOL-A', 'WG', false, 1);
  insert into board_users(name, signin_hash, can_manage_stock, can_edit_stock) values ('ZZ Editor', 'not-a-real-hash-fol-1', true, true);

  assert ops_state_by_hand('00000000-0000-0000-0000-000000000000'::uuid) is not true, 'no piece, not by hand';

  -- H1 in stock, set In transit by hand, the load lists it in stock
  insert into ops_pieces(store_id, brand, serial, article, model_id, variant_id, size, state)
    values (1, 'Zz Fol', 'ZZ.H1', 'ZZ-FOL-A', 'ZZ-FOL-A', 'ZZ-FOL-A-WG', '17', 'in_stock') returning piece_id into v_a;
  perform ops_edit_state(v_a, 'in_transit', 'ZZ Editor', 'zz on its way back');
  assert ops_state_by_hand(v_a), 'H1 the piece is by hand';
  insert into cat_import_runs(source_file, notes) values ('fol t1 1', 'test') returning id into v_run;
  insert into cat_pieces(serial, variant_id, size, price_uzs, import_run) values ('ZZ.H1', 'ZZ-FOL-A-WG', '17', 1000, v_run);
  res := ops_sync_pieces(v_run);
  assert (select state from ops_pieces where piece_id = v_a) = 'in_transit', format('H1 stays in transit: %s', res);
  assert (select count(*) from ops_pieces where brand = 'Zz Fol' and upper(serial) = 'ZZ.H1') = 1, 'H1 no new piece';
  assert (res->>'kept_by_hand')::int = 1, format('H1 kept_by_hand = 1: %s', res);
  assert (res->>'arrived')::int = 0, format('H1 nothing arrived: %s', res);
  assert (select last_seen_run from ops_pieces where piece_id = v_a) = v_run, 'H1 seen in the run';

  -- H2 arrives through the button: the next load treats it as any piece; an upload-made piece in transit arrives as today
  perform ops_arrive_piece(v_a, 'ZZ Editor', null, null, 'test');
  assert not ops_state_by_hand(v_a), 'H2 arrived: not by hand any more';
  assert (select state from ops_pieces where piece_id = v_a) = 'in_stock', 'H2 in stock';
  insert into ops_pieces(store_id, brand, serial, article, model_id, variant_id, size, state, from_upload)
    values (1, 'Zz Fol', 'ZZ.H2', 'ZZ-FOL-A', 'ZZ-FOL-A', 'ZZ-FOL-A-WG', '18', 'in_transit', true) returning piece_id into v_b;
  insert into cat_pieces(serial, variant_id, size, price_uzs, import_run) values ('ZZ.H2', 'ZZ-FOL-A-WG', '18', 1100, v_run);
  insert into cat_import_runs(source_file, notes) values ('fol t1 2', 'test') returning id into v_run;
  res := ops_sync_pieces(v_run);
  assert (select state from ops_pieces where piece_id = v_b) = 'in_stock', format('H2 the upload piece arrives: %s', res);
  assert (res->>'arrived')::int = 1 and not (res ? 'kept_by_hand'), format('H2 arrived 1, nothing kept: %s', res);

  -- H2b the hand-set piece back in transit by a non-manual route: no state-move function leads from in stock to
  -- in transit (ops_move_state does not allow it), so the fixture writes the state and a 'shipped' event directly.
  -- The latest event is no longer manual, so a load listing it in stock makes it arrive like any piece.
  update ops_pieces set state = 'in_transit', state_since = now() where piece_id = v_a;
  insert into ops_piece_events(piece_id, from_state, to_state, reason, ref_kind, actor, note)
    values (v_a, 'in_stock', 'in_transit', 'shipped', 'manual', 'ZZ Editor', 'zz fixture: back in transit, not by hand');
  assert not ops_state_by_hand(v_a), 'H2b in transit, not by hand';
  insert into cat_import_runs(source_file, notes) values ('fol t1 2b', 'test') returning id into v_run;
  res := ops_sync_pieces(v_run);
  assert (select state from ops_pieces where piece_id = v_a) = 'in_stock', format('H2b the earlier hand piece arrives: %s', res);
  assert (res->>'arrived')::int >= 1 and not (res ? 'kept_by_hand'), format('H2b counted in arrived, not in kept_by_hand: %s', res);

  -- H3 Not received by hand, the load lists its serial
  insert into ops_pieces(store_id, brand, serial, article, model_id, variant_id, size, state)
    values (1, 'Zz Fol', 'ZZ.H3', 'ZZ-FOL-A', 'ZZ-FOL-A', 'ZZ-FOL-A-WG', '19', 'in_transit') returning piece_id into v_c;
  perform ops_edit_state(v_c, 'not_received', 'ZZ Editor', 'zz never came');
  insert into cat_pieces(serial, variant_id, size, price_uzs, import_run) values ('ZZ.H3', 'ZZ-FOL-A-WG', '19', 1200, v_run);
  insert into cat_import_runs(source_file, notes) values ('fol t1 3', 'test') returning id into v_run;
  res := ops_sync_pieces(v_run);
  assert (select count(*) from ops_pieces where brand = 'Zz Fol' and upper(serial) = 'ZZ.H3') = 1, format('H3 no new piece: %s', res);
  assert (select state from ops_pieces where piece_id = v_c) = 'not_received', 'H3 stays not received';
  assert not exists (select 1 from ops_review where kind = 'serial_reused' and piece_id in (select piece_id from ops_pieces where upper(serial) = 'ZZ.H3')), 'H3 no serial_reused review';
  assert (res->>'kept_by_hand')::int = 1, format('H3 kept_by_hand counts it: %s', res);

  -- H4 Not received by answering a review: created again with a serial_reused review
  insert into ops_pieces(store_id, brand, serial, article, model_id, variant_id, size, state)
    values (1, 'Zz Fol', 'ZZ.H4', 'ZZ-FOL-A', 'ZZ-FOL-A', 'ZZ-FOL-A-WG', '20', 'in_transit') returning piece_id into v_d;
  insert into ops_review(piece_id, kind, raised_run) values (v_d, 'overdue_in_transit', v_run) returning review_id into v_rev;
  perform ops_resolve_review(v_rev, 'not_delivered', 'ZZ Editor', 'zz gone');
  assert (select state from ops_pieces where piece_id = v_d) = 'not_received', 'H4 not received through the review';
  assert not ops_state_by_hand(v_d), 'H4 not by hand';
  insert into cat_pieces(serial, variant_id, size, price_uzs, import_run) values ('ZZ.H4', 'ZZ-FOL-A-WG', '20', 1300, v_run);
  insert into cat_import_runs(source_file, notes) values ('fol t1 4', 'test') returning id into v_run;
  res := ops_sync_pieces(v_run);
  assert (select count(*) from ops_pieces where brand = 'Zz Fol' and upper(serial) = 'ZZ.H4' and state = 'in_stock') = 1, format('H4 created again: %s', res);
  assert exists (select 1 from ops_review r join ops_pieces p using (piece_id) where r.kind = 'serial_reused' and upper(p.serial) = 'ZZ.H4' and p.state = 'in_stock'), 'H4 serial_reused review';

  -- H5 serial Not received by hand, a live piece of the brand carries it: refreshed, nothing created, not counted
  insert into ops_pieces(store_id, brand, serial, article, model_id, variant_id, size, state)
    values (1, 'Zz Fol', 'ZZ.H5', 'ZZ-FOL-A', 'ZZ-FOL-A', 'ZZ-FOL-A-WG', '21', 'in_transit') returning piece_id into v_e;
  perform ops_edit_state(v_e, 'not_received', 'ZZ Editor', 'zz never came');
  insert into ops_pieces(store_id, brand, serial, article, model_id, variant_id, size, state)
    values (1, 'Zz Fol', 'ZZ.H5', 'ZZ-FOL-A', 'ZZ-FOL-A', 'ZZ-FOL-A-WG', '21', 'in_stock') returning piece_id into v_live;
  delete from cat_pieces where variant_id = 'ZZ-FOL-A-WG';
  insert into cat_pieces(serial, variant_id, size, price_uzs, import_run) values ('ZZ.H5', 'ZZ-FOL-A-WG', '21', 1400, v_run);
  insert into cat_import_runs(source_file, notes) values ('fol t1 5', 'test') returning id into v_run;
  res := ops_sync_pieces(v_run);
  assert (select count(*) from ops_pieces where brand = 'Zz Fol' and upper(serial) = 'ZZ.H5') = 2, format('H5 nothing created: %s', res);
  assert (select last_seen_run from ops_pieces where piece_id = v_live) = v_run, 'H5 the live piece is refreshed';
  assert coalesce((res->>'kept_by_hand')::int, 0) = 0, format('H5 not counted as kept: %s', res);

  -- R1 hand change closes missing_from_export
  insert into ops_pieces(store_id, brand, serial, article, model_id, variant_id, size, state)
    values (1, 'Zz Fol', 'ZZ.R1', 'ZZ-FOL-A', 'ZZ-FOL-A', 'ZZ-FOL-A-WG', '22', 'in_stock') returning piece_id into v_r1;
  insert into ops_review(piece_id, kind, raised_run) values (v_r1, 'missing_from_export', v_run);
  perform ops_edit_state(v_r1, 'damaged', 'ZZ Editor', 'zz note');
  assert (select status = 'resolved' and resolution = 'status_by_hand' and resolved_by = 'ZZ Editor' and note = 'zz note' and resolved_at is not null
            from ops_review where piece_id = v_r1 and kind = 'missing_from_export'),
         format('R1 closed: %s', (select to_jsonb(r) from ops_review r where piece_id = v_r1));

  -- R2 in transit with two reviews, hand in_stock closes both
  insert into ops_pieces(store_id, brand, serial, article, model_id, variant_id, size, state)
    values (1, 'Zz Fol', 'ZZ.R2', 'ZZ-FOL-A', 'ZZ-FOL-A', 'ZZ-FOL-A-WG', '23', 'in_transit') returning piece_id into v_r2;
  insert into ops_review(piece_id, kind, raised_run) values (v_r2, 'overdue_in_transit', v_run), (v_r2, 'dropped_from_incoming', v_run);
  perform ops_edit_state(v_r2, 'in_stock', 'ZZ Editor', 'zz here');
  assert (select count(*) from ops_review where piece_id = v_r2 and status = 'resolved' and resolution = 'status_by_hand'
                 and resolved_by = 'ZZ Editor' and note = 'zz here') = 2, 'R2 both closed';

  -- R3 serial reviews stay open
  insert into ops_pieces(store_id, brand, serial, article, model_id, variant_id, size, state)
    values (1, 'Zz Fol', 'ZZ.R3', 'ZZ-FOL-A', 'ZZ-FOL-A', 'ZZ-FOL-A-WG', '24', 'in_stock') returning piece_id into v_r3;
  insert into ops_review(piece_id, kind, raised_run) values (v_r3, 'serial_reused', v_run), (v_r3, 'ticket_conflict', v_run);
  perform ops_edit_state(v_r3, 'damaged', 'ZZ Editor', 'zz note');
  assert (select count(*) from ops_review where piece_id = v_r3 and status = 'open') = 2, 'R3 serial reviews stay open';

  -- the review list still reads with a status_by_hand review present
  select jsonb_array_length(stk_review_list()) into v_cnt;
  assert v_cnt >= 2, format('the review list reads: %s', v_cnt);
end $$;
select 'fol_t1_hand_status ok' as result;
rollback;

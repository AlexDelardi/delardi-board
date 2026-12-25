-- Editor follow-ups, fix wave: a serial-less piece set In transit by hand keeps its status when the load gives it its
-- serial (step 1a); copying rights never copies "Edit stock records" without "Manage stock".
-- Invented fixtures (brand "Zz Fol4", design ZZ-FOL-W, serials ZZ.W*, people ZZ F4 *). Rolled back.
begin;
do $$
declare v_run bigint; res jsonb; v_hand uuid; v_ctl uuid; v_boss uuid; v_src uuid; p jsonb;
begin
  insert into cat_models(model_id, article, brand, category, retail_category, in_stock, model_name)
    values ('ZZ-FOL-W', 'ZZ-FOL-W', 'Zz Fol4', 'jewellery', 'ring', false, 'Zz Fol4 ring');
  insert into cat_variants(variant_id, model_id, colour_code, in_stock, sort_order)
    values ('ZZ-FOL-W-WG', 'ZZ-FOL-W', 'WG', false, 1), ('ZZ-FOL-W-YG', 'ZZ-FOL-W', 'YG', false, 2);
  insert into board_users(name, signin_hash, can_manage_stock, can_edit_stock) values ('ZZ F4 Editor', 'not-a-real-hash-fol-4', true, true);

  -- F1 a serial-less piece (white gold, 17) set In transit by hand; a control (yellow gold, 17) in transit not by hand
  insert into ops_pieces(store_id, brand, serial, article, model_id, variant_id, size, state, serial_pending, temp_serial, from_upload)
    values (1, 'Zz Fol4', 'T-994001', 'ZZ-FOL-W', 'ZZ-FOL-W', 'ZZ-FOL-W-WG', '17', 'in_transit', true, 'T-994001', true) returning piece_id into v_hand;
  insert into ops_pieces(store_id, brand, serial, article, model_id, variant_id, size, state, serial_pending, temp_serial, from_upload)
    values (1, 'Zz Fol4', 'T-994002', 'ZZ-FOL-W', 'ZZ-FOL-W', 'ZZ-FOL-W-YG', '17', 'in_transit', true, 'T-994002', true) returning piece_id into v_ctl;
  perform ops_edit_state(v_hand, 'not_received', 'ZZ F4 Editor', 'zz never came');
  perform ops_edit_state(v_hand, 'in_transit', 'ZZ F4 Editor', 'zz found on its way');
  assert ops_state_by_hand(v_hand) and not ops_state_by_hand(v_ctl), 'F1 setup: one by hand, one not';

  insert into cat_import_runs(source_file, notes) values ('fol t4 1', 'test') returning id into v_run;
  insert into cat_pieces(serial, variant_id, size, price_uzs, barcode, import_run) values
    ('ZZ.W1', 'ZZ-FOL-W-WG', '17', 1000, 'ZZ0001', v_run), ('ZZ.W2', 'ZZ-FOL-W-YG', '17', 1100, 'ZZ0002', v_run);
  res := ops_sync_pieces(v_run);

  assert (select serial = 'ZZ.W1' and not serial_pending and state = 'in_transit' and price_uzs = 1000 and barcode = 'ZZ0001'
            from ops_pieces where piece_id = v_hand), format('F1 the hand piece takes serial, price and barcode, stays in transit: %s', res);
  assert not exists (select 1 from ops_piece_events where piece_id = v_hand and reason = 'arrived'), 'F1 no arrived event';
  assert (select arrived_on is null from ops_pieces where piece_id = v_hand), 'F1 no arrival date';
  assert (select state = 'in_stock' and serial = 'ZZ.W2' and not serial_pending from ops_pieces where piece_id = v_ctl), 'F1 the control arrives as before';
  assert exists (select 1 from ops_piece_events where piece_id = v_ctl and reason = 'arrived'), 'F1 control has its arrived event';
  assert (res->>'kept_by_hand')::int = 1 and (res->>'serial_completed')::int = 2 and (res->>'arrived')::int = 1,
         format('F1 answer: kept_by_hand 1, serial_completed 2, arrived 1: %s', res);
  assert (select count(*) from ops_pieces where brand = 'Zz Fol4') = 2, 'F1 no extra piece';

  -- F3 rights are not copied (wave 6), so "Edit stock records" cannot reach a new person without "Manage stock" that way: not from
  -- a person who has the one without the other (forced by a direct update), nor from one who has both
  insert into board_users(name, signin_hash, active, can_manage_access) values ('ZZ F4 Boss', 'not-a-real-hash-fol-4b', true, true) returning id into v_boss;
  insert into board_users(name, signin_hash, active, can_manage_stock, can_edit_stock, can_view_crm) values ('ZZ F4 Src', 'not-a-real-hash-fol-4c', true, true, true, true) returning id into v_src;
  update board_users set can_manage_stock = false where id = v_src;
  for i in 1 .. 2 loop
    begin
      p := acc_save_person('ZZ F4 Boss', jsonb_build_object('name', 'ZZ F4 Copy', 'copy_from', v_src), 'zz-hash-f4-1', 'zz-enc-f4-1');
      raise exception 'F3 the rights were copied: %', p;
    exception when raise_exception then
      if sqlerrm <> 'Rights are given one by one. Add the person without them.' then raise; end if;
    end;
    update board_users set can_manage_stock = true where id = v_src;
  end loop;
  p := acc_save_person('ZZ F4 Boss', jsonb_build_object('name', 'ZZ F4 Copy'), 'zz-hash-f4-1', 'zz-enc-f4-1');
  assert not (p->'rights'->>'can_edit_stock')::boolean and not (p->'rights'->>'can_manage_stock')::boolean, format('F3 a new person has neither: %s', p);
end $$;
select 'fol_t4_fix_wave ok' as result;
rollback;

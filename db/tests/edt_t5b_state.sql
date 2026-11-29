-- Stock editor mode, review fixes (F2, F4): ops_edit_state
--   F2 moving a Not received piece back to a live status while another live piece of the brand carries its serial is
--      refused with a sentence (not the unique index's error);
--   F4 Not received → In stock sets the arrival date when it is empty, as In transit → In stock does.
-- Invented fixtures (brand "Zz Rvs", design ZZ-RVS-A, serials ZZ.RVS.*). Rolled back.
begin;
do $$
declare v_a uuid; v_b uuid; v_c uuid; v_d uuid; v_day date := (now() at time zone 'Asia/Tashkent')::date;
begin
  insert into cat_models(model_id, article, brand, category, retail_category, in_stock, model_name)
    values ('ZZ-RVS-A', 'ZZ-RVS-A', 'Zz Rvs', 'jewellery', 'ring', false, 'Zz Rvs ring');
  insert into cat_variants(variant_id, model_id, colour_code, in_stock, sort_order) values ('ZZ-RVS-A-WG', 'ZZ-RVS-A', 'WG', false, 1);
  insert into board_users(name, signin_hash, can_manage_stock, can_edit_stock) values ('ZZ Rvs Editor', 'not-a-real-hash-edt-52', true, true);

  insert into ops_pieces(store_id, brand, serial, article, model_id, variant_id, state)
    values (1, 'Zz Rvs', 'ZZ.RVS.0001', 'ZZ-RVS-A', 'ZZ-RVS-A', 'ZZ-RVS-A-WG', 'in_stock') returning piece_id into v_a;
  insert into ops_pieces(store_id, brand, serial, article, model_id, variant_id, state)
    values (1, 'Zz Rvs', 'zz.rvs.0001 ', 'ZZ-RVS-A', 'ZZ-RVS-A', 'ZZ-RVS-A-WG', 'not_received') returning piece_id into v_b;
  insert into ops_pieces(store_id, brand, serial, article, model_id, variant_id, state)
    values (1, 'Zz Rvs', 'ZZ.RVS.0002', 'ZZ-RVS-A', 'ZZ-RVS-A', 'ZZ-RVS-A-WG', 'not_received') returning piece_id into v_c;
  insert into ops_pieces(store_id, brand, serial, article, model_id, variant_id, state, arrived_on)
    values (1, 'Zz Rvs', 'ZZ.RVS.0003', 'ZZ-RVS-A', 'ZZ-RVS-A', 'ZZ-RVS-A-WG', 'not_received', date '2026-01-05') returning piece_id into v_d;

  -- F2: the serial is already on a live piece
  begin perform ops_edit_state(v_b, 'in_stock', 'ZZ Rvs Editor', 'Found it'); assert false, 'a second live piece with the serial';
  exception when raise_exception then assert sqlerrm = 'Another piece already carries this serial.', sqlerrm; end;
  begin perform ops_edit_state(v_b, 'damaged', 'ZZ Rvs Editor', 'Found it'); assert false, 'a second live piece with the serial (damaged)';
  exception when raise_exception then assert sqlerrm = 'Another piece already carries this serial.', sqlerrm; end;
  assert (select state from ops_pieces where piece_id = v_b) = 'not_received'
     and not exists (select 1 from ops_piece_events where piece_id = v_b), 'the refusal changed nothing';

  -- F4: Not received → In stock sets the arrival date when it is empty, keeps one that is there
  perform ops_edit_state(v_c, 'in_stock', 'ZZ Rvs Editor', 'It came after all');
  assert (select state = 'in_stock' and arrived_on = v_day from ops_pieces where piece_id = v_c),
         format('the arrival date is today: %s', (select arrived_on from ops_pieces where piece_id = v_c));
  perform ops_edit_state(v_d, 'in_stock', 'ZZ Rvs Editor', 'It came after all');
  assert (select arrived_on from ops_pieces where piece_id = v_d) = date '2026-01-05', 'a stored arrival date is kept';
end $$;
select 'edt_t5b_state ok' as result;
rollback;

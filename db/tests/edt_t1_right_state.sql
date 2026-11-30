-- Stock editor mode, task 1: the right 'edit_stock' and ops_edit_state (a status changed by hand).
-- Invented fixtures (design ZZ-EDT-A, serials ZZ.EDT.*). Rolled back.
begin;
do $$
declare v_a uuid; v_b uuid; v_c uuid; v_d uuid; v_e uuid; v_s uuid; v_n uuid; v_p uuid;
  v_day date := (now() at time zone 'Asia/Tashkent')::date;
begin
  insert into cat_models(model_id, article, brand, category, retail_category, in_stock, model_name)
    values ('ZZ-EDT-A', 'ZZ-EDT-A', 'Zz Edt', 'jewellery', 'ring', false, 'Zz Edt ring');
  insert into cat_variants(variant_id, model_id, colour_code, in_stock, sort_order)
    values ('ZZ-EDT-A-WG', 'ZZ-EDT-A', 'WG', false, 1), ('ZZ-EDT-A-YG', 'ZZ-EDT-A', 'YG', false, 2);
  insert into board_users(name, signin_hash, can_manage_stock, can_edit_stock) values ('ZZ Editor', 'not-a-real-hash-edt-1', true, true);
  insert into board_users(name, signin_hash, can_manage_stock) values ('ZZ Manager', 'not-a-real-hash-edt-2', true);
  insert into board_users(name, signin_hash, can_edit_stock) values ('ZZ OnlyEdit', 'not-a-real-hash-edt-3', true);
  insert into crm_clients(client_id, record_type, name_colibri) values ('ZZ-EDT-C1', 'client', 'Zz Edt Client');

  insert into ops_pieces(store_id, brand, serial, article, model_id, variant_id, state)
    values (1, 'Zz Edt', 'ZZ.EDT.0001', 'ZZ-EDT-A', 'ZZ-EDT-A', 'ZZ-EDT-A-WG', 'in_stock') returning piece_id into v_a;
  insert into ops_pieces(store_id, brand, serial, article, model_id, variant_id, state)
    values (1, 'Zz Edt', 'ZZ.EDT.0002', 'ZZ-EDT-A', 'ZZ-EDT-A', 'ZZ-EDT-A-WG', 'in_transit') returning piece_id into v_b;
  insert into ops_pieces(store_id, brand, serial, article, model_id, variant_id, state, arrived_on)
    values (1, 'Zz Edt', 'ZZ.EDT.0003', 'ZZ-EDT-A', 'ZZ-EDT-A', 'ZZ-EDT-A-YG', 'in_transit', date '2026-01-05') returning piece_id into v_c;
  insert into ops_pieces(store_id, brand, serial, article, model_id, variant_id, state, serial_pending, temp_serial)
    values (1, 'Zz Edt', 'T-990001', 'ZZ-EDT-A', 'ZZ-EDT-A', 'ZZ-EDT-A-YG', 'in_transit', true, 'T-990001') returning piece_id into v_p;
  insert into ops_pieces(store_id, brand, serial, article, model_id, variant_id, state, hold_client_id, hold_until, state_note)
    values (1, 'Zz Edt', 'ZZ.EDT.0004', 'ZZ-EDT-A', 'ZZ-EDT-A', 'ZZ-EDT-A-WG', 'reserved', 'ZZ-EDT-C1', date '2026-12-31', 'old note') returning piece_id into v_d;
  insert into ops_pieces(store_id, brand, serial, article, model_id, variant_id, state)
    values (1, 'Zz Edt', 'ZZ.EDT.0005', 'ZZ-EDT-A', 'ZZ-EDT-A', 'ZZ-EDT-A-WG', 'sold') returning piece_id into v_s;
  insert into ops_pieces(store_id, brand, serial, article, model_id, variant_id, state)
    values (1, 'Zz Edt', 'ZZ.EDT.0006', 'ZZ-EDT-A', 'ZZ-EDT-A', 'ZZ-EDT-A-WG', 'not_received') returning piece_id into v_n;
  insert into ops_pieces(store_id, brand, serial, article, model_id, variant_id, state)
    values (1, 'Zz Edt', 'ZZ.EDT.0007', 'ZZ-EDT-A', 'ZZ-EDT-A', 'ZZ-EDT-A-YG', 'in_stock') returning piece_id into v_e;

  -- the right
  assert ops_has_right('ZZ Editor', 'edit_stock'), 'editor has the right';
  assert not ops_has_right('ZZ Manager', 'edit_stock'), 'manage only: no';
  assert not ops_has_right('ZZ OnlyEdit', 'edit_stock'), 'edit only: no';
  assert ops_has_right('ZZ Manager', 'manage_stock') and not ops_has_right('ZZ Manager', 'view_cost'), 'other rights unchanged';
  assert 'can_edit_stock' = any(acc_right_keys()), 'the Access tool manages it';
  assert (select k from unnest(acc_right_keys()) with ordinality t(k, i) where i = (select i + 1 from unnest(acc_right_keys()) with ordinality t2(k2, i) where k2 = 'can_manage_stock')) = 'can_edit_stock', 'right after can_manage_stock';
  assert not has_function_privilege('anon', 'public.ops_edit_state(uuid, text, text, text, text, date)', 'execute')
     and not has_function_privilege('authenticated', 'public.ops_edit_state(uuid, text, text, text, text, date)', 'execute'), 'closed';

  -- refusals, in order
  begin perform ops_edit_state(v_a, 'in_transit', 'ZZ Manager', 'a note'); assert false, 'manager edited';
  exception when raise_exception then assert sqlerrm = 'Your account cannot edit stock records.', sqlerrm; end;
  begin perform ops_edit_state(v_a, 'in_transit', 'ZZ OnlyEdit', 'a note'); assert false, 'edit-only edited';
  exception when raise_exception then assert sqlerrm = 'Your account cannot edit stock records.', sqlerrm; end;
  begin perform ops_edit_state(gen_random_uuid(), 'in_transit', 'ZZ Editor', 'a note'); assert false, 'no piece';
  exception when raise_exception then assert sqlerrm = 'The piece was not found.', sqlerrm; end;
  begin perform ops_edit_state(v_a, 'lost', 'ZZ Editor', 'a note'); assert false, 'unknown state';
  exception when raise_exception then assert sqlerrm = 'Unknown status.', sqlerrm; end;
  begin perform ops_edit_state(v_a, 'sold', 'ZZ Editor', 'a note'); assert false, 'to sold';
  exception when raise_exception then assert sqlerrm = 'A sale is made at the till.', sqlerrm; end;
  begin perform ops_edit_state(v_s, 'in_stock', 'ZZ Editor', 'a note'); assert false, 'from sold';
  exception when raise_exception then assert sqlerrm = 'A sold piece changes only through its ticket.', sqlerrm; end;
  begin perform ops_edit_state(v_s, 'sold', 'ZZ Editor', 'a note'); assert false, 'sold to sold';
  exception when raise_exception then assert sqlerrm in ('A sale is made at the till.', 'A sold piece changes only through its ticket.'), sqlerrm; end;
  begin perform ops_edit_state(v_a, 'in_stock', 'ZZ Editor', 'a note'); assert false, 'same state';
  exception when raise_exception then assert sqlerrm = 'The piece already has this status.', sqlerrm; end;
  begin perform ops_edit_state(v_a, 'in_transit', 'ZZ Editor', '   '); assert false, 'blank note';
  exception when raise_exception then assert sqlerrm = 'Write why the status is changed.', sqlerrm; end;
  begin perform ops_edit_state(v_a, 'in_transit', 'ZZ Editor', null); assert false, 'null note';
  exception when raise_exception then assert sqlerrm = 'Write why the status is changed.', sqlerrm; end;
  begin perform ops_edit_state(v_p, 'in_stock', 'ZZ Editor', 'a note'); assert false, 'serial pending to stock';
  exception when raise_exception then assert sqlerrm = 'serial needed', sqlerrm; end;
  assert (select state = 'in_stock' from ops_pieces where piece_id = v_a) and (select state = 'in_transit' and serial_pending from ops_pieces where piece_id = v_p), 'refusals changed nothing';
  -- a piece without its serial cannot reach stock by the back door either: reserved, booked out and damaged all lead
  -- back to "in stock" through the ordinary buttons, so they are refused too; not received is allowed
  begin perform ops_edit_state(v_p, 'reserved', 'ZZ Editor', 'held'); assert false, 'pending → reserved';
  exception when raise_exception then assert sqlerrm = 'serial needed', sqlerrm; end;
  begin perform ops_edit_state(v_p, 'booked_out', 'ZZ Editor', 'lent'); assert false, 'pending → booked_out';
  exception when raise_exception then assert sqlerrm = 'serial needed', sqlerrm; end;
  begin perform ops_edit_state(v_p, 'damaged', 'ZZ Editor', 'broken'); assert false, 'pending → damaged';
  exception when raise_exception then assert sqlerrm = 'serial needed', sqlerrm; end;
  assert (select state = 'in_transit' and serial_pending from ops_pieces where piece_id = v_p), 'still in transit';
  assert (select count(*) from ops_piece_events where reason = 'manual_correction') = 0, 'refusals wrote no event';

  -- in_stock -> in_transit
  perform ops_edit_state(v_a, 'in_transit', 'ZZ Editor', ' wrong status ');
  assert (select state = 'in_transit' and state_since >= now() - interval '1 minute' and state_note = 'wrong status' from ops_pieces where piece_id = v_a), 'to transit';
  assert (select count(*) from ops_piece_events where piece_id = v_a and from_state = 'in_stock' and to_state = 'in_transit'
            and reason = 'manual_correction' and ref_kind = 'manual' and actor = 'ZZ Editor' and note = 'wrong status') = 1, 'its event';

  -- in_transit -> in_stock: arrived_on set when null, kept when set; the note is cleared
  perform ops_edit_state(v_b, 'in_stock', 'ZZ Editor', 'it is here');
  assert (select state = 'in_stock' and arrived_on = v_day and state_note is null from ops_pieces where piece_id = v_b), 'arrived today';
  assert (select note from ops_piece_events where piece_id = v_b and reason = 'manual_correction') = 'it is here', 'the event keeps the note';
  perform ops_edit_state(v_c, 'in_stock', 'ZZ Editor', 'it is here');
  assert (select state = 'in_stock' and arrived_on = date '2026-01-05' from ops_pieces where piece_id = v_c), 'arrival date kept';

  -- not_received both ways
  perform ops_edit_state(v_b, 'in_transit', 'ZZ Editor', 'back to transit');
  perform ops_edit_state(v_b, 'not_received', 'ZZ Editor', 'never came');
  assert (select state = 'not_received' and state_note = 'never came' from ops_pieces where piece_id = v_b), 'not received';
  perform ops_edit_state(v_n, 'in_transit', 'ZZ Editor', 'it was only late');
  assert (select state from ops_pieces where piece_id = v_n) = 'in_transit', 'not_received to transit';

  -- reserved -> damaged clears the hold
  perform ops_edit_state(v_d, 'damaged', 'ZZ Editor', 'scratched');
  assert (select state = 'damaged' and hold_client_id is null and hold_until is null and state_note = 'scratched' from ops_pieces where piece_id = v_d), 'hold cleared';
  -- -> reserved with a client and a date
  perform ops_edit_state(v_d, 'reserved', 'ZZ Editor', 'held again', 'ZZ-EDT-C1', date '2026-12-20');
  assert (select state = 'reserved' and hold_client_id = 'ZZ-EDT-C1' and hold_until = date '2026-12-20' from ops_pieces where piece_id = v_d), 'hold stored';
  -- reserved -> in_stock: hold gone, note null
  perform ops_edit_state(v_d, 'in_stock', 'ZZ Editor', 'released');
  assert (select state = 'in_stock' and hold_client_id is null and hold_until is null and state_note is null from ops_pieces where piece_id = v_d), 'released';
  -- a hold given for a state that holds nothing is not stored
  perform ops_edit_state(v_e, 'damaged', 'ZZ Editor', 'chipped', 'ZZ-EDT-C1', date '2026-12-20');
  assert (select hold_client_id is null and hold_until is null from ops_pieces where piece_id = v_e), 'no hold on damaged';
end $$;
select 'edt_t1_right_state ok' as result;
rollback;

-- Editor follow-ups, decisions 3 and 4: "Edit stock records" needs "Manage stock"; the arrival date of a piece with an
-- arrival document is not edited by hand. Invented fixtures (brand "Zz Fol2", design ZZ-FOL2-A, serials ZZ.D*). Rolled back.
begin;
do $$
declare
  v_admin uuid; v_np uuid; v_both uuid; v_mg uuid; v_a uuid; v_b uuid; v_c uuid; v_rc bigint; n int; msg text; d jsonb;
begin
  insert into cat_models(model_id, article, brand, category, retail_category, in_stock, model_name)
    values ('ZZ-FOL2-A', 'ZZ-FOL2-A', 'Zz Fol2', 'jewellery', 'ring', false, 'Zz Fol2 ring');
  insert into cat_variants(variant_id, model_id, colour_code, in_stock, sort_order) values ('ZZ-FOL2-A-WG', 'ZZ-FOL2-A', 'WG', false, 1);
  insert into board_users(name, signin_hash, can_manage_access, can_manage_stock, can_edit_stock) values
    ('ZZ Admin2', 'zz-hash-fol2-1', true, false, false),
    ('ZZ NoManage', 'zz-hash-fol2-2', false, false, false),
    ('ZZ Both', 'zz-hash-fol2-3', false, true, true),
    ('ZZ ManageOnly', 'zz-hash-fol2-4', false, true, false),
    ('ZZ Editor2', 'zz-hash-fol2-5', false, true, true);
  select id into v_admin from board_users where name = 'ZZ Admin2';
  select id into v_np from board_users where name = 'ZZ NoManage';
  select id into v_both from board_users where name = 'ZZ Both';
  select id into v_mg from board_users where name = 'ZZ ManageOnly';

  -- A1 edit without manage is refused
  begin
    perform acc_set_right('ZZ Admin2', v_np, 'can_edit_stock', true);
    raise exception 'A1 should have been refused';
  exception when others then
    get stacked diagnostics msg = message_text;
    assert msg = '"Edit stock records" needs "Manage stock".', format('A1 message: %s', msg);
  end;
  assert not (select can_edit_stock from board_users where id = v_np), 'A1 still off';

  -- A2 manage off takes edit off, two log lines
  n := (select count(*) from acc_log where person_id = v_both);
  perform acc_set_right('ZZ Admin2', v_both, 'can_manage_stock', false);
  assert not (select can_manage_stock from board_users where id = v_both) and not (select can_edit_stock from board_users where id = v_both), 'A2 both off';
  assert (select count(*) from acc_log where person_id = v_both and action = 'right') - n = 2, 'A2 two log rows';
  assert (select count(*) from acc_log where person_id = v_both and field = 'can_edit_stock' and new_value = 'false') = 1, 'A2 edit logged off';
  d := acc_set_right('ZZ Admin2', v_both, 'can_manage_stock', true);
  assert (d->'rights'->>'can_edit_stock')::boolean is false, 'A2 manage back on does not bring edit back';

  -- A3 manage only: edit can be switched on
  d := acc_set_right('ZZ Admin2', v_mg, 'can_edit_stock', true);
  assert (select can_edit_stock from board_users where id = v_mg), 'A3 edit on';

  -- A4 the standing rule
  assert not exists (select 1 from board_users where can_edit_stock and not can_manage_stock), 'A4 no edit without manage';

  -- pieces: P-a has an arrival document, P-b none, P-c a receipt with no dates
  insert into ops_receipts(supplier, arrival_date) values ('Zz Supplier', date '2026-01-02') returning receipt_id into v_rc;
  insert into ops_pieces(store_id, brand, serial, article, model_id, variant_id, size, state, receipt_id)
    values (1, 'Zz Fol2', 'ZZ.D1', 'ZZ-FOL2-A', 'ZZ-FOL2-A', 'ZZ-FOL2-A-WG', '17', 'in_stock', v_rc) returning piece_id into v_a;
  insert into ops_pieces(store_id, brand, serial, article, model_id, variant_id, size, state)
    values (1, 'Zz Fol2', 'ZZ.D2', 'ZZ-FOL2-A', 'ZZ-FOL2-A', 'ZZ-FOL2-A-WG', '18', 'in_stock') returning piece_id into v_b;
  insert into ops_receipts(supplier) values ('Zz Supplier 2') returning receipt_id into v_rc;
  insert into ops_pieces(store_id, brand, serial, article, model_id, variant_id, size, state, receipt_id)
    values (1, 'Zz Fol2', 'ZZ.D3', 'ZZ-FOL2-A', 'ZZ-FOL2-A', 'ZZ-FOL2-A-WG', '19', 'in_stock', v_rc) returning piece_id into v_c;
  assert stk_piece_has_arrival_doc(v_a) and not stk_piece_has_arrival_doc(v_b) and not stk_piece_has_arrival_doc(v_c), 'helper';
  assert not has_function_privilege('anon', 'public.stk_piece_has_arrival_doc(uuid)', 'execute'), 'helper closed to the page';

  -- D1 refused, nothing else applied
  begin
    perform ops_edit_piece(v_a, '{"arrived_on":"2026-01-05","size":"21"}'::jsonb, 'ZZ Editor2');
    raise exception 'D1 should have been refused';
  exception when others then
    get stacked diagnostics msg = message_text;
    assert msg = 'The arrival date comes from the arrival document.', format('D1 message: %s', msg);
  end;
  assert (select size from ops_pieces where piece_id = v_a) = '17', 'D1 size not applied';

  -- D2 no document: as today; a receipt without dates is no document
  perform ops_edit_piece(v_b, '{"arrived_on":"2026-01-05"}'::jsonb, 'ZZ Editor2');
  assert (select arrived_on from ops_pieces where piece_id = v_b) = date '2026-01-05', 'D2 applied';
  perform ops_edit_piece(v_c, '{"arrived_on":"2026-01-06"}'::jsonb, 'ZZ Editor2');
  assert (select arrived_on from ops_pieces where piece_id = v_c) = date '2026-01-06', 'D2 receipt without dates applied';
  -- other fields still work on a piece with a document
  perform ops_edit_piece(v_a, '{"size":"22"}'::jsonb, 'ZZ Editor2');
  assert (select size from ops_pieces where piece_id = v_a) = '22', 'D2 other fields work';

  -- D3 hand status to In stock
  update ops_pieces set state = 'in_transit', arrived_on = null where piece_id in (v_a, v_b);
  perform ops_edit_state(v_a, 'in_stock', 'ZZ Editor2', 'zz arrived');
  assert (select arrived_on from ops_pieces where piece_id = v_a) is null, 'D3 with a document: arrival date stays empty';
  perform ops_edit_state(v_b, 'in_stock', 'ZZ Editor2', 'zz arrived');
  assert (select arrived_on from ops_pieces where piece_id = v_b) = (now() at time zone 'Asia/Tashkent')::date, 'D3 without a document: today';

  -- D4 the reader
  assert (stk_piece_detail(v_a)->'piece'->>'arrival_doc')::boolean is true, 'D4 true';
  assert (stk_piece_detail(v_b)->'piece'->>'arrival_doc')::boolean is false, 'D4 false';
end $$;
select 'fol_t2_right_arrival ok' as result;
rollback;

-- Stock upload, release 1, task 6: the Stock reads say whether a serial is temporary (serial_pending).
-- Invented fixtures (brand "Zz Pend", reference ZZ-PEND-A, serial ZZ.PEND.0001, shipment ZZ-SHIP-P1). Rolled back.
begin;
do $$
declare res jsonb; v_p uuid; v_q uuid; v_t text; r jsonb;
begin
  insert into cat_models(model_id, article, brand, category, retail_category, in_stock, model_name)
    values ('ZZ-PEND-A', 'ZZ-PEND-A', 'Zz Pend', 'jewellery', 'ring', false, 'Zz Pend ring');
  insert into cat_variants(variant_id, model_id, colour_code, in_stock, sort_order) values ('ZZ-PEND-A-WG', 'ZZ-PEND-A', 'WG', false, 1);
  -- one piece in transit with its serial, one without (a temporary number)
  res := stk_import(jsonb_build_object('file_name', 'upl t5.xlsx', 'rows', jsonb_build_array(
    jsonb_build_object('row', 2, 'colibri', '{"Бренд":"Zz Pend","Артикул":"ZZ-PEND-A","Серийный номер":"ZZ.PEND.0001"}'::jsonb,
                       'extra', '{"status":"В пути","shipment":"ZZ-SHIP-P1"}'::jsonb),
    jsonb_build_object('row', 3, 'colibri', '{"Бренд":"Zz Pend","Артикул":"ZZ-PEND-A"}'::jsonb,
                       'extra', '{"status":"В пути","shipment":"ZZ-SHIP-P1"}'::jsonb))), 'Alex', true);
  assert (res->'summary'->>'create')::int = 2, format('setup: %s', res->'summary');
  select piece_id into v_p from ops_pieces where serial = 'ZZ.PEND.0001';
  select piece_id, serial into v_q, v_t from ops_pieces where shipment = 'ZZ-SHIP-P1' and serial_pending;
  assert v_t ~ '^T-\d{6}$', format('temporary serial: %s', v_t);

  -- the list: the temporary one says so, the other says false; the temporary number is still found by a search
  res := stk_piece_list(jsonb_build_object('q', 'Zz Pend'));
  assert (res->>'count')::int = 2, format('list count: %s', res->>'count');
  select e into r from jsonb_array_elements(res->'rows') e where e->>'piece_id' = v_q::text;
  assert r->'serial_pending' = 'true'::jsonb and r->>'serial' = v_t, format('list row, temporary: %s', r);
  select e into r from jsonb_array_elements(res->'rows') e where e->>'piece_id' = v_p::text;
  assert r->'serial_pending' = 'false'::jsonb, format('list row, real serial: %s', r);
  res := stk_piece_list(jsonb_build_object('q', v_t));
  assert (res->>'count')::int = 1 and res->'rows'->0->>'piece_id' = v_q::text, format('search by the temporary number: %s', res);

  -- the piece detail
  assert stk_piece_detail(v_q)->'piece'->'serial_pending' = 'true'::jsonb, 'detail, temporary';
  assert stk_piece_detail(v_p)->'piece'->'serial_pending' = 'false'::jsonb, 'detail, real serial';
  -- the row keeps everything it had
  r := stk_piece_detail(v_p)->'piece';
  assert r ? 'arrived' and r ? 'arrived_year' and r ? 'price_uzs' and r ? 'hold_client_id', format('detail keys: %s', r);

  -- once the serial is entered on arrival, it is no longer pending
  perform ops_arrive(v_q, 'Alex', 'ZZ.PEND.0002');
  assert stk_piece_detail(v_q)->'piece'->'serial_pending' = 'false'::jsonb, 'after arriving with its serial';

  -- still not callable from outside
  assert not has_function_privilege('anon', 'public.stk_row_json(stk_row)', 'execute'), 'anon cannot call stk_row_json';
  assert not has_function_privilege('authenticated', 'public.stk_row_json(stk_row)', 'execute'), 'authenticated cannot call stk_row_json';
end $$;
select 'upl_t5 ok' as result;
rollback;

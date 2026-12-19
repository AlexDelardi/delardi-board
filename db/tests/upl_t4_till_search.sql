-- Stock upload, release 1, task 4: the till search shows only what is in the boutique. Invented fixtures
-- (brand "Zz Till", reference ZZ-TILL-A, serials ZZ.TILL.*, barcodes 29990000000xx). Rolled back.
begin;
do $$
declare res jsonb; v_t uuid; v_r uuid; v_s uuid; v_n uuid;
begin
  insert into ops_stores(store_id, code, name)
  select 1, 'POS-STORE', 'POS store' where not exists (select 1 from ops_stores where store_id = 1);
  update pos_settings set mode = 'training', shop_address = 'Zz street 1, Tashkent';
  -- wave 5, slice 5.3b: a seller is a person who sells, the sales rep name their label, and on the seller list
  insert into board_users(name, signin_hash, active, sells, crm_rep_label) values ('ZZP Upl4 Source', 'zzp-hash-upl-t4-1', true, true, 'Upl4 Rep');
  insert into crm_sales_reps(source_name, label) values ('ZZP Upl4 Source', 'Upl4 Rep');
  insert into cat_models(model_id, article, brand, category, retail_category, in_stock, model_name)
    values ('ZZ-TILL-A', 'ZZ-TILL-A', 'Zz Till', 'jewellery', 'ring', true, 'Zz Till ring');
  insert into ops_pieces(store_id, brand, serial, barcode, model_id, state, price_uzs) values
    (1, 'Zz Till', 'ZZ.TILL.0001', '2999000000011', 'ZZ-TILL-A', 'in_transit', 10000000),
    (1, 'Zz Till', 'ZZ.TILL.0002', '2999000000028', 'ZZ-TILL-A', 'reserved', 10000000),
    (1, 'Zz Till', 'ZZ.TILL.0003', '2999000000035', 'ZZ-TILL-A', 'in_stock', 10000000),
    (1, 'Zz Till', 'ZZ.TILL.0004', '2999000000042', 'ZZ-TILL-A', 'not_received', 10000000);
  select piece_id into v_t from ops_pieces where serial = 'ZZ.TILL.0001';
  select piece_id into v_r from ops_pieces where serial = 'ZZ.TILL.0002';
  select piece_id into v_s from ops_pieces where serial = 'ZZ.TILL.0003';
  select piece_id into v_n from ops_pieces where serial = 'ZZ.TILL.0004';

  -- a piece in transit is not found by its barcode, its exact serial, or its reference words
  assert pos_search_pieces('2999000000011', 'training') = '[]'::jsonb, 'in transit: barcode';
  assert pos_search_pieces('ZZ.TILL.0001', 'live') = '[]'::jsonb, 'in transit: exact serial';
  assert pos_search_pieces(' zz.till. 0001 ', 'training') = '[]'::jsonb, 'in transit: serial, case and spaces';
  assert pos_search_pieces('2999000000042', 'training') = '[]'::jsonb, 'not received: barcode';
  assert pos_search_pieces('ZZ.TILL.0004', 'training') = '[]'::jsonb, 'not received: serial';

  -- by reference: the piece in stock and the reserved one, never the ones in transit or not received
  res := pos_search_pieces('ZZ-TILL-A', 'training');
  assert jsonb_array_length(res) = 2, 'reference: two pieces ' || res::text;
  assert not exists (select 1 from jsonb_array_elements(res) e where e->>'serial' in ('ZZ.TILL.0001', 'ZZ.TILL.0004')), 'no transit piece in the reference search';
  assert res->0->>'serial' = 'ZZ.TILL.0003' and (res->0->>'sellable')::boolean, 'in stock first, sellable';
  assert res->1->>'serial' = 'ZZ.TILL.0002' and res->1->>'state' = 'reserved' and not (res->1->>'sellable')::boolean, 'reserved shown, not sellable';
  -- the reserved one is still found by its serial and barcode
  assert jsonb_array_length(pos_search_pieces('ZZ.TILL.0002', 'training')) = 1, 'reserved by serial';
  assert jsonb_array_length(pos_search_pieces('2999000000028', 'live')) = 1, 'reserved by barcode';
  -- the piece in stock is found by serial
  assert pos_search_pieces('ZZ.TILL.0003', 'training')->0->>'piece_id' = v_s::text, 'in stock by serial';

  -- posting a piece in transit is still refused
  begin
    perform pos_post_sale(jsonb_build_object('walk_in', true, 'seller', 'Upl4 Rep',
      'lines', jsonb_build_array(jsonb_build_object('piece_id', v_t, 'price_uzs', 10000000, 'discount_pct', 0)),
      'payments', jsonb_build_array(jsonb_build_object('method', 'cash', 'amount', 10000000))), 'upl t4');
    assert false, 'a piece in transit was sold';
  exception when raise_exception then
    assert sqlerrm = 'piece ZZ.TILL.0001 is not in stock', sqlerrm;
  end;
  assert (select state = 'in_transit' from ops_pieces where piece_id = v_t), 'still in transit';

  -- arrives: now it shows
  perform ops_arrive(v_t, 'Alex');
  assert jsonb_array_length(pos_search_pieces('ZZ.TILL.0001', 'training')) = 1, 'after arriving: found by serial';
end $$;
select 'upl_t4 ok' as result;
rollback;

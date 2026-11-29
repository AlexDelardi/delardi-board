-- Stock upload, release 1, task 4 (additions): arrival date in Tashkent time; "Newest arrivals" counts a piece that
-- arrived without a receipt. Invented fixtures (brand "Zz Dates", ZZ-DAT-*). Rolled back.
begin;
do $$
declare v_p uuid; v_q uuid; v_r bigint; v_today date := (now() at time zone 'Asia/Tashkent')::date;
begin
  insert into cat_models(model_id, article, brand, category, retail_category, in_stock, model_name) values
    ('ZZ-DAT-A', 'ZZ-DAT-A', 'Zz Dates', 'jewellery', 'ring', false, 'Zz Dates A'),
    ('ZZ-DAT-B', 'ZZ-DAT-B', 'Zz Dates', 'jewellery', 'ring', false, 'Zz Dates B');
  insert into ops_receipts(supplier, arrival_date) values ('ZZ Supplier', '2026-02-01') returning receipt_id into v_r;
  insert into ops_pieces(store_id, brand, serial, model_id, state) values (1, 'Zz Dates', 'ZZ.DAT.0001', 'ZZ-DAT-A', 'in_transit');
  insert into ops_pieces(store_id, brand, serial, model_id, state, receipt_id) values (1, 'Zz Dates', 'ZZ.DAT.0002', 'ZZ-DAT-B', 'in_stock', v_r);
  select piece_id into v_p from ops_pieces where serial = 'ZZ.DAT.0001';
  assert (select latest_arrival_date is null from cat_models where model_id = 'ZZ-DAT-A'), 'in transit: no date';

  -- A: arrived_on is the Tashkent date
  perform ops_arrive(v_p, 'Alex');
  assert (select arrived_on = v_today from ops_pieces where piece_id = v_p), 'arrived_on is the Tashkent date';

  -- B: the piece that arrived without a receipt dates its design (the piece change refreshed it by itself)
  assert (select latest_arrival_date = v_today from cat_models where model_id = 'ZZ-DAT-A'),
         format('design A: %s', (select latest_arrival_date from cat_models where model_id = 'ZZ-DAT-A'));
  -- a receipt-dated piece keeps its receipt date, even with a later arrived_on
  update ops_pieces set arrived_on = '2026-11-01' where serial = 'ZZ.DAT.0002';
  perform cat_refresh_arrival_dates();
  assert (select latest_arrival_date = '2026-02-01' from cat_models where model_id = 'ZZ-DAT-B'), 'design B keeps the receipt date';
  -- a design with both: the latest of the two
  insert into ops_pieces(store_id, brand, serial, model_id, state, arrived_on) values (1, 'Zz Dates', 'ZZ.DAT.0003', 'ZZ-DAT-B', 'in_stock', '2026-03-05');
  assert (select latest_arrival_date = '2026-03-05' from cat_models where model_id = 'ZZ-DAT-B'), 'latest of receipt and arrived_on';
  -- a sold piece does not count
  update ops_pieces set state = 'sold' where serial = 'ZZ.DAT.0003';
  assert (select latest_arrival_date = '2026-02-01' from cat_models where model_id = 'ZZ-DAT-B'), 'sold piece ignored';
end $$;
select 'upl_t4b ok' as result;
rollback;

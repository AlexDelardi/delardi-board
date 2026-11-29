-- Stock upload, release 1, step 4: the till shows only what is in the boutique.
--   1. pos_search_pieces: a piece in transit or not received is left out of every kind of match (barcode, exact
--      serial, words). Other states (in stock, reserved, ...) behave as before; a reserved piece is still shown,
--      unsellable. pos_post_sale already refuses a piece that is not in stock.
--   2. ops_arrive_piece: arrived_on is the boutique's date (Tashkent, UTC+5), not the UTC date.
--   3. cat_refresh_arrival_dates: "Newest arrivals" also counts ops_pieces.arrived_on, for a piece in stock whose
--      receipt gives no date (or that has no receipt), so a piece that arrived without an arrival document counts.

-- 1. The till search.
do $do$
declare d text; n text;
begin
  d := pg_get_functiondef('public.pos_search_pieces(text,text)'::regprocedure);
  n := replace(d, 'where o.piece_id = any(v_ids)', 'where o.piece_id = any(v_ids) and o.state not in (''in_transit'', ''not_received'')');
  if n = d or position('o.state not in (''in_transit'', ''not_received'')' in n) = 0 then
    raise exception 'upl_4: pos_search_pieces not patched as expected';
  end if;
  execute n;
end $do$;

-- 2. Arrival date in Tashkent time.
do $do$
declare d text; n text;
begin
  d := pg_get_functiondef('public.ops_arrive_piece(uuid,text,text,text,text)'::regprocedure);
  n := replace(d, 'arrived_on = current_date', 'arrived_on = (now() at time zone ''Asia/Tashkent'')::date');
  if n = d or position('Asia/Tashkent' in n) = 0 then
    raise exception 'upl_4: ops_arrive_piece not patched as expected';
  end if;
  execute n;
end $do$;

-- 3. "Newest arrivals" sees pieces that arrived without a dated receipt.
do $do$
declare d text; n text;
begin
  d := pg_get_functiondef('public.cat_refresh_arrival_dates()'::regprocedure);
  n := replace(d, 'max(coalesce(r.arrival_date, r.invoice_date)) arr', 'max(coalesce(r.arrival_date, r.invoice_date, p.arrived_on)) arr');
  n := replace(n, 'from ops_pieces p join ops_receipts r using (receipt_id)', 'from ops_pieces p left join ops_receipts r on r.receipt_id = p.receipt_id');
  if position('p.arrived_on' in n) = 0 or position('left join ops_receipts' in n) = 0 then
    raise exception 'upl_4: cat_refresh_arrival_dates not patched as expected';
  end if;
  execute n;
end $do$;
select public.cat_refresh_arrival_dates();

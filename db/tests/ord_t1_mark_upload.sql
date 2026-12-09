-- To order, task 1: a row "Под заказ" in the Stock upload file marks a design's colour as orderable in the Catalogue
-- (no piece is created); "Снят с заказа" removes the mark. The Catalogue keeps a marked design through its loads.
-- Invented fixtures (brand "Zz Ordbrand", references ZZ-ORD-*, serials ZZ.ORD.*, user "ZZ Stocker"). Rolled back.
begin;
do $$
declare res jsonb; x jsonb; f jsonb; pl jsonb; v_rate numeric; v_p bigint; np int; nl int; v_since timestamptz; v_t text;
  base constant text[] := array['rows', 'update', 'same', 'pending', 'error', 'create', 'repriced'];
  rw constant jsonb := '{"Бренд":"Zz Ordbrand","Артикул":"ZZ-ORD-A","Код цвета":"YG","Цена продажи, долл":"800","Размер":" 50-60 "}'::jsonb;
  ord constant jsonb := '{"status":"Под заказ"}'::jsonb;
begin
  insert into board_users(name, signin_hash, can_view_stock, can_manage_stock) values ('ZZ Stocker', 'not-a-real-hash-ord-t1', true, true);
  v_rate := (select usd_shelf_rate from pos_settings where id = 1);
  v_p := round(800 * v_rate)::bigint;
  -- ZZ-ORD-A: colours WG and YG, one piece of WG in stock; ZZ-ORD-T: one piece in transit; ZZ-ORD-E: no piece
  insert into cat_models(model_id, article, brand, category, retail_category, in_stock, model_name)
    values ('ZZ-ORD-A', 'ZZ-ORD-A', 'Zz Ordbrand', 'jewellery', 'ring', false, 'Zz Ord ring'),
           ('ZZ-ORD-T', 'ZZ-ORD-T', 'Zz Ordbrand', 'jewellery', 'ring', false, 'Zz Ord transit ring'),
           ('ZZ-ORD-E', 'ZZ-ORD-E', 'Zz Ordbrand', 'jewellery', 'ring', false, 'Zz Ord empty ring');
  insert into cat_variants(variant_id, model_id, colour_code, in_stock, sort_order)
    values ('ZZ-ORD-A-WG', 'ZZ-ORD-A', 'WG', false, 1), ('ZZ-ORD-A-YG', 'ZZ-ORD-A', 'YG', false, 2),
           ('ZZ-ORD-T-WG', 'ZZ-ORD-T', 'WG', false, 1), ('ZZ-ORD-E-WG', 'ZZ-ORD-E', 'WG', false, 1);
  insert into ops_pieces(store_id, brand, serial, article, model_id, variant_id, state, price_uzs)
    values (1, 'Zz Ordbrand', 'ZZ.ORD.0001', 'ZZ-ORD-A', 'ZZ-ORD-A', 'ZZ-ORD-A-WG', 'in_stock', 5000000),
           (1, 'Zz Ordbrand', 'ZZ.ORD.0002', 'ZZ-ORD-T', 'ZZ-ORD-T', 'ZZ-ORD-T-WG', 'in_transit', 6000000);
  assert (select qty_stock = 1 and in_stock and price_min_uzs = 5000000 from cat_models where model_id = 'ZZ-ORD-A'), 'fixture: A in stock';

  -- stk_row_status
  assert stk_row_status('{"extra":{"status":"Под заказ"}}') = 'to_order', 'Под заказ';
  assert stk_row_status('{"extra":{"status":" to ORDER "}}') = 'to_order', ' to ORDER ';
  assert stk_row_status('{"extra":{"status":"Снят с заказа"}}') = 'off_order', 'Снят с заказа';
  assert stk_row_status('{"extra":{"status":"off order"}}') = 'off_order', 'off order';
  assert stk_row_status('{"extra":{"status":""}}') = 'in_stock', 'empty';

  np := (select count(*) from ops_pieces); nl := (stk_piece_list('{}')->>'count')::int;

  -- preview of a to-order row for ZZ-ORD-A / YG: status 'order', summary {"to_order":1}; nothing saved
  f := jsonb_build_object('file_name', 'ord t1 a.xlsx', 'rows', jsonb_build_array(jsonb_build_object('row', 2, 'colibri', rw, 'extra', ord)));
  res := stk_import(f, 'ZZ Stocker', false);
  x := res->'rows'->0;
  assert x->>'status' = 'order' and x->>'model_id' = 'ZZ-ORD-A' and x->>'variant_id' = 'ZZ-ORD-A-YG'
     and (x->>'order_price_uzs')::bigint = v_p and x->>'order_sizes' = '50-60' and not (x->>'new_design')::bool
     and not x ? 'new_brand' and not x ? 'new_colour', format('preview row: %s', x);
  assert ((res->'summary') - base) = '{"to_order":1}'::jsonb and (res->'summary'->>'error')::int = 0 and (res->'summary'->>'create')::int = 0,
         format('preview summary: %s', res->'summary');
  assert not (res->>'applied')::bool, 'preview';
  assert (select not to_order and order_price_uzs is null and order_sizes is null and to_order_since is null from cat_variants where variant_id = 'ZZ-ORD-A-YG'),
         'a preview saves nothing';
  assert (select not to_order from cat_models where model_id = 'ZZ-ORD-A'), 'a preview saves nothing (design)';

  -- apply
  res := stk_import(f, 'ZZ Stocker', true);
  assert (res->>'applied')::bool and ((res->'summary') - base) = '{"to_order":1}'::jsonb, format('apply: %s', res);
  assert (select to_order and order_price_uzs = v_p and order_sizes = '50-60' and to_order_by = 'ZZ Stocker' and to_order_since is not null
            from cat_variants where variant_id = 'ZZ-ORD-A-YG'),
         format('variant marked: %s', (select to_jsonb(v) from cat_variants v where variant_id = 'ZZ-ORD-A-YG'));
  assert (select not to_order from cat_variants where variant_id = 'ZZ-ORD-A-WG'), 'the other colour is not marked';
  assert (select to_order and order_price_min_uzs = v_p and order_price_max_uzs = v_p from cat_models where model_id = 'ZZ-ORD-A'),
         format('design marked: %s', (select to_jsonb(m) - 'search_text' from cat_models m where model_id = 'ZZ-ORD-A'));
  assert (select count(*) from ops_pieces) = np, 'no piece created';
  assert (select qty_stock = 1 and in_stock and price_min_uzs = 5000000 and price_max_uzs = 5000000 from cat_models where model_id = 'ZZ-ORD-A'),
         'stock, counts and prices untouched';
  assert (select qty_stock = 0 and not in_stock and qty_transit = 0 from cat_variants where variant_id = 'ZZ-ORD-A-YG'), 'the marked colour has no stock';

  -- avail_rank: in stock 0, only in transit 1, unmarked without pieces 3 (marked without pieces: 2, below)
  assert (select avail_rank from cat_models where model_id = 'ZZ-ORD-A') = 0, 'A: rank 0';
  assert (select avail_rank from cat_models where model_id = 'ZZ-ORD-T') = 1, 'T: rank 1';
  assert (select avail_rank from cat_models where model_id = 'ZZ-ORD-E') = 3, 'E: rank 3';
  -- the piece triggers keep the rank right: the transit piece arrives, the in-stock piece is sold
  update ops_pieces set state = 'in_stock' where serial = 'ZZ.ORD.0002';
  assert (select avail_rank from cat_models where model_id = 'ZZ-ORD-T') = 0, 'T arrived: rank 0';
  update ops_pieces set state = 'in_transit' where serial = 'ZZ.ORD.0002';
  assert (select avail_rank from cat_models where model_id = 'ZZ-ORD-T') = 1, 'T back in transit: rank 1';

  -- the same file again: 'same', no to_order key, to_order_since unchanged
  v_since := (select to_order_since from cat_variants where variant_id = 'ZZ-ORD-A-YG');
  res := stk_import(f, 'ZZ Stocker', false);
  assert res->'rows'->0->>'status' = 'same' and not (res->'summary' ? 'to_order') and (res->'summary'->>'same')::int = 1,
         format('again, preview: %s', res);
  res := stk_import(f, 'ZZ Stocker', true);
  assert res->'rows'->0->>'status' = 'same' and not (res->'summary' ? 'to_order'), format('again, apply: %s', res);
  assert (select to_order_since from cat_variants where variant_id = 'ZZ-ORD-A-YG') = v_since, 'to_order_since unchanged';

  -- empty price: order_price_uzs null (a change: 'order'); 'abc': error bad_price
  res := stk_import(jsonb_build_object('file_name', 'ord t1 b.xlsx', 'rows', jsonb_build_array(
    jsonb_build_object('row', 2, 'colibri', rw - 'Цена продажи, долл', 'extra', ord))), 'ZZ Stocker', true);
  assert res->'rows'->0->>'status' = 'order' and res->'rows'->0->'order_price_uzs' = 'null'::jsonb and (res->'summary'->>'to_order')::int = 1,
         format('empty price: %s', res);
  assert (select to_order and order_price_uzs is null and order_sizes = '50-60' and to_order_since = v_since from cat_variants where variant_id = 'ZZ-ORD-A-YG'),
         'empty price: price on request, mark kept';
  assert (select to_order and order_price_min_uzs is null and order_price_max_uzs is null from cat_models where model_id = 'ZZ-ORD-A'), 'design: price on request';
  res := stk_import(jsonb_build_object('file_name', 'ord t1 c.xlsx', 'rows', jsonb_build_array(
    jsonb_build_object('row', 2, 'colibri', rw || '{"Цена продажи, долл":"abc"}'::jsonb, 'extra', ord))), 'ZZ Stocker', false);
  assert res->'rows'->0->'errors' = '[{"code":"bad_price"}]'::jsonb, format('abc price: %s', res->'rows'->0);

  -- a row with a serial: order_has_serial; with Поставка: order_has_shipment; nothing saved for the whole file
  f := jsonb_build_object('file_name', 'ord t1 d.xlsx', 'rows', jsonb_build_array(
    jsonb_build_object('row', 2, 'colibri', rw || '{"Код цвета":"WG"}'::jsonb, 'extra', ord),
    jsonb_build_object('row', 3, 'colibri', rw || '{"Серийный номер":"ZZ.ORD.0001"}'::jsonb, 'extra', ord),
    jsonb_build_object('row', 4, 'colibri', rw, 'extra', ord || '{"shipment":"ZZ-SHIP-O9"}'::jsonb)));
  res := stk_import(f, 'ZZ Stocker', false);
  assert res->'rows'->0->>'status' = 'order', format('d row 2: %s', res->'rows'->0);
  assert res->'rows'->1->'errors' = '[{"code":"order_has_serial"}]'::jsonb, format('d row 3: %s', res->'rows'->1);
  assert res->'rows'->2->'errors' = '[{"code":"order_has_shipment"}]'::jsonb, format('d row 4: %s', res->'rows'->2);
  assert (res->'summary'->>'error')::int = 2, format('d summary: %s', res->'summary');
  begin perform stk_import(f, 'ZZ Stocker', true); assert false, 'a file with errors loaded';
  exception when raise_exception then assert sqlerrm like 'The file has 2 row(s) with errors.%', sqlerrm; end;
  assert (select not to_order from cat_variants where variant_id = 'ZZ-ORD-A-WG'), 'nothing saved';

  -- a new design with Категория 'Кольцо': created with its colour, marked, not "new" (new_since set); rank 2
  f := jsonb_build_object('file_name', 'ord t1 e.xlsx', 'rows', jsonb_build_array(
    jsonb_build_object('row', 2, 'colibri', '{"Бренд":"Zz Ordbrand","Артикул":"ZZ-ORD-NEW","Код цвета":"WG","Цена продажи, долл":"800","Размер":"17, 18"}'::jsonb,
                       'extra', ord || '{"category":"Кольцо","model_name":"Zz Ord new ring"}'::jsonb)));
  res := stk_import(f, 'ZZ Stocker', false);
  x := res->'rows'->0;
  assert x->>'status' = 'order' and (x->>'new_design')::bool and not (x->>'new_brand')::bool and x->>'model_id' = 'ZZ-ORD-NEW'
     and x->>'variant_id' = 'ZZ-ORD-NEW-WG' and x->>'order_sizes' = '17, 18', format('new design preview: %s', x);
  assert ((res->'summary') - base) = '{"to_order":1,"new_designs":1}'::jsonb, format('new design summary: %s', res->'summary');
  assert not exists (select 1 from cat_models where model_id = 'ZZ-ORD-NEW'), 'a preview creates no design';
  res := stk_import(f, 'ZZ Stocker', true);
  assert ((res->'summary') - base) = '{"to_order":1,"new_designs":1}'::jsonb, format('new design apply: %s', res->'summary');
  assert (select to_order and not is_new and new_since is not null and new_by = 'ZZ Stocker' and retail_category = 'ring' and model_name = 'Zz Ord new ring'
                 and order_price_min_uzs = v_p and avail_rank = 2 and not in_stock and qty_transit = 0
            from cat_models where model_id = 'ZZ-ORD-NEW'),
         format('new design: %s', (select to_jsonb(m) - 'search_text' from cat_models m where model_id = 'ZZ-ORD-NEW'));
  assert (select to_order and order_price_uzs = v_p and order_sizes = '17, 18' and colour_code = 'WG' and sources = '{upload}'
            from cat_variants where variant_id = 'ZZ-ORD-NEW-WG'), 'new colour marked';
  assert (select search_text like '%zz ord new ring%' or search_text like '%zz-ord-new%' from cat_models where model_id = 'ZZ-ORD-NEW'), 'found by search';
  assert not exists (select 1 from ops_pieces where model_id = 'ZZ-ORD-NEW'), 'no piece';
  -- again: same, nothing new
  res := stk_import(f, 'ZZ Stocker', false);
  assert res->'rows'->0->>'status' = 'same' and ((res->'summary') - base) = '{}'::jsonb, format('new design again: %s', res);
  -- a new colour of the new design (one-colour design, another code): created and marked
  res := stk_import(jsonb_build_object('file_name', 'ord t1 e2.xlsx', 'rows', jsonb_build_array(
    jsonb_build_object('row', 2, 'colibri', '{"Бренд":"Zz Ordbrand","Артикул":"ZZ-ORD-NEW","Код цвета":"RG"}'::jsonb, 'extra', ord))), 'ZZ Stocker', true);
  assert res->'rows'->0->>'status' = 'order' and (res->'rows'->0->>'new_colour')::bool and ((res->'summary') - base) = '{"to_order":1,"new_colours":1}'::jsonb,
         format('new colour: %s', res);
  assert (select to_order and order_price_uzs is null and order_sizes is null from cat_variants where variant_id = 'ZZ-ORD-NEW-RG'), 'new colour marked';
  assert (select order_price_min_uzs = v_p and order_price_max_uzs = v_p and variant_count = 2 from cat_models where model_id = 'ZZ-ORD-NEW'),
         'the design price range is that of its priced marked colours';
  -- without a category: design_needs_category
  res := stk_import(jsonb_build_object('file_name', 'ord t1 f.xlsx', 'rows', jsonb_build_array(
    jsonb_build_object('row', 2, 'colibri', '{"Бренд":"Zz Ordbrand","Артикул":"ZZ-ORD-NOCAT","Код цвета":"WG"}'::jsonb, 'extra', ord))), 'ZZ Stocker', false);
  assert res->'rows'->0->'errors' = '[{"code":"design_needs_category"}]'::jsonb, format('no category: %s', res->'rows'->0);
  -- no brand, no reference
  res := stk_import(jsonb_build_object('file_name', 'ord t1 f2.xlsx', 'rows', jsonb_build_array(
    jsonb_build_object('row', 2, 'colibri', '{"Артикул":"ZZ-ORD-A","Код цвета":"WG"}'::jsonb, 'extra', ord),
    jsonb_build_object('row', 3, 'colibri', '{"Бренд":"Zz Ordbrand","Код цвета":"WG"}'::jsonb, 'extra', ord))), 'ZZ Stocker', false);
  assert res->'rows'->0->'errors' = '[{"code":"no_brand"}]'::jsonb and res->'rows'->1->'errors' = '[{"code":"no_article"}]'::jsonb,
         format('no brand / reference: %s', res->'rows');
  -- a colour that cannot be told on a two-colour design: colour_unclear
  res := stk_import(jsonb_build_object('file_name', 'ord t1 f3.xlsx', 'rows', jsonb_build_array(
    jsonb_build_object('row', 2, 'colibri', '{"Бренд":"Zz Ordbrand","Артикул":"ZZ-ORD-A"}'::jsonb, 'extra', ord))), 'ZZ Stocker', false);
  assert res->'rows'->0->'errors' = '[{"code":"colour_unclear"}]'::jsonb, format('colour unclear: %s', res->'rows'->0);

  -- one file with an in-transit row and a to-order row of the same new design: one piece in transit, the mark, is_new
  res := stk_import(jsonb_build_object('file_name', 'ord t1 g.xlsx', 'rows', jsonb_build_array(
    jsonb_build_object('row', 2, 'colibri', '{"Бренд":"Zz Ordbrand","Артикул":"ZZ-ORD-MIX","Код цвета":"YG","Цена продажи, долл":"800"}'::jsonb, 'extra', ord || '{"category":"Кольцо"}'::jsonb),
    jsonb_build_object('row', 3, 'colibri', '{"Бренд":"Zz Ordbrand","Артикул":"ZZ-ORD-MIX","Код цвета":"WG"}'::jsonb,
                       'extra', '{"status":"В пути","shipment":"ZZ-SHIP-O1","category":"Кольцо"}'::jsonb))), 'ZZ Stocker', true);
  assert ((res->'summary') - base) = '{"to_order":1,"in_transit":1,"new_designs":1}'::jsonb and (res->'summary'->>'create')::int = 1,
         format('mixed: %s', res->'summary');
  assert (select count(*) from ops_pieces where model_id = 'ZZ-ORD-MIX') = 1
     and (select state = 'in_transit' and variant_id = 'ZZ-ORD-MIX-WG' from ops_pieces where model_id = 'ZZ-ORD-MIX'), 'one piece in transit';
  assert (select to_order and order_price_uzs = v_p from cat_variants where variant_id = 'ZZ-ORD-MIX-YG')
     and (select not to_order from cat_variants where variant_id = 'ZZ-ORD-MIX-WG'), 'the mark on YG only';
  assert (select is_new and to_order and qty_transit = 1 and avail_rank = 1 from cat_models where model_id = 'ZZ-ORD-MIX'),
         format('mixed design: %s', (select to_jsonb(m) - 'search_text' from cat_models m where model_id = 'ZZ-ORD-MIX'));
  np := (select count(*) from ops_pieces); nl := (stk_piece_list('{}')->>'count')::int;

  -- off order for YG: mark, price, sizes cleared, summary {"off_order":1}; again: 'same'; unknown reference: order_not_found
  f := jsonb_build_object('file_name', 'ord t1 h.xlsx', 'rows', jsonb_build_array(
    jsonb_build_object('row', 2, 'colibri', '{"Бренд":"Zz Ordbrand","Артикул":"ZZ-ORD-A","Код цвета":"YG"}'::jsonb, 'extra', '{"status":"Снят с заказа"}'::jsonb)));
  res := stk_import(f, 'ZZ Stocker', false);
  assert res->'rows'->0->>'status' = 'order_off' and res->'rows'->0->>'variant_id' = 'ZZ-ORD-A-YG' and ((res->'summary') - base) = '{"off_order":1}'::jsonb,
         format('off preview: %s', res);
  assert (select to_order from cat_variants where variant_id = 'ZZ-ORD-A-YG'), 'off preview saves nothing';
  res := stk_import(f, 'ZZ Stocker', true);
  assert ((res->'summary') - base) = '{"off_order":1}'::jsonb, format('off apply: %s', res->'summary');
  assert (select not to_order and order_price_uzs is null and order_sizes is null and to_order_since is null and to_order_by is null
            from cat_variants where variant_id = 'ZZ-ORD-A-YG'), 'mark, price, sizes, since and by cleared';
  assert (select not to_order and order_price_min_uzs is null and order_price_max_uzs is null and avail_rank = 0 from cat_models where model_id = 'ZZ-ORD-A'),
         'design mark cleared';
  res := stk_import(f, 'ZZ Stocker', false);
  assert res->'rows'->0->>'status' = 'same' and ((res->'summary') - base) = '{}'::jsonb, format('off again: %s', res);
  res := stk_import(jsonb_build_object('file_name', 'ord t1 i.xlsx', 'rows', jsonb_build_array(
    jsonb_build_object('row', 2, 'colibri', '{"Бренд":"Zz Ordbrand","Артикул":"ZZ-ORD-NOPE","Код цвета":"YG"}'::jsonb, 'extra', '{"status":"off order"}'::jsonb),
    jsonb_build_object('row', 3, 'colibri', '{"Бренд":"Zz Ordbrand","Артикул":"ZZ-ORD-A","Код цвета":"RG"}'::jsonb, 'extra', '{"status":"off order"}'::jsonb))),
    'ZZ Stocker', false);
  assert res->'rows'->0->'errors' = '[{"code":"order_not_found"}]'::jsonb, format('off unknown design: %s', res->'rows'->0);
  assert res->'rows'->1->'errors' = '[{"code":"order_not_found"}]'::jsonb, format('off unknown colour: %s', res->'rows'->1);

  -- two rows of one file that mark or unmark the same colour: each is an error order_repeated; nothing saved
  f := jsonb_build_object('file_name', 'ord t1 r.xlsx', 'rows', jsonb_build_array(
    jsonb_build_object('row', 2, 'colibri', rw, 'extra', ord),
    jsonb_build_object('row', 3, 'colibri', '{"Бренд":"Zz Ordbrand","Артикул":"ZZ-ORD-A","Код цвета":"yg"}'::jsonb, 'extra', '{"status":"Снят с заказа"}'::jsonb),
    jsonb_build_object('row', 4, 'colibri', rw || '{"Код цвета":"WG"}'::jsonb, 'extra', ord),
    jsonb_build_object('row', 5, 'colibri', '{"Бренд":"Zz Ordbrand","Артикул":"ZZ-ORD-REP","Код цвета":"WG"}'::jsonb, 'extra', ord || '{"category":"Кольцо"}'::jsonb),
    jsonb_build_object('row', 6, 'colibri', '{"Бренд":"zz ordbrand","Артикул":"ZZ ORD REP","Код цвета":"wg"}'::jsonb, 'extra', ord || '{"category":"Кольцо"}'::jsonb),
    jsonb_build_object('row', 7, 'colibri', '{"Бренд":"Zz Ordbrand","Артикул":"ZZ-ORD-REP","Код цвета":"YG"}'::jsonb, 'extra', ord || '{"category":"Кольцо"}'::jsonb)));
  res := stk_import(f, 'ZZ Stocker', false);
  assert res->'rows'->0->'errors' = '[{"code":"order_repeated"}]'::jsonb and res->'rows'->1->'errors' = '[{"code":"order_repeated"}]'::jsonb,
         format('repeated, existing colour: %s', res->'rows');
  assert res->'rows'->2->>'status' = 'order' and res->'rows'->5->>'status' = 'order', format('not repeated: %s', res->'rows');
  assert res->'rows'->3->'errors' = '[{"code":"order_repeated"}]'::jsonb and res->'rows'->4->'errors' = '[{"code":"order_repeated"}]'::jsonb,
         format('repeated, new design: %s', res->'rows');
  assert (res->'summary'->>'error')::int = 4, format('repeated summary: %s', res->'summary');
  begin perform stk_import(f, 'ZZ Stocker', true); assert false, 'a file with repeated rows loaded';
  exception when raise_exception then assert sqlerrm like 'The file has 4 row(s) with errors.%', sqlerrm; end;
  assert (select not to_order from cat_variants where variant_id = 'ZZ-ORD-A-WG') and not exists (select 1 from cat_models where model_id = 'ZZ-ORD-REP'),
         'repeated: nothing saved';

  -- the till's search finds no to-order design; the Stock list is unchanged by to-order loads
  assert pos_search_pieces('ZZ-ORD-NEW', 'training') = '[]'::jsonb, 'till search';
  assert (select count(*) from ops_pieces) = np and (stk_piece_list('{}')->>'count')::int = nl, 'stock list unchanged';

  -- an ordinary file (no to-order rows) has the summary keys of today
  res := stk_import(jsonb_build_object('file_name', 'ord t1 j.xlsx', 'rows', jsonb_build_array(
    jsonb_build_object('row', 2, 'colibri', '{"Бренд":"Zz Ordbrand","Артикул":"ZZ-ORD-A","Серийный номер":"ZZ.ORD.0001","Код цвета":"WG"}'::jsonb, 'extra', '{}'::jsonb))),
    'ZZ Stocker', false);
  assert (select array_agg(k order by k) from jsonb_object_keys(res->'summary') k) = (select array_agg(k order by k) from unnest(base) k),
         format('ordinary summary: %s', res->'summary');

  -- a Catalogue load whose payload lacks ZZ-ORD-NEW and lacks ZZ-ORD-A's YG colour: both still there, still marked
  perform stk_import(jsonb_build_object('file_name', 'ord t1 k.xlsx', 'rows', jsonb_build_array(jsonb_build_object('row', 2, 'colibri', rw, 'extra', ord))),
                     'ZZ Stocker', true);
  assert (select to_order from cat_variants where variant_id = 'ZZ-ORD-A-YG'), 'marked again';
  -- a marked design Colibri used to list (new_since null), absent from the load
  insert into cat_models(model_id, article, brand, category, retail_category, in_stock, model_name)
    values ('ZZ-ORD-COL', 'ZZ-ORD-COL', 'Zz Ordbrand', 'jewellery', 'ring', false, 'Zz Ord colibri ring');
  insert into cat_variants(variant_id, model_id, colour_code, in_stock, sort_order, to_order, order_price_uzs, order_sizes, to_order_since, to_order_by)
    values ('ZZ-ORD-COL-WG', 'ZZ-ORD-COL', 'WG', false, 1, true, 1234000, '16', now(), 'ZZ Stocker');
  perform cat_refresh_to_order(array['ZZ-ORD-COL']);
  assert (select to_order and new_since is null and avail_rank = 2 from cat_models where model_id = 'ZZ-ORD-COL'), 'fixture: COL marked';
  pl := jsonb_build_object('built', 'ord t1',
    'models', jsonb_build_array(
      jsonb_build_object('model_id', 'ZZ-ORD-A', 'article', 'ZZ-ORD-A', 'brand', 'Zz Ordbrand',
        'brand_raw', jsonb_build_array('Zz Ordbrand'), 'category', 'jewellery', 'retail_category', 'ring', 'model_name', 'Zz Ord ring',
        'in_stock', false, 'qty_stock', 0, 'arrival_years', '[]'::jsonb, 'variant_count', 1, 'completeness', 0, 'missing_crucial', '[]'::jsonb,
        'has_unconfirmed', false, 'metal_keys', '[]'::jsonb, 'stone_keys', '[]'::jsonb, 'size_keys', '[]'::jsonb, 'qty_transit', 0),
      jsonb_build_object('model_id', 'ZZ-ORD-LOAD', 'article', 'ZZ-ORD-LOAD', 'brand', 'Zz Ordbrand',
        'brand_raw', jsonb_build_array('Zz Ordbrand'), 'category', 'jewellery', 'retail_category', 'ring', 'model_name', 'Zz Ord loaded',
        'in_stock', false, 'qty_stock', 0, 'arrival_years', '[]'::jsonb, 'variant_count', 1, 'completeness', 0, 'missing_crucial', '[]'::jsonb,
        'has_unconfirmed', false, 'metal_keys', '[]'::jsonb, 'stone_keys', '[]'::jsonb, 'size_keys', '[]'::jsonb, 'qty_transit', 0)),
    'variants', jsonb_build_array(
      jsonb_build_object('variant_id', 'ZZ-ORD-A-WG', 'model_id', 'ZZ-ORD-A', 'colour_code', 'WG', 'in_stock', false, 'qty_stock', 0, 'qty_in', 0,
        'qty_sold', 0, 'arrival_years', '[]'::jsonb, 'found_online', false, 'sources', '[]'::jsonb, 'sort_order', 1, 'qty_transit', 0),
      jsonb_build_object('variant_id', 'ZZ-ORD-LOAD-V1', 'model_id', 'ZZ-ORD-LOAD', 'in_stock', false, 'qty_stock', 0, 'qty_in', 0,
        'qty_sold', 0, 'arrival_years', '[]'::jsonb, 'found_online', false, 'sources', '[]'::jsonb, 'sort_order', 1, 'qty_transit', 0)),
    'pieces', '[]'::jsonb, 'attributes', '[]'::jsonb, 'links', '[]'::jsonb, 'expected', '[]'::jsonb);
  perform cat_load(pl, 'ord t1');
  assert (select to_order and order_price_min_uzs = v_p and order_price_max_uzs = v_p from cat_models where model_id = 'ZZ-ORD-NEW'),
         format('ZZ-ORD-NEW kept, marked: %s', (select to_jsonb(m) - 'search_text' from cat_models m where model_id = 'ZZ-ORD-NEW'));
  assert (select count(*) from cat_variants where model_id = 'ZZ-ORD-NEW' and to_order) = 2, 'its colours kept, marked';
  assert (select to_order and order_price_uzs = v_p and order_sizes = '50-60' and to_order_by = 'ZZ Stocker' from cat_variants where variant_id = 'ZZ-ORD-A-YG'),
         'A YG kept, marked';
  assert (select to_order and order_price_min_uzs = v_p and order_price_max_uzs = v_p
                 and avail_rank = case when in_stock then 0 when qty_transit > 0 then 1 else 2 end from cat_models where model_id = 'ZZ-ORD-A'),
         format('A in the load keeps its mark: %s', (select to_jsonb(m) - 'search_text' from cat_models m where model_id = 'ZZ-ORD-A'));
  assert (select not to_order and avail_rank = 3 and order_price_min_uzs is null from cat_models where model_id = 'ZZ-ORD-LOAD')
     and (select not to_order and order_price_uzs is null from cat_variants where variant_id = 'ZZ-ORD-LOAD-V1'), 'a loaded design: defaults';
  assert (select hidden and gone_since is not null from cat_models where model_id = 'ZZ-ORD-E'), 'an ordinary design not in the load is hidden as gone (cat_w3_1; it was removed before)';
  assert (select to_order and order_price_min_uzs = 1234000 and order_price_max_uzs = 1234000 and avail_rank = 2 from cat_models where model_id = 'ZZ-ORD-COL'),
         format('a marked Colibri design absent from the load is kept: %s', (select to_jsonb(m) - 'search_text' from cat_models m where model_id = 'ZZ-ORD-COL'));
  assert (select to_order and order_price_uzs = 1234000 and order_sizes = '16' and to_order_by = 'ZZ Stocker' from cat_variants where variant_id = 'ZZ-ORD-COL-WG'),
         'its marked colour kept, with price and sizes';

  -- a size fold in a Catalogue load keeps the marks: ZZRING052 (WG marked at 7, RG marked at 9) folds into ZZRING054 (in stock, WG unmarked)
  insert into cat_size_coded_brands(brand) values ('Zz Sizer') on conflict do nothing;
  insert into cat_models(model_id, article, brand, category, retail_category, in_stock, model_name)
    values ('ZZRING052', 'ZZRING052', 'Zz Sizer', 'jewellery', 'ring', false, 'Zz Sizer ring'),
           ('ZZRING054', 'ZZRING054', 'Zz Sizer', 'jewellery', 'ring', true, 'Zz Sizer ring');
  insert into cat_variants(variant_id, model_id, colour_code, in_stock, sort_order, to_order, order_price_uzs, order_sizes, to_order_since, to_order_by)
    values ('ZZRING052-WG', 'ZZRING052', 'WG', false, 1, true, 7, '52', now(), 'ZZ Stocker'),
           ('ZZRING052-RG', 'ZZRING052', 'RG', false, 2, true, 9, '52-54', now(), 'ZZ Stocker'),
           ('ZZRING054-WG', 'ZZRING054', 'WG', true, 1, false, null, null, null, null);
  insert into ops_pieces(store_id, brand, serial, article, model_id, variant_id, state, price_uzs, size)
    values (1, 'Zz Sizer', 'ZZ.SIZ.0001', 'ZZRING054', 'ZZRING054', 'ZZRING054-WG', 'in_stock', 100, '54');
  perform cat_refresh_to_order(array['ZZRING052', 'ZZRING054']);
  pl := jsonb_build_object('built', 'ord t1 fold',
    'models', (select jsonb_agg(jsonb_build_object('model_id', id, 'article', id, 'brand', 'Zz Sizer',
        'brand_raw', jsonb_build_array('Zz Sizer'), 'category', 'jewellery', 'retail_category', 'ring', 'model_name', 'Zz Sizer ring',
        'in_stock', id = 'ZZRING054', 'qty_stock', (id = 'ZZRING054')::int, 'arrival_years', '[]'::jsonb, 'variant_count', 1, 'completeness', 0,
        'missing_crucial', '[]'::jsonb, 'has_unconfirmed', false, 'metal_keys', '[]'::jsonb, 'stone_keys', '[]'::jsonb, 'size_keys', '[]'::jsonb, 'qty_transit', 0))
        from unnest(array['ZZRING052', 'ZZRING054']) id),
    'variants', (select jsonb_agg(jsonb_build_object('variant_id', v, 'model_id', left(v, 9), 'colour_code', right(v, 2), 'in_stock', v = 'ZZRING054-WG',
        'qty_stock', (v = 'ZZRING054-WG')::int, 'qty_in', 0, 'qty_sold', 0, 'arrival_years', '[2025]'::jsonb, 'found_online', false, 'sources', '[]'::jsonb,
        'sort_order', 1, 'qty_transit', 0))
        from unnest(array['ZZRING052-WG', 'ZZRING052-RG', 'ZZRING054-WG']) v),
    'pieces', '[{"serial":"ZZ.SIZ.0001","variant_id":"ZZRING054-WG","size":"54","price_uzs":100}]'::jsonb,
    'attributes', '[]'::jsonb, 'links', '[]'::jsonb, 'expected', '[]'::jsonb);
  -- a second load in this one transaction: the first load's scratch tables (dropped at commit in real use) go first
  for v_t in select c.relname from pg_class c where c.relnamespace = pg_my_temp_schema() and c.relkind = 'r' loop
    execute format('drop table %I', v_t);
  end loop;
  perform set_config('client_min_messages', 'warning', true);   -- the rebuilds' "does not exist, skipping" notices
  perform cat_load(pl, 'ord t1 fold');
  assert not exists (select 1 from cat_models where model_id = 'ZZRING052'), 'ZZRING052 folded';
  assert (select to_order and order_price_uzs = 7 and order_sizes = '52' and to_order_by = 'ZZ Stocker' and to_order_since is not null
            from cat_variants where variant_id = 'ZZRING054-WG'),
         format('the surviving WG carries the mark: %s', (select to_jsonb(v) from cat_variants v where variant_id = 'ZZRING054-WG'));
  assert (select model_id = 'ZZRING054' and to_order and order_price_uzs = 9 from cat_variants where variant_id = 'ZZRING052-RG'), 'RG moved, marked';
  assert (select to_order and order_price_min_uzs = 7 and order_price_max_uzs = 9 and avail_rank = 0 from cat_models where model_id = 'ZZRING054'),
         format('the folded design is to order: %s', (select to_jsonb(m) - 'search_text' from cat_models m where model_id = 'ZZRING054'));

  -- closed to the API roles
  assert not has_function_privilege('anon', 'public.cat_refresh_to_order(text[])', 'execute')
     and not has_function_privilege('authenticated', 'public.cat_refresh_to_order(text[])', 'execute'), 'closed';
end $$;
select 'ord_t1 ok' as result;
rollback;

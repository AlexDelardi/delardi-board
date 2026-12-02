-- To order, step 3a review fixes (20261207_ord_3b_review_fixes.sql), one block per item (F2, F3, F4, F5, F8, F9).
-- Invented fixtures (brands "Zz Fixbrand…", references ZZ-FIX-*, serials ZZ.FIX.*, user "ZZ Fixer"). Rolled back.
begin;
do $$
declare res jsonb; f jsonb; v_rows jsonb; v_plan text; v_err text; ids text[]; ids2 text[]; v_run bigint;
  hb constant jsonb := '{"brands":["Zz Fixhide"]}'::jsonb;
  v2base constant jsonb := '{"category":null,"types":[],"brands":["Zz Fixprice"],"collections":[],"availability":"all","materials":[],"stone_types":[],"stone_presence":null,"movements":[],"case_diameters_mm":[],"case_unspecified":false,"sizes":[],"genders":[],"price_min_uzs":null,"price_max_uzs":null,"q":"","incomplete":false}'::jsonb;
begin
  insert into board_users(name, signin_hash, can_view_stock, can_manage_stock) values ('ZZ Fixer', 'not-a-real-hash-ord-t3b', true, true);

  -- F2. The design lookup uses an index on exactly what stk_row_design compares
  assert to_regclass('public.cat_models_design_key') is not null and to_regclass('public.cat_article_alias_key') is not null, 'F2: the indexes';
  assert position($s$regexp_replace(upper(m.article), '[^0-9A-ZА-Я]', '', 'g') = v_akey$s$ in pg_get_functiondef('public.stk_row_design(text,text,jsonb)'::regprocedure)) > 0,
         'F2: stk_row_design compares the indexed expression';
  assert (select 'jit=off' = any(proconfig) from pg_proc where oid = 'public.stk_import(jsonb,text,boolean)'::regprocedure), 'F2: stk_import runs without JIT';
  set local enable_seqscan = off;
  execute $q$explain select m.model_id from cat_models m
            where ops_brand_key(m.brand) = 'zzfixbrand' and regexp_replace(upper(m.article), '[^0-9A-ZА-Я]', '', 'g') = 'ZZFIXA'$q$ into v_plan;
  assert v_plan like '%cat_models_design_key%', format('F2: the lookup can use the index: %s', v_plan);
  reset enable_seqscan;

  -- F2. stk_order_key with the design given is the same as finding it
  insert into cat_models(model_id, article, brand, category, retail_category, in_stock, model_name)
    values ('ZZ-FIX-A', 'ZZ-FIX-A', 'Zz Fixbrand', 'jewellery', 'ring', false, 'Zz Fix ring');
  insert into cat_variants(variant_id, model_id, colour_code, in_stock, sort_order) values ('ZZ-FIX-A-WG', 'ZZ-FIX-A', 'WG', false, 1);
  assert stk_order_key('Zz Fixbrand', 'zz fix a', '{"colibri":{"Код цвета":"WG"}}', stk_row_design('Zz Fixbrand', 'zz fix a', '{"colibri":{"Код цвета":"WG"}}'))
         = 'V|ZZ-FIX-A-WG', 'F2: order key, colour known';
  assert stk_order_key('Zz Fixbrand', 'ZZ-FIX-A', '{"colibri":{"Код цвета":"YG"}}') = 'C|ZZ-FIX-A|YG', 'F2: order key, new colour (three-argument form)';
  assert stk_order_key('Zz Fixbrand', 'ZZ-FIX-NEW', '{"colibri":{"Код цвета":"YG"}}', stk_row_design('Zz Fixbrand', 'ZZ-FIX-NEW', '{}'))
         = 'N|zzfixbrand|ZZFIXNEW|YG', 'F2: order key, new design';

  -- F2. A file may carry at most 500 to-order rows (to order or off order); 500 is allowed
  v_rows := (select jsonb_agg(jsonb_build_object('row', i + 1, 'colibri', jsonb_build_object('Бренд', 'Zz Fixbrand', 'Артикул', 'ZZ-FIX-GONE-' || i),
                                                 'extra', jsonb_build_object('status', case when i % 2 = 0 then 'Снят с заказа' else 'Off order' end)))
               from generate_series(1, 500) i);
  res := stk_import(jsonb_build_object('file_name', 'zz cap.xlsx', 'rows', v_rows), 'ZZ Fixer', false);
  assert (res->'summary'->>'error')::int = 500 and res->'rows'->0->'errors' = '[{"code":"order_not_found"}]'::jsonb, format('F2: 500 rows are read: %s', res->'summary');
  v_err := null;
  begin
    perform stk_import(jsonb_build_object('file_name', 'zz cap.xlsx', 'rows', v_rows || jsonb_build_array(jsonb_build_object('row', 502,
              'colibri', '{"Бренд":"Zz Fixbrand","Артикул":"ZZ-FIX-A"}'::jsonb, 'extra', '{"status":"Под заказ"}'::jsonb))), 'ZZ Fixer', false);
  exception when raise_exception then v_err := sqlerrm;
  end;
  assert v_err = 'The file has more than 500 to-order rows. Split it.', format('F2: 501 to-order rows: %s', v_err);
  -- rows in stock do not count towards the cap
  v_err := null;
  begin
    perform stk_import(jsonb_build_object('file_name', 'zz cap.xlsx', 'rows', v_rows || jsonb_build_array(jsonb_build_object('row', 502,
              'colibri', '{"Бренд":"Zz Fixbrand","Артикул":"ZZ-FIX-A","Серийный номер":"ZZ.FIX.0001"}'::jsonb, 'extra', '{}'::jsonb))), 'ZZ Fixer', false);
  exception when raise_exception then v_err := sqlerrm;
  end;
  assert v_err is null, format('F2: a row in stock is not a to-order row: %s', v_err);

  -- F2. The apply rebuilds the search text and v1 facets of the designs it changed only; the no-argument forms still
  --     rebuild every design
  insert into cat_expected_keys(category, key, section, crucial, sort_order) values ('jewellery', 'metal', 'zz', false, 1) on conflict do nothing;
  update cat_models set search_text = 'zz stale', metal_keys = '{zz_stale}' where model_id = 'ZZ-FIX-A';
  res := stk_import(jsonb_build_object('file_name', 'zz scope.xlsx', 'rows', jsonb_build_array(jsonb_build_object('row', 2,
           'colibri', '{"Бренд":"Zz Fixbrand","Артикул":"ZZ-FIX-S","Код цвета":"YG"}'::jsonb,
           'extra', '{"status":"Под заказ","category":"Кольцо","metal":"Zz yellow gold"}'::jsonb))), 'ZZ Fixer', true);
  assert (res->>'applied')::bool and res->'rows'->0->>'status' = 'order', format('F2 scope: apply %s', res);
  assert (select search_text like '%zz-fix-s%' and metal_keys = '{yellow_gold}' from cat_models where model_id = 'ZZ-FIX-S'),
         format('F2 scope: the new design is searchable and faceted: %s', (select to_jsonb(m) from cat_models m where model_id = 'ZZ-FIX-S'));
  assert (select search_text = 'zz stale' and metal_keys = '{zz_stale}' from cat_models where model_id = 'ZZ-FIX-A'), 'F2 scope: another design is not rebuilt';
  perform cat_rebuild_search(); perform cat_rebuild_facets();
  assert (select search_text like '%zz-fix-a%' and metal_keys = '{white_gold}' from cat_models where model_id = 'ZZ-FIX-A'),
         format('F2: the no-argument rebuilds still reach every design: %s', (select to_jsonb(m) - 'search_text' from cat_models m where model_id = 'ZZ-FIX-A'));

  -- F3. cat_models.list_price_min_uzs / list_price_max_uzs: the order prices for a design to order (avail_rank 2), the
  --     piece prices otherwise; the v1 price filter and price sorts read them, and agree with the v2 engine.
  --     P1 a piece in stock 5 000 000; P2 to order, 8 000 000; P3 to order, price on request; P4 sold out, last price 3 000 000
  insert into cat_models(model_id, article, brand, category, retail_category, in_stock, model_name, price_min_uzs, price_max_uzs)
    values ('ZZ-FIX-P1', 'ZZ-FIX-P1', 'Zz Fixprice', 'jewellery', 'ring', false, 'Zz P1', null, null),
           ('ZZ-FIX-P2', 'ZZ-FIX-P2', 'Zz Fixprice', 'jewellery', 'ring', false, 'Zz P2', null, null),
           ('ZZ-FIX-P3', 'ZZ-FIX-P3', 'Zz Fixprice', 'jewellery', 'ring', false, 'Zz P3', null, null),
           ('ZZ-FIX-P4', 'ZZ-FIX-P4', 'Zz Fixprice', 'jewellery', 'ring', false, 'Zz P4', 3000000, 3000000);
  insert into cat_variants(variant_id, model_id, colour_code, in_stock, sort_order, price_uzs)
    values ('ZZ-FIX-P1-WG', 'ZZ-FIX-P1', 'WG', false, 1, null), ('ZZ-FIX-P2-WG', 'ZZ-FIX-P2', 'WG', false, 1, null),
           ('ZZ-FIX-P3-WG', 'ZZ-FIX-P3', 'WG', false, 1, null), ('ZZ-FIX-P4-WG', 'ZZ-FIX-P4', 'WG', false, 1, 3000000);
  insert into ops_pieces(store_id, brand, serial, article, model_id, variant_id, state, price_uzs)
    values (1, 'Zz Fixprice', 'ZZ.FIX.P1', 'ZZ-FIX-P1', 'ZZ-FIX-P1', 'ZZ-FIX-P1-WG', 'in_stock', 5000000);
  update cat_variants set to_order = true, order_price_uzs = case variant_id when 'ZZ-FIX-P2-WG' then 8000000 end
   where variant_id in ('ZZ-FIX-P2-WG', 'ZZ-FIX-P3-WG');
  perform cat_refresh_to_order(array['ZZ-FIX-P2', 'ZZ-FIX-P3']);
  perform cat_rebuild_facets_v2();
  assert (select jsonb_object_agg(model_id, jsonb_build_array(list_price_min_uzs, list_price_max_uzs)) from cat_models where brand = 'Zz Fixprice')
         = '{"ZZ-FIX-P1":[5000000,5000000],"ZZ-FIX-P2":[8000000,8000000],"ZZ-FIX-P3":[null,null],"ZZ-FIX-P4":[3000000,3000000]}'::jsonb,
         format('F3: list prices: %s', (select jsonb_object_agg(model_id, jsonb_build_array(list_price_min_uzs, list_price_max_uzs)) from cat_models where brand = 'Zz Fixprice'));
  -- the v1 filter (catalogue-api: list_price_max_uzs >= from, list_price_min_uzs <= to) around the order price
  ids := array(select model_id from cat_models where brand = 'Zz Fixprice' and list_price_max_uzs >= 7500000 and list_price_min_uzs <= 8500000);
  assert ids = array['ZZ-FIX-P2'], format('F3: v1 price range finds the design to order: %s', ids);
  res := cat_filter_v2(jsonb_build_object('action', 'list', 'filters', v2base || '{"price_min_uzs":7500000,"price_max_uzs":8500000}', 'sort', 'brand', 'limit', 60, 'offset', 0));
  ids2 := array(select e->>'model_id' from jsonb_array_elements(res->'rows') e);
  assert ids2 = array['ZZ-FIX-P2'], format('F3: v2 price range finds it too: %s', ids2);
  -- the same order in both engines (v1: catalogue-api's SORTS)
  ids := array(select model_id from cat_models where brand = 'Zz Fixprice' order by list_price_min_uzs asc nulls last, model_id asc);
  res := cat_filter_v2(jsonb_build_object('action', 'list', 'filters', v2base, 'sort', 'price_asc', 'limit', 60, 'offset', 0));
  ids2 := array(select e->>'model_id' from jsonb_array_elements(res->'rows') e);
  assert ids = array['ZZ-FIX-P4', 'ZZ-FIX-P1', 'ZZ-FIX-P2', 'ZZ-FIX-P3'] and ids2 = ids, format('F3: price ascending, v1 %s, v2 %s', ids, ids2);
  ids := array(select model_id from cat_models where brand = 'Zz Fixprice' order by list_price_max_uzs desc nulls last, model_id asc);
  res := cat_filter_v2(jsonb_build_object('action', 'list', 'filters', v2base, 'sort', 'price_desc', 'limit', 60, 'offset', 0));
  ids2 := array(select e->>'model_id' from jsonb_array_elements(res->'rows') e);
  assert ids = array['ZZ-FIX-P2', 'ZZ-FIX-P1', 'ZZ-FIX-P4', 'ZZ-FIX-P3'] and ids2 = ids, format('F3: price descending, v1 %s, v2 %s', ids, ids2);
  -- the first piece of P2 arrives: its list price is the piece's (cat_refresh_stock); the mark comes off P3: no price
  insert into ops_pieces(store_id, brand, serial, article, model_id, variant_id, state, price_uzs)
    values (1, 'Zz Fixprice', 'ZZ.FIX.P2', 'ZZ-FIX-P2', 'ZZ-FIX-P2', 'ZZ-FIX-P2-WG', 'in_stock', 9000000);
  assert (select list_price_min_uzs = 9000000 and list_price_max_uzs = 9000000 from cat_models where model_id = 'ZZ-FIX-P2'), 'F3: a piece arrives: the piece price';
  update cat_variants set to_order = false where variant_id = 'ZZ-FIX-P3-WG';
  perform cat_refresh_to_order(array['ZZ-FIX-P3']);
  assert (select list_price_min_uzs is null from cat_models where model_id = 'ZZ-FIX-P3'), 'F3: off order: no list price';
  -- a design written whole (a Catalogue load's copy) gets its list price from its own columns
  insert into cat_models(model_id, article, brand, category, retail_category, in_stock, price_min_uzs, price_max_uzs, list_price_min_uzs)
    values ('ZZ-FIX-P5', 'ZZ-FIX-P5', 'Zz Fixprice', 'jewellery', 'ring', false, 4000000, 4000000, 1);
  assert (select list_price_min_uzs = 4000000 from cat_models where model_id = 'ZZ-FIX-P5'), 'F3: list price follows the row, whatever is written';

  -- F4. Gender from the file reaches the design's own column (the gender filter's), only when it has none
  insert into cat_models(model_id, article, brand, category, retail_category, in_stock, model_name, gender)
    values ('ZZ-FIX-G1', 'ZZ-FIX-G1', 'Zz Fixgender', 'jewellery', 'ring', false, 'Zz G1', null),
           ('ZZ-FIX-G2', 'ZZ-FIX-G2', 'Zz Fixgender', 'jewellery', 'ring', false, 'Zz G2', 'women'),
           ('ZZ-FIX-G3', 'ZZ-FIX-G3', 'Zz Fixgender', 'jewellery', 'ring', false, 'Zz G3', null);
  insert into cat_variants(variant_id, model_id, colour_code, in_stock, sort_order)
    values ('ZZ-FIX-G1-WG', 'ZZ-FIX-G1', 'WG', false, 1), ('ZZ-FIX-G2-WG', 'ZZ-FIX-G2', 'WG', false, 1), ('ZZ-FIX-G3-WG', 'ZZ-FIX-G3', 'WG', false, 1);
  res := stk_import(jsonb_build_object('file_name', 'zz gender.xlsx', 'rows', jsonb_build_array(
    jsonb_build_object('row', 2, 'colibri', '{"Бренд":"Zz Fixgender","Артикул":"ZZ-FIX-G1","Код цвета":"WG","Пол":"Мужской"}'::jsonb, 'extra', '{"status":"Под заказ"}'::jsonb),
    jsonb_build_object('row', 3, 'colibri', '{"Бренд":"Zz Fixgender","Артикул":"ZZ-FIX-G2","Код цвета":"WG","Пол":"Мужской"}'::jsonb, 'extra', '{"status":"Под заказ"}'::jsonb),
    jsonb_build_object('row', 4, 'colibri', '{"Бренд":"Zz Fixgender","Артикул":"ZZ-FIX-G3","Код цвета":"WG","Пол":"xyz"}'::jsonb, 'extra', '{"status":"Под заказ"}'::jsonb),
    jsonb_build_object('row', 5, 'colibri', '{"Бренд":"Zz Fixgender","Артикул":"ZZ-FIX-G4","Код цвета":"WG","Пол":"Унисекс"}'::jsonb, 'extra', '{"status":"Под заказ","category":"Кольцо"}'::jsonb))),
    'ZZ Fixer', true);
  assert (res->>'applied')::bool and (res->'summary'->>'to_order')::int = 4, format('F4: apply %s', res);
  assert (select jsonb_object_agg(model_id, gender) from cat_models where brand = 'Zz Fixgender')
         = '{"ZZ-FIX-G1":"men","ZZ-FIX-G2":"women","ZZ-FIX-G3":null,"ZZ-FIX-G4":"unisex"}'::jsonb,
         format('F4: genders: %s', (select jsonb_object_agg(model_id, gender) from cat_models where brand = 'Zz Fixgender'));
  res := cat_filter_v2(jsonb_build_object('action', 'list', 'filters', v2base || '{"brands":["Zz Fixgender"],"genders":["men"]}', 'sort', 'brand', 'limit', 60, 'offset', 0));
  ids2 := array(select e->>'model_id' from jsonb_array_elements(res->'rows') e);
  assert ids2 = array['ZZ-FIX-G1'], format('F4: the gender filter finds it: %s', ids2);

  -- F8. A design the to-order rows created, taken off order, that never had a piece, is hidden from the Catalogue
  --     (cat_models.hidden): not in either engine's lists, facets, counts or search, nor in the brand tiles. Kept in
  --     the database; back when marked again or when a piece arrives. Never a design from Colibri or one that had a piece.
  insert into cat_import_runs(source_file) values ('zz fix run') returning id into v_run;
  insert into cat_models(model_id, article, brand, category, retail_category, in_stock, model_name, import_run)
    values ('ZZ-FIX-HC', 'ZZ-FIX-HC', 'Zz Fixhide', 'jewellery', 'ring', false, 'Zz HC from Colibri', v_run);
  insert into cat_variants(variant_id, model_id, colour_code, in_stock, sort_order) values ('ZZ-FIX-HC-WG', 'ZZ-FIX-HC', 'WG', false, 1);
  -- H1 and H2 created by to-order rows; H2 later gets a piece that is sold
  res := stk_import(jsonb_build_object('file_name', 'zz hide 1.xlsx', 'rows', jsonb_build_array(
    jsonb_build_object('row', 2, 'colibri', '{"Бренд":"Zz Fixhide","Артикул":"ZZ-FIX-H1","Код цвета":"WG"}'::jsonb, 'extra', '{"status":"Под заказ","category":"Кольцо"}'::jsonb),
    jsonb_build_object('row', 3, 'colibri', '{"Бренд":"Zz Fixhide","Артикул":"ZZ-FIX-H2","Код цвета":"WG"}'::jsonb, 'extra', '{"status":"Под заказ","category":"Кольцо"}'::jsonb))),
    'ZZ Fixer', true);
  assert (res->>'applied')::bool, format('F8: marks %s', res);
  insert into ops_pieces(store_id, brand, serial, article, model_id, variant_id, state, price_uzs)
    values (1, 'Zz Fixhide', 'ZZ.FIX.H2', 'ZZ-FIX-H2', 'ZZ-FIX-H2', 'ZZ-FIX-H2-WG', 'sold', 4000000);
  assert not exists (select 1 from cat_models where brand = 'Zz Fixhide' and hidden), 'F8: nothing hidden while marked';
  res := stk_import(jsonb_build_object('file_name', 'zz hide 2.xlsx', 'rows', jsonb_build_array(
    jsonb_build_object('row', 2, 'colibri', '{"Бренд":"Zz Fixhide","Артикул":"ZZ-FIX-H1","Код цвета":"WG"}'::jsonb, 'extra', '{"status":"Снят с заказа"}'::jsonb),
    jsonb_build_object('row', 3, 'colibri', '{"Бренд":"Zz Fixhide","Артикул":"ZZ-FIX-H2","Код цвета":"WG"}'::jsonb, 'extra', '{"status":"Снят с заказа"}'::jsonb))),
    'ZZ Fixer', true);
  assert (res->'summary'->>'off_order')::int = 2, format('F8: off order %s', res);
  perform cat_refresh_to_order(array['ZZ-FIX-HC']);
  assert (select jsonb_object_agg(model_id, hidden) from cat_models where brand = 'Zz Fixhide')
         = '{"ZZ-FIX-H1":true,"ZZ-FIX-H2":false,"ZZ-FIX-HC":false}'::jsonb,
         format('F8: hidden: only H1 (H2 had a piece, HC is from Colibri): %s', (select jsonb_object_agg(model_id, hidden) from cat_models where brand = 'Zz Fixhide'));
  assert exists (select 1 from cat_models where model_id = 'ZZ-FIX-H1') and exists (select 1 from cat_variants where variant_id = 'ZZ-FIX-H1-WG'), 'F8: kept in the database';
  -- v2: not in the list (all, sold out, a search by its reference), not in the facets' counts
  perform cat_rebuild_facets_v2();
  res := cat_filter_v2(jsonb_build_object('action', 'list', 'filters', v2base || hb, 'sort', 'brand', 'limit', 60, 'offset', 0));
  ids2 := array(select e->>'model_id' from jsonb_array_elements(res->'rows') e order by 1);
  assert ids2 = array['ZZ-FIX-H2', 'ZZ-FIX-HC'] and (res->>'total')::int = 2, format('F8: v2 all: %s %s', res->'total', ids2);
  res := cat_filter_v2(jsonb_build_object('action', 'list', 'filters', v2base || hb || '{"availability":"out"}', 'sort', 'brand', 'limit', 60, 'offset', 0));
  assert not (res->'rows' @> '[{"model_id":"ZZ-FIX-H1"}]'), format('F8: v2 sold out: %s', res->'rows');
  res := cat_filter_v2(jsonb_build_object('action', 'list', 'filters', v2base || '{"brands":[],"q":"zz-fix-h1"}', 'sort', 'brand', 'limit', 60, 'offset', 0));
  assert (res->>'total')::int = 0, format('F8: v2 search: %s', res);
  res := cat_filter_v2(jsonb_build_object('action', 'facets', 'filters', v2base || hb, 'sort', 'brand', 'limit', 60, 'offset', 0));
  assert (res->>'total')::int = 2, format('F8: v2 facets count: %s', res->>'total');
  -- v1 (catalogue-api adds hidden=is.false to every list) and the brand tiles (cat_reference)
  assert (select count(*) from cat_models where brand = 'Zz Fixhide' and not hidden) = 2, 'F8: v1 rows';
  assert (select (b->>'models')::int from jsonb_array_elements(cat_reference()->'brands') b where b->>'brand' = 'Zz Fixhide') = 2,
         format('F8: brand tile count: %s', (select b from jsonb_array_elements(cat_reference()->'brands') b where b->>'brand' = 'Zz Fixhide'));
  -- marked to order again: back
  res := stk_import(jsonb_build_object('file_name', 'zz hide 3.xlsx', 'rows', jsonb_build_array(
    jsonb_build_object('row', 2, 'colibri', '{"Бренд":"Zz Fixhide","Артикул":"ZZ-FIX-H1","Код цвета":"WG"}'::jsonb, 'extra', '{"status":"Под заказ"}'::jsonb))), 'ZZ Fixer', true);
  assert (select not hidden from cat_models where model_id = 'ZZ-FIX-H1'), 'F8: marked again: visible';
  res := cat_filter_v2(jsonb_build_object('action', 'list', 'filters', v2base || hb, 'sort', 'brand', 'limit', 60, 'offset', 0));
  assert (res->>'total')::int = 3, format('F8: v2 after marking again: %s', res->>'total');
  assert (select (b->>'models')::int from jsonb_array_elements(cat_reference()->'brands') b where b->>'brand' = 'Zz Fixhide') = 3, 'F8: tile count after marking again';
  -- off again: hidden; a piece arrives in transit: visible
  update cat_variants set to_order = false where variant_id = 'ZZ-FIX-H1-WG';
  perform cat_refresh_to_order(array['ZZ-FIX-H1']);
  assert (select hidden from cat_models where model_id = 'ZZ-FIX-H1'), 'F8: off again: hidden';
  insert into ops_pieces(store_id, brand, serial, article, model_id, variant_id, state, price_uzs)
    values (1, 'Zz Fixhide', 'ZZ.FIX.H1', 'ZZ-FIX-H1', 'ZZ-FIX-H1', 'ZZ-FIX-H1-WG', 'in_transit', 4000000);
  assert (select not hidden from cat_models where model_id = 'ZZ-FIX-H1'), 'F8: a piece arrives: visible';
  -- a Catalogue load's whole-row insert (no hidden key) is not hidden
  insert into cat_models select (jsonb_populate_record(null::cat_models, (to_jsonb(m) - 'hidden') || '{"model_id":"ZZ-FIX-HL","article":"ZZ-FIX-HL"}')).*
    from cat_models m where m.model_id = 'ZZ-FIX-HC';
  assert (select not hidden from cat_models where model_id = 'ZZ-FIX-HL'), 'F8: a load row is not hidden';

  -- F5. A collection the brand already has, spelt otherwise (case, Cyrillic too), takes the existing spelling:
  --     a design the upload creates (stk_new_design) and a card the row fills (stk_fill_card)
  insert into cat_expected_keys(category, key, section, crucial, sort_order) values ('jewellery', 'collection', 'zz', false, 2) on conflict do nothing;
  insert into cat_models(model_id, article, brand, category, retail_category, in_stock, model_name, collection)
    values ('ZZ-FIX-C1', 'ZZ-FIX-C1', 'Zz Fixcoll', 'jewellery', 'ring', false, 'Zz C1', 'ZZ Bacio'),
           ('ZZ-FIX-C2', 'ZZ-FIX-C2', 'Zz Fixcoll', 'jewellery', 'ring', false, 'Zz C2', 'Зз Бачо'),
           ('ZZ-FIX-C3', 'ZZ-FIX-C3', 'Zz Fixcoll', 'jewellery', 'ring', false, 'Zz C3', null),
           ('ZZ-FIX-CX', 'ZZ-FIX-CX', 'Zz Othercoll', 'jewellery', 'ring', false, 'Zz CX', 'ZZ Bacio');
  insert into cat_variants(variant_id, model_id, colour_code, in_stock, sort_order)
    values ('ZZ-FIX-C1-WG', 'ZZ-FIX-C1', 'WG', false, 1), ('ZZ-FIX-C2-WG', 'ZZ-FIX-C2', 'WG', false, 1), ('ZZ-FIX-C3-WG', 'ZZ-FIX-C3', 'WG', false, 1),
           ('ZZ-FIX-CX-WG', 'ZZ-FIX-CX', 'WG', false, 1);
  res := stk_import(jsonb_build_object('file_name', 'zz coll.xlsx', 'rows', jsonb_build_array(
    jsonb_build_object('row', 2, 'colibri', '{"Бренд":"Zz Fixcoll","Артикул":"ZZ-FIX-C4","Код цвета":"WG"}'::jsonb, 'extra', '{"status":"Под заказ","category":"Кольцо","collection":"zz BACIO"}'::jsonb),
    jsonb_build_object('row', 3, 'colibri', '{"Бренд":"Zz Fixcoll","Артикул":"ZZ-FIX-C5","Код цвета":"WG"}'::jsonb, 'extra', '{"status":"Под заказ","category":"Кольцо","collection":"ЗЗ БАЧО"}'::jsonb),
    jsonb_build_object('row', 4, 'colibri', '{"Бренд":"Zz Fixcoll","Артикул":"ZZ-FIX-C6","Код цвета":"WG"}'::jsonb, 'extra', '{"status":"Под заказ","category":"Кольцо","collection":"Zz Nuovo"}'::jsonb),
    jsonb_build_object('row', 5, 'colibri', '{"Бренд":"Zz Fixcoll","Артикул":"ZZ-FIX-C7","Код цвета":"WG"}'::jsonb, 'extra', '{"status":"Под заказ","category":"Кольцо","collection":"ZZ NUOVO"}'::jsonb),
    jsonb_build_object('row', 6, 'colibri', '{"Бренд":"Zz Fixcoll","Артикул":"ZZ-FIX-C3","Код цвета":"WG","Наименование коллекции":"ZZ BACIO"}'::jsonb, 'extra', '{"status":"Под заказ"}'::jsonb))),
    'ZZ Fixer', true);
  assert (res->>'applied')::bool and (res->'summary'->>'to_order')::int = 5, format('F5: apply %s', res);
  assert (select jsonb_object_agg(model_id, collection) from cat_models where brand = 'Zz Fixcoll')
         = '{"ZZ-FIX-C1":"ZZ Bacio","ZZ-FIX-C2":"Зз Бачо","ZZ-FIX-C3":"ZZ Bacio","ZZ-FIX-C4":"ZZ Bacio","ZZ-FIX-C5":"Зз Бачо","ZZ-FIX-C6":"Zz Nuovo","ZZ-FIX-C7":"Zz Nuovo"}'::jsonb,
         format('F5: collections: %s', (select jsonb_object_agg(model_id, collection) from cat_models where brand = 'Zz Fixcoll'));
  assert (select value from cat_attributes where variant_id = 'ZZ-FIX-C3-WG' and key = 'collection') = 'ZZ Bacio', 'F5: the filled attribute too';

  -- F9. The first piece ever of a design the to-order rows created, arriving through an upload (in stock or in
  --     transit), marks it new; never a design from Colibri or one that already had a piece
  res := stk_import(jsonb_build_object('file_name', 'zz new 1.xlsx', 'rows', jsonb_build_array(
    jsonb_build_object('row', 2, 'colibri', '{"Бренд":"Zz Fixnew","Артикул":"ZZ-FIX-N1","Код цвета":"WG"}'::jsonb, 'extra', '{"status":"Под заказ","category":"Кольцо"}'::jsonb),
    jsonb_build_object('row', 3, 'colibri', '{"Бренд":"Zz Fixnew","Артикул":"ZZ-FIX-N2","Код цвета":"WG"}'::jsonb, 'extra', '{"status":"Под заказ","category":"Кольцо"}'::jsonb),
    jsonb_build_object('row', 4, 'colibri', '{"Бренд":"Zz Fixnew","Артикул":"ZZ-FIX-N3","Код цвета":"WG"}'::jsonb, 'extra', '{"status":"Под заказ","category":"Кольцо"}'::jsonb))),
    'ZZ Fixer', true);
  assert (res->>'applied')::bool and not exists (select 1 from cat_models where brand = 'Zz Fixnew' and is_new), format('F9: to-order designs are not new: %s', res);
  insert into ops_pieces(store_id, brand, serial, article, model_id, variant_id, state, price_uzs)
    values (1, 'Zz Fixnew', 'ZZ.FIX.N3', 'ZZ-FIX-N3', 'ZZ-FIX-N3', 'ZZ-FIX-N3-WG', 'sold', 1000000);   -- N3 had a piece
  insert into cat_models(model_id, article, brand, category, retail_category, in_stock, model_name, import_run)
    values ('ZZ-FIX-NC', 'ZZ-FIX-NC', 'Zz Fixnew', 'jewellery', 'ring', false, 'Zz NC from Colibri', v_run);
  insert into cat_variants(variant_id, model_id, colour_code, in_stock, sort_order) values ('ZZ-FIX-NC-WG', 'ZZ-FIX-NC', 'WG', false, 1);
  update cat_models set new_since = now() - interval '3 days' where brand = 'Zz Fixnew' and new_since is not null;
  res := stk_import(jsonb_build_object('file_name', 'zz new 2.xlsx', 'rows', jsonb_build_array(
    jsonb_build_object('row', 2, 'colibri', '{"Бренд":"Zz Fixnew","Артикул":"ZZ-FIX-N1","Код цвета":"WG","Серийный номер":"ZZ.FIX.N1A"}'::jsonb, 'extra', '{}'::jsonb),
    jsonb_build_object('row', 3, 'colibri', '{"Бренд":"Zz Fixnew","Артикул":"ZZ-FIX-N1","Код цвета":"WG","Серийный номер":"ZZ.FIX.N1B"}'::jsonb, 'extra', '{}'::jsonb),
    jsonb_build_object('row', 4, 'colibri', '{"Бренд":"Zz Fixnew","Артикул":"ZZ-FIX-N2","Код цвета":"WG"}'::jsonb, 'extra', '{"status":"В пути","shipment":"ZZ-SHIP-N"}'::jsonb),
    jsonb_build_object('row', 5, 'colibri', '{"Бренд":"Zz Fixnew","Артикул":"ZZ-FIX-N3","Код цвета":"WG","Серийный номер":"ZZ.FIX.N3B"}'::jsonb, 'extra', '{}'::jsonb),
    jsonb_build_object('row', 6, 'colibri', '{"Бренд":"Zz Fixnew","Артикул":"ZZ-FIX-NC","Код цвета":"WG","Серийный номер":"ZZ.FIX.NCA"}'::jsonb, 'extra', '{}'::jsonb))),
    'ZZ Fixer', true);
  assert (res->>'applied')::bool and (res->'summary'->>'create')::int = 5, format('F9: pieces %s', res);
  assert (select jsonb_object_agg(model_id, is_new) from cat_models where brand = 'Zz Fixnew')
         = '{"ZZ-FIX-N1":true,"ZZ-FIX-N2":true,"ZZ-FIX-N3":false,"ZZ-FIX-NC":false}'::jsonb,
         format('F9: new: %s', (select jsonb_object_agg(model_id, is_new) from cat_models where brand = 'Zz Fixnew'));
  assert (select new_since > now() - interval '1 minute' and new_by = 'ZZ Fixer' from cat_models where model_id = 'ZZ-FIX-N1'), 'F9: new since the arrival';
  assert (select new_since < now() - interval '1 day' from cat_models where model_id = 'ZZ-FIX-N3'), 'F9: N3 untouched';
  -- the mark is cleared; a later piece does not set it again (not the first piece)
  update cat_models set is_new = false where model_id = 'ZZ-FIX-N1';
  res := stk_import(jsonb_build_object('file_name', 'zz new 3.xlsx', 'rows', jsonb_build_array(
    jsonb_build_object('row', 2, 'colibri', '{"Бренд":"Zz Fixnew","Артикул":"ZZ-FIX-N1","Код цвета":"WG","Серийный номер":"ZZ.FIX.N1C"}'::jsonb, 'extra', '{}'::jsonb))),
    'ZZ Fixer', true);
  assert (select not is_new from cat_models where model_id = 'ZZ-FIX-N1'), 'F9: only the first piece ever';
end $$;
select 'ord_t3b_review_fixes ok' as result;
rollback;

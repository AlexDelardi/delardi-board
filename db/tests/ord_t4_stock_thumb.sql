-- ord_4: each row of the Stock list carries `thumb`: the path_thumb of the first photo of the piece's colour (by ord), else the
-- design's main photo (cat_models.image_key), else null. The export's rows have no `thumb`.
-- Invented fixtures (brand "Zz Thumb", references ZZ-TH-A / ZZ-TH-B, serials ZZ.TH.000x). Rolled back.
begin;
do $$
declare res jsonb; r jsonb; v_wg uuid; v_yg uuid; v_b uuid; v_none uuid;
begin
  insert into cat_models(model_id, article, brand, category, retail_category, in_stock, model_name, image_key)
    values ('ZZ-TH-A', 'ZZ-TH-A', 'Zz Thumb', 'jewellery', 'ring', false, 'Zz Thumb A', 'ZZ-TH-A/main-400.webp'),
           ('ZZ-TH-B', 'ZZ-TH-B', 'Zz Thumb', 'jewellery', 'ring', false, 'Zz Thumb B', null);
  insert into cat_variants(variant_id, model_id, colour_code, in_stock, sort_order)
    values ('ZZ-TH-A-WG', 'ZZ-TH-A', 'WG', false, 1), ('ZZ-TH-A-YG', 'ZZ-TH-A', 'YG', false, 2),
           ('ZZ-TH-A-RG', 'ZZ-TH-A', 'RG', false, 3), ('ZZ-TH-B-WG', 'ZZ-TH-B', 'WG', false, 1);
  -- WG has two photos (the second inserted is first by ord); RG has one; the design has one of no colour; YG has none
  insert into cat_photos(model_id, variant_id, ord, path_full, path_thumb, source, source_file) values
    ('ZZ-TH-A', 'ZZ-TH-A-WG', 2, 'ZZ-TH-A/WG/m-2-1200.webp', 'ZZ-TH-A/WG/m-2-400.webp', 'manual', 'm-2-1200.webp'),
    ('ZZ-TH-A', 'ZZ-TH-A-WG', 1, 'ZZ-TH-A/WG/m-1-1200.webp', 'ZZ-TH-A/WG/m-1-400.webp', 'manual', 'm-1-1200.webp'),
    ('ZZ-TH-A', 'ZZ-TH-A-RG', 1, 'ZZ-TH-A/RG/m-3-1200.webp', 'ZZ-TH-A/RG/m-3-400.webp', 'manual', 'm-3-1200.webp'),
    ('ZZ-TH-A', null,         1, 'ZZ-TH-A/all/m-4-1200.webp', 'ZZ-TH-A/all/m-4-400.webp', 'manual', 'm-4-1200.webp');
  insert into ops_pieces(store_id, brand, serial, article, model_id, variant_id, state, price_uzs)
    values (1, 'Zz Thumb', 'ZZ.TH.0001', 'ZZ-TH-A', 'ZZ-TH-A', 'ZZ-TH-A-WG', 'in_stock', 1000) returning piece_id into v_wg;
  insert into ops_pieces(store_id, brand, serial, article, model_id, variant_id, state, price_uzs)
    values (1, 'Zz Thumb', 'ZZ.TH.0002', 'ZZ-TH-A', 'ZZ-TH-A', 'ZZ-TH-A-YG', 'in_stock', 1000) returning piece_id into v_yg;
  insert into ops_pieces(store_id, brand, serial, article, model_id, variant_id, state, price_uzs)
    values (1, 'Zz Thumb', 'ZZ.TH.0003', 'ZZ-TH-B', 'ZZ-TH-B', 'ZZ-TH-B-WG', 'in_stock', 1000) returning piece_id into v_b;
  insert into ops_pieces(store_id, brand, serial, article, state, price_uzs)
    values (1, 'Zz Thumb', 'ZZ.TH.0004', 'ZZ-TH-C', 'in_stock', 1000) returning piece_id into v_none;

  res := stk_piece_list(jsonb_build_object('q', 'Zz Thumb'));
  assert (res->>'count')::int = 4, format('list count: %s', res->>'count');
  assert (select bool_and(e ? 'thumb') from jsonb_array_elements(res->'rows') e), format('every row has thumb: %s', res->'rows');
  select e into r from jsonb_array_elements(res->'rows') e where e->>'piece_id' = v_wg::text;
  assert r->>'thumb' = 'ZZ-TH-A/WG/m-1-400.webp', format('the colour''s first photo by ord: %s', r);
  select e into r from jsonb_array_elements(res->'rows') e where e->>'piece_id' = v_yg::text;
  assert r->>'thumb' = 'ZZ-TH-A/main-400.webp', format('no photo of the colour: the design''s image_key: %s', r);
  select e into r from jsonb_array_elements(res->'rows') e where e->>'piece_id' = v_b::text;
  assert r->'thumb' = 'null'::jsonb, format('no photo and no image_key: null: %s', r);
  select e into r from jsonb_array_elements(res->'rows') e where e->>'piece_id' = v_none::text;
  assert r->'thumb' = 'null'::jsonb, format('a piece with no design: null: %s', r);
  -- the row keeps everything it had
  assert r ? 'serial_pending' and r ? 'arrived' and r ? 'price_uzs' and r ? 'state', format('row keys: %s', r);
  -- the order and the page are unchanged by the join (sorted by serial, desc)
  res := stk_piece_list(jsonb_build_object('q', 'Zz Thumb', 'sort', 'serial.desc'));
  assert (select string_agg(e->>'serial', ',' order by n) from jsonb_array_elements(res->'rows') with ordinality t(e, n))
         = 'ZZ.TH.0004,ZZ.TH.0003,ZZ.TH.0002,ZZ.TH.0001', format('order kept: %s', res->'rows');
  assert res->'rows'->3->>'thumb' = 'ZZ-TH-A/WG/m-1-400.webp', format('thumb follows its row: %s', res->'rows'->3);
  -- page 2 of a list of 4 is empty and still an array
  res := stk_piece_list(jsonb_build_object('q', 'Zz Thumb', 'page', 2));
  assert res->'rows' = '[]'::jsonb, format('page 2: %s', res->'rows');

  -- the export is unchanged: no thumb
  res := stk_export(jsonb_build_object('q', 'Zz Thumb'));
  assert jsonb_array_length(res) = 4, format('export rows: %s', res);
  assert not (select bool_or(e ? 'thumb') from jsonb_array_elements(res) e), format('export has no thumb: %s', res);
  -- nor the detail
  assert not (stk_piece_detail(v_wg)->'piece' ? 'thumb'), 'detail has no thumb';

  -- still not callable from outside
  assert not has_function_privilege('anon', 'public.stk_piece_list(jsonb)', 'execute'), 'anon cannot call stk_piece_list';
  assert not has_function_privilege('authenticated', 'public.stk_piece_list(jsonb)', 'execute'), 'authenticated cannot call stk_piece_list';
  assert not has_function_privilege('anon', 'public.stk_piece_photos(uuid)', 'execute'), 'anon cannot call stk_piece_photos';
end $$;
select 'ord_t4_stock_thumb ok' as result;
rollback;

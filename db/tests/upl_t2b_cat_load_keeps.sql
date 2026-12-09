-- Stock upload, release 1, task 2b: a Catalogue load keeps the designs the upload created.
-- Invented fixtures (brand "Zz Keep", references ZZ-KEEP-*). Rolled back.
begin;
do $$
declare res jsonb; pl jsonb; x jsonb;
begin
  -- (a) a design created by the upload, with a piece in transit
  res := stk_import(jsonb_build_object('file_name', 'upl t2b.xlsx', 'rows', jsonb_build_array(
    jsonb_build_object('row', 2, 'colibri', '{"Бренд":"Zz Keep","Артикул":"ZZ-KEEP-1","Код цвета":"WG"}'::jsonb,
                       'extra', '{"status":"В пути","shipment":"ZZ-SHIP-K1","category":"Кольцо","model_name":"Zz Keep ring"}'::jsonb))), 'Alex', true);
  assert (res->'summary'->>'new_designs')::int = 1, format('upload: %s', res->'summary');
  -- (b) a design marked new with no piece
  x := stk_new_design('Zz Keep', 'ZZ-KEEP-2', '{"colibri":{"Код цвета":"YG"},"extra":{"category":"Браслет"}}'::jsonb, 'Alex', true);
  assert x->>'variant_id' = 'ZZ-KEEP-2-YG', format('new design: %s', x);
  -- (c) an ordinary design: not new, no live piece
  insert into cat_models(model_id, article, brand, category, retail_category, in_stock, model_name)
    values ('ZZ-KEEP-OLD', 'ZZ-KEEP-OLD', 'Zz Keep', 'jewellery', 'ring', false, 'Zz Keep old ring');
  insert into cat_variants(variant_id, model_id, colour_code, in_stock, sort_order) values ('ZZ-KEEP-OLD-WG', 'ZZ-KEEP-OLD', 'WG', false, 1);

  -- a Catalogue load whose payload has none of them
  pl := jsonb_build_object('built', 'upl t2b',
    'models', jsonb_build_array(jsonb_build_object('model_id', 'ZZ-KEEP-LOAD', 'article', 'ZZ-KEEP-LOAD', 'brand', 'Zz Keep',
        'brand_raw', jsonb_build_array('Zz Keep'), 'category', 'jewellery', 'retail_category', 'ring', 'model_name', 'Zz Keep loaded',
        'in_stock', false, 'qty_stock', 0, 'arrival_years', '[]'::jsonb, 'variant_count', 1, 'completeness', 0, 'missing_crucial', '[]'::jsonb,
        'has_unconfirmed', false, 'metal_keys', '[]'::jsonb, 'stone_keys', '[]'::jsonb, 'size_keys', '[]'::jsonb, 'qty_transit', 0)),
    'variants', jsonb_build_array(jsonb_build_object('variant_id', 'ZZ-KEEP-LOAD-V1', 'model_id', 'ZZ-KEEP-LOAD', 'in_stock', false, 'qty_stock', 0, 'qty_in', 0,
        'qty_sold', 0, 'arrival_years', '[]'::jsonb, 'found_online', false, 'sources', '[]'::jsonb, 'sort_order', 1, 'qty_transit', 0)),
    'pieces', '[]'::jsonb, 'attributes', '[]'::jsonb, 'links', '[]'::jsonb, 'expected', '[]'::jsonb);
  perform cat_load(pl, 'upl t2b');

  -- (a) kept, with its variant, its piece, its mark and its count
  assert (select is_new and qty_transit = 1 and model_name = 'Zz Keep ring' and retail_category = 'ring' from cat_models where model_id = 'ZZ-KEEP-1'),
         format('uploaded design: %s', (select to_jsonb(m) - 'search_text' from cat_models m where model_id = 'ZZ-KEEP-1'));
  assert exists (select 1 from cat_variants where variant_id = 'ZZ-KEEP-1-WG' and model_id = 'ZZ-KEEP-1' and sources = '{upload}'), 'its variant';
  assert (select count(*) from ops_pieces where shipment = 'ZZ-SHIP-K1' and variant_id = 'ZZ-KEEP-1-WG' and state = 'in_transit') = 1, 'its piece';
  -- (b) kept, with its variant
  assert (select is_new and retail_category = 'bracelet' from cat_models where model_id = 'ZZ-KEEP-2'), 'new design without a piece';
  assert exists (select 1 from cat_variants where variant_id = 'ZZ-KEEP-2-YG'), 'its variant';
  -- (c) hidden as gone, with its colour (since cat_w3_1; it was removed before)
  assert (select hidden and gone_since is not null from cat_models where model_id = 'ZZ-KEEP-OLD') and exists (select 1 from cat_variants where variant_id = 'ZZ-KEEP-OLD-WG'),
         'an ordinary design not in the load is hidden as gone, not removed';
  assert exists (select 1 from cat_models where model_id = 'ZZ-KEEP-LOAD' and not is_new), 'the loaded design, not new';
end $$;
select 'upl_t2b ok' as result;
rollback;

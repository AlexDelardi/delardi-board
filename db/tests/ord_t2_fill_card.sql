-- To order, task 2: the detail cells of an upload row that marks a design as orderable, or creates a design or colour,
-- fill the Catalogue card's empty fields (cat_overlay rows, source 'upload', flag 'unconfirmed'; then cat_apply_overlay).
-- Invented fixtures (brand "Zz Fillbrand", references ZZ-FILL-*, serials ZZ.FILL.*, user "ZZ Filler"). Rolled back.
begin;
do $$
declare res jsonb; f jsonb; n int; o jsonb; a jsonb; v_cnt int;
  jkeys constant text[] := array['name_ru', 'name_en', 'model_name', 'collection', 'gender', 'metal', 'fineness', 'metal_weight_g', 'stones',
                                 'total_stone_carat', 'certificate', 'subcategory'];
  wkeys constant text[] := array['name_ru', 'name_en', 'model_name', 'collection', 'gender', 'case_diameter_mm', 'movement_type', 'case_material'];
  -- every mapped cell filled (watch cells too, on a jewellery design)
  col constant jsonb := '{"Бренд":"Zz Fillbrand","Наименование товара (рус)":"Zz кольцо Аврора","Наименование товара (англ)":"Zz Aurora ring",
                          "Наименование коллекции":"Zz Colibri coll","Пол":"Женский","Камни":"Zz colibri stones",
                          "Вес, каратность и качество камней":"0,25 ct F/VS1","Диаметр":"40,5 мм","Механизм":"Zz automatic","Материал":"Zz steel"}'::jsonb;
  ext constant jsonb := '{"model_name":"Zz Aurora","collection":"Zz Aurora coll","metal":"Zz white gold","metal_purity":"750",
                          "metal_weight_g":"3,45","stones":"Zz diamonds","certificate_no":"ZZ-CERT-1","subcategory":"Zz band"}'::jsonb;
  row_all constant jsonb := jsonb_build_object('row', 2, 'colibri', col, 'extra', ext);
begin
  insert into board_users(name, signin_hash, can_view_stock, can_manage_stock) values ('ZZ Filler', 'not-a-real-hash-ord-t2', true, true);
  insert into cat_expected_keys(category, key, section, crucial, sort_order)
    select 'jewellery', k, 'zz', false, i from unnest(jkeys) with ordinality u(k, i)
    union all select 'watch', k, 'zz', false, i from unnest(wkeys) with ordinality u(k, i);
  insert into cat_models(model_id, article, brand, category, retail_category, in_stock, model_name)
    values ('ZZ-FILL-J', 'ZZ-FILL-J', 'Zz Fillbrand', 'jewellery', 'ring', false, null),   -- an empty card: no name on the design
           ('ZZ-FILL-W', 'ZZ-FILL-W', 'Zz Fillbrand', 'watch', 'watch', false, ' '),
           ('ZZ-FILL-K', 'ZZ-FILL-K', 'Zz Fillbrand', 'jewellery', 'ring', false, 'Zz Fill known ring');
  insert into cat_variants(variant_id, model_id, colour_code, in_stock, sort_order)
    values ('ZZ-FILL-J-WG', 'ZZ-FILL-J', 'WG', false, 1), ('ZZ-FILL-J-YG', 'ZZ-FILL-J', 'YG', false, 2), ('ZZ-FILL-J-RG', 'ZZ-FILL-J', 'RG', false, 3),
           ('ZZ-FILL-J-PT', 'ZZ-FILL-J', 'PT', false, 4), ('ZZ-FILL-W-SS', 'ZZ-FILL-W', 'SS', false, 1),
           ('ZZ-FILL-K-WG', 'ZZ-FILL-K', 'WG', false, 1);

  -- stk_fill_card on an empty colour of a jewellery design with all cells filled: one overlay row per mapped jewellery key,
  --   source 'upload', flag 'unconfirmed'; case_diameter_mm and movement_type NOT written (not jewellery keys)
  n := stk_fill_card('ZZ-FILL-J-WG', row_all);
  assert n = 12, format('rows written: %s', n);
  assert (select array_agg(key order by key) from cat_overlay where variant_id = 'ZZ-FILL-J-WG') = (select array_agg(k order by k) from unnest(jkeys) k),
         format('keys: %s', (select array_agg(key order by key) from cat_overlay where variant_id = 'ZZ-FILL-J-WG'));
  assert not exists (select 1 from cat_overlay where variant_id = 'ZZ-FILL-J-WG' and (source <> 'upload' or flag <> 'unconfirmed' or previous is not null)),
         'source upload, flag unconfirmed';
  assert not exists (select 1 from cat_overlay where variant_id = 'ZZ-FILL-J-WG' and key in ('case_diameter_mm', 'movement_type', 'case_material')),
         'watch keys not written on jewellery';
  o := (select jsonb_object_agg(key, value) from cat_overlay where variant_id = 'ZZ-FILL-J-WG');
  assert o = '{"name_ru":"Zz кольцо Аврора","name_en":"Zz Aurora ring","model_name":"Zz Aurora","collection":"Zz Aurora coll","gender":"women",
               "metal":"Zz white gold","fineness":"750","metal_weight_g":"3,45","stones":"Zz diamonds","total_stone_carat":"0,25 ct F/VS1",
               "certificate":"ZZ-CERT-1","subcategory":"Zz band"}'::jsonb, format('values: %s', o);
  -- metal_weight_g '3,45' -> value '3,45' kept as text and value_num 3.45
  assert (select value = '3,45' and value_num = 3.45 from cat_overlay where variant_id = 'ZZ-FILL-J-WG' and key = 'metal_weight_g'), 'weight 3,45';
  assert (select value_num is null from cat_overlay where variant_id = 'ZZ-FILL-J-WG' and key = 'total_stone_carat'), 'carat: text only';
  -- second call with the same row: returns 0
  assert stk_fill_card('ZZ-FILL-J-WG', row_all) = 0, 'second call';
  assert (select count(*) from cat_overlay where variant_id = 'ZZ-FILL-J-WG') = 12, 'second call wrote nothing';

  -- first non-empty source wins: no extra collection / stones -> the Colibri cells; gender 'женский' -> 'women'; 'xyz' -> not written
  n := stk_fill_card('ZZ-FILL-J-YG', jsonb_build_object('row', 3, 'colibri', col || '{"Пол":"женский"}'::jsonb,
                                                        'extra', ext - 'collection' - 'stones' || '{"metal_weight_g":" 2.5 г "}'::jsonb));
  assert (select value from cat_overlay where variant_id = 'ZZ-FILL-J-YG' and key = 'collection') = 'Zz Colibri coll', 'collection from Colibri';
  assert (select value from cat_overlay where variant_id = 'ZZ-FILL-J-YG' and key = 'stones') = 'Zz colibri stones', 'stones from Colibri';
  assert (select value from cat_overlay where variant_id = 'ZZ-FILL-J-YG' and key = 'gender') = 'women', 'женский';
  assert (select value = '2.5 г' and value_num = 2.5 from cat_overlay where variant_id = 'ZZ-FILL-J-YG' and key = 'metal_weight_g'), 'weight 2.5 г';
  n := stk_fill_card('ZZ-FILL-J-RG', jsonb_build_object('row', 4, 'colibri', col || '{"Пол":"xyz"}'::jsonb,
                                                        'extra', ext || '{"metal_weight_g":"about 3","certificate_no":"TBD"}'::jsonb));
  assert n = 10 and not exists (select 1 from cat_overlay where variant_id = 'ZZ-FILL-J-RG' and key in ('gender', 'certificate')), 'xyz, TBD: not written';
  assert (select value = 'about 3' and value_num is null from cat_overlay where variant_id = 'ZZ-FILL-J-RG' and key = 'metal_weight_g'), 'not a number';
  assert (select array_agg(value order by key) from cat_overlay where variant_id in ('ZZ-FILL-J-YG', 'ZZ-FILL-J-RG') and key = 'gender') = '{women}', 'genders';
  -- the other genders
  insert into cat_variants(variant_id, model_id, colour_code, in_stock, sort_order)
    values ('ZZ-FILL-J-G1', 'ZZ-FILL-J', 'G1', false, 11), ('ZZ-FILL-J-G2', 'ZZ-FILL-J', 'G2', false, 12), ('ZZ-FILL-J-G3', 'ZZ-FILL-J', 'G3', false, 13),
           ('ZZ-FILL-J-G4', 'ZZ-FILL-J', 'G4', false, 14), ('ZZ-FILL-J-G5', 'ZZ-FILL-J', 'G5', false, 15);
  perform stk_fill_card('ZZ-FILL-J-G1', '{"colibri":{"Пол":"Мужской"}}'), stk_fill_card('ZZ-FILL-J-G2', '{"colibri":{"Пол":"Унисекс"}}'),
          stk_fill_card('ZZ-FILL-J-G3', '{"colibri":{"Пол":"Female"}}'), stk_fill_card('ZZ-FILL-J-G4', '{"colibri":{"Пол":"MEN"}}'),
          stk_fill_card('ZZ-FILL-J-G5', '{"colibri":{"Пол":"unisex"}}');
  assert (select jsonb_object_agg(variant_id, value) from cat_overlay where variant_id like 'ZZ-FILL-J-G_' and key = 'gender')
       = '{"ZZ-FILL-J-G1":"men","ZZ-FILL-J-G2":"unisex","ZZ-FILL-J-G3":"women","ZZ-FILL-J-G4":"men","ZZ-FILL-J-G5":"unisex"}'::jsonb,
         format('genders: %s', (select jsonb_object_agg(variant_id, value) from cat_overlay where variant_id like 'ZZ-FILL-J-G_'));

  -- a key already in cat_attributes for the colour (any flag): not written, attribute unchanged
  -- a key already in cat_overlay for the colour: not written, overlay row unchanged (its source and flag too)
  insert into cat_attributes(variant_id, key, value, flag) values ('ZZ-FILL-J-PT', 'metal', 'Zz platinum', 'colibri_only'),
                                                                  ('ZZ-FILL-J-PT', 'stones', 'Zz none', 'conflict');
  insert into cat_overlay(variant_id, key, value, source, flag) values ('ZZ-FILL-J-PT', 'fineness', '950', 'zz manual', 'confirmed');
  n := stk_fill_card('ZZ-FILL-J-PT', row_all);
  assert n = 9, format('PT written: %s', n);
  assert not exists (select 1 from cat_overlay where variant_id = 'ZZ-FILL-J-PT' and key in ('metal', 'stones')), 'attribute keys not written';
  assert (select array_agg(value || '/' || flag order by key) from cat_attributes where variant_id = 'ZZ-FILL-J-PT') = '{Zz platinum/colibri_only,Zz none/conflict}',
         'attributes unchanged';
  assert (select value = '950' and source = 'zz manual' and flag = 'confirmed' from cat_overlay where variant_id = 'ZZ-FILL-J-PT' and key = 'fineness'),
         'overlay row unchanged';

  -- a watch: its own keys; case_diameter_mm '40,5 мм' -> value_num 40.5; jewellery keys not written
  n := stk_fill_card('ZZ-FILL-W-SS', row_all);
  assert n = 8, format('watch written: %s', n);
  assert (select value = '40,5 мм' and value_num = 40.5 from cat_overlay where variant_id = 'ZZ-FILL-W-SS' and key = 'case_diameter_mm'), 'diameter';
  assert (select jsonb_object_agg(key, value) from cat_overlay where variant_id = 'ZZ-FILL-W-SS' and key in ('movement_type', 'case_material'))
       = '{"movement_type":"Zz automatic","case_material":"Zz steel"}'::jsonb, 'movement, material';
  assert not exists (select 1 from cat_overlay where variant_id = 'ZZ-FILL-W-SS' and key in ('metal', 'fineness', 'metal_weight_g', 'stones')), 'no jewellery keys';
  -- an unknown colour: 0
  assert stk_fill_card('ZZ-FILL-NONE', row_all) = 0, 'unknown colour';
  delete from cat_overlay where variant_id like 'ZZ-FILL-%';

  -- through stk_import: a to-order row of a new design fills the card and cat_attributes holds the values after the apply;
  --   an in-transit row that creates a design fills it too; a row for an existing piece (update) fills nothing
  insert into ops_pieces(store_id, brand, serial, article, model_id, variant_id, state, price_uzs)
    values (1, 'Zz Fillbrand', 'ZZ.FILL.0001', 'ZZ-FILL-K', 'ZZ-FILL-K', 'ZZ-FILL-K-WG', 'in_stock', 5000000);
  f := jsonb_build_object('file_name', 'ord t2 a.xlsx', 'rows', jsonb_build_array(
    jsonb_build_object('row', 2, 'colibri', col || '{"Артикул":"ZZ-FILL-NEW1","Код цвета":"WG"}'::jsonb,
                       'extra', ext || '{"status":"Под заказ","category":"Кольцо"}'::jsonb),
    jsonb_build_object('row', 3, 'colibri', col || '{"Артикул":"ZZ-FILL-NEW2","Код цвета":"YG","Наименование товара (рус)":"Zz браслет"}'::jsonb,
                       'extra', ext || '{"status":"В пути","shipment":"ZZ-SHIP-F1","category":"Браслет","model_name":"Zz Fill bracelet"}'::jsonb),
    jsonb_build_object('row', 4, 'colibri', col || '{"Артикул":"ZZ-FILL-K","Код цвета":"WG","Серийный номер":"ZZ.FILL.0001","Цена продажи, долл":"900"}'::jsonb,
                       'extra', ext)));
  -- the preview changes nothing
  res := stk_import(f, 'ZZ Filler', false);
  assert (select array_agg(x->>'status' order by (x->>'row')::int) from jsonb_array_elements(res->'rows') x) = '{order,create,update}', format('preview: %s', res);
  assert not exists (select 1 from cat_overlay where variant_id like 'ZZ-FILL-%') and not exists (select 1 from cat_models where model_id like 'ZZ-FILL-NEW%'),
         'a preview fills nothing';
  res := stk_import(f, 'ZZ Filler', true);
  assert (res->>'applied')::bool and (res->'summary'->>'update')::int = 1 and (res->'summary'->>'to_order')::int = 1 and (res->'summary'->>'create')::int = 1,
         format('apply: %s', res->'summary');
  assert (select count(*) from cat_overlay where variant_id = 'ZZ-FILL-NEW1-WG' and source = 'upload' and flag = 'unconfirmed') = 10, 'to-order new design: overlay';
  -- a new design keeps the model_name and collection the row gave it, with no second value anywhere
  assert not exists (select 1 from cat_overlay where variant_id like 'ZZ-FILL-NEW%' and key in ('model_name', 'collection'))
     and not exists (select 1 from cat_attributes where variant_id like 'ZZ-FILL-NEW%' and key in ('model_name', 'collection')),
         'model_name, collection: not written again';
  a := (select jsonb_object_agg(key, value) from cat_attributes where variant_id = 'ZZ-FILL-NEW1-WG' and flag = 'unconfirmed');
  assert a = (select jsonb_object_agg(key, value) from cat_overlay where variant_id = 'ZZ-FILL-NEW1-WG') and a->>'metal' = 'Zz white gold', format('attributes: %s', a);
  assert (select value_num = 3.45 from cat_attributes where variant_id = 'ZZ-FILL-NEW1-WG' and key = 'metal_weight_g'), 'value_num applied';
  assert (select name_ru = 'Zz кольцо Аврора' and name_en = 'Zz Aurora ring' and model_name = 'Zz Aurora' and collection = 'Zz Aurora coll'
                 and subcategory = 'Zz band' and has_unconfirmed and to_order
            from cat_models where model_id = 'ZZ-FILL-NEW1'), format('design mirrors: %s', (select to_jsonb(m) - 'search_text' from cat_models m where model_id = 'ZZ-FILL-NEW1'));
  assert (select search_text like '%аврора%' or search_text like '%aurora%' from cat_models where model_id = 'ZZ-FILL-NEW1'), 'search rebuilt';
  assert (select count(*) from cat_attributes where variant_id = 'ZZ-FILL-NEW2-YG') = 10
     and (select value from cat_attributes where variant_id = 'ZZ-FILL-NEW2-YG' and key = 'name_ru') = 'Zz браслет', 'in-transit new design filled';
  assert (select name_ru = 'Zz браслет' and model_name = 'Zz Fill bracelet' and is_new from cat_models where model_id = 'ZZ-FILL-NEW2'), 'bracelet design';
  assert not exists (select 1 from cat_overlay where variant_id = 'ZZ-FILL-K-WG') and not exists (select 1 from cat_attributes where variant_id = 'ZZ-FILL-K-WG'),
         'update row fills nothing';
  assert (select price_uzs <> 5000000 from ops_pieces where serial = 'ZZ.FILL.0001'), 'the update row was applied';
  -- the same file again: 'same' / no new rows written (a second upload in one transaction works)
  v_cnt := (select count(*) from cat_overlay);
  res := stk_import(f, 'ZZ Filler', true);
  assert (select count(*) from cat_overlay) = v_cnt, 'again: nothing written';

  -- a new piece of a design the Catalogue already has ('create') and a new colour of a piece row ('colour')
  insert into cat_models(model_id, article, brand, category, retail_category, in_stock, model_name)
    values ('ZZ-FILL-C', 'ZZ-FILL-C', 'Zz Fillbrand', 'jewellery', 'ring', false, 'Zz Fill colour ring');
  insert into cat_variants(variant_id, model_id, colour_code, in_stock, sort_order) values ('ZZ-FILL-C-WG', 'ZZ-FILL-C', 'WG', false, 1);
  res := stk_import(jsonb_build_object('file_name', 'ord t2 b.xlsx', 'rows', jsonb_build_array(
    jsonb_build_object('row', 2, 'colibri', col || '{"Артикул":"ZZ-FILL-K","Код цвета":"WG","Серийный номер":"ZZ.FILL.0002"}'::jsonb, 'extra', ext),
    jsonb_build_object('row', 3, 'colibri', col || '{"Артикул":"ZZ-FILL-C","Код цвета":"RG","Серийный номер":"ZZ.FILL.0003"}'::jsonb, 'extra', ext))),
    'ZZ Filler', true);
  assert (res->'summary'->>'create')::int = 2 and (res->'summary'->>'new_colours')::int = 1, format('b: %s', res->'summary');
  assert not exists (select 1 from cat_overlay where variant_id = 'ZZ-FILL-K-WG'), 'create on a known design fills nothing';
  assert (select count(*) from cat_attributes where variant_id = 'ZZ-FILL-C-RG') = 11
     and not exists (select 1 from cat_attributes where variant_id = 'ZZ-FILL-C-RG' and key = 'model_name'), 'new colour filled, design name kept';
  assert (select model_name from cat_models where model_id = 'ZZ-FILL-C') = 'Zz Fill colour ring', 'new colour: design name unchanged';
  assert not exists (select 1 from cat_attributes where variant_id = 'ZZ-FILL-C-WG'), 'the other colour untouched';

  -- a to-order row for an existing design with a confirmed 'metal': metal unchanged, missing keys filled
  insert into cat_attributes(variant_id, key, value, flag) values ('ZZ-FILL-K-WG', 'metal', 'Zz rose gold', 'confirmed');
  res := stk_import(jsonb_build_object('file_name', 'ord t2 c.xlsx', 'rows', jsonb_build_array(
    jsonb_build_object('row', 2, 'colibri', col || '{"Артикул":"ZZ-FILL-K","Код цвета":"WG"}'::jsonb, 'extra', ext || '{"status":"Под заказ"}'::jsonb))),
    'ZZ Filler', true);
  assert res->'rows'->0->>'status' = 'order', format('c: %s', res);
  assert (select value = 'Zz rose gold' and flag = 'confirmed' from cat_attributes where variant_id = 'ZZ-FILL-K-WG' and key = 'metal'), 'metal unchanged';
  assert not exists (select 1 from cat_overlay where variant_id = 'ZZ-FILL-K-WG' and key = 'metal'), 'no overlay for metal';
  assert (select count(*) from cat_attributes where variant_id = 'ZZ-FILL-K-WG') = 11
     and (select count(*) from cat_attributes where variant_id = 'ZZ-FILL-K-WG' and flag = 'unconfirmed') = 10, 'missing keys filled';
  -- a design with an empty name_ru column gets name_ru from the row; its own model_name stays
  assert (select model_name = 'Zz Fill known ring' and name_ru = 'Zz кольцо Аврора' and has_unconfirmed from cat_models where model_id = 'ZZ-FILL-K'),
         format('known design: %s', (select to_jsonb(m) - 'search_text' from cat_models m where model_id = 'ZZ-FILL-K'));
  assert not exists (select 1 from cat_overlay where variant_id = 'ZZ-FILL-K-WG' and key = 'model_name'), 'no overlay for model_name';

  -- a to-order row for an existing design whose own names are set and whose colour has none of those attributes:
  --   the four design columns unchanged, no overlay rows for those keys; the other mapped keys filled
  insert into cat_models(model_id, article, brand, category, retail_category, in_stock, model_name, collection, name_ru, name_en)
    values ('ZZ-FILL-O', 'ZZ-FILL-O', 'Zz Fillbrand', 'jewellery', 'ring', false, 'ZZ Old Name', 'ZZ Old Coll', 'ZZ Старое имя', 'ZZ Old name en');
  insert into cat_variants(variant_id, model_id, colour_code, in_stock, sort_order) values ('ZZ-FILL-O-WG', 'ZZ-FILL-O', 'WG', false, 1);
  res := stk_import(jsonb_build_object('file_name', 'ord t2 o.xlsx', 'rows', jsonb_build_array(
    jsonb_build_object('row', 2, 'colibri', col || '{"Артикул":"ZZ-FILL-O","Код цвета":"WG"}'::jsonb, 'extra', ext || '{"status":"Под заказ"}'::jsonb))),
    'ZZ Filler', true);
  assert res->'rows'->0->>'status' = 'order', format('o: %s', res);
  assert (select model_name = 'ZZ Old Name' and collection = 'ZZ Old Coll' and name_ru = 'ZZ Старое имя' and name_en = 'ZZ Old name en'
            from cat_models where model_id = 'ZZ-FILL-O'), format('old names: %s', (select to_jsonb(m) - 'search_text' from cat_models m where model_id = 'ZZ-FILL-O'));
  assert not exists (select 1 from cat_overlay where variant_id = 'ZZ-FILL-O-WG' and key in ('model_name', 'collection', 'name_ru', 'name_en')), 'no overlay for names';
  assert (select jsonb_object_agg(key, value) from cat_attributes where variant_id = 'ZZ-FILL-O-WG' and key in ('metal', 'stones', 'subcategory'))
       = '{"metal":"Zz white gold","stones":"Zz diamonds","subcategory":"Zz band"}'::jsonb
     and (select count(*) from cat_attributes where variant_id = 'ZZ-FILL-O-WG') = 8, 'other keys filled';

  -- an off-order row and a same row fill nothing
  delete from cat_attributes where variant_id = 'ZZ-FILL-K-WG' and key = 'name_en';
  delete from cat_overlay where variant_id = 'ZZ-FILL-K-WG' and key = 'name_en';
  v_cnt := (select count(*) from cat_overlay);
  res := stk_import(jsonb_build_object('file_name', 'ord t2 d.xlsx', 'rows', jsonb_build_array(
    jsonb_build_object('row', 2, 'colibri', col || '{"Артикул":"ZZ-FILL-K","Код цвета":"WG"}'::jsonb, 'extra', ext || '{"status":"Под заказ"}'::jsonb))),
    'ZZ Filler', true);
  assert res->'rows'->0->>'status' = 'same' and (select count(*) from cat_overlay) = v_cnt, format('same fills nothing: %s', res->'rows'->0);
  res := stk_import(jsonb_build_object('file_name', 'ord t2 e.xlsx', 'rows', jsonb_build_array(
    jsonb_build_object('row', 2, 'colibri', col || '{"Артикул":"ZZ-FILL-K","Код цвета":"WG"}'::jsonb, 'extra', ext || '{"status":"Снят с заказа"}'::jsonb))),
    'ZZ Filler', true);
  assert res->'rows'->0->>'status' = 'order_off' and (select count(*) from cat_overlay) = v_cnt, format('off fills nothing: %s', res->'rows'->0);

  assert not has_function_privilege('anon', 'public.stk_fill_card(text,jsonb)', 'execute')
     and not has_function_privilege('authenticated', 'public.stk_fill_card(text,jsonb)', 'execute'), 'closed';
end $$;
select 'ord_t2 ok' as result;
rollback;

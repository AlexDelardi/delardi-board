-- Stock upload, release 1, final fixes (3): a row for a new colour of a one-colour design creates the colour.
-- Invented fixtures (brands "Zz Nc" and "Zz Oc", references ZZ-NC-* / ZZ-OC-*, serials ZZ.NC.*). Rolled back.
begin;
do $$
declare res jsonb; f jsonb; x jsonb; n int; v_p uuid;
  rw constant jsonb := '{"Бренд":"Zz Nc","Артикул":"ZZ-NC-1"}'::jsonb;
begin
  -- the upload creates ZZ-NC-1 in WG
  res := stk_import(jsonb_build_object('file_name', 'upl t6c a.xlsx', 'rows', jsonb_build_array(
    jsonb_build_object('row', 2, 'colibri', rw || '{"Код цвета":"WG"}'::jsonb, 'extra', '{"status":"В пути","shipment":"ZZ-SHIP-N1","category":"Кольцо"}'::jsonb))), 'Alex', true);
  assert (res->'summary'->>'new_designs')::int = 1 and not (res->'summary' ? 'new_colours'), format('setup: %s', res->'summary');

  -- a later file with a YG row (with a serial) and a serial-less YG row: one design, two colours, the pieces on YG
  f := jsonb_build_object('file_name', 'upl t6c b.xlsx', 'rows', jsonb_build_array(
    jsonb_build_object('row', 2, 'colibri', rw || '{"Код цвета":" yg ","Наименование цвета":"Жёлтое золото","Серийный номер":"ZZ.NC.0001"}'::jsonb,
                       'extra', '{"status":"В пути","shipment":"ZZ-SHIP-N2"}'::jsonb),
    jsonb_build_object('row', 3, 'colibri', rw || '{"Код цвета":"YG"}'::jsonb, 'extra', '{"status":"В пути","shipment":"ZZ-SHIP-N2"}'::jsonb),
    jsonb_build_object('row', 4, 'colibri', rw || '{"Код цвета":"WG","Серийный номер":"ZZ.NC.0002"}'::jsonb, 'extra', '{}'::jsonb)));
  res := stk_import(f, 'Alex', false);
  x := res->'rows'->0;
  assert x->>'status' = 'create' and (x->>'new_colour')::boolean and x->>'variant_id' = 'ZZ-NC-1-YG' and x->>'model_id' = 'ZZ-NC-1', format('row 2: %s', x);
  x := res->'rows'->1;
  assert x->>'status' = 'create' and (x->>'new_colour')::boolean and x->>'variant_id' = 'ZZ-NC-1-YG' and (x->>'serial_pending')::boolean, format('row 3: %s', x);
  x := res->'rows'->2;
  assert x->>'status' = 'create' and not (x ? 'new_colour') and x->>'variant_id' = 'ZZ-NC-1-WG', format('row 4: %s', x);
  assert (res->'summary'->>'new_colours')::int = 1 and (res->'summary'->>'create')::int = 3 and not (res->'summary' ? 'new_designs'),
         format('summary: %s', res->'summary');
  assert not exists (select 1 from cat_variants where variant_id = 'ZZ-NC-1-YG'), 'a preview creates no colour';
  res := stk_import(f, 'Alex', true);
  assert (select count(*) from cat_models where model_id like 'ZZ-NC-1%') = 1, 'one design';
  assert (select count(*) from cat_variants where model_id = 'ZZ-NC-1') = 2 and (select variant_count from cat_models where model_id = 'ZZ-NC-1') = 2, 'two colours';
  assert (select colour_code = 'YG' and colour_name_ru = 'Жёлтое золото' and sources = '{upload}' and confidence = 'low'
            from cat_variants where variant_id = 'ZZ-NC-1-YG'),
         format('the new colour: %s', (select to_jsonb(v) from cat_variants v where variant_id = 'ZZ-NC-1-YG'));
  assert (select variant_id from ops_pieces where serial = 'ZZ.NC.0001') = 'ZZ-NC-1-YG', 'the piece with its serial is on YG';
  assert (select count(*) from ops_pieces where shipment = 'ZZ-SHIP-N2' and serial_pending and variant_id = 'ZZ-NC-1-YG') = 1, 'the serial-less piece is on YG';
  assert (select variant_id from ops_pieces where serial = 'ZZ.NC.0002') = 'ZZ-NC-1-WG', 'a WG row stays on WG';
  assert (select qty_transit from cat_variants where variant_id = 'ZZ-NC-1-YG') = 2, 'the colour is counted';
  -- loaded again: nothing created
  n := (select count(*) from ops_pieces);
  res := stk_import(f, 'Alex', false);
  assert (res->'summary'->>'create')::int = 0 and not (res->'summary' ? 'new_colours'), format('again: %s', res->'summary');
  res := stk_import(f, 'Alex', true);
  assert (select count(*) from ops_pieces) = n and (select count(*) from cat_variants where model_id = 'ZZ-NC-1') = 2, 'nothing created twice';
  -- a third colour on a design that now has two: colour_unclear, as today
  res := stk_import(jsonb_build_object('file_name', 'upl t6c c.xlsx', 'rows', jsonb_build_array(
    jsonb_build_object('row', 2, 'colibri', rw || '{"Код цвета":"RG"}'::jsonb, 'extra', '{"status":"В пути","shipment":"ZZ-SHIP-N3"}'::jsonb))), 'Alex', false);
  assert res->'rows'->0->>'status' = 'error' and res->'rows'->0->'errors'->0->>'code' = 'colour_unclear', format('several colours: %s', res->'rows'->0);

  -- an old-style design whose single colour has no code still takes a row with any colour code
  insert into cat_models(model_id, article, brand, category, retail_category, in_stock, model_name)
    values ('ZZ-OC-1', 'ZZ-OC-1', 'Zz Oc', 'jewellery', 'ring', false, 'Zz Oc ring');
  insert into cat_variants(variant_id, model_id, colour_code, in_stock, sort_order) values ('ZZ-OC-1', 'ZZ-OC-1', null, false, 1);
  res := stk_import(jsonb_build_object('file_name', 'upl t6c d.xlsx', 'rows', jsonb_build_array(
    jsonb_build_object('row', 2, 'colibri', '{"Бренд":"Zz Oc","Артикул":"ZZ-OC-1","Код цвета":"YG","Серийный номер":"ZZ.NC.0101"}'::jsonb, 'extra', '{}'::jsonb))), 'Alex', true);
  assert res->'rows'->0->>'variant_id' = 'ZZ-OC-1' and not (res->'rows'->0 ? 'new_colour') and not (res->'summary' ? 'new_colours'),
         format('old-style design: %s', res->'rows'->0);
  -- a row without a colour code on a one-colour design: its colour, as today
  res := stk_import(jsonb_build_object('file_name', 'upl t6c e.xlsx', 'rows', jsonb_build_array(
    jsonb_build_object('row', 2, 'colibri', '{"Бренд":"Zz Nc","Артикул":"ZZ-NC-2","Код цвета":"WG"}'::jsonb, 'extra', '{"status":"В пути","shipment":"ZZ-SHIP-N4","category":"Кольцо"}'::jsonb))), 'Alex', true);
  res := stk_import(jsonb_build_object('file_name', 'upl t6c f.xlsx', 'rows', jsonb_build_array(
    jsonb_build_object('row', 2, 'colibri', '{"Бренд":"Zz Nc","Артикул":"ZZ-NC-2","Серийный номер":"ZZ.NC.0201"}'::jsonb, 'extra', '{}'::jsonb))), 'Alex', false);
  assert res->'rows'->0->>'variant_id' = 'ZZ-NC-2-WG' and not (res->'rows'->0 ? 'new_colour'), format('no colour code: %s', res->'rows'->0);

  -- closed to the API roles
  assert not has_function_privilege('anon', 'public.stk_new_colour(text, jsonb, boolean)', 'execute')
     and not has_function_privilege('authenticated', 'public.stk_new_colour(text, jsonb, boolean)', 'execute'), 'closed';
end $$;
select 'upl_t6c ok' as result;
rollback;

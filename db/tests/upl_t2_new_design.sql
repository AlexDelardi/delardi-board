-- Stock upload, release 1, task 2: the upload creates a design the Catalogue does not have, marked new.
-- Invented fixtures (brands "Zz Maison", "Zz Other", "Zz Brandnew", references ZZ-NEW-*, serials ZZ.NEW.*). Rolled back.
begin;
do $$
declare res jsonb; f jsonb; x jsonb; n int; nm int; nv int; np int;
  ex constant jsonb := '{"status":"В пути","category":"Кольцо","model_name":"Zz Aurora ring","collection":"Zz Aurora"}'::jsonb;
begin
  -- one brand the Catalogue knows, and another brand's design whose model_id is a reference the file will use
  insert into cat_models(model_id, article, brand, category, retail_category, in_stock, model_name)
    values ('ZZ-MAISON-A', 'ZZ-MAISON-A', 'Zz Maison', 'jewellery', 'ring', false, 'Zz Maison ring'),
           ('ZZ-CLASH-1', 'ZZ-OTHER-REF', 'Zz Other', 'jewellery', 'bracelet', false, 'Zz Other bracelet');
  insert into cat_variants(variant_id, model_id, colour_code, in_stock, sort_order)
    values ('ZZ-MAISON-A-WG', 'ZZ-MAISON-A', 'WG', false, 1), ('ZZ-CLASH-1', 'ZZ-CLASH-1', null, false, 1);

  -- unknown reference of a known brand, category given: preview says create + new_design, not new_brand
  f := jsonb_build_object('file_name', 'upl t2 a.xlsx', 'rows', jsonb_build_array(
    jsonb_build_object('row', 2, 'colibri', '{"Бренд":"Zz Maison","Артикул":"ZZ-NEW-1","Серийный номер":"ZZ.NEW.0001","Код цвета":"wg","Наименование цвета":"Белое золото"}'::jsonb,
                       'extra', ex || '{"shipment":"ZZ-SHIP-N1"}'::jsonb)));
  res := stk_import(f, 'Alex', false);
  x := res->'rows'->0;
  assert x->>'status' = 'create' and (x->>'new_design')::bool and not (x->>'new_brand')::bool, format('preview row: %s', x);
  assert x->>'model_id' = 'ZZ-NEW-1' and x->>'variant_id' = 'ZZ-NEW-1-WG', format('ids: %s', x);
  assert (res->'summary'->>'new_designs')::int = 1 and not (res->'summary' ? 'new_brands'), format('preview summary: %s', res->'summary');
  assert not exists (select 1 from cat_models where model_id = 'ZZ-NEW-1'), 'a preview creates no design';
  -- applied: model, variant, piece exist; the model is marked new; the Catalogue counts it in transit
  res := stk_import(f, 'Alex', true);
  assert (select is_new and new_by = 'Alex' and new_since is not null and brand = 'Zz Maison' and article = 'ZZ-NEW-1' and brand_raw = array['Zz Maison']
                 and category = 'jewellery' and retail_category = 'ring' and model_name = 'Zz Aurora ring' and collection = 'Zz Aurora' and qty_transit = 1
            from cat_models where model_id = 'ZZ-NEW-1'), format('model: %s', (select to_jsonb(m) - 'search_text' from cat_models m where model_id = 'ZZ-NEW-1'));
  assert exists (select 1 from cat_variants where variant_id = 'ZZ-NEW-1-WG' and model_id = 'ZZ-NEW-1' and colour_code = 'WG' and colour_name_ru = 'Белое золото'
                   and sources = '{upload}' and confidence = 'low' and qty_transit = 1), 'variant';
  assert (select model_id = 'ZZ-NEW-1' and variant_id = 'ZZ-NEW-1-WG' and state = 'in_transit' from ops_pieces where serial = 'ZZ.NEW.0001'), 'piece';
  -- the new design is found by the catalogue search text
  assert (select search_text like '%aurora%' from cat_models where model_id = 'ZZ-NEW-1'), 'search text';
  -- the same file again creates nothing new
  nm := (select count(*) from cat_models); nv := (select count(*) from cat_variants); np := (select count(*) from ops_pieces);
  res := stk_import(f, 'Alex', false);
  assert res->'rows'->0->>'status' <> 'create' and not (res->'summary' ? 'new_designs'), format('second preview: %s', res);
  res := stk_import(f, 'Alex', true);
  assert (select count(*) from cat_models) = nm and (select count(*) from cat_variants) = nv and (select count(*) from ops_pieces) = np, 'loaded twice: nothing new';

  -- brand typed 'zz  maison' reuses 'Zz Maison'
  -- a brand nothing has: new_brand true, brand stored as typed (trimmed, single spaces)
  -- reference equal to another brand's model_id: model_id becomes reference || '~' || ops_brand_key(brand); the other design untouched
  f := jsonb_build_object('file_name', 'upl t2 b.xlsx', 'rows', jsonb_build_array(
    jsonb_build_object('row', 2, 'colibri', '{"Бренд":"zz  maison","Артикул":"ZZ-NEW-2","Серийный номер":"ZZ.NEW.0002"}'::jsonb, 'extra', '{"category":"ring"}'::jsonb),
    jsonb_build_object('row', 3, 'colibri', '{"Бренд":"  Zz   Brandnew ","Артикул":"ZZ-NEW-3","Серийный номер":"ZZ.NEW.0003"}'::jsonb, 'extra', '{"category":"Серьги"}'::jsonb),
    jsonb_build_object('row', 4, 'colibri', '{"Бренд":"zz brandnew","Артикул":"ZZ-NEW-4","Серийный номер":"ZZ.NEW.0004"}'::jsonb, 'extra', '{"category":"BRACELET"}'::jsonb),
    jsonb_build_object('row', 5, 'colibri', '{"Бренд":"Zz Maison","Артикул":"ZZ-CLASH-1","Серийный номер":"ZZ.NEW.0005"}'::jsonb, 'extra', '{"category":"КОЛЬЕ"}'::jsonb)));
  res := stk_import(f, 'Alex', false);
  assert (res->'summary'->>'create')::int = 4 and (res->'summary'->>'new_designs')::int = 4 and (res->'summary'->>'new_brands')::int = 1, format('b summary: %s', res->'summary');
  assert not (res->'rows'->0->>'new_brand')::bool and (res->'rows'->1->>'new_brand')::bool and (res->'rows'->2->>'new_brand')::bool, format('b rows: %s', res->'rows');
  assert res->'rows'->3->>'model_id' = 'ZZ-CLASH-1~zzmaison', format('clash: %s', res->'rows'->3);
  res := stk_import(f, 'Alex', true);
  assert (select brand from cat_models where model_id = 'ZZ-NEW-2') = 'Zz Maison', 'brand reused';
  assert (select brand from cat_models where model_id = 'ZZ-NEW-3') = 'Zz Brandnew' and (select brand from cat_models where model_id = 'ZZ-NEW-4') = 'Zz Brandnew',
         'new brand trimmed, single spaces, one spelling';
  assert (select retail_category from cat_models where model_id = 'ZZ-NEW-3') = 'earrings' and (select retail_category from cat_models where model_id = 'ZZ-NEW-4') = 'bracelet', 'Серьги, BRACELET';
  assert (select brand = 'Zz Maison' and article = 'ZZ-CLASH-1' and retail_category = 'necklace' from cat_models where model_id = 'ZZ-CLASH-1~zzmaison'), 'clash: own model';
  assert (select brand = 'Zz Other' and article = 'ZZ-OTHER-REF' and model_name = 'Zz Other bracelet' and not is_new from cat_models where model_id = 'ZZ-CLASH-1')
     and (select count(*) from cat_variants where model_id = 'ZZ-CLASH-1') = 1, 'the other design untouched';
  assert (select model_id from ops_pieces where serial = 'ZZ.NEW.0005') = 'ZZ-CLASH-1~zzmaison', 'piece on the new design';
  res := stk_import(f, 'Alex', false);
  assert (res->'summary'->>'create')::int = 0 and not (res->'summary' ? 'new_designs') and not (res->'summary' ? 'new_brands'), format('b again: %s', res->'summary');

  -- no category on a new design: error design_needs_category, nothing created (a row without a serial cannot wait)
  -- a category word nothing maps: error bad_category
  f := jsonb_build_object('file_name', 'upl t2 c.xlsx', 'rows', jsonb_build_array(
    jsonb_build_object('row', 2, 'colibri', '{"Бренд":"Zz Maison","Артикул":"ZZ-NEW-5"}'::jsonb, 'extra', '{"status":"В пути","shipment":"ZZ-SHIP-N2"}'::jsonb),
    jsonb_build_object('row', 3, 'colibri', '{"Бренд":"Zz Maison","Артикул":"ZZ-NEW-6"}'::jsonb, 'extra', '{"status":"В пути","shipment":"ZZ-SHIP-N2","category":"Тиара"}'::jsonb)));
  res := stk_import(f, 'Alex', false);
  assert res->'rows'->0->'errors' = '[{"code":"design_needs_category"}]'::jsonb, format('no category: %s', res->'rows'->0);
  assert res->'rows'->1->'errors' = '[{"code":"bad_category"}]'::jsonb, format('bad category: %s', res->'rows'->1);
  begin perform stk_import(f, 'Alex', true); assert false, 'rows with errors loaded';
  exception when raise_exception then null; end;
  assert not exists (select 1 from cat_models where model_id in ('ZZ-NEW-5', 'ZZ-NEW-6')), 'nothing created';
  -- with a serial the row can still wait for Colibri: no category waits as before; a category nothing maps waits and says why
  res := stk_import(jsonb_build_object('file_name', 'upl t2 d.xlsx', 'rows', jsonb_build_array(
    jsonb_build_object('row', 2, 'colibri', '{"Бренд":"Zz Maison","Артикул":"ZZ-NEW-5","Серийный номер":"ZZ.NEW.0006"}'::jsonb, 'extra', '{}'::jsonb),
    jsonb_build_object('row', 3, 'colibri', '{"Бренд":"Zz Maison","Артикул":"ZZ-NEW-6","Серийный номер":"ZZ.NEW.0007"}'::jsonb, 'extra', '{"category":"Тиара"}'::jsonb))), 'Alex', false);
  assert res->'rows'->0->>'status' = 'pending' and res->'rows'->0->>'reason' = 'no_design', format('serial, no category: %s', res->'rows'->0);
  assert res->'rows'->1->>'status' = 'pending' and res->'rows'->1->>'reason' = 'bad_category', format('serial, bad category: %s', res->'rows'->1);

  -- two rows of the same new reference, colours WG and YG: one model, two variants, variant_count = 2
  -- (no serials: pieces in transit; a second load creates nothing)
  f := jsonb_build_object('file_name', 'upl t2 e.xlsx', 'rows', jsonb_build_array(
    jsonb_build_object('row', 2, 'colibri', '{"Бренд":"Zz Maison","Артикул":"ZZ-NEW-7","Код цвета":"WG","Размер":"16"}'::jsonb, 'extra', '{"status":"В пути","shipment":"ZZ-SHIP-N3","category":"Кольцо"}'::jsonb),
    jsonb_build_object('row', 3, 'colibri', '{"Бренд":"Zz Maison","Артикул":"ZZ NEW 7","Код цвета":"YG","Размер":"16"}'::jsonb, 'extra', '{"status":"В пути","shipment":"ZZ-SHIP-N3","category":"Кольцо"}'::jsonb),
    jsonb_build_object('row', 4, 'colibri', '{"Бренд":"Zz Maison","Артикул":"ZZ-NEW-7","Код цвета":"YG","Размер":"16"}'::jsonb, 'extra', '{"status":"В пути","shipment":"ZZ-SHIP-N3","category":"Кольцо"}'::jsonb)));
  res := stk_import(f, 'Alex', false);
  assert (res->'summary'->>'create')::int = 3 and (res->'summary'->>'new_designs')::int = 1 and (res->'summary'->>'error')::int = 0, format('e preview: %s', res);
  assert res->'rows'->1->>'model_id' = 'ZZ-NEW-7' and res->'rows'->1->>'variant_id' = 'ZZ-NEW-7-YG', format('e row 3: %s', res->'rows'->1);
  res := stk_import(f, 'Alex', true);
  assert (select variant_count = 2 and qty_transit = 3 from cat_models where model_id = 'ZZ-NEW-7') and (select count(*) from cat_variants where model_id = 'ZZ-NEW-7') = 2,
         format('one model, two variants: %s', (select to_jsonb(m) - 'search_text' from cat_models m where model_id = 'ZZ-NEW-7'));
  assert (select count(*) from ops_pieces where shipment = 'ZZ-SHIP-N3' and serial_pending) = 3
     and (select count(*) from ops_pieces where shipment = 'ZZ-SHIP-N3' and variant_id = 'ZZ-NEW-7-YG') = 2, 'three pieces';
  nm := (select count(*) from cat_models); nv := (select count(*) from cat_variants); np := (select count(*) from ops_pieces);
  res := stk_import(f, 'Alex', false);
  assert (res->'summary'->>'create')::int = 0 and (res->'summary'->>'same')::int = 3, format('e again: %s', res->'summary');
  res := stk_import(f, 'Alex', true);
  assert (select count(*) from cat_models) = nm and (select count(*) from cat_variants) = nv and (select count(*) from ops_pieces) = np, 'e loaded twice: nothing new';

  -- 'Часы' -> category watch / retail watch; 'Ремешок' -> accessory / strap; 'застёжка' -> accessory / clasp; no colour code: variant_id = model_id
  res := stk_import(jsonb_build_object('file_name', 'upl t2 f.xlsx', 'rows', jsonb_build_array(
    jsonb_build_object('row', 2, 'colibri', '{"Бренд":"Zz Maison","Артикул":"ZZ-NEW-8","Серийный номер":"ZZ.NEW.0008"}'::jsonb, 'extra', '{"category":"Часы"}'::jsonb),
    jsonb_build_object('row', 3, 'colibri', '{"Бренд":"Zz Maison","Артикул":"ZZ-NEW-9","Серийный номер":"ZZ.NEW.0009"}'::jsonb, 'extra', '{"category":" Ремешок "}'::jsonb),
    jsonb_build_object('row', 4, 'colibri', '{"Бренд":"Zz Maison","Артикул":"ZZ-NEW-10","Серийный номер":"ZZ.NEW.0010"}'::jsonb, 'extra', '{"category":"Застёжка"}'::jsonb))), 'Alex', true);
  assert (select (category, retail_category) = ('watch', 'watch') from cat_models where model_id = 'ZZ-NEW-8'), 'Часы';
  assert (select (category, retail_category) = ('accessory', 'strap') from cat_models where model_id = 'ZZ-NEW-9'), 'Ремешок';
  assert (select (category, retail_category) = ('accessory', 'clasp') from cat_models where model_id = 'ZZ-NEW-10'), 'Застёжка';
  assert exists (select 1 from cat_variants where variant_id = 'ZZ-NEW-8' and model_id = 'ZZ-NEW-8'), 'no colour: variant_id = model_id';
  assert (select state from ops_pieces where serial = 'ZZ.NEW.0008') = 'in_stock', 'no status: in stock';

  -- stk_new_design on its own
  x := stk_new_design('Zz Maison', 'ZZ-NEW-11', '{"colibri":{},"extra":{"category":"pendant"}}'::jsonb, 'Alex', false);
  assert x = '{"model_id":"ZZ-NEW-11","variant_id":"ZZ-NEW-11","new_brand":false}'::jsonb, format('stk_new_design: %s', x);
  x := stk_new_design('Zz Maison', 'ZZ-NEW-12', '{"colibri":{},"extra":{}}'::jsonb, 'Alex', false);
  assert x = '{"errors":[{"code":"design_needs_category"}]}'::jsonb, format('stk_new_design, no category: %s', x);

  -- cat_clear_new by an actor without manage_catalogue raises; with it, is_new becomes false
  insert into board_users(name, signin_hash, can_view_catalogue) values ('Zz Viewer', 'not-a-real-hash-upl-t2-a', true);
  insert into board_users(name, signin_hash, can_view_catalogue, can_manage_catalogue) values ('Zz Curator', 'not-a-real-hash-upl-t2-b', true, true);
  begin perform cat_clear_new('ZZ-NEW-1', 'Zz Viewer'); assert false, 'viewer cleared the mark';
  exception when raise_exception then assert sqlerrm = 'Your account cannot change the catalogue.', sqlerrm; end;
  begin perform cat_clear_new('ZZ-NEW-1', 'Alex'); assert false, 'Alex (stock right only) cleared the mark';
  exception when raise_exception then null; end;
  assert (select is_new from cat_models where model_id = 'ZZ-NEW-1'), 'still new';
  perform cat_clear_new('ZZ-NEW-1', 'Zz Curator');
  assert (select not is_new from cat_models where model_id = 'ZZ-NEW-1'), 'mark cleared';

  -- a Catalogue load keeps working with the new columns (its rows carry no is_new)
  assert not (select is_new from cat_models where model_id = 'ZZ-MAISON-A'), 'existing designs are not new';

  -- closed to the API roles
  assert not has_function_privilege('anon', 'public.stk_new_design(text, text, jsonb, text, boolean)', 'execute')
     and not has_function_privilege('authenticated', 'public.stk_new_design(text, text, jsonb, text, boolean)', 'execute')
     and not has_function_privilege('anon', 'public.cat_clear_new(text, text)', 'execute')
     and not has_function_privilege('authenticated', 'public.cat_clear_new(text, text)', 'execute'), 'closed';
end $$;
select 'upl_t2 ok' as result;
rollback;

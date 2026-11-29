-- Stock upload, release 1, final fixes (7): a reference with spaces or quotes still gets an id the Catalogue can open.
-- Invented fixtures (brand "Zz Sp", references "ZZ SP 1" / ZZ'SP"2). Rolled back.
begin;
do $$
declare res jsonb; f jsonb; x jsonb; n int;
begin
  f := jsonb_build_object('file_name', 'upl t6f a.xlsx', 'rows', jsonb_build_array(
    jsonb_build_object('row', 2, 'colibri', '{"Бренд":"Zz Sp","Артикул":"ZZ  SP 1","Код цвета":"w g","Серийный номер":"ZZ.SP.0001"}'::jsonb,
                       'extra', '{"status":"В пути","category":"Часы"}'::jsonb),
    jsonb_build_object('row', 3, 'colibri', '{"Бренд":"Zz Sp","Артикул":"ZZ''SP\"2","Серийный номер":"ZZ.SP.0002"}'::jsonb,
                       'extra', '{"status":"В пути","category":"Часы"}'::jsonb)));
  res := stk_import(f, 'Alex', false);
  x := res->'rows'->0;
  assert x->>'status' = 'create' and x->>'model_id' = 'ZZ-SP-1' and x->>'variant_id' = 'ZZ-SP-1-W-G', format('spaces: %s', x);
  x := res->'rows'->1;
  assert x->>'status' = 'create' and x->>'model_id' = 'ZZSP2', format('quotes: %s', x);
  res := stk_import(f, 'Alex', true);
  assert (select article = 'ZZ  SP 1' from cat_models where model_id = 'ZZ-SP-1'), 'the reference itself is kept as typed';
  assert not exists (select 1 from cat_models where brand = 'Zz Sp' and model_id ~ '[\s"''\\]'), 'no id with a space, a quote or a backslash';
  assert not exists (select 1 from cat_variants v join cat_models m using (model_id) where m.brand = 'Zz Sp' and v.variant_id ~ '[\s"''\\]'), 'nor a colour id';
  -- loaded again: the same designs, nothing new
  n := (select count(*) from cat_models where brand = 'Zz Sp');
  res := stk_import(f, 'Alex', false);
  assert (res->'summary'->>'create')::int = 0 and not (res->'summary' ? 'new_designs'), format('again: %s', res->'summary');
  assert (select count(*) from cat_models where brand = 'Zz Sp') = n, 'no design twice';
  -- a second colour typed with a space on such a design
  res := stk_import(jsonb_build_object('file_name', 'upl t6f b.xlsx', 'rows', jsonb_build_array(
    jsonb_build_object('row', 2, 'colibri', '{"Бренд":"Zz Sp","Артикул":"ZZ SP 1","Код цвета":"y g","Серийный номер":"ZZ.SP.0003"}'::jsonb,
                       'extra', '{"status":"В пути"}'::jsonb))), 'Alex', true);
  assert exists (select 1 from cat_variants where variant_id = 'ZZ-SP-1-Y-G' and model_id = 'ZZ-SP-1'), 'the new colour id is safe too';
  assert not has_function_privilege('anon', 'public.stk_id_safe(text)', 'execute'), 'closed';
end $$;
select 'upl_t6f ok' as result;
rollback;

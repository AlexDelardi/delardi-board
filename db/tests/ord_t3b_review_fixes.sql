-- To order, step 3a review fixes (20261207_ord_3b_review_fixes.sql), one block per item (F2, F3, F4, F5, F8, F9).
-- Invented fixtures (brands "Zz Fixbrand…", references ZZ-FIX-*, serials ZZ.FIX.*, user "ZZ Fixer"). Rolled back.
begin;
do $$
declare res jsonb; f jsonb; v_rows jsonb; v_plan text; v_err text;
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
end $$;
select 'ord_t3b_review_fixes ok' as result;
rollback;

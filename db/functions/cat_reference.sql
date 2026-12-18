-- public.cat_reference()
-- Generated from the database by db/dev/export_functions.sh. Change the function here, then make the migration
-- with db/dev/make_paste.sh — see db/functions/README.md
CREATE OR REPLACE FUNCTION public.cat_reference()
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  select jsonb_build_object(
    'brands', (select jsonb_agg(jsonb_build_object('brand', brand, 'models', n, 'in_stock', s, 'in_transit', t, 'to_order', o) order by brand)
               from (select brand, count(*) n, count(*) filter (where in_stock) s, count(*) filter (where qty_transit > 0) t,
                            count(*) filter (where to_order) o
                       from (select * from cat_models where not hidden) cat_models group by brand) b),
    'categories', (select jsonb_agg(jsonb_build_object('category', category, 'retail_category', retail_category, 'models', n, 'in_stock', s) order by category, retail_category)
               from (select category, retail_category, count(*) n, count(*) filter (where in_stock) s from (select * from cat_models where not hidden) cat_models group by 1,2) c),
    'collections', (select jsonb_agg(jsonb_build_object('brand', brand, 'collection', collection, 'models', n, 'in_stock', s) order by brand, collection)
               from (select brand, collection, count(*) n, count(*) filter (where in_stock) s from (select * from cat_models where not hidden) cat_models where collection is not null group by 1,2) k),
    'metals', (select jsonb_agg(jsonb_build_object('key', k, 'models', n, 'in_stock', s) order by s desc)
               from (select unnest(metal_keys) k, count(*) n, count(*) filter (where in_stock) s from (select * from cat_models where not hidden) cat_models group by 1) x),
    'stones', (select jsonb_agg(jsonb_build_object('key', k, 'models', n, 'in_stock', s) order by s desc)
               from (select unnest(stone_keys) k, count(*) n, count(*) filter (where in_stock) s from (select * from cat_models where not hidden) cat_models group by 1) x),
    'movements', (select jsonb_agg(jsonb_build_object('key', movement, 'models', n, 'in_stock', s) order by s desc)
               from (select movement, count(*) n, count(*) filter (where in_stock) s from (select * from cat_models where not hidden) cat_models where movement is not null group by 1) x),
    'sizes', (select jsonb_agg(jsonb_build_object('cat', retail_category, 'size', sz, 'models', n, 'in_stock', s) order by retail_category, sz)
               from (select retail_category, unnest(size_keys) sz, count(*) n, count(*) filter (where in_stock) s from (select * from cat_models where not hidden) cat_models group by 1,2) x),
    'case_mm', (select jsonb_build_object('min', min(case_mm), 'max', max(case_mm), 'models', count(*)) from (select * from cat_models where not hidden) cat_models where case_mm is not null),
    'expected', (select jsonb_agg(jsonb_build_object('category', category, 'key', key, 'section', section, 'crucial', crucial) order by category, sort_order) from cat_expected_keys),
    'run', (select jsonb_build_object('id', id, 'run_at', run_at, 'source_built', source_built, 'counts', counts) from cat_import_runs order by id desc limit 1)
  );
$function$;
revoke execute on function public.cat_reference() from public, anon, authenticated;
grant execute on function public.cat_reference() to service_role;

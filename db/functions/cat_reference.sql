-- public.cat_reference()
-- Generated from the database by db/dev/export_functions.sh. Change the function here, then make the migration
-- with db/dev/make_paste.sh — see db/functions/README.md
CREATE OR REPLACE FUNCTION public.cat_reference()
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  -- Counts are of designs: with the switch on (cat_facet_revision.folded) the references of one fold are one design, as in the
  -- list a tile opens (cat_filter_v2, folds). `folds` tells the service so.
  with switch as (select coalesce((select folded from cat_facet_revision where singleton), false) folded),
  shown as materialized (
    select m.*, coalesce('fold ' || f.fold_id, m.model_id) gid
      from cat_models m left join cat_fold_members f on f.model_id = m.model_id and (select folded from switch)
     where not m.hidden)
  select jsonb_build_object(
    'folds', (select folded from switch),
    'brands', (select jsonb_agg(jsonb_build_object('brand', brand, 'models', n, 'in_stock', s, 'in_transit', t, 'to_order', o) order by brand)
               from (select brand, count(distinct gid) n, count(distinct gid) filter (where in_stock) s, count(distinct gid) filter (where qty_transit > 0) t,
                            count(distinct gid) filter (where to_order) o
                       from shown group by brand) b),
    'categories', (select jsonb_agg(jsonb_build_object('category', category, 'retail_category', retail_category, 'models', n, 'in_stock', s) order by category, retail_category)
               from (select category, retail_category, count(distinct gid) n, count(distinct gid) filter (where in_stock) s from shown group by 1,2) c),
    'collections', (select jsonb_agg(jsonb_build_object('brand', brand, 'collection', collection, 'models', n, 'in_stock', s) order by brand, collection)
               from (select brand, collection, count(distinct gid) n, count(distinct gid) filter (where in_stock) s from shown where collection is not null group by 1,2) k),
    'metals', (select jsonb_agg(jsonb_build_object('key', k, 'models', n, 'in_stock', s) order by s desc)
               from (select unnest(metal_keys) k, count(distinct gid) n, count(distinct gid) filter (where in_stock) s from shown group by 1) x),
    'stones', (select jsonb_agg(jsonb_build_object('key', k, 'models', n, 'in_stock', s) order by s desc)
               from (select unnest(stone_keys) k, count(distinct gid) n, count(distinct gid) filter (where in_stock) s from shown group by 1) x),
    'movements', (select jsonb_agg(jsonb_build_object('key', movement, 'models', n, 'in_stock', s) order by s desc)
               from (select movement, count(distinct gid) n, count(distinct gid) filter (where in_stock) s from shown where movement is not null group by 1) x),
    'sizes', (select jsonb_agg(jsonb_build_object('cat', retail_category, 'size', sz, 'models', n, 'in_stock', s) order by retail_category, sz)
               from (select retail_category, unnest(size_keys) sz, count(distinct gid) n, count(distinct gid) filter (where in_stock) s from shown group by 1,2) x),
    'case_mm', (select jsonb_build_object('min', min(case_mm), 'max', max(case_mm), 'models', count(distinct gid)) from shown where case_mm is not null),
    'expected', (select jsonb_agg(jsonb_build_object('category', category, 'key', key, 'section', section, 'crucial', crucial) order by category, sort_order) from cat_expected_keys),
    'run', (select jsonb_build_object('id', id, 'run_at', run_at, 'source_built', source_built, 'counts', counts) from cat_import_runs order by id desc limit 1)
  );
$function$;
revoke execute on function public.cat_reference() from public, anon, authenticated;
grant execute on function public.cat_reference() to service_role;

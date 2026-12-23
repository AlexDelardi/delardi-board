-- public.cat_fold_versions(p_models text[])
-- Generated from the database by db/dev/export_functions.sh. Change the function here, then make the migration
-- with db/dev/make_paste.sh — see db/functions/README.md
CREATE OR REPLACE FUNCTION public.cat_fold_versions(p_models text[])
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
  -- The folds these references stand on: {model_id: {fold_id, design_no, versions}}; a reference without a fold, or whose
  -- sisters have all left the Catalogue, is not in the answer. A version is a colour of a reference, with its label
  -- (cat_fold_label), its stock as the cards read it and the price it is listed by. Sold-out versions are in it. Nothing while
  -- the switch (cat_facet_revision.folded) is off.
  with asked as (select f.model_id, f.fold_id from cat_fold_members f where f.model_id = any(p_models) and f.fold_id is not null
    and (select r.folded from cat_facet_revision r where r.singleton)),
  a as materialized (
    select v.variant_id, max(a.value) filter (where a.key = 'total_stone_carat') carat, max(a.value) filter (where a.key = 'strap_material_colour') strap
      from cat_fold_members f join cat_variants v using (model_id) left join cat_attributes a on a.variant_id = v.variant_id and a.key in ('total_stone_carat', 'strap_material_colour')
     where f.fold_id in (select fold_id from asked) group by v.variant_id),
  z as (
    select f.fold_id, count(distinct m.model_id) refs, jsonb_agg(
        jsonb_build_object('model_id', m.model_id, 'article', m.article, 'variant_id', v.variant_id, 'colour_code', v.colour_code,
          'in_stock', v.in_stock, 'qty_transit', v.qty_transit, 'to_order', v.to_order, 'price_min_uzs', m.list_price_min_uzs, 'price_max_uzs', m.list_price_max_uzs,
          'qty_damaged', v.qty_damaged, 'qty_reserved', v.qty_reserved, 'qty_booked_out', v.qty_booked_out)
        || cat_fold_label(m.brand, m.article, m.retail_category, v.colour_code, a.carat, a.strap)
        || case when a.strap is not null and t.ru is not null then jsonb_build_object('strap_ru', t.ru) else '{}'::jsonb end
        order by m.model_id, v.sort_order, v.variant_id) versions
      from cat_fold_members f join cat_models m using (model_id) join cat_variants v using (model_id) join a using (variant_id)
      left join cat_text_ru t on t.en = a.strap
     where f.fold_id in (select fold_id from asked) and not m.hidden
     group by f.fold_id)
  select coalesce(jsonb_object_agg(q.model_id, jsonb_build_object('fold_id', d.fold_id, 'design_no', d.design_no, 'versions', z.versions)), '{}'::jsonb)
    from asked q join cat_folds d using (fold_id) join z using (fold_id) where z.refs > 1
$function$;
revoke execute on function public.cat_fold_versions(text[]) from public, anon, authenticated;
grant execute on function public.cat_fold_versions(text[]) to service_role;

-- public.cat_fold_row(p_model text)
-- Generated from the database by db/dev/export_functions.sh. Change the function here, then make the migration
-- with db/dev/make_paste.sh — see db/functions/README.md
CREATE OR REPLACE FUNCTION public.cat_fold_row(p_model text)
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
  -- One reference of the Catalogue in the form cat_fold_suggest reads (an upload builds the same from a file's row).
  select jsonb_build_object('model_id', m.model_id, 'brand', m.brand, 'article', m.article, 'retail_category', m.retail_category,
      'name', m.model_name, 'stone_keys', to_jsonb(m.stone_keys),
      'colours', coalesce((select jsonb_agg(distinct upper(btrim(v.colour_code))) from cat_variants v
                            where v.model_id = m.model_id and nullif(btrim(v.colour_code), '') is not null), '[]'::jsonb),
      'strap', (select min(lower(btrim(a.value))) from cat_variants v join cat_attributes a using (variant_id)
                 where v.model_id = m.model_id and a.key = 'strap_material_colour'),
      'carat', (select max(replace(a.value, ',', '.')::numeric) from cat_variants v join cat_attributes a using (variant_id)
                 where v.model_id = m.model_id and a.key = 'total_stone_carat' and a.value ~ '^\s*[0-9]+([.,][0-9]+)?\s*$'),
      'price', (select max(coalesce(v.price_uzs, v.order_price_uzs)) from cat_variants v where v.model_id = m.model_id))
    from cat_models m where m.model_id = p_model
$function$;
revoke execute on function public.cat_fold_row(text) from public, anon, authenticated;
grant execute on function public.cat_fold_row(text) to service_role;

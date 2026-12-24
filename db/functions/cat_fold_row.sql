-- public.cat_fold_row(p_model text)
-- Generated from the database by db/dev/export_functions.sh. Change the function here, then make the migration
-- with db/dev/make_paste.sh — see db/functions/README.md
CREATE OR REPLACE FUNCTION public.cat_fold_row(p_model text)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
-- (plpgsql, so that its plan is kept: a load asks it thousands of times)
begin
  return (
  -- One reference of the Catalogue in the form cat_fold_suggest reads (an upload builds the same from a file's row).
  -- read_as: everything the rule reads but the price and the carat; when it changes, the reference is judged anew.
  select r || jsonb_build_object('read_as', concat_ws('|', ops_brand_key(r->>'brand'), r->>'article', r->>'retail_category', lower(btrim(r->>'name')), r->>'stone_keys', r->>'colours', r->>'strap')) from (
  select jsonb_build_object('model_id', m.model_id, 'brand', m.brand, 'article', m.article, 'retail_category', m.retail_category,
      'name', m.model_name, -- no stones on file next to a stone weight: the stones are not known
      'stone_keys', case when m.stone_keys = '{}' and exists (select 1 from cat_variants v join cat_attributes a using (variant_id)
                                 where v.model_id = m.model_id and a.key = 'total_stone_carat' and a.value ~ '[1-9]') then null else to_jsonb(m.stone_keys) end,
      'colours', coalesce((select jsonb_agg(distinct replace(upper(btrim(v.colour_code)), 'RG', 'PG'))   -- rose gold has two codes
                             from cat_variants v
                            where v.model_id = m.model_id and nullif(btrim(v.colour_code), '') is not null), '[]'::jsonb),
      'strap', (select min(lower(btrim(a.value))) from cat_variants v join cat_attributes a using (variant_id)
                 where v.model_id = m.model_id and a.key = 'strap_material_colour'),
      'carat', (select max(replace(a.value, ',', '.')::numeric) from cat_variants v join cat_attributes a using (variant_id)
                 where v.model_id = m.model_id and a.key = 'total_stone_carat' and a.value ~ '^\s*[0-9]+([.,][0-9]+)?\s*$'),
      'price', coalesce((select max(coalesce(v.price_uzs, v.order_price_uzs)) from cat_variants v where v.model_id = m.model_id), 
        -- an upload's price is on its pieces only: those we have or expect, else the last price known
        (select max(o.price_uzs) from cat_variants v join ops_pieces o using (variant_id) where v.model_id = m.model_id and o.state not in ('sold', 'not_received')), m.price_max_uzs)) r
    from cat_models m where m.model_id = p_model) z);
end
$function$;
revoke execute on function public.cat_fold_row(text) from public, anon, authenticated;
grant execute on function public.cat_fold_row(text) to service_role;

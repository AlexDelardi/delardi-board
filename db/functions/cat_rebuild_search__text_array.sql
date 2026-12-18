-- public.cat_rebuild_search(p_models text[])
-- Generated from the database by db/dev/export_functions.sh. Change the function here, then make the migration
-- with db/dev/make_paste.sh — see db/functions/README.md
CREATE OR REPLACE FUNCTION public.cat_rebuild_search(p_models text[])
 RETURNS void
 LANGUAGE sql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  update cat_models m set search_text = lower(concat_ws(' ',
      m.article, m.model_id, m.brand, array_to_string(m.brand_raw,' '), m.category, m.retail_category, m.subcategory,
      m.collection, m.model_name, m.name_en, m.name_ru, m.material,
      (select string_agg(concat_ws(' ', v.variant_id, v.colour_code, v.colour_name_en, v.colour_name_ru, v.material,
                                   v.description_ru, v.description_en), ' ') from cat_variants v where v.model_id = m.model_id),
      (select string_agg(a.value, ' ') from cat_attributes a join cat_variants v using (variant_id) where v.model_id = m.model_id),
      (select string_agg(p.serial, ' ') from ops_pieces p join cat_variants v using (variant_id) where v.model_id = m.model_id and p.state in ('in_stock', 'reserved', 'booked_out', 'damaged'))
  )) where p_models is null or m.model_id in (select unnest(p_models));
$function$;
revoke execute on function public.cat_rebuild_search(text[]) from public, anon, authenticated;
grant execute on function public.cat_rebuild_search(text[]) to service_role;

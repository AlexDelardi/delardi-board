-- public.cat_photos_relink()
-- Generated from the database by db/dev/export_functions.sh. Change the function here, then make the migration
-- with db/dev/make_paste.sh — see db/functions/README.md
CREATE OR REPLACE FUNCTION public.cat_photos_relink()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
begin
  update crm_transactions t set cat_variant_id = d.variant_id, cat_name_ru = d.name_ru, cat_name_en = d.name_en, cat_thumb_url = d.thumb_url
  from (select id, item, cat_model_id, (cat_match_article(article)).variant_id v0 from crm_transactions where cat_model_id = new.model_id) x
  cross join lateral cat_txn_display(x.cat_model_id, x.v0, x.item) d
  where t.id = x.id and t.cat_thumb_url is distinct from d.thumb_url;
  return null;
end $function$;
revoke execute on function public.cat_photos_relink() from public, anon, authenticated;
grant execute on function public.cat_photos_relink() to service_role;

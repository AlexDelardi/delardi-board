-- public.edt_photo_crm_refresh(p_model text)
-- Generated from the database by db/dev/export_functions.sh. Change the function here, then make the migration
-- with db/dev/make_paste.sh — see db/functions/README.md
CREATE OR REPLACE FUNCTION public.edt_photo_crm_refresh(p_model text)
 RETURNS void
 LANGUAGE sql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
  update crm_transactions t set cat_variant_id = d.variant_id, cat_name_ru = d.name_ru, cat_name_en = d.name_en, cat_thumb_url = d.thumb_url
    from (select id, item, cat_model_id, (cat_match_article(article)).variant_id v0 from crm_transactions where cat_model_id = p_model) x
    cross join lateral cat_txn_display(x.cat_model_id, x.v0, x.item) d
   where t.id = x.id and t.cat_thumb_url is distinct from d.thumb_url;
$function$;
revoke execute on function public.edt_photo_crm_refresh(text) from public, anon, authenticated;
grant execute on function public.edt_photo_crm_refresh(text) to service_role;

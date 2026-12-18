-- public.cat_link_transactions()
-- Generated from the database by db/dev/export_functions.sh. Change the function here, then make the migration
-- with db/dev/make_paste.sh — see db/functions/README.md
CREATE OR REPLACE FUNCTION public.cat_link_transactions()
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare n integer;
begin
  update crm_transactions t set cat_model_id = x.model_id, cat_variant_id = d.variant_id,
    cat_name_ru = d.name_ru, cat_name_en = d.name_en, cat_thumb_url = d.thumb_url
  from (select id, item, (cat_match_article(article)).* from crm_transactions) x
  cross join lateral cat_txn_display(x.model_id, x.variant_id, x.item) d
  where x.id = t.id and (t.cat_model_id, t.cat_variant_id, t.cat_name_ru, t.cat_name_en, t.cat_thumb_url)
    is distinct from (x.model_id, d.variant_id, d.name_ru, d.name_en, d.thumb_url);
  get diagnostics n = row_count;
  return n;
end $function$;
revoke execute on function public.cat_link_transactions() from public, anon, authenticated;
grant execute on function public.cat_link_transactions() to service_role;

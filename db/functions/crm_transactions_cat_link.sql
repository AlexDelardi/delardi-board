-- public.crm_transactions_cat_link()
-- Generated from the database by db/dev/export_functions.sh. Change the function here, then make the migration
-- with db/dev/make_paste.sh — see db/functions/README.md
CREATE OR REPLACE FUNCTION public.crm_transactions_cat_link()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare r record; d record;
begin
  select * into r from cat_match_article(new.article);
  select * into d from cat_txn_display(r.model_id, r.variant_id, new.item);
  new.cat_model_id := r.model_id; new.cat_variant_id := d.variant_id;
  new.cat_name_ru := d.name_ru; new.cat_name_en := d.name_en; new.cat_thumb_url := d.thumb_url;
  return new;
end $function$;
revoke execute on function public.crm_transactions_cat_link() from public, anon, authenticated;
grant execute on function public.crm_transactions_cat_link() to service_role;

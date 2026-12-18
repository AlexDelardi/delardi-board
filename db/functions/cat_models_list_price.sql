-- public.cat_models_list_price()
-- Generated from the database by db/dev/export_functions.sh. Change the function here, then make the migration
-- with db/dev/make_paste.sh — see db/functions/README.md
CREATE OR REPLACE FUNCTION public.cat_models_list_price()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
begin
  new.list_price_min_uzs := case when new.avail_rank = 2 then new.order_price_min_uzs else new.price_min_uzs end;
  new.list_price_max_uzs := case when new.avail_rank = 2 then new.order_price_max_uzs else new.price_max_uzs end;
  return new;
end $function$;
revoke execute on function public.cat_models_list_price() from public, anon, authenticated;
grant execute on function public.cat_models_list_price() to service_role;

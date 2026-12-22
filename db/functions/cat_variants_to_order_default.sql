-- public.cat_variants_to_order_default()
-- Generated from the database by db/dev/export_functions.sh. Change the function here, then make the migration
-- with db/dev/make_paste.sh — see db/functions/README.md
CREATE OR REPLACE FUNCTION public.cat_variants_to_order_default()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
begin
  new.to_order := coalesce(new.to_order, false);
  -- a Catalogue load's rows do not carry the held counts; cat_refresh_stock counts them from the piece register
  new.qty_damaged := coalesce(new.qty_damaged, 0);
  new.qty_reserved := coalesce(new.qty_reserved, 0);
  new.qty_booked_out := coalesce(new.qty_booked_out, 0);
  return new;
end $function$;
revoke execute on function public.cat_variants_to_order_default() from public, anon, authenticated;
grant execute on function public.cat_variants_to_order_default() to service_role;

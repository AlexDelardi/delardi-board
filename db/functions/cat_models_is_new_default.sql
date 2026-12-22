-- public.cat_models_is_new_default()
-- Generated from the database by db/dev/export_functions.sh. Change the function here, then make the migration
-- with db/dev/make_paste.sh — see db/functions/README.md
CREATE OR REPLACE FUNCTION public.cat_models_is_new_default()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
begin
  new.is_new := coalesce(new.is_new, false);
  new.to_order := coalesce(new.to_order, false);
  new.avail_rank := coalesce(new.avail_rank, public.cat_avail_rank(new.in_stock, new.qty_transit, new.to_order));
  new.hidden := coalesce(new.hidden, false);
  -- a Catalogue load's rows do not carry the held counts; cat_refresh_stock counts them from the piece register
  new.qty_damaged := coalesce(new.qty_damaged, 0);
  new.qty_reserved := coalesce(new.qty_reserved, 0);
  new.qty_booked_out := coalesce(new.qty_booked_out, 0);
  return new;
end $function$;
revoke execute on function public.cat_models_is_new_default() from public, anon, authenticated;
grant execute on function public.cat_models_is_new_default() to service_role;

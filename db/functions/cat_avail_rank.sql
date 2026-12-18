-- public.cat_avail_rank(p_in_stock boolean, p_qty_transit integer, p_to_order boolean)
-- Generated from the database by db/dev/export_functions.sh. Change the function here, then make the migration
-- with db/dev/make_paste.sh — see db/functions/README.md
CREATE OR REPLACE FUNCTION public.cat_avail_rank(p_in_stock boolean, p_qty_transit integer, p_to_order boolean)
 RETURNS smallint
 LANGUAGE sql
 IMMUTABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
  select (case when coalesce(p_in_stock, false) then 0 when coalesce(p_qty_transit, 0) > 0 then 1
               when coalesce(p_to_order, false) then 2 else 3 end)::smallint;
$function$;
revoke execute on function public.cat_avail_rank(boolean, integer, boolean) from public, anon, authenticated;
grant execute on function public.cat_avail_rank(boolean, integer, boolean) to service_role;

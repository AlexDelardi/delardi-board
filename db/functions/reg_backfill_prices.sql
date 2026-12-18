-- public.reg_backfill_prices()
-- Generated from the database by db/dev/export_functions.sh. Change the function here, then make the migration
-- with db/dev/make_paste.sh — see db/functions/README.md
CREATE OR REPLACE FUNCTION public.reg_backfill_prices()
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare n int;
begin
  update ops_pieces o set price_uzs = x.price_uzs
    from (select distinct on (m.brand, upper(btrim(c.serial))) m.brand, upper(btrim(c.serial)) k, c.price_uzs
            from cat_pieces c join cat_variants v on v.variant_id = c.variant_id join cat_models m on m.model_id = v.model_id
           order by m.brand, upper(btrim(c.serial)), c.id desc) x
   where o.price_uzs is null and o.brand = x.brand and upper(btrim(o.serial)) = x.k and x.price_uzs is not null;
  get diagnostics n = row_count;
  return n;
end $function$;
revoke execute on function public.reg_backfill_prices() from public, anon, authenticated;
grant execute on function public.reg_backfill_prices() to service_role;

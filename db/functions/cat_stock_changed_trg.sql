-- public.cat_stock_changed_trg()
-- Generated from the database by db/dev/export_functions.sh. Change the function here, then make the migration
-- with db/dev/make_paste.sh — see db/functions/README.md
CREATE OR REPLACE FUNCTION public.cat_stock_changed_trg()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare ids text[];
begin
  if tg_op = 'INSERT' then
    select array_agg(distinct v.model_id) into ids from new_rows n join cat_variants v on v.variant_id = n.variant_id;
  elsif tg_op = 'DELETE' then
    select array_agg(distinct v.model_id) into ids from old_rows o join cat_variants v on v.variant_id = o.variant_id;
  else
    select array_agg(distinct v.model_id) into ids
      from old_rows o join new_rows n using (piece_id)
      join cat_variants v on v.variant_id in (o.variant_id, n.variant_id)
     where (o.state, o.variant_id, o.size, o.price_uzs, o.serial) is distinct from (n.state, n.variant_id, n.size, n.price_uzs, n.serial);
  end if;
  if ids is not null then perform cat_refresh_stock(ids); end if;
  return null;
end $function$;
revoke execute on function public.cat_stock_changed_trg() from public, anon, authenticated;
grant execute on function public.cat_stock_changed_trg() to service_role;

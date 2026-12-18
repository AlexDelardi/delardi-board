-- public.cat_refresh_arrival_dates()
-- Generated from the database by db/dev/export_functions.sh. Change the function here, then make the migration
-- with db/dev/make_paste.sh — see db/functions/README.md
CREATE OR REPLACE FUNCTION public.cat_refresh_arrival_dates()
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare n integer;
begin
  with d as (
    select p.model_id, max(coalesce(r.arrival_date, r.invoice_date, p.arrived_on)) arr
    from ops_pieces p left join ops_receipts r on r.receipt_id = p.receipt_id
    where p.state = 'in_stock' and p.model_id is not null
    group by p.model_id)
  update cat_models m set latest_arrival_date = d.arr
  from (select m2.model_id, d.arr from cat_models m2 left join d using (model_id)) d
  where d.model_id = m.model_id and m.latest_arrival_date is distinct from d.arr;
  get diagnostics n = row_count;
  return n;
end $function$;
revoke execute on function public.cat_refresh_arrival_dates() from public, anon, authenticated;
grant execute on function public.cat_refresh_arrival_dates() to service_role;

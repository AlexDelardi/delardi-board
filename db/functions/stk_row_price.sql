-- public.stk_row_price(r jsonb)
-- Generated from the database by db/dev/export_functions.sh. Change the function here, then make the migration
-- with db/dev/make_paste.sh — see db/functions/README.md
CREATE OR REPLACE FUNCTION public.stk_row_price(r jsonb)
 RETURNS bigint
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare c text := stk_cell(r->'colibri'->>'Цена продажи, долл'); v numeric;
begin
  if c is null then return null; end if;
  v := replace(regexp_replace(c, '[\s\u00a0]', '', 'g'), ',', '.')::numeric;
  if v <= 0 then raise exception 'not a price'; end if;
  return round(v * (select usd_shelf_rate from pos_settings where id = 1))::bigint;
end $function$;
revoke execute on function public.stk_row_price(jsonb) from public, anon, authenticated;
grant execute on function public.stk_row_price(jsonb) to service_role;

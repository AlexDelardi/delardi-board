-- public.stk_sort_num(p_col text, p_state text, p_price numeric, p_since timestamp with time zone)
-- Generated from the database by db/dev/export_functions.sh. Change the function here, then make the migration
-- with db/dev/make_paste.sh — see db/functions/README.md
CREATE OR REPLACE FUNCTION public.stk_sort_num(p_col text, p_state text, p_price numeric, p_since timestamp with time zone)
 RETURNS numeric
 LANGUAGE sql
 IMMUTABLE
 SET search_path TO 'public', 'pg_temp'
AS $function$
  select case p_col
    when 'state' then array_position(array['in_stock','reserved','booked_out','in_transit','in_transfer','damaged','not_received','sold'], p_state)::numeric
    when 'price' then p_price
    when 'since' then extract(epoch from p_since)::numeric end;
$function$;
revoke execute on function public.stk_sort_num(text, text, numeric, timestamp with time zone) from public, anon, authenticated;
grant execute on function public.stk_sort_num(text, text, numeric, timestamp with time zone) to service_role;

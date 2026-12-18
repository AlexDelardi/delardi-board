-- public.perf_fx(p_store smallint, p_month date)
-- Generated from the database by db/dev/export_functions.sh. Change the function here, then make the migration
-- with db/dev/make_paste.sh — see db/functions/README.md
CREATE OR REPLACE FUNCTION public.perf_fx(p_store smallint, p_month date)
 RETURNS numeric
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
  select coalesce((select m.fx from perf_months m where m.store_id = p_store and m.month = date_trunc('month', p_month)::date), 12000);
$function$;
revoke execute on function public.perf_fx(smallint, date) from public, anon, authenticated;
grant execute on function public.perf_fx(smallint, date) to service_role;

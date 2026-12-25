-- public.perf_period(p_from date, p_to date, p_store smallint)
-- Generated from the database by db/dev/export_functions.sh. Change the function here, then make the migration
-- with db/dev/make_paste.sh — see db/functions/README.md
CREATE OR REPLACE FUNCTION public.perf_period(p_from date, p_to date, p_store smallint DEFAULT 1)
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
  -- one period of perf_periods (wave 6, slice 6.5b), which holds the figures' one definition
  select k.doc from perf_periods(array[p_from], array[p_to], p_store) k;
$function$;
revoke execute on function public.perf_period(date, date, smallint) from public, anon, authenticated;
grant execute on function public.perf_period(date, date, smallint) to service_role;

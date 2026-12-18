-- public.cat_refresh_arrival_dates_trg()
-- Generated from the database by db/dev/export_functions.sh. Change the function here, then make the migration
-- with db/dev/make_paste.sh — see db/functions/README.md
CREATE OR REPLACE FUNCTION public.cat_refresh_arrival_dates_trg()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
begin perform cat_refresh_arrival_dates(); return null; end $function$;
revoke execute on function public.cat_refresh_arrival_dates_trg() from public, anon, authenticated;
grant execute on function public.cat_refresh_arrival_dates_trg() to service_role;

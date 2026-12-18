-- public.crm_rep_source(p text)
-- Generated from the database by db/dev/export_functions.sh. Change the function here, then make the migration
-- with db/dev/make_paste.sh — see db/functions/README.md
CREATE OR REPLACE FUNCTION public.crm_rep_source(p text)
 RETURNS text
 LANGUAGE sql
 STABLE
 SET search_path TO 'public', 'pg_temp'
AS $function$
  select coalesce(
    (select source_name from crm_sales_reps where source_name = btrim(p)),
    (select source_name from crm_rep_aliases where lower(alias) = lower(btrim(p))))
$function$;
revoke execute on function public.crm_rep_source(text) from public, anon, authenticated;
grant execute on function public.crm_rep_source(text) to service_role;

-- public.crm_blank(t text)
-- Generated from the database by db/dev/export_functions.sh. Change the function here, then make the migration
-- with db/dev/make_paste.sh — see db/functions/README.md
CREATE OR REPLACE FUNCTION public.crm_blank(t text)
 RETURNS text
 LANGUAGE sql
 IMMUTABLE PARALLEL SAFE
 SET search_path TO 'public', 'pg_temp'
AS $function$
  select nullif(btrim(coalesce(t,'')),'')
$function$;
revoke execute on function public.crm_blank(text) from public, anon, authenticated;
grant execute on function public.crm_blank(text) to service_role;

-- public.crm_name_key(p text)
-- Generated from the database by db/dev/export_functions.sh. Change the function here, then make the migration
-- with db/dev/make_paste.sh — see db/functions/README.md
CREATE OR REPLACE FUNCTION public.crm_name_key(p text)
 RETURNS text
 LANGUAGE sql
 IMMUTABLE
 SET search_path TO 'public', 'pg_temp'
AS $function$
  select nullif(btrim(regexp_replace(translate(lower(coalesce(p, '')), 'ё', 'е'), '[^a-zа-я0-9]+', ' ', 'g')), '')
$function$;
revoke execute on function public.crm_name_key(text) from public, anon, authenticated;
grant execute on function public.crm_name_key(text) to service_role;

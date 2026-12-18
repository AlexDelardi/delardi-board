-- public.stk_id_safe(p text)
-- Generated from the database by db/dev/export_functions.sh. Change the function here, then make the migration
-- with db/dev/make_paste.sh — see db/functions/README.md
CREATE OR REPLACE FUNCTION public.stk_id_safe(p text)
 RETURNS text
 LANGUAGE sql
 IMMUTABLE
 SET search_path TO 'public', 'pg_temp'
AS $function$
  select nullif(regexp_replace(regexp_replace(btrim(coalesce(p, '')), '\s+', '-', 'g'), '["''\\]', '', 'g'), '')
$function$;
revoke execute on function public.stk_id_safe(text) from public, anon, authenticated;
grant execute on function public.stk_id_safe(text) to service_role;

-- public.stk_cell(v text)
-- Generated from the database by db/dev/export_functions.sh. Change the function here, then make the migration
-- with db/dev/make_paste.sh — see db/functions/README.md
CREATE OR REPLACE FUNCTION public.stk_cell(v text)
 RETURNS text
 LANGUAGE sql
 IMMUTABLE
 SET search_path TO 'public', 'pg_temp'
AS $function$
  select case when btrim(coalesce(v, '')) = '' or upper(btrim(v)) = 'TBD' then null else btrim(v) end;
$function$;
revoke execute on function public.stk_cell(text) from public, anon, authenticated;
grant execute on function public.stk_cell(text) to service_role;

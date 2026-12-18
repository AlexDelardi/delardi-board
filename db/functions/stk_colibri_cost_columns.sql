-- public.stk_colibri_cost_columns()
-- Generated from the database by db/dev/export_functions.sh. Change the function here, then make the migration
-- with db/dev/make_paste.sh — see db/functions/README.md
CREATE OR REPLACE FUNCTION public.stk_colibri_cost_columns()
 RETURNS text[]
 LANGUAGE sql
 IMMUTABLE
 SET search_path TO 'public', 'pg_temp'
AS $function$
  select array['Цена оригинального инвойса', 'Инв. цена, долл', 'Коэф-т 1', 'Коэф-т 2', 'Цена в СФ'];
$function$;
revoke execute on function public.stk_colibri_cost_columns() from public, anon, authenticated;
grant execute on function public.stk_colibri_cost_columns() to service_role;

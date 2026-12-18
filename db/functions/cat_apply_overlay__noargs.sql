-- public.cat_apply_overlay()
-- Generated from the database by db/dev/export_functions.sh. Change the function here, then make the migration
-- with db/dev/make_paste.sh — see db/functions/README.md
CREATE OR REPLACE FUNCTION public.cat_apply_overlay()
 RETURNS integer
 LANGUAGE sql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$ select public.cat_apply_overlay(null::text[]); $function$;
revoke execute on function public.cat_apply_overlay() from public, anon, authenticated;
grant execute on function public.cat_apply_overlay() to service_role;

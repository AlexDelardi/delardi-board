-- public.cat_rebuild_search()
-- Generated from the database by db/dev/export_functions.sh. Change the function here, then make the migration
-- with db/dev/make_paste.sh — see db/functions/README.md
CREATE OR REPLACE FUNCTION public.cat_rebuild_search()
 RETURNS void
 LANGUAGE sql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$ select public.cat_rebuild_search(null::text[]); $function$;
revoke execute on function public.cat_rebuild_search() from public, anon, authenticated;
grant execute on function public.cat_rebuild_search() to service_role;

-- public.cat_rebuild_facets()
-- Generated from the database by db/dev/export_functions.sh. Change the function here, then make the migration
-- with db/dev/make_paste.sh — see db/functions/README.md
CREATE OR REPLACE FUNCTION public.cat_rebuild_facets()
 RETURNS void
 LANGUAGE sql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$ select public.cat_rebuild_facets(null::text[]); $function$;
revoke execute on function public.cat_rebuild_facets() from public, anon, authenticated;
grant execute on function public.cat_rebuild_facets() to service_role;

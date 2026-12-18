-- public.cat_rebuild_facets_v2_safe()
-- Generated from the database by db/dev/export_functions.sh. Change the function here, then make the migration
-- with db/dev/make_paste.sh — see db/functions/README.md
CREATE OR REPLACE FUNCTION public.cat_rebuild_facets_v2_safe()
 RETURNS void
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
begin
  perform public.cat_rebuild_facets_v2();
exception when others then
  raise warning 'cat_rebuild_facets_v2 failed; v2 facet cache left stale: %', sqlerrm;
end
$function$;
revoke execute on function public.cat_rebuild_facets_v2_safe() from public, anon, authenticated;
grant execute on function public.cat_rebuild_facets_v2_safe() to service_role;

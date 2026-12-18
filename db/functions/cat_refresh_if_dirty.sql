-- public.cat_refresh_if_dirty()
-- Generated from the database by db/dev/export_functions.sh. Change the function here, then make the migration
-- with db/dev/make_paste.sh — see db/functions/README.md
CREATE OR REPLACE FUNCTION public.cat_refresh_if_dirty()
 RETURNS boolean
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
 SET statement_timeout TO '120s'
AS $function$
begin
  if not coalesce((select dirty from cat_facet_revision where singleton), false) then return false; end if;
  -- The one lock every catalogue writer takes (a piece change in cat_refresh_stock, a load, this rebuild), so they
  -- run one after another and cannot deadlock on model and revision rows. Busy: leave it for the next read.
  if not pg_try_advisory_xact_lock(hashtext('cat_refresh_stock')) then return false; end if;
  if not coalesce((select dirty from cat_facet_revision where singleton), false) then return false; end if;   -- rebuilt while we looked
  update cat_facet_revision set dirty = false where singleton;
  perform cat_rebuild_search();
  perform cat_rebuild_facets();
  perform cat_rebuild_facets_v2_safe();
  return true;
end $function$;
revoke execute on function public.cat_refresh_if_dirty() from public, anon, authenticated;
grant execute on function public.cat_refresh_if_dirty() to service_role;

-- 3 Dec 2026 — applied to production as migration cat_v2_rebuild_where_true.
-- The v2 filter cache rebuild failed whenever it ran through the API (stock upload, Catalogue reads): the API's
-- database role refuses a DELETE without WHERE ("DELETE requires a WHERE clause"), and cat_rebuild_facets_v2_safe
-- swallowed the error, leaving the cache stale. Seen on 2 Dec: the 88 in-transit pieces of Vhernier, Akillis and
-- Franck Muller loaded through Stock → Import did not appear in the Catalogue. Same fix as stk_10: give the three
-- whole-table deletes a WHERE. Written as an in-place edit of the live definition so it applies to whatever version
-- of the function the database holds; it refuses to run if nothing matched or a bare delete remains.
do $mig$
declare d text := pg_get_functiondef('public.cat_rebuild_facets_v2()'::regprocedure); n text;
begin
  n := replace(d, 'delete from public.cat_piece_sizes;', 'delete from public.cat_piece_sizes where true;');
  n := replace(n, 'delete from public.cat_filter_candidates_v2;', 'delete from public.cat_filter_candidates_v2 where true;');
  n := replace(n, 'delete from public.cat_filter_options_v2;', 'delete from public.cat_filter_options_v2 where true;');
  if n = d then
    if d ~* 'delete\s+from\s+public\.[a-z_0-9]+\s*;' then raise exception 'cat_rebuild_facets_v2: nothing replaced'; end if;
    return;  -- already fixed
  end if;
  if n ~* 'delete\s+from\s+public\.[a-z_0-9]+\s*;' then raise exception 'cat_rebuild_facets_v2: a delete without WHERE remains'; end if;
  execute n;
end
$mig$;

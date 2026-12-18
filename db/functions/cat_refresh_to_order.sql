-- public.cat_refresh_to_order(p_models text[])
-- Generated from the database by db/dev/export_functions.sh. Change the function here, then make the migration
-- with db/dev/make_paste.sh — see db/functions/README.md
CREATE OR REPLACE FUNCTION public.cat_refresh_to_order(p_models text[])
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
begin
  perform pg_advisory_xact_lock(hashtext('cat_refresh_stock'));   -- the catalogue writers' lock (see cat_refresh_stock)
  update cat_models m
     set to_order = x.t, order_price_min_uzs = x.pmin, order_price_max_uzs = x.pmax,
         avail_rank = cat_avail_rank(m.in_stock, m.qty_transit, x.t)
    from (select m2.model_id, coalesce(bool_or(v.to_order), false) t,
                 min(v.order_price_uzs) filter (where v.to_order) pmin, max(v.order_price_uzs) filter (where v.to_order) pmax
            from cat_models m2 left join cat_variants v on v.model_id = m2.model_id
           where p_models is null or m2.model_id = any(p_models)
           group by m2.model_id) x
   where m.model_id = x.model_id
     and (m.to_order, m.order_price_min_uzs, m.order_price_max_uzs, m.avail_rank)
         is distinct from (x.t, x.pmin, x.pmax, cat_avail_rank(m.in_stock, m.qty_transit, x.t));
  if found then update cat_facet_revision set dirty = true where singleton and not dirty; end if;
  perform cat_refresh_hidden(p_models);   -- F8: off order and never held: hidden
end $function$;
revoke execute on function public.cat_refresh_to_order(text[]) from public, anon, authenticated;
grant execute on function public.cat_refresh_to_order(text[]) to service_role;

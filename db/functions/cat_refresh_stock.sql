-- public.cat_refresh_stock(p_models text[])
-- Generated from the database by db/dev/export_functions.sh. Change the function here, then make the migration
-- with db/dev/make_paste.sh — see db/functions/README.md
CREATE OR REPLACE FUNCTION public.cat_refresh_stock(p_models text[] DEFAULT NULL::text[])
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare n int;
begin
  -- One refresh at a time: two sales of the same colour committed side by side would each count the other's piece
  -- as still in stock. Waiting here means the counts below are read after the other change is committed.
  perform pg_advisory_xact_lock(hashtext('cat_refresh_stock'));
  -- Held: a piece that is here but not offered (damaged, reserved, booked out) is counted by its reason, beside the
  -- stock and never in it, so the Catalogue can say the reason to staff instead of "Sold out".
  update cat_variants v set qty_stock = c.s, in_stock = c.s > 0, qty_transit = c.t,
         qty_damaged = c.hd, qty_reserved = c.hr, qty_booked_out = c.hb
    from (select t.variant_id,
                 (count(*) filter (where o.state = 'in_stock'))::int s,
                 (count(*) filter (where o.state = 'in_transit'))::int t,
                 (count(*) filter (where o.state = 'damaged'))::int hd,
                 (count(*) filter (where o.state = 'reserved'))::int hr,
                 (count(*) filter (where o.state = 'booked_out'))::int hb
            from cat_variants t left join ops_pieces o on o.variant_id = t.variant_id
           where p_models is null or t.model_id = any(p_models)
           group by t.variant_id) c
   where v.variant_id = c.variant_id
     and (v.qty_stock, v.in_stock, v.qty_transit, v.qty_damaged, v.qty_reserved, v.qty_booked_out)
         is distinct from (c.s, c.s > 0, c.t, c.hd, c.hr, c.hb);

  update cat_models m
     set qty_stock = x.s, in_stock = x.s > 0, qty_transit = x.t,
         qty_damaged = x.hd, qty_reserved = x.hr, qty_booked_out = x.hb,
         price_min_uzs = coalesce(x.pmin, m.price_min_uzs), price_max_uzs = coalesce(x.pmax, m.price_max_uzs),   -- nothing in stock: the last known price stays
         size_keys = x.sizes
    from (select m2.model_id,
                 coalesce((select sum(v.qty_stock) from cat_variants v where v.model_id = m2.model_id), 0)::int s,
                 coalesce((select sum(v.qty_transit) from cat_variants v where v.model_id = m2.model_id), 0)::int t,
                 coalesce((select sum(v.qty_damaged) from cat_variants v where v.model_id = m2.model_id), 0)::int hd,
                 coalesce((select sum(v.qty_reserved) from cat_variants v where v.model_id = m2.model_id), 0)::int hr,
                 coalesce((select sum(v.qty_booked_out) from cat_variants v where v.model_id = m2.model_id), 0)::int hb,
                 l.pmin, l.pmax, coalesce(l.sizes, '{}') sizes
            from cat_models m2
            left join lateral (
              select min(p.price_uzs) pmin, max(p.price_uzs) pmax,
                     array_agg(distinct btrim(p.size) order by btrim(p.size)) filter (where p.size is not null and btrim(p.size) <> '') sizes
                from cat_live_pieces p join cat_variants v using (variant_id) where v.model_id = m2.model_id) l on true
           where p_models is null or m2.model_id = any(p_models)) x
   where m.model_id = x.model_id
     and (m.qty_stock, m.in_stock, m.qty_transit, m.qty_damaged, m.qty_reserved, m.qty_booked_out, m.price_min_uzs, m.price_max_uzs, m.size_keys)
         is distinct from (x.s, x.s > 0, x.t, x.hd, x.hr, x.hb, coalesce(x.pmin, m.price_min_uzs), coalesce(x.pmax, m.price_max_uzs), x.sizes);
  get diagnostics n = row_count;
  -- the rank (0 in stock, 1 in transit, 2 to order, 3 otherwise) follows the counts
  update cat_models m set avail_rank = cat_avail_rank(m.in_stock, m.qty_transit, m.to_order)
   where (p_models is null or m.model_id = any(p_models))
     and m.avail_rank is distinct from cat_avail_rank(m.in_stock, m.qty_transit, m.to_order);
  update cat_facet_revision set dirty = true where singleton and not dirty;
  perform cat_refresh_hidden(p_models);   -- F8: a piece arrives: shown again
  return n;
end $function$;
revoke execute on function public.cat_refresh_stock(text[]) from public, anon, authenticated;
grant execute on function public.cat_refresh_stock(text[]) to service_role;

-- To order, task 3: the Catalogue's server-side filter engine knows the availability "order".
--   1. cat_rebuild_facets_v2: every cached row of a colour marked to order (cat_variants.to_order) carries "order" in its
--      availability, whatever its stock (a piece in the boutique: "boutique" and "order"; no piece: "order"). "out" is
--      now "no piece in the boutique or in transit and the design is not marked" (cat_models.to_order), so a marked
--      design without pieces is "order" and not "out". The availability options and facet counts (also the cached
--      unfiltered facets) take "order" from these rows; cat_filter_match_v2 needs no change (it tests membership).
--      Price: the candidates' row of a marked colour without pieces (its "historical" row) is priced by the colour's
--      order price (cat_variants.order_price_uzs), not the last known price; no order price ("price on request"): no
--      price, so no price range matches it (as any row without a price). Rows of pieces are priced as before.
--   2. cat_filter_v2: the list rows also carry to_order, order_price_min_uzs, order_price_max_uzs (cat_models);
--      preferred_variant_id: in the boutique, in transit, then a colour to order, then sort order; each entry of
--      the row's colours carries its to_order. eligible_availability gains "order" (the design is marked); "newest" ranks by
--      cat_models.avail_rank (0 in stock, 1 in transit, 2 to order, 3 otherwise) where it ranked by "has a piece in the
--      boutique", then by the arrival date as before: in "All", stock, transit, to order, sold out.
--   The cache is rebuilt when a mark changes: stk_import's apply runs cat_rebuild_facets_v2_safe() after
--   cat_refresh_to_order, and cat_refresh_to_order marks the cache dirty for cat_refresh_if_dirty() when it changes a design.
do $do$
declare d text; n text;
begin
  d := pg_get_functiondef('public.cat_rebuild_facets_v2()'::regprocedure);
  -- the candidates' colour facts carry the colour's mark (a design without colours: not marked)
  n := replace(d, $s$  select v.variant_id,v.model_id,v.sort_order,v.price_uzs,f.materials,f.stone_types,f.stone_presence,f.case_mm,f.movement,f.spec_size_key,f.spec_size_meta
  from public.cat_variants v left join public.cat_variant_facets f using(variant_id)$s$,
                  $s$  select v.variant_id,v.model_id,v.sort_order,case when v.to_order then v.order_price_uzs else v.price_uzs end price_uzs,f.materials,f.stone_types,f.stone_presence,f.case_mm,f.movement,f.spec_size_key,f.spec_size_meta,v.to_order
  from public.cat_variants v left join public.cat_variant_facets f using(variant_id)$s$);
  n := replace(n, $s$o.stone_presence_v2,o.case_mm_v2,o.movement_v2,o.size_key,o.size_meta
  from public.cat_models m join pg_temp._cat_facet_stage_v2 o using(model_id)$s$,
                  $s$o.stone_presence_v2,o.case_mm_v2,o.movement_v2,o.size_key,o.size_meta,false
  from public.cat_models m join pg_temp._cat_facet_stage_v2 o using(model_id)$s$);
  n := replace(n, $s$  select v.model_id,v.variant_id,v.sort_order,p.origin,p.serial,p.price,p.size_key,p.size_meta,$s$,
                  $s$  select v.model_id,v.variant_id,v.sort_order,p.origin,p.serial,p.price,p.size_key,p.size_meta,coalesce(v.to_order,false) to_order,$s$);
  -- availability: "order" on a marked colour's rows; "out" only for a design neither stocked nor marked
  n := replace(n, $s$'availability',jsonb_build_array('all') || case when n.origin<>'historical' then jsonb_build_array(n.origin) else '[]'::jsonb end ||
        case when m.model_id not in(select pp.model_id from pieces pp where pp.origin<>'historical') then '["out"]'::jsonb else '[]'::jsonb end,$s$,
                  $s$'availability',jsonb_build_array('all') || case when n.origin<>'historical' then jsonb_build_array(n.origin) else '[]'::jsonb end ||
        case when n.to_order then '["order"]'::jsonb else '[]'::jsonb end ||
        case when not m.to_order and m.model_id not in(select pp.model_id from pieces pp where pp.origin<>'historical') then '["out"]'::jsonb else '[]'::jsonb end,$s$);
  if position('f.spec_size_meta,v.to_order' in n) = 0 or position('case when v.to_order then v.order_price_uzs else v.price_uzs end price_uzs' in n) = 0 or position('o.size_key,o.size_meta,false' in n) = 0
     or position('coalesce(v.to_order,false) to_order,' in n) = 0 or position($s$case when n.to_order then '["order"]'::jsonb$s$ in n) = 0
     or position('case when not m.to_order and m.model_id not in' in n) = 0 then
    raise exception 'ord_3: cat_rebuild_facets_v2 not patched as expected';
  end if;
  execute n;

  d := pg_get_functiondef('public.cat_filter_v2(jsonb)'::regprocedure);
  n := replace(d, $s$  select m.model_id,m.brand,m.collection,m.model_name,m.latest_arrival_year,m.latest_arrival_date,m.completeness,
    bool_or($s$, $s$  select m.model_id,m.brand,m.collection,m.model_name,m.latest_arrival_year,m.latest_arrival_date,m.completeness,m.to_order,m.avail_rank,
    bool_or($s$);
  n := replace(n, $s$  group by m.model_id,m.brand,m.collection,m.model_name,m.latest_arrival_year,m.latest_arrival_date,m.completeness
$s$, $s$  group by m.model_id,m.brand,m.collection,m.model_name,m.latest_arrival_year,m.latest_arrival_date,m.completeness,m.to_order,m.avail_rank
$s$);
  n := replace(n, $s$case when p_request->>'sort'='newest' then x.has_boutique end desc nulls last,$s$,
                  $s$case when p_request->>'sort'='newest' then x.avail_rank end asc nulls last,$s$);
  n := replace(n, $s$'image_key','metal_keys','stone_keys','movement','case_mm'])) ||$s$,
                  $s$'image_key','metal_keys','stone_keys','movement','case_mm','to_order','order_price_min_uzs','order_price_max_uzs'])) ||$s$);
  -- the preferred colour: in the boutique, in transit, then a colour to order, then sort order as before
  n := replace(n, $s$order by (t.origin='boutique') desc,(t.origin='transit') desc,t.sort_order nulls last,t.variant_id))[1] preferred_variant_id$s$,
                  $s$order by (t.origin='boutique') desc,(t.origin='transit') desc,coalesce((t.c->'availability') ? 'order',false) desc,t.sort_order nulls last,t.variant_id))[1] preferred_variant_id$s$);
  -- each colour of the row says whether it can be ordered
  n := replace(n, $s$'in_stock',v.in_stock,'qty_transit',v.qty_transit) order by v.sort_order,v.variant_id)$s$,
                  $s$'in_stock',v.in_stock,'qty_transit',v.qty_transit,'to_order',v.to_order) order by v.sort_order,v.variant_id)$s$);
  n := replace(n, $s$'eligible_availability',jsonb_build_object('boutique',x.has_boutique,'transit',x.has_transit),$s$,
                  $s$'eligible_availability',jsonb_build_object('boutique',x.has_boutique,'transit',x.has_transit,'order',x.to_order),$s$);
  if position('m.completeness,m.to_order,m.avail_rank,' in n) = 0 or position('m.completeness,m.to_order,m.avail_rank
' in n) = 0
     or position($s$then x.avail_rank end asc nulls last$s$ in n) = 0 or position($s$then x.has_boutique end$s$ in n) > 0
     or position($s$'order',x.to_order)$s$ in n) = 0
     or position($s$'case_mm','to_order','order_price_min_uzs','order_price_max_uzs']$s$ in n) = 0
     or position($s$(t.origin='transit') desc,coalesce((t.c->'availability') ? 'order',false) desc,t.sort_order$s$ in n) = 0
     or position($s$'qty_transit',v.qty_transit,'to_order',v.to_order)$s$ in n) = 0 then
    raise exception 'ord_3: cat_filter_v2 not patched as expected';
  end if;
  execute n;
end $do$;

-- the cache as the new rule has it
do $do$ begin perform public.cat_rebuild_facets_v2(); end $do$;

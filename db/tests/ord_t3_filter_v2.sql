-- To order, task 3: the Catalogue's server-side filter engine (cat_filter_v2 over the cache cat_rebuild_facets_v2
-- builds) knows the availability "order". A marked design is "order" whatever its stock; a marked design with no piece
-- in the boutique or in transit is "order" and not "out"; "boutique" and "transit" never include a design only because
-- it can be ordered. With "all", "newest" puts designs in stock, in transit, to order, sold out (cat_models.avail_rank).
-- Invented fixtures (brand "Zz Tribrand", references ZZ-T3-*, serials ZZ.T3.*, user "ZZ T3 Stocker"). Rolled back.
begin;
do $$
declare res jsonb; f jsonb; fl jsonb; ids text[]; av jsonb; rw jsonb; v_rate numeric; v_p bigint;
  base constant jsonb := '{"category":null,"types":[],"brands":[],"collections":[],"availability":"all","materials":[],"stone_types":[],"stone_presence":null,"movements":[],"case_diameters_mm":[],"case_unspecified":false,"sizes":[],"genders":[],"price_min_uzs":null,"price_max_uzs":null,"q":"","incomplete":false}'::jsonb;
  ord constant jsonb := '{"status":"Под заказ"}'::jsonb;
  off constant jsonb := '{"status":"Снят с заказа"}'::jsonb;
begin
  insert into board_users(name, signin_hash, can_view_stock, can_manage_stock) values ('ZZ T3 Stocker', 'not-a-real-hash-ord-t3', true, true);
  -- K: in stock, not marked. B: WG in stock, YG marked (no piece). T: in transit, not marked.
  -- O: marked, no piece, an order price. N: marked, no piece, no order price (price on request).
  -- M: no piece; WG (first) not marked, YG (second) marked. S: not marked, no piece (sold out).
  insert into cat_models(model_id, article, brand, category, retail_category, in_stock, model_name)
    values ('ZZ-T3-K', 'ZZ-T3-K', 'Zz Tribrand', 'jewellery', 'ring', false, 'Zz T3 stock ring'),
           ('ZZ-T3-B', 'ZZ-T3-B', 'Zz Tribrand', 'jewellery', 'ring', false, 'Zz T3 both ring'),
           ('ZZ-T3-T', 'ZZ-T3-T', 'Zz Tribrand', 'jewellery', 'ring', false, 'Zz T3 transit ring'),
           ('ZZ-T3-O', 'ZZ-T3-O', 'Zz Tribrand', 'jewellery', 'ring', false, 'Zz T3 order ring'),
           ('ZZ-T3-N', 'ZZ-T3-N', 'Zz Tribrand', 'jewellery', 'ring', false, 'Zz T3 on request ring'),
           ('ZZ-T3-M', 'ZZ-T3-M', 'Zz Tribrand', 'jewellery', 'ring', false, 'Zz T3 mixed ring'),
           ('ZZ-T3-S', 'ZZ-T3-S', 'Zz Tribrand', 'jewellery', 'ring', false, 'Zz T3 sold ring');
  insert into cat_variants(variant_id, model_id, colour_code, in_stock, sort_order)
    values ('ZZ-T3-K-WG', 'ZZ-T3-K', 'WG', false, 1),
           ('ZZ-T3-B-WG', 'ZZ-T3-B', 'WG', false, 1), ('ZZ-T3-B-YG', 'ZZ-T3-B', 'YG', false, 2),
           ('ZZ-T3-T-WG', 'ZZ-T3-T', 'WG', false, 1),
           ('ZZ-T3-O-WG', 'ZZ-T3-O', 'WG', false, 1),
           ('ZZ-T3-N-WG', 'ZZ-T3-N', 'WG', false, 1),
           ('ZZ-T3-M-WG', 'ZZ-T3-M', 'WG', false, 1), ('ZZ-T3-M-YG', 'ZZ-T3-M', 'YG', false, 2),
           ('ZZ-T3-S-WG', 'ZZ-T3-S', 'WG', false, 1);
  insert into ops_pieces(store_id, brand, serial, article, model_id, variant_id, state, price_uzs)
    values (1, 'Zz Tribrand', 'ZZ.T3.0001', 'ZZ-T3-K', 'ZZ-T3-K', 'ZZ-T3-K-WG', 'in_stock', 5000000),
           (1, 'Zz Tribrand', 'ZZ.T3.0002', 'ZZ-T3-B', 'ZZ-T3-B', 'ZZ-T3-B-WG', 'in_stock', 6000000),
           (1, 'Zz Tribrand', 'ZZ.T3.0003', 'ZZ-T3-T', 'ZZ-T3-T', 'ZZ-T3-T-WG', 'in_transit', 7000000);
  -- arrival dates that a date-only sort would put in the reverse order of the availability rank
  update cat_models set latest_arrival_date = d, latest_arrival_year = extract(year from d)::int
    from (values ('ZZ-T3-K', date '2026-02-01'), ('ZZ-T3-B', date '2026-01-01'), ('ZZ-T3-T', date '2026-03-01'),
                 ('ZZ-T3-O', date '2026-06-01'), ('ZZ-T3-N', date '2026-05-01'), ('ZZ-T3-M', date '2026-04-01'), ('ZZ-T3-S', date '2026-11-01')) x(m, d)
   where model_id = x.m;
  -- a last known (Colibri) price on the colours without pieces: never the price of a colour to order
  update cat_variants set price_uzs = 1 where variant_id in ('ZZ-T3-O-WG', 'ZZ-T3-N-WG', 'ZZ-T3-B-YG', 'ZZ-T3-S-WG');
  v_rate := (select usd_shelf_rate from pos_settings where id = 1);
  v_p := round(800 * v_rate)::bigint;

  -- the marks come from a to-order upload (no piece changes): its apply must rebuild the filter cache
  f := jsonb_build_object('file_name', 'ord t3 a.xlsx', 'rows', jsonb_build_array(
    jsonb_build_object('row', 2, 'colibri', '{"Бренд":"Zz Tribrand","Артикул":"ZZ-T3-B","Код цвета":"YG"}'::jsonb, 'extra', ord),
    jsonb_build_object('row', 3, 'colibri', '{"Бренд":"Zz Tribrand","Артикул":"ZZ-T3-O","Код цвета":"WG","Цена продажи, долл":"800"}'::jsonb, 'extra', ord),
    jsonb_build_object('row', 4, 'colibri', '{"Бренд":"Zz Tribrand","Артикул":"ZZ-T3-N","Код цвета":"WG"}'::jsonb, 'extra', ord),
    jsonb_build_object('row', 5, 'colibri', '{"Бренд":"Zz Tribrand","Артикул":"ZZ-T3-M","Код цвета":"YG"}'::jsonb, 'extra', ord)));
  res := stk_import(f, 'ZZ T3 Stocker', true);
  assert (res->>'applied')::bool and (res->'summary'->>'to_order')::int = 4, format('marks applied: %s', res);
  assert (select array_agg(model_id order by model_id) from cat_models where to_order) = array['ZZ-T3-B', 'ZZ-T3-M', 'ZZ-T3-N', 'ZZ-T3-O'], 'fixture: B, M, N, O marked';
  assert (select order_price_uzs from cat_variants where variant_id = 'ZZ-T3-O-WG') = v_p
     and (select order_price_uzs from cat_variants where variant_id = 'ZZ-T3-N-WG') is null, 'fixture: order prices';
  assert (select avail_rank from cat_models where model_id = 'ZZ-T3-O') = 2 and (select avail_rank from cat_models where model_id = 'ZZ-T3-S') = 3,
         'fixture: ranks';

  fl := base || '{"brands":["Zz Tribrand"]}'::jsonb;

  -- order: O (no piece) and B (a piece in the boutique, a colour to order); not K, T, S
  res := cat_filter_v2(jsonb_build_object('action', 'list', 'filters', fl || '{"availability":"order"}', 'sort', 'brand', 'limit', 60, 'offset', 0));
  ids := array(select e->>'model_id' from jsonb_array_elements(res->'rows') e order by 1);
  assert ids = array['ZZ-T3-B', 'ZZ-T3-M', 'ZZ-T3-N', 'ZZ-T3-O'], format('order: %s', ids);
  assert (res->>'total')::int = 4, format('order total: %s', res->>'total');
  -- M with "order": only the marked colour is matched, and it is preferred
  assert (select e->'matched_variant_ids' = '["ZZ-T3-M-YG"]'::jsonb and e->>'preferred_variant_id' = 'ZZ-T3-M-YG'
            from jsonb_array_elements(res->'rows') e where e->>'model_id' = 'ZZ-T3-M'), format('order M: %s', res);
  -- B with "order": the colour to order is the one matched
  assert (select e->'matched_variant_ids' from jsonb_array_elements(res->'rows') e where e->>'model_id' = 'ZZ-T3-B') = '["ZZ-T3-B-YG"]'::jsonb,
         format('order B colours: %s', res);

  -- out: S only (O is marked, so not sold out)
  res := cat_filter_v2(jsonb_build_object('action', 'list', 'filters', fl || '{"availability":"out"}', 'sort', 'brand', 'limit', 60, 'offset', 0));
  ids := array(select e->>'model_id' from jsonb_array_elements(res->'rows') e order by 1);
  assert ids = array['ZZ-T3-S'], format('out: %s', ids);   -- not M: marked, its unmarked sold-out colour does not make it out

  -- boutique: K and B, never O; transit: T only
  res := cat_filter_v2(jsonb_build_object('action', 'list', 'filters', fl || '{"availability":"boutique"}', 'sort', 'brand', 'limit', 60, 'offset', 0));
  ids := array(select e->>'model_id' from jsonb_array_elements(res->'rows') e order by 1);
  assert ids = array['ZZ-T3-B', 'ZZ-T3-K'], format('boutique: %s', ids);
  res := cat_filter_v2(jsonb_build_object('action', 'list', 'filters', fl || '{"availability":"transit"}', 'sort', 'brand', 'limit', 60, 'offset', 0));
  ids := array(select e->>'model_id' from jsonb_array_elements(res->'rows') e order by 1);
  assert ids = array['ZZ-T3-T'], format('transit: %s', ids);

  -- all + newest: boutique (K, B by date), transit (T), order (O), out (S), whatever the dates
  res := cat_filter_v2(jsonb_build_object('action', 'list', 'filters', fl, 'sort', 'newest', 'limit', 60, 'offset', 0));
  ids := array(select e->>'model_id' from jsonb_array_elements(res->'rows') with ordinality x(e, i) order by i);
  assert ids = array['ZZ-T3-K', 'ZZ-T3-B', 'ZZ-T3-T', 'ZZ-T3-O', 'ZZ-T3-N', 'ZZ-T3-M', 'ZZ-T3-S'], format('newest: %s', ids);
  -- all: M prefers its marked colour over its earlier unmarked one; K, B as today (a colour in stock)
  av := (select jsonb_object_agg(e->>'model_id', e->'preferred_variant_id') from jsonb_array_elements(res->'rows') e);
  assert av->>'ZZ-T3-M' = 'ZZ-T3-M-YG' and av->>'ZZ-T3-B' = 'ZZ-T3-B-WG' and av->>'ZZ-T3-K' = 'ZZ-T3-K-WG', format('preferred: %s', av);
  -- the colours say which can be ordered
  av := (select jsonb_object_agg(c->>'variant_id', c->'to_order') from jsonb_array_elements(res->'rows') e, jsonb_array_elements(e->'colours') c
          where e->>'model_id' in ('ZZ-T3-M', 'ZZ-T3-B', 'ZZ-T3-K'));
  assert av = '{"ZZ-T3-M-WG":false,"ZZ-T3-M-YG":true,"ZZ-T3-B-WG":false,"ZZ-T3-B-YG":true,"ZZ-T3-K-WG":false}'::jsonb, format('colours to_order: %s', av);
  -- eligible_availability gains "order": true for a marked design
  av := (select jsonb_object_agg(e->>'model_id', e->'eligible_availability') from jsonb_array_elements(res->'rows') e);
  assert av->'ZZ-T3-O' = '{"boutique":false,"transit":false,"order":true}'::jsonb, format('eligible O: %s', av->'ZZ-T3-O');
  assert av->'ZZ-T3-B' = '{"boutique":true,"transit":false,"order":true}'::jsonb, format('eligible B: %s', av->'ZZ-T3-B');
  assert av->'ZZ-T3-S' = '{"boutique":false,"transit":false,"order":false}'::jsonb, format('eligible S: %s', av->'ZZ-T3-S');
  assert av->'ZZ-T3-T' = '{"boutique":false,"transit":true,"order":false}'::jsonb, format('eligible T: %s', av->'ZZ-T3-T');

  -- the list rows carry the mark and the design's order prices
  av := (select jsonb_object_agg(e->>'model_id', jsonb_build_object('to_order', e->'to_order', 'min', e->'order_price_min_uzs', 'max', e->'order_price_max_uzs'))
           from jsonb_array_elements(res->'rows') e);
  assert av->'ZZ-T3-O' = jsonb_build_object('to_order', true, 'min', v_p, 'max', v_p), format('row O: %s', av->'ZZ-T3-O');
  assert av->'ZZ-T3-B' = '{"to_order":true,"min":null,"max":null}'::jsonb, format('row B: %s', av->'ZZ-T3-B');
  assert av->'ZZ-T3-K' = '{"to_order":false,"min":null,"max":null}'::jsonb, format('row K: %s', av->'ZZ-T3-K');
  assert av->'ZZ-T3-S' = '{"to_order":false,"min":null,"max":null}'::jsonb, format('row S: %s', av->'ZZ-T3-S');
  -- the row's price range: O by its order price; B (pieces) and K as today; N (price on request) none
  av := (select jsonb_object_agg(e->>'model_id', jsonb_build_array(e->'price_min_uzs', e->'price_max_uzs')) from jsonb_array_elements(res->'rows') e);
  assert av->'ZZ-T3-O' = jsonb_build_array(v_p, v_p), format('price O: %s', av->'ZZ-T3-O');
  assert av->'ZZ-T3-N' = '[null,null]'::jsonb, format('price N: %s', av->'ZZ-T3-N');
  assert av->'ZZ-T3-B' = '[6000000,6000000]'::jsonb and av->'ZZ-T3-K' = '[5000000,5000000]'::jsonb, format('price B, K: %s', av);
  assert av->'ZZ-T3-S' = '[1,1]'::jsonb, format('price S (unmarked, last known price): %s', av->'ZZ-T3-S');

  -- a price range that holds the order price returns O; one that does not, excludes it; N is never in a range
  res := cat_filter_v2(jsonb_build_object('action', 'list', 'filters', fl || jsonb_build_object('availability', 'order', 'price_min_uzs', v_p - 1, 'price_max_uzs', v_p + 1),
                                          'sort', 'brand', 'limit', 60, 'offset', 0));
  ids := array(select e->>'model_id' from jsonb_array_elements(res->'rows') e order by 1);
  assert ids = array['ZZ-T3-O'], format('order, range around the order price: %s', ids);
  res := cat_filter_v2(jsonb_build_object('action', 'list', 'filters', fl || jsonb_build_object('availability', 'order', 'price_min_uzs', v_p + 1, 'price_max_uzs', v_p + 2),
                                          'sort', 'brand', 'limit', 60, 'offset', 0));
  assert jsonb_array_length(res->'rows') = 0, format('order, range above the order price: %s', res->'rows');
  res := cat_filter_v2(jsonb_build_object('action', 'list', 'filters', fl || jsonb_build_object('availability', 'order', 'price_min_uzs', 0, 'price_max_uzs', 1000000000000000),
                                          'sort', 'brand', 'limit', 60, 'offset', 0));
  ids := array(select e->>'model_id' from jsonb_array_elements(res->'rows') e order by 1);
  assert ids = array['ZZ-T3-O'], format('order, any range (N and B''s colour on request out): %s', ids);
  -- the last known price of a colour to order matches no range (S, unmarked, keeps it)
  res := cat_filter_v2(jsonb_build_object('action', 'list', 'filters', fl || '{"price_min_uzs":1,"price_max_uzs":1}', 'sort', 'brand', 'limit', 60, 'offset', 0));
  ids := array(select e->>'model_id' from jsonb_array_elements(res->'rows') e order by 1);
  assert ids = array['ZZ-T3-S'], format('last known price: %s', ids);
  -- the engine reports no price bounds in its facets (no "price" group): nothing more to check there
  res := cat_filter_v2(jsonb_build_object('action', 'facets', 'filters', fl, 'sort', 'newest', 'limit', 60, 'offset', 0));
  assert not exists (select 1 from jsonb_array_elements(res->'facets') g where g->>'key' like '%price%'), format('no price facet: %s', res->'facets');

  -- facets (computed): the availability group counts order
  res := cat_filter_v2(jsonb_build_object('action', 'facets', 'filters', fl, 'sort', 'newest', 'limit', 60, 'offset', 0));
  av := (select jsonb_object_agg(o->>'value', (o->>'count')::int) from jsonb_array_elements(res->'facets') g, jsonb_array_elements(g->'options') o
          where g->>'key' = 'availability');
  assert av = '{"all":7,"boutique":2,"transit":1,"order":4,"out":1}'::jsonb, format('facets: %s', av);
  -- facets (the cached unfiltered answer, built by the upload's rebuild): the same counts
  res := cat_filter_v2(jsonb_build_object('action', 'facets', 'filters', base, 'sort', 'newest', 'limit', 60, 'offset', 0));
  av := (select jsonb_object_agg(o->>'value', (o->>'count')::int) from jsonb_array_elements(res->'facets') g, jsonb_array_elements(g->'options') o
          where g->>'key' = 'availability');
  assert (av->>'order')::int = 4, format('cached facets: %s', av);
  assert (res->'facets') = (select unfiltered_facets from cat_facet_revision where singleton), 'the cached path answered';

  -- an off-order upload: O is sold out again, at once
  f := jsonb_build_object('file_name', 'ord t3 b.xlsx', 'rows', jsonb_build_array(
    jsonb_build_object('row', 2, 'colibri', '{"Бренд":"Zz Tribrand","Артикул":"ZZ-T3-O","Код цвета":"WG"}'::jsonb, 'extra', off)));
  res := stk_import(f, 'ZZ T3 Stocker', true);
  assert (res->>'applied')::bool and (res->'summary'->>'off_order')::int = 1, format('off applied: %s', res);
  res := cat_filter_v2(jsonb_build_object('action', 'list', 'filters', fl || '{"availability":"out"}', 'sort', 'brand', 'limit', 60, 'offset', 0));
  ids := array(select e->>'model_id' from jsonb_array_elements(res->'rows') e order by 1);
  assert ids = array['ZZ-T3-O', 'ZZ-T3-S'], format('out after off-order: %s', ids);
  -- off order, O is priced as any colour without pieces again (its last known price)
  res := cat_filter_v2(jsonb_build_object('action', 'list', 'filters', fl || '{"price_min_uzs":1,"price_max_uzs":1}', 'sort', 'brand', 'limit', 60, 'offset', 0));
  ids := array(select e->>'model_id' from jsonb_array_elements(res->'rows') e order by 1);
  assert ids = array['ZZ-T3-O', 'ZZ-T3-S'], format('last known price after off-order: %s', ids);

  -- a mark set outside the upload (by cat_refresh_to_order) leaves the cache dirty; cat_refresh_if_dirty rebuilds it
  update cat_variants set to_order = true where variant_id = 'ZZ-T3-O-WG';
  perform cat_refresh_to_order(array['ZZ-T3-O']);
  assert (select dirty from cat_facet_revision where singleton), 'a changed mark makes the cache dirty';
  assert cat_refresh_if_dirty(), 'rebuilt';
  res := cat_filter_v2(jsonb_build_object('action', 'list', 'filters', fl || '{"availability":"order"}', 'sort', 'brand', 'limit', 60, 'offset', 0));
  ids := array(select e->>'model_id' from jsonb_array_elements(res->'rows') e order by 1);
  assert ids = array['ZZ-T3-B', 'ZZ-T3-M', 'ZZ-T3-N', 'ZZ-T3-O'], format('order after refresh: %s', ids);
end $$;
select 'ord_t3_filter_v2 ok' as result;
rollback;

-- To order, task 3: the Catalogue's server-side filter engine (cat_filter_v2 over the cache cat_rebuild_facets_v2
-- builds) knows the availability "order". A marked design is "order" whatever its stock; a marked design with no piece
-- in the boutique or in transit is "order" and not "out"; "boutique" and "transit" never include a design only because
-- it can be ordered. With "all", "newest" puts designs in stock, in transit, to order, sold out (cat_models.avail_rank).
-- Invented fixtures (brand "Zz Tribrand", references ZZ-T3-*, serials ZZ.T3.*, user "ZZ T3 Stocker"). Rolled back.
begin;
do $$
declare res jsonb; f jsonb; fl jsonb; ids text[]; av jsonb;
  base constant jsonb := '{"category":null,"types":[],"brands":[],"collections":[],"availability":"all","materials":[],"stone_types":[],"stone_presence":null,"movements":[],"case_diameters_mm":[],"case_unspecified":false,"sizes":[],"genders":[],"price_min_uzs":null,"price_max_uzs":null,"q":"","incomplete":false}'::jsonb;
  ord constant jsonb := '{"status":"Под заказ"}'::jsonb;
  off constant jsonb := '{"status":"Снят с заказа"}'::jsonb;
begin
  insert into board_users(name, signin_hash, can_view_stock, can_manage_stock) values ('ZZ T3 Stocker', 'not-a-real-hash-ord-t3', true, true);
  -- K: in stock, not marked. B: WG in stock, YG marked (no piece). T: in transit, not marked.
  -- O: marked, no piece. S: not marked, no piece (sold out).
  insert into cat_models(model_id, article, brand, category, retail_category, in_stock, model_name)
    values ('ZZ-T3-K', 'ZZ-T3-K', 'Zz Tribrand', 'jewellery', 'ring', false, 'Zz T3 stock ring'),
           ('ZZ-T3-B', 'ZZ-T3-B', 'Zz Tribrand', 'jewellery', 'ring', false, 'Zz T3 both ring'),
           ('ZZ-T3-T', 'ZZ-T3-T', 'Zz Tribrand', 'jewellery', 'ring', false, 'Zz T3 transit ring'),
           ('ZZ-T3-O', 'ZZ-T3-O', 'Zz Tribrand', 'jewellery', 'ring', false, 'Zz T3 order ring'),
           ('ZZ-T3-S', 'ZZ-T3-S', 'Zz Tribrand', 'jewellery', 'ring', false, 'Zz T3 sold ring');
  insert into cat_variants(variant_id, model_id, colour_code, in_stock, sort_order)
    values ('ZZ-T3-K-WG', 'ZZ-T3-K', 'WG', false, 1),
           ('ZZ-T3-B-WG', 'ZZ-T3-B', 'WG', false, 1), ('ZZ-T3-B-YG', 'ZZ-T3-B', 'YG', false, 2),
           ('ZZ-T3-T-WG', 'ZZ-T3-T', 'WG', false, 1),
           ('ZZ-T3-O-WG', 'ZZ-T3-O', 'WG', false, 1),
           ('ZZ-T3-S-WG', 'ZZ-T3-S', 'WG', false, 1);
  insert into ops_pieces(store_id, brand, serial, article, model_id, variant_id, state, price_uzs)
    values (1, 'Zz Tribrand', 'ZZ.T3.0001', 'ZZ-T3-K', 'ZZ-T3-K', 'ZZ-T3-K-WG', 'in_stock', 5000000),
           (1, 'Zz Tribrand', 'ZZ.T3.0002', 'ZZ-T3-B', 'ZZ-T3-B', 'ZZ-T3-B-WG', 'in_stock', 6000000),
           (1, 'Zz Tribrand', 'ZZ.T3.0003', 'ZZ-T3-T', 'ZZ-T3-T', 'ZZ-T3-T-WG', 'in_transit', 7000000);
  -- arrival dates that a date-only sort would put in the reverse order of the availability rank
  update cat_models set latest_arrival_date = d, latest_arrival_year = extract(year from d)::int
    from (values ('ZZ-T3-K', date '2026-02-01'), ('ZZ-T3-B', date '2026-01-01'), ('ZZ-T3-T', date '2026-03-01'),
                 ('ZZ-T3-O', date '2026-06-01'), ('ZZ-T3-S', date '2026-11-01')) x(m, d)
   where model_id = x.m;

  -- the marks come from a to-order upload (no piece changes): its apply must rebuild the filter cache
  f := jsonb_build_object('file_name', 'ord t3 a.xlsx', 'rows', jsonb_build_array(
    jsonb_build_object('row', 2, 'colibri', '{"Бренд":"Zz Tribrand","Артикул":"ZZ-T3-B","Код цвета":"YG"}'::jsonb, 'extra', ord),
    jsonb_build_object('row', 3, 'colibri', '{"Бренд":"Zz Tribrand","Артикул":"ZZ-T3-O","Код цвета":"WG"}'::jsonb, 'extra', ord)));
  res := stk_import(f, 'ZZ T3 Stocker', true);
  assert (res->>'applied')::bool and (res->'summary'->>'to_order')::int = 2, format('marks applied: %s', res);
  assert (select array_agg(model_id order by model_id) from cat_models where to_order) = array['ZZ-T3-B', 'ZZ-T3-O'], 'fixture: B and O marked';
  assert (select avail_rank from cat_models where model_id = 'ZZ-T3-O') = 2 and (select avail_rank from cat_models where model_id = 'ZZ-T3-S') = 3,
         'fixture: ranks';

  fl := base || '{"brands":["Zz Tribrand"]}'::jsonb;

  -- order: O (no piece) and B (a piece in the boutique, a colour to order); not K, T, S
  res := cat_filter_v2(jsonb_build_object('action', 'list', 'filters', fl || '{"availability":"order"}', 'sort', 'brand', 'limit', 60, 'offset', 0));
  ids := array(select e->>'model_id' from jsonb_array_elements(res->'rows') e order by 1);
  assert ids = array['ZZ-T3-B', 'ZZ-T3-O'], format('order: %s', ids);
  assert (res->>'total')::int = 2, format('order total: %s', res->>'total');
  -- B with "order": the colour to order is the one matched
  assert (select e->'matched_variant_ids' from jsonb_array_elements(res->'rows') e where e->>'model_id' = 'ZZ-T3-B') = '["ZZ-T3-B-YG"]'::jsonb,
         format('order B colours: %s', res);

  -- out: S only (O is marked, so not sold out)
  res := cat_filter_v2(jsonb_build_object('action', 'list', 'filters', fl || '{"availability":"out"}', 'sort', 'brand', 'limit', 60, 'offset', 0));
  ids := array(select e->>'model_id' from jsonb_array_elements(res->'rows') e order by 1);
  assert ids = array['ZZ-T3-S'], format('out: %s', ids);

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
  assert ids = array['ZZ-T3-K', 'ZZ-T3-B', 'ZZ-T3-T', 'ZZ-T3-O', 'ZZ-T3-S'], format('newest: %s', ids);
  -- eligible_availability gains "order": true for a marked design
  av := (select jsonb_object_agg(e->>'model_id', e->'eligible_availability') from jsonb_array_elements(res->'rows') e);
  assert av->'ZZ-T3-O' = '{"boutique":false,"transit":false,"order":true}'::jsonb, format('eligible O: %s', av->'ZZ-T3-O');
  assert av->'ZZ-T3-B' = '{"boutique":true,"transit":false,"order":true}'::jsonb, format('eligible B: %s', av->'ZZ-T3-B');
  assert av->'ZZ-T3-S' = '{"boutique":false,"transit":false,"order":false}'::jsonb, format('eligible S: %s', av->'ZZ-T3-S');
  assert av->'ZZ-T3-T' = '{"boutique":false,"transit":true,"order":false}'::jsonb, format('eligible T: %s', av->'ZZ-T3-T');

  -- facets (computed): the availability group counts order
  res := cat_filter_v2(jsonb_build_object('action', 'facets', 'filters', fl, 'sort', 'newest', 'limit', 60, 'offset', 0));
  av := (select jsonb_object_agg(o->>'value', (o->>'count')::int) from jsonb_array_elements(res->'facets') g, jsonb_array_elements(g->'options') o
          where g->>'key' = 'availability');
  assert av = '{"all":5,"boutique":2,"transit":1,"order":2,"out":1}'::jsonb, format('facets: %s', av);
  -- facets (the cached unfiltered answer, built by the upload's rebuild): the same counts
  res := cat_filter_v2(jsonb_build_object('action', 'facets', 'filters', base, 'sort', 'newest', 'limit', 60, 'offset', 0));
  av := (select jsonb_object_agg(o->>'value', (o->>'count')::int) from jsonb_array_elements(res->'facets') g, jsonb_array_elements(g->'options') o
          where g->>'key' = 'availability');
  assert (av->>'order')::int >= 2 and av->'order' is not null, format('cached facets: %s', av);
  assert (res->'facets') = (select unfiltered_facets from cat_facet_revision where singleton), 'the cached path answered';

  -- an off-order upload: O is sold out again, at once
  f := jsonb_build_object('file_name', 'ord t3 b.xlsx', 'rows', jsonb_build_array(
    jsonb_build_object('row', 2, 'colibri', '{"Бренд":"Zz Tribrand","Артикул":"ZZ-T3-O","Код цвета":"WG"}'::jsonb, 'extra', off)));
  res := stk_import(f, 'ZZ T3 Stocker', true);
  assert (res->>'applied')::bool and (res->'summary'->>'off_order')::int = 1, format('off applied: %s', res);
  res := cat_filter_v2(jsonb_build_object('action', 'list', 'filters', fl || '{"availability":"out"}', 'sort', 'brand', 'limit', 60, 'offset', 0));
  ids := array(select e->>'model_id' from jsonb_array_elements(res->'rows') e order by 1);
  assert ids = array['ZZ-T3-O', 'ZZ-T3-S'], format('out after off-order: %s', ids);

  -- a mark set outside the upload (by cat_refresh_to_order) leaves the cache dirty; cat_refresh_if_dirty rebuilds it
  update cat_variants set to_order = true where variant_id = 'ZZ-T3-O-WG';
  perform cat_refresh_to_order(array['ZZ-T3-O']);
  assert (select dirty from cat_facet_revision where singleton), 'a changed mark makes the cache dirty';
  assert cat_refresh_if_dirty(), 'rebuilt';
  res := cat_filter_v2(jsonb_build_object('action', 'list', 'filters', fl || '{"availability":"order"}', 'sort', 'brand', 'limit', 60, 'offset', 0));
  ids := array(select e->>'model_id' from jsonb_array_elements(res->'rows') e order by 1);
  assert ids = array['ZZ-T3-B', 'ZZ-T3-O'], format('order after refresh: %s', ids);
end $$;
select 'ord_t3_filter_v2 ok' as result;
rollback;

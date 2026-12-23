-- Catalogue, folding, step 2: the list, the tiles and the versions count and show a design once. Invented references in
-- Fabio's and Palmiero's patterns, with numbers no brand uses. Rolled back.
begin;
create function pg_temp.mk(id text, b text, c text, price bigint, st text, carat text default null, t text default 'ring') returns void language plpgsql as $$
-- st: in (a piece in the boutique), order, held (a damaged piece), out
begin
  insert into cat_models(model_id, article, brand, category, retail_category, collection, model_name, stone_keys, in_stock, to_order, order_price_min_uzs, order_price_max_uzs, price_min_uzs, price_max_uzs, avail_rank)
    values (id, id, b, 'jewellery', t, 'Zz collection', 'Zz name', '{diamond}', false, st = 'order', case when st = 'order' then price end, case when st = 'order' then price end, price, price, case st when 'order' then 2 else 3 end);
  insert into cat_variants(variant_id, model_id, colour_code, in_stock, price_uzs, to_order, order_price_uzs) values (id, id, c, false, price, st = 'order', case when st = 'order' then price end);
  insert into cat_attributes(variant_id, key, value, flag) values (id, 'stones', 'diamonds', 'confirmed');
  if carat is not null then insert into cat_attributes(variant_id, key, value, flag) values (id, 'total_stone_carat', carat, 'confirmed'); end if;
  if st in ('in', 'held') then
    insert into ops_pieces(store_id, brand, serial, article, model_id, variant_id, state, price_uzs) values (1, b, 'ZZ10.' || id, id, id, id, case st when 'in' then 'in_stock' else 'damaged' end, price);
  end if;
end $$;
create function pg_temp.ask(f jsonb default '{}', extra jsonb default '{"folds":true}', act text default 'list') returns jsonb language sql as $$
  select public.cat_filter_v2(jsonb_build_object('action', act, 'filter_version', 2, 'sort', 'price_asc', 'limit', 60, 'offset', 0) || extra || jsonb_build_object('filters',
    '{"category":null,"types":[],"brands":["Fabio Collection","Palmiero"],"collections":[],"availability":"all","materials":[],"stone_types":[],"stone_presence":null,"movements":[],"case_diameters_mm":[],"case_unspecified":false,"sizes":[],"genders":[],"price_min_uzs":null,"price_max_uzs":null,"q":"zz name","incomplete":false}'::jsonb || f)) $$;
create function pg_temp.ids(r jsonb) returns text language sql as $$ select string_agg(x->>'model_id', ' ' order by o) from jsonb_array_elements(r->'rows') with ordinality t(x, o) $$;
create function pg_temp.opt(r jsonb, k text, v text) returns int language sql as $$ select (o->>'count')::int from jsonb_array_elements(r->'facets') g, jsonb_array_elements(g->'options') o where g->>'key' = k and o->>'value' = v $$;
do $$
declare r jsonb; v jsonb; v_all jsonb; v_t text;
begin
  for v_t in select p.oid::regprocedure::text from pg_proc p where p.proname in ('cat_fold_label', 'cat_fold_versions', 'cat_buyers_of') and p.pronamespace = 'public'::regnamespace loop
    assert not has_function_privilege('anon', v_t, 'execute') and not has_function_privilege('authenticated', v_t, 'execute') and has_function_privilege('service_role', v_t, 'execute'), v_t;
  end loop;

  -- ---- the labels
  assert cat_fold_label('Fabio Collection', 'ZZ901#.25.3OBLU', 'ring', 'WG', '0,31', null) = '{"gold":"WG","by_carat":true,"carat":0.31}', 'carat from the file, not the number';
  assert cat_fold_label('Fabio Collection', 'ZZ901#.25.2ORLU14', 'ring', 'RG', '0.31', null) = '{"gold":"PG","by_carat":true,"carat":0.31,"grade":"VS","size":"14"}', 'rose has two codes; the grade; the ring size in the number';
  assert cat_fold_label('Fabio Collection', 'ZZ901#.25.3OBLU', 'ring', 'WG', null, null) = '{"gold":"WG","by_carat":true}', 'no carat on file says so';
  assert cat_fold_label('Fabio Collection', 'AC088#.50.3OBLU', 'ring', 'WG', '0.09', null)->>'carat' = '0.5' and cat_fold_label('Fabio Collection', 'AC088#150.3OBLU', 'ring', 'WG', '0.09', null)->>'carat' = '1.5', 'a halo design: the centre stone';
  assert cat_fold_label('Fabio Collection', 'OR082#.25.3OBLU', 'earrings', 'WG', '0.09', null)->>'carat' = '0.5', 'the two centre stones of a pair';
  assert cat_fold_label('Palmiero', 'AZ9001R', 'ring', 'PG', '0.5', null) = '{"gold":"PG"}', 'a brand without a carat rule: the gold alone';
  assert cat_fold_label('Hublot', 'ZR999.100', 'strap', null, null, 'black rubber') = '{"strap":"black rubber"}' and cat_fold_label('Messika', '99000-SM', 'strap', 'SM', null, 'white') = '{"size":"SM"}', 'straps';

  -- ---- a fold of five: two in the boutique, one to order, one damaged, one sold out. Beside it a fold sold out whole, and a reference alone
  perform pg_temp.mk('ZZ901#.25.3OBLU', 'Fabio Collection', 'WG', 5000000, 'in', '0.25'), pg_temp.mk('ZZ901#.50.3OBLU', 'Fabio Collection', 'WG', 9000000, 'in', '0.50'),
    pg_temp.mk('ZZ901#.10.3OBLU', 'Fabio Collection', 'WG', 2000000, 'order', '0.10'), pg_temp.mk('ZZ901#.70.3OGLU', 'Fabio Collection', 'YG', 12000000, 'held', '0.70'),
    pg_temp.mk('ZZ901#.05.3ORLU', 'Fabio Collection', 'PG', 1000000, 'out', '0.05'),
    pg_temp.mk('AZ9001B', 'Palmiero', 'WG', 3000000, 'out'), pg_temp.mk('AZ9001R', 'Palmiero', 'PG', 3000000, 'out'), pg_temp.mk('AZ9002B', 'Palmiero', 'WG', 4000000, 'in');
  insert into cat_folds(brand_key, retail_category, design_no) values ('fabiocollection', 'ring', 'ZZ901'), ('palmiero', 'ring', 'AZ9001');
  insert into cat_fold_members(model_id, brand_key, rule_key, fold_id, state)
    select m.model_id, d.brand_key, 'zz', d.fold_id, 'joined' from cat_models m join cat_folds d on m.model_id like d.design_no || '%' where d.design_no in ('ZZ901', 'AZ9001');
  update cat_models set hidden = false where model_name = 'Zz name';
  perform cat_rebuild_search(); perform cat_rebuild_facets(); perform cat_rebuild_facets_v2();

  -- ---- switched off, a page that is still open and asks gets references, and no versions
  assert (pg_temp.ask()->>'total')::int = 8 and cat_fold_versions(array['ZZ901#.25.3OBLU']) = '{}', 'off: nothing is folded, asked or not';
  update cat_facet_revision set folded = true where singleton;

  -- ---- the list
  r := pg_temp.ask(extra => '{}');
  assert (r->>'total')::int = 8 and not r->'rows'->0 ? 'matched_models', format('without folds: a row a reference: %s', r->'total');
  r := pg_temp.ask();
  assert pg_temp.ids(r) = 'AZ9001B AZ9002B ZZ901#.25.3OBLU' and (r->>'total')::int = 3, format('three designs, by the price of what is in stock: %s', pg_temp.ids(r));
  v := r->'rows'->2;
  assert jsonb_array_length(v->'matched_models') = 5 and (v->>'price_min_uzs')::int = 5000000 and (v->>'price_max_uzs')::int = 9000000, format('the prices of its two in stock: %s', v);
  assert v->'eligible_availability' = '{"boutique":true,"transit":false,"order":true}' and jsonb_array_length(v->'matched_variant_ids') = 5, 'what can be had of it';
  -- the dearer one came later: the card still opens the one whose price it says
  update cat_variants set arrival_years = '{2026}' where variant_id = 'ZZ901#.50.3OBLU'; update cat_models set latest_arrival_year = 2026, latest_arrival_date = '2026-12-01' where model_id = 'ZZ901#.50.3OBLU';
  assert pg_temp.ids(pg_temp.ask('{"brands":["Fabio Collection"]}')) = 'ZZ901#.25.3OBLU', 'the lowest price goes before the newest';
  r := pg_temp.ask('{"availability":"out"}');
  assert pg_temp.ids(r) = 'AZ9001B', format('sold out: only where nothing can be had: %s', pg_temp.ids(r));
  r := pg_temp.ask('{"availability":"held"}');
  assert pg_temp.ids(r) = 'ZZ901#.70.3OGLU', format('held: opens on the held version: %s', pg_temp.ids(r));
  r := pg_temp.ask('{"materials":["yellow_gold"]}');
  assert pg_temp.ids(r) = 'ZZ901#.70.3OGLU' and r->'rows'->0->'matched_models' = '["ZZ901#.70.3OGLU"]', 'a filter opens the version it fits';
  r := pg_temp.ask('{"q":"zz901#.05.3orlu"}');
  assert pg_temp.ids(r) = 'ZZ901#.05.3ORLU', format('a sold-out version is found by its reference: %s', pg_temp.ids(r));
  r := pg_temp.ask('{"price_max_uzs":2500000}');
  assert pg_temp.ids(r) = 'ZZ901#.10.3OBLU', format('a price: %s', pg_temp.ids(r));
  r := pg_temp.ask('{"materials":["yellow_gold","rose_gold"],"brands":["Fabio Collection"]}');
  assert pg_temp.ids(r) = 'ZZ901#.70.3OGLU' and (r->'rows'->0->>'price_min_uzs')::int = 12000000, format('held stands before sold out, with its own price: %s', pg_temp.ids(r));
  -- pages hold designs
  r := pg_temp.ask(extra => '{"folds":true,"limit":1,"offset":2}');
  assert pg_temp.ids(r) = 'ZZ901#.25.3OBLU' and (r->>'total')::int = 3, 'the third page of one';

  -- ---- the client's list: nothing sold out in it, nor counted
  r := pg_temp.ask(extra => '{"folds":true,"offered":true}');
  assert (r->>'total')::int = 2 and jsonb_array_length(r->'rows'->1->'matched_models') = 4, format('client: %s', r);
  assert (pg_temp.ask('{"q":"zz901#.05.3orlu"}', '{"folds":true,"offered":true}')->>'total')::int = 0, 'client: a sold-out version is not there';

  -- ---- the counts of the filter panel equal the list each option opens
  v_all := pg_temp.ask(act => 'facets');
  assert (v_all->>'total')::int = 3, 'the panel''s total';
  for v_t in select unnest(array['all', 'boutique', 'order', 'out']) loop
    assert pg_temp.opt(v_all, 'availability', v_t) = (pg_temp.ask(jsonb_build_object('availability', v_t))->>'total')::int, format('the count of %s: %s', v_t, pg_temp.opt(v_all, 'availability', v_t));
  end loop;
  assert pg_temp.opt(v_all, 'materials', 'white_gold') = 3 and pg_temp.opt(v_all, 'materials', 'rose_gold') = 2, 'by gold: designs that have it';
  r := pg_temp.ask('{"brands":[],"q":""}', '{}', 'facets'); v := pg_temp.ask('{"brands":[],"q":""}', act => 'facets');
  assert (r->>'total')::int - (v->>'total')::int = 5, format('all of the Catalogue: the ready answer counts references, folds are counted at once: %s %s', r->'total', v->'total');

  -- ---- the versions
  v := cat_fold_versions(array['ZZ901#.25.3OBLU', 'AZ9002B', 'ZZ-NONE']);
  assert (select count(*) from jsonb_object_keys(v)) = 1 and v->'ZZ901#.25.3OBLU'->>'design_no' = 'ZZ901' and jsonb_array_length(v->'ZZ901#.25.3OBLU'->'versions') = 5, format('versions: %s', v);
  assert (select x - 'qty_reserved' - 'qty_booked_out' from jsonb_array_elements(v->'ZZ901#.25.3OBLU'->'versions') x where x->>'gold' = 'YG')
    = '{"model_id":"ZZ901#.70.3OGLU","article":"ZZ901#.70.3OGLU","variant_id":"ZZ901#.70.3OGLU","colour_code":"YG","gold":"YG","by_carat":true,"carat":0.70,"in_stock":false,"qty_transit":0,"to_order":false,"qty_damaged":1,"price_min_uzs":12000000,"price_max_uzs":12000000}',
    format('a version: %s', v->'ZZ901#.25.3OBLU'->'versions');
  update cat_models set hidden = true where model_id = 'AZ9001R';
  assert cat_fold_versions(array['AZ9001B']) = '{}', 'its only sister has left the Catalogue: no buttons';
  update cat_models set hidden = false where model_id = 'AZ9001R';

  -- ---- the tiles follow the switch
  update cat_facet_revision set folded = false where singleton;
  r := cat_reference();
  assert r->'folds' = 'false' and (select (x->>'models')::int from jsonb_array_elements(r->'collections') x where x->>'collection' = 'Zz collection' and x->>'brand' = 'Fabio Collection') = 5, 'off: references';
  update cat_facet_revision set folded = true where singleton;
  r := cat_reference();
  assert r->'folds' = 'true' and (select x - 'brand' - 'collection' from jsonb_array_elements(r->'collections') x where x->>'collection' = 'Zz collection' and x->>'brand' = 'Fabio Collection') = '{"models":1,"in_stock":1}', 'on: designs';
  assert (select x - 'brand' - 'collection' from jsonb_array_elements(r->'collections') x where x->>'collection' = 'Zz collection' and x->>'brand' = 'Palmiero') = '{"models":2,"in_stock":1}', 'on: a design and a reference';

  -- ---- two sizes of a reference, both without an arrival year, are merged
  insert into cat_size_coded_brands(brand) values ('Zz Sized');
  insert into cat_models(model_id, article, brand, category, retail_category, in_stock) select x, x, 'Zz Sized', 'jewellery', 'ring', false from unnest(array['ZZSIZED120', 'ZZSIZED140']) x;
  insert into cat_variants(variant_id, model_id, colour_code, in_stock, arrival_years) select x, x, 'WG', false, '{}' from unnest(array['ZZSIZED120', 'ZZSIZED140']) x;
  perform cat_merge_sizes();
  assert (select count(*) from cat_variants where model_id like 'ZZSIZED%' and arrival_years = '{}') = 1, 'one is left, without a year';
end $$;
rollback;
select 'cat_t10_fold_page ok' as result;

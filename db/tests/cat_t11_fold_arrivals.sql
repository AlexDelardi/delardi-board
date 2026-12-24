-- Catalogue, folding, step 3: a file's new references find their card, the preview says so before, and a doubt becomes a
-- question in Inventory's Review. Invented references in the brands' patterns, with numbers no brand uses. Rolled back.
begin;
insert into board_users(name, signin_hash, can_view_stock, can_manage_stock) values ('ZZ Folder', 'not-a-real-hash-fold3', true, true), ('ZZ Viewer', 'not-a-real-hash-fold3b', true, false);
insert into cat_expected_keys(category, key, section, crucial, sort_order)
  select 'jewellery', k, 'zz', false, 1 from unnest(array['stones', 'total_stone_carat', 'model_name']) k on conflict do nothing;
create function pg_temp.mk(id text, b text, c text, price bigint, nm text default null) returns void language plpgsql as $$
begin
  insert into cat_models(model_id, article, brand, category, retail_category, model_name, in_stock, hidden) values (id, id, b, 'jewellery', 'ring', nm, true, false);
  insert into cat_variants(variant_id, model_id, colour_code, in_stock, price_uzs) values (id, id, c, true, price);
  insert into cat_attributes(variant_id, key, value, flag) values (id, 'stones', 'diamonds', 'confirmed');
  insert into ops_pieces(store_id, brand, serial, article, model_id, variant_id, state, price_uzs) values (1, b, 'ZZ11.' || id, id, id, id, 'in_stock', price);
end $$;
create function pg_temp.rw(n int, b text, a text, c text, usd numeric, st text default 'diamonds', cell jsonb default '{}', ex jsonb default '{}') returns jsonb language sql as $$
  select jsonb_build_object('row', n, 'colibri', jsonb_strip_nulls(jsonb_build_object('Бренд', b, 'Артикул', a, 'Серийный номер', 'ZZ11-' || n, 'Код цвета', c, 'Цена продажи, долл', usd, 'Камни', st)) || cell,
    'extra', '{"category":"ring"}'::jsonb || ex) $$;
create function pg_temp.f(variadic p jsonb[]) returns jsonb language sql as $$ select jsonb_build_object('file_name', 'zz11.xlsx', 'rows', to_jsonb(p)) $$;
create function pg_temp.said(r jsonb) returns text language sql as $$
  select string_agg((x->>'row') || ' ' || coalesce(x->'design'->>'result', '-') || coalesce(' ' || (select string_agg(w->>'article', '+' order by w->>'article') from jsonb_array_elements(x->'design'->'with') w), ''), ', ' order by o)
    from jsonb_array_elements(r->'rows') with ordinality t(x, o) $$;
-- everything a preview could leave behind
create function pg_temp.world() returns text language sql as $$
  select md5(concat_ws('|', (select string_agg(m::text, '' order by model_id) from cat_models m), (select string_agg(v::text, '' order by variant_id) from cat_variants v),
    (select string_agg(a::text, '' order by a::text) from cat_attributes a), (select string_agg(o::text, '' order by o::text) from cat_overlay o), (select string_agg(f::text, '' order by model_id) from cat_fold_members f),
    (select string_agg(d::text, '' order by fold_id) from cat_folds d), (select count(*) from cat_fold_log), (select string_agg(p::text, '' order by piece_id) from ops_pieces p), (select counter from cat_facet_revision where singleton),
    (select last_value from ops_temp_serial_seq))) $$;
do $$
declare f jsonb; r jsonb; r2 jsonb; w text; v_t text; q jsonb; v_log bigint; n int; v_msg text;
begin
  for v_t in select p.oid::regprocedure::text from pg_proc p where p.proname in ('cat_fold_take', 'stk_fold_rows', 'stk_fold_preview', 'stk_design_list', 'stk_design_decide') and p.pronamespace = 'public'::regnamespace loop
    assert not has_function_privilege('anon', v_t, 'execute') and not has_function_privilege('authenticated', v_t, 'execute') and has_function_privilege('service_role', v_t, 'execute'), v_t;
  end loop;
  perform pg_temp.mk('AZ9001B', 'Palmiero', 'WG', 25000000), pg_temp.mk('AZ9002B', 'Palmiero', 'WG', 25000000), pg_temp.mk('AZ9003B', 'Palmiero', 'WG', 25000000),
    pg_temp.mk('ZZ901#.25.3OBLU', 'Fabio Collection', 'WG', 25000000), pg_temp.mk('ZZ902#NAVOBLU', 'Fabio Collection', 'WG', 25000000);
  perform cat_rebuild_facets(); perform cat_refresh_stock(); perform cat_fold_fill();

  -- ---- one file: joins, a doubt (the price), new, two new ones that belong together, one reference on three rows, a brand without a rule
  f := pg_temp.f(pg_temp.rw(1, 'Palmiero', 'AZ9001R', 'PG', 2100), pg_temp.rw(2, 'Palmiero', 'AZ9002R', 'PG', 9000), pg_temp.rw(3, 'Palmiero', 'AZ9100R', 'PG', 2000),
    pg_temp.rw(4, 'Palmiero', 'AZ9200B', 'WG', 2000), pg_temp.rw(5, 'Palmiero', 'AZ9200R', 'PG', 2000),
    pg_temp.rw(6, 'Fabio Collection', 'ZZ901#.50.3OBLU', 'WG', 4000), pg_temp.rw(7, 'Fabio Collection', 'ZZ901#.50.3OBLU', 'WG', 4000), pg_temp.rw(8, 'Fabio Collection', 'ZZ901#.50.3OBLU', 'WG', 4000),
    pg_temp.rw(9, 'Zz No Rule', 'ZZ-NR1', 'WG', 100), pg_temp.rw(10, 'Palmiero', 'AZ9003B', 'WG', 2000));
  w := pg_temp.world();
  r := stk_import(f, 'ZZ Folder', false);
  assert pg_temp.said(r) = '1 joins AZ9001B, 2 check AZ9002B, 3 new, 4 joins AZ9200R, 5 joins AZ9200B, 6 joins ZZ901#.25.3OBLU, 7 joins ZZ901#.25.3OBLU, 8 joins ZZ901#.25.3OBLU, 9 -, 10 -', format('preview: %s', pg_temp.said(r));
  assert r->'summary' @> '{"error":0,"create":10,"joins":4,"to_check":1}' and not r->'summary' ? 'design_failed', format('summary: %s', r->'summary');
  assert r->'rows'->1->'design'->'reasons' = '["price_gap"]', format('why: %s', r->'rows'->1);
  assert pg_temp.world() = w and to_regclass('pg_temp._ov_new') is null, 'a preview leaves nothing behind';
  r2 := stk_import(f, 'ZZ Folder', true);
  assert pg_temp.said(r2) = pg_temp.said(r) and r2->'summary' = r->'summary', format('the load does what the preview said: %s', pg_temp.said(r2));
  assert (select count(distinct fold_id) from cat_fold_members where model_id in ('AZ9001B', 'AZ9001R')) = 1 and (select state from cat_fold_members where model_id = 'AZ9002R') = 'check', 'and it is on record';
  assert (select count(*) from ops_pieces where serial like 'ZZ11-%') = 10, 'every piece is in stock, the doubtful one too';
  -- the same file again: nothing new to say
  r := stk_import(f, 'ZZ Folder', false);
  assert (r->'summary'->>'create')::int = 0 and not r->'summary' ? 'joins' and not r->'summary' ? 'to_check', format('again: %s', r->'summary');

  -- ---- Fabio's size at the end
  f := pg_temp.f(pg_temp.rw(21, 'Fabio Collection', 'ZZ902#NAVOBLU13', 'WG', 2000), pg_temp.rw(22, 'Fabio Collection', 'ZZ902#NAVOBLU14', 'WG', 2000), pg_temp.rw(23, 'Fabio Collection', 'ZZ902#NAVOBLU15', 'WG', 2000, cell => '{"Размер":"54"}'),
    pg_temp.rw(24, 'Fabio Collection', 'ZZ903#NAVOBLU13', 'WG', 2000), pg_temp.rw(25, 'Palmiero', 'AZ9001B13', 'WG', 2000),
    pg_temp.rw(26, 'Fabio Collection', 'ZZ902#NAVOBLU13', 'WG', 2000, cell => '{"Серийный номер":null}', ex => '{"status":"в пути","shipment":"ZZ-S"}'),
    pg_temp.rw(27, 'Fabio Collection', 'ZZ902#NAVOBLU14', 'WG', 2000, cell => '{"Серийный номер":null}', ex => '{"status":"в пути","shipment":"ZZ-S"}'));
  r := stk_import(f, 'ZZ Folder', true);
  assert (select string_agg(serial || ' ' || model_id || ' ' || coalesce(size, '-'), ', ' order by serial) from ops_pieces where serial in ('ZZ11-21', 'ZZ11-22', 'ZZ11-23', 'ZZ11-24', 'ZZ11-25'))
    = 'ZZ11-21 ZZ902#NAVOBLU 13, ZZ11-22 ZZ902#NAVOBLU 14, ZZ11-23 ZZ902#NAVOBLU 54, ZZ11-24 ZZ903#NAVOBLU13 -, ZZ11-25 AZ9001B13 -',
    format('sizes: %s', (select string_agg(serial || ' ' || model_id || ' ' || coalesce(size, '-'), ', ' order by serial) from ops_pieces where serial like 'ZZ11-2%'));
  assert (select string_agg(size, ' ' order by size) from ops_pieces where shipment = 'ZZ-S' and model_id = 'ZZ902#NAVOBLU') = '13 14', 'two sizes of one shipment';
  r := stk_import(f, 'ZZ Folder', false);
  assert (r->'summary'->>'create')::int = 0 and (r->'summary'->>'error')::int = 0, format('the same shipment again brings nothing: %s', r->'summary');
  r := stk_import(pg_temp.f(pg_temp.rw(28, 'Fabio Collection', 'ZZ902#NAVOBLU13', 'WG', 2000, cell => '{"Серийный номер":null}', ex => '{"status":"под заказ"}'),
                            pg_temp.rw(29, 'Fabio Collection', 'ZZ902#NAVOBLU14', 'WG', 2000, cell => '{"Серийный номер":null}', ex => '{"status":"to order"}')), 'ZZ Folder', false);
  assert (r->'summary'->>'error')::int = 0 and pg_temp.said(r) like '28 joins %, 29 joins %', format('to order: %s %s', pg_temp.said(r), r->'summary');

  -- the long reference comes into the Catalogue later: the same file still means the same pieces, and nothing is refused
  perform pg_temp.mk('ZZ902#NAVOBLU13', 'Fabio Collection', 'WG', 25000000);
  r := stk_import(f, 'ZZ Folder', false);
  assert (r->'summary'->>'create')::int = 0 and (r->'summary'->>'error')::int = 0, format('beside the long reference: %s', r->'summary');
  delete from ops_pieces where model_id = 'ZZ902#NAVOBLU13'; delete from cat_models where model_id = 'ZZ902#NAVOBLU13';

  -- ---- in transit, the price counts as well: preview and load agree, and nobody is passed over
  f := pg_temp.f(pg_temp.rw(33, 'Palmiero', 'AZ9003R', 'PG', 9000, cell => '{"Серийный номер":null}', ex => '{"status":"в пути","shipment":"ZZ-T"}'));
  r := stk_import(f, 'ZZ Folder', false);
  r2 := stk_import(f, 'ZZ Folder', true);
  assert pg_temp.said(r) = '33 check AZ9003B' and pg_temp.said(r2) = pg_temp.said(r), format('in transit: %s, loaded %s', pg_temp.said(r), pg_temp.said(r2));
  perform stk_design_decide('AZ9003R', null, 'apart', null, 'ZZ Folder');

  -- ---- the question
  q := stk_design_list();
  assert jsonb_array_length(q->'open') = 1 and q->'open'->0->>'article' = 'AZ9002R' and q->'open'->0->'reasons' = '["price_gap"]' and q->'open'->0->'cards'->0->>'article' = 'AZ9002B'
     and q->'open'->0->'cards'->0->>'count' = '1' and (q->'open'->0->>'price_uzs')::bigint = 112500000 and jsonb_array_length(q->'lately') = 1, format('list: %s', q);
  begin perform stk_design_decide('AZ9002R', 'AZ9002B', 'join', null, 'ZZ Viewer'); raise exception 'ZZ no refusal';
  exception when raise_exception then assert sqlerrm like 'Your account%', sqlerrm; end;
  begin perform stk_design_decide('AZ9002R', 'AZ9001B', 'join', null, 'ZZ Folder'); raise exception 'ZZ no refusal';
  exception when raise_exception then assert sqlerrm like 'This question has changed%', sqlerrm; end;
  begin perform stk_design_decide('AZ9002R', null, 'nonsense', null, 'ZZ Folder'); raise exception 'ZZ no refusal';
  exception when raise_exception then assert sqlerrm like 'Choose an answer%', sqlerrm; end;
  n := (select counter from cat_facet_revision where singleton);
  perform stk_design_decide('AZ9002R', 'AZ9002B', 'join', null, 'ZZ Folder');
  assert (select counter from cat_facet_revision where singleton) = n + 1, 'the Catalogue is told';
  begin perform stk_design_decide('AZ9002R', null, 'apart', null, 'ZZ Folder'); raise exception 'ZZ no refusal';
  exception when raise_exception then assert sqlerrm like 'This question is closed%', sqlerrm; end;
  q := stk_design_list();
  assert q->'open' = '[]' and q->'lately'->0 @> '{"article":"AZ9002R","with_article":"AZ9002B","answer":"join","actor":"ZZ Folder","can_undo":true}', format('answered: %s', q);
  v_log := (q->'lately'->0->>'log_id')::bigint;
  begin perform stk_design_decide('AZ9002R', null, 'undo', v_log - 1, 'ZZ Folder'); raise exception 'ZZ no refusal';
  exception when raise_exception then assert sqlerrm like 'That answer was changed%', sqlerrm; end;
  perform stk_design_decide('AZ9002R', null, 'undo', v_log, 'ZZ Folder');
  q := stk_design_list();
  assert jsonb_array_length(q->'open') = 1 and jsonb_array_length(q->'lately') = 1, format('undone, asked again: %s', q);
  perform stk_design_decide('AZ9002R', null, 'apart', null, 'ZZ Folder');
  assert stk_design_list()->'lately'->0 @> '{"answer":"apart","with_article":"AZ9002B"}', format('apart: %s', stk_design_list());
  -- the next delivery of it asks nothing
  r := stk_import(pg_temp.f(pg_temp.rw(31, 'Palmiero', 'AZ9002R', 'PG', 9000)), 'ZZ Folder', true);
  assert pg_temp.said(r) = '31 -' and stk_design_list()->'open' = '[]', format('remembered: %s', pg_temp.said(r));

  -- ---- two cards on offer: the count is the card's, the answer names the one chosen; a sold-out one is not asked about
  perform pg_temp.mk('AZ9005B', 'Palmiero', 'WG', 25000000), pg_temp.mk('AZ9005R', 'Palmiero', 'PG', 25000000), pg_temp.mk('AZ9005G', 'Palmiero', 'YG', 25000000), pg_temp.mk('AZ9006B', 'Palmiero', 'WG', 25000000);
  insert into cat_folds(brand_key, retail_category, design_no) values ('palmiero', 'ring', 'ZZ card');
  insert into cat_fold_members(model_id, brand_key, rule_key, fold_id, state) select x, 'palmiero', 'zz', (select fold_id from cat_folds where design_no = 'ZZ card'), 'joined' from unnest(array['AZ9005R', 'AZ9006B']) x;
  insert into cat_fold_members(model_id, brand_key, rule_key, state) values ('AZ9005B', 'palmiero', 'zz', 'alone');
  insert into cat_fold_members(model_id, brand_key, rule_key, state, suggested, reasons) values ('AZ9005G', 'palmiero', 'zz', 'check', '{AZ9005B,AZ9005R}', '{two_folds}');
  update cat_fold_members f set read_as = cat_fold_row(f.model_id)->>'read_as' where rule_key = 'zz';
  q := stk_design_list()->'open'->0->'cards';
  assert q->0->>'count' = '1' and q->1->>'count' = '2', format('counts: %s', q);
  update cat_models set in_stock = false where model_id = 'AZ9005G';
  assert stk_design_list()->'open' = '[]', 'sold out: not asked';
  update cat_models set in_stock = true where model_id = 'AZ9005G';
  perform stk_design_decide('AZ9005G', 'AZ9005R', 'join', null, 'ZZ Folder');
  assert stk_design_list()->'lately'->0->>'with_article' = 'AZ9005R', format('the card chosen: %s', stk_design_list()->'lately'->0);

  -- ---- the sorting fails: the preview shows, the file loads, and it says so
  execute 'create or replace function public.cat_fold_assign(p_model text) returns text language plpgsql as $x$ begin raise exception ''zz fault''; end $x$';
  f := pg_temp.f(pg_temp.rw(41, 'Palmiero', 'AZ9500R', 'PG', 2000));
  r := stk_import(f, 'ZZ Folder', false);
  assert r->'summary' @> '{"create":1,"design_failed":true}' and pg_temp.said(r) = '41 -', format('preview without it: %s', r);
  r := stk_import(f, 'ZZ Folder', true);
  assert (r->>'applied')::boolean and r->'summary' @> '{"design_failed":true}' and exists (select 1 from ops_pieces where serial = 'ZZ11-41'), format('loaded without it: %s', r->'summary');
end $$;
rollback;

-- A Colibri load sorts what it brings, keeps answers, and changes no totals.
begin;
insert into board_users(name, signin_hash, can_view_stock, can_manage_stock) values ('ZZ Folder', 'not-a-real-hash-fold3', true, true);
create function pg_temp.load(variadic ids text[]) returns jsonb language sql as $$
  drop table if exists pg_temp._ov_new;
  select cat_load(jsonb_build_object('built', '2027-01-07', 'links', '[]'::jsonb, 'expected', '[]'::jsonb,
    'models', (select jsonb_agg(jsonb_build_object('model_id', i, 'article', i, 'brand', 'Palmiero', 'brand_raw', '["Palmiero"]'::jsonb, 'category', 'jewellery', 'retail_category', 'ring', 'in_stock', true, 'qty_stock', 1,
        'metal_keys', '[]'::jsonb, 'stone_keys', '[]'::jsonb, 'size_keys', '[]'::jsonb, 'qty_transit', 0, 'is_new', false, 'to_order', false, 'avail_rank', 0, 'hidden', false, 'qty_damaged', 0, 'qty_reserved', 0, 'qty_booked_out', 0, 'arrival_years', '[]'::jsonb, 'variant_count', 1, 'completeness', 0, 'missing_crucial', '[]'::jsonb, 'has_unconfirmed', false)) from unnest(ids) i),
    'variants', (select jsonb_agg(jsonb_build_object('variant_id', i, 'model_id', i, 'colour_code', case when i ~ 'R$' then 'PG' else 'WG' end, 'in_stock', true, 'qty_stock', 1, 'price_uzs', 25000000,
        'qty_in', 1, 'qty_sold', 0, 'to_order', false, 'qty_damaged', 0, 'qty_reserved', 0, 'qty_booked_out', 0, 'arrival_years', '[]'::jsonb, 'found_online', false, 'confidence', 'low', 'sources', '[]'::jsonb, 'conflicts', '[]'::jsonb, 'sort_order', 1, 'qty_transit', 0)) from unnest(ids) i),
    'pieces', (select jsonb_agg(jsonb_build_object('serial', 'ZZ12.' || i, 'variant_id', i, 'size', '15', 'price_uzs', 25000000)) from unnest(ids) i),
    'attributes', (select jsonb_agg(jsonb_build_object('variant_id', i, 'key', 'stones', 'value', 'diamonds', 'flag', 'confirmed')) from unnest(ids) i)), 'zz11') $$;
do $$
declare v_log bigint; t text;
begin
  perform pg_temp.load('AZ9001B', 'AZ9001R', 'AZ9004B');
  if not exists (select 1 from ops_pieces) then perform ops_initial_fill('ZZ Folder'); end if;
  perform pg_temp.load('AZ9001B', 'AZ9001R', 'AZ9004B', 'AZ9004R');
  assert (select string_agg(model_id || ' ' || state, ', ' order by model_id) from cat_fold_members where model_id like 'AZ900%') = 'AZ9001B joined, AZ9001R joined, AZ9004B joined, AZ9004R joined',
    format('sorted by the load: %s', (select string_agg(model_id || ' ' || state, ', ' order by model_id) from cat_fold_members));
  perform cat_fold_decide('AZ9004R', null, 'apart', 'ZZ Folder');
  t := (select concat_ws('|', count(*), sum(price_uzs), string_agg(state, ',' order by state)) from ops_pieces);
  perform pg_temp.load('AZ9001B', 'AZ9001R', 'AZ9004B', 'AZ9004R');
  assert (select state from cat_fold_members where model_id = 'AZ9004R') = 'apart', 'an answer survives a load';
  assert t = (select concat_ws('|', count(*), sum(price_uzs), string_agg(state, ',' order by state)) from ops_pieces), 'stock and price totals as before';
end $$;
rollback;
select 'cat_t11_fold_arrivals ok' as result;

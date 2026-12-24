-- Catalogue, wave 3, task 1 (20261217_cat_w3_1_hide_not_delete.sql): a load hides a design Colibri no longer sends,
-- it never deletes it; sent again, the design comes back with everything that hung on it.
-- Invented fixtures (brands "Zz Gonebrand", "Zz Gonsizer", "Zz Gonf8"; references ZZ-GON-*, ZZGONR*; serials ZZ.GON.*;
-- client ZZ-GON-C1). The main block is rolled back. The last part runs the rollback file for real, with one gone
-- design in the table, reads the five functions and that design, applies the migration again and removes the design,
-- so the database ends as it began. The review's points (a gone design that gets a piece, a gone twin, a copied
-- template) are in cat_t5_gone_guards.sql.
begin;
\ir fixtures/frozen_history.sql
do $$
declare r jsonb; res jsonb; pl_ab jsonb; pl_b jsonb; pl_abd jsonb; v_t text; v_n int; v_photos int; a_before jsonb; a_after jsonb; x jsonb;
  v_past constant timestamptz := timestamptz '2026-01-05 10:00+00';
  v2base constant jsonb := '{"category":null,"types":[],"brands":["Zz Gonebrand"],"collections":[],"availability":"all","materials":[],"stone_types":[],"stone_presence":null,"movements":[],"case_diameters_mm":[],"case_unspecified":false,"sizes":[],"genders":[],"price_min_uzs":null,"price_max_uzs":null,"q":"","incomplete":false}'::jsonb;
  f constant text[] := array['cat_load(jsonb,text)', 'cat_refresh_hidden(text[])'];
begin
  -- ---- the structure and the rights
  assert (select data_type = 'timestamp with time zone' and is_nullable = 'YES' and column_default is null from information_schema.columns
           where table_schema = 'public' and table_name = 'cat_models' and column_name = 'gone_since'), 'the column gone_since';
  assert col_description('public.cat_models'::regclass, (select attnum from pg_attribute where attrelid = 'public.cat_models'::regclass and attname = 'gone_since')) is not null,
         'the column says what it is';
  for v_t in select unnest(f) loop
    assert not has_function_privilege('anon', 'public.' || v_t, 'execute') and not has_function_privilege('authenticated', 'public.' || v_t, 'execute')
       and not has_function_privilege('public', 'public.' || v_t, 'execute') and has_function_privilege('service_role', 'public.' || v_t, 'execute'),
           format('%s is for service_role only', v_t);
    assert (select prosecdef from pg_proc where oid = ('public.' || v_t)::regprocedure), format('%s runs as its owner', v_t);
  end loop;
  assert (select proconfig from pg_proc where oid = 'public.cat_load(jsonb,text)'::regprocedure) = array['search_path=public', 'statement_timeout=120s'],
         format('cat_load settings: %s', (select proconfig from pg_proc where oid = 'public.cat_load(jsonb,text)'::regprocedure));
  assert (select proconfig from pg_proc where oid = 'public.cat_refresh_hidden(text[])'::regprocedure) = array['search_path=public, pg_temp'],
         format('cat_refresh_hidden settings: %s', (select proconfig from pg_proc where oid = 'public.cat_refresh_hidden(text[])'::regprocedure));
  assert not has_table_privilege('anon', 'public.cat_models', 'select') and not has_table_privilege('authenticated', 'public.cat_models', 'select'), 'cat_models stays closed';
  assert (select count(*) from lock_open_objects()) = 0, format('nothing open to the outside roles: %s', (select jsonb_agg(to_jsonb(o)) from lock_open_objects() o));

  -- ---- fixtures
  insert into board_users(name, signin_hash, can_view_stock, can_manage_stock) values ('ZZ Goner', 'not-a-real-hash-cat-hide', true, true);
  insert into cat_size_coded_brands(brand) values ('Zz Gonsizer') on conflict do nothing;
  -- three payloads: A and B (and the two sizes of one ring); B alone (and one size of the ring); A, B and nothing else
  select jsonb_build_object('built', 'cat t1',
    'models', (select jsonb_agg(jsonb_build_object('model_id', id, 'article', id, 'brand', case when id like 'ZZGONR%' then 'Zz Gonsizer' else 'Zz Gonebrand' end,
        'brand_raw', jsonb_build_array('Zz Gonebrand'), 'category', 'jewellery', 'retail_category', 'ring', 'model_name', 'Zz Gone ring ' || id,
        'in_stock', false, 'qty_stock', 0, 'arrival_years', '[]'::jsonb, 'variant_count', 1, 'completeness', 0, 'missing_crucial', '[]'::jsonb,
        'has_unconfirmed', false, 'metal_keys', '[]'::jsonb, 'stone_keys', '[]'::jsonb, 'size_keys', '[]'::jsonb, 'qty_transit', 0)) from unnest(ids) id),
    'variants', (select jsonb_agg(jsonb_build_object('variant_id', id || '-' || c, 'model_id', id, 'colour_code', c, 'in_stock', id = 'ZZ-GON-A' and c = 'WG',
        'qty_stock', (id = 'ZZ-GON-A' and c = 'WG')::int, 'qty_in', 0, 'qty_sold', 0, 'arrival_years', '[2025]'::jsonb, 'found_online', false, 'sources', '[]'::jsonb,
        'sort_order', 1, 'qty_transit', 0))
        from unnest(ids) id cross join unnest(array['WG', 'YG']) c where c = 'WG' or id = 'ZZ-GON-A'),
    'pieces', case when 'ZZ-GON-A' = any(ids) then '[{"serial":"ZZ.GON.A1","variant_id":"ZZ-GON-A-WG","size":"16","price_uzs":5000000}]'::jsonb else '[]'::jsonb end,
    'attributes', case when 'ZZ-GON-A' = any(ids) then '[{"variant_id":"ZZ-GON-A-WG","key":"metal","value":"white gold","flag":"confirmed"}]'::jsonb else '[]'::jsonb end,
    'links', case when 'ZZ-GON-A' = any(ids) then '[{"model_id":"ZZ-GON-A","linked_model_id":"ZZ-GON-B","kind":"same_collection","rank":1}]'::jsonb else '[]'::jsonb end,
    'expected', '[]'::jsonb) p
    into pl_ab from (select array['ZZ-GON-A', 'ZZ-GON-B', 'ZZ-GON-C', 'ZZGONR052', 'ZZGONR054'] ids) s;
  select jsonb_build_object('built', 'cat t1',
    'models', (select jsonb_agg(e) from jsonb_array_elements(pl_ab->'models') e where e->>'model_id' = any(keep)),
    'variants', (select jsonb_agg(e) from jsonb_array_elements(pl_ab->'variants') e where e->>'model_id' = any(keep)),
    'pieces', '[]'::jsonb, 'attributes', '[]'::jsonb, 'links', '[]'::jsonb, 'expected', '[]'::jsonb)
    into pl_b from (select array['ZZ-GON-B', 'ZZGONR054'] keep) s;
  pl_abd := pl_ab || jsonb_build_object(
    'models', (select jsonb_agg(e) from jsonb_array_elements(pl_ab->'models') e where e->>'model_id' in ('ZZ-GON-A', 'ZZ-GON-B', 'ZZGONR054')),
    'variants', (select jsonb_agg(e) from jsonb_array_elements(pl_ab->'variants') e where e->>'model_id' in ('ZZ-GON-A', 'ZZ-GON-B', 'ZZGONR054')),
    'pieces', '[{"serial":"ZZ.GON.A2","variant_id":"ZZ-GON-A-WG","size":"16","price_uzs":5000000}]'::jsonb);   -- another piece of A arrives
  perform set_config('client_min_messages', 'warning', true);   -- the load's rebuilds drop scratch tables "if exists"

  -- ---- load 1: everything is sent
  r := cat_load(pl_ab, 'cat t1 load 1');
  assert (r->>'models_hidden')::int = 0 and (r->>'models_back')::int = 0 and (r->>'models_removed')::int = 0 and (r->>'photos_unlinked')::int = 0
     and (r->>'models_gone')::int = 0, format('load 1 counts: %s', r - 'ops');
  assert (select count(*) from cat_models where brand = 'Zz Gonebrand' and gone_since is null and not hidden) = 3, 'load 1: a new design is not gone';
  assert (select in_stock and qty_stock = 1 from cat_models where model_id = 'ZZ-GON-A'), 'load 1: A has its piece';
  -- the two sizes are one design (the lower reference stays, the other is an alias of it)
  assert exists (select 1 from cat_models where model_id = 'ZZGONR052') and not exists (select 1 from cat_models where model_id = 'ZZGONR054')
     and exists (select 1 from cat_article_alias where article = 'ZZGONR054' and model_id = 'ZZGONR052'), 'load 1: the size fold';

  -- what people add to A: photos (one on the design, one on a colour), an error report, a brand-catalogue value, a purchase
  insert into cat_photos(model_id, variant_id, ord, path_full, path_thumb, source_file) values
    ('ZZ-GON-A', null, 1, 'zz/gon/a-1.jpg', 'zz/gon/a-1-t.jpg', 'zz-gon-a-1.jpg'),
    ('ZZ-GON-A', 'ZZ-GON-A-YG', 2, 'zz/gon/a-2.jpg', 'zz/gon/a-2-t.jpg', 'zz-gon-a-2.jpg');
  insert into cat_reports(model_id, variant_id, field_key, message, reported_by) values ('ZZ-GON-A', 'ZZ-GON-A-YG', 'metal', 'Zz: the metal looks wrong', 'ZZ Goner');
  insert into cat_overlay(variant_id, key, value, source) values ('ZZ-GON-A-WG', 'collection', 'Zz Gone Collection', 'zz brand catalogue');
  insert into crm_clients(client_id, record_type, name_confirmed) values ('ZZ-GON-C1', 'client', 'Zz Gone Client');
  -- a purchase of A in the purchase history (frozen since follow-up 5.5: seeded with its triggers off, unmatched). The
  -- Catalogue load's match (cat_link_purchase_history, which every load runs) links it to A from its article, and
  -- writes nothing but the two link columns.
  perform pg_temp.zz_history_open();
  insert into crm_purchase_history(client_id, sold_at, qty, net_uzs, item, article) values ('ZZ-GON-C1', '2026-02-03', 1, 5000000, 'Zz Gone ring', 'ZZ-GON-A-YG');
  perform pg_temp.zz_history_close();
  perform set_config('zz.history_frozen_sum', pg_temp.zz_history_frozen_sum(), true);
  perform cat_link_purchase_history();
  assert (select cat_model_id = 'ZZ-GON-A' and cat_variant_id = 'ZZ-GON-A-YG' from crm_purchase_history where client_id = 'ZZ-GON-C1'), 'fixture: the purchase is matched to A';
  assert pg_temp.zz_history_frozen_sum() = current_setting('zz.history_frozen_sum'), 'fixture: the match wrote the two link columns only';
  perform set_config('zz.history_sum', pg_temp.zz_history_sum(), true);
  assert (select cat_model_id = 'ZZ-GON-A' and cat_variant_id = 'ZZ-GON-A-YG' from crm_lines where client_id = 'ZZ-GON-C1'), 'fixture: the purchase reads as A';
  v_photos := (select count(*) from cat_photos where model_id = 'ZZ-GON-A');
  -- A's one piece is sold, so nothing of A is held (a design with a held piece is never gone: see ZZ-GON-HELD)
  update ops_pieces set state = 'sold', state_since = now() where serial = 'ZZ.GON.A1' and brand = 'Zz Gonebrand';
  assert found, 'fixture: the piece of A was in the register';

  -- designs absent from every later load, each kept by one of the old guards
  x := stk_new_design('Zz Gonebrand', 'ZZ-GON-NEW', '{"colibri":{"Код цвета":"WG"},"extra":{"category":"Кольцо"}}'::jsonb, 'ZZ Goner', true);   -- made by a stock upload
  assert (select new_since is not null from cat_models where model_id = 'ZZ-GON-NEW'), format('fixture: new design %s', x);
  insert into cat_models(model_id, article, brand, category, retail_category, in_stock, model_name, import_run) values
    ('ZZ-GON-ORD', 'ZZ-GON-ORD', 'Zz Gonebrand', 'jewellery', 'ring', false, 'Zz Gone to order', (r->>'run')::bigint),
    ('ZZ-GON-INC', 'ZZ-GON-INC', 'Zz Gonebrand', 'jewellery', 'ring', false, 'Zz Gone shipping', (r->>'run')::bigint),
    ('ZZ-GON-HELD', 'ZZ-GON-HELD', 'Zz Gonebrand', 'jewellery', 'ring', false, 'Zz Gone held', (r->>'run')::bigint);
  insert into cat_variants(variant_id, model_id, colour_code, in_stock, sort_order, to_order, order_price_uzs, order_sizes, to_order_since, to_order_by) values
    ('ZZ-GON-ORD-WG', 'ZZ-GON-ORD', 'WG', false, 1, true, 1234000, '16', now(), 'ZZ Goner'),
    ('ZZ-GON-INC-WG', 'ZZ-GON-INC', 'WG', false, 1, false, null, null, null, null),
    ('ZZ-GON-HELD-WG', 'ZZ-GON-HELD', 'WG', false, 1, false, null, null, null, null);
  insert into cat_incoming(serial, variant_id, model_id, size, source, shipped_on) values ('ZZ.GON.I1', 'ZZ-GON-INC-WG', 'ZZ-GON-INC', '17', 'test', current_date - 5);
  insert into ops_pieces(store_id, brand, serial, article, model_id, variant_id, state, price_uzs)
    values (1, 'Zz Gonebrand', 'ZZ.GON.H1', 'ZZ-GON-HELD', 'ZZ-GON-HELD', 'ZZ-GON-HELD-WG', 'reserved', 4000000);
  perform cat_refresh_to_order(array['ZZ-GON-ORD']);
  -- and a design hidden for the other reason (F8): made by to-order rows, off order, never held
  insert into cat_models(model_id, article, brand, category, retail_category, in_stock, model_name, new_since, new_by)
    values ('ZZ-GON-F8', 'ZZ-GON-F8', 'Zz Gonf8', 'jewellery', 'ring', false, 'Zz Gone f8', now(), 'ZZ Goner');
  insert into cat_variants(variant_id, model_id, colour_code, in_stock, sort_order) values ('ZZ-GON-F8-WG', 'ZZ-GON-F8', 'WG', false, 1);
  perform cat_refresh_hidden(array['ZZ-GON-F8']);
  assert (select hidden and gone_since is null from cat_models where model_id = 'ZZ-GON-F8'), 'fixture: hidden by the to-order rule';

  -- ---- load 2: A and C are not sent (nor is the ring's lower size)
  for v_t in select c.relname from pg_class c where c.relnamespace = pg_my_temp_schema() and c.relkind = 'r' loop execute format('drop table %I', v_t); end loop;
  v_n := (select count(*) from cat_models);
  r := cat_load(pl_b, 'cat t1 load 2');
  assert (select count(*) from cat_models) = v_n, format('load 2 deletes no design: %s before, %s after', v_n, (select count(*) from cat_models));
  assert (r->>'models_hidden')::int = 2 and (r->>'models_back')::int = 0 and (r->>'models_removed')::int = 0 and (r->>'photos_unlinked')::int = 0
     and (r->>'models_gone')::int = 2, format('load 2 counts: %s', r - 'ops');
  assert (r->>'models')::int = (select count(*) from cat_models where gone_since is null)
     and (r->>'variants')::int = (select count(*) from cat_variants where model_id not in ('ZZ-GON-A', 'ZZ-GON-C')), format('load 2: models and variants leave out what is gone: %s', r - 'ops');
  assert (select counts - 'ops' = r - 'ops' - 'run' from cat_import_runs where id = (r->>'run')::bigint), 'the run keeps the same counts';
  -- A: the row, hidden, dated, no stock
  assert (select hidden and gone_since is not null and not in_stock and qty_stock = 0 and qty_transit = 0 and avail_rank = 3 from cat_models where model_id = 'ZZ-GON-A'),
         format('load 2: A is hidden as gone: %s', (select to_jsonb(m) - 'search_text' from cat_models m where model_id = 'ZZ-GON-A'));
  assert (select count(*) = 2 and bool_and(not in_stock and qty_stock = 0) from cat_variants where model_id = 'ZZ-GON-A'), 'load 2: its two colours stay, out of stock';
  assert (select count(*) from cat_photos where model_id = 'ZZ-GON-A') = v_photos and v_photos = 2
     and exists (select 1 from cat_photos where model_id = 'ZZ-GON-A' and variant_id = 'ZZ-GON-A-YG'), 'load 2: its photos stay, on the design and on the colour';
  assert exists (select 1 from cat_reports where model_id = 'ZZ-GON-A' and variant_id = 'ZZ-GON-A-YG' and status = 'open'), 'load 2: its error report stays, on its colour';
  assert exists (select 1 from cat_overlay where variant_id = 'ZZ-GON-A-WG' and key = 'collection'), 'load 2: its brand-catalogue value stays';
  assert exists (select 1 from cat_attributes where variant_id = 'ZZ-GON-A-WG' and key = 'metal'), 'load 2: its attributes stay';
  assert (select cat_model_id = 'ZZ-GON-A' and cat_variant_id = 'ZZ-GON-A-YG' from crm_purchase_history where client_id = 'ZZ-GON-C1'), 'load 2: the purchase still points at it';
  assert (select cat_model_id = 'ZZ-GON-A' and cat_variant_id = 'ZZ-GON-A-YG' from crm_lines where client_id = 'ZZ-GON-C1'), 'load 2: the purchase still reads as it';
  assert pg_temp.zz_history_sum() = current_setting('zz.history_sum'), 'load 2: the load''s match found the link as it was and wrote nothing';
  assert (select hidden and gone_since is not null from cat_models where model_id = 'ZZ-GON-C') and exists (select 1 from cat_variants where variant_id = 'ZZ-GON-C-WG'),
         'load 2: C (nothing hangs on it) is hidden too, with its colour';
  -- not in the Catalogue: the brand tile, the v2 list, facets, search and cache, the v1 rows
  assert (select (b->>'models')::int from jsonb_array_elements(cat_reference()->'brands') b where b->>'brand' = 'Zz Gonebrand') = 4,
         format('load 2: brand tile: %s', (select b from jsonb_array_elements(cat_reference()->'brands') b where b->>'brand' = 'Zz Gonebrand'));
  res := cat_filter_v2(jsonb_build_object('action', 'list', 'filters', v2base, 'sort', 'brand', 'limit', 60, 'offset', 0));
  assert array(select e->>'model_id' from jsonb_array_elements(res->'rows') e order by 1) = array['ZZ-GON-B', 'ZZ-GON-HELD', 'ZZ-GON-INC', 'ZZ-GON-ORD']
     and (res->>'total')::int = 4, format('load 2: v2 list: %s', res);
  res := cat_filter_v2(jsonb_build_object('action', 'list', 'filters', v2base || '{"availability":"out"}', 'sort', 'brand', 'limit', 60, 'offset', 0));
  assert not (res->'rows' @> '[{"model_id":"ZZ-GON-A"}]') and not (res->'rows' @> '[{"model_id":"ZZ-GON-C"}]'), format('load 2: v2 sold out: %s', res->'rows');
  res := cat_filter_v2(jsonb_build_object('action', 'list', 'filters', v2base || '{"brands":[],"q":"zz-gon-a"}', 'sort', 'brand', 'limit', 60, 'offset', 0));
  assert (res->>'total')::int = 0, format('load 2: v2 search: %s', res);
  res := cat_filter_v2(jsonb_build_object('action', 'facets', 'filters', v2base, 'sort', 'brand', 'limit', 60, 'offset', 0));
  assert (res->>'total')::int = 4, format('load 2: v2 facets count: %s', res->>'total');
  assert not exists (select 1 from cat_filter_candidates_v2 where model_id in ('ZZ-GON-A', 'ZZ-GON-C'))
     and exists (select 1 from cat_filter_candidates_v2 where model_id = 'ZZ-GON-B'), 'load 2: the v2 cache was rebuilt without them';
  assert (select array_agg(model_id order by model_id) from cat_models where brand = 'Zz Gonebrand' and not hidden)
         = array['ZZ-GON-B', 'ZZ-GON-HELD', 'ZZ-GON-INC', 'ZZ-GON-ORD'], 'load 2: v1 rows (the API asks for hidden = false)';
  -- the old guards
  -- (the design the upload made has no piece and no mark, so the to-order rule hides it, as before; it is not gone)
  assert (select count(*) from cat_models where model_id in ('ZZ-GON-NEW', 'ZZ-GON-ORD', 'ZZ-GON-INC', 'ZZ-GON-HELD') and gone_since is null) = 4
     and (select count(*) from cat_models where model_id in ('ZZ-GON-ORD', 'ZZ-GON-INC', 'ZZ-GON-HELD') and not hidden) = 3
     and (select count(*) from cat_variants where model_id in ('ZZ-GON-NEW', 'ZZ-GON-ORD', 'ZZ-GON-INC', 'ZZ-GON-HELD')) = 4,
         format('load 2: made by an upload, to order, shipping, held: not gone: %s',
                (select jsonb_object_agg(model_id, jsonb_build_array(gone_since, hidden)) from cat_models where brand = 'Zz Gonebrand'));
  assert (select hidden and gone_since is null from cat_models where model_id = 'ZZ-GON-F8'), 'load 2: hidden by the to-order rule stays so, and is not called gone';
  -- the ring: only its other size was sent, and it folds into the reference that stays, so the design is not gone
  assert (select gone_since is null and not hidden from cat_models where model_id = 'ZZGONR052') and not exists (select 1 from cat_models where model_id = 'ZZGONR054'),
         format('load 2: a design sent under another size is not gone: %s', (select jsonb_agg(to_jsonb(m) - 'search_text') from cat_models m where brand = 'Zz Gonsizer'));

  -- ---- between loads: the other callers of cat_refresh_hidden do not show a gone design, nor hide another
  perform cat_refresh_hidden(null);
  perform cat_refresh_stock(array['ZZ-GON-A']);
  perform cat_refresh_to_order(array['ZZ-GON-A']);
  perform cat_refresh_stock();
  assert (select hidden from cat_models where model_id = 'ZZ-GON-A') and (select hidden from cat_models where model_id = 'ZZ-GON-C'), 'a refresh leaves a gone design hidden';
  assert (select count(*) from cat_models where brand in ('Zz Gonebrand', 'Zz Gonsizer') and hidden) = 3, 'and hides nothing else (A, C, and the upload''s design by the to-order rule)';
  -- F8 is still its own rule: marked to order it shows, off order it hides, with gone_since never involved
  update cat_variants set to_order = true, order_price_uzs = 1 where variant_id = 'ZZ-GON-F8-WG';
  perform cat_refresh_to_order(array['ZZ-GON-F8']);
  assert (select not hidden and gone_since is null from cat_models where model_id = 'ZZ-GON-F8'), 'F8: marked: shown';
  update cat_variants set to_order = false, order_price_uzs = null where variant_id = 'ZZ-GON-F8-WG';
  perform cat_refresh_to_order(array['ZZ-GON-F8']);
  assert (select hidden and gone_since is null from cat_models where model_id = 'ZZ-GON-F8'), 'F8: off order: hidden';

  -- ---- load 3: the same payload again changes nothing; the date is the first load's
  update cat_models set gone_since = v_past where model_id in ('ZZ-GON-A', 'ZZ-GON-C');   -- as if load 2 had run on an earlier day
  -- (the search text is left out: the rebuild joins the colours in whatever order it reads them, so it can differ in order only)
  a_before := (select jsonb_build_object('m', (select jsonb_agg(to_jsonb(m) - 'search_text' order by model_id) from cat_models m where model_id in ('ZZ-GON-A', 'ZZ-GON-C')),
                                         'v', (select jsonb_agg(to_jsonb(v) order by variant_id) from cat_variants v where model_id in ('ZZ-GON-A', 'ZZ-GON-C')),
                                         'p', (select jsonb_agg(to_jsonb(p) order by id) from cat_photos p where model_id = 'ZZ-GON-A')));
  for v_t in select c.relname from pg_class c where c.relnamespace = pg_my_temp_schema() and c.relkind = 'r' loop execute format('drop table %I', v_t); end loop;
  r := cat_load(pl_b, 'cat t1 load 3');
  a_after := (select jsonb_build_object('m', (select jsonb_agg(to_jsonb(m) - 'search_text' order by model_id) from cat_models m where model_id in ('ZZ-GON-A', 'ZZ-GON-C')),
                                        'v', (select jsonb_agg(to_jsonb(v) order by variant_id) from cat_variants v where model_id in ('ZZ-GON-A', 'ZZ-GON-C')),
                                        'p', (select jsonb_agg(to_jsonb(p) order by id) from cat_photos p where model_id = 'ZZ-GON-A')));
  assert a_after = a_before, format('load 3: the same load again changes nothing on a gone design; changed [table, row, column, before, after]: %s',
         (select jsonb_agg(jsonb_build_array(k, i, b.key, b.value, ((a_after->k)->(i::int - 1))->b.key))
            from unnest(array['m', 'v', 'p']) k, lateral jsonb_array_elements(a_before->k) with ordinality x(e, i), lateral jsonb_each(e) b
           where ((a_after->k)->(i::int - 1))->b.key is distinct from b.value));
  assert (select gone_since = v_past from cat_models where model_id = 'ZZ-GON-A'), 'load 3: gone_since keeps its first date';
  assert (r->>'models_hidden')::int = 0 and (r->>'models_back')::int = 0 and (r->>'models_removed')::int = 0 and (r->>'models_gone')::int = 2,
         format('load 3 counts: %s', r - 'ops');
  assert (select gone_since is null and not hidden from cat_models where model_id = 'ZZGONR052'), 'load 3: the ring is still shown';

  -- C is marked to order while gone: that guard holds it, so it is shown at once; its date waits for the next load
  update cat_variants set to_order = true, order_price_uzs = 2000000, to_order_since = now(), to_order_by = 'ZZ Goner' where variant_id = 'ZZ-GON-C-WG';
  perform cat_refresh_to_order(array['ZZ-GON-C']);
  assert (select not hidden and gone_since = v_past and to_order from cat_models where model_id = 'ZZ-GON-C'), 'a mark shows a gone design at once';

  -- ---- load 4: A is sent again (C is not, but is to order now)
  for v_t in select c.relname from pg_class c where c.relnamespace = pg_my_temp_schema() and c.relkind = 'r' loop execute format('drop table %I', v_t); end loop;
  v_n := (select count(*) from cat_models);
  r := cat_load(pl_abd, 'cat t1 load 4');
  assert (select count(*) from cat_models) = v_n, 'load 4 adds and deletes no design';
  assert (r->>'models_back')::int = 2 and (r->>'models_hidden')::int = 0 and (r->>'models_removed')::int = 0 and (r->>'photos_unlinked')::int = 0
     and (r->>'models_gone')::int = 0, format('load 4 counts: %s', r - 'ops');
  assert (select not hidden and gone_since is null and in_stock and qty_stock = 1 and import_run = (r->>'run')::bigint from cat_models where model_id = 'ZZ-GON-A'),
         format('load 4: A is back: %s', (select to_jsonb(m) - 'search_text' from cat_models m where model_id = 'ZZ-GON-A'));
  assert (select count(*) from cat_photos where model_id = 'ZZ-GON-A') = v_photos
     and exists (select 1 from cat_photos where model_id = 'ZZ-GON-A' and variant_id = 'ZZ-GON-A-YG' and path_full = 'zz/gon/a-2.jpg'), 'load 4: with its photos';
  assert exists (select 1 from cat_reports where model_id = 'ZZ-GON-A' and variant_id = 'ZZ-GON-A-YG')
     and exists (select 1 from cat_overlay where variant_id = 'ZZ-GON-A-WG' and key = 'collection')
     and (select collection = 'Zz Gone Collection' from cat_models where model_id = 'ZZ-GON-A'), 'load 4: with its report and its brand-catalogue value, applied again';
  assert (select cat_model_id = 'ZZ-GON-A' from crm_purchase_history where client_id = 'ZZ-GON-C1')
     and (select cat_model_id = 'ZZ-GON-A' from crm_lines where client_id = 'ZZ-GON-C1'), 'load 4: and its purchase';
  assert pg_temp.zz_history_sum() = current_setting('zz.history_sum'), 'load 4: no load changed the purchase history';
  assert (select not hidden and gone_since is null and to_order from cat_models where model_id = 'ZZ-GON-C'), 'load 4: C, to order now, is kept by that guard and shown';
  assert (select (b->>'models')::int from jsonb_array_elements(cat_reference()->'brands') b where b->>'brand' = 'Zz Gonebrand') = 6, 'load 4: brand tile counts them again';
  res := cat_filter_v2(jsonb_build_object('action', 'list', 'filters', v2base || '{"brands":[],"q":"zz-gon-a"}', 'sort', 'brand', 'limit', 60, 'offset', 0));
  assert (res->>'total')::int = 1 and res->'rows' @> '[{"model_id":"ZZ-GON-A"}]', format('load 4: found by search again: %s', res);
  assert (select hidden and gone_since is null from cat_models where model_id = 'ZZ-GON-F8'), 'load 4: hidden by the to-order rule, still';
  assert (select count(*) from lock_open_objects()) = 0, 'still nothing open to the outside roles';
end $$;

-- ---- the migration can be run twice (here: a second and a third time), changing none of its functions nor any right
select string_agg(md5(p.prosrc), ' ' order by p.proname) as fn_1 from pg_proc p
 where p.oid in ('public.cat_load(jsonb,text)'::regprocedure, 'public.cat_refresh_hidden(text[])'::regprocedure, 'public.stk_row_design(text,text,jsonb)'::regprocedure,
                 'public.cat_match_article(text)'::regprocedure, 'public.cat_apply_incoming()'::regprocedure) \gset
select set_config('zz.fn_1', :'fn_1', true) \gset zz_
\i db/migrations/archive/20261217_cat_w3_1_hide_not_delete.sql
\i db/migrations/archive/20261217_cat_w3_1_hide_not_delete.sql
-- Since follow-up 5.5 cat_load matches the purchase history's two Catalogue link columns with cat_link_purchase_history
-- (20270101_ops_w5_05_freeze_copy.sql). The archived migration holds cat_load as it was on 17 Dec, which calls the
-- dropped cat_link_transactions(), so today's function file is loaded on top of it each time, as the later migration
-- did. The same for cat_apply_incoming, which since 20270102_cat_held_01_counts.sql also names the held counts, and
-- stk_row_design, which since 20270107_cat_fold_03_arrivals.sql reads Fabio's ring size. The other two functions are the archive's own texts.
\i db/functions/cat_load.sql
\i db/functions/cat_apply_incoming.sql
\i db/functions/stk_row_design.sql
do $$
declare v_t text;
begin
  assert (select string_agg(md5(p.prosrc), ' ' order by p.proname) from pg_proc p
           where p.oid in ('public.cat_load(jsonb,text)'::regprocedure, 'public.cat_refresh_hidden(text[])'::regprocedure, 'public.stk_row_design(text,text,jsonb)'::regprocedure,
                           'public.cat_match_article(text)'::regprocedure, 'public.cat_apply_incoming()'::regprocedure)) = current_setting('zz.fn_1'), 'run again: the same five functions';
  for v_t in select unnest(array['cat_load(jsonb,text)', 'cat_refresh_hidden(text[])', 'stk_row_design(text,text,jsonb)', 'cat_match_article(text)', 'cat_apply_incoming()']) loop
    assert not has_function_privilege('anon', 'public.' || v_t, 'execute') and not has_function_privilege('authenticated', 'public.' || v_t, 'execute')
       and not has_function_privilege('public', 'public.' || v_t, 'execute') and has_function_privilege('service_role', 'public.' || v_t, 'execute'),
           format('run again: the same rights on %s', v_t);
  end loop;
  assert (select count(*) from lock_open_objects()) = 0, 'run again: nothing open';
end $$;
rollback;

-- ---- the rollback file restores the five functions byte for byte and clears the dates. It commits, so it runs outside
-- the block above, with one gone design put in the table for it (and taken out at the end). What it leaves is read,
-- the migration is applied again (so the database is left as every other test expects it), and only then is it judged.
\set QUIET on
select dirty as dirty_0 from cat_facet_revision where singleton \gset
select count(*) as hidden_0 from cat_models where hidden \gset
delete from cat_models where model_id = 'ZZ-GON-RB';
insert into cat_models(model_id, article, brand, category, retail_category, in_stock, model_name, gone_since, hidden)
  values ('ZZ-GON-RB', 'ZZ-GON-RB', 'Zz Gonebrand', 'jewellery', 'ring', false, 'Zz Gone before a rollback', timestamptz '2026-01-05 10:00+00', true);
\i db/rollback/cat_w3_1_hide_not_delete_rollback.sql
select string_agg(p.proname || ' ' || md5(p.prosrc) || ' ' || length(p.prosrc), ', ' order by p.proname) as rb_fn from pg_proc p
 where p.oid in ('public.cat_load(jsonb,text)'::regprocedure, 'public.cat_refresh_hidden(text[])'::regprocedure, 'public.stk_row_design(text,text,jsonb)'::regprocedure,
                 'public.cat_match_article(text)'::regprocedure, 'public.cat_apply_incoming()'::regprocedure) \gset
select (select count(*) from lock_open_objects()) as rb_open,
       exists (select 1 from information_schema.columns where table_name = 'cat_models' and column_name = 'gone_since') as rb_column,
       (select count(*) from cat_models where gone_since is not null) as rb_dates,
       (select not hidden and gone_since is null from cat_models where model_id = 'ZZ-GON-RB') as rb_shown \gset
begin;
\i db/migrations/archive/20261217_cat_w3_1_hide_not_delete.sql
-- today's cat_load and cat_apply_incoming on top (see above), in the same transaction, so the database is never left
-- with the old ones
\i db/functions/cat_load.sql
\i db/functions/cat_apply_incoming.sql
\i db/functions/stk_row_design.sql
commit;
select string_agg(md5(p.prosrc), ' ' order by p.proname) = :'fn_1' as fn_again from pg_proc p
 where p.oid in ('public.cat_load(jsonb,text)'::regprocedure, 'public.cat_refresh_hidden(text[])'::regprocedure, 'public.stk_row_design(text,text,jsonb)'::regprocedure,
                 'public.cat_match_article(text)'::regprocedure, 'public.cat_apply_incoming()'::regprocedure) \gset
-- applied again, the migration hides nothing: no date was left behind for its cat_refresh_hidden to read
begin;
select cat_refresh_hidden(null) \gset re_
select (select count(*) from cat_models where hidden) as re_hidden, (select count(*) from cat_models where gone_since is not null) as re_dates,
       (select not hidden from cat_models where model_id = 'ZZ-GON-RB') as re_shown \gset
rollback;
delete from cat_models where model_id = 'ZZ-GON-RB';
update cat_facet_revision set dirty = :'dirty_0' where singleton and dirty is distinct from :'dirty_0';
-- the values are those of the functions as they were before this migration (the local database's, built from the
-- migrations before this one; compare them with production's before applying)
select case when :'rb_fn' = 'cat_apply_incoming ac54f4a44946655b1efd69b254285300 3882, cat_load e9532c7e4158735565634c8892221e9e 8297, '
                         || 'cat_match_article 2a3cb9d0c12379e7cca2d0f296e667fe 600, cat_refresh_hidden c989bb0016a235e8588112cdbaea3dba 519, '
                         || 'stk_row_design 902ab02592a08cfa9b1ab0108c4605ce 2831'
             and :rb_open = 0 and :'rb_column' = 't' and :'fn_again' = 't'
             and :rb_dates = 0 and :'rb_shown' = 't'
             and :re_hidden = :hidden_0 and :re_dates = 0 and :'re_shown' = 't'
            then 'cat_t4 ok'
            else 'cat_t4 FAILED: rollback gave ' || :'rb_fn' || '; open ' || :rb_open::text || ', column kept ' || :'rb_column'
                 || ', migration applied again ' || :'fn_again' || '; dates left ' || :rb_dates::text || ', the gone design shown ' || :'rb_shown'
                 || '; applied again: hidden ' || :re_hidden::text || ' (before: ' || :hidden_0::text || '), dates ' || :re_dates::text || ', shown ' || :'re_shown' end as result;

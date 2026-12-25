-- Catalogue: held pieces (20270102_cat_held_01_counts.sql). A piece that is damaged, reserved or booked out is counted
-- by its reason on its colour and its design, beside the stock and never in it; the filter engine tags a design that
-- has nothing in the boutique, on its way or to order "held", and "out" (Sold out) means no such piece either; "held"
-- is offered only to a caller that asks for it.
-- Invented fixtures (brand "Zz Heldbrand", references ZZ-HD-*, serials ZZ.HD.*). Rolled back, with the run of the
-- rollback file and of the migration again: nothing here commits.
\set QUIET on
\set rollback_body `sed -E '/^(begin|commit);[[:space:]]*$/d' db/rollback/cat_held_01_counts_rollback.sql`
\set migration_body `db/dev/make_paste.sh --body "$(ls db/migrations/20270102_cat_held_01_counts.sql db/migrations/archive/20270102_cat_held_01_counts.sql 2>/dev/null | head -1)" | sed -E '/^(begin|commit);[[:space:]]*$/d'`
begin;
set local client_min_messages = warning;
-- the three counts of a design or a colour, as "damaged/reserved/booked out"
create function pg_temp.zz_m(p text) returns text language sql as $$ select qty_damaged || '/' || qty_reserved || '/' || qty_booked_out from public.cat_models where model_id = p $$;
create function pg_temp.zz_v(p text) returns text language sql as $$ select qty_damaged || '/' || qty_reserved || '/' || qty_booked_out from public.cat_variants where variant_id = p $$;
-- the availability tags of a design, each once, without "all" and the three states of cat_t12
create function pg_temp.zz_tags(p text) returns text language sql as $$
  select coalesce(string_agg(distinct t.v, ',' order by t.v), '') from public.cat_filter_candidates_v2 c, jsonb_array_elements_text(c.c->'availability') t(v)
   where c.model_id = p and t.v not in ('all', 'damaged', 'reserved', 'marketing') $$;
create function pg_temp.zz_req(p_action text, p_f jsonb, p_more jsonb default '{}') returns jsonb language sql as $$
  select public.cat_filter_v2(jsonb_build_object('action', p_action, 'filters', '{"category":null,"types":[],"brands":[],"collections":[],"availability":"all","materials":[],"stone_types":[],"stone_presence":null,"movements":[],"case_diameters_mm":[],"case_unspecified":false,"sizes":[],"genders":[],"price_min_uzs":null,"price_max_uzs":null,"q":"","incomplete":false}'::jsonb || p_f,
    'sort', 'brand', 'limit', 60, 'offset', 0) || p_more) $$;
create function pg_temp.zz_ids(p_f jsonb) returns text language sql as $$
  select coalesce(string_agg(e->>'model_id', ',' order by e->>'model_id'), '') from jsonb_array_elements(pg_temp.zz_req('list', p_f)->'rows') e $$;
create function pg_temp.zz_avail(p jsonb) returns jsonb language sql as $$
  select jsonb_object_agg(o->>'value', (o->>'count')::int) from jsonb_array_elements(p->'facets') g, jsonb_array_elements(g->'options') o where g->>'key' = 'availability' $$;

do $$
declare v_old constant timestamptz := timestamptz '2026-01-05 10:00+00'; b constant jsonb := '{"brands":["Zz Heldbrand"]}'; f text; r jsonb; res jsonb; n int; pl jsonb; v_run bigint;
begin
  -- ---- the columns: both tables, whole numbers, never empty, 0 at the start, open to service_role only
  assert (select count(*) from information_schema.columns where table_schema = 'public' and table_name in ('cat_models', 'cat_variants')
            and column_name in ('qty_damaged', 'qty_reserved', 'qty_booked_out') and data_type = 'integer' and is_nullable = 'NO' and column_default = '0') = 6, 'six columns';
  for f in select unnest(array['cat_models_is_new_default()', 'cat_variants_to_order_default()', 'cat_refresh_stock(text[])', 'cat_apply_incoming()', 'cat_rebuild_facets_v2()', 'cat_filter_v2(jsonb)']) loop
    assert not has_function_privilege('anon', 'public.' || f, 'execute') and not has_function_privilege('authenticated', 'public.' || f, 'execute')
       and not has_function_privilege('public', 'public.' || f, 'execute') and has_function_privilege('service_role', 'public.' || f, 'execute'), format('%s is for service_role only', f);
  end loop;
  assert (select count(*) from lock_open_objects()) = 0, 'nothing open to the outside roles';

  -- ---- fixtures
  insert into cat_import_runs(source_file, notes) values ('cat t7', 'fixture') returning id into v_run;
  insert into cat_models(model_id, article, brand, category, retail_category, in_stock, model_name, import_run, updated_at)
    select x, x, 'Zz Heldbrand', 'jewellery', 'ring', false, 'Zz Held ring ' || x, v_run, v_old
      from unnest(array['ZZ-HD-DAM', 'ZZ-HD-RES', 'ZZ-HD-BOO', 'ZZ-HD-MIX', 'ZZ-HD-HALF', 'ZZ-HD-STK', 'ZZ-HD-TRA', 'ZZ-HD-ORD', 'ZZ-HD-OUT', 'ZZ-HD-NR', 'ZZ-HD-GONE']) x;
  insert into cat_variants(variant_id, model_id, colour_code, in_stock, sort_order, updated_at)
    select model_id || '-WG', model_id, 'WG', false, 1, v_old from cat_models where brand = 'Zz Heldbrand'
    union all select x || '-YG', x, 'YG', false, 2, v_old from unnest(array['ZZ-HD-MIX', 'ZZ-HD-HALF', 'ZZ-HD-STK']) x;
  insert into ops_pieces(store_id, brand, serial, article, model_id, variant_id, state, price_uzs)
    select 1, 'Zz Heldbrand', 'ZZ.HD.' || s, m, m, v, st, 5000000 from (values
      ('DAM1', 'ZZ-HD-DAM', 'ZZ-HD-DAM-WG', 'in_stock'),
      ('RES1', 'ZZ-HD-RES', 'ZZ-HD-RES-WG', 'reserved'),
      ('BOO1', 'ZZ-HD-BOO', 'ZZ-HD-BOO-WG', 'booked_out'),
      ('MIX1', 'ZZ-HD-MIX', 'ZZ-HD-MIX-WG', 'booked_out'), ('MIX2', 'ZZ-HD-MIX', 'ZZ-HD-MIX-YG', 'damaged'), ('MIX3', 'ZZ-HD-MIX', 'ZZ-HD-MIX-YG', 'reserved'),
      ('HALF1', 'ZZ-HD-HALF', 'ZZ-HD-HALF-WG', 'sold'), ('HALF2', 'ZZ-HD-HALF', 'ZZ-HD-HALF-YG', 'reserved'),
      ('STK1', 'ZZ-HD-STK', 'ZZ-HD-STK-WG', 'in_stock'), ('STK2', 'ZZ-HD-STK', 'ZZ-HD-STK-YG', 'damaged'),
      ('TRA1', 'ZZ-HD-TRA', 'ZZ-HD-TRA-WG', 'in_transit'), ('TRA2', 'ZZ-HD-TRA', 'ZZ-HD-TRA-WG', 'damaged'),
      ('ORD1', 'ZZ-HD-ORD', 'ZZ-HD-ORD-WG', 'reserved'),
      ('OUT1', 'ZZ-HD-OUT', 'ZZ-HD-OUT-WG', 'sold'),
      ('NR1', 'ZZ-HD-NR', 'ZZ-HD-NR-WG', 'not_received'),
      ('GONE1', 'ZZ-HD-GONE', 'ZZ-HD-GONE-WG', 'damaged'),
      ('NOVAR', 'ZZ-HD-OUT', null, 'damaged')) x(s, m, v, st);
  update cat_variants set to_order = true, to_order_since = now(), to_order_by = 'Alex' where variant_id = 'ZZ-HD-ORD-WG';
  perform cat_refresh_to_order(array['ZZ-HD-ORD']);

  -- ---- the counts, from the trigger alone
  assert pg_temp.zz_m('ZZ-HD-DAM') = '0/0/0' and (select in_stock and qty_stock = 1 from cat_models where model_id = 'ZZ-HD-DAM'), 'in stock: no held count';
  update ops_pieces set state = 'damaged', state_since = now() where serial = 'ZZ.HD.DAM1';
  assert pg_temp.zz_m('ZZ-HD-DAM') = '1/0/0' and pg_temp.zz_v('ZZ-HD-DAM-WG') = '1/0/0', format('marked damaged: %s', pg_temp.zz_m('ZZ-HD-DAM'));
  assert (select not in_stock and qty_stock = 0 and qty_transit = 0 and avail_rank = 3 and price_min_uzs = 5000000 from cat_models where model_id = 'ZZ-HD-DAM'), 'damaged: not in the stock, the rank as before, the last price stays';
  assert pg_temp.zz_m('ZZ-HD-RES') = '0/1/0' and pg_temp.zz_m('ZZ-HD-BOO') = '0/0/1', 'reserved and booked out, each its own count';
  assert pg_temp.zz_m('ZZ-HD-MIX') = '1/1/1' and pg_temp.zz_v('ZZ-HD-MIX-WG') = '0/0/1' and pg_temp.zz_v('ZZ-HD-MIX-YG') = '1/1/0', 'a design is the sum of its colours';
  assert pg_temp.zz_m('ZZ-HD-STK') = '1/0/0' and (select in_stock and qty_stock = 1 from cat_models where model_id = 'ZZ-HD-STK'), 'one colour in stock, the other damaged';
  assert pg_temp.zz_m('ZZ-HD-NR') = '0/0/0' and pg_temp.zz_m('ZZ-HD-OUT') = '0/0/0', 'sold, not received, or a piece without a colour: nothing held';
  assert (select bool_and(updated_at = v_old) from cat_models where brand = 'Zz Heldbrand') and (select bool_and(updated_at = v_old) from cat_variants where model_id like 'ZZ-HD-%'), 'updated_at untouched by the counts';
  assert (select dirty from cat_facet_revision where singleton), 'the caches are due';

  -- ---- a Catalogue load that knows nothing of the columns: new rows start at 0, held pieces are counted again
  pl := jsonb_build_object('built', 'cat t7',
    'models', (select jsonb_agg(jsonb_build_object('model_id', id, 'article', id, 'brand', 'Zz Heldbrand', 'brand_raw', jsonb_build_array('Zz Heldbrand'), 'category', 'jewellery', 'retail_category', 'ring',
        'model_name', 'Zz Held ring ' || id, 'in_stock', false, 'qty_stock', 0, 'arrival_years', '[]'::jsonb, 'variant_count', 1, 'completeness', 0, 'missing_crucial', '[]'::jsonb, 'has_unconfirmed', false,
        'metal_keys', '[]'::jsonb, 'stone_keys', '[]'::jsonb, 'size_keys', '[]'::jsonb, 'qty_transit', 0))
        from unnest(array['ZZ-HD-DAM', 'ZZ-HD-RES', 'ZZ-HD-BOO', 'ZZ-HD-MIX', 'ZZ-HD-HALF', 'ZZ-HD-STK', 'ZZ-HD-TRA', 'ZZ-HD-ORD', 'ZZ-HD-OUT', 'ZZ-HD-NR', 'ZZ-HD-NEW']) id),
    'variants', (select jsonb_agg(jsonb_build_object('variant_id', v.id, 'model_id', regexp_replace(v.id, '-..$', ''), 'colour_code', right(v.id, 2), 'in_stock', false, 'qty_stock', 0, 'qty_in', 0, 'qty_sold', 0,
        'arrival_years', '[]'::jsonb, 'found_online', false, 'sources', '[]'::jsonb, 'sort_order', case when right(v.id, 2) = 'WG' then 1 else 2 end, 'qty_transit', 0))
        from (select variant_id id from cat_variants where model_id like 'ZZ-HD-%' and model_id <> 'ZZ-HD-GONE' union all select 'ZZ-HD-NEW-WG') v),
    'pieces', '[]'::jsonb, 'attributes', '[]'::jsonb, 'links', '[]'::jsonb, 'expected', '[]'::jsonb);
  perform cat_load(pl, 'cat t7 load');
  assert pg_temp.zz_m('ZZ-HD-NEW') = '0/0/0' and pg_temp.zz_v('ZZ-HD-NEW-WG') = '0/0/0', 'load: a new design starts at 0';
  assert pg_temp.zz_m('ZZ-HD-MIX') = '1/1/1' and pg_temp.zz_m('ZZ-HD-DAM') = '1/0/0', 'load: the held counts stand';
  assert pg_temp.zz_m('ZZ-HD-GONE') = '1/0/0' and (select not hidden from cat_models where model_id = 'ZZ-HD-GONE'), 'load: a design Colibri dropped with a damaged piece stays shown, and counted';

  -- ---- the tags (the load rebuilt them)
  assert pg_temp.zz_tags('ZZ-HD-DAM') = 'held' and pg_temp.zz_tags('ZZ-HD-RES') = 'held' and pg_temp.zz_tags('ZZ-HD-BOO') = 'held' and pg_temp.zz_tags('ZZ-HD-MIX') = 'held', 'nothing but held pieces: held';
  assert pg_temp.zz_tags('ZZ-HD-HALF') = 'held', 'one colour sold, the other reserved: held, not sold out';
  assert (select string_agg(variant_id, ',') from cat_filter_candidates_v2 where model_id = 'ZZ-HD-HALF' and c->'availability' ? 'held') = 'ZZ-HD-HALF-YG', 'the tag sits on the colour that holds the piece';
  assert pg_temp.zz_tags('ZZ-HD-STK') = 'boutique' and pg_temp.zz_tags('ZZ-HD-TRA') = 'transit' and pg_temp.zz_tags('ZZ-HD-ORD') = 'order', 'in stock, on its way or to order comes first';
  assert pg_temp.zz_tags('ZZ-HD-OUT') = 'out' and pg_temp.zz_tags('ZZ-HD-NR') = 'out' and pg_temp.zz_tags('ZZ-HD-NEW') = 'out', 'sold out: really gone';
  assert pg_temp.zz_ids(b || '{"availability":"held"}') = 'ZZ-HD-BOO,ZZ-HD-DAM,ZZ-HD-GONE,ZZ-HD-HALF,ZZ-HD-MIX,ZZ-HD-RES', format('the held list: %s', pg_temp.zz_ids(b || '{"availability":"held"}'));
  assert pg_temp.zz_ids(b || '{"availability":"out"}') = 'ZZ-HD-NEW,ZZ-HD-NR,ZZ-HD-OUT', format('the sold-out list: %s', pg_temp.zz_ids(b || '{"availability":"out"}'));
  select e into r from jsonb_array_elements(pg_temp.zz_req('list', b || '{"availability":"held"}')->'rows') e where e->>'model_id' = 'ZZ-HD-HALF';
  assert r->>'preferred_variant_id' = 'ZZ-HD-HALF-YG' and r->'matched_variant_ids' = '["ZZ-HD-HALF-YG"]', format('held: the colour that is held is the match: %s', r);
  assert r::text !~ 'damaged|reserved|booked|held', format('a list row says no reason: %s', r);

  -- ---- the options: "held" only for a caller that asks, computed and cached answers alike
  assert pg_temp.zz_avail(pg_temp.zz_req('facets', b, '{"held_reasons":true}')) = '{"all":12,"boutique":1,"transit":1,"order":1,"out":3,"held":6}', format('staff: %s', pg_temp.zz_avail(pg_temp.zz_req('facets', b, '{"held_reasons":true}')));
  assert pg_temp.zz_avail(pg_temp.zz_req('facets', b)) = '{"all":12,"boutique":1,"transit":1,"order":1,"out":3}', 'a caller that does not ask sees the five it knows';
  assert pg_temp.zz_avail(pg_temp.zz_req('facets', b, '{"held_reasons":false}')) = pg_temp.zz_avail(pg_temp.zz_req('facets', b)), 'false is no';
  assert (pg_temp.zz_avail(pg_temp.zz_req('facets', b || '{"availability":"held"}'))->>'held')::int = 6, 'the choice made is always listed';
  res := pg_temp.zz_req('facets', '{}', '{"held_reasons":true}');
  assert (select jsonb_agg(g) from jsonb_array_elements(res->'facets') g where g->>'key' <> 'availability') = (select jsonb_agg(g) from cat_facet_revision, jsonb_array_elements(unfiltered_facets) g where singleton and g->>'key' <> 'availability') and (pg_temp.zz_avail(res)->>'held')::int >= 6, 'cached, staff: the cache as it is';
  r := pg_temp.zz_req('facets', '{}');
  assert not pg_temp.zz_avail(r) ? 'held' and pg_temp.zz_avail(r) = pg_temp.zz_avail(res) - 'held' and r->'total' = res->'total', 'cached, not asked: the same without "held"';
  assert (select jsonb_agg(g->'key') from jsonb_array_elements(r->'facets') g) = (select jsonb_agg(g->'key') from jsonb_array_elements(res->'facets') g)
     and (select jsonb_agg(g) from jsonb_array_elements(r->'facets') g where g->>'key' <> 'availability') = (select jsonb_agg(g) from jsonb_array_elements(res->'facets') g where g->>'key' <> 'availability'), 'cached, not asked: every other group untouched, in its order';

  -- ---- a piece comes back, is sold, changes colour, is deleted: the counts and, after the next read, the tags follow
  update ops_pieces set state = 'in_stock', state_since = now() where serial = 'ZZ.HD.DAM1';
  assert pg_temp.zz_m('ZZ-HD-DAM') = '0/0/0' and (select in_stock from cat_models where model_id = 'ZZ-HD-DAM'), 'back in stock';
  update ops_pieces set state = 'sold', state_since = now() where serial = 'ZZ.HD.RES1';
  assert pg_temp.zz_m('ZZ-HD-RES') = '0/0/0', 'a reserved piece is sold';
  update ops_pieces set variant_id = 'ZZ-HD-MIX-YG' where serial = 'ZZ.HD.MIX1';
  assert pg_temp.zz_v('ZZ-HD-MIX-WG') = '0/0/0' and pg_temp.zz_v('ZZ-HD-MIX-YG') = '1/1/1' and pg_temp.zz_m('ZZ-HD-MIX') = '1/1/1', 'moved to the other colour';
  delete from ops_review where piece_id = (select piece_id from ops_pieces where serial = 'ZZ.HD.BOO1');   -- the load's own question about it
  delete from ops_pieces where serial = 'ZZ.HD.BOO1';
  assert pg_temp.zz_m('ZZ-HD-BOO') = '0/0/0', 'a deleted piece holds nothing';
  update cat_variants set to_order = false, to_order_since = null, to_order_by = null where variant_id = 'ZZ-HD-ORD-WG';
  perform cat_refresh_to_order(array['ZZ-HD-ORD']);
  assert cat_refresh_if_dirty(), 'the next read rebuilds';
  assert pg_temp.zz_tags('ZZ-HD-DAM') = 'boutique' and pg_temp.zz_tags('ZZ-HD-RES') = 'out' and pg_temp.zz_tags('ZZ-HD-BOO') = 'out' and pg_temp.zz_tags('ZZ-HD-ORD') = 'held', 'the tags follow; off order with a reserved piece: held';
  -- a hidden design is nowhere, held or not
  update cat_models set hidden = true where model_id = 'ZZ-HD-GONE';
  perform cat_rebuild_facets_v2();
  assert pg_temp.zz_tags('ZZ-HD-GONE') = '' and pg_temp.zz_ids(b || '{"availability":"held"}') = 'ZZ-HD-HALF,ZZ-HD-MIX,ZZ-HD-ORD', format('hidden: not listed: %s', pg_temp.zz_ids(b || '{"availability":"held"}'));
  update cat_models set hidden = false where model_id = 'ZZ-HD-GONE';

  -- ---- a training piece is in its own tables: it never counts
  assert not exists (select 1 from pg_trigger t where not t.tgisinternal and t.tgrelid = 'public.stk_train_pieces'::regclass and t.tgfoid = 'public.cat_stock_changed_trg()'::regprocedure), 'Training does not reach the Catalogue';

  -- ---- a design copied from a held template for a shipment starts with nothing held
  insert into cat_incoming(serial, variant_id, model_id, size, source, shipped_on, clone_from) values ('ZZ.HD.I1', 'ZZ-HD-COPY-WG', 'ZZ-HD-COPY', '17', 'test', current_date - 5, 'ZZ-HD-MIX-YG');
  perform cat_apply_incoming();
  assert pg_temp.zz_m('ZZ-HD-COPY') = '0/0/0' and pg_temp.zz_v('ZZ-HD-COPY-WG') = '0/0/0' and pg_temp.zz_m('ZZ-HD-MIX') = '1/1/1', format('the copy: %s', pg_temp.zz_m('ZZ-HD-COPY'));
end $$;

-- ---- the undo and the step again, in this transaction
create temp table zz_before on commit drop as select model_id, updated_at, in_stock, qty_stock, qty_transit, price_min_uzs, price_max_uzs, size_keys, hidden, avail_rank, ctid as x from cat_models;
create temp table zz_counts on commit drop as select model_id, pg_temp.zz_m(model_id) c from cat_models;
create temp table zz_fns on commit drop as select p.oid::regprocedure::text n, md5(p.prosrc) h, p.proacl::text a from pg_proc p where p.pronamespace = 'public'::regnamespace;
:migration_body
;
do $$
begin
  assert not exists (select 1 from cat_models m join zz_before b using (model_id) where m.ctid <> b.x), 'the step again: no row written';
  assert (select count(*) from pg_proc p join zz_fns z on z.n = p.oid::regprocedure::text and z.h = md5(p.prosrc) and z.a is not distinct from p.proacl::text where p.pronamespace = 'public'::regnamespace) = (select count(*) from zz_fns), 'the step again: the same functions and rights';
end $$;
:rollback_body
;
do $$
begin
  assert not exists (select 1 from information_schema.columns where table_schema = 'public' and column_name in ('qty_damaged', 'qty_reserved', 'qty_booked_out')), 'undo: the columns are gone';
  assert (select count(*) from pg_proc p join zz_fns z on z.n = p.oid::regprocedure::text where p.pronamespace = 'public'::regnamespace and z.h <> md5(p.prosrc)) = 6, 'undo: six texts of before';
  assert (select count(*) from lock_open_objects()) = 0, 'undo: nothing open';
  update ops_pieces set state = 'in_stock' where serial = 'ZZ.HD.HALF2';
  assert (select in_stock from cat_models where model_id = 'ZZ-HD-HALF') and cat_refresh_if_dirty() is not null, 'undo: the Catalogue works as before';
  assert not exists (select 1 from cat_filter_candidates_v2 where c->'availability' ? 'held') and pg_temp.zz_tags('ZZ-HD-MIX') = 'out', 'undo: held is sold out again';
  update ops_pieces set state = 'reserved' where serial = 'ZZ.HD.HALF2';
  update cat_facet_revision set dirty = false where singleton;
end $$;
:rollback_body
;
update cat_facet_revision set dirty = false where singleton;
truncate zz_before;
insert into zz_before select model_id, updated_at, in_stock, qty_stock, qty_transit, price_min_uzs, price_max_uzs, size_keys, hidden, avail_rank, ctid from cat_models;
:migration_body
;
do $$
begin
  assert not exists (select 1 from cat_models m join zz_counts c using (model_id) where pg_temp.zz_m(m.model_id) <> c.c), 'the step on a full database: every count as the trigger had it';
  assert not exists (select 1 from cat_models m join zz_before b using (model_id)
                      where (m.updated_at, m.in_stock, m.qty_stock, m.qty_transit, m.price_min_uzs, m.price_max_uzs, m.size_keys, m.hidden, m.avail_rank)
                            is distinct from (b.updated_at, b.in_stock, b.qty_stock, b.qty_transit, b.price_min_uzs, b.price_max_uzs, b.size_keys, b.hidden, b.avail_rank)), 'the step on a full database: nothing else changed, updated_at neither';
  assert (select dirty from cat_facet_revision where singleton) and cat_refresh_if_dirty() and pg_temp.zz_tags('ZZ-HD-MIX') = 'held', 'the step marks the caches as due; the next read tags the design';
  assert (select count(*) from pg_proc p join zz_fns z on z.n = p.oid::regprocedure::text and z.h = md5(p.prosrc) and z.a is not distinct from p.proacl::text where p.pronamespace = 'public'::regnamespace) = (select count(*) from zz_fns), 'the step after an undo: the same functions and rights';
  assert (select count(*) from lock_open_objects()) = 0, 'nothing open at the end';
end $$;
\set QUIET off
select 'cat_t7 ok' as result;
rollback;

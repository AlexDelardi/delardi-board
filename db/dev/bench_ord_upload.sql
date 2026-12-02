-- Timing of a Stock upload of 500 new to-order rows on a catalogue the size of the boutique's (about 1 300 designs,
-- 1 400 colours, 17 000 attributes, 2 500 overlay rows, 700 pieces). Invented ZZ data, all rolled back. Local
-- throw-away database only.
--   cd /home/claude/delardi-board && db/dev/local_db.sh start >/dev/null 2>&1;
--   (cd /tmp && psql -h /tmp/delardi-pg -p 5544 -U postgres -d postgres -X -f /home/claude/delardi-board/db/dev/bench_ord_upload.sql)
-- Another number of rows (1 to 500): add  -v n=100  before -f.
-- Prints the time of the preview (stk_import(..., false)) and of the load (stk_import(..., true)), each as its own
-- statement, as the API runs them.
\set QUIET on
\if :{?n}
\else
  \set n 500
\endif
begin;
set local client_min_messages = warning;
insert into board_users(name, signin_hash, can_view_stock, can_manage_stock) values ('ZZ Bencher', 'not-a-real-hash-bench', true, true);
insert into cat_expected_keys(category, key, section, crucial, sort_order)
  select 'jewellery', k, 'zz', false, i
    from unnest(array['name_ru', 'name_en', 'model_name', 'collection', 'gender', 'metal', 'fineness', 'metal_weight_g', 'stones',
                      'total_stone_carat', 'certificate', 'subcategory']) with ordinality u(k, i)
  on conflict do nothing;
-- 1 300 designs of 20 brands; the first 100 have two colours (1 400 colours); 12 attributes a colour (16 800)
insert into cat_models(model_id, article, brand, category, retail_category, in_stock, model_name, collection)
  select 'ZZ-BC-' || lpad(i::text, 4, '0'), 'ZZ-BC-' || lpad(i::text, 4, '0'), 'Zz Bench ' || (i % 20), 'jewellery', 'ring', false,
         'Zz bench ring ' || i, 'Zz Bench coll ' || (i % 30)
    from generate_series(1, 1300) i;
insert into cat_variants(variant_id, model_id, colour_code, in_stock, sort_order)
  select 'ZZ-BC-' || lpad(i::text, 4, '0') || '-WG', 'ZZ-BC-' || lpad(i::text, 4, '0'), 'WG', false, 1 from generate_series(1, 1300) i
  union all
  select 'ZZ-BC-' || lpad(i::text, 4, '0') || '-YG', 'ZZ-BC-' || lpad(i::text, 4, '0'), 'YG', false, 2 from generate_series(1, 100) i;
insert into cat_attributes(variant_id, key, value, flag)
  select v.variant_id, k, 'zz ' || k, 'confirmed'
    from cat_variants v cross join unnest(array['metal', 'fineness', 'metal_weight_g', 'stones', 'total_stone_carat', 'certificate',
                                                'zz_a', 'zz_b', 'zz_c', 'zz_d', 'zz_e', 'zz_f']) k
   where v.model_id like 'ZZ-BC-%';
-- 2 500 overlay rows (the floor's corrections): one on every colour's zz_a, a new key zz_g on 1 000 colours, and the
-- English name of 100 designs' first colour
insert into cat_overlay(variant_id, key, value, source, flag)
  select v.variant_id, 'zz_a', 'zz corrected a', 'floor edit, p.1', 'confirmed' from cat_variants v where v.model_id like 'ZZ-BC-%'
  union all
  select 'ZZ-BC-' || lpad(i::text, 4, '0') || '-WG', 'zz_g', 'zz added g', 'floor edit', 'unconfirmed' from generate_series(1, 1000) i
  union all
  select 'ZZ-BC-' || lpad(i::text, 4, '0') || '-WG', 'name_en', 'Zz bench ring en ' || i, 'floor edit', 'confirmed' from generate_series(1, 100) i;
-- 700 pieces in stock
insert into ops_pieces(store_id, brand, serial, article, model_id, variant_id, state, price_uzs)
  select 1, 'Zz Bench ' || (i % 20), 'ZZ.BC.' || lpad(i::text, 5, '0'), 'ZZ-BC-' || lpad(i::text, 4, '0'), 'ZZ-BC-' || lpad(i::text, 4, '0'),
         'ZZ-BC-' || lpad(i::text, 4, '0') || '-WG', 'in_stock', 1000000 + i
    from generate_series(1, 700) i;
-- the planner's statistics, as a live database has them (the rows above are new in this transaction)
analyze cat_models; analyze cat_variants; analyze cat_attributes; analyze ops_pieces; analyze cat_overlay; analyze cat_article_alias;
-- the corrections applied, as every Catalogue load leaves them
select cat_apply_overlay();
select cat_rebuild_search(); select cat_rebuild_facets(); select cat_rebuild_facets_v2_safe();
select (select count(*) from cat_models) designs, (select count(*) from cat_variants) colours,
       (select count(*) from cat_attributes) attributes, (select count(*) from ops_pieces) pieces;

-- the file: 500 to-order rows of designs the Catalogue does not have (known brands), with their details
create temp table _bench_file as
select jsonb_build_object('file_name', 'zz bench.xlsx', 'rows', jsonb_agg(jsonb_build_object('row', i + 1,
         'colibri', jsonb_build_object('Бренд', 'Zz Bench ' || (i % 20), 'Артикул', 'ZZ-BN-' || lpad(i::text, 4, '0'), 'Код цвета', 'YG',
                                       'Цена продажи, долл', (500 + i)::text, 'Размер', '50-60',
                                       'Наименование товара (рус)', 'Zz кольцо ' || i, 'Пол', 'Женский'),
         'extra', jsonb_build_object('status', 'Под заказ', 'category', 'Кольцо', 'model_name', 'Zz bench new ' || i,
                                     'collection', 'Zz Bench coll ' || (i % 30), 'metal', 'Zz gold', 'stones', 'Zz diamonds'))
         order by i)) f
  from generate_series(1, :n) i;

\set QUIET off
\timing on
-- preview
select (r->'summary')::text preview_summary from (select stk_import(f, 'ZZ Bencher', false) r from _bench_file) x;
-- load
select (r->'summary')::text load_summary from (select stk_import(f, 'ZZ Bencher', true) r from _bench_file) x;
\timing off
select count(*) marked_designs from cat_models where to_order;
rollback;

-- To order, task 6b: the upload's apply is fast, with the same results (20261207_ord_5_upload_speed.sql).
--   1. cat_apply_overlay(models): the whole apply's result for those designs, nothing else touched; the no-argument
--      form is the whole one.
--   2. cat_rebuild_facets: one statement for all designs gives exactly what the old loop over designs gave (the old loop
--      is copied here as a reference).
--   3. One call looks up a brand's collection in the Catalogue once per spelling written; the lookup table lives only
--      while pass 1 runs.
--   4. The to-order marks set after pass 2 are as row by row (two rows that name one colour: the later one's price).
-- Invented fixtures (brands "Zz Speed…", references ZZ-SP-*, user "ZZ Speeder"). Rolled back.
begin;
-- the old v1 facet rebuild (20261207_ord_3b_review_fixes.sql), a loop over the designs: the reference for block 2
create function pg_temp.zz_old_facets(p_models text[]) returns void language plpgsql as $f$
declare
  metals text[][] := array[
    ['white_gold',  '(white|белое)\s*(gold|золото)|\mwg\M'],
    ['yellow_gold', '(yellow|жёлтое|желтое)\s*(gold|золото)|\myg\M'],
    ['rose_gold',   '(rose|red|pink|розовое|красное)\s*(gold|золото)|\m(pg|rg)\M|5n|4n'],
    ['platinum',    'platinum|платин'],
    ['silver',      'silver|серебр|\m925\M'],
    ['steel',       'steel|сталь'],
    ['titanium',    'titan|титан'],
    ['ceramic',     'ceramic|керамик'],
    ['carbon',      'carbon|карбон'],
    ['aluminium',   'alumin|алюмин'],
    ['rubber',      'rubber|каучук'],
    ['leather',     'leather|calf|alligator|кожа'],
    ['gold',        'gold|золот']];
  stones text[][] := array[
    ['diamond',     'diamond|бриллиант|алмаз'],
    ['lab_diamond', 'lab-grown|lab grown|лаборатор'],
    ['sapphire',    'sapphire|сапфир'],
    ['emerald',     'emerald|изумруд'],
    ['ruby',        'ruby|rubies|рубин'],
    ['rubellite',   'rubellite|рубел'],
    ['tsavorite',   'tsavorite|цаворит'],
    ['tanzanite',   'tanzanite|танзанит'],
    ['topaz',       'topaz|топаз'],
    ['amethyst',    'amethyst|аметист'],
    ['pearl',       '(?<!mother.of.)pearl|жемчуг'],
    ['mother_of_pearl', 'mother.of.pearl|перламутр|abalone'],
    ['opal',        '\mopal(?!escent)|опал(?!есц)'],
    ['turquoise',   'turquoise|бирюз'],
    ['malachite',   'malachite|малахит'],
    ['lapis',       'lapis|лазурит'],
    ['onyx',        'onyx|оникс'],
    ['agate',       'agate|агат'],
    ['crystal',     'crystal|кристал|opalescent|опалесц']];
  r record; txt text; mtxt text; mk text[]; sk text[]; i int;
begin
  for r in select m.model_id, m.material, m.category from public.cat_models m where p_models is null or m.model_id = any(p_models) loop
    select lower(coalesce(string_agg(a.value, ' | '), '')) into txt
      from public.cat_attributes a join public.cat_variants v using (variant_id)
      where v.model_id = r.model_id and a.key in ('metal','metal_colour','fineness','case_material','bezel_material');
    select lower(coalesce(string_agg(coalesce(v.material,'') || ' ' || coalesce(v.colour_code,''), ' | '), '')) into mtxt
      from public.cat_variants v where v.model_id = r.model_id;
    txt := txt || ' | ' || lower(coalesce(r.material, '')) || ' | ' || mtxt;
    mk := '{}';
    for i in 1 .. array_length(metals, 1) loop
      if txt ~ metals[i][2] then mk := mk || metals[i][1]; end if;
    end loop;
    if mk && array['white_gold','yellow_gold','rose_gold'] then mk := array_remove(mk, 'gold'); end if;
    if r.category = 'watch' then mk := array_remove(array_remove(mk, 'leather'), 'rubber'); end if;
    select lower(coalesce(string_agg(a.value, ' | '), '')) into txt
      from public.cat_attributes a join public.cat_variants v using (variant_id)
      where v.model_id = r.model_id and a.key in ('stones','centre_stone_type','gem_set','natural_or_lab');
    sk := '{}';
    for i in 1 .. array_length(stones, 1) loop
      if txt ~ stones[i][2] then sk := sk || stones[i][1]; end if;
    end loop;
    update public.cat_models set metal_keys = mk, stone_keys = sk,
      movement = (select lower(a.value) from public.cat_attributes a join public.cat_variants v using (variant_id)
                  where v.model_id = r.model_id and a.key = 'movement_type' and lower(a.value) in ('automatic','quartz','manual') limit 1),
      case_mm = (select a.value_num from public.cat_attributes a join public.cat_variants v using (variant_id)
                 where v.model_id = r.model_id and a.key = 'case_diameter_mm' and a.value_num between 10 and 70 limit 1)
    where model_id = r.model_id;
  end loop;
  update public.cat_models set size_keys = '{}' where size_keys <> '{}' and (p_models is null or model_id = any(p_models));
  update public.cat_models m set size_keys = s.sizes
    from (select v.model_id, array_agg(distinct btrim(p.size) order by btrim(p.size)) as sizes
          from public.cat_live_pieces p join public.cat_variants v using (variant_id)
          where p.size is not null and btrim(p.size) <> ''
          group by v.model_id) s
   where s.model_id = m.model_id and (p_models is null or m.model_id = any(p_models));
end $f$;

do $$
declare res jsonb; f jsonb; v_whole text; v_scoped text; v_ref text; v_new text; ids text[]; n0 bigint; n1 bigint;
  -- the overlay's results on the fixture's designs, as one text
  q_state constant text := $q$
    select concat_ws(' ~ ',
      (select string_agg(concat_ws('|', m.model_id, m.name_en, m.name_ru, m.model_name, m.collection, m.subcategory, m.completeness,
                                   m.missing_crucial::text, m.has_unconfirmed), ' ; ' order by m.model_id) from cat_models m where m.model_id like 'ZZ-SP-%'),
      (select string_agg(concat_ws('|', a.variant_id, a.key, a.value, a.value_num, a.flag, a.import_run), ' ; ' order by a.variant_id, a.key)
         from cat_attributes a where a.variant_id like 'ZZ-SP-%'),
      (select string_agg(concat_ws('|', v.variant_id, v.sources::text), ' ; ' order by v.variant_id) from cat_variants v where v.variant_id like 'ZZ-SP-%'))$q$;
  q_facets constant text := $q$
    select string_agg(concat_ws('|', m.model_id, m.metal_keys::text, m.stone_keys::text, m.movement, m.case_mm, m.size_keys::text), ' ; ' order by m.model_id)
      from cat_models m where m.model_id like 'ZZ-SPF-%'$q$;
  metal_words constant text[] := array['white gold', 'белое золото', 'yellow gold', 'жёлтое золото', 'rose gold', 'красное золото', 'platinum', 'платина',
    'silver 925', 'серебро', 'steel', 'сталь', 'titanium', 'титан', 'ceramic', 'керамика', 'carbon', 'карбон', 'aluminium', 'rubber', 'каучук',
    'leather', 'calf', 'alligator', 'кожа', 'gold', 'золото', 'pink gold', '18k 5n', 'zz plain', 'white  gold', 'yellow|gold'];
  stone_words constant text[] := array['diamonds', 'бриллианты', 'алмаз', 'lab-grown diamond', 'lab grown', 'лабораторный', 'sapphire', 'сапфир',
    'emerald', 'изумруд', 'ruby', 'rubies', 'рубин', 'rubellite', 'рубеллит', 'tsavorite', 'цаворит', 'tanzanite', 'танзанит', 'topaz', 'топаз',
    'amethyst', 'аметист', 'pearl', 'жемчуг', 'mother of pearl', 'mother-of-pearl', 'перламутр', 'abalone', 'opal', 'opalescent', 'опал',
    'опалесцентный', 'turquoise', 'бирюза', 'malachite', 'малахит', 'lapis', 'лазурит', 'onyx', 'оникс', 'agate', 'агат', 'crystal', 'кристалл', 'zz none'];
begin
  insert into board_users(name, signin_hash, can_view_stock, can_manage_stock) values ('ZZ Speeder', 'not-a-real-hash-ord-t5', true, true);
  insert into cat_expected_keys(category, key, section, crucial, sort_order)
    select 'jewellery', k, 'zz', k in ('metal', 'zz_sp_crucial'), i
      from unnest(array['name_ru', 'name_en', 'model_name', 'collection', 'gender', 'metal', 'stones', 'subcategory', 'zz_sp_crucial']) with ordinality u(k, i)
  on conflict do nothing;

  -- 1. cat_apply_overlay(models)
  insert into cat_models(model_id, article, brand, category, retail_category, in_stock, model_name, collection, completeness)
    values ('ZZ-SP-A', 'ZZ-SP-A', 'Zz Speedbrand', 'jewellery', 'ring', false, 'Zz A', null, 10),
           ('ZZ-SP-B', 'ZZ-SP-B', 'Zz Speedbrand', 'jewellery', 'ring', false, 'Zz B', 'Zz coll', 20),
           ('ZZ-SP-C', 'ZZ-SP-C', 'Zz Speedbrand', 'jewellery', 'ring', false, null, null, 30);
  insert into cat_variants(variant_id, model_id, colour_code, in_stock, sort_order, sources)
    values ('ZZ-SP-A-WG', 'ZZ-SP-A', 'WG', false, 1, '{colibri}'), ('ZZ-SP-A-YG', 'ZZ-SP-A', 'YG', false, 2, '{}'),
           ('ZZ-SP-B-WG', 'ZZ-SP-B', 'WG', false, 1, '{colibri}'), ('ZZ-SP-C-WG', 'ZZ-SP-C', 'WG', false, 1, '{brand}'),
           ('ZZ-SP-C-YG', 'ZZ-SP-C', 'YG', false, 2, '{colibri}');
  insert into cat_attributes(variant_id, key, value, flag)
    values ('ZZ-SP-A-WG', 'metal', 'Zz white gold', 'confirmed'), ('ZZ-SP-A-WG', 'stones', 'Zz old stones', 'colibri_only'),
           ('ZZ-SP-B-WG', 'metal', 'Zz yellow gold', 'confirmed'), ('ZZ-SP-C-WG', 'metal', 'Zz old metal', 'conflict');
  -- corrections already applied (a Catalogue load applies every correction at its end)
  insert into cat_overlay(variant_id, key, value, source, flag)
    values ('ZZ-SP-A-WG', 'stones', 'Zz diamonds', 'floor edit', 'confirmed'), ('ZZ-SP-B-WG', 'name_en', 'Zz B ring', 'zz catalogue, p.12', 'unconfirmed');
  drop table if exists pg_temp._ov_new;
  perform set_config('cat.skip_v2', 'on', true);
  perform cat_apply_overlay();
  -- this upload's corrections, on two colours of C (names, crucial keys, flags, a number) and one of A
  insert into cat_overlay(variant_id, key, value, value_num, source, flag)
    values ('ZZ-SP-C-WG', 'metal', 'Zz rose gold', null, 'upload', 'unconfirmed'), ('ZZ-SP-C-WG', 'name_en', 'Zz C ring', null, 'upload', 'unconfirmed'),
           ('ZZ-SP-C-YG', 'collection', 'Zz C coll', null, 'zz brand book, p.3', 'confirmed'), ('ZZ-SP-C-YG', 'zz_sp_crucial', 'Zz yes', null, 'upload', 'confirmed'),
           ('ZZ-SP-C-YG', 'zz_sp_other', '3.5', 3.5, 'upload', 'unconfirmed'), ('ZZ-SP-A-YG', 'model_name', 'Zz A new name', null, 'upload', 'unconfirmed');
  -- the whole apply's result, then undone
  begin
    drop table if exists pg_temp._ov_new;
    perform cat_apply_overlay();
    execute q_state into v_whole;
    raise exception 'zz undo';
  exception when raise_exception then null;
  end;
  assert v_whole like '%ZZ-SP-C|Zz C ring%' and v_whole like '%ZZ-SP-C-YG|zz_sp_crucial|Zz yes%', format('1: the whole apply wrote the new rows: %s', v_whole);
  drop table if exists pg_temp._ov_new;
  assert cat_apply_overlay(array['ZZ-SP-A', 'ZZ-SP-C']) = 7, 'scoped: the overlay rows of A and C are written';
  execute q_state into v_scoped;
  assert v_scoped = v_whole, format('1: the scoped apply gives the whole one''s result: %s <> %s', v_scoped, v_whole);
  -- a design outside the scope is not touched (its stale attribute stays)
  update cat_attributes set value = 'zz stale' where variant_id = 'ZZ-SP-B-WG' and key = 'metal';
  insert into cat_overlay(variant_id, key, value, source, flag) values ('ZZ-SP-B-WG', 'metal', 'Zz B corrected', 'upload', 'unconfirmed');
  drop table if exists pg_temp._ov_new;
  perform cat_apply_overlay(array['ZZ-SP-A']);
  assert (select value from cat_attributes where variant_id = 'ZZ-SP-B-WG' and key = 'metal') = 'zz stale', '1: outside the scope: untouched';
  drop table if exists pg_temp._ov_new;
  perform cat_apply_overlay();
  assert (select value from cat_attributes where variant_id = 'ZZ-SP-B-WG' and key = 'metal') = 'Zz B corrected', '1: the no-argument form applies every row';
  assert position('cat_apply_overlay(null::text[])' in pg_get_functiondef('public.cat_apply_overlay()'::regprocedure)) > 0,
         '1: the no-argument form is the scoped one with null';
  assert not has_function_privilege('anon', 'public.cat_apply_overlay(text[])', 'execute')
     and not has_function_privilege('authenticated', 'public.cat_apply_overlay(text[])', 'execute'), '1: the scoped form is closed';
  perform set_config('cat.skip_v2', 'off', true);

  -- 2. cat_rebuild_facets: the same keys as the old loop, whole and scoped. Designs whose texts carry every metal and stone
  --    word (several on one design, some on a second colour, the colour code, the design's material), watches, numbers
  insert into cat_models(model_id, article, brand, category, retail_category, in_stock, model_name, material)
    select 'ZZ-SPF-' || lpad(i::text, 3, '0'), 'ZZ-SPF-' || i, 'Zz Speedfacet', case when i % 5 = 0 then 'watch' else 'jewellery' end,
           case when i % 5 = 0 then 'watch' else 'ring' end, false, 'Zz F' || i, case when i % 7 = 0 then 'Zz ' || metal_words[1 + i % 32] end
      from generate_series(1, 60) i;
  insert into cat_variants(variant_id, model_id, colour_code, material, in_stock, sort_order)
    select 'ZZ-SPF-' || lpad(i::text, 3, '0') || '-A', 'ZZ-SPF-' || lpad(i::text, 3, '0'), (array['WG', 'YG', 'RG', 'PG', null, 'ZZ'])[1 + i % 6],
           case when i % 4 = 0 then metal_words[1 + (i * 3) % 32] end, false, 1
      from generate_series(1, 60) i
    union all
    select 'ZZ-SPF-' || lpad(i::text, 3, '0') || '-B', 'ZZ-SPF-' || lpad(i::text, 3, '0'), 'YG', null, false, 2 from generate_series(1, 60, 3) i;
  insert into cat_attributes(variant_id, key, value, value_num, flag)
    select 'ZZ-SPF-' || lpad(i::text, 3, '0') || '-A', 'metal', metal_words[1 + i % 32] || ' / ' || metal_words[1 + (i * 7) % 32], null::numeric, 'confirmed' from generate_series(1, 60) i
    union all
    select 'ZZ-SPF-' || lpad(i::text, 3, '0') || '-A', 'stones', stone_words[1 + i % 46] || ', ' || stone_words[1 + (i * 5) % 46], null, 'confirmed' from generate_series(1, 60) i
    union all
    select 'ZZ-SPF-' || lpad(i::text, 3, '0') || '-B', 'gem_set', stone_words[1 + (i * 11) % 46], null, 'confirmed' from generate_series(1, 60, 3) i
    union all
    select 'ZZ-SPF-' || lpad(i::text, 3, '0') || '-B', 'case_material', metal_words[1 + (i * 13) % 32], null, 'confirmed' from generate_series(1, 60, 3) i
    union all
    select 'ZZ-SPF-' || lpad(i::text, 3, '0') || '-A', 'movement_type', (array['Automatic', 'quartz', 'zz other'])[1 + i % 3], null, 'confirmed'
      from generate_series(5, 60, 5) i
    union all
    select 'ZZ-SPF-' || lpad(i::text, 3, '0') || '-A', 'case_diameter_mm', (5 + i)::text, 5 + i, 'confirmed' from generate_series(5, 60, 5) i;
  insert into ops_pieces(store_id, brand, serial, article, model_id, variant_id, state, size, price_uzs)
    select 1, 'Zz Speedfacet', 'ZZ.SPF.' || i, 'ZZ-SPF-' || i, 'ZZ-SPF-' || lpad(i::text, 3, '0'), 'ZZ-SPF-' || lpad(i::text, 3, '0') || '-A', 'in_stock',
           (array['16', ' 17 ', null, ''])[1 + i % 4], 1000 from generate_series(1, 20) i;
  ids := array(select model_id from cat_models where model_id like 'ZZ-SPF-%');
  perform pg_temp.zz_old_facets(ids);
  execute q_facets into v_ref;
  assert v_ref like '%{white_gold%' and v_ref like '%mother_of_pearl%' and v_ref like '%lab_diamond%' and v_ref like '%automatic%',
         format('2: the fixture reaches the keys: %s', v_ref);
  update cat_models set metal_keys = '{zz}', stone_keys = '{zz}', movement = 'zz', case_mm = 1, size_keys = '{zz}' where model_id like 'ZZ-SPF-%';
  perform cat_rebuild_facets();
  execute q_facets into v_new;
  assert v_new = v_ref, format('2: the whole rebuild gives what the loop gave: %s <> %s', v_new, v_ref);
  update cat_models set metal_keys = '{zz}', stone_keys = '{zz}', movement = 'zz', case_mm = 1, size_keys = '{zz}' where model_id like 'ZZ-SPF-%';
  perform cat_rebuild_facets(ids[1:30]);
  perform pg_temp.zz_old_facets(ids[31:60]);
  execute q_facets into v_new;
  assert v_new = v_ref, format('2: the scoped rebuild gives what the loop gave: %s <> %s', v_new, v_ref);
  update cat_models set metal_keys = '{zz}' where model_id = ids[40];
  perform cat_rebuild_facets(ids[1:30]);
  assert (select metal_keys = '{zz}' from cat_models where model_id = ids[40]), '2: outside the scope: untouched';

  -- 3. A brand's collection is looked up in the Catalogue once per spelling in a call (pass 1); pass 2 does not use it
  insert into cat_models(model_id, article, brand, category, retail_category, in_stock, model_name, collection)
    values ('ZZ-SP-K1', 'ZZ-SP-K1', 'Zz Speedcoll', 'jewellery', 'ring', false, 'Zz K1', 'Zz Kept coll');
  insert into cat_variants(variant_id, model_id, colour_code, in_stock, sort_order) values ('ZZ-SP-K1-WG', 'ZZ-SP-K1', 'WG', false, 1);
  f := jsonb_build_object('file_name', 'zz speed.xlsx', 'rows', (select jsonb_agg(jsonb_build_object('row', i + 1,
         'colibri', jsonb_build_object('Бренд', 'Zz Speedcoll', 'Артикул', 'ZZ-SP-N' || i, 'Код цвета', 'WG'),
         'extra', jsonb_build_object('status', 'Под заказ', 'category', 'Кольцо',
                                     'collection', (array['zz kept COLL', 'Zz Kept coll', 'zz kept COLL', 'Zz Newcoll', 'ZZ NEWCOLL', 'zz newcoll'])[i])) order by i)
       from generate_series(1, 6) i));
  set local track_functions = 'all';
  n0 := coalesce((select calls from pg_stat_xact_user_functions where funcname = 'stk_collection_in_catalogue'), 0);
  res := stk_import(f, 'ZZ Speeder', false);
  n1 := coalesce((select calls from pg_stat_xact_user_functions where funcname = 'stk_collection_in_catalogue'), 0);
  assert (res->'summary'->>'to_order')::int = 6, format('3: preview %s', res->'summary');
  assert n1 - n0 = 5, format('3: one Catalogue lookup per spelling written (5 spellings, 6 rows): %s', n1 - n0);
  assert to_regclass('pg_temp._stk_pass1_memo') is null, '3: the lookups are gone after the preview';
  res := stk_import(f, 'ZZ Speeder', true);
  n0 := coalesce((select calls from pg_stat_xact_user_functions where funcname = 'stk_collection_in_catalogue'), 0);
  assert n0 - n1 = 5, format('3: the apply looks up each spelling once too: %s', n0 - n1);
  assert to_regclass('pg_temp._stk_pass1_memo') is null, '3: the lookups are gone after the apply';
  assert (select jsonb_object_agg(model_id, collection) from cat_models where brand = 'Zz Speedcoll')
         = '{"ZZ-SP-K1":"Zz Kept coll","ZZ-SP-N1":"Zz Kept coll","ZZ-SP-N2":"Zz Kept coll","ZZ-SP-N3":"Zz Kept coll","ZZ-SP-N4":"Zz Newcoll","ZZ-SP-N5":"Zz Newcoll","ZZ-SP-N6":"Zz Newcoll"}'::jsonb,
         format('3: collections: %s', (select jsonb_object_agg(model_id, collection) from cat_models where brand = 'Zz Speedcoll'));

  -- 4. Two rows of one file that name one colour under different keys (colour codes "Y G" and "Y-G" make the same
  --    colour id): the later row's price and sizes, marked since now, as row by row
  res := stk_import(jsonb_build_object('file_name', 'zz speed2.xlsx', 'rows', jsonb_build_array(
    jsonb_build_object('row', 2, 'colibri', '{"Бренд":"Zz Speedmark","Артикул":"ZZ-SP-M1","Код цвета":"Y G","Цена продажи, долл":"100","Размер":"15"}'::jsonb,
                       'extra', '{"status":"Под заказ","category":"Кольцо"}'::jsonb),
    jsonb_build_object('row', 3, 'colibri', '{"Бренд":"Zz Speedmark","Артикул":"ZZ-SP-M1","Код цвета":"Y-G","Цена продажи, долл":"200","Размер":"16"}'::jsonb,
                       'extra', '{"status":"Под заказ","category":"Кольцо"}'::jsonb))), 'ZZ Speeder', true);
  assert (res->'summary'->>'to_order')::int = 2 and (res->'summary'->>'error')::int = 0, format('4: apply %s', res->'summary');
  assert (select count(*) = 1 and bool_and(to_order) and min(order_sizes) = '16' and min(order_price_uzs) = round(200 * (select usd_shelf_rate from pos_settings where id = 1))
                 and min(to_order_since) = now() and min(to_order_by) = 'ZZ Speeder'
            from cat_variants where model_id = 'ZZ-SP-M1'),
         format('4: one colour, the later row''s price and sizes: %s', (select jsonb_agg(to_jsonb(v)) from cat_variants v where model_id = 'ZZ-SP-M1'));
  assert (select to_order and order_price_min_uzs = round(200 * (select usd_shelf_rate from pos_settings where id = 1)) from cat_models where model_id = 'ZZ-SP-M1'),
         '4: the design is to order at that price';
end $$;
select 'ord_t5_upload_speed ok' as result;
rollback;

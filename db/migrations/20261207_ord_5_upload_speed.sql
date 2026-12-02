-- To order, task 6b: a to-order upload loads well inside the API's 8-second statement limit. Nothing an upload, a
-- Catalogue load or a correction gives changes; only the work done to get it.
--   1. cat_apply_overlay(models): the overlay apply for some designs only (their colours' corrections written to
--      cat_attributes, their mirrored names, sources, completeness, crucial gaps and unconfirmed marks), null: every
--      design. The no-argument form, which cat_load and the other writers call, is now the scoped one with null, so
--      there is one text. stk_import's apply runs it for the designs its rows filled (it applied every correction of
--      the Catalogue, about 2 500 rows on production, on every upload; every other correction is applied already: each
--      writer applies its own, and every Catalogue load applies all of them at its end). Its last statement writes a
--      design's unconfirmed mark only where it changes (the statement before it has just set most of them).
--   2. cat_rebuild_facets(models): one statement for all the designs instead of a loop over them. Each metal and stone
--      pattern is tried on every design's text in turn: tried design by design, the 32 patterns plus the others in use
--      overflowed the server's cache of compiled regular expressions (32), so every pattern was compiled again for
--      every design (about 1 ms a design). Same texts, same patterns, same order of keys, same rules after.
--   3. A brand's spelling and a collection's spelling are looked up in the Catalogue once per call (pass 1 changes
--      nothing there): stk_import keeps them in a scratch table that exists only while its pass 1 runs (preview, and the
--      first pass of an apply); stk_new_design and stk_brand_collection use it then, and look up as before otherwise.
--      stk_collection_in_catalogue is that lookup (the Catalogue's part of stk_brand_collection, unchanged). The
--      designs this call created carry their collection already folded, so the file's own spellings are matched
--      without folding them all again for every row.
--   4. stk_import: each row's status and order key are found once (the pre-pass) and reused by pass 1 and pass 2; the
--      rows' answers are collected in an array and made one JSON array at the end (it was copied whole for every row);
--      the to-order marks are set in one statement after pass 2 (nothing in pass 2 reads them; a colour two rows name:
--      the later row's price and sizes, as row by row). After pass 2 the marks are refreshed before the counts
--      (cat_refresh_to_order, then cat_refresh_stock): each sets the rank and the hidden flag from the other's columns,
--      so the end is the same, and a new design is no longer hidden by the first and shown again by the second.
--   5. stk_fill_card reads the row's cells into variables before its insert (a helper called inside a statement is
--      planned again on every run of that statement; as a plain assignment it is not).
--   6. ops_pieces(variant_id) is indexed: the stock refresh (cat_refresh_stock) and the search text (cat_rebuild_search)
--      read a design's pieces through its colours, which was a scan of every piece for every design.
--      cat_rebuild_search(models), a SQL function, finds the designs in scope by their key (it compared every design with
--      the whole list, one by one).
--   The 500-row cap stays.

create index if not exists ops_pieces_variant on public.ops_pieces (variant_id);

-- 1. cat_apply_overlay(models), made from the function's own text (as cat_rebuild_search(models) was in ord_3b)
do $do$
declare d text; n text;
begin
  d := pg_get_functiondef('public.cat_apply_overlay()'::regprocedure);
  n := replace(d, 'FUNCTION public.cat_apply_overlay()', 'FUNCTION public.cat_apply_overlay(p_models text[])');
  n := replace(n, 'declare n integer; r record; added int;',
                  'declare n integer; r record; added int;
  -- the colours of the designs in scope (null: every colour)
  v_vars text[] := case when p_models is not null then array(select cv.variant_id from cat_variants cv where cv.model_id = any(p_models)) end;');
  n := replace(n, '    join cat_expected_keys e on e.category = m.category and e.key = o.key
    group by v.model_id;', '    join cat_expected_keys e on e.category = m.category and e.key = o.key
    where p_models is null or v.model_id = any(p_models)
    group by v.model_id;');
  n := replace(n, 'delete from cat_attributes a using cat_overlay o where a.variant_id = o.variant_id and a.key = o.key;',
                  'delete from cat_attributes a using cat_overlay o where a.variant_id = o.variant_id and a.key = o.key
    and (v_vars is null or o.variant_id = any(v_vars));');
  n := replace(n, '    from cat_overlay o join cat_variants v using (variant_id);', '    from cat_overlay o join cat_variants v using (variant_id)
    where p_models is null or v.model_id = any(p_models);');
  n := replace(n, '  where m.model_id in (select v.model_id from cat_overlay o join cat_variants v using (variant_id));',
                  '  where m.model_id in (select v.model_id from cat_overlay o join cat_variants v using (variant_id))
    and (p_models is null or m.model_id = any(p_models));');
  n := replace(n, '  where v.variant_id in (select variant_id from cat_overlay);',
                  '  where v.variant_id in (select variant_id from cat_overlay) and (v_vars is null or v.variant_id = any(v_vars));');
  -- the unconfirmed marks: written only where they change (the update above has just set them for most of these designs)
  n := replace(n, '  update cat_models m set has_unconfirmed = exists (select 1 from cat_attributes a join cat_variants v using (variant_id)
      where v.model_id = m.model_id and a.flag = ''unconfirmed'')
  where m.model_id in (select v.model_id from cat_overlay o join cat_variants v using (variant_id))
    and (p_models is null or m.model_id = any(p_models));',
  '  update cat_models m set has_unconfirmed = x.h
    from (select m2.model_id, exists (select 1 from cat_attributes a join cat_variants v using (variant_id)
                                       where v.model_id = m2.model_id and a.flag = ''unconfirmed'') h
            from cat_models m2
           where m2.model_id in (select v.model_id from cat_overlay o join cat_variants v using (variant_id))
             and (p_models is null or m2.model_id = any(p_models))) x
  where m.model_id = x.model_id and m.has_unconfirmed is distinct from x.h;');
  if position('cat_apply_overlay(p_models text[])' in n) = 0
     or position('where m.model_id = x.model_id and m.has_unconfirmed is distinct from x.h;' in n) = 0
     or position('v_vars text[] := case when p_models is not null' in n) = 0
     or position(E'where p_models is null or v.model_id = any(p_models)\n    group by v.model_id;' in n) = 0
     or position(E'and a.key = o.key\n    and (v_vars is null or o.variant_id = any(v_vars));' in n) = 0
     or position(E'join cat_variants v using (variant_id)\n    where p_models is null or v.model_id = any(p_models);' in n) = 0
     or regexp_count(n, 'and \(p_models is null or m\.model_id = any\(p_models\)\);') <> 1
     or position('in (select variant_id from cat_overlay) and (v_vars is null or v.variant_id = any(v_vars));' in n) = 0
     or regexp_count(n, 'cat_overlay') <> regexp_count(d, 'cat_overlay') then
    raise exception 'ord_5: cat_apply_overlay(models) not made as expected';
  end if;
  execute n;
end $do$;
revoke execute on function public.cat_apply_overlay(text[]) from public, anon, authenticated;
create or replace function public.cat_apply_overlay() returns integer
language sql security definer set search_path = public as $$ select public.cat_apply_overlay(null::text[]); $$;

-- 2. cat_rebuild_facets(models): one statement (ord_3b's text otherwise: the same texts, patterns and rules)
CREATE OR REPLACE FUNCTION public.cat_rebuild_facets(p_models text[])
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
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
begin
  -- each design's two texts: its metal words (attributes, the design's material, its colours' materials and codes) and
  -- its stone words, as the loop built them
  with t as materialized (
    select m.model_id, m.category,
           lower(coalesce((select string_agg(a.value, ' | ') from cat_attributes a join cat_variants v using (variant_id)
                            where v.model_id = m.model_id and a.key in ('metal','metal_colour','fineness','case_material','bezel_material')), ''))
             || ' | ' || lower(coalesce(m.material, '')) || ' | '
             || lower(coalesce((select string_agg(coalesce(v.material,'') || ' ' || coalesce(v.colour_code,''), ' | ')
                                  from cat_variants v where v.model_id = m.model_id), '')) mtxt,
           lower(coalesce((select string_agg(a.value, ' | ') from cat_attributes a join cat_variants v using (variant_id)
                            where v.model_id = m.model_id and a.key in ('stones','centre_stone_type','gem_set','natural_or_lab')), '')) stxt
      from cat_models m where p_models is null or m.model_id = any(p_models)),
  -- the keys each design's texts match, in the patterns' order: pattern by pattern over all designs (the lateral join
  -- keeps the pattern outside), so each pattern is compiled once
  mh as materialized (
    select h.model_id, array_agg(p.k order by p.i) ks
      from (select i, metals[i][1] k, metals[i][2] re from generate_subscripts(metals, 1) i) p
      cross join lateral (select t.model_id from t where t.mtxt ~ p.re) h
     group by h.model_id),
  sh as materialized (
    select h.model_id, array_agg(p.k order by p.i) ks
      from (select i, stones[i][1] k, stones[i][2] re from generate_subscripts(stones, 1) i) p
      cross join lateral (select t.model_id from t where t.stxt ~ p.re) h
     group by h.model_id),
  -- a gold of a colour drops the plain gold; a watch's strap materials are not its metals
  f as (
    select t.model_id,
           case when t.category = 'watch' then array_remove(array_remove(g.mk, 'leather'), 'rubber') else g.mk end mk,
           coalesce(sh.ks, '{}'::text[]) sk
      from t left join mh on mh.model_id = t.model_id left join sh on sh.model_id = t.model_id
      cross join lateral (select case when coalesce(mh.ks, '{}'::text[]) && array['white_gold','yellow_gold','rose_gold']
                                      then array_remove(coalesce(mh.ks, '{}'::text[]), 'gold') else coalesce(mh.ks, '{}'::text[]) end mk) g)
  update cat_models m set metal_keys = f.mk, stone_keys = f.sk,
    movement = (select lower(a.value) from cat_attributes a join cat_variants v using (variant_id)
                where v.model_id = m.model_id and a.key = 'movement_type' and lower(a.value) in ('automatic','quartz','manual') limit 1),
    case_mm = (select a.value_num from cat_attributes a join cat_variants v using (variant_id)
               where v.model_id = m.model_id and a.key = 'case_diameter_mm' and a.value_num between 10 and 70 limit 1)
    from f
   where m.model_id = f.model_id;

  -- v6 (27 Oct 2026): the sizes a model has in stock, from its physical pieces.
  -- Used by the per-category size filter. Only in-stock piece sizes, cleaned of blanks.
  update cat_models set size_keys = '{}' where size_keys <> '{}' and (p_models is null or model_id = any(p_models));
  update cat_models m set size_keys = s.sizes
    from (select v.model_id, array_agg(distinct btrim(p.size) order by btrim(p.size)) as sizes
          from cat_live_pieces p join cat_variants v using (variant_id)
          where p.size is not null and btrim(p.size) <> ''
          group by v.model_id) s
   where s.model_id = m.model_id and (p_models is null or m.model_id = any(p_models));
end $function$;
revoke execute on function public.cat_rebuild_facets(text[]) from public, anon, authenticated;

-- cat_rebuild_search(models) (ord_3b): the designs in scope found by their key (a 500-design list compared with every
-- design row by row cost more than the rebuild); otherwise unchanged
do $do$
declare d text; n text;
begin
  d := pg_get_functiondef('public.cat_rebuild_search(text[])'::regprocedure);
  n := replace(d, ')) where p_models is null or m.model_id = any(p_models);', ')) where p_models is null or m.model_id in (select unnest(p_models));');
  if n = d or position('where p_models is null or m.model_id in (select unnest(p_models));' in n) = 0 then
    raise exception 'ord_5: cat_rebuild_search(models) not patched as expected';
  end if;
  execute n;
end $do$;

-- 3. The Catalogue's spelling of a brand's collection (stk_brand_collection's own lookup, from ord_3b, unchanged): the
--    value as written when a design of the brand has it so; else the brand's most used collection that folds the same;
--    else null.
create function public.stk_collection_in_catalogue(p_bkey text, p_coll text) returns text
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare v_fold text; v text;
begin
  if p_coll is null or p_bkey is null then return null; end if;
  -- written as the Catalogue has it already (the usual case): nothing to fold
  if exists (select 1 from cat_models m where ops_brand_key(m.brand) = p_bkey and m.collection = p_coll) then return p_coll; end if;
  v_fold := stk_fold_word(p_coll);
  -- the brand's collections once each (folding is slow: a loop over the Cyrillic letters)
  select g.c into v
    from (select m.collection c, count(*) n from cat_models m where ops_brand_key(m.brand) = p_bkey and m.collection is not null group by m.collection) g
   where stk_fold_word(g.c) = v_fold order by g.n desc, g.c limit 1;
  return v;
end $$;
revoke execute on function public.stk_collection_in_catalogue(text, text) from public, anon, authenticated;

-- stk_brand_collection (ord_3b): the Catalogue's spelling, looked up once per brand and spelling while stk_import's
-- pass 1 runs; else the spelling a design this call created gave the collection (its fold is kept on the design); else
-- the value as written. Volatile now (it writes the lookup table).
create or replace function public.stk_brand_collection(p_bkey text, p_coll text) returns text
language plpgsql volatile security definer set search_path = public, pg_temp as $$
declare v_c text := stk_cell(p_coll); v_fold text; v text;
begin
  if v_c is null or p_bkey is null then return v_c; end if;
  if to_regclass('pg_temp._stk_pass1_memo') is not null then
    select m.val into v from _stk_pass1_memo m where m.kind = 'collection' and m.k1 = p_bkey and m.k2 = v_c;
    if not found then
      v := stk_collection_in_catalogue(p_bkey, v_c);
      insert into _stk_pass1_memo(kind, k1, k2, val) values ('collection', p_bkey, v_c, v);
    end if;
  else
    v := stk_collection_in_catalogue(p_bkey, v_c);
  end if;
  if v is null and to_regclass('pg_temp._stk_new_designs') is not null then
    v_fold := stk_fold_word(v_c);
    select n.collection into v from _stk_new_designs n where n.brand_key = p_bkey and n.collection_fold = v_fold order by n.model_id limit 1;
  end if;
  return coalesce(v, v_c);
end $$;
revoke execute on function public.stk_brand_collection(text, text) from public, anon, authenticated;

-- stk_new_design (as the database has it after ord_3b, in full): the brand's spelling looked up once per brand in pass 1;
-- its cells read before the insert; the design keeps its collection folded (collection_fold) for stk_brand_collection.
CREATE OR REPLACE FUNCTION public.stk_new_design(p_brand text, p_article text, r jsonb, p_actor text, p_apply boolean)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare
  v_bkey text := ops_brand_key(p_brand);
  v_akey text := regexp_replace(upper(btrim(p_article)), '[^0-9A-ZА-Я]', '', 'g');
  v_ref text := btrim(p_article);
  v_code text := upper(stk_cell(r->'colibri'->>'Код цвета'));
  v_cname text := stk_cell(r->'colibri'->>'Наименование цвета');
  v_word text; v_retail text; v_brand text; v_new_brand boolean; v_model text; v_variant text; d record; v_mname text; v_coll text;
begin
  if p_brand is null or btrim(p_brand) = '' or p_article is null or btrim(p_article) = '' then
    return '{"errors":[{"code":"no_design"}]}'::jsonb;
  end if;
  if to_regclass('pg_temp._stk_new_designs') is null then
    create temp table _stk_new_designs(model_id text primary key, brand_key text not null, article_key text not null, article text not null,
      brand text not null, new_brand boolean not null, category text not null, retail_category text not null, model_name text, collection text,
      collection_fold text, unique (brand_key, article_key)) on commit drop;
    create temp table _stk_new_variants(variant_id text primary key, model_id text not null, colour_code text, colour_name_ru text) on commit drop;
  end if;

  select * into d from _stk_new_designs n where n.brand_key = v_bkey and n.article_key = v_akey;
  if not found then
    -- a design of this brand and reference that exists after all is not created twice
    if exists (select 1 from cat_models m where ops_brand_key(m.brand) = v_bkey
                 and regexp_replace(upper(m.article), '[^0-9A-ZА-Я]', '', 'g') = v_akey) then
      return '{"errors":[{"code":"design_exists"}]}'::jsonb;
    end if;
    v_word := stk_fold_word(r->'extra'->>'category');
    if v_word is null then return '{"errors":[{"code":"design_needs_category"}]}'::jsonb; end if;
    v_retail := case
      when v_word in ('ring', 'кольцо') then 'ring'
      when v_word in ('necklace', 'колье', 'подвеска', 'pendant') then 'necklace'
      when v_word in ('earrings', 'серьги') then 'earrings'
      when v_word in ('bracelet', 'браслет') then 'bracelet'
      when v_word in ('cufflinks', 'запонки') then 'cufflinks'
      when v_word in ('watch', 'часы') then 'watch'
      when v_word in ('strap', 'ремешок') then 'strap'
      when v_word in ('clasp', 'застёжка', 'застежка') then 'clasp' end;
    if v_retail is null then return '{"errors":[{"code":"bad_category"}]}'::jsonb; end if;

    -- the brand as the Catalogue spells it (ord_5: once per brand while stk_import's pass 1 runs); else as this file first
    -- spelled it; else as typed
    if to_regclass('pg_temp._stk_pass1_memo') is not null then
      select m.val into v_brand from _stk_pass1_memo m where m.kind = 'brand' and m.k1 = v_bkey and m.k2 = '';
      if not found then
        select m.brand into v_brand from cat_models m where ops_brand_key(m.brand) = v_bkey
         group by m.brand order by count(*) desc, m.brand limit 1;
        insert into _stk_pass1_memo(kind, k1, k2, val) values ('brand', v_bkey, '', v_brand);
      end if;
    else
      select m.brand into v_brand from cat_models m where ops_brand_key(m.brand) = v_bkey
       group by m.brand order by count(*) desc, m.brand limit 1;
    end if;
    v_new_brand := v_brand is null;
    if v_new_brand then
      select n.brand into v_brand from _stk_new_designs n where n.brand_key = v_bkey limit 1;
      v_brand := coalesce(v_brand, regexp_replace(btrim(p_brand), '\s+', ' ', 'g'));
    end if;

    -- the reference is the id, unless another design has it
    v_model := coalesce(stk_id_safe(v_ref), v_ref);
    if exists (select 1 from cat_models where model_id = v_model) or exists (select 1 from _stk_new_designs where model_id = v_model) then
      v_model := coalesce(stk_id_safe(v_ref), v_ref) || '~' || v_bkey;
      if exists (select 1 from cat_models where model_id = v_model) or exists (select 1 from _stk_new_designs where model_id = v_model) then
        return '{"errors":[{"code":"design_id_taken"}]}'::jsonb;
      end if;
    end if;
    -- the cells read before the insert (a helper inside a statement is planned again on every run of it)
    v_mname := stk_cell(r->'extra'->>'model_name'); v_coll := stk_brand_collection(v_bkey, r->'extra'->>'collection');
    insert into _stk_new_designs(model_id, brand_key, article_key, article, brand, new_brand, category, retail_category, model_name, collection,
                                 collection_fold)
      values (v_model, v_bkey, v_akey, v_ref, v_brand, v_new_brand,
              case v_retail when 'watch' then 'watch' when 'strap' then 'accessory' when 'clasp' then 'accessory' else 'jewellery' end,
              v_retail, v_mname, v_coll, stk_fold_word(v_coll))
    returning * into d;
  end if;

  v_variant := case when v_code is not null then d.model_id || '-' || stk_id_safe(v_code) else d.model_id end;
  if exists (select 1 from cat_variants where variant_id = v_variant and model_id <> d.model_id)
     or exists (select 1 from _stk_new_variants where variant_id = v_variant and model_id <> d.model_id) then
    return '{"errors":[{"code":"design_id_taken"}]}'::jsonb;
  end if;
  insert into _stk_new_variants(variant_id, model_id, colour_code, colour_name_ru) values (v_variant, d.model_id, v_code, v_cname)
    on conflict (variant_id) do nothing;

  if p_apply then
    if not exists (select 1 from cat_models where model_id = d.model_id) then
      insert into cat_models(model_id, article, brand, brand_raw, category, retail_category, collection, model_name,
                             in_stock, variant_count, is_new, new_since, new_by)
        values (d.model_id, d.article, d.brand, array[d.brand], d.category, d.retail_category, d.collection, d.model_name,
                false, 0, true, now(), p_actor);
    elsif not exists (select 1 from cat_models where model_id = d.model_id and ops_brand_key(brand) = v_bkey) then
      raise exception 'stk_new_design: design id % belongs to another brand', d.model_id;
    end if;
    if not exists (select 1 from cat_variants where variant_id = v_variant) then
      insert into cat_variants(variant_id, model_id, colour_code, colour_name_ru, in_stock, sources, confidence, sort_order)
        select v_variant, d.model_id, nv.colour_code, nv.colour_name_ru, false, '{upload}', 'low',
               coalesce((select max(sort_order) from cat_variants where model_id = d.model_id), 0) + 1
          from _stk_new_variants nv where nv.variant_id = v_variant;
      update cat_models set variant_count = (select count(*) from cat_variants where model_id = d.model_id), updated_at = now()
       where model_id = d.model_id;
    end if;
  end if;
  return jsonb_build_object('model_id', d.model_id, 'variant_id', v_variant, 'new_brand', d.new_brand);
end $function$;
revoke execute on function public.stk_new_design(text, text, jsonb, text, boolean) from public, anon, authenticated;

-- 4. stk_import (ord_3b's text, in full) with the changes above.
CREATE OR REPLACE FUNCTION public.stk_import(p jsonb, p_actor text, p_apply boolean)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
 SET jit TO 'off'
AS $function$
declare
  r jsonb; x jsonb; v_brand text; v_serial text; v_article text; v_n int; v_piece uuid; v_have text; v_err jsonb; v_res jsonb;
  v_rows jsonb := '[]'::jsonb; n_update int := 0; n_pending int := 0; n_error int := 0; n_same int := 0; v_file text := left(coalesce(p->>'file_name', 'upload'), 200);
  v_applied boolean := false; v_from_pending int := 0; k text; v_d date;
  v_price bigint; v_old bigint; v_state text; v_pc jsonb; v_des jsonb; n_create int := 0; n_reprice int := 0;
  v_status text; v_shipment text; v_shipf text; v_size text; v_key text; v_idx int; v_groups jsonb := '{}'::jsonb; v_plan text[] := '{}'; v_i int;
  n_transit int := 0; v_nd jsonb; v_new_models text[] := '{}'; v_new_brands text[] := '{}'; v_newrow jsonb;
  n_arrived int := 0; v_arrive boolean; v_claims jsonb := '{}'::jsonb;
  v_nc jsonb; v_new_colours text[] := '{}'; v_colour_models text[] := '{}'; v_pdes jsonb[] := '{}'; v_rowdes jsonb; v_kind text; v_tmp text;
  v_ocount jsonb := '{}'::jsonb; v_ord boolean; n_order int := 0; n_off int := 0; v_order_models text[] := '{}'; v_order_new text[] := '{}'; v_piece_new text[] := '{}';
  n_fill int := 0;
  v_odes jsonb[] := '{}'; v_j int; n_ordrows int := 0;
  -- ord_5: each row's answer (made one array at the end), status and order key (found once, in the pre-pass); the
  -- colours to mark and the designs whose card the rows filled (applied once, after pass 2)
  v_rowsa jsonb[] := '{}'; v_stat text[] := '{}'; v_rkeys text[] := '{}'; v_mark_var text[] := '{}'; v_mark_price bigint[] := '{}';
  v_mark_size text[] := '{}'; v_fill_models text[] := '{}'; v_f int;
begin
  if not ops_has_right(p_actor, 'manage_stock') then raise exception 'Your account cannot change stock.'; end if;
  if jsonb_typeof(p->'rows') is distinct from 'array' or jsonb_array_length(p->'rows') = 0 then raise exception 'The file has no rows.'; end if;
  if jsonb_array_length(p->'rows') > 2000 then raise exception 'The file has more than 2 000 rows. Split it.'; end if;
  -- one apply at a time: a second waits here, then its pass 1 sees what the first created
  if p_apply then perform pg_advisory_xact_lock(hashtext('stk_import')); end if;
  -- the new designs of this call only (stk_new_design keeps them there so rows of one design agree)
  if to_regclass('pg_temp._stk_new_designs') is not null then
    delete from _stk_new_variants where true;
    delete from _stk_new_designs where true;
  end if;
  -- ord_5: what pass 1 looks up in the Catalogue (a brand's spelling, a collection's), once per call: pass 1 changes
  -- nothing there. The table exists only during pass 1 (stk_new_design and stk_brand_collection use it then).
  if to_regclass('pg_temp._stk_pass1_memo') is null then
    create temp table _stk_pass1_memo(kind text, k1 text, k2 text, val text, primary key (kind, k1, k2)) on commit drop;
  else
    delete from _stk_pass1_memo where true;
  end if;

  -- the to-order and off-order rows: at most 500 a file; each one's design and colour is found once, here (v_odes,
  -- by row), and pass 1 uses it; the colours they name: two rows naming one colour are both errors (order_repeated)
  for r in select * from jsonb_array_elements(p->'rows') loop
    v_tmp := null;
    begin v_status := stk_row_status(r);
    exception when raise_exception then v_status := null; v_tmp := '!' || sqlerrm;
    end;
    v_stat := v_stat || coalesce(v_tmp, v_status);   -- pass 1 and pass 2 read it (an error: '!' and its code)
    v_des := null; v_key := null;
    if v_status in ('to_order', 'off_order') then
      n_ordrows := n_ordrows + 1;
      if n_ordrows > 500 then raise exception 'The file has more than 500 to-order rows. Split it.'; end if;
      v_brand := stk_cell(r->'colibri'->>'Бренд'); v_article := stk_cell(r->'colibri'->>'Артикул');
      v_des := stk_row_design(v_brand, v_article, r);
      v_key := stk_order_key(v_brand, v_article, r, v_des);
    end if;
    v_odes := array_append(v_odes, v_des);
    v_rkeys := v_rkeys || v_key;
  end loop;
  -- how many rows name each colour
  select coalesce(jsonb_object_agg(g.k, g.n), '{}'::jsonb) into v_ocount
    from (select u.ok k, count(*) n from unnest(v_rkeys) u(ok) where u.ok is not null group by u.ok) g;
  v_status := null; v_key := null; v_des := null; v_brand := null; v_article := null; v_j := 0;

  -- pass 1: check every row (pass 2 applies only when none is in error); v_plan keeps each row's outcome for pass 2,
  -- v_pdes the design a row that creates a piece was found to have
  for r in select * from jsonb_array_elements(p->'rows') loop
    v_j := v_j + 1;
    x := coalesce(r->'extra', '{}'::jsonb);
    v_brand := stk_cell(r->'colibri'->>'Бренд'); v_serial := stk_cell(r->'colibri'->>'Серийный номер'); v_article := stk_cell(r->'colibri'->>'Артикул');
    v_shipment := stk_cell(x->>'shipment'); v_shipf := stk_fold_word(v_shipment); v_size := stk_cell(r->'colibri'->>'Размер');
    v_err := '[]'::jsonb; v_res := null; v_piece := null; v_status := null; v_arrive := false; v_rowdes := null;
    if v_brand is null then v_err := v_err || '[{"code":"no_brand"}]'::jsonb; end if;
    v_status := v_stat[v_j];
    if v_status like '!%' then v_err := v_err || jsonb_build_array(jsonb_build_object('code', substr(v_status, 2))); v_status := null; end if;
    v_ord := coalesce(v_status in ('to_order', 'off_order'), false);
    if v_ord then
      -- a to-order (or off-order) row is a design, not a piece: no serial, no shipment
      if v_serial is not null then v_err := v_err || '[{"code":"order_has_serial"}]'::jsonb; end if;
      if v_shipment is not null then v_err := v_err || '[{"code":"order_has_shipment"}]'::jsonb; end if;
    elsif v_serial is null then
      -- a piece in transit may come without its serial, but then it needs its shipment
      if v_status = 'in_stock' then v_err := v_err || '[{"code":"no_serial"}]'::jsonb;
      elsif v_status = 'in_transit' and v_shipment is null then v_err := v_err || '[{"code":"no_shipment"}]'::jsonb;
      end if;
    end if;
    if v_article is null then v_err := v_err || '[{"code":"no_article"}]'::jsonb; end if;
    -- without a serial the row cannot wait for Colibri: a design or colour that cannot be told is an error;
    -- a design the Catalogue does not have, or a new colour of a one-colour design, is created from the row
    -- (or the reason it cannot be is the error)
    v_des := null; v_nd := null; v_nc := null;
    if v_serial is null and v_status = 'in_transit' and v_shipment is not null and v_brand is not null and v_article is not null then
      v_des := stk_row_design(v_brand, v_article, r);
      if v_des->>'reason' = 'no_design' then
        v_nd := stk_new_design(v_brand, v_article, r, p_actor, false);
        if v_nd ? 'errors' then v_err := v_err || (v_nd->'errors'); v_nd := null; else v_des := v_nd; end if;
      elsif v_des->>'reason' = 'new_colour' then
        v_nc := stk_new_colour(v_des->>'model_id', r, false);
        if v_nc ? 'errors' then v_err := v_err || (v_nc->'errors'); v_nc := null; else v_des := v_nc; end if;
      elsif not v_des ? 'variant_id' then v_err := v_err || jsonb_build_array(jsonb_build_object('code', v_des->>'reason'));
      end if;
    end if;
    -- a to-order row finds its design and colour as a serial-less row in transit does (and creates them the same way);
    -- an off-order row only finds them: a design or colour the Catalogue does not have is order_not_found
    if v_ord and v_serial is null and v_shipment is null and v_brand is not null and v_article is not null then
      v_des := v_odes[v_j];   -- found once, before pass 1
      if v_status = 'to_order' then
        if v_des->>'reason' = 'no_design' then
          v_nd := stk_new_design(v_brand, v_article, r, p_actor, false);
          if v_nd ? 'errors' then v_err := v_err || (v_nd->'errors'); v_nd := null; else v_des := v_nd; end if;
        elsif v_des->>'reason' = 'new_colour' then
          v_nc := stk_new_colour(v_des->>'model_id', r, false);
          if v_nc ? 'errors' then v_err := v_err || (v_nc->'errors'); v_nc := null; else v_des := v_nc; end if;
        elsif not v_des ? 'variant_id' then v_err := v_err || jsonb_build_array(jsonb_build_object('code', v_des->>'reason'));
        end if;
      elsif v_des->>'reason' in ('no_design', 'new_colour')
            or (v_des->>'reason' = 'colour_unclear'
                and (v_des->>'model_id' is null
                     or (stk_cell(r->'colibri'->>'Код цвета') is not null
                         and not exists (select 1 from cat_variants cv where cv.model_id = v_des->>'model_id'
                                           and upper(btrim(cv.colour_code)) = upper(stk_cell(r->'colibri'->>'Код цвета')))))) then
        v_err := v_err || '[{"code":"order_not_found"}]'::jsonb;
      elsif not v_des ? 'variant_id' then v_err := v_err || jsonb_build_array(jsonb_build_object('code', v_des->>'reason'));
      end if;
      if coalesce((v_ocount->>v_rkeys[v_j])::int, 0) > 1 then
        v_err := v_err || '[{"code":"order_repeated"}]'::jsonb;   -- another row of the file names this colour too
      end if;
    end if;
    if stk_cell(x->>'hs_code') is not null and stk_cell(x->>'hs_code') !~ '^\d{10}$' then v_err := v_err || '[{"code":"bad_hs"}]'::jsonb; end if;
    if stk_cell(x->>'ikpu') is not null and stk_cell(x->>'ikpu') !~ '^\d{17}$' then v_err := v_err || '[{"code":"bad_ikpu"}]'::jsonb; end if;
    foreach k in array array['invoice_date', 'arrival_date', 'shipped_on'] loop
      if stk_cell(x->>k) is not null then
        begin
          if stk_cell(x->>k) !~ '^\d{4}-\d{2}-\d{2}$' then raise exception 'x'; end if;
          v_d := stk_cell(x->>k)::date;
        exception when others then v_err := v_err || jsonb_build_array(jsonb_build_object('code', 'bad_date', 'field', k));
        end;
      end if;
    end loop;
    v_price := null;
    begin v_price := stk_row_price(r);
    exception when others then v_err := v_err || '[{"code":"bad_price"}]'::jsonb;
    end;
    if v_ord then
      null;   -- no piece: the serial checks below are a piece's (a serial on this row is order_has_serial already)
    elsif v_serial is not null and (upper(v_serial) ~ '^T-\d{6}$'
         or exists (select 1 from ops_pieces t where t.temp_serial is not null and upper(btrim(t.temp_serial)) = upper(v_serial))) then
      -- a temporary number (a piece's own, or shaped like one) is not a serial: the row would find or create the wrong piece
      v_err := v_err || '[{"code":"temp_serial"}]'::jsonb;
    elsif v_brand is not null and v_serial is not null then
      if (select count(*) from jsonb_array_elements(p->'rows') y
           where ops_brand_key(stk_cell(y->'colibri'->>'Бренд')) = ops_brand_key(v_brand)
             and upper(stk_cell(y->'colibri'->>'Серийный номер')) = upper(v_serial)) > 1 then
        v_err := v_err || '[{"code":"serial_repeated"}]'::jsonb;
      end if;
      select count(*), (array_agg(o.piece_id))[1], (array_agg(o.article))[1] into v_n, v_piece, v_have from ops_pieces o
       where ops_brand_key(o.brand) = ops_brand_key(v_brand) and upper(btrim(o.serial)) = upper(v_serial);
      if v_n > 1 then v_err := v_err || '[{"code":"serial_ambiguous"}]'::jsonb; v_piece := null;
      elsif v_n = 1 and v_article is not null and v_have is not null
            and not stk_same_reference(v_piece, v_brand, v_article, r) then
        -- the serial is already on a piece of another reference: almost always a typing error in the file
        v_err := v_err || jsonb_build_array(jsonb_build_object('code', 'serial_other_reference', 'on_file', v_have));
      end if;
    end if;

    -- a row in stock with a serial we do not hold and its shipment: a piece of that shipment, brand, colour and size
    -- still in transit without its serial is this one. It takes the serial and arrives (the oldest first; one piece
    -- per row of the file); with no such piece left, the row creates a piece as before.
    if jsonb_array_length(v_err) = 0 and v_serial is not null and v_piece is null and v_status = 'in_stock' and v_shipment is not null then
      v_des := stk_row_design(v_brand, v_article, r);
      if v_des ? 'variant_id' then
        v_key := concat_ws('|', ops_brand_key(v_brand), v_shipf, v_des->>'variant_id', v_size);
        v_idx := coalesce((v_claims->>v_key)::int, 0) + 1;
        select o.piece_id into v_piece from ops_pieces o
         where o.serial_pending and o.state = 'in_transit' and stk_fold_word(o.shipment) = v_shipf and ops_brand_key(o.brand) = ops_brand_key(v_brand)
           and o.model_id = v_des->>'model_id' and o.variant_id = v_des->>'variant_id' and o.size is not distinct from v_size
         order by o.created_at, o.piece_id offset v_idx - 1 limit 1;
        if v_piece is not null then v_claims := v_claims || jsonb_build_object(v_key, v_idx); end if;
      end if;
    end if;

    if jsonb_array_length(v_err) > 0 then
      n_error := n_error + 1;
      v_plan := v_plan || 'error'::text;
      v_rowsa := v_rowsa || (jsonb_build_object('row', r->'row', 'brand', v_brand, 'serial', v_serial, 'article', v_article, 'status', 'error', 'errors', v_err));
    elsif v_status = 'to_order' then
      -- the mark on the colour: 'same' when the colour is marked with this price and these sizes already
      v_rowdes := v_des;
      if v_nd is null and v_nc is null
         and exists (select 1 from cat_variants cv where cv.variant_id = v_des->>'variant_id' and cv.to_order
                       and cv.order_price_uzs is not distinct from v_price and cv.order_sizes is not distinct from v_size) then
        n_same := n_same + 1;
        v_plan := v_plan || 'same'::text;
        v_rowsa := v_rowsa || (jsonb_build_object('row', r->'row', 'brand', v_brand, 'serial', v_serial, 'article', v_article, 'status', 'same',
                                                'model_id', v_des->>'model_id', 'variant_id', v_des->>'variant_id'));
      else
        n_order := n_order + 1;
        v_kind := case when v_nd is not null then 'order_new' when v_nc is not null then 'order_colour' else 'order' end;
        v_plan := v_plan || v_kind;
        v_newrow := jsonb_build_object('new_design', v_nd is not null) || case when v_nd is not null then jsonb_build_object('new_brand', v_nd->'new_brand') else '{}'::jsonb end
                    || case when v_nc is not null then '{"new_colour":true}'::jsonb else '{}'::jsonb end;
        if v_nd is not null then
          v_new_models := v_new_models || (v_nd->>'model_id'); v_order_new := v_order_new || (v_nd->>'model_id');
          if (v_nd->>'new_brand')::boolean then v_new_brands := v_new_brands || ops_brand_key(v_brand); end if;
        end if;
        if v_nc is not null then v_new_colours := v_new_colours || (v_nc->>'variant_id'); v_colour_models := v_colour_models || (v_nc->>'model_id'); end if;
        v_rowsa := v_rowsa || (jsonb_build_object('row', r->'row', 'brand', v_brand, 'serial', v_serial, 'article', v_article, 'status', 'order',
                                                'model_id', v_des->>'model_id', 'variant_id', v_des->>'variant_id',
                                                'order_price_uzs', v_price, 'order_sizes', v_size) || v_newrow);
      end if;
    elsif v_status = 'off_order' then
      -- the mark comes off: 'same' when the colour is not marked
      v_rowdes := v_des;
      if exists (select 1 from cat_variants cv where cv.variant_id = v_des->>'variant_id' and cv.to_order) then
        n_off := n_off + 1;
        v_plan := v_plan || 'order_off'::text;
        v_rowsa := v_rowsa || (jsonb_build_object('row', r->'row', 'brand', v_brand, 'serial', v_serial, 'article', v_article, 'status', 'order_off',
                                                'model_id', v_des->>'model_id', 'variant_id', v_des->>'variant_id'));
      else
        n_same := n_same + 1;
        v_plan := v_plan || 'same'::text;
        v_rowsa := v_rowsa || (jsonb_build_object('row', r->'row', 'brand', v_brand, 'serial', v_serial, 'article', v_article, 'status', 'same',
                                                'model_id', v_des->>'model_id', 'variant_id', v_des->>'variant_id'));
      end if;
    elsif v_serial is null then
      -- in transit without a serial (its design and colour are clear, or pass 1 made it an error). Rows of one brand,
      -- shipment, colour (the resolved variant) and size: as many as we created with a temporary number for that
      -- shipment (whatever became of them since, unless never received) are the same pieces; the rest create pieces.
      v_key := concat_ws('|', ops_brand_key(v_brand), v_shipf, v_des->>'variant_id', v_size);
      v_idx := coalesce((v_groups->>v_key)::int, 0) + 1;
      v_groups := v_groups || jsonb_build_object(v_key, v_idx);
      select count(*) into v_n from ops_pieces o
       where o.temp_serial is not null and stk_fold_word(o.shipment) = v_shipf and ops_brand_key(o.brand) = ops_brand_key(v_brand)
         and o.model_id = v_des->>'model_id' and o.variant_id = v_des->>'variant_id' and o.size is not distinct from v_size
         and o.state <> 'not_received';
      if v_idx <= v_n then
        n_same := n_same + 1;
        v_plan := v_plan || 'same'::text;
        v_rowsa := v_rowsa || (jsonb_build_object('row', r->'row', 'brand', v_brand, 'serial', v_serial, 'article', v_article, 'status', 'same',
                                                'shipment', v_shipment));
      else
        n_create := n_create + 1; n_transit := n_transit + 1;
        v_kind := case when v_nd is not null then 'new' when v_nc is not null then 'colour' else 'create' end;
        v_plan := v_plan || v_kind; v_rowdes := v_des;
        v_newrow := jsonb_build_object('new_design', v_nd is not null) || case when v_nd is not null then jsonb_build_object('new_brand', v_nd->'new_brand') else '{}'::jsonb end
                    || case when v_nc is not null then '{"new_colour":true}'::jsonb else '{}'::jsonb end;
        if v_nd is not null then
          v_new_models := v_new_models || (v_nd->>'model_id'); v_piece_new := v_piece_new || (v_nd->>'model_id');
          if (v_nd->>'new_brand')::boolean then v_new_brands := v_new_brands || ops_brand_key(v_brand); end if;
        end if;
        if v_nc is not null then v_new_colours := v_new_colours || (v_nc->>'variant_id'); v_colour_models := v_colour_models || (v_nc->>'model_id'); end if;
        v_rowsa := v_rowsa || (jsonb_build_object('row', r->'row', 'brand', v_brand, 'serial', v_serial, 'article', v_article, 'status', 'create',
                                                'model_id', v_des->>'model_id', 'variant_id', v_des->>'variant_id', 'price_uzs', v_price,
                                                'state', v_status, 'serial_pending', true, 'shipment', v_shipment) || v_newrow);
      end if;
    elsif v_piece is null then
      -- a serial we do not hold. A design we know, with its colour clear: the row creates the piece. A design the
      -- Catalogue does not have, or a new colour of a one-colour design: the row creates it too. Otherwise it waits for
      -- the piece to arrive from Colibri, as before, and says why (no category on a new design: no_design, as before;
      -- else the reason it cannot be created).
      v_des := stk_row_design(v_brand, v_article, r); v_nd := null; v_nc := null;
      if v_des->>'reason' = 'no_design' then
        v_nd := stk_new_design(v_brand, v_article, r, p_actor, false);
        if v_nd ? 'errors' then
          if v_nd->'errors'->0->>'code' <> 'design_needs_category' then v_des := jsonb_build_object('reason', v_nd->'errors'->0->>'code'); end if;
          v_nd := null;
        else v_des := v_nd;
        end if;
      elsif v_des->>'reason' = 'new_colour' then
        v_nc := stk_new_colour(v_des->>'model_id', r, false);
        if v_nc ? 'errors' then v_des := jsonb_build_object('reason', v_nc->'errors'->0->>'code'); v_nc := null; else v_des := v_nc; end if;
      end if;
      if v_des ? 'variant_id' then
        n_create := n_create + 1;
        if v_status = 'in_transit' then n_transit := n_transit + 1; end if;
        v_kind := case when v_nd is not null then 'new' when v_nc is not null then 'colour' else 'create' end;
        v_plan := v_plan || v_kind; v_rowdes := v_des;
        v_newrow := jsonb_build_object('new_design', v_nd is not null) || case when v_nd is not null then jsonb_build_object('new_brand', v_nd->'new_brand') else '{}'::jsonb end
                    || case when v_nc is not null then '{"new_colour":true}'::jsonb else '{}'::jsonb end;
        if v_nd is not null then
          v_new_models := v_new_models || (v_nd->>'model_id'); v_piece_new := v_piece_new || (v_nd->>'model_id');
          if (v_nd->>'new_brand')::boolean then v_new_brands := v_new_brands || ops_brand_key(v_brand); end if;
        end if;
        if v_nc is not null then v_new_colours := v_new_colours || (v_nc->>'variant_id'); v_colour_models := v_colour_models || (v_nc->>'model_id'); end if;
        v_rowsa := v_rowsa || (jsonb_build_object('row', r->'row', 'brand', v_brand, 'serial', v_serial, 'article', v_article, 'status', 'create',
                                                'model_id', v_des->>'model_id', 'variant_id', v_des->>'variant_id', 'price_uzs', v_price,
                                                'state', v_status, 'serial_pending', false) || v_newrow);
      else
        n_pending := n_pending + 1;
        v_plan := v_plan || 'pending'::text;
        v_rowsa := v_rowsa || (jsonb_build_object('row', r->'row', 'brand', v_brand, 'serial', v_serial, 'article', v_article, 'status', 'pending', 'reason', v_des->>'reason'));
      end if;
    else
      v_res := stk_import_row(v_piece, r, v_file, false);
      -- a retail price in the file that differs from the piece's: the piece is repriced (never one that has left stock)
      select o.price_uzs, o.state into v_old, v_state from ops_pieces o where o.piece_id = v_piece;
      v_pc := case when v_price is not null and v_state not in ('sold', 'not_received') and v_price is distinct from v_old
                   then jsonb_build_object('old', v_old, 'new', v_price) end;
      if v_pc is not null then n_reprice := n_reprice + 1; end if;
      -- a row in stock for a piece in transit: the piece arrives (a row in transit never takes a piece back to transit)
      v_arrive := v_status = 'in_stock' and v_state = 'in_transit';
      if v_arrive then n_arrived := n_arrived + 1; end if;
      if not v_arrive and v_pc is null and v_res->'changes' = '{"colibri_new":0,"colibri_changed":0,"details":0,"receipt":null,"brand_code":false,"hs_code":false,"ikpu":false}'::jsonb then
        n_same := n_same + 1;
        v_plan := v_plan || 'same'::text;
        v_rowsa := v_rowsa || (jsonb_build_object('row', r->'row', 'brand', v_brand, 'serial', v_serial, 'article', v_article, 'status', 'same', 'piece_id', v_piece, 'warnings', v_res->'warnings'));
      else
        n_update := n_update + 1;
        -- an arrival names its piece: pass 2 finds a piece without its serial by this, not by the row's serial
        v_plan := v_plan || case when v_arrive then 'arrive:' || v_piece::text else 'update' end;
        v_rowsa := v_rowsa || (jsonb_build_object('row', r->'row', 'brand', v_brand, 'serial', v_serial, 'article', v_article, 'status', 'update', 'piece_id', v_piece)
                                              || v_res || case when v_pc is not null then jsonb_build_object('price', v_pc) else '{}'::jsonb end
                                              || case when v_arrive then '{"arrives":true}'::jsonb else '{}'::jsonb end);
      end if;
    end if;
    v_pdes := array_append(v_pdes, v_rowdes);
  end loop;

  -- pass 2
  if p_apply then
    if n_error > 0 then raise exception 'The file has % row(s) with errors. Nothing was loaded: fix them and upload again.', n_error; end if;
    drop table pg_temp._stk_pass1_memo;   -- pass 2 writes the Catalogue: no more pass-1 lookups
    for r, v_i in select e.value, e.ord from jsonb_array_elements(p->'rows') with ordinality e(value, ord) loop
      x := coalesce(r->'extra', '{}'::jsonb);
      v_brand := stk_cell(r->'colibri'->>'Бренд'); v_serial := stk_cell(r->'colibri'->>'Серийный номер');
      v_status := v_stat[v_i]; v_piece := null;
      if v_plan[v_i] in ('order', 'order_new', 'order_colour') then
        -- a to-order row: the design or colour is created as pass 1 planned (once for all its rows), then the colour is
        -- marked; no piece
        v_article := stk_cell(r->'colibri'->>'Артикул');
        v_des := case v_plan[v_i] when 'order_new' then stk_new_design(v_brand, v_article, r, p_actor, true)
                                  when 'order_colour' then stk_new_colour(v_pdes[v_i]->>'model_id', r, true)
                                  else v_pdes[v_i] end;
        if not coalesce(v_des ? 'variant_id', false)
           or not exists (select 1 from cat_variants cv where cv.variant_id = v_des->>'variant_id' and cv.model_id = v_des->>'model_id') then
          raise exception 'Row %: the design the preview found cannot be told now (%). Nothing was loaded: upload again.', r->>'row', v_des;
        end if;
        -- the mark: set for all the file's colours at once after this loop (nothing in the loop reads it)
        v_mark_var := v_mark_var || (v_des->>'variant_id'); v_mark_price := v_mark_price || stk_row_price(r);
        v_mark_size := v_mark_size || stk_cell(r->'colibri'->>'Размер');
        v_order_models := v_order_models || (v_des->>'model_id');
        v_f := stk_fill_card(v_des->>'variant_id', r);   -- the row's details fill the card's empty fields
        n_fill := n_fill + v_f;
        if v_f > 0 then v_fill_models := v_fill_models || (v_des->>'model_id'); end if;
        continue;
      elsif v_plan[v_i] = 'order_off' then
        update cat_variants cv set to_order = false, order_price_uzs = null, order_sizes = null, to_order_since = null, to_order_by = null,
               updated_at = now()
         where cv.variant_id = v_pdes[v_i]->>'variant_id';
        v_order_models := v_order_models || (v_pdes[v_i]->>'model_id');
        continue;
      elsif v_status in ('to_order', 'off_order') then
        continue;   -- 'same': nothing to do
      end if;
      if v_plan[v_i] like 'arrive:%' then
        -- the piece the preview named arrives (taking the row's serial when it had none yet)
        v_piece := substr(v_plan[v_i], 8)::uuid;
        perform ops_arrive_piece(v_piece, p_actor, v_serial, v_file, 'upload');
      elsif v_serial is not null then
        select (array_agg(o.piece_id))[1] into v_piece from ops_pieces o
         where ops_brand_key(o.brand) = ops_brand_key(v_brand) and upper(btrim(o.serial)) = upper(v_serial);
      end if;
      v_price := stk_row_price(r); v_article := stk_cell(r->'colibri'->>'Артикул');
      -- the plan of pass 1: a new design or colour is created (once for all its rows) before its piece; a known one
      -- is the design pass 1 found, so a colour this file creates does not change what another row of it means
      v_des := case when v_piece is not null then null
                    when v_plan[v_i] = 'new' then stk_new_design(v_brand, v_article, r, p_actor, true)
                    when v_plan[v_i] = 'colour' then stk_new_colour(v_pdes[v_i]->>'model_id', r, true)
                    when v_plan[v_i] = 'create' then v_pdes[v_i] end;
      if v_plan[v_i] = 'create' and v_piece is null
         and not exists (select 1 from cat_variants v where v.variant_id = v_des->>'variant_id' and v.model_id = v_des->>'model_id') then
        v_des := jsonb_build_object('reason', 'design_gone', 'model_id', v_des->>'model_id');
      end if;
      if v_plan[v_i] in ('create', 'new', 'colour') and v_piece is null and not coalesce(v_des ? 'variant_id', false) then
        raise exception 'Row %: the design the preview found cannot be told now (%). Nothing was loaded: upload again.', r->>'row', v_des;
      end if;
      if v_piece is not null then
        perform stk_import_row(v_piece, r, v_file, true);
        perform stk_apply_row_price(v_piece, r, p_actor);
      elsif v_serial is null and v_plan[v_i] not in ('create', 'new', 'colour') then
        -- a piece without its serial that we already hold: nothing to do
        null;
      elsif v_plan[v_i] in ('create', 'new', 'colour') then
        if v_plan[v_i] in ('create', 'colour') then
          -- F9: the first piece ever of a design the to-order rows created (made by the upload, never loaded from
          -- Colibri, not new, no piece yet) marks it new from now, so its card gets checked
          update cat_models m set is_new = true, new_since = now(), new_by = p_actor, updated_at = now()
           where m.model_id = v_des->>'model_id' and not m.is_new and m.new_since is not null and m.import_run is null
             and not exists (select 1 from ops_pieces o where o.model_id = m.model_id);
        end if;
        v_tmp := case when v_serial is null then 'T-' || lpad(nextval('ops_temp_serial_seq')::text, 6, '0') end;
        insert into ops_pieces(store_id, brand, serial, serial_pending, temp_serial, from_upload, article, model_id, variant_id, size, state, barcode,
                               price_uzs, shipment, shipped_on)
        select 1, m.brand, coalesce(v_serial, v_tmp), v_serial is null, v_tmp, true,
               m.article, m.model_id, v_des->>'variant_id', stk_cell(r->'colibri'->>'Размер'), v_status,
               stk_cell(r->'colibri'->>'Штрих Код'), v_price, stk_cell(x->>'shipment'), stk_cell(x->>'shipped_on')::date
          from cat_models m where m.model_id = v_des->>'model_id'
        returning piece_id into v_piece;
        insert into ops_piece_events(piece_id, from_state, to_state, reason, ref_kind, ref_id, actor)
          values (v_piece, null, v_status, case when v_status = 'in_transit' then 'shipped' else 'arrived' end, 'manual', v_file, p_actor);
        if v_price is not null then
          insert into ops_piece_changes(piece_id, field, old_value, new_value, source, actor) values (v_piece, 'price', null, v_price::text, 'upload', p_actor);
        end if;
        perform stk_import_row(v_piece, r, v_file, true);
        if v_plan[v_i] in ('new', 'colour') then
          v_f := stk_fill_card(v_des->>'variant_id', r);   -- a design or colour the row created: its details fill the card
          n_fill := n_fill + v_f;
          if v_f > 0 then v_fill_models := v_fill_models || (v_des->>'model_id'); end if;
        end if;
      else
        insert into ops_upload_pending(brand_key, serial_key, brand, serial, row, file_name, actor)
          values (ops_brand_key(v_brand), upper(v_serial), v_brand, v_serial, r, v_file, p_actor)
        on conflict (brand_key, serial_key) do update set row = excluded.row, file_name = excluded.file_name, actor = excluded.actor, created_at = now(),
          brand = excluded.brand, serial = excluded.serial;
      end if;
    end loop;
    -- the to-order marks, as row by row (a colour two rows name: the later row's price and sizes)
    if cardinality(v_mark_var) > 0 then
      update cat_variants cv set to_order = true, order_price_uzs = u.p, order_sizes = u.s,
             to_order_since = case when cv.to_order then cv.to_order_since else now() end, to_order_by = p_actor, updated_at = now()
        from (select distinct on (m.v) m.v, m.p, m.s from unnest(v_mark_var, v_mark_price, v_mark_size) with ordinality m(v, p, s, o)
               order by m.v, m.o desc) u
       where cv.variant_id = u.v;
    end if;
    v_applied := true;
    v_from_pending := stk_apply_pending();
    -- a design created only by to-order rows of this file is not marked new (its new_since stays, so Catalogue loads
    -- keep it); one a piece row of the file also created stays new
    if cardinality(v_order_new) > 0 then
      update cat_models set is_new = false
       where model_id = any(v_order_new) and not (model_id = any(v_piece_new)) and is_new;
    end if;
    -- new designs and colours, and changed marks: found by search and filters at once, with their counts and their
    -- to-order prices (as at the end of cat_load)
    if cardinality(v_new_models) + cardinality(v_colour_models) + cardinality(v_order_models) > 0 or n_fill > 0 then
      perform pg_advisory_xact_lock(hashtext('cat_refresh_stock'));
      -- ord_5: the marks first, then the counts (each sets the design's rank and hidden flag from the other's columns, so
      -- the end is the same either way; in this order a new design is not hidden by the first and shown again by the
      -- second)
      perform cat_refresh_to_order(array(select distinct unnest(v_order_models || v_new_models || v_colour_models)));
      if cardinality(v_new_models) + cardinality(v_colour_models) > 0 then
        perform cat_refresh_stock(array(select distinct unnest(v_new_models || v_colour_models)));
      end if;
      -- the rebuilds drop their scratch tables "if exists": keep their notices out of the upload's answer
      k := current_setting('client_min_messages');
      perform set_config('client_min_messages', 'warning', true);
      -- the details the rows wrote reach the card (cat_attributes, and the names on the design) before the rebuilds;
      -- its scratch table lives to the end of the transaction, and its own facet rebuild is the one just below
      if n_fill > 0 then
        drop table if exists pg_temp._ov_new;
        v_tmp := coalesce(current_setting('cat.skip_v2', true), 'off');
        perform set_config('cat.skip_v2', 'on', true);
        perform cat_apply_overlay(array(select distinct unnest(v_fill_models)));   -- ord_5: the designs the rows filled
        perform set_config('cat.skip_v2', v_tmp, true);
      end if;
      -- the search text and v1 facets of the designs this apply changed (F2: not the whole catalogue)
      perform cat_rebuild_search(array(select distinct unnest(v_order_models || v_new_models || v_colour_models)));
      perform cat_rebuild_facets(array(select distinct unnest(v_order_models || v_new_models || v_colour_models)));
      perform cat_rebuild_facets_v2_safe();
      perform set_config('client_min_messages', k, true);
    end if;
  end if;

  if not p_apply then drop table pg_temp._stk_pass1_memo; end if;
  return jsonb_build_object('applied', v_applied, 'file_name', v_file, 'rows', to_jsonb(v_rowsa),
    'summary', jsonb_build_object('rows', jsonb_array_length(p->'rows'), 'update', n_update, 'same', n_same, 'pending', n_pending, 'error', n_error,
                                   'create', n_create, 'repriced', n_reprice)
                 -- only when there is one, so the summary of a file without pieces in transit is the same as before
                 || case when n_transit > 0 then jsonb_build_object('in_transit', n_transit) else '{}'::jsonb end
                 || case when n_arrived > 0 then jsonb_build_object('arrived', n_arrived) else '{}'::jsonb end
                 || case when n_order > 0 then jsonb_build_object('to_order', n_order) else '{}'::jsonb end
                 || case when n_off > 0 then jsonb_build_object('off_order', n_off) else '{}'::jsonb end
                 || case when cardinality(v_new_models) > 0
                         then jsonb_build_object('new_designs', (select count(distinct m) from unnest(v_new_models) m)) else '{}'::jsonb end
                 || case when cardinality(v_new_brands) > 0
                         then jsonb_build_object('new_brands', (select count(distinct b) from unnest(v_new_brands) b)) else '{}'::jsonb end
                 || case when cardinality(v_new_colours) > 0
                         then jsonb_build_object('new_colours', (select count(distinct c) from unnest(v_new_colours) c)) else '{}'::jsonb end,
    'waiting', (select count(*) from ops_upload_pending));
end $function$;
revoke execute on function public.stk_import(jsonb, text, boolean) from public, anon, authenticated;

-- 5. stk_fill_card (ord_3b's text, in full): the row's cells read into variables before the insert, the brand key
--    found only when the collection is looked up; otherwise unchanged.
create or replace function public.stk_fill_card(p_variant text, r jsonb) returns int
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  c jsonb := coalesce(r->'colibri', '{}'::jsonb); x jsonb := coalesce(r->'extra', '{}'::jsonb);
  v_cat text; v_g text; n int; v_have text[]; v_bkey text; v_coll text; v_brand text;
  v_name_ru text; v_name_en text; v_mname text; v_metal text; v_fine text; v_weight text; v_stones text; v_carat text; v_cert text;
  v_diam text; v_mov text; v_cmat text; v_sub text;
begin
  -- the design's category and brand, and the mirrored keys its own columns already hold
  select m.category, m.brand,
         array_remove(array[case when btrim(coalesce(m.name_en, '')) <> '' then 'name_en' end,
                            case when btrim(coalesce(m.name_ru, '')) <> '' then 'name_ru' end,
                            case when btrim(coalesce(m.model_name, '')) <> '' then 'model_name' end,
                            case when btrim(coalesce(m.collection, '')) <> '' then 'collection' end,
                            case when btrim(coalesce(m.subcategory, '')) <> '' then 'subcategory' end], null)
    into v_cat, v_brand, v_have
    from cat_variants v join cat_models m on m.model_id = v.model_id where v.variant_id = p_variant;
  if v_cat is null then return 0; end if;
  -- F5: the collection, in the brand's existing spelling (looked up only when the card can take it)
  v_coll := coalesce(stk_cell(x->>'collection'), stk_cell(c->>'Наименование коллекции'));
  if v_coll is not null and not ('collection' = any(v_have)) then
    v_bkey := ops_brand_key(v_brand);
    v_coll := stk_brand_collection(v_bkey, v_coll);
  end if;
  -- gender by its first letter, case folded (Cyrillic too); anything else is skipped
  v_g := stk_fold_word(c->>'Пол');
  v_g := case when v_g like 'ж%' or v_g like 'w%' or v_g like 'f%' then 'women'
              when v_g like 'м%' or v_g like 'm%' then 'men'
              when v_g like 'у%' or v_g like 'u%' then 'unisex' end;
  -- F4: the design's own gender (what the gender filters read; the values a Catalogue load writes), only when it has none
  if v_g is not null then
    update cat_models m set gender = v_g, updated_at = now()
      from cat_variants v where v.variant_id = p_variant and m.model_id = v.model_id and m.gender is null;
  end if;
  v_name_ru := stk_cell(c->>'Наименование товара (рус)'); v_name_en := stk_cell(c->>'Наименование товара (англ)');
  v_mname := stk_cell(x->>'model_name'); v_metal := stk_cell(x->>'metal'); v_fine := stk_cell(x->>'metal_purity');
  v_weight := stk_cell(x->>'metal_weight_g'); v_stones := coalesce(stk_cell(x->>'stones'), stk_cell(c->>'Камни'));
  v_carat := stk_cell(c->>'Вес, каратность и качество камней'); v_cert := stk_cell(x->>'certificate_no');
  v_diam := stk_cell(c->>'Диаметр'); v_mov := stk_cell(c->>'Механизм'); v_cmat := stk_cell(c->>'Материал'); v_sub := stk_cell(x->>'subcategory');
  insert into cat_overlay(variant_id, key, value, value_num, source, previous, flag)
  select p_variant, s.key, s.value,
         -- a number (dot or comma decimal), optionally followed by a plain unit: its value; else none
         case when s.key in ('metal_weight_g', 'case_diameter_mm') and s.value ~* '^[0-9]+([.,][0-9]+)?\s*(г|гр|g|gr|мм|mm)?\.?$'
              then replace(substring(s.value from '^[0-9]+(?:[.,][0-9]+)?'), ',', '.')::numeric end,
         'upload', null, 'unconfirmed'
    from (values
      (1, 'name_ru', v_name_ru),
      (2, 'name_en', v_name_en),
      (3, 'model_name', v_mname),
      (4, 'collection', v_coll),
      (5, 'gender', v_g),
      (6, 'metal', v_metal),
      (7, 'fineness', v_fine),
      (8, 'metal_weight_g', v_weight),
      (9, 'stones', v_stones),
      (10, 'total_stone_carat', v_carat),
      (11, 'certificate', v_cert),
      (12, 'case_diameter_mm', v_diam),
      (13, 'movement_type', v_mov),
      (14, 'case_material', v_cmat),
      (15, 'subcategory', v_sub)) s(ord, key, value)
    join cat_expected_keys e on e.category = v_cat and e.key = s.key
   where s.value is not null
     and not (s.key = any(v_have))
     and not exists (select 1 from cat_attributes a where a.variant_id = p_variant and a.key = s.key)
     and not exists (select 1 from cat_overlay o where o.variant_id = p_variant and o.key = s.key)
   order by s.ord
  on conflict (variant_id, key) do nothing;
  get diagnostics n = row_count;
  return n;
end $$;
revoke execute on function public.stk_fill_card(text, jsonb) from public, anon, authenticated;


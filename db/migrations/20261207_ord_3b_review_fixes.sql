-- To order, step 3a review fixes (one migration; the items are the fix wave's F-numbers).
--   F2. Upload speed for to-order rows. stk_row_design finds a design by the normalised brand key and reference
--       (ops_brand_key(brand), the reference upper-cased without anything but letters and digits): two expression
--       indexes (cat_models, cat_article_alias) match exactly what it compares, and it now writes the pattern as a
--       literal so the planner can use them (stk_new_design's "exists" and brand-spelling lookups use the same
--       expressions, so they use the index too). stk_order_key gains a form that takes the design already found;
--       stk_import finds each to-order or off-order row's design once (before pass 1) and pass 1 reuses it. A file may
--       carry at most 500 to-order rows (to order or off order): more is 'The file has more than 500 to-order rows.
--       Split it.' On apply, the search text and v1 facets are rebuilt for the designs the file changed only
--       (cat_rebuild_search(models), cat_rebuild_facets(models)). stk_import runs with jit off: the planner's estimates
--       for the whole-catalogue v2 facet rebuild cross the JIT thresholds, and compiling took 2-3 s of a 3-5 s load
--       on the measured catalogue, for queries that run in well under a second. Results (plan, preview rows, summary,
--       errors) are unchanged.
--   F3. cat_models.list_price_min_uzs / list_price_max_uzs (order prices for a design to order, piece prices
--       otherwise), kept by a row trigger and backfilled: catalogue-api's v1 price filter and sorts read them.
--   F4. stk_fill_card: a row's gender fills the design's empty gender column (never overwrites it).
--   F5. stk_brand_collection: a collection the brand has, written otherwise, takes the existing spelling
--       (stk_new_design, stk_fill_card).
--   F8. cat_models.hidden (made by to-order rows, off order, never a piece, not from Colibri): out of the Catalogue.
--   F9. stk_import: the first piece ever of a design the to-order rows created, loaded by the upload (in stock or in
--       transit), marks it new (is_new, new_since now, new_by), so its card gets checked.

-- F2. The design lookup's indexes: exactly the expressions stk_row_design compares.
create index if not exists cat_models_design_key
  on public.cat_models (public.ops_brand_key(brand), regexp_replace(upper(article), '[^0-9A-ZА-Я]', '', 'g'));
create index if not exists cat_article_alias_key
  on public.cat_article_alias (regexp_replace(upper(article), '[^0-9A-ZА-Я]', '', 'g'));

-- F2. stk_row_design (as the database has it after 20261204_upl_6_final_fixes.sql), the reference pattern written out
--     so both lookups use the indexes above; otherwise unchanged.
create or replace function public.stk_row_design(p_brand text, p_article text, r jsonb) returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $function$
declare v_models text[]; v_model text; v_vars text[]; v_code text := stk_cell(r->'colibri'->>'Код цвета'); v_name text := stk_cell(r->'colibri'->>'Наименование цвета');
  norm constant text := '[^0-9A-ZА-Я]'; v_alias text[]; v_bkey text; v_akey text;
begin
  if p_brand is null or p_article is null then return jsonb_build_object('reason', 'no_design'); end if;
  v_bkey := ops_brand_key(p_brand); v_akey := regexp_replace(upper(p_article), norm, '', 'g');
  select array_agg(distinct x.model_id) into v_models from (
    select m.model_id from cat_models m
     where ops_brand_key(m.brand) = v_bkey and regexp_replace(upper(m.article), '[^0-9A-ZА-Я]', '', 'g') = v_akey
    union
    select a.model_id from cat_article_alias a join cat_models m on m.model_id = a.model_id
     where ops_brand_key(m.brand) = v_bkey and regexp_replace(upper(a.article), '[^0-9A-ZА-Я]', '', 'g') = v_akey) x;
  if v_models is null then return jsonb_build_object('reason', 'no_design'); end if;
  if array_length(v_models, 1) > 1 then return jsonb_build_object('reason', 'design_unclear'); end if;
  v_model := v_models[1];
  select array_agg(variant_id) into v_vars from cat_variants where model_id = v_model;
  if v_vars is null then return jsonb_build_object('reason', 'colour_unclear'); end if;
  -- one colour with a colour code, and the row names another code: a new colour of the design (stk_new_colour)
  if array_length(v_vars, 1) = 1 and v_code is not null
     and exists (select 1 from cat_variants x where x.variant_id = v_vars[1] and nullif(btrim(x.colour_code), '') is not null
                   and upper(btrim(x.colour_code)) <> upper(btrim(v_code))) then
    return jsonb_build_object('reason', 'new_colour', 'model_id', v_model);
  end if;
  if array_length(v_vars, 1) > 1 and v_code is not null then
    select array_agg(variant_id) into v_vars from cat_variants where model_id = v_model and upper(btrim(colour_code)) = upper(v_code);
  end if;
  if coalesce(array_length(v_vars, 1), 0) <> 1 and v_name is not null then
    select array_agg(variant_id) into v_vars from cat_variants
     where model_id = v_model and lower(v_name) in (lower(btrim(colour_name_ru)), lower(btrim(colour_name_en)));
  end if;
  if coalesce(array_length(v_vars, 1), 0) <> 1 then
    -- a reference that is itself the alias of one colour
    select array_agg(distinct a.variant_id) into v_alias from cat_article_alias a
     where a.model_id = v_model and a.variant_id is not null and regexp_replace(upper(a.article), norm, '', 'g') = v_akey;
    if coalesce(array_length(v_alias, 1), 0) = 1 then v_vars := v_alias; end if;
  end if;
  if coalesce(array_length(v_vars, 1), 0) <> 1 then return jsonb_build_object('reason', 'colour_unclear', 'model_id', v_model); end if;
  return jsonb_build_object('model_id', v_model, 'variant_id', v_vars[1]);
end $function$;
revoke execute on function public.stk_row_design(text, text, jsonb) from public, anon, authenticated;

-- F2. stk_order_key with the design already found (d = stk_row_design of the row); the three-argument form finds it.
create function public.stk_order_key(p_brand text, p_article text, r jsonb, d jsonb) returns text
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare v_code text := upper(stk_cell(r->'colibri'->>'Код цвета'));
begin
  if d ? 'variant_id' then return 'V|' || (d->>'variant_id'); end if;
  if d->>'reason' = 'new_colour' then return 'C|' || (d->>'model_id') || '|' || coalesce(v_code, ''); end if;
  if d->>'reason' = 'no_design' and p_brand is not null and p_article is not null then
    return 'N|' || ops_brand_key(p_brand) || '|' || regexp_replace(upper(btrim(p_article)), '[^0-9A-ZА-Я]', '', 'g') || '|' || coalesce(v_code, '');
  end if;
  return null;
end $$;
revoke execute on function public.stk_order_key(text, text, jsonb, jsonb) from public, anon, authenticated;
create or replace function public.stk_order_key(p_brand text, p_article text, r jsonb) returns text
language sql stable security definer set search_path = public, pg_temp as $$
  select public.stk_order_key(p_brand, p_article, r, public.stk_row_design(p_brand, p_article, r));
$$;
revoke execute on function public.stk_order_key(text, text, jsonb) from public, anon, authenticated;

-- F2. The search text and the v1 facets of some designs only: cat_rebuild_search(models) and cat_rebuild_facets(models)
--     are the whole-catalogue functions with a scope (null: every design); the no-argument forms now call them with
--     null, so there is one text of each. stk_import's apply rebuilds only the designs it created, gave a colour or
--     whose mark changed (the only designs whose search text and facets an upload changes); the v2 cache stays a whole
--     rebuild (cat_rebuild_facets_v2_safe, as before).
do $do$
declare d text; n text;
begin
  d := pg_get_functiondef('public.cat_rebuild_facets()'::regprocedure);
  n := replace(d, 'FUNCTION public.cat_rebuild_facets()', 'FUNCTION public.cat_rebuild_facets(p_models text[])');
  n := replace(n, 'for r in select m.model_id, m.material, m.category from cat_models m loop',
                  'for r in select m.model_id, m.material, m.category from cat_models m where p_models is null or m.model_id = any(p_models) loop');
  n := replace(n, $s$update cat_models set size_keys = '{}' where size_keys <> '{}';$s$,
                  $s$update cat_models set size_keys = '{}' where size_keys <> '{}' and (p_models is null or model_id = any(p_models));$s$);
  n := replace(n, $s$   where s.model_id = m.model_id;$s$, $s$   where s.model_id = m.model_id and (p_models is null or m.model_id = any(p_models));$s$);
  if position('cat_rebuild_facets(p_models text[])' in n) = 0 or position('from cat_models m where p_models is null or m.model_id = any(p_models) loop' in n) = 0
     or position($s$where size_keys <> '{}' and (p_models is null$s$ in n) = 0 or position('where s.model_id = m.model_id and (p_models is null' in n) = 0 then
    raise exception 'ord_3b: cat_rebuild_facets(models) not made as expected';
  end if;
  execute n;

  d := pg_get_functiondef('public.cat_rebuild_search()'::regprocedure);
  n := replace(d, 'FUNCTION public.cat_rebuild_search()', 'FUNCTION public.cat_rebuild_search(p_models text[])');
  n := replace(n, $s$  )) where true;$s$, $s$  )) where p_models is null or m.model_id = any(p_models);$s$);
  if position('cat_rebuild_search(p_models text[])' in n) = 0 or position(')) where p_models is null or m.model_id = any(p_models);' in n) = 0 then
    raise exception 'ord_3b: cat_rebuild_search(models) not made as expected';
  end if;
  execute n;
end $do$;
revoke execute on function public.cat_rebuild_facets(text[]) from public, anon, authenticated;
revoke execute on function public.cat_rebuild_search(text[]) from public, anon, authenticated;
create or replace function public.cat_rebuild_facets() returns void
language sql security definer set search_path = public as $$ select public.cat_rebuild_facets(null::text[]); $$;
create or replace function public.cat_rebuild_search() returns void
language sql security definer set search_path = public as $$ select public.cat_rebuild_search(null::text[]); $$;

-- F3. The price a design is listed and sorted by in the old (v1) engine: cat_models.list_price_min_uzs /
--     list_price_max_uzs are the order prices of a design to order with nothing in the boutique or in transit
--     (avail_rank 2), and the piece prices (price_min_uzs / price_max_uzs) otherwise. Plain columns kept by a row
--     trigger, so every writer keeps them (cat_refresh_to_order and cat_refresh_stock set the rank and prices; a
--     Catalogue load and its copies write whole rows); backfilled here. catalogue-api's v1 price filter and price sorts
--     read them.
alter table public.cat_models add column list_price_min_uzs bigint, add column list_price_max_uzs bigint;
comment on column public.cat_models.list_price_min_uzs is 'Price the design is listed by: order_price_min_uzs when avail_rank = 2, else price_min_uzs (trigger cat_models_list_price).';
comment on column public.cat_models.list_price_max_uzs is 'Price the design is listed by: order_price_max_uzs when avail_rank = 2, else price_max_uzs (trigger cat_models_list_price).';
create function public.cat_models_list_price() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  new.list_price_min_uzs := case when new.avail_rank = 2 then new.order_price_min_uzs else new.price_min_uzs end;
  new.list_price_max_uzs := case when new.avail_rank = 2 then new.order_price_max_uzs else new.price_max_uzs end;
  return new;
end $$;
revoke execute on function public.cat_models_list_price() from public, anon, authenticated;
-- after cat_models_is_new_default (triggers fire in name order), which sets avail_rank on an insert without it
create trigger cat_models_list_price before insert or update of price_min_uzs, price_max_uzs, order_price_min_uzs, order_price_max_uzs,
  avail_rank, list_price_min_uzs, list_price_max_uzs on public.cat_models
  for each row execute function public.cat_models_list_price();
update public.cat_models set list_price_min_uzs = null where true;   -- the trigger fills both

-- F5. A collection the brand already has, written otherwise (case, spaces; Cyrillic too, by stk_fold_word, as the
--     local database cannot fold it with lower()), takes the spelling the Catalogue has (its most used), else the one
--     a design created earlier by this upload gave it; else the value as written. stk_new_design and stk_fill_card
--     use it for the collection.
create function public.stk_brand_collection(p_bkey text, p_coll text) returns text
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare v_c text := stk_cell(p_coll); v_fold text; v text;
begin
  if v_c is null or p_bkey is null then return v_c; end if;
  -- written as the Catalogue has it already (the usual case): nothing to fold
  if exists (select 1 from cat_models m where ops_brand_key(m.brand) = p_bkey and m.collection = v_c) then return v_c; end if;
  v_fold := stk_fold_word(v_c);
  -- the brand's collections once each (folding is slow: a loop over the Cyrillic letters)
  select g.c into v
    from (select m.collection c, count(*) n from cat_models m where ops_brand_key(m.brand) = p_bkey and m.collection is not null group by m.collection) g
   where stk_fold_word(g.c) = v_fold order by g.n desc, g.c limit 1;
  if v is null and to_regclass('pg_temp._stk_new_designs') is not null then
    select n.collection into v from _stk_new_designs n where n.brand_key = p_bkey and stk_fold_word(n.collection) = v_fold order by n.model_id limit 1;
  end if;
  return coalesce(v, v_c);
end $$;
revoke execute on function public.stk_brand_collection(text, text) from public, anon, authenticated;

do $do$
declare d text; n text;
begin
  d := pg_get_functiondef('public.stk_new_design(text,text,jsonb,text,boolean)'::regprocedure);
  n := replace(d, $s$v_retail, stk_cell(r->'extra'->>'model_name'), stk_cell(r->'extra'->>'collection'))$s$,
                  $s$v_retail, stk_cell(r->'extra'->>'model_name'), stk_brand_collection(v_bkey, r->'extra'->>'collection'))$s$);
  if n = d or position('stk_brand_collection(v_bkey' in n) = 0 then raise exception 'ord_3b: stk_new_design not patched as expected'; end if;
  execute n;
end $do$;

-- F4, F5. stk_fill_card (20261207_ord_2_fill_card.sql's text, in full): the row's gender also fills the design's own
--     gender column (cat_models.gender, what both gender filters read) when it is empty, never overwritten (F4); the
--     collection takes the brand's existing spelling (F5, stk_brand_collection).
create or replace function public.stk_fill_card(p_variant text, r jsonb) returns int
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  c jsonb := coalesce(r->'colibri', '{}'::jsonb); x jsonb := coalesce(r->'extra', '{}'::jsonb);
  v_cat text; v_g text; n int; v_have text[]; v_bkey text; v_coll text;
begin
  -- the design's category and brand, and the mirrored keys its own columns already hold
  select m.category, ops_brand_key(m.brand),
         array_remove(array[case when btrim(coalesce(m.name_en, '')) <> '' then 'name_en' end,
                            case when btrim(coalesce(m.name_ru, '')) <> '' then 'name_ru' end,
                            case when btrim(coalesce(m.model_name, '')) <> '' then 'model_name' end,
                            case when btrim(coalesce(m.collection, '')) <> '' then 'collection' end,
                            case when btrim(coalesce(m.subcategory, '')) <> '' then 'subcategory' end], null)
    into v_cat, v_bkey, v_have
    from cat_variants v join cat_models m on m.model_id = v.model_id where v.variant_id = p_variant;
  if v_cat is null then return 0; end if;
  -- F5: the collection, in the brand's existing spelling (looked up only when the card can take it)
  v_coll := coalesce(stk_cell(x->>'collection'), stk_cell(c->>'Наименование коллекции'));
  if v_coll is not null and not ('collection' = any(v_have)) then v_coll := stk_brand_collection(v_bkey, v_coll); end if;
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
  insert into cat_overlay(variant_id, key, value, value_num, source, previous, flag)
  select p_variant, s.key, s.value,
         -- a number (dot or comma decimal), optionally followed by a plain unit: its value; else none
         case when s.key in ('metal_weight_g', 'case_diameter_mm') and s.value ~* '^[0-9]+([.,][0-9]+)?\s*(г|гр|g|gr|мм|mm)?\.?$'
              then replace(substring(s.value from '^[0-9]+(?:[.,][0-9]+)?'), ',', '.')::numeric end,
         'upload', null, 'unconfirmed'
    from (values
      (1, 'name_ru', stk_cell(c->>'Наименование товара (рус)')),
      (2, 'name_en', stk_cell(c->>'Наименование товара (англ)')),
      (3, 'model_name', stk_cell(x->>'model_name')),
      (4, 'collection', v_coll),
      (5, 'gender', v_g),
      (6, 'metal', stk_cell(x->>'metal')),
      (7, 'fineness', stk_cell(x->>'metal_purity')),
      (8, 'metal_weight_g', stk_cell(x->>'metal_weight_g')),
      (9, 'stones', coalesce(stk_cell(x->>'stones'), stk_cell(c->>'Камни'))),
      (10, 'total_stone_carat', stk_cell(c->>'Вес, каратность и качество камней')),
      (11, 'certificate', stk_cell(x->>'certificate_no')),
      (12, 'case_diameter_mm', stk_cell(c->>'Диаметр')),
      (13, 'movement_type', stk_cell(c->>'Механизм')),
      (14, 'case_material', stk_cell(c->>'Материал')),
      (15, 'subcategory', stk_cell(x->>'subcategory'))) s(ord, key, value)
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

-- F8. A design taken off order that the boutique never held is hidden from the Catalogue (owner, 2 Dec 2026).
--     cat_models.hidden: no colour marked to order, never a piece in ops_pieces (any state, sold included), created by
--     the stock upload (new_since set) and never loaded from Colibri (import_run null). The upload's designs that never
--     had a piece are exactly those its to-order rows created (a piece row creates its piece in the same load), so no
--     new origin column is needed. Kept by cat_refresh_hidden(models), which cat_refresh_to_order and cat_refresh_stock
--     run at their end (so: marks, pieces, and a Catalogue load, which ends with both for every design). A hidden design
--     stays in the database (a Catalogue load keeps it: new_since is set) and comes back by itself when a colour is
--     marked again or a piece arrives. Filtered out of: the v2 cache (cat_rebuild_facets_v2's candidates: lists, counts,
--     facets, search), the start screen's tiles (cat_reference), and catalogue-api's v1 list, model page and links.
alter table public.cat_models add column hidden boolean not null default false;
comment on column public.cat_models.hidden is 'Not shown in the Catalogue: made by to-order rows, off order, never a piece, not from Colibri (cat_refresh_hidden).';

create function public.cat_refresh_hidden(p_models text[]) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  update cat_models m set hidden = x.h
    from (select m2.model_id,
                 (not m2.to_order and m2.new_since is not null and m2.import_run is null
                  and not exists (select 1 from ops_pieces o where o.model_id = m2.model_id)) h
            from cat_models m2 where p_models is null or m2.model_id = any(p_models)) x
   where m.model_id = x.model_id and m.hidden is distinct from x.h;
  if found then update cat_facet_revision set dirty = true where singleton and not dirty; end if;
end $$;
revoke execute on function public.cat_refresh_hidden(text[]) from public, anon, authenticated;

-- a row inserted without the column (a Catalogue load's payload, a copy) is not hidden; cat_models_is_new_default from
-- 20261207_ord_1_mark_upload.sql, in full, plus that line
create or replace function public.cat_models_is_new_default() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  new.is_new := coalesce(new.is_new, false);
  new.to_order := coalesce(new.to_order, false);
  new.avail_rank := coalesce(new.avail_rank, public.cat_avail_rank(new.in_stock, new.qty_transit, new.to_order));
  new.hidden := coalesce(new.hidden, false);
  return new;
end $$;
revoke execute on function public.cat_models_is_new_default() from public, anon, authenticated;

do $do$
declare d text; n text;
begin
  d := pg_get_functiondef('public.cat_refresh_to_order(text[])'::regprocedure);
  n := replace(d, $s$  if found then update cat_facet_revision set dirty = true where singleton and not dirty; end if;
end $s$, $s$  if found then update cat_facet_revision set dirty = true where singleton and not dirty; end if;
  perform cat_refresh_hidden(p_models);   -- F8: off order and never held: hidden
end $s$);
  if n = d or position('perform cat_refresh_hidden(p_models);' in n) = 0 then raise exception 'ord_3b: cat_refresh_to_order not patched as expected'; end if;
  execute n;

  d := pg_get_functiondef('public.cat_refresh_stock(text[])'::regprocedure);
  n := replace(d, $s$  update cat_facet_revision set dirty = true where singleton and not dirty;
  return n;$s$, $s$  update cat_facet_revision set dirty = true where singleton and not dirty;
  perform cat_refresh_hidden(p_models);   -- F8: a piece arrives: shown again
  return n;$s$);
  if n = d or position('perform cat_refresh_hidden(p_models);' in n) = 0 then raise exception 'ord_3b: cat_refresh_stock not patched as expected'; end if;
  execute n;

  -- the v2 cache: a hidden design is no candidate (so not in any list, count, facet or search)
  d := pg_get_functiondef('public.cat_rebuild_facets_v2()'::regprocedure);
  n := replace(d, $s$  from normalised n join public.cat_models m using(model_id)
)
  insert into public.cat_filter_candidates_v2$s$, $s$  from normalised n join public.cat_models m using(model_id)
  where not m.hidden
)
  insert into public.cat_filter_candidates_v2$s$);
  if n = d or position('where not m.hidden' in n) = 0 then raise exception 'ord_3b: cat_rebuild_facets_v2 not patched as expected'; end if;
  execute n;

  -- the start screen's tiles and counts
  d := pg_get_functiondef('public.cat_reference()'::regprocedure);
  n := replace(d, 'from cat_models', 'from (select * from cat_models where not hidden) cat_models');
  if regexp_count(d, 'from cat_models') < 8 or regexp_count(n, 'from \(select \* from cat_models where not hidden\) cat_models') <> regexp_count(d, 'from cat_models') then
    raise exception 'ord_3b: cat_reference not patched as expected';
  end if;
  execute n;
end $do$;

do $do$ begin perform public.cat_refresh_hidden(null); perform public.cat_rebuild_facets_v2_safe(); end $do$;

-- stk_import (20261207_ord_2_fill_card.sql's text, in full) with the fixes of this wave (F2: design found once, the
-- 500-row cap, the scoped search and facet rebuilds; F9: the first piece ever of a design the to-order rows created
-- marks it new).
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

  -- the to-order and off-order rows: at most 500 a file; each one's design and colour is found once, here (v_odes,
  -- by row), and pass 1 uses it; the colours they name: two rows naming one colour are both errors (order_repeated)
  for r in select * from jsonb_array_elements(p->'rows') loop
    begin v_status := stk_row_status(r);
    exception when raise_exception then v_status := null;
    end;
    v_des := null;
    if v_status in ('to_order', 'off_order') then
      n_ordrows := n_ordrows + 1;
      if n_ordrows > 500 then raise exception 'The file has more than 500 to-order rows. Split it.'; end if;
      v_brand := stk_cell(r->'colibri'->>'Бренд'); v_article := stk_cell(r->'colibri'->>'Артикул');
      v_des := stk_row_design(v_brand, v_article, r);
      v_key := stk_order_key(v_brand, v_article, r, v_des);
      if v_key is not null then v_ocount := v_ocount || jsonb_build_object(v_key, coalesce((v_ocount->>v_key)::int, 0) + 1); end if;
    end if;
    v_odes := array_append(v_odes, v_des);
  end loop;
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
    begin v_status := stk_row_status(r);
    exception when raise_exception then v_err := v_err || jsonb_build_array(jsonb_build_object('code', sqlerrm));
    end;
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
      if coalesce((v_ocount->>stk_order_key(v_brand, v_article, r, v_odes[v_j]))::int, 0) > 1 then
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
      v_rows := v_rows || jsonb_build_array(jsonb_build_object('row', r->'row', 'brand', v_brand, 'serial', v_serial, 'article', v_article, 'status', 'error', 'errors', v_err));
    elsif v_status = 'to_order' then
      -- the mark on the colour: 'same' when the colour is marked with this price and these sizes already
      v_rowdes := v_des;
      if v_nd is null and v_nc is null
         and exists (select 1 from cat_variants cv where cv.variant_id = v_des->>'variant_id' and cv.to_order
                       and cv.order_price_uzs is not distinct from v_price and cv.order_sizes is not distinct from v_size) then
        n_same := n_same + 1;
        v_plan := v_plan || 'same'::text;
        v_rows := v_rows || jsonb_build_array(jsonb_build_object('row', r->'row', 'brand', v_brand, 'serial', v_serial, 'article', v_article, 'status', 'same',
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
        v_rows := v_rows || jsonb_build_array(jsonb_build_object('row', r->'row', 'brand', v_brand, 'serial', v_serial, 'article', v_article, 'status', 'order',
                                                'model_id', v_des->>'model_id', 'variant_id', v_des->>'variant_id',
                                                'order_price_uzs', v_price, 'order_sizes', v_size) || v_newrow);
      end if;
    elsif v_status = 'off_order' then
      -- the mark comes off: 'same' when the colour is not marked
      v_rowdes := v_des;
      if exists (select 1 from cat_variants cv where cv.variant_id = v_des->>'variant_id' and cv.to_order) then
        n_off := n_off + 1;
        v_plan := v_plan || 'order_off'::text;
        v_rows := v_rows || jsonb_build_array(jsonb_build_object('row', r->'row', 'brand', v_brand, 'serial', v_serial, 'article', v_article, 'status', 'order_off',
                                                'model_id', v_des->>'model_id', 'variant_id', v_des->>'variant_id'));
      else
        n_same := n_same + 1;
        v_plan := v_plan || 'same'::text;
        v_rows := v_rows || jsonb_build_array(jsonb_build_object('row', r->'row', 'brand', v_brand, 'serial', v_serial, 'article', v_article, 'status', 'same',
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
        v_rows := v_rows || jsonb_build_array(jsonb_build_object('row', r->'row', 'brand', v_brand, 'serial', v_serial, 'article', v_article, 'status', 'same',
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
        v_rows := v_rows || jsonb_build_array(jsonb_build_object('row', r->'row', 'brand', v_brand, 'serial', v_serial, 'article', v_article, 'status', 'create',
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
        v_rows := v_rows || jsonb_build_array(jsonb_build_object('row', r->'row', 'brand', v_brand, 'serial', v_serial, 'article', v_article, 'status', 'create',
                                                'model_id', v_des->>'model_id', 'variant_id', v_des->>'variant_id', 'price_uzs', v_price,
                                                'state', v_status, 'serial_pending', false) || v_newrow);
      else
        n_pending := n_pending + 1;
        v_plan := v_plan || 'pending'::text;
        v_rows := v_rows || jsonb_build_array(jsonb_build_object('row', r->'row', 'brand', v_brand, 'serial', v_serial, 'article', v_article, 'status', 'pending', 'reason', v_des->>'reason'));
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
        v_rows := v_rows || jsonb_build_array(jsonb_build_object('row', r->'row', 'brand', v_brand, 'serial', v_serial, 'article', v_article, 'status', 'same', 'piece_id', v_piece, 'warnings', v_res->'warnings'));
      else
        n_update := n_update + 1;
        -- an arrival names its piece: pass 2 finds a piece without its serial by this, not by the row's serial
        v_plan := v_plan || case when v_arrive then 'arrive:' || v_piece::text else 'update' end;
        v_rows := v_rows || jsonb_build_array(jsonb_build_object('row', r->'row', 'brand', v_brand, 'serial', v_serial, 'article', v_article, 'status', 'update', 'piece_id', v_piece)
                                              || v_res || case when v_pc is not null then jsonb_build_object('price', v_pc) else '{}'::jsonb end
                                              || case when v_arrive then '{"arrives":true}'::jsonb else '{}'::jsonb end);
      end if;
    end if;
    v_pdes := array_append(v_pdes, v_rowdes);
  end loop;

  -- pass 2
  if p_apply then
    if n_error > 0 then raise exception 'The file has % row(s) with errors. Nothing was loaded: fix them and upload again.', n_error; end if;
    for r, v_i in select e.value, e.ord from jsonb_array_elements(p->'rows') with ordinality e(value, ord) loop
      x := coalesce(r->'extra', '{}'::jsonb);
      v_brand := stk_cell(r->'colibri'->>'Бренд'); v_serial := stk_cell(r->'colibri'->>'Серийный номер');
      v_status := stk_row_status(r); v_piece := null;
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
        update cat_variants cv set to_order = true, order_price_uzs = stk_row_price(r), order_sizes = stk_cell(r->'colibri'->>'Размер'),
               to_order_since = case when cv.to_order then cv.to_order_since else now() end, to_order_by = p_actor, updated_at = now()
         where cv.variant_id = v_des->>'variant_id';
        v_order_models := v_order_models || (v_des->>'model_id');
        n_fill := n_fill + stk_fill_card(v_des->>'variant_id', r);   -- the row's details fill the card's empty fields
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
          n_fill := n_fill + stk_fill_card(v_des->>'variant_id', r);   -- a design or colour the row created: its details fill the card
        end if;
      else
        insert into ops_upload_pending(brand_key, serial_key, brand, serial, row, file_name, actor)
          values (ops_brand_key(v_brand), upper(v_serial), v_brand, v_serial, r, v_file, p_actor)
        on conflict (brand_key, serial_key) do update set row = excluded.row, file_name = excluded.file_name, actor = excluded.actor, created_at = now(),
          brand = excluded.brand, serial = excluded.serial;
      end if;
    end loop;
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
      if cardinality(v_new_models) + cardinality(v_colour_models) > 0 then
        perform cat_refresh_stock(array(select distinct unnest(v_new_models || v_colour_models)));
      end if;
      perform cat_refresh_to_order(array(select distinct unnest(v_order_models || v_new_models || v_colour_models)));
      -- the rebuilds drop their scratch tables "if exists": keep their notices out of the upload's answer
      k := current_setting('client_min_messages');
      perform set_config('client_min_messages', 'warning', true);
      -- the details the rows wrote reach the card (cat_attributes, and the names on the design) before the rebuilds;
      -- its scratch table lives to the end of the transaction, and its own facet rebuild is the one just below
      if n_fill > 0 then
        drop table if exists pg_temp._ov_new;
        v_tmp := coalesce(current_setting('cat.skip_v2', true), 'off');
        perform set_config('cat.skip_v2', 'on', true);
        perform cat_apply_overlay();
        perform set_config('cat.skip_v2', v_tmp, true);
      end if;
      -- the search text and v1 facets of the designs this apply changed (F2: not the whole catalogue)
      perform cat_rebuild_search(array(select distinct unnest(v_order_models || v_new_models || v_colour_models)));
      perform cat_rebuild_facets(array(select distinct unnest(v_order_models || v_new_models || v_colour_models)));
      perform cat_rebuild_facets_v2_safe();
      perform set_config('client_min_messages', k, true);
    end if;
  end if;

  return jsonb_build_object('applied', v_applied, 'file_name', v_file, 'rows', v_rows,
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

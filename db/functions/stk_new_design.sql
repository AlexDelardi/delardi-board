-- public.stk_new_design(p_brand text, p_article text, r jsonb, p_actor text, p_apply boolean)
-- Generated from the database by db/dev/export_functions.sh. Change the function here, then make the migration
-- with db/dev/make_paste.sh — see db/functions/README.md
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
grant execute on function public.stk_new_design(text, text, jsonb, text, boolean) to service_role;

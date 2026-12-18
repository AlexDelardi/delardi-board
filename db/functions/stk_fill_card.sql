-- public.stk_fill_card(p_variant text, r jsonb)
-- Generated from the database by db/dev/export_functions.sh. Change the function here, then make the migration
-- with db/dev/make_paste.sh — see db/functions/README.md
CREATE OR REPLACE FUNCTION public.stk_fill_card(p_variant text, r jsonb)
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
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
end $function$;
revoke execute on function public.stk_fill_card(text, jsonb) from public, anon, authenticated;
grant execute on function public.stk_fill_card(text, jsonb) to service_role;

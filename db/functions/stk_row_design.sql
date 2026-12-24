-- public.stk_row_design(p_brand text, p_article text, r jsonb)
-- Generated from the database by db/dev/export_functions.sh. Change the function here, then make the migration
-- with db/dev/make_paste.sh — see db/functions/README.md
CREATE OR REPLACE FUNCTION public.stk_row_design(p_brand text, p_article text, r jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare v_models text[]; v_model text; v_vars text[]; v_code text := stk_cell(r->'colibri'->>'Код цвета'); v_name text := stk_cell(r->'colibri'->>'Наименование цвета');
  norm constant text := '[^0-9A-ZА-Я]'; v_alias text[]; v_bkey text; v_akey text; v_short jsonb;
begin
  if p_brand is null or p_article is null then return jsonb_build_object('reason', 'no_design'); end if;
  v_bkey := ops_brand_key(p_brand); v_akey := regexp_replace(upper(p_article), norm, '', 'g');
  -- Fabio writes a ring's size at the end of some references (ZZ901#NAVOBLU13). When we have the reference without it,
  -- the piece is of that one and the size is the piece's, also when the long one came into the Catalogue later (from
  -- Colibri): the same file must mean the same pieces every time. A to-order row is not a piece: it stays as written.
  if v_bkey = 'fabiocollection' and p_article ~ '#.*[A-Za-z]\s*[0-9]{2}\s*$'
     and coalesce(lower(stk_cell(r->'extra'->>'status')), '') !~ 'заказ|order' then
    v_short := stk_row_design(p_brand, regexp_replace(p_article, '\s*[0-9]{2}\s*$', ''), r);
    if v_short ? 'model_id' then return v_short || jsonb_build_object('size', substring(p_article from '([0-9]{2})\s*$')); end if;
  end if;
  -- the designs Colibri still sends, if any has this reference; else the gone ones (a gone twin of a live design is
  -- never the match, and never makes the match unclear)
  select coalesce(array_agg(distinct x.model_id) filter (where x.gone_since is null), array_agg(distinct x.model_id)) into v_models from (
    select m.model_id, m.gone_since from cat_models m
     where ops_brand_key(m.brand) = v_bkey and regexp_replace(upper(m.article), '[^0-9A-ZА-Я]', '', 'g') = v_akey
    union
    select a.model_id, m.gone_since from cat_article_alias a join cat_models m on m.model_id = a.model_id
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
grant execute on function public.stk_row_design(text, text, jsonb) to service_role;

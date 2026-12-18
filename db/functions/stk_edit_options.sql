-- public.stk_edit_options(p_piece uuid, p_q text, p_model text)
-- Generated from the database by db/dev/export_functions.sh. Change the function here, then make the migration
-- with db/dev/make_paste.sh — see db/functions/README.md
CREATE OR REPLACE FUNCTION public.stk_edit_options(p_piece uuid, p_q text DEFAULT NULL::text, p_model text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare o ops_pieces%rowtype; v_q text := lower(btrim(coalesce(p_q, ''))); v_model text := btrim(coalesce(p_model, ''));
begin
  select * into o from ops_pieces where piece_id = p_piece;
  if not found then return jsonb_build_object('colours', '[]'::jsonb, 'designs', '[]'::jsonb, 'design_colours', '[]'::jsonb); end if;
  return jsonb_build_object(
    'colours', coalesce((select jsonb_agg(jsonb_build_object('variant_id', v.variant_id, 'colour_code', v.colour_code,
                  'colour_name_en', v.colour_name_en) order by v.sort_order, v.variant_id)
                from cat_variants v where v.model_id = o.model_id), '[]'::jsonb),
    'designs', case when length(v_q) < 2 then '[]'::jsonb else coalesce((
      select jsonb_agg(jsonb_build_object('model_id', d.model_id, 'article', d.article, 'model_name', d.model_name,
                  'collection', d.collection) order by d.article, d.model_id)
        from (select * from cat_models m where ops_brand_key(m.brand) = ops_brand_key(o.brand)
                 and (position(v_q in lower(m.article)) > 0 or position(v_q in lower(coalesce(m.model_name, ''))) > 0)
               order by m.article, m.model_id limit 20) d), '[]'::jsonb) end,
    'design_colours', case when v_model = '' then '[]'::jsonb else coalesce((
      select jsonb_agg(jsonb_build_object('variant_id', v.variant_id, 'colour_code', v.colour_code,
                  'colour_name_en', v.colour_name_en) order by v.sort_order, v.variant_id)
        from cat_variants v join cat_models m on m.model_id = v.model_id
       where v.model_id = v_model and ops_brand_key(m.brand) = ops_brand_key(o.brand)), '[]'::jsonb) end);
end $function$;
revoke execute on function public.stk_edit_options(uuid, text, text) from public, anon, authenticated;
grant execute on function public.stk_edit_options(uuid, text, text) to service_role;

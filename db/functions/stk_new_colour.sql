-- public.stk_new_colour(p_model text, r jsonb, p_apply boolean)
-- Generated from the database by db/dev/export_functions.sh. Change the function here, then make the migration
-- with db/dev/make_paste.sh — see db/functions/README.md
CREATE OR REPLACE FUNCTION public.stk_new_colour(p_model text, r jsonb, p_apply boolean)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare
  v_code text := upper(stk_cell(r->'colibri'->>'Код цвета'));
  v_cname text := stk_cell(r->'colibri'->>'Наименование цвета');
  v_variant text; v record;
begin
  if p_model is null or v_code is null or not exists (select 1 from cat_models where model_id = p_model) then
    return '{"errors":[{"code":"colour_unclear"}]}'::jsonb;
  end if;
  v_variant := p_model || '-' || stk_id_safe(v_code);
  select * into v from cat_variants where variant_id = v_variant;
  if found then
    -- this file's earlier row created it; any other variant with that id is not ours to attach to
    if v.model_id <> p_model or upper(btrim(coalesce(v.colour_code, ''))) <> v_code then
      return '{"errors":[{"code":"design_id_taken"}]}'::jsonb;
    end if;
  elsif p_apply then
    insert into cat_variants(variant_id, model_id, colour_code, colour_name_ru, in_stock, sources, confidence, sort_order)
      values (v_variant, p_model, v_code, v_cname, false, '{upload}', 'low',
              coalesce((select max(sort_order) from cat_variants where model_id = p_model), 0) + 1);
    update cat_models set variant_count = (select count(*) from cat_variants where model_id = p_model), updated_at = now()
     where model_id = p_model;
  end if;
  return jsonb_build_object('model_id', p_model, 'variant_id', v_variant, 'new_colour', true);
end $function$;
revoke execute on function public.stk_new_colour(text, jsonb, boolean) from public, anon, authenticated;
grant execute on function public.stk_new_colour(text, jsonb, boolean) to service_role;

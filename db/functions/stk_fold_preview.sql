-- public.stk_fold_preview(p_rows jsonb, p_plan text[], p_des jsonb[], p_actor text)
-- Generated from the database by db/dev/export_functions.sh. Change the function here, then make the migration
-- with db/dev/make_paste.sh — see db/functions/README.md
CREATE OR REPLACE FUNCTION public.stk_fold_preview(p_rows jsonb, p_plan text[], p_des jsonb[], p_actor text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
 SET lock_timeout TO '3s'
AS $function$
-- What cat_fold_take will say when this file is loaded. The file's new designs and colours are made, their cards filled
-- and the rule run exactly as the load does it, and then all of it is undone: the block below always ends in an
-- exception. Null when it cannot be told (a load is running, or a fault): the preview is shown without it.
declare r jsonb; i int; v jsonb; v_take jsonb; v_ids text[] := '{}'; v_ord boolean; v_price bigint;
begin
  begin
    perform set_config('client_min_messages', 'error', true), set_config('cat.skip_v2', 'on', true);
    for r, i in select e.value, e.ord from jsonb_array_elements(p_rows) with ordinality e(value, ord) loop
      continue when p_plan[i] is null or p_plan[i] not in ('new', 'colour', 'create', 'order', 'order_new', 'order_colour');
      v_ord := p_plan[i] like 'order%'; v_price := stk_row_price(r);
      v := case when p_plan[i] in ('new', 'order_new') then stk_new_design(stk_cell(r->'colibri'->>'Бренд'), stk_cell(r->'colibri'->>'Артикул'), r, p_actor, true)
                when p_plan[i] in ('colour', 'order_colour') then stk_new_colour(p_des[i]->>'model_id', r, true)
                else p_des[i] end;
      continue when not coalesce(v ? 'variant_id', false);
      -- what the refresh at the end of a load would leave: the marks, and the price of what is in stock
      if v_ord then update cat_variants set to_order = true, order_price_uzs = v_price where variant_id = v->>'variant_id'; end if;
      update cat_models set to_order = to_order or v_ord, in_stock = in_stock or not v_ord,
             price_max_uzs = case when v_ord or v_price is null then price_max_uzs when in_stock then greatest(price_max_uzs, v_price) else v_price end where model_id = v->>'model_id';
      if p_plan[i] not in ('create') then perform stk_fill_card(v->>'variant_id', r); end if;
      v_ids := v_ids || (v->>'model_id');
    end loop;
    if cardinality(v_ids) > 0 then
      v_ids := array(select distinct u from unnest(v_ids) u);
      drop table if exists pg_temp._ov_new;
      perform cat_apply_overlay(v_ids);
      perform cat_rebuild_facets(v_ids);
      v_take := cat_fold_take(v_ids);
    else v_take := '{}'; end if;
    raise exception using errcode = 'ZZF01';
  exception
    when sqlstate 'ZZF01' then return v_take;
    when others then return null;
  end;
end $function$;
revoke execute on function public.stk_fold_preview(jsonb, text[], jsonb[], text) from public, anon, authenticated;
grant execute on function public.stk_fold_preview(jsonb, text[], jsonb[], text) to service_role;

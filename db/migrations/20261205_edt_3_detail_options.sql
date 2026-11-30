-- Stock editor mode, fix round 1.
--   stk_piece_detail: the piece also carries variant_id, model_id, shipment and arrived_on (shipped_on was already
--     there), so the sheet knows the values it is correcting. stk_piece_list / stk_export are not changed.
--   stk_edit_options(piece, q, model): the two-argument function is replaced; with a design of the piece's brand in
--     `model` the answer also lists that design's colours as "design_colours" ([] without a model, for an unknown
--     design and for one of another brand).
do $do$
declare d text; n text;
begin
  d := pg_get_functiondef('public.stk_piece_detail(uuid)'::regprocedure);
  n := replace(d, '''shipped_on'', o.shipped_on,',
                  '''shipped_on'', o.shipped_on, ''variant_id'', o.variant_id, ''model_id'', o.model_id,
               ''shipment'', o.shipment, ''arrived_on'', o.arrived_on,');
  if n = d or position('''arrived_on''' in n) = 0 then
    raise exception 'edt_3: stk_piece_detail not patched as expected';
  end if;
  execute n;
end $do$;

drop function stk_edit_options(uuid, text);
create or replace function stk_edit_options(p_piece uuid, p_q text default null, p_model text default null) returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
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
end $$;
revoke execute on function stk_edit_options(uuid, text, text) from public, anon, authenticated;

-- Stock editor mode, fix round 1: stk_piece_detail carries variant_id, model_id, shipment, shipped_on, arrived_on;
-- stk_edit_options(piece, q, model) also lists the colours of a chosen design.
-- Invented fixtures (designs ZZ-EDT-A, ZZ-EDT-B of brand "Zz Edt", ZZ-OTH-A of brand "Zz Oth"). Rolled back.
begin;
do $$
declare v_a uuid; res jsonb; x jsonb;
begin
  insert into cat_models(model_id, article, brand, category, retail_category, in_stock, model_name, collection)
    values ('ZZ-EDT-A', 'ZZ-EDT-A', 'Zz Edt', 'jewellery', 'ring', false, 'Zz Edt ring', 'Zz line'),
           ('ZZ-EDT-B', 'ZZ-EDT-B', 'Zz Edt', 'jewellery', 'ring', false, 'Zz Edt band', 'Zz line'),
           ('ZZ-OTH-A', 'ZZ-OTH-A', 'Zz Oth', 'jewellery', 'ring', false, 'Zz Oth ring', null);
  insert into cat_variants(variant_id, model_id, colour_code, colour_name_en, in_stock, sort_order)
    values ('ZZ-EDT-A-WG', 'ZZ-EDT-A', 'WG', 'White gold', false, 1), ('ZZ-EDT-A-YG', 'ZZ-EDT-A', 'YG', 'Yellow gold', false, 2),
           ('ZZ-EDT-B-WG', 'ZZ-EDT-B', 'WG', 'White gold', false, 1), ('ZZ-OTH-A-WG', 'ZZ-OTH-A', 'WG', 'White gold', false, 1);
  insert into ops_pieces(store_id, brand, serial, article, model_id, variant_id, state, shipment, shipped_on, arrived_on)
    values (1, 'Zz Edt', 'ZZ.EDT.0301', 'ZZ-EDT-A', 'ZZ-EDT-A', 'ZZ-EDT-A-YG', 'in_stock', 'ZZ-SHIP-7', date '2026-02-03', date '2026-02-20')
    returning piece_id into v_a;

  assert not has_function_privilege('anon', 'public.stk_edit_options(uuid, text, text)', 'execute')
     and not has_function_privilege('authenticated', 'public.stk_edit_options(uuid, text, text)', 'execute'), 'closed';
  assert not exists (select 1 from pg_proc where proname = 'stk_edit_options' and pronargs = 2), 'the two-argument function is gone';

  x := stk_piece_detail(v_a)->'piece';
  assert x->>'variant_id' = 'ZZ-EDT-A-YG' and x->>'model_id' = 'ZZ-EDT-A' and x->>'shipment' = 'ZZ-SHIP-7'
     and x->>'shipped_on' = '2026-02-03' and x->>'arrived_on' = '2026-02-20', x::text;
  update ops_pieces set shipment = null, arrived_on = null where piece_id = v_a;
  x := stk_piece_detail(v_a)->'piece';
  assert x ? 'shipment' and x ? 'arrived_on' and jsonb_typeof(x->'shipment') = 'null' and jsonb_typeof(x->'arrived_on') = 'null', 'null values keep their keys: ' || x::text;

  -- as before: the colours of the piece's design, the designs of its brand
  res := stk_edit_options(v_a, 'zz-edt');
  assert (select array_agg(c->>'variant_id' order by ord) from jsonb_array_elements(res->'colours') with ordinality t(c, ord)) = array['ZZ-EDT-A-WG', 'ZZ-EDT-A-YG'], res::text;
  assert (select array_agg(d->>'model_id' order by ord) from jsonb_array_elements(res->'designs') with ordinality t(d, ord)) = array['ZZ-EDT-A', 'ZZ-EDT-B'], res::text;
  assert jsonb_array_length(stk_edit_options(v_a)->'designs') = 0, 'no q, no designs';
  -- without a model: design_colours is an empty list
  assert res->'design_colours' = '[]'::jsonb, 'design_colours empty without a model: ' || res::text;
  -- with a model of the brand: its colours, in sort order
  res := stk_edit_options(v_a, null, 'ZZ-EDT-B');
  assert res->'design_colours' = '[{"variant_id":"ZZ-EDT-B-WG","colour_code":"WG","colour_name_en":"White gold"}]'::jsonb, res::text;
  assert jsonb_array_length(res->'colours') = 2, 'colours unchanged';
  res := stk_edit_options(v_a, null, 'ZZ-EDT-A');
  assert (select array_agg(c->>'variant_id' order by ord) from jsonb_array_elements(res->'design_colours') with ordinality t(c, ord)) = array['ZZ-EDT-A-WG', 'ZZ-EDT-A-YG'], res::text;
  -- another brand, an unknown design, an empty text: empty
  assert stk_edit_options(v_a, null, 'ZZ-OTH-A')->'design_colours' = '[]'::jsonb, 'other brand';
  assert stk_edit_options(v_a, null, 'ZZ-NOPE')->'design_colours' = '[]'::jsonb, 'unknown design';
  assert stk_edit_options(v_a, null, '  ')->'design_colours' = '[]'::jsonb, 'blank design';
  -- an unknown piece
  assert stk_edit_options(gen_random_uuid(), null, 'ZZ-EDT-B') = '{"colours":[],"designs":[],"design_colours":[]}'::jsonb, 'no piece';
end $$;
select 'edt_t3_detail_options ok' as result;
rollback;

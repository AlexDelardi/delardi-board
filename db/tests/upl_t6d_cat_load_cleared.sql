-- Stock upload, release 1, final fixes (4): a Catalogue load keeps a design the upload created after its "new" mark
-- was cleared ("Details complete"), with its colours, though no piece of it is live.
-- Invented fixtures (brand "Zz Cl", references ZZ-CL-*). Rolled back.
begin;
do $$
declare x jsonb; pl jsonb;
begin
  insert into board_users(name, signin_hash, can_view_catalogue, can_manage_catalogue) values ('Zz Curator 6', 'not-a-real-hash-upl-t6d', true, true);
  -- a design created by the upload, with no piece, its mark cleared
  x := stk_new_design('Zz Cl', 'ZZ-CL-1', '{"colibri":{"Код цвета":"WG"},"extra":{"category":"Кольцо"}}'::jsonb, 'Alex', true);
  assert x->>'variant_id' = 'ZZ-CL-1-WG', format('new design: %s', x);
  perform cat_clear_new('ZZ-CL-1', 'Zz Curator 6');
  assert (select not is_new and new_since is not null from cat_models where model_id = 'ZZ-CL-1'), 'mark cleared';
  -- an ordinary design, not in the load: hidden as gone (since cat_w3_1; it was removed before)
  insert into cat_models(model_id, article, brand, category, retail_category, in_stock, model_name)
    values ('ZZ-CL-OLD', 'ZZ-CL-OLD', 'Zz Cl', 'jewellery', 'ring', false, 'Zz Cl old');
  insert into cat_variants(variant_id, model_id, colour_code, in_stock, sort_order) values ('ZZ-CL-OLD-WG', 'ZZ-CL-OLD', 'WG', false, 1);

  pl := jsonb_build_object('built', 'upl t6d',
    'models', jsonb_build_array(jsonb_build_object('model_id', 'ZZ-CL-LOAD', 'article', 'ZZ-CL-LOAD', 'brand', 'Zz Cl',
        'brand_raw', jsonb_build_array('Zz Cl'), 'category', 'jewellery', 'retail_category', 'ring', 'model_name', 'Zz Cl loaded',
        'in_stock', false, 'qty_stock', 0, 'arrival_years', '[]'::jsonb, 'variant_count', 1, 'completeness', 0, 'missing_crucial', '[]'::jsonb,
        'has_unconfirmed', false, 'metal_keys', '[]'::jsonb, 'stone_keys', '[]'::jsonb, 'size_keys', '[]'::jsonb, 'qty_transit', 0)),
    'variants', jsonb_build_array(jsonb_build_object('variant_id', 'ZZ-CL-LOAD-V1', 'model_id', 'ZZ-CL-LOAD', 'in_stock', false, 'qty_stock', 0, 'qty_in', 0,
        'qty_sold', 0, 'arrival_years', '[]'::jsonb, 'found_online', false, 'sources', '[]'::jsonb, 'sort_order', 1, 'qty_transit', 0)),
    'pieces', '[]'::jsonb, 'attributes', '[]'::jsonb, 'links', '[]'::jsonb, 'expected', '[]'::jsonb);
  perform set_config('client_min_messages', 'warning', true);   -- the load's rebuilds drop scratch tables "if exists"
  perform cat_load(pl, 'upl t6d');

  assert exists (select 1 from cat_models where model_id = 'ZZ-CL-1' and not is_new), 'the cleared design is kept';
  assert exists (select 1 from cat_variants where variant_id = 'ZZ-CL-1-WG' and model_id = 'ZZ-CL-1'), 'with its colour';
  assert (select hidden and gone_since is not null from cat_models where model_id = 'ZZ-CL-OLD'), 'an ordinary design not in the load is hidden as gone, not removed';
end $$;
select 'upl_t6d ok' as result;
rollback;

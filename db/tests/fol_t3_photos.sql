-- Editor follow-ups, task 3: the website batch only adds; photo actions write the piece's History.
-- Invented fixtures (design ZZ-FOL-P, colours WG and YG; serials ZZ.FOL.03**). Rolled back.
begin;
do $$
declare v_piece uuid; res jsonb; p1 bigint; p2 bigint; k text; n int; b jsonb; ch record; hist jsonb;
begin
  insert into cat_models(model_id, article, brand, category, retail_category, in_stock, model_name, collection)
    values ('ZZ-FOL-P', 'ZZ-FOL-P', 'Zz Fol', 'jewellery', 'ring', false, 'Zz Fol loop', 'Zz line');
  insert into cat_variants(variant_id, model_id, colour_code, colour_name_en, in_stock, sort_order)
    values ('ZZ-FOL-P-WG', 'ZZ-FOL-P', 'WG', 'White gold', false, 1), ('ZZ-FOL-P-YG', 'ZZ-FOL-P', 'YG', 'Yellow gold', false, 2);
  insert into board_users(name, signin_hash, can_manage_stock, can_edit_stock) values ('ZZ Editor F3', 'not-a-real-hash-fol-3', true, true);
  insert into ops_pieces(store_id, brand, serial, article, model_id, variant_id, state)
    values (1, 'Zz Fol', 'ZZ.FOL.0301', 'ZZ-FOL-P', 'ZZ-FOL-P', 'ZZ-FOL-P-WG', 'in_stock') returning piece_id into v_piece;

  -- B7 grants
  assert not has_function_privilege('anon', 'public.cat_photo_batch(jsonb,boolean)', 'execute')
     and not has_function_privilege('authenticated', 'public.cat_photo_batch(jsonb,boolean)', 'execute')
     and has_function_privilege('service_role', 'public.cat_photo_batch(jsonb,boolean)', 'execute'), 'B7: service_role only';

  -- B1
  b := '{"model_id":"ZZ-FOL-P","variant_id":"ZZ-FOL-P-WG","source_file":"zz-f-1.jpg","path_full":"zz/f/1-1200.webp","path_thumb":"zz/f/1-400.webp","width":10,"height":10,"bytes_full":100,"bytes_thumb":50,"source_slug":"zz"}';
  assert cat_photo_batch(b, false)->>'status' = 'new', 'B1: new';
  assert not exists (select 1 from cat_photos where model_id = 'ZZ-FOL-P'), 'B1: dry run writes nothing';
  assert cat_photo_batch(b, true)->>'status' = 'added', 'B1: added';
  assert (select ord from cat_photos where source_file = 'zz-f-1.jpg') = 1 and (select source from cat_photos where source_file = 'zz-f-1.jpg') = 'website', 'B1: ord 1, website';
  assert (select image_key from cat_models where model_id = 'ZZ-FOL-P') = 'zz/f/1-400.webp', 'B1: image_key is its thumb';
  -- B2
  assert cat_photo_batch(b || '{"path_full":"zz/other-1200.webp","path_thumb":"zz/other-400.webp"}', true)->>'status' = 'exists', 'B2: exists';
  assert (select count(*) from cat_photos where model_id = 'ZZ-FOL-P') = 1
     and (select ord from cat_photos where source_file = 'zz-f-1.jpg') = 1
     and (select variant_id from cat_photos where source_file = 'zz-f-1.jpg') = 'ZZ-FOL-P-WG'
     and (select path_full from cat_photos where source_file = 'zz-f-1.jpg') = 'zz/f/1-1200.webp'
     and (select path_thumb from cat_photos where source_file = 'zz-f-1.jpg') = 'zz/f/1-400.webp'
     and (select image_key from cat_models where model_id = 'ZZ-FOL-P') = 'zz/f/1-400.webp', 'B2: unchanged';
  -- B3
  assert cat_photo_batch(b || '{"source_file":"zz-f-2.jpg","path_full":"zz/f/2-1200.webp","path_thumb":"zz/f/2-400.webp"}', true)->>'status' = 'added', 'B3: added';
  assert (select ord from cat_photos where source_file = 'zz-f-2.jpg') = 2, 'B3: ord 2';
  assert (select image_key from cat_models where model_id = 'ZZ-FOL-P') = 'zz/f/1-400.webp', 'B3: image_key unchanged';
  select id into p2 from cat_photos where source_file = 'zz-f-2.jpg';
  select id into p1 from cat_photos where source_file = 'zz-f-1.jpg';
  -- B4 + P2: main
  res := cat_photo_main(v_piece, p2, 'ZZ Editor F3');
  assert (select count(*) from ops_piece_changes where piece_id = v_piece and field = 'photo' and new_value = 'main' and old_value is null and source = 'manual' and actor = 'ZZ Editor F3') = 1, 'P2: main line';
  perform cat_photo_main(v_piece, p2, 'ZZ Editor F3');
  assert (select count(*) from ops_piece_changes where piece_id = v_piece and new_value = 'main') = 1, 'P2: main again writes no row';
  assert cat_photo_batch(b || '{"source_file":"zz-f-3.jpg","path_full":"zz/f/3-1200.webp","path_thumb":"zz/f/3-400.webp"}', true)->>'status' = 'added', 'B4: third added';
  assert (select image_key from cat_models where model_id = 'ZZ-FOL-P') = 'zz/f/2-400.webp', 'B4: image_key still photo 2';
  assert (select ord from cat_photos where id = p2) = 1 and (select ord from cat_photos where id = p1) = 2
     and (select ord from cat_photos where source_file = 'zz-f-3.jpg') = 3, 'B4: orders kept, third at the end';
  -- B4b the next order is per colour: the first photo of the second colour is 1, the first colour goes on from its max
  assert cat_photo_batch(b || '{"variant_id":"ZZ-FOL-P-YG","source_file":"zz-f-y1.jpg","path_full":"zz/f/y1-1200.webp","path_thumb":"zz/f/y1-400.webp"}', true)->>'status' = 'added', 'B4b: second colour added';
  assert (select ord from cat_photos where source_file = 'zz-f-y1.jpg') = 1, 'B4b: second colour starts at 1';
  assert cat_photo_batch(b || '{"source_file":"zz-f-4.jpg","path_full":"zz/f/4-1200.webp","path_thumb":"zz/f/4-400.webp"}', true)->>'status' = 'added', 'B4b: first colour next added';
  assert (select ord from cat_photos where source_file = 'zz-f-4.jpg') = 4, 'B4b: first colour next is max + 1';
  -- B5 + P3: remove
  perform cat_photo_remove(v_piece, p1, 'ZZ Editor F3');
  assert (select count(*) from ops_piece_changes where piece_id = v_piece and field = 'photo' and old_value = 'removed' and new_value is null and source = 'manual' and actor = 'ZZ Editor F3') = 1, 'P3: removed line';
  assert cat_photo_batch(b, true)->>'status' = 'removed', 'B5: removed';
  assert cat_photo_batch(b, false)->>'status' = 'removed', 'B5: removed (dry run)';
  assert not exists (select 1 from cat_photos where source_file = 'zz-f-1.jpg'), 'B5: no row';
  -- B6 + P1: add by hand with the same file name
  res := cat_photo_add(v_piece, '{"path_full":"zz/h/1-1200.webp","path_thumb":"zz/h/1-400.webp","source_file":"zz-f-1.jpg"}', 'ZZ Editor F3');
  assert not exists (select 1 from cat_photos_removed where model_id = 'ZZ-FOL-P' and source_file = 'zz-f-1.jpg'), 'B6: removal forgotten';
  assert (select count(*) from ops_piece_changes where piece_id = v_piece and field = 'photo' and new_value = 'added' and old_value is null and source = 'manual' and actor = 'ZZ Editor F3') = 1, 'P1: added line';
  -- P4: the History reader
  hist := stk_piece_detail(v_piece)->'changes';
  assert (select count(*) from jsonb_array_elements(hist) e where e->>'field' = 'photo') = 3, format('P4: three photo lines (%s)', hist);
  raise notice 'fol_t3 ok';
end $$;
rollback;

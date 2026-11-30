-- Stock editor mode, fix round 2: each change in stk_piece_detail carries old_label / new_label
-- (the colour code for 'colour', the article for 'design', null for every other field).
-- Invented fixtures (designs ZZ-EDT-A, ZZ-EDT-B of brand "Zz Edt"). Rolled back.
begin;
do $$
declare v_a uuid; x jsonb; c jsonb;
begin
  insert into cat_models(model_id, article, brand, category, retail_category, in_stock, model_name, collection)
    values ('ZZ-EDT-A', 'ZZ-ART-A', 'Zz Edt', 'jewellery', 'ring', false, 'Zz Edt ring', 'Zz line'),
           ('ZZ-EDT-B', 'ZZ-ART-B', 'Zz Edt', 'jewellery', 'ring', false, 'Zz Edt band', 'Zz line');
  insert into cat_variants(variant_id, model_id, colour_code, colour_name_en, in_stock, sort_order)
    values ('ZZ-EDT-A-WG', 'ZZ-EDT-A', 'WG', 'White gold', false, 1), ('ZZ-EDT-A-YG', 'ZZ-EDT-A', 'YG', 'Yellow gold', false, 2),
           ('ZZ-EDT-B-NC', 'ZZ-EDT-B', null, 'Natural', false, 1);
  insert into board_users(name, signin_hash, can_manage_stock, can_edit_stock) values ('ZZ Editor', 'not-a-real-hash-edt-41', true, true);
  insert into ops_pieces(store_id, brand, serial, article, model_id, variant_id, state)
    values (1, 'Zz Edt', 'ZZ.EDT.0401', 'ZZ-ART-A', 'ZZ-EDT-A', 'ZZ-EDT-A-WG', 'in_stock') returning piece_id into v_a;

  perform ops_edit_piece(v_a, '{"serial":"ZZ.EDT.0402"}', 'ZZ Editor');
  perform ops_edit_piece(v_a, '{"variant_id":"ZZ-EDT-A-YG"}', 'ZZ Editor');
  perform ops_edit_piece(v_a, '{"model_id":"ZZ-EDT-B","variant_id":"ZZ-EDT-B-NC"}', 'ZZ Editor');
  x := stk_piece_detail(v_a)->'changes';
  assert jsonb_array_length(x) = 4, x::text;
  select e into c from jsonb_array_elements(x) e where e->>'field' = 'serial';
  assert c ? 'old_label' and c ? 'new_label' and jsonb_typeof(c->'old_label') = 'null' and jsonb_typeof(c->'new_label') = 'null', 'serial: ' || c::text;
  assert exists (select 1 from jsonb_array_elements(x) e where e->>'field' = 'colour' and e->>'old_value' = 'ZZ-EDT-A-WG'
                   and e->>'old_label' = 'WG' and e->>'new_value' = 'ZZ-EDT-A-YG' and e->>'new_label' = 'YG'), 'colour move: ' || x::text;
  assert exists (select 1 from jsonb_array_elements(x) e where e->>'field' = 'colour' and e->>'old_label' = 'YG'
                   and e->>'new_value' = 'ZZ-EDT-B-NC' and e->>'new_label' = 'Natural'), 'empty code: the name: ' || x::text;
  assert exists (select 1 from jsonb_array_elements(x) e where e->>'field' = 'design' and e->>'old_label' = 'ZZ-ART-A' and e->>'new_label' = 'ZZ-ART-B'), 'design move: ' || x::text;
  -- a variant or design that no longer exists: the stored value
  insert into ops_piece_changes(piece_id, field, old_value, new_value, source, actor) values (v_a, 'colour', 'ZZ-GONE-V', null, 'manual', 'ZZ Editor'), (v_a, 'design', 'ZZ-GONE-M', 'ZZ-EDT-A', 'manual', 'ZZ Editor');
  x := stk_piece_detail(v_a)->'changes';
  assert exists (select 1 from jsonb_array_elements(x) e where e->>'field' = 'colour' and e->>'old_value' = 'ZZ-GONE-V' and e->>'old_label' = 'ZZ-GONE-V' and jsonb_typeof(e->'new_label') = 'null'), 'gone variant: ' || x::text;
  assert exists (select 1 from jsonb_array_elements(x) e where e->>'field' = 'design' and e->>'old_label' = 'ZZ-GONE-M' and e->>'new_label' = 'ZZ-ART-A'), 'gone design: ' || x::text;
end $$;
select 'edt_t4_change_labels ok' as result;
rollback;

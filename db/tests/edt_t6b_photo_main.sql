-- Stock editor mode, task 6 (review fixes): one main photo per design (cat_models.image_key, the photo the list cards
-- show), main_thumb in every answer, and the CRM purchase lines' thumbnails follow image_key after each photo write.
-- Invented fixtures (designs ZZ-EDT-C and ZZ-EDT-D with colours WG and YG; serials ZZ.EDT.01**; client ZZE-002). Rolled back.
begin;
\ir fixtures/frozen_history.sql
do $$
declare v_sum text; v_cw uuid; v_cy uuid; v_dw uuid; v_dy uuid; res jsonb; p1 bigint; p2 bigint; n bigint; c1 bigint; c2 bigint; y1 bigint;
begin
  insert into cat_models(model_id, article, brand, category, retail_category, in_stock, model_name, collection)
    values ('ZZ-EDT-C', 'ZZ-EDT-C', 'Zz Edt', 'jewellery', 'ring', false, 'Zz Edt loop', 'Zz line'),
           ('ZZ-EDT-D', 'ZZ-EDT-D', 'Zz Edt', 'jewellery', 'ring', false, 'Zz Edt knot', 'Zz line');
  insert into cat_variants(variant_id, model_id, colour_code, colour_name_en, in_stock, sort_order)
    values ('ZZ-EDT-C-WG', 'ZZ-EDT-C', 'WG', 'White gold', false, 1), ('ZZ-EDT-C-YG', 'ZZ-EDT-C', 'YG', 'Yellow gold', false, 2),
           ('ZZ-EDT-D-WG', 'ZZ-EDT-D', 'WG', 'White gold', false, 1), ('ZZ-EDT-D-YG', 'ZZ-EDT-D', 'YG', 'Yellow gold', false, 2);
  insert into board_users(name, signin_hash, can_manage_stock, can_edit_stock) values ('ZZ Editor B', 'not-a-real-hash-edt-6b', true, true);
  insert into ops_pieces(store_id, brand, serial, article, model_id, variant_id, state)
    values (1, 'Zz Edt', 'ZZ.EDT.0101', 'ZZ-EDT-C', 'ZZ-EDT-C', 'ZZ-EDT-C-WG', 'in_stock') returning piece_id into v_cw;
  insert into ops_pieces(store_id, brand, serial, article, model_id, variant_id, state)
    values (1, 'Zz Edt', 'ZZ.EDT.0102', 'ZZ-EDT-C', 'ZZ-EDT-C', 'ZZ-EDT-C-YG', 'in_stock') returning piece_id into v_cy;
  insert into ops_pieces(store_id, brand, serial, article, model_id, variant_id, state)
    values (1, 'Zz Edt', 'ZZ.EDT.0103', 'ZZ-EDT-D', 'ZZ-EDT-D', 'ZZ-EDT-D-WG', 'in_stock') returning piece_id into v_dw;
  insert into ops_pieces(store_id, brand, serial, article, model_id, variant_id, state)
    values (1, 'Zz Edt', 'ZZ.EDT.0104', 'ZZ-EDT-D', 'ZZ-EDT-D', 'ZZ-EDT-D-YG', 'in_stock') returning piece_id into v_dy;

  -- follow-up 5.5: the refresher of the CRM's copy is gone (the purchase line's picture is worked out when it is read)
  assert to_regprocedure('public.edt_photo_crm_refresh(text)') is null and to_regprocedure('public.cat_photos_relink()') is null,
         'the refreshers of the copy are dropped';
  assert not has_function_privilege('anon', 'public.edt_photo_answer(text, text)', 'execute')
     and not has_function_privilege('authenticated', 'public.edt_photo_answer(text, text)', 'execute'), 'helpers closed';

  ------------------------------------------------------------------ P1: the CRM line follows image_key
  -- a yellow-gold sale line of design C; yellow gold has no photo of its own, so its thumbnail is the design's image_key
  insert into crm_clients(client_id, record_type, name_confirmed, related_party) values ('ZZE-002', 'client', 'Zed Buyer Two', false);
  -- (a line of the frozen purchase history, seeded with its triggers off: it stores the design; the colour and the
  -- picture are worked out from the Catalogue when the line is read, which is what the client card shows: crm_lines)
  perform pg_temp.zz_history_open();
  insert into crm_purchase_history(client_id, sold_at, qty, net_uzs, article, cat_model_id) values ('ZZE-002', '2026-05-03', 1, 100, 'ZZ-EDT-C-YG', 'ZZ-EDT-C');
  perform pg_temp.zz_history_close();
  v_sum := pg_temp.zz_history_sum();
  assert (select cat_model_id = 'ZZ-EDT-C' and cat_variant_id = 'ZZ-EDT-C-YG' and cat_thumb_url is null from crm_lines where client_id = 'ZZE-002'),
    'setup: the line reads as design C, yellow gold, no thumbnail';
  -- add: the first white-gold photo becomes image_key and the line shows it
  res := cat_photo_add(v_cw, '{"path_full":"zz/c/wg/p1-1200.webp","path_thumb":"zz/c/wg/p1-400.webp","source_file":"zz-c-p1"}', 'ZZ Editor B');
  select id into p1 from cat_photos where source_file = 'zz-c-p1';
  assert (select image_key from cat_models where model_id = 'ZZ-EDT-C') = 'zz/c/wg/p1-400.webp', 'add: image_key is the first photo';
  assert (select cat_thumb_url like '%/zz/c/wg/p1-400.webp' from crm_lines where client_id = 'ZZE-002'), 'add: the line follows image_key';
  -- a second white-gold photo: image_key and the line stay
  res := cat_photo_add(v_cw, '{"path_full":"zz/c/wg/p2-1200.webp","path_thumb":"zz/c/wg/p2-400.webp","source_file":"zz-c-p2"}', 'ZZ Editor B');
  select id into p2 from cat_photos where source_file = 'zz-c-p2';
  assert (select image_key from cat_models where model_id = 'ZZ-EDT-C') = 'zz/c/wg/p1-400.webp', 'add again: image_key stays';
  assert (select cat_thumb_url like '%/zz/c/wg/p1-400.webp' from crm_lines where client_id = 'ZZE-002'), 'add again: the line stays';
  -- main: the line follows the new main
  res := cat_photo_main(v_cw, p2, 'ZZ Editor B');
  assert (select image_key from cat_models where model_id = 'ZZ-EDT-C') = 'zz/c/wg/p2-400.webp', 'main: image_key';
  assert (select cat_thumb_url like '%/zz/c/wg/p2-400.webp' from crm_lines where client_id = 'ZZE-002'), 'main: the line follows image_key';
  -- remove the list-card photo: image_key moves to the other one and the line follows (the reported bug)
  res := cat_photo_remove(v_cw, p2, 'ZZ Editor B');
  assert (select image_key from cat_models where model_id = 'ZZ-EDT-C') = 'zz/c/wg/p1-400.webp', 'remove: image_key is the remaining photo';
  assert (select cat_thumb_url like '%/zz/c/wg/p1-400.webp' from crm_lines where client_id = 'ZZE-002'),
    format('remove: the line follows image_key, not the removed file (%s)', (select cat_thumb_url from crm_lines where client_id = 'ZZE-002'));
  assert (select cat_thumb_url is not distinct from (select thumb_url from cat_txn_display('ZZ-EDT-C', 'ZZ-EDT-C-YG', null))
            from crm_lines where client_id = 'ZZE-002'), 'remove: the line is what cat_txn_display says';
  -- the last photo goes: no thumbnail
  res := cat_photo_remove(v_cw, p1, 'ZZ Editor B');
  assert (select image_key is null from cat_models where model_id = 'ZZ-EDT-C')
     and (select cat_thumb_url is null from crm_lines where client_id = 'ZZE-002'), 'remove all: no thumbnail';
  -- and none of it wrote the purchase history
  assert pg_temp.zz_history_sum() = v_sum, 'the photo functions left the purchase history as it was';

  ------------------------------------------------------------------ P2: one main photo per design
  -- design D starts with an "All colours" photo at ord 1, which the list card shows
  insert into cat_photos(model_id, variant_id, ord, path_full, path_thumb, source, source_file)
    values ('ZZ-EDT-D', null, 1, 'zz/d/all/1-1200.webp', 'zz/d/all/1-400.webp', 'website', 'd-all-1.jpg') returning id into n;
  update cat_models set image_key = 'zz/d/all/1-400.webp' where model_id = 'ZZ-EDT-D';
  res := stk_piece_photos(v_dw);
  assert res ? 'main_thumb' and res->>'main_thumb' = 'zz/d/all/1-400.webp', format('list: main_thumb is image_key (%s)', res);
  -- add a white-gold photo: the main stays the "All colours" photo
  res := cat_photo_add(v_dw, '{"path_full":"zz/d/wg/c1-1200.webp","path_thumb":"zz/d/wg/c1-400.webp","source_file":"zz-d-c1"}', 'ZZ Editor B');
  select id into c1 from cat_photos where source_file = 'zz-d-c1';
  assert res->>'main_thumb' = 'zz/d/all/1-400.webp' and (select image_key from cat_models where model_id = 'ZZ-EDT-D') = 'zz/d/all/1-400.webp',
    format('add: the main stays (%s)', res);
  -- main on the colour photo: the list card shows it although an "All colours" photo is at ord 1
  res := cat_photo_main(v_dw, c1, 'ZZ Editor B');
  assert (select image_key from cat_models where model_id = 'ZZ-EDT-D') = 'zz/d/wg/c1-400.webp', 'main on a colour photo: image_key is that photo';
  assert res->>'main_thumb' = 'zz/d/wg/c1-400.webp', format('main: main_thumb in the answer (%s)', res);
  assert (select ord from cat_photos where id = c1) = 1 and (select ord from cat_photos where id = n) = 1, 'main: ord 1 of its own group, others untouched';
  -- adding another photo keeps it, of either colour
  res := cat_photo_add(v_dw, '{"path_full":"zz/d/wg/c2-1200.webp","path_thumb":"zz/d/wg/c2-400.webp","source_file":"zz-d-c2"}', 'ZZ Editor B');
  select id into c2 from cat_photos where source_file = 'zz-d-c2';
  assert res->>'main_thumb' = 'zz/d/wg/c1-400.webp' and (select image_key from cat_models where model_id = 'ZZ-EDT-D') = 'zz/d/wg/c1-400.webp', 'add keeps the main';
  res := cat_photo_add(v_dy, '{"path_full":"zz/d/yg/y1-1200.webp","path_thumb":"zz/d/yg/y1-400.webp","source_file":"zz-d-y1"}', 'ZZ Editor B');
  select id into y1 from cat_photos where source_file = 'zz-d-y1';
  assert res->>'main_thumb' = 'zz/d/wg/c1-400.webp' and (select image_key from cat_models where model_id = 'ZZ-EDT-D') = 'zz/d/wg/c1-400.webp', 'add of another colour keeps the main';
  -- removing a photo that is not main keeps it
  res := cat_photo_remove(v_dw, c2, 'ZZ Editor B');
  assert res->>'main_thumb' = 'zz/d/wg/c1-400.webp', format('remove of another photo keeps the main (%s)', res);
  res := cat_photo_add(v_dw, '{"path_full":"zz/d/wg/c3-1200.webp","path_thumb":"zz/d/wg/c3-400.webp","source_file":"zz-d-c3"}', 'ZZ Editor B');
  -- removing the main moves it to the first remaining photo (ord, colour nulls first, id): the "All colours" photo
  res := cat_photo_remove(v_dw, c1, 'ZZ Editor B');
  assert (select image_key from cat_models where model_id = 'ZZ-EDT-D') = 'zz/d/all/1-400.webp' and res->>'main_thumb' = 'zz/d/all/1-400.webp',
    format('remove the main: the first remaining photo (%s)', res);
  -- main on a photo of another colour (from a white-gold piece) moves it there; the white-gold list does not show it
  res := cat_photo_main(v_dw, y1, 'ZZ Editor B');
  assert (select image_key from cat_models where model_id = 'ZZ-EDT-D') = 'zz/d/yg/y1-400.webp', 'main on another colour: image_key';
  assert res->>'main_thumb' = 'zz/d/yg/y1-400.webp'
     and not exists (select 1 from jsonb_array_elements(res->'photos') e where e->>'path_thumb' = 'zz/d/yg/y1-400.webp'), format('main on another colour: answer (%s)', res);
  assert stk_piece_photos(v_dy)->>'main_thumb' = 'zz/d/yg/y1-400.webp', 'the yellow-gold piece sees the same main';
  -- an image_key that is no photo of the design (an old website key) is replaced by the first photo on the next add
  update cat_models set image_key = 'zz/d/gone-400.webp' where model_id = 'ZZ-EDT-D';
  res := cat_photo_add(v_dy, '{"path_full":"zz/d/yg/y2-1200.webp","path_thumb":"zz/d/yg/y2-400.webp","source_file":"zz-d-y2"}', 'ZZ Editor B');
  assert res->>'main_thumb' = 'zz/d/all/1-400.webp', format('a stale image_key goes to the first photo (%s)', res);
  -- a piece without a design: no photos, no main
  update ops_pieces set model_id = null, variant_id = null where piece_id = v_dy;
  assert stk_piece_photos(v_dy) = '{"photos":[],"main_thumb":null}'::jsonb, stk_piece_photos(v_dy)::text;
end $$;
select 'edt_t6b_photo_main ok' as result;
rollback;

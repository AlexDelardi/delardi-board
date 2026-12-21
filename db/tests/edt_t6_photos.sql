-- Stock editor mode, task 6: photo functions (cat_photo_add / cat_photo_main / cat_photo_remove, stk_piece_photos).
-- Invented fixtures (designs ZZ-EDT-A with two colours, ZZ-EDT-B, ZZ-OTH-A; serials ZZ.EDT.*). Rolled back.
begin;
\ir fixtures/frozen_history.sql
do $$
declare v_sum text; v_a uuid; v_o uuid; v_y uuid; v_b uuid; v_n uuid; v_nv uuid;
  res jsonb; r2 jsonb; x jsonb; w1 bigint; w2 bigint; n1 bigint; yg1 bigint; man1 bigint; man2 bigint; foreign_id bigint; pl jsonb; i int; k text;
begin
  insert into cat_models(model_id, article, brand, category, retail_category, in_stock, model_name, collection)
    values ('ZZ-EDT-A', 'ZZ-EDT-A', 'Zz Edt', 'jewellery', 'ring', false, 'Zz Edt ring', 'Zz line'),
           ('ZZ-EDT-B', 'ZZ-EDT-B', 'Zz Edt', 'jewellery', 'ring', false, 'Zz Edt band', 'Zz line'),
           ('ZZ-OTH-A', 'ZZ-OTH-A', 'Zz Oth', 'jewellery', 'ring', false, 'Zz Oth ring', null);
  insert into cat_variants(variant_id, model_id, colour_code, colour_name_en, in_stock, sort_order)
    values ('ZZ-EDT-A-WG', 'ZZ-EDT-A', 'WG', 'White gold', false, 1), ('ZZ-EDT-A-YG', 'ZZ-EDT-A', 'YG', 'Yellow gold', false, 2),
           ('ZZ-EDT-B-WG', 'ZZ-EDT-B', 'WG', 'White gold', false, 1), ('ZZ-OTH-A-WG', 'ZZ-OTH-A', 'WG', 'White gold', false, 1);
  insert into board_users(name, signin_hash, can_manage_stock, can_edit_stock) values ('ZZ Editor', 'not-a-real-hash-edt-61', true, true);
  insert into board_users(name, signin_hash, can_manage_stock) values ('ZZ Manager', 'not-a-real-hash-edt-62', true);

  insert into ops_pieces(store_id, brand, serial, article, model_id, variant_id, state)
    values (1, 'Zz Edt', 'ZZ.EDT.0001', 'ZZ-EDT-A', 'ZZ-EDT-A', 'ZZ-EDT-A-WG', 'in_stock') returning piece_id into v_a;
  insert into ops_pieces(store_id, brand, serial, article, model_id, variant_id, state)
    values (1, 'Zz Edt', 'ZZ.EDT.0002', 'ZZ-EDT-A', 'ZZ-EDT-A', 'ZZ-EDT-A-WG', 'in_stock') returning piece_id into v_o;
  insert into ops_pieces(store_id, brand, serial, article, model_id, variant_id, state)
    values (1, 'Zz Edt', 'ZZ.EDT.0003', 'ZZ-EDT-A', 'ZZ-EDT-A', 'ZZ-EDT-A-YG', 'in_stock') returning piece_id into v_y;
  insert into ops_pieces(store_id, brand, serial, article, model_id, variant_id, state)
    values (1, 'Zz Edt', 'ZZ.EDT.0004', 'ZZ-EDT-B', 'ZZ-EDT-B', 'ZZ-EDT-B-WG', 'in_stock') returning piece_id into v_b;
  insert into ops_pieces(store_id, brand, serial, article, model_id, variant_id, state)
    values (1, 'Zz Edt', 'ZZ.EDT.0005', 'ZZ-EDT-A', null, null, 'in_stock') returning piece_id into v_n;

  -- existing photos: design A colour WG (2), colour YG (1), no colour (1); design B colour WG (1)
  insert into cat_photos(model_id, variant_id, ord, path_full, path_thumb, source, source_file)
    values ('ZZ-EDT-A', 'ZZ-EDT-A-WG', 1, 'zz/a/wg/1-1200.webp', 'zz/a/wg/1-400.webp', 'website', 'a-wg-1.jpg') returning id into w1;
  insert into cat_photos(model_id, variant_id, ord, path_full, path_thumb, source, source_file)
    values ('ZZ-EDT-A', 'ZZ-EDT-A-WG', 2, 'zz/a/wg/2-1200.webp', 'zz/a/wg/2-400.webp', 'website', 'a-wg-2.jpg') returning id into w2;
  insert into cat_photos(model_id, variant_id, ord, path_full, path_thumb, source, source_file)
    values ('ZZ-EDT-A', 'ZZ-EDT-A-YG', 1, 'zz/a/yg/1-1200.webp', 'zz/a/yg/1-400.webp', 'website', 'a-yg-1.jpg') returning id into yg1;
  insert into cat_photos(model_id, variant_id, ord, path_full, path_thumb, source, source_file)
    values ('ZZ-EDT-A', null, 1, 'zz/a/all/1-1200.webp', 'zz/a/all/1-400.webp', 'website', 'a-all-1.jpg') returning id into n1;
  insert into cat_photos(model_id, variant_id, ord, path_full, path_thumb, source, source_file)
    values ('ZZ-EDT-B', 'ZZ-EDT-B-WG', 1, 'zz/b/wg/1-1200.webp', 'zz/b/wg/1-400.webp', 'website', 'b-wg-1.jpg') returning id into foreign_id;

  -- privileges
  assert not has_function_privilege('anon', 'public.cat_photo_add(uuid, jsonb, text)', 'execute')
     and not has_function_privilege('authenticated', 'public.cat_photo_add(uuid, jsonb, text)', 'execute')
     and not has_function_privilege('anon', 'public.cat_photo_main(uuid, bigint, text)', 'execute')
     and not has_function_privilege('authenticated', 'public.cat_photo_main(uuid, bigint, text)', 'execute')
     and not has_function_privilege('anon', 'public.cat_photo_remove(uuid, bigint, text)', 'execute')
     and not has_function_privilege('authenticated', 'public.cat_photo_remove(uuid, bigint, text)', 'execute')
     and not has_function_privilege('anon', 'public.stk_piece_photos(uuid)', 'execute')
     and not has_function_privilege('authenticated', 'public.stk_piece_photos(uuid)', 'execute'), 'closed';
  assert exists (select 1 from information_schema.columns where table_name = 'cat_photos' and column_name = 'added_by'), 'added_by column';

  -- refusals: right, piece, no design, photo of another design
  begin perform cat_photo_add(v_a, '{"path_full":"zz/x-1.webp","path_thumb":"zz/x-2.webp","source_file":"zz-x"}', 'ZZ Manager'); assert false, 'manager add';
  exception when raise_exception then assert sqlerrm = 'Your account cannot edit stock records.', sqlerrm; end;
  begin perform cat_photo_main(v_a, w2, 'ZZ Manager'); assert false, 'manager main';
  exception when raise_exception then assert sqlerrm = 'Your account cannot edit stock records.', sqlerrm; end;
  begin perform cat_photo_remove(v_a, w2, 'ZZ Manager'); assert false, 'manager remove';
  exception when raise_exception then assert sqlerrm = 'Your account cannot edit stock records.', sqlerrm; end;
  begin perform cat_photo_add(v_a, '{"path_full":"zz/x-1.webp","path_thumb":"zz/x-2.webp","source_file":"zz-x"}', 'ZZ Nobody'); assert false, 'unknown login add';
  exception when raise_exception then assert sqlerrm = 'Your account cannot edit stock records.', sqlerrm; end;
  begin perform cat_photo_add(gen_random_uuid(), '{"path_full":"zz/x-1.webp","path_thumb":"zz/x-2.webp","source_file":"zz-x"}', 'ZZ Editor'); assert false, 'no piece add';
  exception when raise_exception then assert sqlerrm = 'The piece was not found.', sqlerrm; end;
  begin perform cat_photo_main(gen_random_uuid(), w2, 'ZZ Editor'); assert false, 'no piece main';
  exception when raise_exception then assert sqlerrm = 'The piece was not found.', sqlerrm; end;
  begin perform cat_photo_remove(gen_random_uuid(), w2, 'ZZ Editor'); assert false, 'no piece remove';
  exception when raise_exception then assert sqlerrm = 'The piece was not found.', sqlerrm; end;
  begin perform stk_piece_photos(gen_random_uuid()); assert false, 'no piece list';
  exception when raise_exception then assert sqlerrm = 'The piece was not found.', sqlerrm; end;
  begin perform cat_photo_add(v_n, '{"path_full":"zz/x-1.webp","path_thumb":"zz/x-2.webp","source_file":"zz-x"}', 'ZZ Editor'); assert false, 'no design add';
  exception when raise_exception then assert sqlerrm = 'This piece has no design in the Catalogue.', sqlerrm; end;
  begin perform cat_photo_main(v_n, w2, 'ZZ Editor'); assert false, 'no design main';
  exception when raise_exception then assert sqlerrm = 'This piece has no design in the Catalogue.', sqlerrm; end;
  begin perform cat_photo_remove(v_n, w2, 'ZZ Editor'); assert false, 'no design remove';
  exception when raise_exception then assert sqlerrm = 'This piece has no design in the Catalogue.', sqlerrm; end;
  assert stk_piece_photos(v_n) = '{"photos":[],"main_thumb":null}'::jsonb, 'no design list is empty';
  begin perform cat_photo_main(v_a, foreign_id, 'ZZ Editor'); assert false, 'other design main';
  exception when raise_exception then assert sqlerrm = 'That photo is not of this design.', sqlerrm; end;
  begin perform cat_photo_remove(v_a, foreign_id, 'ZZ Editor'); assert false, 'other design remove';
  exception when raise_exception then assert sqlerrm = 'That photo is not of this design.', sqlerrm; end;
  begin perform cat_photo_main(v_a, -5, 'ZZ Editor'); assert false, 'no such photo';
  exception when raise_exception then assert sqlerrm = 'That photo is not of this design.', sqlerrm; end;
  assert (select count(*) from cat_photos) = 5, 'refusals wrote nothing';

  -- the list: the piece's colour by ord, then the design's photos without a colour
  res := stk_piece_photos(v_a);
  assert jsonb_array_length(res->'photos') = 3
     and (res->'photos'->0->>'id')::bigint = w1 and (res->'photos'->1->>'id')::bigint = w2 and (res->'photos'->2->>'id')::bigint = n1, res::text;
  assert res->'photos'->0 ?& array['id','variant_id','ord','path_full','path_thumb','source','added_by','added_at'], 'photo keys';
  assert res->'photos'->0->>'variant_id' = 'ZZ-EDT-A-WG' and res->'photos'->2->'variant_id' = 'null'::jsonb, 'variants in the list';
  assert (stk_piece_photos(v_y)->'photos'->0->>'id')::bigint = yg1 and jsonb_array_length(stk_piece_photos(v_y)->'photos') = 2, 'yellow colour list';

  -- add: ord = last + 1 of the colour, source manual, actor, image_key
  res := cat_photo_add(v_a, '{"path_full":"zz/a/wg/m1-1200.webp","path_thumb":"zz/a/wg/m1-400.webp","width":1200,"height":900,"bytes_full":5000,"bytes_thumb":900,"source_file":"zz-m1.webp"}', 'ZZ Editor');
  assert jsonb_array_length(res->'photos') = 4 and res->'photos'->2->>'path_full' = 'zz/a/wg/m1-1200.webp'
     and res->'photos'->2->>'ord' = '3' and res->'photos'->2->>'source' = 'manual' and res->'photos'->2->>'added_by' = 'ZZ Editor', res::text;
  select id into man1 from cat_photos where source_file = 'zz-m1.webp';
  assert (select model_id = 'ZZ-EDT-A' and variant_id = 'ZZ-EDT-A-WG' and ord = 3 and source = 'manual' and added_by = 'ZZ Editor'
                 and width = 1200 and height = 900 and bytes_full = 5000 and bytes_thumb = 900 from cat_photos where id = man1), 'manual row';
  assert (select image_key from cat_models where model_id = 'ZZ-EDT-A') = 'zz/a/all/1-400.webp', 'image_key: no-colour photo is first at ord 1';
  -- the same colour on another piece sees it; another colour does not
  assert exists (select 1 from jsonb_array_elements(stk_piece_photos(v_o)->'photos') e where (e->>'id')::bigint = man1), 'other piece of the colour sees it';
  assert not exists (select 1 from jsonb_array_elements(stk_piece_photos(v_y)->'photos') e where (e->>'id')::bigint = man1), 'other colour does not';
  -- add to a colour with a no-colour start: YG gets ord 2
  perform cat_photo_add(v_y, '{"path_full":"zz/a/yg/m1-1200.webp","path_thumb":"zz/a/yg/m1-400.webp","source_file":"zz-m2.webp"}', 'ZZ Editor');
  assert (select ord from cat_photos where source_file = 'zz-m2.webp') = 2 and (select variant_id from cat_photos where source_file = 'zz-m2.webp') = 'ZZ-EDT-A-YG', 'yg ord 2';
  -- design B already had one photo, so its colour continues at 2
  perform cat_photo_add(v_b, '{"path_full":"zz/b/m-1200.webp","path_thumb":"zz/b/m-400.webp","source_file":"zz-m3.webp"}', 'ZZ Editor');
  assert (select ord from cat_photos where source_file = 'zz-m3.webp') = 2, 'design B had one photo already';

  -- main: within its own group, the others keep their order
  res := cat_photo_main(v_a, man1, 'ZZ Editor');
  assert (select array_agg(id order by ord) from cat_photos where model_id = 'ZZ-EDT-A' and variant_id = 'ZZ-EDT-A-WG') = array[man1, w1, w2]
     and (select array_agg(ord order by ord) from cat_photos where model_id = 'ZZ-EDT-A' and variant_id = 'ZZ-EDT-A-WG') = array[1, 2, 3], 'main renumbered';
  assert (res->'photos'->0->>'id')::bigint = man1 and (res->'photos'->1->>'id')::bigint = w1, res::text;
  assert (select ord from cat_photos where id = n1) = 1 and (select ord from cat_photos where id = yg1) = 1, 'other groups untouched';
  -- main on the photo that is already main: no change
  perform cat_photo_main(v_a, man1, 'ZZ Editor');
  assert (select array_agg(id order by ord) from cat_photos where model_id = 'ZZ-EDT-A' and variant_id = 'ZZ-EDT-A-WG') = array[man1, w1, w2], 'main again';
  -- main on a photo of another colour of the design (from a WG piece) acts on that colour's group
  perform cat_photo_main(v_a, (select id from cat_photos where source_file = 'zz-m2.webp'), 'ZZ Editor');
  assert (select ord from cat_photos where source_file = 'zz-m2.webp') = 1 and (select ord from cat_photos where id = yg1) = 2, 'other colour main';
  -- a fourth photo of the colour
  perform cat_photo_add(v_a, '{"path_full":"zz/a/wg/m4-1200.webp","path_thumb":"zz/a/wg/m4-400.webp","source_file":"zz-m4.webp"}', 'ZZ Editor');
  assert (select ord from cat_photos where source_file = 'zz-m4.webp') = 4, 'fourth wg';
  -- main on a photo of the no-colour group: it takes ord 1 and the list card follows; then main back
  insert into cat_photos(model_id, variant_id, ord, path_full, path_thumb, source, source_file)
    values ('ZZ-EDT-A', null, 2, 'zz/a/all/2-1200.webp', 'zz/a/all/2-400.webp', 'website', 'a-all-2.jpg') returning id into w1;
  perform cat_photo_main(v_a, w1, 'ZZ Editor');
  assert (select ord from cat_photos where id = w1) = 1 and (select ord from cat_photos where id = n1) = 2, 'no-colour main';
  assert (select image_key from cat_models where model_id = 'ZZ-EDT-A') = 'zz/a/all/2-400.webp', 'image_key follows the no-colour main';
  perform cat_photo_main(v_a, n1, 'ZZ Editor');
  delete from cat_photos where id = w1;
  w1 := (select id from cat_photos where source_file = 'a-wg-1.jpg');
  -- the list card follows: still the no-colour photo (ord 1, nulls first)
  assert (select image_key from cat_models where model_id = 'ZZ-EDT-A') = 'zz/a/all/1-400.webp', 'image_key unchanged';

  -- remove the no-colour main photo: image_key moves to the next first photo (ord 1, colour WG < YG)
  res := cat_photo_remove(v_a, n1, 'ZZ Editor');
  assert res->'removed' = '{"path_full":"zz/a/all/1-1200.webp","path_thumb":"zz/a/all/1-400.webp"}'::jsonb, res::text;
  assert jsonb_array_length(res->'photos') = 4, res::text;
  assert not exists (select 1 from cat_photos where id = n1), 'row gone';
  assert (select image_key from cat_models where model_id = 'ZZ-EDT-A') = 'zz/a/wg/m1-400.webp', 'image_key after removing the first';
  -- remove a middle photo: renumbered 1..n
  res := cat_photo_remove(v_a, w1, 'ZZ Editor');
  assert (select array_agg(ord order by ord) from cat_photos where model_id = 'ZZ-EDT-A' and variant_id = 'ZZ-EDT-A-WG') = array[1, 2, 3]
     and (select array_agg(id order by ord) from cat_photos where model_id = 'ZZ-EDT-A' and variant_id = 'ZZ-EDT-A-WG') = array[man1, w2, (select id from cat_photos where source_file = 'zz-m4.webp')], 'renumbered';
  -- remove the main photo: the next one becomes main and image_key follows
  res := cat_photo_remove(v_a, man1, 'ZZ Editor');
  assert (select ord from cat_photos where id = w2) = 1, 'next is main';
  assert (select image_key from cat_models where model_id = 'ZZ-EDT-A') = 'zz/a/wg/2-400.webp', 'image_key follows the new main';
  assert (res->'photos'->0->>'id')::bigint = w2, res::text;
  -- removing a photo of another colour of the design from a WG piece
  perform cat_photo_remove(v_a, yg1, 'ZZ Editor');
  assert (select array_agg(ord) from cat_photos where model_id = 'ZZ-EDT-A' and variant_id = 'ZZ-EDT-A-YG') = array[1], 'yg renumbered';
  -- the last photos go: image_key becomes null
  perform cat_photo_remove(v_a, (select id from cat_photos where model_id = 'ZZ-EDT-A' and source_file = 'zz-m2.webp'), 'ZZ Editor');
  perform cat_photo_remove(v_a, (select id from cat_photos where model_id = 'ZZ-EDT-A' and source_file = 'zz-m4.webp'), 'ZZ Editor');
  res := cat_photo_remove(v_a, w2, 'ZZ Editor');
  assert res->'photos' = '[]'::jsonb and (select image_key from cat_models where model_id = 'ZZ-EDT-A') is null, 'no photo left: image_key null';
  assert not exists (select 1 from cat_photos where model_id = 'ZZ-EDT-A'), 'design A has no photo';

  -- the limit: 12 photos of the colour (a no-colour photo of the design does not count)
  insert into cat_photos(model_id, variant_id, ord, path_full, path_thumb, source, source_file)
    values ('ZZ-EDT-A', null, 1, 'zz/a/lim/all-1200.webp', 'zz/a/lim/all-400.webp', 'website', 'a-lim-all.jpg');
  for i in 1..12 loop
    perform cat_photo_add(v_a, jsonb_build_object('path_full', 'zz/a/lim/' || i || '-1200.webp', 'path_thumb', 'zz/a/lim/' || i || '-400.webp', 'source_file', 'zz-lim-' || i), 'ZZ Editor');
  end loop;
  assert (select count(*) from cat_photos where variant_id = 'ZZ-EDT-A-WG') = 12, '12 photos';
  begin perform cat_photo_add(v_a, '{"path_full":"zz/a/lim/13-1200.webp","path_thumb":"zz/a/lim/13-400.webp","source_file":"zz-lim-13"}', 'ZZ Editor'); assert false, '13th';
  exception when raise_exception then assert sqlerrm = 'This colour already has 12 photos.', sqlerrm; end;
  -- a duplicate source_file or path_full is refused with a sentence and writes nothing
  begin perform cat_photo_add(v_y, '{"path_full":"zz/a/yg/new-1200.webp","path_thumb":"zz/a/yg/new-400.webp","source_file":"zz-lim-3"}', 'ZZ Editor'); assert false, 'dup source_file';
  exception when raise_exception then assert sqlerrm = 'This photo is already on this design.', sqlerrm; end;
  begin perform cat_photo_add(v_y, '{"path_full":"zz/a/lim/3-1200.webp","path_thumb":"zz/a/yg/new-400.webp","source_file":"zz-new"}', 'ZZ Editor'); assert false, 'dup path_full';
  exception when raise_exception then assert sqlerrm = 'This photo is already on this design.', sqlerrm; end;
  -- the same file name on another design is fine
  perform cat_photo_add(v_b, '{"path_full":"zz/b/same-1200.webp","path_thumb":"zz/b/same-400.webp","source_file":"zz-lim-3"}', 'ZZ Editor');
  assert (select count(*) from cat_photos where source_file = 'zz-lim-3') = 2 and not exists (select 1 from cat_photos where source_file = 'zz-new' or path_thumb = 'zz/a/yg/new-400.webp'), 'refusals wrote nothing';
  -- the limit is per colour: YG still takes photos, and a no-colour photo does not count
  perform cat_photo_add(v_y, '{"path_full":"zz/a/yg/z-1200.webp","path_thumb":"zz/a/yg/z-400.webp","source_file":"zz-yg"}', 'ZZ Editor');
  -- a missing path is refused
  begin perform cat_photo_add(v_y, '{"path_thumb":"zz/a/yg/z2-400.webp","source_file":"zz-yg2"}', 'ZZ Editor'); assert false, 'no path';
  exception when raise_exception then assert sqlerrm = 'The photo is missing its file.', sqlerrm; end;
  begin perform cat_photo_add(v_y, '{"path_full":"zz/a/yg/z2-1200.webp","path_thumb":"zz/a/yg/z2-400.webp"}', 'ZZ Editor'); assert false, 'no source file';
  exception when raise_exception then assert sqlerrm = 'The photo is missing its file.', sqlerrm; end;

  -- removing a design's last photo: the CRM's purchase line no longer shows it (design ZZ-OTH-A, one photo, one sale
  -- line). Since follow-up 5.5 the picture is worked out when the line is read (crm_lines); the purchase history is
  -- frozen (seeded here with its triggers off) and no photo function writes it.
  insert into ops_pieces(store_id, brand, serial, article, model_id, variant_id, state)
    values (1, 'Zz Oth', 'ZZ.EDT.0006', 'ZZ-OTH-A', 'ZZ-OTH-A', 'ZZ-OTH-A-WG', 'in_stock') returning piece_id into v_nv;
  insert into cat_photos(model_id, variant_id, ord, path_full, path_thumb, source, source_file)
    values ('ZZ-OTH-A', 'ZZ-OTH-A-WG', 1, 'zz/o/1-1200.webp', 'zz/o/1-400.webp', 'website', 'o-1.jpg') returning id into w2;
  insert into crm_clients(client_id, record_type, name_confirmed, related_party) values ('ZZE-001', 'client', 'Zed Buyer', false);
  perform pg_temp.zz_history_open();
  insert into crm_purchase_history(client_id, sold_at, qty, net_uzs, cat_model_id, cat_variant_id)
    values ('ZZE-001', '2026-05-02', 1, 100, 'ZZ-OTH-A', 'ZZ-OTH-A-WG');
  perform pg_temp.zz_history_close();
  v_sum := pg_temp.zz_history_sum();
  assert (select cat_thumb_url like '%zz/o/1-400.webp' from crm_lines where client_id = 'ZZE-001'), 'sale linked to the photo';
  perform cat_photo_remove(v_nv, w2, 'ZZ Editor');
  assert (select cat_thumb_url is not distinct from (select thumb_url from cat_txn_display('ZZ-OTH-A', 'ZZ-OTH-A-WG', null))
            from crm_lines where client_id = 'ZZE-001'), 'sale thumbnail follows cat_txn_display';
  assert (select coalesce(cat_thumb_url, '') not like '%zz/o/1-400.webp' from crm_lines where client_id = 'ZZE-001'), 'no link to the removed file';
  assert pg_temp.zz_history_sum() = v_sum, 'removing a photo left the purchase history as it was';

  -- a Catalogue load and a rewrite of a photo's row keep manual photos on their design and colour (the trigger
  -- cat_photos_relink, which refreshed the CRM's copy on such a write, is gone since follow-up 5.5)
  select id into man2 from cat_photos where source_file = 'zz-lim-3';
  assert not exists (select 1 from pg_trigger where tgrelid = 'public.cat_photos'::regclass and tgname = 'cat_photos_relink'), 'no relink trigger on cat_photos';
  update cat_photos set ord = ord where id = man2;
  assert (select model_id = 'ZZ-EDT-A' and variant_id = 'ZZ-EDT-A-WG' and source = 'manual' from cat_photos where id = man2), 'after a rewrite of the row';
  pl := jsonb_build_object('built', 'edt t6',
    'models', jsonb_build_array(
      jsonb_build_object('model_id', 'ZZ-EDT-A', 'article', 'ZZ-EDT-A', 'brand', 'Zz Edt',
        'brand_raw', jsonb_build_array('Zz Edt'), 'category', 'jewellery', 'retail_category', 'ring', 'model_name', 'Zz Edt ring',
        'in_stock', false, 'qty_stock', 0, 'arrival_years', '[]'::jsonb, 'variant_count', 1, 'completeness', 0, 'missing_crucial', '[]'::jsonb,
        'has_unconfirmed', false, 'metal_keys', '[]'::jsonb, 'stone_keys', '[]'::jsonb, 'size_keys', '[]'::jsonb, 'qty_transit', 0)),
    'variants', jsonb_build_array(jsonb_build_object('variant_id', 'ZZ-EDT-A-WG', 'model_id', 'ZZ-EDT-A', 'in_stock', false, 'qty_stock', 0, 'qty_in', 0,
        'qty_sold', 0, 'arrival_years', '[]'::jsonb, 'found_online', false, 'sources', '[]'::jsonb, 'sort_order', 1, 'qty_transit', 0)),
    'pieces', '[]'::jsonb, 'attributes', '[]'::jsonb, 'links', '[]'::jsonb, 'expected', '[]'::jsonb);
  perform cat_load(pl, 'edt t6');
  assert (select model_id = 'ZZ-EDT-A' and variant_id = 'ZZ-EDT-A-WG' and source = 'manual' and added_by = 'ZZ Editor' from cat_photos where id = man2), 'manual photo kept by cat_load';
  assert (select count(*) from cat_photos where model_id = 'ZZ-EDT-A' and variant_id = 'ZZ-EDT-A-WG' and source = 'manual') = 12, 'all twelve kept';
  assert (select image_key from cat_models where model_id = 'ZZ-EDT-A') = 'zz/a/lim/all-400.webp', 'image_key kept by cat_load';
  assert exists (select 1 from cat_photos where model_id = 'ZZ-EDT-B' and source = 'manual'), 'a design not in the load but holding a piece keeps its manual photo';
  assert exists (select 1 from cat_variants where variant_id = 'ZZ-EDT-A-YG') and exists (select 1 from cat_photos where variant_id = 'ZZ-EDT-A-YG' and source = 'manual'), 'colour kept with its photo';
end $$;
select 'edt_t6_photos ok' as result;
rollback;

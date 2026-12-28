-- Several designs show one picture file (20270123_cat_photo_01_shared_file). Invented rows. Rolled back.
\set pic_rollback `sed -E '/^(begin|commit);[[:space:]]*$/d' db/rollback/cat_photo_01_shared_file_rollback.sql`
\set pic_body `db/dev/make_paste.sh --body "$(ls db/migrations/20270123_cat_photo_01_shared_file.sql db/migrations/archive/20270123_cat_photo_01_shared_file.sql 2>/dev/null | head -1)" | sed -E '/^(begin|commit);[[:space:]]*$/d'`
begin;
select set_config('zz.undo', :'pic_rollback', true) is not null as set_undo;
do $$
declare v_a uuid; v_b uuid; v_c uuid; pa bigint; pb bigint; pc bigint; pt bigint; res jsonb; r jsonb;
  gone constant jsonb := '{"path_full":"zz/s/1-1200.webp","path_thumb":"zz/s/1-400.webp"}'; kept constant jsonb := '{"path_full":null,"path_thumb":null}';
begin
  insert into cat_models(model_id, article, brand, category, retail_category, in_stock, model_name)
    select x, x, 'Zz Shp', 'jewellery', 'ring', false, 'Zz ring' from unnest(array['ZZ-SHP-A', 'ZZ-SHP-B', 'ZZ-SHP-C']) x;
  insert into cat_variants(variant_id, model_id, colour_code, colour_name_en, in_stock, sort_order)
    select x || '-WG', x, 'WG', 'White gold', false, 1 from unnest(array['ZZ-SHP-A', 'ZZ-SHP-B', 'ZZ-SHP-C']) x;
  insert into board_users(name, signin_hash, can_manage_stock, can_edit_stock) values ('ZZ Shp Editor', 'not-a-real-hash-shp-1', true, true);
  insert into ops_pieces(store_id, brand, serial, article, model_id, variant_id, state)
    values (1, 'Zz Shp', 'ZZ.SHP.1', 'ZZ-SHP-A', 'ZZ-SHP-A', 'ZZ-SHP-A-WG', 'in_stock') returning piece_id into v_a;
  insert into ops_pieces(store_id, brand, serial, article, model_id, variant_id, state)
    values (1, 'Zz Shp', 'ZZ.SHP.2', 'ZZ-SHP-B', 'ZZ-SHP-B', 'ZZ-SHP-B-WG', 'in_stock') returning piece_id into v_b;
  insert into ops_pieces(store_id, brand, serial, article, model_id, variant_id, state)
    values (1, 'Zz Shp', 'ZZ.SHP.3', 'ZZ-SHP-C', 'ZZ-SHP-C', 'ZZ-SHP-C-WG', 'in_stock') returning piece_id into v_c;

  -- one file on three designs is allowed, twice on one design is not
  insert into cat_photos(model_id, variant_id, path_full, path_thumb, source_file)
    values ('ZZ-SHP-A', 'ZZ-SHP-A-WG', 'zz/s/1-1200.webp', 'zz/s/1-400.webp', 's.webp') returning id into pa;
  insert into cat_photos(model_id, variant_id, path_full, path_thumb, source_file)
    values ('ZZ-SHP-B', 'ZZ-SHP-B-WG', 'zz/s/1-1200.webp', 'zz/s/1-400.webp', 's.webp') returning id into pb;
  insert into cat_photos(model_id, variant_id, path_full, path_thumb, source_file)
    values ('ZZ-SHP-C', 'ZZ-SHP-C-WG', 'zz/s/1-1200.webp', 'zz/s/1-400.webp', 's.webp') returning id into pc;
  begin
    insert into cat_photos(model_id, variant_id, path_full, path_thumb, source_file) values ('ZZ-SHP-A', null, 'zz/s/1-1200.webp', 'zz/s/x.webp', 't.webp');
    assert false, 'twice on one design';
  exception when unique_violation then null; end;
  perform edt_photo_image_key(x) from unnest(array['ZZ-SHP-A', 'ZZ-SHP-B', 'ZZ-SHP-C']) x;
  assert (select count(*) from cat_models where model_id like 'ZZ-SHP-_' and image_key = 'zz/s/1-400.webp') = 3, 'all three cards show it';

  -- a new upload never takes over a file that is there
  begin perform cat_photo_add(v_a, '{"path_full":"zz/s/1-1200.webp","path_thumb":"zz/s/y.webp","source_file":"new"}', 'ZZ Shp Editor'); assert false, 'path taken';
  exception when raise_exception then assert sqlerrm = 'This photo is already on this design.', sqlerrm; end;

  -- removed from the design whose file it was: the sisters keep it, no file is named for deletion
  res := cat_photo_remove(v_a, pa, 'ZZ Shp Editor');
  assert res->'removed' = kept, res::text;
  assert (select image_key is null from cat_models where model_id = 'ZZ-SHP-A'), 'A has no photo now';
  assert (select count(*) from cat_photos where path_full = 'zz/s/1-1200.webp') = 2
     and jsonb_array_length(stk_piece_photos(v_b)->'photos') = 1 and (select image_key from cat_models where model_id = 'ZZ-SHP-B') = 'zz/s/1-400.webp', 'the sisters keep it';
  assert exists (select 1 from pg_locks where locktype = 'advisory' and pid = pg_backend_pid() and granted
    and objid = (hashtext('cat_photo_remove')::bigint & 4294967295)::oid), 'removals wait for each other';
  -- the last but one, then the last: only the last names the files
  res := cat_photo_remove(v_b, pb, 'ZZ Shp Editor');
  assert res->'removed' = kept, res::text;
  res := cat_photo_remove(v_c, pc, 'ZZ Shp Editor');
  assert res->'removed' = gone, res::text;

  -- the two files are judged one by one: a shared thumbnail alone is kept
  insert into cat_photos(model_id, variant_id, path_full, path_thumb, source_file)
    values ('ZZ-SHP-B', 'ZZ-SHP-B-WG', 'zz/s/2-1200.webp', 'zz/s/2-400.webp', 'u.webp') returning id into pt;
  insert into cat_photos(model_id, variant_id, path_full, path_thumb, source_file) values ('ZZ-SHP-C', 'ZZ-SHP-C-WG', 'zz/s/3-1200.webp', 'zz/s/2-400.webp', 'u.webp');
  res := cat_photo_remove(v_b, pt, 'ZZ Shp Editor');
  assert res->'removed' = '{"path_full":"zz/s/2-1200.webp","path_thumb":null}'::jsonb, res::text;
end $$;
-- the undo refuses while a file is shared (here the thumbnail no longer is, the picture is made to be), with nothing changed
insert into cat_photos(model_id, variant_id, path_full, path_thumb, source_file) values ('ZZ-SHP-A', 'ZZ-SHP-A-WG', 'zz/s/3-1200.webp', 'zz/s/9.webp', 'w.webp');
do $$ begin
  begin execute current_setting('zz.undo'); assert false, 'undone while shared';
  exception when raise_exception then assert sqlerrm like 'Some photos share a file%', sqlerrm; end;
  assert exists (select 1 from pg_constraint where conname = 'cat_photos_model_id_path_full_key'), 'refused: nothing changed';
end $$;
delete from cat_photos where source_file = 'w.webp';
-- without a shared file it goes back, and the step runs again, twice
:pic_rollback
do $$ begin
  assert exists (select 1 from pg_constraint where conname = 'cat_photos_path_full_key')
     and not exists (select 1 from pg_constraint where conname = 'cat_photos_model_id_path_full_key'), 'undone';
  assert pg_get_functiondef('public.cat_photo_remove(uuid,bigint,text)'::regprocedure) not like '%still uses%', 'the function of before';
end $$;
:pic_body
:pic_body
do $$ begin
  assert exists (select 1 from pg_constraint where conname = 'cat_photos_model_id_path_full_key')
     and pg_get_functiondef('public.cat_photo_remove(uuid,bigint,text)'::regprocedure) like '%still uses%', 'applied again';
end $$;
select 'cat_t14_shared_photo ok' as result;
rollback;

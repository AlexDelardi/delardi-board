-- Stock editor mode, task 6: photos of a design colour, added, reordered and removed from the Stock piece sheet.
--   cat_photos.added_by: the login that added a manual photo (null for the website's photos).
--   cat_photo_add(piece, {path_full, path_thumb, width, height, bytes_full, bytes_thumb, source_file}, actor):
--     a photo of the piece's design and colour, source 'manual', ord = last + 1; at most 12 photos per colour.
--   cat_photo_main(piece, photo, actor): the photo becomes ord 1 of its own group (same design and colour, or the
--     design's no-colour group); the others keep their order as 2, 3, ...; and it becomes the design's main photo:
--     cat_models.image_key = its thumb (one main photo per design, the one the list cards show).
--   cat_photo_remove(piece, photo, actor): the row is deleted and its group renumbered 1..n; the paths come back so
--     the API can delete the files.
--   stk_piece_photos(piece): the piece's colour photos by ord, then the design's photos without a colour by ord.
--   After an add or a remove, cat_models.image_key stays when a photo of the design still has that thumb; otherwise it
--   becomes the thumb of the design's first photo (ord, colour nulls first, id), or null when none is left. So adding
--   never changes the main, and removing the main moves it to the first remaining photo.
--   Every write then refreshes the design's CRM purchase lines (cat_txn_display falls back to image_key for a colour
--   without photos of its own), after image_key is set: the cat_photos_relink trigger runs before that.
--   stk_piece_photos and the three writes answer { photos, main_thumb } (main_thumb: the design's image_key).
--   cat_load and the cat_photos_relink trigger do not touch the photo rows of a design that stays (checked in the test).
--   cat_photos.source has no check constraint, so 'manual' needs no change there.

alter table cat_photos add column if not exists added_by text;

-- the photos of a piece in display order (internal)
create or replace function edt_photo_list(p_model text, p_variant text) returns jsonb
language sql stable security definer set search_path = public, pg_temp as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', f.id, 'variant_id', f.variant_id, 'ord', f.ord,
           'path_full', f.path_full, 'path_thumb', f.path_thumb, 'source', f.source, 'added_by', f.added_by,
           'added_at', f.added_at) order by f.grp, f.ord, f.id), '[]'::jsonb)
  from (select c.*, case when c.variant_id is null then 1 else 0 end grp
          from cat_photos c
         where c.model_id = p_model and (c.variant_id is null or c.variant_id = p_variant)) f;
$$;
revoke execute on function edt_photo_list(text, text) from public, anon, authenticated;

-- one group (a design's colour, or its no-colour group) renumbered 1..n in its current order
create or replace function edt_photo_renumber(p_model text, p_variant text) returns void
language sql security definer set search_path = public, pg_temp as $$
  update cat_photos c set ord = r.n
    from (select id, row_number() over (order by ord, id)::int n from cat_photos
           where model_id = p_model and variant_id is not distinct from p_variant) r
   where c.id = r.id and c.ord is distinct from r.n;
$$;
revoke execute on function edt_photo_renumber(text, text) from public, anon, authenticated;

-- the list card's photo (the main): kept while a photo of the design has that thumb, else the design's first photo
create or replace function edt_photo_image_key(p_model text) returns void
language sql security definer set search_path = public, pg_temp as $$
  update cat_models m
     set image_key = k.thumb
    from (select case when exists (select 1 from cat_photos c join cat_models x on x.model_id = c.model_id
                                    where c.model_id = p_model and c.path_thumb = x.image_key)
                      then (select image_key from cat_models where model_id = p_model)
                      else (select c.path_thumb from cat_photos c where c.model_id = p_model order by c.ord, c.variant_id nulls first, c.id limit 1)
                 end thumb) k
   where m.model_id = p_model and m.image_key is distinct from k.thumb;
$$;
revoke execute on function edt_photo_image_key(text) from public, anon, authenticated;

-- the design's CRM purchase lines show what cat_txn_display says now (run after image_key is set)
create or replace function edt_photo_crm_refresh(p_model text) returns void
language sql security definer set search_path = public, pg_temp as $$
  update crm_transactions t set cat_variant_id = d.variant_id, cat_name_ru = d.name_ru, cat_name_en = d.name_en, cat_thumb_url = d.thumb_url
    from (select id, item, cat_model_id, (cat_match_article(article)).variant_id v0 from crm_transactions where cat_model_id = p_model) x
    cross join lateral cat_txn_display(x.cat_model_id, x.v0, x.item) d
   where t.id = x.id and t.cat_thumb_url is distinct from d.thumb_url;
$$;
revoke execute on function edt_photo_crm_refresh(text) from public, anon, authenticated;

-- what every photo action answers: the piece's photos and the design's main (its image_key)
create or replace function edt_photo_answer(p_model text, p_variant text) returns jsonb
language sql stable security definer set search_path = public, pg_temp as $$
  select jsonb_build_object('photos', edt_photo_list(p_model, p_variant),
                            'main_thumb', (select image_key from cat_models where model_id = p_model));
$$;
revoke execute on function edt_photo_answer(text, text) from public, anon, authenticated;

-- the shared refusals: right, piece, design; locks the design row; returns the piece
create or replace function edt_photo_guard(p_piece uuid, p_actor text, out o_model text, out o_variant text)
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if not ops_has_right(p_actor, 'edit_stock') then raise exception 'Your account cannot edit stock records.'; end if;
  select x.model_id, x.variant_id into o_model, o_variant from ops_pieces x where x.piece_id = p_piece;
  if not found then raise exception 'The piece was not found.'; end if;
  if o_model is null or o_variant is null then raise exception 'This piece has no design in the Catalogue.'; end if;
  perform 1 from cat_models where model_id = o_model for update;
  if not found then raise exception 'This piece has no design in the Catalogue.'; end if;
end $$;
revoke execute on function edt_photo_guard(uuid, text) from public, anon, authenticated;

create or replace function stk_piece_photos(p_piece uuid) returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare v_model text; v_variant text;
begin
  select x.model_id, x.variant_id into v_model, v_variant from ops_pieces x where x.piece_id = p_piece;
  if not found then raise exception 'The piece was not found.'; end if;
  if v_model is null or v_variant is null then return jsonb_build_object('photos', '[]'::jsonb, 'main_thumb', null); end if;
  return edt_photo_answer(v_model, v_variant);
end $$;
revoke execute on function stk_piece_photos(uuid) from public, anon, authenticated;

create or replace function cat_photo_add(p_piece uuid, p jsonb, p_actor text) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare g record; v_full text := btrim(coalesce(p->>'path_full', '')); v_thumb text := btrim(coalesce(p->>'path_thumb', ''));
  v_file text := btrim(coalesce(p->>'source_file', ''));
begin
  select * into g from edt_photo_guard(p_piece, p_actor);
  if v_full = '' or v_thumb = '' or v_file = '' then raise exception 'The photo is missing its file.'; end if;
  if (select count(*) from cat_photos where model_id = g.o_model and variant_id = g.o_variant) >= 12 then
    raise exception 'This colour already has 12 photos.';
  end if;
  if exists (select 1 from cat_photos where (model_id = g.o_model and source_file = v_file) or path_full = v_full) then
    raise exception 'This photo is already on this design.';
  end if;
  begin
    insert into cat_photos(model_id, variant_id, ord, path_full, path_thumb, width, height, bytes_full, bytes_thumb, source, source_file, added_by)
      values (g.o_model, g.o_variant,
              coalesce((select max(ord) from cat_photos where model_id = g.o_model and variant_id = g.o_variant), 0) + 1,
              v_full, v_thumb, (p->>'width')::int, (p->>'height')::int, (p->>'bytes_full')::int, (p->>'bytes_thumb')::int,
              'manual', v_file, p_actor);
  exception when unique_violation then
    raise exception 'This photo is already on this design.';
  end;
  perform edt_photo_image_key(g.o_model);
  perform edt_photo_crm_refresh(g.o_model);
  return edt_photo_answer(g.o_model, g.o_variant);
end $$;
revoke execute on function cat_photo_add(uuid, jsonb, text) from public, anon, authenticated;

create or replace function cat_photo_main(p_piece uuid, p_photo bigint, p_actor text) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare g record; v_var text; v_thumb text;
begin
  select * into g from edt_photo_guard(p_piece, p_actor);
  select c.variant_id, c.path_thumb into v_var, v_thumb from cat_photos c where c.id = p_photo and c.model_id = g.o_model;
  if not found then raise exception 'That photo is not of this design.'; end if;
  update cat_photos set ord = 0 where id = p_photo;
  perform edt_photo_renumber(g.o_model, v_var);
  -- the design's one main photo: the list cards show it
  update cat_models set image_key = v_thumb where model_id = g.o_model and image_key is distinct from v_thumb;
  perform edt_photo_crm_refresh(g.o_model);
  return edt_photo_answer(g.o_model, g.o_variant);
end $$;
revoke execute on function cat_photo_main(uuid, bigint, text) from public, anon, authenticated;

create or replace function cat_photo_remove(p_piece uuid, p_photo bigint, p_actor text) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare g record; r record;
begin
  select * into g from edt_photo_guard(p_piece, p_actor);
  select c.variant_id, c.path_full, c.path_thumb into r from cat_photos c where c.id = p_photo and c.model_id = g.o_model;
  if not found then raise exception 'That photo is not of this design.'; end if;
  delete from cat_photos where id = p_photo;
  perform edt_photo_renumber(g.o_model, r.variant_id);
  perform edt_photo_image_key(g.o_model);
  -- after image_key: the relink trigger runs on insert/update only, and before image_key moves
  perform edt_photo_crm_refresh(g.o_model);
  return edt_photo_answer(g.o_model, g.o_variant)
         || jsonb_build_object('removed', jsonb_build_object('path_full', r.path_full, 'path_thumb', r.path_thumb));
end $$;
revoke execute on function cat_photo_remove(uuid, bigint, text) from public, anon, authenticated;

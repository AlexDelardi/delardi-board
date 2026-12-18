-- Editor follow-ups, task 3: the website photo batch only adds; photo actions are written to the piece's History.
--   cat_photos_removed(model_id, source_file, removed_at, removed_by): the photos a person removed, per design and file
--     name. cat_photo_remove records one (upsert); cat_photo_add of the same design and file name clears it (a person
--     may bring a photo back by hand; only the batch is held).
--   cat_photo_batch(p, p_commit): one photo of the website batch. Answers { status }:
--     exists   a photo of this design with this file name is already there: nothing is written;
--     removed  a person removed it: nothing is written;
--     new      (p_commit false) it would be added;
--     added    (p_commit true) inserted as source 'website' at the end of its colour's order; the design's main photo
--              (image_key) changes only when the design has none (edt_photo_image_key), then the CRM lines refresh.
--     service_role only.
--   cat_photo_add / cat_photo_main / cat_photo_remove each write one ops_piece_changes row for the piece the editor was
--     on: field 'photo', source 'manual', new_value 'added' | 'main' (only when the main photo really changed) and
--     old_value 'removed' for a removal. ops_piece_changes.field has no check constraint, so none is changed.

create table if not exists public.cat_photos_removed (
  model_id    text not null,
  source_file text not null,
  removed_at  timestamptz not null default now(),
  removed_by  text,
  primary key (model_id, source_file)
);
alter table public.cat_photos_removed enable row level security;
revoke all on table public.cat_photos_removed from public, anon, authenticated;

create or replace function cat_photo_batch(p jsonb, p_commit boolean) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare v_model text := btrim(coalesce(p->>'model_id', '')); v_var text := nullif(btrim(coalesce(p->>'variant_id', '')), '');
  v_file text := btrim(coalesce(p->>'source_file', '')); v_full text := btrim(coalesce(p->>'path_full', ''));
  v_thumb text := btrim(coalesce(p->>'path_thumb', ''));
begin
  if v_model = '' or v_file = '' then raise exception 'The photo is missing its design or file name.'; end if;
  perform 1 from cat_models where model_id = v_model for update;
  if not found then raise exception 'That design is not in the catalogue.'; end if;
  if exists (select 1 from cat_photos where model_id = v_model and source_file = v_file) then
    return jsonb_build_object('status', 'exists');
  end if;
  if exists (select 1 from cat_photos_removed where model_id = v_model and source_file = v_file) then
    return jsonb_build_object('status', 'removed');
  end if;
  if not p_commit then return jsonb_build_object('status', 'new'); end if;
  if v_full = '' or v_thumb = '' then raise exception 'The photo is missing its file.'; end if;
  insert into cat_photos(model_id, variant_id, ord, path_full, path_thumb, width, height, bytes_full, bytes_thumb, source, source_file, source_slug)
    values (v_model, v_var,
            coalesce((select max(ord) from cat_photos where model_id = v_model and variant_id is not distinct from v_var), 0) + 1,
            v_full, v_thumb, (p->>'width')::int, (p->>'height')::int, (p->>'bytes_full')::int, (p->>'bytes_thumb')::int,
            'website', v_file, nullif(p->>'source_slug', ''));
  perform edt_photo_image_key(v_model);
  perform edt_photo_crm_refresh(v_model);
  return jsonb_build_object('status', 'added');
end $$;
revoke execute on function cat_photo_batch(jsonb, boolean) from public, anon, authenticated;
grant execute on function cat_photo_batch(jsonb, boolean) to service_role;

do $do$
declare d text; n text;
begin
  -- add: clear a remembered removal, write the History line
  d := pg_get_functiondef('public.cat_photo_add(uuid,jsonb,text)'::regprocedure);
  n := replace(d, '  perform edt_photo_image_key(g.o_model);',
'  delete from cat_photos_removed where model_id = g.o_model and source_file = v_file;
  insert into ops_piece_changes(piece_id, field, old_value, new_value, source, actor) values (p_piece, ''photo'', null, ''added'', ''manual'', p_actor);
  perform edt_photo_image_key(g.o_model);');
  if n = d then raise exception 'fol_3: cat_photo_add not patched as expected'; end if;
  execute n;

  -- main: the line only when the design's main photo really changed
  d := pg_get_functiondef('public.cat_photo_main(uuid,bigint,text)'::regprocedure);
  n := replace(d, '  update cat_models set image_key = v_thumb where model_id = g.o_model and image_key is distinct from v_thumb;',
'  if exists (select 1 from cat_models where model_id = g.o_model and image_key is distinct from v_thumb) then
    update cat_models set image_key = v_thumb where model_id = g.o_model;
    insert into ops_piece_changes(piece_id, field, old_value, new_value, source, actor) values (p_piece, ''photo'', null, ''main'', ''manual'', p_actor);
  end if;');
  if n = d then raise exception 'fol_3: cat_photo_main not patched as expected'; end if;
  execute n;

  -- remove: remember it, write the line
  d := pg_get_functiondef('public.cat_photo_remove(uuid,bigint,text)'::regprocedure);
  n := replace(d, '  delete from cat_photos where id = p_photo;',
'  select c.source_file into v_file from cat_photos c where c.id = p_photo;
  delete from cat_photos where id = p_photo;
  if v_file is not null then
    insert into cat_photos_removed(model_id, source_file, removed_by) values (g.o_model, v_file, p_actor)
      on conflict (model_id, source_file) do update set removed_at = now(), removed_by = excluded.removed_by;
  end if;
  insert into ops_piece_changes(piece_id, field, old_value, new_value, source, actor) values (p_piece, ''photo'', ''removed'', null, ''manual'', p_actor);');
  if n = d then raise exception 'fol_3: cat_photo_remove not patched as expected'; end if;
  n := replace(n, 'declare g record; r record;', 'declare g record; r record; v_file text;');
  execute n;
end $do$;

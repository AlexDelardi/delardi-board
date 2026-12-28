-- public.cat_photo_remove(p_piece uuid, p_photo bigint, p_actor text)
-- Generated from the database by db/dev/export_functions.sh. Change the function here, then make the migration
-- with db/dev/make_paste.sh — see db/functions/README.md
CREATE OR REPLACE FUNCTION public.cat_photo_remove(p_piece uuid, p_photo bigint, p_actor text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare g record; r record; v_file text;
begin
  select * into g from edt_photo_guard(p_piece, p_actor);
  select c.variant_id, c.path_full, c.path_thumb into r from cat_photos c where c.id = p_photo and c.model_id = g.o_model;
  if not found then raise exception 'That photo is not of this design.'; end if;
  select c.source_file into v_file from cat_photos c where c.id = p_photo;
  -- One removal at a time: two designs giving up their shared file at once would each see the other's photo and name nothing.
  perform pg_advisory_xact_lock(hashtext('cat_photo_remove'));
  delete from cat_photos where id = p_photo;
  if v_file is not null then
    insert into cat_photos_removed(model_id, source_file, removed_by) values (g.o_model, v_file, p_actor)
      on conflict (model_id, source_file) do update set removed_at = now(), removed_by = excluded.removed_by;
  end if;
  insert into ops_piece_changes(piece_id, field, old_value, new_value, source, actor) values (p_piece, 'photo', 'removed', null, 'manual', p_actor);
  perform edt_photo_renumber(g.o_model, r.variant_id);
  perform edt_photo_image_key(g.o_model);
  -- Several designs may show one file. The caller deletes the files named here, so a file another photo still uses is not named.
  return edt_photo_answer(g.o_model, g.o_variant)
         || jsonb_build_object('removed', jsonb_build_object(
              'path_full', case when not exists (select 1 from cat_photos c where c.path_full = r.path_full or c.path_thumb = r.path_full) then r.path_full end,
              'path_thumb', case when not exists (select 1 from cat_photos c where c.path_thumb = r.path_thumb or c.path_full = r.path_thumb) then r.path_thumb end));
end $function$;
revoke execute on function public.cat_photo_remove(uuid, bigint, text) from public, anon, authenticated;
grant execute on function public.cat_photo_remove(uuid, bigint, text) to service_role;

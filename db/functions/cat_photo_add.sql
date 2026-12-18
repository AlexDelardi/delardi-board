-- public.cat_photo_add(p_piece uuid, p jsonb, p_actor text)
-- Generated from the database by db/dev/export_functions.sh. Change the function here, then make the migration
-- with db/dev/make_paste.sh — see db/functions/README.md
CREATE OR REPLACE FUNCTION public.cat_photo_add(p_piece uuid, p jsonb, p_actor text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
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
  delete from cat_photos_removed where model_id = g.o_model and source_file = v_file;
  insert into ops_piece_changes(piece_id, field, old_value, new_value, source, actor) values (p_piece, 'photo', null, 'added', 'manual', p_actor);
  perform edt_photo_image_key(g.o_model);
  perform edt_photo_crm_refresh(g.o_model);
  return edt_photo_answer(g.o_model, g.o_variant);
end $function$;
revoke execute on function public.cat_photo_add(uuid, jsonb, text) from public, anon, authenticated;
grant execute on function public.cat_photo_add(uuid, jsonb, text) to service_role;

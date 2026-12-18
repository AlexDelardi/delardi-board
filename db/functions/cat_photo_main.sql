-- public.cat_photo_main(p_piece uuid, p_photo bigint, p_actor text)
-- Generated from the database by db/dev/export_functions.sh. Change the function here, then make the migration
-- with db/dev/make_paste.sh — see db/functions/README.md
CREATE OR REPLACE FUNCTION public.cat_photo_main(p_piece uuid, p_photo bigint, p_actor text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare g record; v_var text; v_thumb text;
begin
  select * into g from edt_photo_guard(p_piece, p_actor);
  select c.variant_id, c.path_thumb into v_var, v_thumb from cat_photos c where c.id = p_photo and c.model_id = g.o_model;
  if not found then raise exception 'That photo is not of this design.'; end if;
  update cat_photos set ord = 0 where id = p_photo;
  perform edt_photo_renumber(g.o_model, v_var);
  -- the design's one main photo: the list cards show it
  if exists (select 1 from cat_models where model_id = g.o_model and image_key is distinct from v_thumb) then
    update cat_models set image_key = v_thumb where model_id = g.o_model;
    insert into ops_piece_changes(piece_id, field, old_value, new_value, source, actor) values (p_piece, 'photo', null, 'main', 'manual', p_actor);
  end if;
  perform edt_photo_crm_refresh(g.o_model);
  return edt_photo_answer(g.o_model, g.o_variant);
end $function$;
revoke execute on function public.cat_photo_main(uuid, bigint, text) from public, anon, authenticated;
grant execute on function public.cat_photo_main(uuid, bigint, text) to service_role;

-- public.cat_photo_batch(p jsonb, p_commit boolean)
-- Generated from the database by db/dev/export_functions.sh. Change the function here, then make the migration
-- with db/dev/make_paste.sh — see db/functions/README.md
CREATE OR REPLACE FUNCTION public.cat_photo_batch(p jsonb, p_commit boolean)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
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
end $function$;
revoke execute on function public.cat_photo_batch(jsonb, boolean) from public, anon, authenticated;
grant execute on function public.cat_photo_batch(jsonb, boolean) to service_role;

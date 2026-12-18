-- public.stk_piece_photos(p_piece uuid)
-- Generated from the database by db/dev/export_functions.sh. Change the function here, then make the migration
-- with db/dev/make_paste.sh — see db/functions/README.md
CREATE OR REPLACE FUNCTION public.stk_piece_photos(p_piece uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare v_model text; v_variant text;
begin
  select x.model_id, x.variant_id into v_model, v_variant from ops_pieces x where x.piece_id = p_piece;
  if not found then raise exception 'The piece was not found.'; end if;
  if v_model is null or v_variant is null then return jsonb_build_object('photos', '[]'::jsonb, 'main_thumb', null); end if;
  return edt_photo_answer(v_model, v_variant);
end $function$;
revoke execute on function public.stk_piece_photos(uuid) from public, anon, authenticated;
grant execute on function public.stk_piece_photos(uuid) to service_role;

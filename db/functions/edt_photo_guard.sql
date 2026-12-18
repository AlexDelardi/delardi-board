-- public.edt_photo_guard(p_piece uuid, p_actor text, OUT o_model text, OUT o_variant text)
-- Generated from the database by db/dev/export_functions.sh. Change the function here, then make the migration
-- with db/dev/make_paste.sh — see db/functions/README.md
CREATE OR REPLACE FUNCTION public.edt_photo_guard(p_piece uuid, p_actor text, OUT o_model text, OUT o_variant text)
 RETURNS record
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
begin
  if not ops_has_right(p_actor, 'edit_stock') then raise exception 'Your account cannot edit stock records.'; end if;
  select x.model_id, x.variant_id into o_model, o_variant from ops_pieces x where x.piece_id = p_piece;
  if not found then raise exception 'The piece was not found.'; end if;
  if o_model is null or o_variant is null then raise exception 'This piece has no design in the Catalogue.'; end if;
  perform 1 from cat_models where model_id = o_model for update;
  if not found then raise exception 'This piece has no design in the Catalogue.'; end if;
end $function$;
revoke execute on function public.edt_photo_guard(uuid, text) from public, anon, authenticated;
grant execute on function public.edt_photo_guard(uuid, text) to service_role;

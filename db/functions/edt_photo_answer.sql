-- public.edt_photo_answer(p_model text, p_variant text)
-- Generated from the database by db/dev/export_functions.sh. Change the function here, then make the migration
-- with db/dev/make_paste.sh — see db/functions/README.md
CREATE OR REPLACE FUNCTION public.edt_photo_answer(p_model text, p_variant text)
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
  select jsonb_build_object('photos', edt_photo_list(p_model, p_variant),
                            'main_thumb', (select image_key from cat_models where model_id = p_model));
$function$;
revoke execute on function public.edt_photo_answer(text, text) from public, anon, authenticated;
grant execute on function public.edt_photo_answer(text, text) to service_role;

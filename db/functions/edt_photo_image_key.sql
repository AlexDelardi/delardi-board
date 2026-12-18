-- public.edt_photo_image_key(p_model text)
-- Generated from the database by db/dev/export_functions.sh. Change the function here, then make the migration
-- with db/dev/make_paste.sh — see db/functions/README.md
CREATE OR REPLACE FUNCTION public.edt_photo_image_key(p_model text)
 RETURNS void
 LANGUAGE sql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
  update cat_models m
     set image_key = k.thumb
    from (select case when exists (select 1 from cat_photos c join cat_models x on x.model_id = c.model_id
                                    where c.model_id = p_model and c.path_thumb = x.image_key)
                      then (select image_key from cat_models where model_id = p_model)
                      else (select c.path_thumb from cat_photos c where c.model_id = p_model order by c.ord, c.variant_id nulls first, c.id limit 1)
                 end thumb) k
   where m.model_id = p_model and m.image_key is distinct from k.thumb;
$function$;
revoke execute on function public.edt_photo_image_key(text) from public, anon, authenticated;
grant execute on function public.edt_photo_image_key(text) to service_role;

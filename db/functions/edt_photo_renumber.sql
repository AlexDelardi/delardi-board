-- public.edt_photo_renumber(p_model text, p_variant text)
-- Generated from the database by db/dev/export_functions.sh. Change the function here, then make the migration
-- with db/dev/make_paste.sh — see db/functions/README.md
CREATE OR REPLACE FUNCTION public.edt_photo_renumber(p_model text, p_variant text)
 RETURNS void
 LANGUAGE sql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
  update cat_photos c set ord = r.n
    from (select id, row_number() over (order by ord, id)::int n from cat_photos
           where model_id = p_model and variant_id is not distinct from p_variant) r
   where c.id = r.id and c.ord is distinct from r.n;
$function$;
revoke execute on function public.edt_photo_renumber(text, text) from public, anon, authenticated;
grant execute on function public.edt_photo_renumber(text, text) to service_role;

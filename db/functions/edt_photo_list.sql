-- public.edt_photo_list(p_model text, p_variant text)
-- Generated from the database by db/dev/export_functions.sh. Change the function here, then make the migration
-- with db/dev/make_paste.sh — see db/functions/README.md
CREATE OR REPLACE FUNCTION public.edt_photo_list(p_model text, p_variant text)
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
  select coalesce(jsonb_agg(jsonb_build_object('id', f.id, 'variant_id', f.variant_id, 'ord', f.ord,
           'path_full', f.path_full, 'path_thumb', f.path_thumb, 'source', f.source, 'added_by', f.added_by,
           'added_at', f.added_at) order by f.grp, f.ord, f.id), '[]'::jsonb)
  from (select c.*, case when c.variant_id is null then 1 else 0 end grp
          from cat_photos c
         where c.model_id = p_model and (c.variant_id is null or c.variant_id = p_variant)) f;
$function$;
revoke execute on function public.edt_photo_list(text, text) from public, anon, authenticated;
grant execute on function public.edt_photo_list(text, text) to service_role;

-- public.cat_fold_row_key(p_row jsonb)
-- Generated from the database by db/dev/export_functions.sh. Change the function here, then make the migration
-- with db/dev/make_paste.sh — see db/functions/README.md
CREATE OR REPLACE FUNCTION public.cat_fold_row_key(p_row jsonb)
 RETURNS text
 LANGUAGE sql
 IMMUTABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
  -- The key of a reference in the form cat_fold_row gives.
  select cat_fold_key(p_row->>'brand', p_row->>'article', p_row->>'retail_category', p_row->>'name',
                      case when jsonb_typeof(p_row->'stone_keys') = 'array' then array(select jsonb_array_elements_text(p_row->'stone_keys')) end,
                      p_row->'colours'->>0)->>'key'
$function$;
revoke execute on function public.cat_fold_row_key(jsonb) from public, anon, authenticated;
grant execute on function public.cat_fold_row_key(jsonb) to service_role;

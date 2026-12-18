-- public.stk_facets()
-- Generated from the database by db/dev/export_functions.sh. Change the function here, then make the migration
-- with db/dev/make_paste.sh — see db/functions/README.md
CREATE OR REPLACE FUNCTION public.stk_facets()
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
  select jsonb_build_object(
    'brands', coalesce((select jsonb_agg(b order by b) from (select distinct brand b from ops_pieces) s), '[]'::jsonb),
    'categories', coalesce((select jsonb_agg(c order by c) from (
        select distinct m.retail_category c from ops_pieces o join cat_models m on m.model_id = o.model_id
         where m.retail_category is not null) s), '[]'::jsonb));
$function$;
revoke execute on function public.stk_facets() from public, anon, authenticated;
grant execute on function public.stk_facets() to service_role;

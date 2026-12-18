-- public.stk_train_facets()
-- Generated from the database by db/dev/export_functions.sh. Change the function here, then make the migration
-- with db/dev/make_paste.sh — see db/functions/README.md
CREATE OR REPLACE FUNCTION public.stk_train_facets()
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
  select jsonb_build_object(
    'brands', coalesce((select jsonb_agg(b order by b) from (select distinct brand b from stk_train_pieces) s), '[]'::jsonb),
    'categories', coalesce((select jsonb_agg(c order by c) from (select distinct category c from stk_train_pieces where category is not null) s), '[]'::jsonb),
    'stores', coalesce((select jsonb_agg(jsonb_build_object('code', code, 'name', name) order by store_id) from stk_train_stores), '[]'::jsonb));
$function$;
revoke execute on function public.stk_train_facets() from public, anon, authenticated;
grant execute on function public.stk_train_facets() to service_role;

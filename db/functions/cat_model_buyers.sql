-- public.cat_model_buyers(p_model text)
-- Generated from the database by db/dev/export_functions.sh. Change the function here, then make the migration
-- with db/dev/make_paste.sh — see db/functions/README.md
CREATE OR REPLACE FUNCTION public.cat_model_buyers(p_model text)
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
  -- Who bought a reference: cat_buyers_of.
  select cat_buyers_of(array[p_model])
$function$;
revoke execute on function public.cat_model_buyers(text) from public, anon, authenticated;
grant execute on function public.cat_model_buyers(text) to service_role;

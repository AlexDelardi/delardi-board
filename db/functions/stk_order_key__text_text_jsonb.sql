-- public.stk_order_key(p_brand text, p_article text, r jsonb)
-- Generated from the database by db/dev/export_functions.sh. Change the function here, then make the migration
-- with db/dev/make_paste.sh — see db/functions/README.md
CREATE OR REPLACE FUNCTION public.stk_order_key(p_brand text, p_article text, r jsonb)
 RETURNS text
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
  select public.stk_order_key(p_brand, p_article, r, public.stk_row_design(p_brand, p_article, r));
$function$;
revoke execute on function public.stk_order_key(text, text, jsonb) from public, anon, authenticated;
grant execute on function public.stk_order_key(text, text, jsonb) to service_role;

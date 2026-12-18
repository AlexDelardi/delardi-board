-- public.stk_sort_text(p_col text, p_serial text, p_brand text, p_article text, p_store text)
-- Generated from the database by db/dev/export_functions.sh. Change the function here, then make the migration
-- with db/dev/make_paste.sh — see db/functions/README.md
CREATE OR REPLACE FUNCTION public.stk_sort_text(p_col text, p_serial text, p_brand text, p_article text, p_store text)
 RETURNS text
 LANGUAGE sql
 IMMUTABLE
 SET search_path TO 'public', 'pg_temp'
AS $function$
  select case p_col when 'serial' then p_serial when 'brand' then p_brand when 'article' then p_article when 'store' then p_store end;
$function$;
revoke execute on function public.stk_sort_text(text, text, text, text, text) from public, anon, authenticated;
grant execute on function public.stk_sort_text(text, text, text, text, text) to service_role;

-- public.cat_ru_for(vals text[])
-- Generated from the database by db/dev/export_functions.sh. Change the function here, then make the migration
-- with db/dev/make_paste.sh — see db/functions/README.md
CREATE OR REPLACE FUNCTION public.cat_ru_for(vals text[])
 RETURNS TABLE(en text, ru text)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  select t.en, t.ru from cat_text_ru t where t.en = any(vals) $function$;
revoke execute on function public.cat_ru_for(text[]) from public, anon, authenticated;
grant execute on function public.cat_ru_for(text[]) to service_role;

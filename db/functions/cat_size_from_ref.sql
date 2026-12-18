-- public.cat_size_from_ref(a text)
-- Generated from the database by db/dev/export_functions.sh. Change the function here, then make the migration
-- with db/dev/make_paste.sh — see db/functions/README.md
CREATE OR REPLACE FUNCTION public.cat_size_from_ref(a text)
 RETURNS text
 LANGUAGE sql
 IMMUTABLE
 SET search_path TO 'public', 'pg_temp'
AS $function$
  select case
    when right(a,3) = '000' or right(a,3) !~ '^[0-9]{2}[0-9]$' then null
    when substr(a,2,1) = 'A' then ltrim(substr(right(a,3),1,2),'0')
    else ltrim(substr(right(a,3),1,2),'0') || ' cm' end $function$;
revoke execute on function public.cat_size_from_ref(text) from public, anon, authenticated;
grant execute on function public.cat_size_from_ref(text) to service_role;

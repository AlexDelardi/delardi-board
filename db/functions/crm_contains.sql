-- public.crm_contains(haystack text, needle text)
-- Generated from the database by db/dev/export_functions.sh. Change the function here, then make the migration
-- with db/dev/make_paste.sh — see db/functions/README.md
CREATE OR REPLACE FUNCTION public.crm_contains(haystack text, needle text)
 RETURNS boolean
 LANGUAGE sql
 IMMUTABLE PARALLEL SAFE
 SET search_path TO 'public', 'pg_temp'
AS $function$
  select case
    when public.crm_blank(needle) is null then true
    when public.crm_blank(haystack) is null then false
    else position(lower(btrim(needle)) in lower(haystack)) > 0
  end
$function$;
revoke execute on function public.crm_contains(text, text) from public, anon, authenticated;
grant execute on function public.crm_contains(text, text) to service_role;

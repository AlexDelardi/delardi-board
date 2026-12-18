-- public.crm_phone_norm(p text)
-- Generated from the database by db/dev/export_functions.sh. Change the function here, then make the migration
-- with db/dev/make_paste.sh — see db/functions/README.md
CREATE OR REPLACE FUNCTION public.crm_phone_norm(p text)
 RETURNS text
 LANGUAGE sql
 IMMUTABLE
 SET search_path TO 'public', 'pg_temp'
AS $function$
  select case
    when d is null or length(d) < 7 then null
    when length(d) = 9 then '+998' || d
    else '+' || d end
  from (select nullif(regexp_replace(coalesce(p, ''), '\D', '', 'g'), '') as d) x
$function$;
revoke execute on function public.crm_phone_norm(text) from public, anon, authenticated;
grant execute on function public.crm_phone_norm(text) to service_role;

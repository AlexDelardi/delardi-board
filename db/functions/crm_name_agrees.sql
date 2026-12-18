-- public.crm_name_agrees(colibri text, marketing text)
-- Generated from the database by db/dev/export_functions.sh. Change the function here, then make the migration
-- with db/dev/make_paste.sh — see db/functions/README.md
CREATE OR REPLACE FUNCTION public.crm_name_agrees(colibri text, marketing text)
 RETURNS boolean
 LANGUAGE sql
 IMMUTABLE PARALLEL SAFE
 SET search_path TO 'public', 'pg_temp'
AS $function$
  with t as (select btrim(coalesce(marketing,'')) as m),
       p as (select m, position(' ' in m||' ') as pos from t)
  select public.crm_contains(colibri, left(m, pos-1))
     and public.crm_contains(colibri, btrim(substring(m from pos)))
  from p
$function$;
revoke execute on function public.crm_name_agrees(text, text) from public, anon, authenticated;
grant execute on function public.crm_name_agrees(text, text) to service_role;

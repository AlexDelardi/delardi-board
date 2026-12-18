-- public.crm_brand_canon(p text)
-- Generated from the database by db/dev/export_functions.sh. Change the function here, then make the migration
-- with db/dev/make_paste.sh — see db/functions/README.md
CREATE OR REPLACE FUNCTION public.crm_brand_canon(p text)
 RETURNS text
 LANGUAGE sql
 STABLE
 SET search_path TO 'public', 'pg_temp'
AS $function$
  select case
    when k is null then null
    when k in ('hublot') then 'Hublot'
    when k in ('bulgari', 'bvlgari') then 'Bulgari'
    when k in ('gp', 'girard perregaux', 'girard-perregaux', 'girardperregaux') then 'Girard-Perregaux'
    when k in ('messika') then 'Messika'
    when k in ('stephen webster') then 'Stephen Webster'
    when k in ('leo pizzo') then 'Leo Pizzo'
    when k in ('dinh van') then 'Dinh Van'
    when k in ('gerald charles') then 'Gerald Charles'
    when k in ('fabio collection', 'fabio') then 'Fabio Collection'
    else coalesce((select brand from crm_transactions where lower(brand) = k and brand <> 'Unassigned' limit 1), initcap(btrim(p)))
  end
  from (select nullif(lower(btrim(regexp_replace(coalesce(p, ''), '\s+', ' ', 'g'))), '') as k) x
$function$;
revoke execute on function public.crm_brand_canon(text) from public, anon, authenticated;
grant execute on function public.crm_brand_canon(text) to service_role;

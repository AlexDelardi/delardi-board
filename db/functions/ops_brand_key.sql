-- public.ops_brand_key(p text)
-- Generated from the database by db/dev/export_functions.sh. Change the function here, then make the migration
-- with db/dev/make_paste.sh — see db/functions/README.md
CREATE OR REPLACE FUNCTION public.ops_brand_key(p text)
 RETURNS text
 LANGUAGE sql
 IMMUTABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
  select case k
           when 'bvlgari' then 'bulgari'
           when 'gp' then 'girardperregaux'
           else k
         end
    from (select regexp_replace(lower(p), '[[:space:][:punct:]\u00a0\u00ab\u00b7\u00bb\u2010-\u2015\u2018-\u201f]',
                                '', 'g') k) x
$function$;
revoke execute on function public.ops_brand_key(text) from public, anon, authenticated;
grant execute on function public.ops_brand_key(text) to service_role;

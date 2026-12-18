-- public.crm_phone_ids(p_digits text)
-- Generated from the database by db/dev/export_functions.sh. Change the function here, then make the migration
-- with db/dev/make_paste.sh — see db/functions/README.md
CREATE OR REPLACE FUNCTION public.crm_phone_ids(p_digits text)
 RETURNS text[]
 LANGUAGE sql
 STABLE
 SET search_path TO 'public', 'pg_temp'
AS $function$
  select coalesce(array_agg(distinct c.client_id order by c.client_id), '{}')
  from crm_clients c
  cross join lateral unnest(string_to_array(coalesce(c.phone_colibri, ''), ';') ||
                            array[c.phone_marketing, c.phone_confirmed, c.phone_telegram, c.match_phone]) ph
  where length(regexp_replace(coalesce(p_digits, ''), '\D', '', 'g')) >= 4
    and regexp_replace(coalesce(ph, ''), '\D', '', 'g') like '%' || regexp_replace(p_digits, '\D', '', 'g') || '%'
$function$;
revoke execute on function public.crm_phone_ids(text) from public, anon, authenticated;
grant execute on function public.crm_phone_ids(text) to service_role;

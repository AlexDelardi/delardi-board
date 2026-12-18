-- public.crm_phones_of(p_colibri text, p_marketing text, p_confirmed text, p_match text)
-- Generated from the database by db/dev/export_functions.sh. Change the function here, then make the migration
-- with db/dev/make_paste.sh — see db/functions/README.md
CREATE OR REPLACE FUNCTION public.crm_phones_of(p_colibri text, p_marketing text, p_confirmed text, p_match text)
 RETURNS text[]
 LANGUAGE sql
 IMMUTABLE
 SET search_path TO 'public', 'pg_temp'
AS $function$
  select coalesce(array_agg(distinct n order by n), '{}')
  from (select crm_phone_norm(x) n
        from unnest(string_to_array(coalesce(p_colibri, ''), ';') || array[p_marketing, p_confirmed, p_match]) x) y
  where n is not null
$function$;
revoke execute on function public.crm_phones_of(text, text, text, text) from public, anon, authenticated;
grant execute on function public.crm_phones_of(text, text, text, text) to service_role;

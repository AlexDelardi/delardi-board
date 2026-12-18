-- public.crm_plausible_dob(p_dob date, p_asof date)
-- Generated from the database by db/dev/export_functions.sh. Change the function here, then make the migration
-- with db/dev/make_paste.sh — see db/functions/README.md
CREATE OR REPLACE FUNCTION public.crm_plausible_dob(p_dob date, p_asof date)
 RETURNS date
 LANGUAGE sql
 IMMUTABLE
 SET search_path TO 'public', 'pg_temp'
AS $function$
  select case when p_dob is not null and p_dob >= date '1920-01-01'
                   and p_dob <= (p_asof - interval '18 years')::date then p_dob end
$function$;
revoke execute on function public.crm_plausible_dob(date, date) from public, anon, authenticated;
grant execute on function public.crm_plausible_dob(date, date) to service_role;

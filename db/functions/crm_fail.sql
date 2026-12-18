-- public.crm_fail(p_message text)
-- Generated from the database by db/dev/export_functions.sh. Change the function here, then make the migration
-- with db/dev/make_paste.sh — see db/functions/README.md
CREATE OR REPLACE FUNCTION public.crm_fail(p_message text)
 RETURNS void
 LANGUAGE plpgsql
 SET search_path TO 'public', 'pg_temp'
AS $function$
begin
  raise exception using errcode = 'P0001', message = p_message;
end $function$;
revoke execute on function public.crm_fail(text) from public, anon, authenticated;
grant execute on function public.crm_fail(text) to service_role;

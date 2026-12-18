-- public.ses_record(p_try bigint, p_ok boolean)
-- Generated from the database by db/dev/export_functions.sh. Change the function here, then make the migration
-- with db/dev/make_paste.sh — see db/functions/README.md
CREATE OR REPLACE FUNCTION public.ses_record(p_try bigint, p_ok boolean)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
begin
  perform public.ses_settle(p_try, p_ok, null, null, null);
end $function$;
revoke execute on function public.ses_record(bigint, boolean) from public, anon, authenticated;
grant execute on function public.ses_record(bigint, boolean) to service_role;

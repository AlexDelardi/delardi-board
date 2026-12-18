-- public.ses_is_known(p_ip text)
-- Generated from the database by db/dev/export_functions.sh. Change the function here, then make the migration
-- with db/dev/make_paste.sh — see db/functions/README.md
CREATE OR REPLACE FUNCTION public.ses_is_known(p_ip text)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  select p_ip is not null and p_ip <> '' and p_ip <> 'unknown'
     and exists (select 1 from public.ses_known_addresses where ip = p_ip and last_ok_at > now() - interval '30 days');
$function$;
revoke execute on function public.ses_is_known(text) from public, anon, authenticated;
grant execute on function public.ses_is_known(text) to service_role;

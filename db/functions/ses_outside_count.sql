-- public.ses_outside_count(p_upto bigint)
-- Generated from the database by db/dev/export_functions.sh. Change the function here, then make the migration
-- with db/dev/make_paste.sh — see db/functions/README.md
CREATE OR REPLACE FUNCTION public.ses_outside_count(p_upto bigint)
 RETURNS bigint
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  select count(*) from public.auth_attempts w
   where not w.ok and w.device_id is null and w.created_at > now() - interval '15 minutes'
     and (p_upto is null or w.id <= p_upto)
     and not public.ses_is_known(w.ip);
$function$;
revoke execute on function public.ses_outside_count(bigint) from public, anon, authenticated;
grant execute on function public.ses_outside_count(bigint) to service_role;

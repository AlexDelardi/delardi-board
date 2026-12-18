-- public.ses_young_wrong_count(p_dev bigint, p_upto bigint)
-- Generated from the database by db/dev/export_functions.sh. Change the function here, then make the migration
-- with db/dev/make_paste.sh — see db/functions/README.md
CREATE OR REPLACE FUNCTION public.ses_young_wrong_count(p_dev bigint, p_upto bigint)
 RETURNS bigint
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  select (select count(*) from public.auth_attempts w join public.ses_devices x on x.id = w.device_id
           where x.created_by = d.created_by and x.first_seen_at > now() - interval '24 hours'
             and not w.ok and w.created_at > now() - interval '15 minutes'
             and (p_upto is null or w.id <= p_upto))
    from public.ses_devices d
   where d.id = p_dev and d.created_by is not null and d.first_seen_at > now() - interval '24 hours';
$function$;
revoke execute on function public.ses_young_wrong_count(bigint, bigint) from public, anon, authenticated;
grant execute on function public.ses_young_wrong_count(bigint, bigint) to service_role;

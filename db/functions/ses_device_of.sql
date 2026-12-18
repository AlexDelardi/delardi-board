-- public.ses_device_of(p_marker_hash text)
-- Generated from the database by db/dev/export_functions.sh. Change the function here, then make the migration
-- with db/dev/make_paste.sh — see db/functions/README.md
CREATE OR REPLACE FUNCTION public.ses_device_of(p_marker_hash text)
 RETURNS bigint
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  select d.id from public.ses_devices d
   where p_marker_hash ~ '^[0-9a-fA-F]{64}$'
     and d.marker_hash = lower(p_marker_hash)
     and d.forgotten_at is null
     and d.last_used_at > now() - interval '90 days'
     and (d.created_by is null
          or exists (select 1 from public.board_users u where u.name = d.created_by and u.active));
$function$;
revoke execute on function public.ses_device_of(text) from public, anon, authenticated;
grant execute on function public.ses_device_of(text) to service_role;

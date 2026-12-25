-- public.dev_heirs(p_name text)
-- Generated from the database by db/dev/export_functions.sh. Change the function here, then make the migration
-- with db/dev/make_paste.sh — see db/functions/README.md
CREATE OR REPLACE FUNCTION public.dev_heirs(p_name text)
 RETURNS TABLE(device_id bigint, heir text)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
  -- The remembered browsers this person was the first to sign in on, each with the active person who used it last beside
  -- them. No heir: nobody else uses it. Read by acc_tasks_of (the question) and acc_switch_off (the change).
  select d.id, (select p.person from ses_device_people p join board_users u on u.name = p.person and u.active
                 where p.device_id = d.id and p.person <> p_name
                 order by p.last_at desc, p.person limit 1)
    from ses_devices d
   where d.created_by = p_name and d.forgotten_at is null and d.last_used_at > now() - interval '90 days'
$function$;
revoke execute on function public.dev_heirs(text) from public, anon, authenticated;
grant execute on function public.dev_heirs(text) to service_role;

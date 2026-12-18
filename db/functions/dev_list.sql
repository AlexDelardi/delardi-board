-- public.dev_list(p_actor text)
-- Generated from the database by db/dev/export_functions.sh. Change the function here, then make the migration
-- with db/dev/make_paste.sh — see db/functions/README.md
CREATE OR REPLACE FUNCTION public.dev_list(p_actor text)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare me jsonb := acc_me(p_actor);
begin
  return coalesce((
    select jsonb_agg(jsonb_build_object('id', d.id, 'name', d.name, 'label', d.label, 'created_by', d.created_by,
             'people', coalesce((select jsonb_agg(p.person order by p.last_at desc, p.person) from ses_device_people p where p.device_id = d.id), '[]'::jsonb),
             'first_seen_at', d.first_seen_at, 'last_used_at', d.last_used_at) order by d.last_used_at desc, d.id desc)
      from ses_devices d
     where d.forgotten_at is null and d.last_used_at > now() - interval '90 days'
       and (d.created_by is null or exists (select 1 from board_users u where u.name = d.created_by and u.active))), '[]'::jsonb);
end $function$;
revoke execute on function public.dev_list(text) from public, anon, authenticated;
grant execute on function public.dev_list(text) to service_role;

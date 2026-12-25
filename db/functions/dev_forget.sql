-- public.dev_forget(p_actor text, p_id bigint)
-- Generated from the database by db/dev/export_functions.sh. Change the function here, then make the migration
-- with db/dev/make_paste.sh — see db/functions/README.md
CREATE OR REPLACE FUNCTION public.dev_forget(p_actor text, p_id bigint)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare me jsonb := acc_me(p_actor); v_what record;
begin
  update ses_devices set forgotten_at = now()
   where id = p_id and forgotten_at is null and last_used_at > now() - interval '90 days'
     and (ses_devices.created_by is null
          or exists (select 1 from board_users u where u.name = ses_devices.created_by and u.active))
   returning name, label into v_what;
  if not found then raise exception 'That device is not on the list.'; end if;
  perform sec_notice('device_forgotten', 'Device forgotten: ' || coalesce(v_what.name, v_what.label, 'unnamed') || '.', null, me->>'name',
    jsonb_build_object('device', p_id, 'name', v_what.name, 'label', v_what.label));
end $function$;
revoke execute on function public.dev_forget(text, bigint) from public, anon, authenticated;
grant execute on function public.dev_forget(text, bigint) to service_role;

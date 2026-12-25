-- public.acc_passcode_notice(p_kind text, p_actor text, p_whose text)
-- Generated from the database by db/dev/export_functions.sh. Change the function here, then make the migration
-- with db/dev/make_paste.sh — see db/functions/README.md
CREATE OR REPLACE FUNCTION public.acc_passcode_notice(p_kind text, p_actor text, p_whose text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
-- A notice that a passcode was looked up (passcode_shown) or that another administrator was given a new one
-- (passcode_replaced): who did it and whose passcode it is, never the passcode or a part of it. A look-up by the only active
-- administrator is written as already read: nobody else could read it. A new passcode for an administrator never is: that
-- person may be switched on, or given the right again, and has to find it.
declare v_id bigint;
begin
  v_id := sec_notice(p_kind,
    case p_kind when 'passcode_shown' then 'Passcode looked up: ' || p_whose || ', by ' || p_actor || '.'
                else 'New passcode for an administrator: ' || p_whose || ', issued by ' || p_actor || '.' end,
    null, p_actor, jsonb_build_object('who', p_actor, 'whose', p_whose));
  if p_kind = 'passcode_shown' and not exists (select 1 from board_users where active and can_manage_access and name <> p_actor) then
    update sec_notices set read_at = now() where id = v_id;
  end if;
end $function$;
revoke execute on function public.acc_passcode_notice(text, text, text) from public, anon, authenticated;
grant execute on function public.acc_passcode_notice(text, text, text) to service_role;

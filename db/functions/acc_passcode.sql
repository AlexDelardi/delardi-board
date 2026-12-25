-- public.acc_passcode(p_actor text, p_person uuid)
-- Generated from the database by db/dev/export_functions.sh. Change the function here, then make the migration
-- with db/dev/make_paste.sh — see db/functions/README.md
CREATE OR REPLACE FUNCTION public.acc_passcode(p_actor text, p_person uuid)
 RETURNS text
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare me jsonb := acc_me(p_actor); u board_users%rowtype;
begin
  select * into u from board_users where id = p_person;
  if not found then raise exception 'That person was not found.'; end if;
  -- wave 6: an administrator's passcode opens this tool. One's own may be looked up, another's only replaced.
  if acc_admin_code(u.id) and u.id <> (me->>'person_id')::uuid then
    raise exception 'An administrator''s passcode cannot be shown. Issue a new one.';
  end if;
  if u.passcode_enc is null then raise exception 'This passcode was set earlier and cannot be shown. Issue a new one.'; end if;
  insert into acc_log(actor, person_id, person, action) values (p_actor, u.id, u.name, 'passcode_view');
  perform acc_passcode_notice('passcode_shown', p_actor, u.name);
  return u.passcode_enc;
end $function$;
revoke execute on function public.acc_passcode(text, uuid) from public, anon, authenticated;
grant execute on function public.acc_passcode(text, uuid) to service_role;

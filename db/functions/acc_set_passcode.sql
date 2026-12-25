-- public.acc_set_passcode(p_actor text, p_person uuid, p_hash text, p_enc text)
-- Generated from the database by db/dev/export_functions.sh. Change the function here, then make the migration
-- with db/dev/make_paste.sh — see db/functions/README.md
CREATE OR REPLACE FUNCTION public.acc_set_passcode(p_actor text, p_person uuid, p_hash text, p_enc text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare me jsonb := acc_me(p_actor); u board_users%rowtype; v_admin boolean;
begin
  if coalesce(p_hash, '') = '' or coalesce(p_enc, '') = '' then raise exception 'A passcode is needed.'; end if;
  select * into u from board_users where id = p_person for update;
  if not found then raise exception 'That person was not found.'; end if;
  if exists (select 1 from board_users where signin_hash = p_hash and id <> p_person) then raise exception 'That passcode is already in use. Generate another.'; end if;
  v_admin := acc_admin_code(u.id);
  update board_users set signin_hash = p_hash, passcode_enc = p_enc, passcode_set_at = now() where id = p_person;
  delete from editor_sessions where display_name = u.name;
  insert into acc_log(actor, person_id, person, action) values (p_actor, u.id, u.name, 'passcode');
  -- wave 6: a new passcode for another administrator is told to the administrators
  if v_admin and u.id <> (me->>'person_id')::uuid then
    perform acc_passcode_notice('passcode_replaced', p_actor, u.name);
  end if;
  return acc_person_json(p_person);
end $function$;
revoke execute on function public.acc_set_passcode(text, uuid, text, text) from public, anon, authenticated;
grant execute on function public.acc_set_passcode(text, uuid, text, text) to service_role;

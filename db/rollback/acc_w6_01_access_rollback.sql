-- Rollback of 20270110_acc_w6_01_access: the functions of Access, the notices, the devices and the login figures as they were, byte
-- for byte, and the tool table. The new functions and the column sec_notices.data go; every notice stays, with its sentence
-- in "body" (the kinds passcode_shown, passcode_replaced, device_full and device_dropped stay in the list by their kind name).
-- A browser that went over to a colleague when its first user was switched off stays with the colleague.
-- Order: first the access-api service and the page from before, then this file. (The new service asks for functions that are
-- gone after it: older lines of History, older notices and "this device" would answer with a fault. The rest works.)
-- With this file rights can be copied to a new person again, and an administrator's passcode can be looked up by another one.
-- Safe to run twice.
begin;
set local lock_timeout = '5s';
drop function if exists public.sec_notice(text, text, text, text, jsonb);
drop function if exists public.ntc_list(text, text, integer, bigint);
-- public.sec_notice(p_kind text, p_body text, p_ip text, p_person text)
-- Generated from the database by db/dev/export_functions.sh. Change the function here, then make the migration
-- with db/dev/make_paste.sh — see db/functions/README.md
CREATE OR REPLACE FUNCTION public.sec_notice(p_kind text, p_body text, p_ip text, p_person text)
 RETURNS bigint
 LANGUAGE sql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  insert into public.sec_notices (kind, body, ip, person) values (p_kind, p_body, p_ip, p_person) returning id;
$function$;
revoke execute on function public.sec_notice(text, text, text, text) from public, anon, authenticated;
grant execute on function public.sec_notice(text, text, text, text) to service_role;
-- public.ntc_list(p_actor text, p_kind text, p_limit integer)
-- Generated from the database by db/dev/export_functions.sh. Change the function here, then make the migration
-- with db/dev/make_paste.sh — see db/functions/README.md
CREATE OR REPLACE FUNCTION public.ntc_list(p_actor text, p_kind text DEFAULT NULL::text, p_limit integer DEFAULT 50)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare me jsonb := acc_me(p_actor); lim int := least(greatest(coalesce(p_limit, 50), 1), 200);
begin
  return jsonb_build_object(
    'unread', (select count(*) from sec_notices where read_at is null),
    'rows', coalesce((select jsonb_agg(jsonb_build_object('id', x.id, 'created_at', x.created_at, 'kind', x.kind, 'body', x.body,
                        'ip', x.ip, 'person', x.person, 'read', x.read_at is not null) order by x.created_at desc, x.id desc)
                      from (select * from sec_notices where p_kind is null or kind = p_kind
                             order by created_at desc, id desc limit lim) x), '[]'::jsonb));
end $function$;
revoke execute on function public.ntc_list(text, text, integer) from public, anon, authenticated;
grant execute on function public.ntc_list(text, text, integer) to service_role;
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
  if u.passcode_enc is null then raise exception 'This passcode was set earlier and cannot be shown. Issue a new one.'; end if;
  insert into acc_log(actor, person_id, person, action) values (p_actor, u.id, u.name, 'passcode_view');
  return u.passcode_enc;
end $function$;
revoke execute on function public.acc_passcode(text, uuid) from public, anon, authenticated;
grant execute on function public.acc_passcode(text, uuid) to service_role;
-- public.acc_set_passcode(p_actor text, p_person uuid, p_hash text, p_enc text)
-- Generated from the database by db/dev/export_functions.sh. Change the function here, then make the migration
-- with db/dev/make_paste.sh — see db/functions/README.md
CREATE OR REPLACE FUNCTION public.acc_set_passcode(p_actor text, p_person uuid, p_hash text, p_enc text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare me jsonb := acc_me(p_actor); u board_users%rowtype;
begin
  if coalesce(p_hash, '') = '' or coalesce(p_enc, '') = '' then raise exception 'A passcode is needed.'; end if;
  select * into u from board_users where id = p_person for update;
  if not found then raise exception 'That person was not found.'; end if;
  if exists (select 1 from board_users where signin_hash = p_hash and id <> p_person) then raise exception 'That passcode is already in use. Generate another.'; end if;
  update board_users set signin_hash = p_hash, passcode_enc = p_enc, passcode_set_at = now() where id = p_person;
  delete from editor_sessions where display_name = u.name;
  insert into acc_log(actor, person_id, person, action) values (p_actor, u.id, u.name, 'passcode');
  return acc_person_json(p_person);
end $function$;
revoke execute on function public.acc_set_passcode(text, uuid, text, text) from public, anon, authenticated;
grant execute on function public.acc_set_passcode(text, uuid, text, text) to service_role;
-- public.acc_save_person(p_actor text, p_person jsonb, p_hash text, p_enc text)
-- Generated from the database by db/dev/export_functions.sh. Change the function here, then make the migration
-- with db/dev/make_paste.sh — see db/functions/README.md
CREATE OR REPLACE FUNCTION public.acc_save_person(p_actor text, p_person jsonb, p_hash text DEFAULT NULL::text, p_enc text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare
  me jsonb := acc_me(p_actor); u board_users%rowtype; v_id uuid; v_name text; v_txt text; v_on boolean; src board_users%rowtype; k text; v_new boolean := false;
  v_rep text; v_sells boolean; v_label text; v_check boolean; v_taken boolean;
begin
  if p_person is null or jsonb_typeof(p_person) <> 'object' then raise exception 'person must be an object.'; end if;
  if not (p_person ? 'person_id') or p_person->>'person_id' is null then
    v_name := btrim(coalesce(p_person->>'name', ''));
    if v_name = '' then raise exception 'Give the person a name.'; end if;
    if length(v_name) > 60 then raise exception 'That name is too long.'; end if;
    if exists (select 1 from board_users where lower(name) = lower(v_name)) then raise exception 'There is already a person with that name.'; end if;
    if coalesce(p_hash, '') = '' or coalesce(p_enc, '') = '' then raise exception 'A new person needs a passcode.'; end if;
    if exists (select 1 from board_users where signin_hash = p_hash) then raise exception 'That passcode is already in use. Generate another.'; end if;
    -- every switch off, whatever the column defaults are: a new person has only what is given here
    insert into board_users(name, signin_hash, passcode_enc, passcode_set_at, active, role) values (v_name, p_hash, p_enc, now(), true, nullif(btrim(coalesce(p_person->>'role', '')), ''))
      returning id into v_id;
    foreach k in array acc_right_keys() loop execute format('update board_users set %I = false where id = $1', k) using v_id; end loop;
    insert into acc_log(actor, person_id, person, action, field, new_value) values (p_actor, v_id, v_name, 'add', 'role', nullif(btrim(coalesce(p_person->>'role', '')), ''));
    v_new := true;
    if p_person ? 'copy_from' and p_person->>'copy_from' is not null then
      select * into src from board_users where id = (p_person->>'copy_from')::uuid;
      if not found then raise exception 'The person to copy rights from was not found.'; end if;
      foreach k in array acc_right_keys() loop
        -- access to this tool and the managers' scorecards are given by hand, never copied
        if k not in ('can_manage_access', 'can_view_manager_kpis') and coalesce((to_jsonb(src)->>k)::boolean, false)
           and not (k = 'can_edit_stock' and not coalesce(src.can_manage_stock, false)) then
          execute format('update board_users set %I = true where id = $1', k) using v_id;
          insert into acc_log(actor, person_id, person, action, field, old_value, new_value) values (p_actor, v_id, v_name, 'right', k, 'false', 'true');
        end if;
      end loop;
    end if;
  else
    v_id := (p_person->>'person_id')::uuid;
  end if;

  -- the fields below are handled the same way for a person just added and for one being changed
  select * into u from board_users where id = v_id for update;
  if not found then raise exception 'That person was not found.'; end if;
  if not v_new and p_person ? 'name' and btrim(coalesce(p_person->>'name', '')) is distinct from u.name then
    raise exception 'A name cannot be changed: it is on this person''s tickets, tasks and notes. Switch the person off and add a new one.';
  end if;
  -- Sells (wave 5 slice 5.3b): a seller is told apart by the name the sales lists show (the sales rep name, else the
  -- person's name). Checked when Sells is switched on or the sales rep name changes, before anything is written (an
  -- unchanged person is never refused):
  --   * while the person sells, that name is not the store's (its source name, label or an old spelling of it);
  --   * a sales rep name (of anyone, selling or not) is no one else's: not another person's name or sales rep name,
  --     switched on or off, selling or not, and not a seller list source name, label or old spelling that is
  --     another person's. (A seller list row that is no one's yet is linked to this person by the seller list
  --     trigger.) The same person's own name and own seller list row are fine. A seller list label is read as stored
  --     on the row (since 5.3b5 crm_rep_names, behind the view crm_sales_reps that shows the person's current label),
  --     so a label a person was known by before a rename stays theirs.
  v_rep := case when p_person ? 'rep' then nullif(btrim(coalesce(p_person->>'rep', '')), '') else u.crm_rep_label end;
  v_sells := case when p_person ? 'sells' then coalesce(p_person->'sells' = 'true'::jsonb, false) else u.sells end;
  v_check := (v_sells and v_sells is distinct from u.sells) or (v_rep is distinct from nullif(btrim(u.crm_rep_label), ''));
  if v_check then
    v_label := lower(btrim(coalesce(nullif(btrim(v_rep), ''), case when v_sells then u.name end)));
    if v_sells and (v_label in ('shared (store)', 'unassigned')
                    or exists (select 1 from crm_sales_reps r where lower(btrim(r.source_name)) = 'unassigned'
                                 and v_label in (lower(btrim(r.source_name)), lower(btrim(r.label))))
                    or exists (select 1 from crm_rep_aliases a where lower(btrim(a.source_name)) = 'unassigned'
                                 and lower(btrim(a.alias)) = v_label)) then
      raise exception 'That sales rep name is the store''s. A seller needs a name of their own.';
    end if;
    if to_regclass('public.crm_rep_names') is null then
      v_taken := exists (select 1 from crm_sales_reps r where r.person_id <> u.id
                           and v_label in (lower(btrim(r.source_name)), lower(btrim(r.label))));
    else
      v_taken := exists (select 1 from crm_rep_names r where r.person_id <> u.id
                           and v_label in (lower(btrim(r.source_name)), lower(btrim(r.label))));
    end if;
    if v_label is not null
       and (v_taken
            or exists (select 1 from board_users o where o.id <> u.id
                         and (lower(btrim(o.name)) = v_label or lower(btrim(o.crm_rep_label)) = v_label))
            or exists (select 1 from crm_rep_aliases a left join crm_sales_reps r on r.source_name = a.source_name
                        where coalesce(a.person_id, r.person_id) <> u.id and lower(btrim(a.alias)) = v_label)) then
      raise exception 'Someone else already has that sales rep name.';
    end if;
  end if;
  if p_person ? 'role' then
    v_txt := nullif(btrim(coalesce(p_person->>'role', '')), '');
    if length(v_txt) > 80 then raise exception 'That role is too long.'; end if;
    if v_txt is distinct from u.role then
      update board_users set role = v_txt where id = u.id;
      insert into acc_log(actor, person_id, person, action, field, old_value, new_value) values (p_actor, u.id, u.name, 'profile', 'role', u.role, v_txt);
    end if;
  end if;
  if p_person ? 'rep' then
    v_txt := nullif(btrim(coalesce(p_person->>'rep', '')), '');
    if length(v_txt) > 40 then raise exception 'That sales rep name is too long.'; end if;
    if v_txt is distinct from u.crm_rep_label then
      update board_users set crm_rep_label = v_txt where id = u.id;
      insert into acc_log(actor, person_id, person, action, field, old_value, new_value) values (p_actor, u.id, u.name, 'profile', 'rep', u.crm_rep_label, v_txt);
    end if;
  end if;
  if p_person ? 'sells' and v_sells is distinct from u.sells then
    update board_users set sells = v_sells where id = u.id;
    insert into acc_log(actor, person_id, person, action, field, old_value, new_value) values (p_actor, u.id, u.name, 'profile', 'sells', u.sells::text, v_sells::text);
  end if;
  -- after the write: a seller is read back as themselves, by their sales rep name and by their name (else the
  -- refusal, and nothing of the save is kept)
  if v_check and v_sells
     and (acc_person_of(coalesce(nullif(btrim(v_rep), ''), u.name), 'seller') is distinct from u.id
          or acc_person_of(u.name, 'seller') is distinct from u.id) then
    raise exception 'Someone else already has that sales rep name.';
  end if;
  if p_person ? 'active' then
    v_on := coalesce((p_person->>'active')::boolean, false);
    if not v_on and u.id = (me->>'person_id')::uuid then raise exception 'You cannot switch yourself off.'; end if;
    -- a person made without a passcode (a former seller, wave 5 slice 5.3a: sign-in value 'none:...') gets one first
    if v_on and not u.active and u.signin_hash like 'none:%' then raise exception 'Issue a passcode first.'; end if;
    if v_on is distinct from u.active then
      update board_users set active = v_on where id = u.id;
      if not v_on then delete from editor_sessions where display_name = u.name; end if;
      insert into acc_log(actor, person_id, person, action, field, old_value, new_value) values (p_actor, u.id, u.name, 'active', 'active', u.active::text, v_on::text);
    end if;
  end if;
  return acc_person_json(u.id);
end $function$;
revoke execute on function public.acc_save_person(text, jsonb, text, text) from public, anon, authenticated;
grant execute on function public.acc_save_person(text, jsonb, text, text) to service_role;
-- public.acc_switch_off(p_actor text, p_person uuid, p_take uuid)
-- Generated from the database by db/dev/export_functions.sh. Change the function here, then make the migration
-- with db/dev/make_paste.sh — see db/functions/README.md
CREATE OR REPLACE FUNCTION public.acc_switch_off(p_actor text, p_person uuid, p_take uuid DEFAULT NULL::uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare
  me jsonb := acc_me(p_actor); u board_users%rowtype; k board_users%rowtype; v_take text; v_rights jsonb; r record;
  v_name text; v_owner text; v_owner_id uuid; v_helper text; v_changed text[];
  v_moved integer := 0; v_unassigned integer := 0; v_cleared integer := 0; v_person jsonb;
begin
  select * into u from board_users where id = p_person for update;
  if not found then raise exception 'That person was not found.'; end if;
  if u.id = (me->>'person_id')::uuid then raise exception 'You cannot switch yourself off.'; end if;
  if p_take is not null then
    if p_take = u.id then raise exception 'A person cannot take their own tasks. Choose someone else.'; end if;
    select * into k from board_users where id = p_take for share;
    if not found then raise exception 'The person to take the tasks was not found.'; end if;
    if not k.active then raise exception 'That person is switched off and cannot take tasks. Choose someone else.'; end if;
    if not (k.can_use_floor_tasks or k.can_use_backoffice_tasks) then
      raise exception 'That person does not use the task tracker. Choose someone else.';
    end if;
    v_take := k.name; v_rights := tsk_me(k.name);
  end if;
  v_name := lower(btrim(u.name));

  -- the tasks the person owns, by the person link (wave 5, slice 5.3b), and the ones they help on, by name (the helper
  -- is free text, with no link)
  for r in select t.task_id, t.owner, t.owner_id, t.helper, t.sensitive, s.ribbon from tsk_tasks t join tsk_scopes s on s.scope_id = t.scope_id
            where not t.archived and t.status <> 'done' and (t.owner_id = u.id or lower(btrim(t.helper)) = v_name)
            order by t.task_id for update of t loop
    v_owner := r.owner; v_owner_id := r.owner_id; v_helper := r.helper; v_changed := '{}';
    if r.owner_id = u.id then
      -- handed over with its link, or left with no owner
      if v_take is not null and tsk_can_see(v_rights, r.ribbon, r.sensitive) then
        v_owner := v_take; v_owner_id := k.id; v_moved := v_moved + 1;
      else
        v_owner := null; v_owner_id := null; v_unassigned := v_unassigned + 1;
      end if;
      v_changed := array_append(v_changed, 'owner'::text);
    end if;
    if lower(btrim(r.helper)) = v_name then
      v_helper := null; v_changed := array_append(v_changed, 'helper'::text); v_cleared := v_cleared + 1;
    elsif v_owner is not null and v_owner is distinct from r.owner and lower(btrim(v_helper)) = lower(btrim(v_owner)) then
      -- the taker was helping on this task and now owns it: nobody helps themself
      v_helper := null; v_changed := array_append(v_changed, 'helper'::text);
    end if;
    update tsk_tasks set owner = v_owner, owner_id = v_owner_id, helper = v_helper, updated_at = now() where task_id = r.task_id;
    insert into tsk_log(task_id, action, actor, payload) values (r.task_id, 'changed', p_actor, jsonb_build_object('changed', to_jsonb(v_changed)));
  end loop;

  v_person := acc_save_person(p_actor, jsonb_build_object('person_id', u.id, 'active', false));
  return jsonb_build_object('person', v_person, 'moved', v_moved, 'unassigned', v_unassigned, 'helper_cleared', v_cleared);
end $function$;
revoke execute on function public.acc_switch_off(text, uuid, uuid) from public, anon, authenticated;
grant execute on function public.acc_switch_off(text, uuid, uuid) to service_role;
-- public.acc_tasks_of(p_actor text, p_person uuid, p_take uuid)
-- Generated from the database by db/dev/export_functions.sh. Change the function here, then make the migration
-- with db/dev/make_paste.sh — see db/functions/README.md
CREATE OR REPLACE FUNCTION public.acc_tasks_of(p_actor text, p_person uuid, p_take uuid DEFAULT NULL::uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare me jsonb := acc_me(p_actor); k board_users%rowtype; v_name text; v_out jsonb;
begin
  select lower(btrim(name)) into v_name from board_users where id = p_person;
  if not found then raise exception 'That person was not found.'; end if;
  -- owned: by the person link (wave 5, slice 5.3b); helped: by name (the helper is free text, with no link)
  v_out := jsonb_build_object(
    'owns',  (select count(*) from tsk_tasks t where not t.archived and t.status <> 'done' and t.owner_id = p_person),
    'helps', (select count(*) from tsk_tasks t where not t.archived and t.status <> 'done' and lower(btrim(t.helper)) = v_name));
  if p_take is not null then
    if p_take = p_person then raise exception 'A person cannot take their own tasks. Choose someone else.'; end if;
    select * into k from board_users where id = p_take;
    if not found then raise exception 'The person to take the tasks was not found.'; end if;
    if not k.active then raise exception 'That person is switched off and cannot take tasks. Choose someone else.'; end if;
    if not (k.can_use_floor_tasks or k.can_use_backoffice_tasks) then
      raise exception 'That person does not use the task tracker. Choose someone else.';
    end if;
    v_out := v_out || jsonb_build_object('cannot_see',
      (select count(*) from tsk_tasks t join tsk_scopes s on s.scope_id = t.scope_id
        where not t.archived and t.status <> 'done' and t.owner_id = p_person
          and not tsk_can_see(tsk_me(k.name), s.ribbon, t.sensitive)));
  end if;
  return v_out;
end $function$;
revoke execute on function public.acc_tasks_of(text, uuid, uuid) from public, anon, authenticated;
grant execute on function public.acc_tasks_of(text, uuid, uuid) to service_role;
-- public.acc_snapshot(p_actor text)
-- Generated from the database by db/dev/export_functions.sh. Change the function here, then make the migration
-- with db/dev/make_paste.sh — see db/functions/README.md
CREATE OR REPLACE FUNCTION public.acc_snapshot(p_actor text)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare me jsonb := acc_me(p_actor);
begin
  return jsonb_build_object('me', me, 'rights', to_jsonb(acc_right_keys()),
    'people', coalesce((select jsonb_agg(acc_person_json(u.id) order by u.active desc, u.created_at, u.name) from board_users u), '[]'),
    'history', coalesce((select jsonb_agg(to_jsonb(h) order by h.at desc, h.log_id desc) from (
        select log_id, at, actor, person_id, person, action, field, old_value, new_value from acc_log order by at desc, log_id desc limit 200) h), '[]'));
end $function$;
revoke execute on function public.acc_snapshot(text) from public, anon, authenticated;
grant execute on function public.acc_snapshot(text) to service_role;
-- public.dev_forget(p_actor text, p_id bigint)
-- Generated from the database by db/dev/export_functions.sh. Change the function here, then make the migration
-- with db/dev/make_paste.sh — see db/functions/README.md
CREATE OR REPLACE FUNCTION public.dev_forget(p_actor text, p_id bigint)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare me jsonb := acc_me(p_actor); v_what text;
begin
  update ses_devices set forgotten_at = now()
   where id = p_id and forgotten_at is null and last_used_at > now() - interval '90 days'
     and (ses_devices.created_by is null
          or exists (select 1 from board_users u where u.name = ses_devices.created_by and u.active))
   returning coalesce(name, label, 'unnamed') into v_what;
  if not found then raise exception 'That device is not on the list.'; end if;
  perform sec_notice('device_forgotten', 'Device forgotten: ' || v_what || '.', null, me->>'name');
end $function$;
revoke execute on function public.dev_forget(text, bigint) from public, anon, authenticated;
grant execute on function public.dev_forget(text, bigint) to service_role;
-- public.ses_settle(p_try bigint, p_ok boolean, p_person text, p_label text, p_new_marker_hash text)
-- Generated from the database by db/dev/export_functions.sh. Change the function here, then make the migration
-- with db/dev/make_paste.sh — see db/functions/README.md
CREATE OR REPLACE FUNCTION public.ses_settle(p_try bigint, p_ok boolean, p_person text, p_label text, p_new_marker_hash text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare t public.auth_attempts%rowtype;
        lim int;
        lbl text;
        new_id bigint;
        msg text;
        creator text;
begin
  perform pg_advisory_xact_lock(hashtext('ses_record'));
  select * into t from public.auth_attempts where id = p_try;
  if not found or t.ok then return jsonb_build_object('new_device', false); end if;

  if p_ok then
    update public.auth_attempts set ok = true where id = p_try;
    if t.ip is not null and t.ip <> '' and t.ip <> 'unknown' then
      insert into public.ses_known_addresses (ip, last_ok_at) values (t.ip, now())
      on conflict (ip) do update set last_ok_at = excluded.last_ok_at;
    end if;

    -- Devices unused for 90 days go, except the device of this try and any device with a try in the last 15 minutes
    -- (its own sender is between gate and settle right now).
    delete from public.ses_devices d
     where d.last_used_at < now() - interval '90 days' and d.id is distinct from t.device_id
       and not exists (select 1 from public.auth_attempts a
                        where a.device_id = d.id and a.created_at > now() - interval '15 minutes');

    -- The device of this try may be gone since the gate: then this is a sign-in with no device.
    if t.device_id is not null and not exists (select 1 from public.ses_devices where id = t.device_id) then
      update public.auth_attempts set device_id = null where id = p_try;
      t.device_id := null;
    end if;

    if t.device_id is not null then
      update public.ses_devices set last_used_at = now() where id = t.device_id;
      if nullif(p_person, '') is not null then
        insert into public.ses_device_people (device_id, person, last_at) values (t.device_id, p_person, now())
        on conflict (device_id, person) do update set last_at = excluded.last_at;
      end if;
      return jsonb_build_object('new_device', false);
    end if;

    if p_new_marker_hash ~ '^[0-9a-fA-F]{64}$'
       and not exists (select 1 from public.ses_devices where marker_hash = lower(p_new_marker_hash)) then
      -- At most 8 live devices per creator (see above): make room first, or remember nothing.
      if nullif(p_person, '') is not null
         and (select count(*) from public.ses_devices
               where created_by = p_person and forgotten_at is null
                 and last_used_at > now() - interval '90 days') >= 8 then
        update public.ses_devices set forgotten_at = now()
         where id = (select x.id from public.ses_devices x
                      where x.created_by = p_person and x.forgotten_at is null
                        and x.last_used_at > now() - interval '90 days'
                        and not exists (select 1 from public.ses_device_people p
                                         where p.device_id = x.id and p.person <> p_person)
                      order by x.last_used_at, x.id
                      limit 1);
        if not found then return jsonb_build_object('new_device', false); end if;
      end if;
      lbl := left(btrim(coalesce(p_label, '')), 60);
      insert into public.ses_devices (marker_hash, label, created_by)
      values (lower(p_new_marker_hash), nullif(lbl, ''), nullif(p_person, ''))
      on conflict (marker_hash) do nothing returning id into new_id;
      if new_id is not null then
        if nullif(p_person, '') is not null then
          insert into public.ses_device_people (device_id, person, last_at) values (new_id, p_person, now());
        end if;
        update public.auth_attempts set device_id = new_id where id = p_try;
        perform public.sec_notice('new_device',
          'Signed in on a new device: ' || coalesce(nullif(lbl, ''), 'unnamed') || '.', t.ip, nullif(p_person, ''));
        return jsonb_build_object('new_device', true);
      end if;
    end if;
    return jsonb_build_object('new_device', false);
  end if;

  if t.device_id is not null then
    -- A try with a device is judged by its device only: no address or outside notice.
    -- The body carries the device's number (never its fingerprint), so two devices on one address each get a notice
    -- and the same device is told about once in 15 minutes.
    msg := '5 wrong passcodes on one remembered device (#' || t.device_id || '); that device is paused for 15 minutes.';
    if (select count(*) from public.auth_attempts
         where device_id = t.device_id and not ok and id <= t.id
           and created_at > now() - interval '15 minutes') >= 5
       and not exists (select 1 from public.sec_notices
                        where kind = 'signin_pause_device' and body = msg and created_at > now() - interval '15 minutes') then
      perform public.sec_notice('signin_pause_device', msg, t.ip, null);
    end if;
    -- The person's shared allowance (devices first seen in the last 24 hours only; null for an older device):
    -- 40 or more wrong tries, its own kind of notice, once per 15 minutes per person.
    creator := (select created_by from public.ses_devices where id = t.device_id);
    if public.ses_young_wrong_count(t.device_id, t.id) >= 40
       and not exists (select 1 from public.sec_notices
                        where kind = 'signin_pause_person' and person = creator
                          and created_at > now() - interval '15 minutes') then
      perform public.sec_notice('signin_pause_person',
        '40 wrong passcodes across the devices one person first signed in on in the last 24 hours; those devices are paused for 15 minutes.',
        t.ip, creator);
    end if;
    return jsonb_build_object('new_device', false);
  end if;

  if t.ip <> 'unknown' and (select count(*) from public.auth_attempts
                             where ip = t.ip and device_id is null and not ok and id <= t.id
                               and created_at > now() - interval '15 minutes') >= 5
     and not exists (select 1 from public.sec_notices
                      where kind = 'signin_pause_address' and ip = t.ip and created_at > now() - interval '15 minutes') then
    perform public.sec_notice('signin_pause_address',
      '5 wrong passcodes from one address; that address is paused for 15 minutes.', t.ip, null);
  end if;
  select outside_limit into lim from public.ses_settings;
  lim := coalesce(lim, 20);
  if not public.ses_is_known(t.ip) and public.ses_outside_count(t.id) >= lim
     and not exists (select 1 from public.sec_notices
                      where kind = 'signin_pause_outside' and created_at > now() - interval '15 minutes') then
    perform public.sec_notice('signin_pause_outside',
      lim || ' wrong passcodes from unknown addresses; sign-in from unknown addresses is paused for 15 minutes.', t.ip, null);
  end if;
  return jsonb_build_object('new_device', false);
end $function$;
revoke execute on function public.ses_settle(bigint, boolean, text, text, text) from public, anon, authenticated;
grant execute on function public.ses_settle(bigint, boolean, text, text, text) to service_role;
-- public.crm_export_record(p_actor text, p_kind text, p_filters jsonb, p_rows integer, p_phones boolean)
-- Generated from the database by db/dev/export_functions.sh. Change the function here, then make the migration
-- with db/dev/make_paste.sh — see db/functions/README.md
CREATE OR REPLACE FUNCTION public.crm_export_record(p_actor text, p_kind text, p_filters jsonb, p_rows integer, p_phones boolean)
 RETURNS bigint
 LANGUAGE plpgsql
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare
  v_id bigint;
  v_actor text := coalesce(nullif(btrim(p_actor), ''), 'unknown');
  v_kind text := case when p_kind = 'birthdays' then 'birthdays' else 'list' end;
  v_rows integer := greatest(coalesce(p_rows, 0), 0);
  v_phones boolean := coalesce(p_phones, false);
begin
  insert into crm_export_log (actor, kind, filters, rows_out, with_phones)
  values (v_actor, v_kind, coalesce(p_filters, '{}'::jsonb), v_rows, v_phones)
  returning id into v_id;
  -- wave 3.4: a notice for the administrator in Access. Who, which list, how many rows, with or without phone
  -- numbers; never a client's name, number or phone, and not the filters (a search can hold a name or a phone).
  perform sec_notice('crm_export',
    format('CRM export by %s: %s, %s %s, %s.', v_actor,
           case v_kind when 'birthdays' then 'birthday list' else 'client list' end,
           v_rows, case when v_rows = 1 then 'row' else 'rows' end,
           case when v_phones then 'with phone numbers' else 'without phone numbers' end),
    null, v_actor);
  return v_id;
end
$function$;
revoke execute on function public.crm_export_record(text, text, jsonb, integer, boolean) from public, anon, authenticated;
grant execute on function public.crm_export_record(text, text, jsonb, integer, boolean) to service_role;
-- public.usage_report(p_days integer)
-- Generated from the database by db/dev/export_functions.sh. Change the function here, then make the migration
-- with db/dev/make_paste.sh — see db/functions/README.md
CREATE OR REPLACE FUNCTION public.usage_report(p_days integer DEFAULT 30)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare
  d int := least(greatest(coalesce(p_days, 30), 7), 365);
  today date := (now() at time zone 'Asia/Tashkent')::date;
  tool_list text[] := coalesce((select array_agg(a.id order by a.position) from public.app_tools a where a.active), '{}');
  doc jsonb;
begin
  with
  log as (
    select u.*, (u.at at time zone 'Asia/Tashkent')::date as day from usage_logins u
     where not u.is_test and u.at >= (today - d + 1)::timestamp at time zone 'Asia/Tashkent'),
  rights as (
    select b.name, b.active, t.tool, coalesce((hub_tools(b.name)->>t.tool)::boolean, false) as allowed
      from board_users b cross join unnest(tool_list) as t(tool)
     where b.name not ilike 'Claude%'),
  people as (
    select name, bool_or(active) active from (
      select name, active from board_users where active and name not ilike 'Claude%'
      union all select distinct who, false from log) x
    group by name),
  per_tool as (
    select p.name, t.tool,
      coalesce((select bool_and(coalesce(r.allowed, false) and r.active) from rights r where r.name = p.name and r.tool = t.tool), false) as allowed,
      (select count(*) from log l where l.who = p.name and l.tool = t.tool) as logins,
      (select count(distinct l.day) from log l where l.who = p.name and l.tool = t.tool) as days,
      (select max(u.at) from usage_logins u where u.who = p.name and u.tool = t.tool and not u.is_test) as last_at
      from people p cross join unnest(tool_list) as t(tool)),
  person as (
    select p.name, p.active,
      (select count(*) from log l where l.who = p.name and l.day > today - 7) as logins_7,
      (select count(*) from log l where l.who = p.name) as logins_n,
      (select count(distinct l.day) from log l where l.who = p.name and l.day > today - 7) as days_7,
      (select count(distinct l.day) from log l where l.who = p.name) as days_n,
      (select max(u.at) from usage_logins u where u.who = p.name and not u.is_test) as last_at,
      (select u.tool from usage_logins u where u.who = p.name and not u.is_test order by u.at desc, u.id desc limit 1) as last_tool,
      (select jsonb_object_agg(pt.tool, jsonb_build_object('allowed', pt.allowed, 'logins', pt.logins, 'days', pt.days, 'last_at', pt.last_at))
         from per_tool pt where pt.name = p.name) as tools
      from people p)
  select jsonb_build_object(
    'as_of', now(), 'today', today, 'days', d,
    'since', (select min(at) from usage_logins where not is_test),
    'tools', to_jsonb(tool_list),
    'people', coalesce((select jsonb_agg(to_jsonb(x) order by x.active desc, x.last_at desc nulls last, x.name) from person x), '[]'),
    'daily', (select jsonb_agg(jsonb_build_object('day', g.day,
        'logins', (select count(*) from log l where l.day = g.day),
        'people', (select count(distinct l.who) from log l where l.day = g.day)) order by g.day)
      from (select gs::date as day from generate_series((today - d + 1)::timestamp, today::timestamp, interval '1 day') gs) g),
    'recent', coalesce((select jsonb_agg(jsonb_build_object('at', x.at, 'who', x.who, 'tool', x.tool) order by x.at desc, x.id desc)
      from (select id, at, who, tool from usage_logins where not is_test order by at desc, id desc limit 100) x), '[]')
  ) into doc;
  return doc;
end $function$;
revoke execute on function public.usage_report(integer) from public, anon, authenticated;
grant execute on function public.usage_report(integer) to service_role;
drop function if exists public.acc_history(text, uuid, bigint);
drop function if exists public.acc_passcode_notice(text, text, text);
drop function if exists public.acc_admin_code(uuid);
drop function if exists public.dev_heirs(text);
drop function if exists public.dev_this(text, text);
alter table public.sec_notices drop column if exists data;
alter table public.ses_devices drop column if exists handed_over;
update public.app_tools set no_right = 'hide' where id = 'access' and no_right <> 'hide';
update public.app_tools set desc_ru = 'Кто что делает и к какому сроку — в бутике и в бэк-офисе.'
 where id = 'tasks' and desc_ru <> 'Кто что делает и к какому сроку — в бутике и в бэк-офисе.';
commit;
notify pgrst, 'reload schema';

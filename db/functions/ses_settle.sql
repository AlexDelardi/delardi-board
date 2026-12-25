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
        gone record;
        held int := 0;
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
      lbl := left(btrim(coalesce(p_label, '')), 60);
      -- At most 8 live devices per creator (see above): make room first, or remember nothing. One taken over from a colleague
      -- who was switched off (wave 6) is beside the eight.
      if nullif(p_person, '') is not null then
        held := (select count(*) from public.ses_devices
                  where created_by = p_person and forgotten_at is null and not handed_over
                    and last_used_at > now() - interval '90 days');
      end if;
      if held >= 8 then
        update public.ses_devices set forgotten_at = now()
         where id = (select x.id from public.ses_devices x
                      where x.created_by = p_person and x.forgotten_at is null and not x.handed_over
                        and x.last_used_at > now() - interval '90 days'
                        and not exists (select 1 from public.ses_device_people p
                                         where p.device_id = x.id and p.person <> p_person)
                      order by x.last_used_at, x.id
                      limit 1)
         returning id, name, label into gone;
        -- wave 6: neither happens in silence. Not remembered: at most one notice a day per person.
        if not found then
          if not exists (select 1 from public.sec_notices
                          where kind = 'device_full' and person = p_person and created_at > now() - interval '1 day') then
            perform public.sec_notice('device_full',
              'A new device was not remembered: this person already has ' || held || ' remembered devices, all used by others too. Forget one in Devices.',
              t.ip, p_person, jsonb_build_object('count', held, 'label', nullif(lbl, '')));
          end if;
          return jsonb_build_object('new_device', false);
        end if;
        perform public.sec_notice('device_dropped',
          'An old device was forgotten to make room for a new one: ' || coalesce(gone.name, gone.label, 'unnamed') || '.',
          t.ip, p_person, jsonb_build_object('device', gone.id, 'name', gone.name, 'label', gone.label));
      end if;
      insert into public.ses_devices (marker_hash, label, created_by)
      values (lower(p_new_marker_hash), nullif(lbl, ''), nullif(p_person, ''))
      on conflict (marker_hash) do nothing returning id into new_id;
      if new_id is not null then
        if nullif(p_person, '') is not null then
          insert into public.ses_device_people (device_id, person, last_at) values (new_id, p_person, now());
        end if;
        update public.auth_attempts set device_id = new_id where id = p_try;
        perform public.sec_notice('new_device',
          'Signed in on a new device: ' || coalesce(nullif(lbl, ''), 'unnamed') || '.', t.ip, nullif(p_person, ''),
          jsonb_build_object('device', new_id, 'label', nullif(lbl, '')));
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
      perform public.sec_notice('signin_pause_device', msg, t.ip, null, jsonb_build_object('device', t.device_id, 'count', 5));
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
        t.ip, creator, jsonb_build_object('count', 40));
    end if;
    return jsonb_build_object('new_device', false);
  end if;

  if t.ip <> 'unknown' and (select count(*) from public.auth_attempts
                             where ip = t.ip and device_id is null and not ok and id <= t.id
                               and created_at > now() - interval '15 minutes') >= 5
     and not exists (select 1 from public.sec_notices
                      where kind = 'signin_pause_address' and ip = t.ip and created_at > now() - interval '15 minutes') then
    perform public.sec_notice('signin_pause_address',
      '5 wrong passcodes from one address; that address is paused for 15 minutes.', t.ip, null, jsonb_build_object('count', 5));
  end if;
  select outside_limit into lim from public.ses_settings;
  lim := coalesce(lim, 20);
  if not public.ses_is_known(t.ip) and public.ses_outside_count(t.id) >= lim
     and not exists (select 1 from public.sec_notices
                      where kind = 'signin_pause_outside' and created_at > now() - interval '15 minutes') then
    perform public.sec_notice('signin_pause_outside',
      lim || ' wrong passcodes from unknown addresses; sign-in from unknown addresses is paused for 15 minutes.', t.ip, null, jsonb_build_object('count', lim));
  end if;
  return jsonb_build_object('new_device', false);
end $function$;
revoke execute on function public.ses_settle(bigint, boolean, text, text, text) from public, anon, authenticated;
grant execute on function public.ses_settle(bigint, boolean, text, text, text) to service_role;

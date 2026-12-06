-- Wait at most 5 seconds for a lock (applied as one transaction): if it fails on a lock, nothing is changed; run it again.
set local lock_timeout = '5s';

-- Remembered devices for sign-in: a browser that signed in before is known by the SHA-256 of a random marker it keeps
-- (the fingerprint, 64 hex characters; the marker itself is never stored). A remembered device has its own allowance:
-- 5 wrong tries in 15 minutes pauses that device, whatever its address.
--
-- What counts where (so the three rules never use each other's allowance):
--   * device rule  : wrong tries that carry this device id.
--   * address rule : wrong tries from the address that carry NO device id. A remembered device is judged only by its
--                    own count, so it cannot use up the allowance of a newcomer on the same network, and vice versa.
--   * outside rule : wrong tries from addresses that are not known, again only tries with no device id.
--   * shared rule : the devices a person first signed in on in the last 24 hours (first_seen_at) share one allowance
--                    of 40 wrong tries in 15 minutes (forgotten ones, and ones unused for 90 days, still count while
--                    their rows or tries exist), so a person who knows one passcode cannot get fresh tries by signing
--                    in again to make new devices. When it is used up, those young devices are paused until the oldest
--                    of those tries is 15 minutes old. A device older than 24 hours is outside this rule (its tries do
--                    not count, and it is not paused by it): it has only its own 5-in-15-minutes rule, so one person's
--                    passcode cannot pause a shared browser such as the till that others use. A device with no known
--                    creator has only its own rule.
-- A remembered device is not stopped by the address or the outside rule.
-- An unknown, malformed, forgotten or 90-day-unused fingerprint is treated as no device, silently.
--
-- The live service calls ses_gate(p_ip) and ses_record(p_try, p_ok) by argument names. Both stay as they are, with the
-- same answers; the device behaviour is added as ses_gate(p_ip, p_device) (no default, so a one-argument call stays
-- unambiguous) and ses_settle. Gate and settle take the same advisory lock as before.

alter table public.auth_attempts add column if not exists device_id bigint;   -- no foreign key: a device may be deleted, old tries stay
create index if not exists auth_attempts_device_idx on public.auth_attempts (device_id, created_at) where device_id is not null;

-- Indexes for the gate under attack: wrong tries without a device (outside count), and the notice look-ups.
-- (auth_attempts_device_idx above already serves the per-device and per-creator counts.)
create index if not exists auth_attempts_outside_idx on public.auth_attempts (created_at) where not ok and device_id is null;
create index if not exists sec_notices_kind_idx on public.sec_notices (kind, created_at);

create table if not exists public.ses_devices (
  id bigint generated always as identity primary key,
  marker_hash text not null unique,                       -- 64 lower-case hex characters
  label text,                                             -- what the browser looked like when first remembered, at most 60 characters
  created_by text,                                        -- the person whose right sign-in created it (null: not known)
  name text,                                              -- a name a person may give it later
  first_seen_at timestamptz not null default now(),
  last_used_at timestamptz not null default now(),        -- moves on each right sign-in; 90 unused days = gone
  forgotten_at timestamptz                                -- set when a person asks to forget the device
);
-- For a database that already has the table from an earlier run of this file.
alter table public.ses_devices add column if not exists created_by text;
alter table public.ses_devices enable row level security;
revoke all on public.ses_devices from anon, authenticated;

create table if not exists public.ses_device_people (
  device_id bigint not null references public.ses_devices(id) on delete cascade,
  person text not null,
  last_at timestamptz not null,
  primary key (device_id, person)
);
alter table public.ses_device_people enable row level security;
revoke all on public.ses_device_people from anon, authenticated;

-- One row of settings. outside_limit: wrong tries in 15 minutes from unknown addresses before they are all paused.
create table if not exists public.ses_settings (
  one boolean primary key default true check (one),
  outside_limit int not null default 20 check (outside_limit > 0)
);
alter table public.ses_settings enable row level security;
revoke all on public.ses_settings from anon, authenticated;
insert into public.ses_settings (one) values (true) on conflict do nothing;

-- The id of the remembered device with this fingerprint: not forgotten, used in the last 90 days, and created by
-- nobody in particular or by a person who is still active in board_users (a person who left, or was switched off,
-- takes the devices they created with them). Otherwise null
-- (also for a null, empty or malformed fingerprint). Upper-case hex is accepted and read as lower case.
create or replace function public.ses_device_of(p_marker_hash text) returns bigint
language sql stable security definer set search_path = public as $$
  select d.id from public.ses_devices d
   where p_marker_hash ~ '^[0-9a-fA-F]{64}$'
     and d.marker_hash = lower(p_marker_hash)
     and d.forgotten_at is null
     and d.last_used_at > now() - interval '90 days'
     and (d.created_by is null
          or exists (select 1 from public.board_users u where u.name = d.created_by and u.active));
$$;
revoke execute on function public.ses_device_of(text) from public, anon, authenticated;

-- Wrong tries in the last 15 minutes from addresses that are not known, not counting tries with a device.
-- With p_upto, only tries up to and including that try id.
create or replace function public.ses_outside_count(p_upto bigint) returns bigint
language sql stable security definer set search_path = public as $$
  select count(*) from public.auth_attempts w
   where not w.ok and w.device_id is null and w.created_at > now() - interval '15 minutes'
     and (p_upto is null or w.id <= p_upto)
     and not public.ses_is_known(w.ip);
$$;
revoke execute on function public.ses_outside_count(bigint) from public, anon, authenticated;

-- The shared rule's count for device p_dev: wrong tries in the last 15 minutes on all devices its creator first signed
-- in on in the last 24 hours (forgotten ones included). Null when the rule does not apply to p_dev: no known creator,
-- or p_dev itself first seen more than 24 hours ago. With p_upto, only tries up to and including that try id.
create or replace function public.ses_young_wrong_count(p_dev bigint, p_upto bigint) returns bigint
language sql stable security definer set search_path = public as $$
  select (select count(*) from public.auth_attempts w join public.ses_devices x on x.id = w.device_id
           where x.created_by = d.created_by and x.first_seen_at > now() - interval '24 hours'
             and not w.ok and w.created_at > now() - interval '15 minutes'
             and (p_upto is null or w.id <= p_upto))
    from public.ses_devices d
   where d.id = p_dev and d.created_by is not null and d.first_seen_at > now() - interval '24 hours';
$$;
revoke execute on function public.ses_young_wrong_count(bigint, bigint) from public, anon, authenticated;

-- → {"allowed": false, "scope": "device" | "address" | "outside"} (nothing written), or
--   {"allowed": true, "try": id, "device": true | false} with the try already stored as a wrong try (with the device id
--   when the fingerprint is a remembered device). A null or empty address is stored as 'unknown'.
create or replace function public.ses_gate(p_ip text, p_device text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare a text := coalesce(nullif(p_ip, ''), 'unknown');
        d bigint;
        lim int;
        tid bigint;
begin
  perform pg_advisory_xact_lock(hashtext('ses_record'));
  d := public.ses_device_of(p_device);
  if d is not null then
    if (select count(*) from public.auth_attempts
         where device_id = d and not ok and created_at > now() - interval '15 minutes') >= 5 then
      return jsonb_build_object('allowed', false, 'scope', 'device');
    end if;
    -- The shared rule, only for a device first seen in the last 24 hours (see the top of this file).
    if public.ses_young_wrong_count(d, null) >= 40 then
      return jsonb_build_object('allowed', false, 'scope', 'device');
    end if;
  else
    if a <> 'unknown'
       and (select count(*) from public.auth_attempts
             where ip = a and device_id is null and not ok and created_at > now() - interval '15 minutes') >= 5 then
      return jsonb_build_object('allowed', false, 'scope', 'address');
    end if;
    select outside_limit into lim from public.ses_settings;
    if not public.ses_is_known(a) and public.ses_outside_count(null) >= coalesce(lim, 20) then
      return jsonb_build_object('allowed', false, 'scope', 'outside');
    end if;
  end if;
  insert into public.auth_attempts (ip, ok, device_id) values (a, false, d) returning id into tid;
  return jsonb_build_object('allowed', true, 'try', tid, 'device', d is not null);
end $$;
revoke execute on function public.ses_gate(text, text) from public, anon, authenticated;

-- The one-argument call the live service makes: same rules for a sender with no device, same answer (no 'device' key).
create or replace function public.ses_gate(p_ip text) returns jsonb
language sql security definer set search_path = public as $$
  select public.ses_gate(p_ip, null) - 'device';
$$;
revoke execute on function public.ses_gate(text) from public, anon, authenticated;

-- Settles a try that ses_gate let in (as ses_record did), and remembers devices.
-- Wrong: the try stays as stored. The notice is written when the window holds 5 or more wrong tries of its device
--   (device try) or from its address / the limit or more from unknown addresses (try with no device), and no notice
--   of that kind (for that device or address) was written in the last 15 minutes.
-- Right: the try becomes right and its address becomes known. Devices unused for 90 days are deleted first (never the
--   device of this try). If the try has a device: last_used_at moves and (device, person) is noted. If it has none and
--   p_new_marker_hash is a 64-hex fingerprint not on the list, a device is created with p_label (cut to 60 characters),
--   the person is attached, the try carries it, and a new_device notice is written (it names the label, never the
--   fingerprint). A fingerprint already on the list (even a forgotten one) is not added again.
--   At most 8 live devices per creator: when the person already has 8, the least recently used of them on which nobody
--   but that person has signed in (ses_device_people) is forgotten first; if every one of the 8 is shared with someone
--   else, no device is created at all (the sign-in is still right, the answer is new_device false), so one person can
--   never un-remember a browser that others use.
-- → {"new_device": true | false}. An unknown id does nothing; a try already settled as right is never changed.
create or replace function public.ses_settle(p_try bigint, p_ok boolean, p_person text, p_label text, p_new_marker_hash text)
returns jsonb
language plpgsql security definer set search_path = public as $$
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
end $$;
revoke execute on function public.ses_settle(bigint, boolean, text, text, text) from public, anon, authenticated;

-- The two-argument call the live service makes: same signature and answer (nothing), no person, label or marker.
create or replace function public.ses_record(p_try bigint, p_ok boolean) returns void
language plpgsql security definer set search_path = public as $$
begin
  perform public.ses_settle(p_try, p_ok, null, null, null);
end $$;
revoke execute on function public.ses_record(bigint, boolean) from public, anon, authenticated;

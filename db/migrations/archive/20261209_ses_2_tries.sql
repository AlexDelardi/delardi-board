-- Wrong-try limit for sign-in, kept in the database so every tool applies the same rule.
--
-- Order of a sign-in try: the service first asks ses_gate(address). If the address is paused, gate says so and
-- writes nothing. If not, gate immediately stores the try as a WRONG try and hands back its id, so a try counts
-- against the limits from the moment it is let in (many tries arriving at once cannot all slip past the gate).
-- The service then checks the passcode and calls ses_record(id, right_or_wrong) to settle that try.
-- Gate and record both take one lock first, so tries are handled one at a time.
--
-- An address is "known" when it had a right passcode in the last 30 days. That fact lives in ses_known_addresses,
-- not in auth_attempts, because auth_attempts is pruned after 7 days and would forget the address too early.
-- A null, empty or 'unknown' address is never known.
-- Rule 1: 5 wrong tries from one address in 15 minutes pauses that address.
--         It applies to real addresses only: null, empty and 'unknown' tries come from many senders at once,
--         so pausing "the" unknown address on 5 tries would lock out everyone behind it. They follow rule 2 only.
-- Rule 2: 20 wrong tries in 15 minutes from addresses that are not known pauses every not-known address.
-- A known address is not stopped by rule 2.
-- Notices are written when a try is settled as wrong, not when it is let in: the 5th try may turn out to be the
-- right passcode, and then nobody is paused. Each rule writes one notice: the one for the try that is the 5th
-- (or 20th) wrong try in the window, counted in the order the tries were let in.

drop function if exists public.ses_record(text, boolean);
drop function if exists public.ses_outside_count();

create table if not exists public.ses_known_addresses (
  ip text primary key,
  last_ok_at timestamptz not null
);
alter table public.ses_known_addresses enable row level security;
revoke all on public.ses_known_addresses from anon, authenticated;

-- Copies each address's latest right try from auth_attempts into ses_known_addresses (never an empty/'unknown' address).
-- Run once below so addresses that signed in before this change are known from day one; safe to repeat.
create or replace function public.ses_seed_known() returns void
language sql security definer set search_path = public as $$
  insert into public.ses_known_addresses (ip, last_ok_at)
  select ip, max(created_at) from public.auth_attempts
   where ok and ip is not null and ip <> '' and ip <> 'unknown'
   group by ip
  on conflict (ip) do update set last_ok_at = greatest(public.ses_known_addresses.last_ok_at, excluded.last_ok_at);
$$;
revoke execute on function public.ses_seed_known() from public, anon, authenticated;
select public.ses_seed_known();

-- True when the address had a right passcode in the last 30 days.
create or replace function public.ses_is_known(p_ip text) returns boolean
language sql stable security definer set search_path = public as $$
  select p_ip is not null and p_ip <> '' and p_ip <> 'unknown'
     and exists (select 1 from public.ses_known_addresses where ip = p_ip and last_ok_at > now() - interval '30 days');
$$;
revoke execute on function public.ses_is_known(text) from public, anon, authenticated;

-- Number of wrong tries in the last 15 minutes from addresses that are not known.
-- With p_upto, only tries up to and including that try id (the position of a try among them).
create or replace function public.ses_outside_count(p_upto bigint) returns bigint
language sql stable security definer set search_path = public as $$
  select count(*) from public.auth_attempts w
   where not w.ok and w.created_at > now() - interval '15 minutes'
     and (p_upto is null or w.id <= p_upto)
     and not public.ses_is_known(w.ip);
$$;
revoke execute on function public.ses_outside_count(bigint) from public, anon, authenticated;

-- → {"allowed": false, "scope": "address" | "outside"} (nothing written), or {"allowed": true, "try": id}
-- with the try already stored as a wrong try. A null or empty address is stored as 'unknown'.
create or replace function public.ses_gate(p_ip text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare a text := coalesce(nullif(p_ip, ''), 'unknown');
        tid bigint;
begin
  -- One try at a time, so tries arriving together each see the ones let in before them.
  -- The lock is released at the end of the call's transaction.
  perform pg_advisory_xact_lock(hashtext('ses_record'));
  if a <> 'unknown'
     and (select count(*) from public.auth_attempts
           where ip = a and not ok and created_at > now() - interval '15 minutes') >= 5 then
    return jsonb_build_object('allowed', false, 'scope', 'address');
  end if;
  if not public.ses_is_known(a) and public.ses_outside_count(null) >= 20 then
    return jsonb_build_object('allowed', false, 'scope', 'outside');
  end if;
  insert into public.auth_attempts (ip, ok) values (a, false) returning id into tid;
  return jsonb_build_object('allowed', true, 'try', tid);
end $$;
revoke execute on function public.ses_gate(text) from public, anon, authenticated;

-- Settles a try that ses_gate let in. Right: the try becomes a right one and its address becomes known.
-- Wrong: the try stays as stored, and the notice is written if it is the 5th / 20th wrong try in the window
-- (and none of that kind was written in the last 15 minutes, so settling the same try twice adds nothing).
-- An unknown id does nothing; a try already settled as right is never changed.
create or replace function public.ses_record(p_try bigint, p_ok boolean) returns void
language plpgsql security definer set search_path = public as $$
declare t public.auth_attempts%rowtype;
begin
  perform pg_advisory_xact_lock(hashtext('ses_record'));
  select * into t from public.auth_attempts where id = p_try;
  if not found or t.ok then return; end if;

  if p_ok then
    update public.auth_attempts set ok = true where id = p_try;
    if t.ip is not null and t.ip <> '' and t.ip <> 'unknown' then
      insert into public.ses_known_addresses (ip, last_ok_at) values (t.ip, now())
      on conflict (ip) do update set last_ok_at = excluded.last_ok_at;
    end if;
    return;
  end if;

  if t.ip <> 'unknown' and (select count(*) from public.auth_attempts
                             where ip = t.ip and not ok and id <= t.id
                               and created_at > now() - interval '15 minutes') = 5
     and not exists (select 1 from public.sec_notices
                      where kind = 'signin_pause_address' and ip = t.ip and created_at > now() - interval '15 minutes') then
    perform public.sec_notice('signin_pause_address',
      '5 wrong passcodes from one address; that address is paused for 15 minutes.', t.ip, null);
  end if;
  if not public.ses_is_known(t.ip) and public.ses_outside_count(t.id) = 20
     and not exists (select 1 from public.sec_notices
                      where kind = 'signin_pause_outside' and created_at > now() - interval '15 minutes') then
    perform public.sec_notice('signin_pause_outside',
      '20 wrong passcodes from unknown addresses; sign-in from unknown addresses is paused for 15 minutes.', t.ip, null);
  end if;
end $$;
revoke execute on function public.ses_record(bigint, boolean) from public, anon, authenticated;

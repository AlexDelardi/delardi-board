-- Wrong-try limit for sign-in, kept in the database so every tool applies the same rule.
--
-- An address is "known" when it had a right passcode in the last 30 days. That fact lives in ses_known_addresses,
-- not in auth_attempts, because auth_attempts is pruned after 7 days and would forget the address too early.
-- A null, empty or 'unknown' address is never known.
-- Rule 1: 5 wrong tries from one address in 15 minutes pauses that address.
--         It applies to real addresses only: null, empty and 'unknown' tries come from many senders at once,
--         so pausing "the" unknown address on 5 tries would lock out everyone behind it. They follow rule 2 only.
-- Rule 2: 20 wrong tries in 15 minutes from addresses that are not known pauses every not-known address.
-- A known address is not stopped by rule 2. Each rule writes one notice when it is first crossed.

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
create or replace function public.ses_outside_count() returns bigint
language sql stable security definer set search_path = public as $$
  select count(*) from public.auth_attempts w
   where not w.ok and w.created_at > now() - interval '15 minutes'
     and not public.ses_is_known(w.ip);
$$;
revoke execute on function public.ses_outside_count() from public, anon, authenticated;

-- → {"allowed": true} or {"allowed": false, "scope": "address" | "outside"}.
create or replace function public.ses_gate(p_ip text) returns jsonb
language plpgsql security definer set search_path = public as $$
begin
  if p_ip is not null and p_ip <> '' and p_ip <> 'unknown'
     and (select count(*) from public.auth_attempts
           where ip = p_ip and not ok and created_at > now() - interval '15 minutes') >= 5 then
    return jsonb_build_object('allowed', false, 'scope', 'address');
  end if;
  if not public.ses_is_known(p_ip) and public.ses_outside_count() >= 20 then
    return jsonb_build_object('allowed', false, 'scope', 'outside');
  end if;
  return jsonb_build_object('allowed', true);
end $$;
revoke execute on function public.ses_gate(text) from public, anon, authenticated;

-- Stores one try. A right try marks the address known. A wrong try that brings a count to exactly the limit
-- writes the notice for it. A null or empty address is stored as 'unknown' (auth_attempts.ip is not null).
create or replace function public.ses_record(p_ip text, p_ok boolean) returns void
language plpgsql security definer set search_path = public as $$
declare a text := coalesce(nullif(p_ip, ''), 'unknown');
begin
  -- One try at a time, so two tries at the same moment cannot both see "exactly the limit".
  -- The lock is released at the end of the call's transaction.
  perform pg_advisory_xact_lock(hashtext('ses_record'));
  insert into public.auth_attempts (ip, ok) values (a, p_ok);
  if p_ok then
    if a <> 'unknown' then
      insert into public.ses_known_addresses (ip, last_ok_at) values (a, now())
      on conflict (ip) do update set last_ok_at = excluded.last_ok_at;
    end if;
    return;
  end if;

  if a <> 'unknown' and (select count(*) from public.auth_attempts
                          where ip = a and not ok and created_at > now() - interval '15 minutes') = 5 then
    perform public.sec_notice('signin_pause_address',
      '5 wrong passcodes from one address; that address is paused for 15 minutes.', a, null);
  end if;
  if not public.ses_is_known(a) and public.ses_outside_count() = 20 then
    perform public.sec_notice('signin_pause_outside',
      '20 wrong passcodes from unknown addresses; sign-in from unknown addresses is paused for 15 minutes.', a, null);
  end if;
end $$;
revoke execute on function public.ses_record(text, boolean) from public, anon, authenticated;

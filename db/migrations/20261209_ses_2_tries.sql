-- Wrong-try limit for sign-in, kept in the database so every tool applies the same rule.
--
-- An address is "known" when it had a right passcode in the last 30 days; a null, empty or 'unknown' address never is.
-- Rule 1: 5 wrong tries from one address in 15 minutes pauses that address (real addresses only).
-- Rule 2: 20 wrong tries in 15 minutes from addresses that are not known pauses every not-known address.
-- A known address is not stopped by rule 2. Each rule writes one notice when it is first crossed.

-- → {"allowed": true} or {"allowed": false, "scope": "address" | "outside"}.
create or replace function public.ses_gate(p_ip text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare real_ip boolean := p_ip is not null and p_ip <> '' and p_ip <> 'unknown';
        known boolean := false;
begin
  if real_ip then
    if (select count(*) from public.auth_attempts
         where ip = p_ip and not ok and created_at > now() - interval '15 minutes') >= 5 then
      return jsonb_build_object('allowed', false, 'scope', 'address');
    end if;
    known := exists (select 1 from public.auth_attempts
                      where ip = p_ip and ok and created_at > now() - interval '30 days');
  end if;
  if not known and (
       select count(*) from public.auth_attempts w
        where not w.ok and w.created_at > now() - interval '15 minutes'
          and (w.ip is null or w.ip = '' or w.ip = 'unknown'
               or not exists (select 1 from public.auth_attempts k
                               where k.ip = w.ip and k.ok and k.created_at > now() - interval '30 days'))
     ) >= 20 then
    return jsonb_build_object('allowed', false, 'scope', 'outside');
  end if;
  return jsonb_build_object('allowed', true);
end $$;
revoke execute on function public.ses_gate(text) from public, anon, authenticated;

-- Stores one try. A wrong try that brings a count to exactly the limit writes the notice for it.
create or replace function public.ses_record(p_ip text, p_ok boolean) returns void
language plpgsql security definer set search_path = public as $$
declare real_ip boolean := p_ip is not null and p_ip <> '' and p_ip <> 'unknown';
        known boolean := false;
begin
  -- One try at a time, so two tries at the same moment cannot both see "exactly the limit".
  -- The lock is released at the end of the call's transaction.
  perform pg_advisory_xact_lock(hashtext('ses_record'));
  insert into public.auth_attempts (ip, ok) values (p_ip, p_ok);
  if p_ok then return; end if;

  if real_ip then
    if (select count(*) from public.auth_attempts
         where ip = p_ip and not ok and created_at > now() - interval '15 minutes') = 5 then
      perform public.sec_notice('signin_pause_address',
        '5 wrong passcodes from one address; that address is paused for 15 minutes.', p_ip, null);
    end if;
    known := exists (select 1 from public.auth_attempts
                      where ip = p_ip and ok and created_at > now() - interval '30 days');
  end if;
  if not known and (
       select count(*) from public.auth_attempts w
        where not w.ok and w.created_at > now() - interval '15 minutes'
          and (w.ip is null or w.ip = '' or w.ip = 'unknown'
               or not exists (select 1 from public.auth_attempts k
                               where k.ip = w.ip and k.ok and k.created_at > now() - interval '30 days'))
     ) = 20 then
    perform public.sec_notice('signin_pause_outside',
      '20 wrong passcodes from unknown addresses; sign-in from unknown addresses is paused for 15 minutes.', p_ip, null);
  end if;
end $$;
revoke execute on function public.ses_record(text, boolean) from public, anon, authenticated;

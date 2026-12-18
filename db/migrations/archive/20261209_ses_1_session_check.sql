-- One session rule, kept in the database: a session lives 8 hours (expires_at) and ends after 30 idle minutes.
--
-- Each tool's service will ask ses_check() instead of reading editor_sessions itself, so the rule is written once.
-- last_seen_at is empty for sessions issued before this rule: empty means "not seen under the new rule yet", which is
-- not idle; the first check fills it in and lets the session pass. Only a filled value older than 30 minutes is idle.
-- A session also ends when its person is gone or switched off in board_users: the check deletes it, so a person
-- who is switched off is out of every tool, not only at the next sign-in.
-- The row is written only when something changed (last_seen_at moves at most once a minute; last_tool only when the
-- tool differs), so a busy page does not write on every request.
-- sec_notices is a small inbox of security events (kind, text, address) for a person to read later.

alter table public.editor_sessions add column if not exists last_seen_at timestamptz;
alter table public.editor_sessions add column if not exists last_tool text;

create table if not exists public.sec_notices (
  id bigint generated always as identity primary key,
  created_at timestamptz not null default now(),
  kind text not null,
  body text not null,
  ip text,
  person text,
  read_at timestamptz
);
alter table public.sec_notices enable row level security;
revoke all on public.sec_notices from anon, authenticated;

-- → {"ok": true, "name", "expires_at"} for a live shared session, else {"ok": false, "reason": unknown | expired | idle}.
-- An expired or idle session is deleted on the spot, so it cannot be used again.
create or replace function public.ses_check(p_token text, p_tool text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare s public.editor_sessions%rowtype;
begin
  if p_token is null or length(p_token) < 20 then
    return jsonb_build_object('ok', false, 'reason', 'unknown');
  end if;
  select * into s from public.editor_sessions where token = p_token for update;
  if not found or not s.shared then
    return jsonb_build_object('ok', false, 'reason', 'unknown');
  end if;
  if s.expires_at <= now() then
    delete from public.editor_sessions where token = p_token;
    return jsonb_build_object('ok', false, 'reason', 'expired');
  end if;
  if s.last_seen_at < now() - interval '30 minutes' then      -- strictly older: exactly 30 minutes is still fine
    delete from public.editor_sessions where token = p_token;
    return jsonb_build_object('ok', false, 'reason', 'idle');
  end if;
  if not exists (select 1 from public.board_users u where u.name = s.display_name and u.active) then
    delete from public.editor_sessions where token = p_token;
    return jsonb_build_object('ok', false, 'reason', 'unknown');
  end if;
  if s.last_seen_at is null or s.last_seen_at < now() - interval '60 seconds'
     or (nullif(p_tool, '') is not null and s.last_tool is distinct from p_tool) then
    update public.editor_sessions
       set last_tool = coalesce(nullif(p_tool, ''), last_tool),
           last_seen_at = case when last_seen_at is null or last_seen_at < now() - interval '60 seconds' then now() else last_seen_at end
     where token = p_token;
  end if;
  return jsonb_build_object('ok', true, 'name', s.display_name, 'expires_at', s.expires_at);
end $$;
revoke execute on function public.ses_check(text, text) from public, anon, authenticated;

-- Writes one security notice → its id.
create or replace function public.sec_notice(p_kind text, p_body text, p_ip text, p_person text) returns bigint
language sql security definer set search_path = public as $$
  insert into public.sec_notices (kind, body, ip, person) values (p_kind, p_body, p_ip, p_person) returning id;
$$;
revoke execute on function public.sec_notice(text, text, text, text) from public, anon, authenticated;

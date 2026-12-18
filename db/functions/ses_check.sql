-- public.ses_check(p_token text, p_tool text)
-- Generated from the database by db/dev/export_functions.sh. Change the function here, then make the migration
-- with db/dev/make_paste.sh — see db/functions/README.md
CREATE OR REPLACE FUNCTION public.ses_check(p_token text, p_tool text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare s public.editor_sessions%rowtype; v_tool text := coalesce(tool_id(nullif(p_tool, '')), nullif(p_tool, ''));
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
     or (v_tool is not null and s.last_tool is distinct from v_tool) then
    update public.editor_sessions
       set last_tool = coalesce(v_tool, last_tool),
           last_seen_at = case when last_seen_at is null or last_seen_at < now() - interval '60 seconds' then now() else last_seen_at end
     where token = p_token;
  end if;
  return jsonb_build_object('ok', true, 'name', s.display_name, 'expires_at', s.expires_at);
end $function$;
revoke execute on function public.ses_check(text, text) from public, anon, authenticated;
grant execute on function public.ses_check(text, text) to service_role;

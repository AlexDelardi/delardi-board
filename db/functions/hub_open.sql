-- public.hub_open(p_name text, p_tool text, p_ip text)
-- Generated from the database by db/dev/export_functions.sh. Change the function here, then make the migration
-- with db/dev/make_paste.sh — see db/functions/README.md
CREATE OR REPLACE FUNCTION public.hub_open(p_name text, p_tool text, p_ip text DEFAULT NULL::text)
 RETURNS boolean
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare t jsonb := hub_tools(p_name); v_id text := tool_id(p_tool);
begin
  if v_id is null then
    raise exception 'That is not a tool.';
  end if;
  if t is null or not coalesce((t->>v_id)::boolean, false) then return false; end if;
  if not exists (select 1 from usage_logins u where u.who = p_name and u.tool = v_id and u.at > now() - interval '1 hour') then
    insert into usage_logins (at, who, tool, ip, is_test, source)
    values (now(), p_name, v_id, nullif(p_ip, 'unknown'), p_name ilike 'Claude%', 'live');
  end if;
  return true;
end $function$;
revoke execute on function public.hub_open(text, text, text) from public, anon, authenticated;
grant execute on function public.hub_open(text, text, text) to service_role;

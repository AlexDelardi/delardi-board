-- public.usage_log_session()
-- Generated from the database by db/dev/export_functions.sh. Change the function here, then make the migration
-- with db/dev/make_paste.sh — see db/functions/README.md
CREATE OR REPLACE FUNCTION public.usage_log_session()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare t timestamptz := coalesce(new.created_at, now()); v_ip text := new.ip;
begin
  if new.shared then return new; end if;          -- tool opens are logged by hub_open()
  begin
    if v_ip is null then
      select min(a.ip) into v_ip from auth_attempts a where a.ok and a.created_at between t - interval '15 seconds' and t
      having count(*) = 1;
    end if;
    insert into usage_logins (at, who, tool, ip, is_test, source)
    values (t, new.display_name, usage_tool_of(new), v_ip, new.display_name ilike 'Claude%', 'live');
  exception when others then
    raise warning 'usage_log_session: % (session still issued)', sqlerrm;
  end;
  return new;
end $function$;
revoke execute on function public.usage_log_session() from public, anon, authenticated;
grant execute on function public.usage_log_session() to service_role;

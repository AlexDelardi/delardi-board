-- Rollback of 20261214_tool_1_registry: puts the five functions back as their latest migrations had them, converts the
-- three new labels in the log back to the old ones, and drops the registry. One transaction.
-- Run it before anything that reads hub_registry() or tool_id() is rolled forward again.
-- Run it last: tool_2_news_rollback.sql goes first (the announcements use tool_id() and hub_tools).
-- Order of going back for this change: revert the merge (pages); deploy the previous hub-api; run tool_2_news_rollback.sql;
-- run tool_1_registry_rollback.sql. The database rollbacks come last because the new hub-api reads hub_registry() and the
-- new pages send the new labels.
begin;
set local lock_timeout = '5s';

-- hub_tools, hub_open: as in 20261125_hub_1_single_login.sql
create or replace function public.hub_tools(p_name text) returns jsonb
language sql stable security definer set search_path = public, pg_temp as $$
  select jsonb_build_object(
    'sales', b.can_view_sales or b.can_post_sales,
    'stock', b.can_view_stock,
    'crm', b.can_view_crm,
    'catalogue', b.can_view_catalogue,
    'tasks', b.can_use_floor_tasks or b.can_use_backoffice_tasks,
    'perf', b.can_view_performance,
    'access', b.can_manage_access,
    'crm_edit', b.can_view_crm and b.can_edit_crm,
    'catalogue_manage', b.can_view_catalogue and b.can_manage_catalogue)
  from board_users b where b.name = p_name and b.active
$$;
revoke execute on function public.hub_tools(text) from public, anon, authenticated;

create or replace function public.hub_open(p_name text, p_tool text, p_ip text default null) returns boolean
language plpgsql security definer set search_path = public, pg_temp as $$
declare t jsonb := hub_tools(p_name);
begin
  if p_tool is null or p_tool not in ('sales', 'stock', 'crm', 'catalogue', 'tasks', 'perf', 'access') then
    raise exception 'That is not a tool.';
  end if;
  if t is null or not coalesce((t->>p_tool)::boolean, false) then return false; end if;
  if not exists (select 1 from usage_logins u where u.who = p_name and u.tool = p_tool and u.at > now() - interval '1 hour') then
    insert into usage_logins (at, who, tool, ip, is_test, source)
    values (now(), p_name, p_tool, nullif(p_ip, 'unknown'), p_name ilike 'Claude%', 'live');
  end if;
  return true;
end $$;
revoke execute on function public.hub_open(text, text, text) from public, anon, authenticated;

-- ses_check: as in 20261209_ses_1_session_check.sql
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

-- usage_tool_of: as in 20261125_acc_2_session.sql
create or replace function public.usage_tool_of(s public.editor_sessions) returns text
language sql immutable set search_path = public as $$
  select case
    when s.can_use_access then 'access'
    when s.can_use_perf then 'perf'
    when s.can_use_stock then 'stock'
    when s.can_use_sales then 'sales'
    when s.can_use_tasks then 'tasks'
    when s.can_view_catalogue then 'catalogue'
    when s.can_view_crm then 'crm'
    when s.can_view_board then 'board'
    else 'other' end
$$;

-- usage_report: as in 20261125_acc_1_access.sql
create or replace function public.usage_report(p_days integer default 30) returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare
  d int := least(greatest(coalesce(p_days, 30), 7), 365);
  today date := (now() at time zone 'Asia/Tashkent')::date;
  tool_list text[] := array['sales', 'stock', 'crm', 'catalogue', 'tasks', 'perf'];
  doc jsonb;
begin
  with
  log as (
    select u.*, (u.at at time zone 'Asia/Tashkent')::date as day from usage_logins u
     where not u.is_test and u.at >= (today - d + 1)::timestamp at time zone 'Asia/Tashkent'),
  rights as (
    select b.name, b.active, t.tool,
      case t.tool
        when 'crm' then b.can_view_crm
        when 'catalogue' then b.can_view_catalogue
        when 'sales' then b.can_view_sales or b.can_post_sales
        when 'stock' then b.can_view_stock or b.can_manage_stock
        when 'tasks' then b.can_use_floor_tasks or b.can_use_backoffice_tasks
        when 'perf' then b.can_view_performance end as allowed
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
end $$;
revoke execute on function public.usage_report(integer) from public, anon, authenticated;

update public.usage_logins set tool = case tool when 'registry' then 'sales' when 'inventory' then 'stock' when 'performance' then 'perf' end
 where tool in ('registry', 'inventory', 'performance');
update public.editor_sessions set last_tool = case last_tool when 'registry' then 'sales' when 'inventory' then 'stock' when 'performance' then 'perf' end
 where last_tool in ('registry', 'inventory', 'performance');

drop function if exists public.hub_registry();
drop function if exists public.tool_id(text);
drop table if exists public.app_tools;
drop function if exists public.app_tools_check();

commit;

-- public.perf_usage(p_days integer)
-- Generated from the database by db/dev/export_functions.sh. Change the function here, then make the migration
-- with db/dev/make_paste.sh — see db/functions/README.md
CREATE OR REPLACE FUNCTION public.perf_usage(p_days integer DEFAULT 30)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  d int := least(greatest(coalesce(p_days, 30), 7), 365);
  now_t timestamptz := now();
  today date := (now() at time zone 'Asia/Tashkent')::date;
  tool_list text[] := array['crm','catalogue','sales','stock','board','perf'];
  doc jsonb;
begin
  with
  log as (
    select u.*, (u.at at time zone 'Asia/Tashkent')::date as day from usage_logins u
     where not u.is_test and u.at >= (today - d + 1)::timestamp at time zone 'Asia/Tashkent'),
  rights as (
    select b.name, b.active, t.tool,
      case t.tool
        when 'crm' then coalesce(b.can_view_crm, false)
        when 'catalogue' then coalesce(b.can_view_catalogue, false)
        when 'sales' then coalesce(b.can_view_sales, false) or coalesce(b.can_post_sales, false)
        when 'stock' then coalesce(b.can_view_stock, false) or coalesce(b.can_manage_stock, false)
        when 'board' then coalesce(b.can_view_board, false)
        when 'perf' then coalesce(b.can_view_performance, false) end as allowed
      from board_users b cross join unnest(tool_list) as t(tool)
     where b.name not ilike 'Claude%'),
  people as (
    select name, bool_or(active) active from (
      select name, active from board_users where active and name not ilike 'Claude%'
      union all select distinct who, false from log) x
    group by name),
  per_tool as (
    select p.name, t.tool,
      coalesce((select bool_and(r.allowed and r.active) from rights r where r.name = p.name and r.tool = t.tool), false) as allowed,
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
      (select u.tool from usage_logins u where u.who = p.name and not u.is_test order by u.at desc limit 1) as last_tool,
      (select jsonb_object_agg(pt.tool, jsonb_build_object('allowed', pt.allowed, 'logins', pt.logins, 'days', pt.days, 'last_at', pt.last_at))
         from per_tool pt where pt.name = p.name) as tools
      from people p)
  select jsonb_build_object(
    'as_of', now_t, 'today', today, 'days', d,
    'since', (select min(at) from usage_logins where not is_test),
    'tools', tool_list,
    'people', coalesce((select jsonb_agg(to_jsonb(x) order by x.active desc, x.last_at desc nulls last, x.name) from person x), '[]'),
    'by_tool', (select jsonb_agg(jsonb_build_object(
        'tool', t.tool,
        'allowed', (select count(*) from rights r where r.tool = t.tool and r.allowed and r.active),
        'users', (select count(distinct l.who) from log l where l.tool = t.tool),
        'logins_7', (select count(*) from log l where l.tool = t.tool and l.day > today - 7),
        'logins', (select count(*) from log l where l.tool = t.tool),
        'last_at', (select max(u.at) from usage_logins u where u.tool = t.tool and not u.is_test)) order by t.ord)
      from unnest(tool_list) with ordinality as t(tool, ord)),
    'daily', (select jsonb_agg(jsonb_build_object('day', g.day,
        'logins', (select count(*) from log l where l.day = g.day),
        'people', (select count(distinct l.who) from log l where l.day = g.day)) order by g.day)
      from (select gs::date as day from generate_series((today - d + 1)::timestamp, today::timestamp, interval '1 day') gs) g),
    'recent', coalesce((select jsonb_agg(jsonb_build_object('at', x.at, 'who', x.who, 'tool', x.tool) order by x.at desc)
      from (select at, who, tool from usage_logins where not is_test order by at desc limit 40) x), '[]')
  ) into doc;
  return doc;
end $function$;
revoke execute on function public.perf_usage(integer) from public, anon, authenticated;
grant execute on function public.perf_usage(integer) to service_role;

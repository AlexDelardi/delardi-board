-- One registry of tools.
set local lock_timeout = '5s';

-- Until now the list of tools was written out by hand in several functions. app_tools is the master: one row per tool,
-- in the order the home page shows them. hub_registry() hands the rows to the pages (without rights); hub_tools() and
-- usage_report() read them; tool_id() turns a label into the tool's id.
--
-- Labels: a tool has one id and may keep older labels as aliases. The old labels (sales, stock, perf) are still accepted
-- everywhere a tool is named, and answered under both names by hub_tools(); what is stored is always the id. The log
-- and the session's last tool are converted once below (and again, harmlessly, if this file is run twice). 'board'
-- rows are left as they are, and so is perf_usage() (production only).
--
-- Rights are read by column name from the person's row (to_jsonb), never by building SQL from the text in open_rights.
-- Everything new is closed to the outside roles; the tools reach it through their service role.

create table if not exists public.app_tools (
  id          text primary key check (id ~ '^[a-z]{2,20}$'),
  aliases     text[] not null default '{}',
  position    int not null unique,
  name_en     text not null,
  short_en    text not null,
  name_ru     text not null,
  short_ru    text not null,
  desc_en     text not null,
  desc_ru     text not null,
  art         text not null,
  open_rights text[] not null,
  no_right    text not null check (no_right in ('grey', 'hide')),
  active      boolean not null default true
);
alter table public.app_tools enable row level security;
revoke all on table public.app_tools from public, anon, authenticated;

-- A row is checked before it is stored, so a bad row can never reach sign-in: every right must be a true/false column of
-- board_users; an id or alias must not be home, crm_edit or catalogue_manage (not tools); an alias looks like an id and
-- is not the id of any row, nor an alias of another row.
create or replace function public.app_tools_check() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
declare v text; v_old text := case when tg_op = 'UPDATE' then old.id else new.id end;
begin
  foreach v in array new.open_rights loop
    if not exists (select 1 from information_schema.columns c
                    where c.table_schema = 'public' and c.table_name = 'board_users' and c.column_name = v and c.data_type = 'boolean') then
      raise exception 'Tool %: "%" is not a true/false right of a person.', new.id, v;
    end if;
  end loop;
  if new.id in ('home', 'crm_edit', 'catalogue_manage') then
    raise exception 'Tool %: that name is taken and cannot be a tool.', new.id;
  end if;
  if exists (select 1 from public.app_tools t where t.id <> v_old and new.id = any (t.aliases)) then
    raise exception 'Tool %: that id is already an alias of another tool.', new.id;
  end if;
  if (select count(distinct a) from unnest(new.aliases) a) <> coalesce(cardinality(new.aliases), 0) then
    raise exception 'Tool %: an alias is listed twice.', new.id;
  end if;
  foreach v in array new.aliases loop
    if v is null or v !~ '^[a-z]{2,20}$' then
      raise exception 'Tool %: alias "%" must be 2 to 20 lower-case letters.', new.id, coalesce(v, '');
    end if;
    if v in ('home', 'crm_edit', 'catalogue_manage') then
      raise exception 'Tool %: alias "%" is taken and cannot be used.', new.id, v;
    end if;
    if v = new.id or exists (select 1 from public.app_tools t where t.id <> v_old and (t.id = v or v = any (t.aliases))) then
      raise exception 'Tool %: alias "%" is already the id or alias of a tool.', new.id, v;
    end if;
  end loop;
  return new;
end $$;
revoke execute on function public.app_tools_check() from public, anon, authenticated;
drop trigger if exists app_tools_check on public.app_tools;
create trigger app_tools_check before insert or update on public.app_tools for each row execute function public.app_tools_check();

-- (on conflict do nothing: a name or text corrected later needs its own update statement.)
insert into public.app_tools (id, aliases, position, name_en, short_en, name_ru, short_ru, desc_en, desc_ru, art, open_rights, no_right) values
  ('registry', '{sales}', 1, 'Cash Registry', 'Registry', 'Касса', 'Касса',
   'Sell a piece, take payment, print the receipt, find any ticket.',
   'Продать изделие, принять оплату, напечатать чек, найти любой чек.',
   'registry.webp', '{can_view_sales,can_post_sales}', 'grey'),
  ('inventory', '{stock}', 2, 'Inventory Management', 'Inventory', 'Склад', 'Склад',
   'Every piece and where it is: in stock, reserved, out or in transit.',
   'Каждое изделие и где оно: в наличии, в резерве, выдано или в пути.',
   'inventory.webp', '{can_view_stock}', 'grey'),
  ('crm', '{}', 3, 'CRM', 'CRM', 'Клиенты', 'Клиенты',
   'Every client, who looks after them, and who to contact next.',
   'Каждый клиент, кто его ведёт и с кем связаться следующим.',
   'crm.webp', '{can_view_crm}', 'grey'),
  ('catalogue', '{}', 4, 'Catalogue', 'Catalogue', 'Каталог', 'Каталог',
   'Find any piece, show it to the client, send a selection.',
   'Найти любое изделие, показать клиенту, отправить подборку.',
   'catalogue.webp', '{can_view_catalogue}', 'grey'),
  ('tasks', '{}', 5, 'Task Manager', 'Tasks', 'Менеджер задач', 'Задачи',
   'Who does what by when, for the boutique and the back office.',
   'Кто что делает и к какому сроку — в бутике и в бэк-офисе.',
   'tasks.webp', '{can_use_floor_tasks,can_use_backoffice_tasks}', 'grey'),
  ('performance', '{perf}', 6, 'Performance Dashboard', 'Performance', 'Панель показателей', 'Показатели',
   'The month against plan and last year, and what explains the gap.',
   'Месяц против плана и прошлого года и чем объясняется разница.',
   'performance.webp', '{can_view_performance}', 'grey'),
  ('access', '{}', 7, 'Access Management', 'Access', 'Управление доступом', 'Доступ',
   'People, their rights and passcodes, and who signed in.',
   'Люди, их права и коды доступа, журнал входов.',
   'access.svg', '{can_manage_access}', 'hide')
on conflict (id) do nothing;

-- The id of the active tool whose id or alias is the label; null for anything else (home, null, nonsense).
create or replace function public.tool_id(p_label text) returns text
language sql stable security definer set search_path = public, pg_temp as $$
  select t.id from public.app_tools t where t.active and (t.id = p_label or p_label = any (t.aliases)) order by (t.id = p_label) desc, t.position limit 1
$$;
revoke execute on function public.tool_id(text) from public, anon, authenticated;

-- What the pages need to draw the tools, in order; no rights.
create or replace function public.hub_registry() returns jsonb
language sql stable security definer set search_path = public, pg_temp as $$
  select coalesce(jsonb_agg(jsonb_build_object(
    'id', t.id, 'aliases', to_jsonb(t.aliases),
    'name', jsonb_build_object('en', t.name_en, 'ru', t.name_ru),
    'short', jsonb_build_object('en', t.short_en, 'ru', t.short_ru),
    'desc', jsonb_build_object('en', t.desc_en, 'ru', t.desc_ru),
    'art', t.art, 'no_right', t.no_right) order by t.position), '[]'::jsonb)
  from public.app_tools t where t.active
$$;
revoke execute on function public.hub_registry() from public, anon, authenticated;

-- Which tools a person may open: one boolean per active tool, under the id and under every alias, true when any of the
-- tool's rights is on for the person. A person who is switched off, or unknown, gets null.
create or replace function public.hub_tools(p_name text) returns jsonb
language sql stable security definer set search_path = public, pg_temp as $$
  select coalesce((select jsonb_object_agg(k, x.ok)
                     from public.app_tools t
                    cross join lateral (select exists (select 1 from unnest(t.open_rights) r
                                                        where coalesce((to_jsonb(b) ->> r)::boolean, false)) as ok) x
                    cross join lateral unnest(array[t.id] || t.aliases) k
                    where t.active), '{}'::jsonb)
    || jsonb_build_object(
         'crm_edit', b.can_view_crm and b.can_edit_crm,
         'catalogue_manage', b.can_view_catalogue and b.can_manage_catalogue)
  from public.board_users b where b.name = p_name and b.active
$$;
revoke execute on function public.hub_tools(text) from public, anon, authenticated;

-- A tool was opened with a shared session: one log line (under the tool's id), unless the same person opened the same
-- tool within the hour. → whether the person may open that tool.
create or replace function public.hub_open(p_name text, p_tool text, p_ip text default null) returns boolean
language plpgsql security definer set search_path = public, pg_temp as $$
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
end $$;
revoke execute on function public.hub_open(text, text, text) from public, anon, authenticated;

-- The session check as before; the last tool is stored as the tool's id (home and other non-tools as given).
create or replace function public.ses_check(p_token text, p_tool text) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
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
end $$;
revoke execute on function public.ses_check(text, text) from public, anon, authenticated;

-- A session issued by one tool is logged under that tool's id.
create or replace function public.usage_tool_of(s public.editor_sessions) returns text
language sql immutable set search_path = public as $$
  select case
    when s.can_use_access then 'access'
    when s.can_use_perf then 'performance'
    when s.can_use_stock then 'inventory'
    when s.can_use_sales then 'registry'
    when s.can_use_tasks then 'tasks'
    when s.can_view_catalogue then 'catalogue'
    when s.can_view_crm then 'crm'
    when s.can_view_board then 'board'
    else 'other' end
$$;

-- Who used what: as before, with the tools taken from the registry and "allowed" from hub_tools().
create or replace function public.usage_report(p_days integer default 30) returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare
  d int := least(greatest(coalesce(p_days, 30), 7), 365);
  today date := (now() at time zone 'Asia/Tashkent')::date;
  tool_list text[] := coalesce((select array_agg(a.id order by a.position) from public.app_tools a where a.active), '{}');
  doc jsonb;
begin
  with
  log as (
    select u.*, (u.at at time zone 'Asia/Tashkent')::date as day from usage_logins u
     where not u.is_test and u.at >= (today - d + 1)::timestamp at time zone 'Asia/Tashkent'),
  rights as (
    select b.name, b.active, t.tool, coalesce((hub_tools(b.name)->>t.tool)::boolean, false) as allowed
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

-- The log and the sessions, converted from the old labels to the ids.
update public.usage_logins u set tool = t.id from public.app_tools t where u.tool = any (t.aliases);
update public.editor_sessions s set last_tool = t.id from public.app_tools t where s.last_tool = any (t.aliases);

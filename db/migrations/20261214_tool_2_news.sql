-- Announcements: what changed, shown to each person once, on whatever device they sign in.
set local lock_timeout = '5s';

-- app_news holds the announcements (this file adds none: the first one is written and approved separately). tools lists
-- the tools an announcement is about, as ids; empty means it is for everybody. app_news_seen remembers, per person,
-- which announcements were shown, so a shared device shows each one to each person exactly once.
-- Both tables are closed to the outside roles; the sign-in service reaches them through its service role.

create table if not exists public.app_news (
  id           bigint generated always as identity primary key,
  published_at timestamptz not null default now(),
  title_en     text not null check (btrim(title_en) <> ''),
  body_en      text not null check (btrim(body_en) <> ''),
  title_ru     text not null default '',
  body_ru      text not null default '',
  tools        text[] not null default '{}'
);
alter table public.app_news enable row level security;
revoke all on table public.app_news from public, anon, authenticated;

create table if not exists public.app_news_seen (
  news_id   bigint not null references public.app_news (id) on delete cascade,
  person_id uuid   not null references public.board_users (id) on delete cascade,
  seen_at   timestamptz not null default now(),
  primary key (news_id, person_id)
);
alter table public.app_news_seen enable row level security;
revoke all on table public.app_news_seen from public, anon, authenticated;
create index if not exists app_news_seen_person on public.app_news_seen (person_id);

-- tools may hold tool ids only (as tool_id() returns them); an alias or an unknown name is refused when it is stored.
create or replace function public.app_news_check() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
declare v text;
begin
  foreach v in array coalesce(new.tools, '{}') loop
    if v is null or tool_id(v) is distinct from v then
      raise exception 'Announcement: "%" is not a tool id.', coalesce(v, '');
    end if;
  end loop;
  return new;
end $$;
revoke execute on function public.app_news_check() from public, anon, authenticated;
drop trigger if exists app_news_check on public.app_news;
create trigger app_news_check before insert or update on public.app_news for each row execute function public.app_news_check();

-- The announcements this person has not seen, oldest first. Only for an active person; nothing published before the
-- person was added. An announcement about tools is shown only to a person who can open at least one of them, and only
-- for 30 days; one for everybody has no end. [] when there is nothing, or for an unknown or switched-off person.
create or replace function public.news_unseen(p_name text) returns jsonb
language sql stable security definer set search_path = public, pg_temp as $$
  select coalesce(jsonb_agg(jsonb_build_object(
           'id', n.id, 'published_at', n.published_at,
           'title', jsonb_build_object('en', n.title_en, 'ru', n.title_ru),
           'body', jsonb_build_object('en', n.body_en, 'ru', n.body_ru)) order by n.published_at, n.id), '[]'::jsonb)
    from public.board_users b
    cross join lateral (select hub_tools(b.name) as t) h
    join public.app_news n on n.published_at > b.created_at
   where b.name = p_name and b.active
     and not exists (select 1 from public.app_news_seen s where s.news_id = n.id and s.person_id = b.id)
     and (n.tools = '{}'
          or (n.published_at > now() - interval '30 days'
              and exists (select 1 from unnest(n.tools) k where coalesce((h.t ->> k)::boolean, false))))
$$;
revoke execute on function public.news_unseen(text) from public, anon, authenticated;

-- Marks announcements as seen by this person. Unknown ids, repeats, and an unknown or switched-off person are ignored.
-- → how many were newly marked.
create or replace function public.news_seen(p_name text, p_ids bigint[]) returns int
language plpgsql security definer set search_path = public, pg_temp as $$
declare v_n int;
begin
  insert into public.app_news_seen (news_id, person_id)
  select n.id, b.id
    from public.board_users b
    join public.app_news n on n.id = any (coalesce(p_ids, '{}'))
   where b.name = p_name and b.active
  on conflict do nothing;
  get diagnostics v_n = row_count;
  return v_n;
end $$;
revoke execute on function public.news_seen(text, bigint[]) from public, anon, authenticated;

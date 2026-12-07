-- What's new: the recent announcements, whether seen or not. Needs 20261214_tool_2_news.sql.
set local lock_timeout = '5s';

-- The newest announcements for this person, newest first: those for everybody and those that name a tool the person can
-- open now, published after the person was added; no 30-day limit here. p_limit is kept between 1 and 20 (null is 10).
-- Each carries seen: whether the person has been shown it. [] for an unknown or switched-off person.
create or replace function public.news_recent(p_name text, p_limit int default 10) returns jsonb
language sql stable security definer set search_path = public, pg_temp as $$
  select coalesce(jsonb_agg(x.j order by x.published_at desc, x.id desc), '[]'::jsonb)
    from public.board_users b
    cross join lateral (select hub_tools(b.name) as t) h
    cross join lateral (
      select n.id, n.published_at,
             jsonb_build_object(
               'id', n.id, 'published_at', n.published_at,
               'title', jsonb_build_object('en', n.title_en, 'ru', n.title_ru),
               'body', jsonb_build_object('en', n.body_en, 'ru', n.body_ru),
               'seen', exists (select 1 from public.app_news_seen s where s.news_id = n.id and s.person_id = b.id)) as j
        from public.app_news n
       where n.published_at > b.created_at
         and (n.tools = '{}'
              or exists (select 1 from unnest(n.tools) k where coalesce((h.t ->> k)::boolean, false)))
       order by n.published_at desc, n.id desc
       limit least(greatest(coalesce(p_limit, 10), 1), 20)
    ) x
   where b.name = p_name and b.active
$$;
revoke execute on function public.news_recent(text, int) from public, anon, authenticated;

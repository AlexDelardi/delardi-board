-- public.news_recent(p_name text, p_limit integer)
-- Generated from the database by db/dev/export_functions.sh. Change the function here, then make the migration
-- with db/dev/make_paste.sh — see db/functions/README.md
CREATE OR REPLACE FUNCTION public.news_recent(p_name text, p_limit integer DEFAULT 10)
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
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
$function$;
revoke execute on function public.news_recent(text, integer) from public, anon, authenticated;
grant execute on function public.news_recent(text, integer) to service_role;

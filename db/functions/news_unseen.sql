-- public.news_unseen(p_name text)
-- Generated from the database by db/dev/export_functions.sh. Change the function here, then make the migration
-- with db/dev/make_paste.sh — see db/functions/README.md
CREATE OR REPLACE FUNCTION public.news_unseen(p_name text)
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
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
$function$;
revoke execute on function public.news_unseen(text) from public, anon, authenticated;
grant execute on function public.news_unseen(text) to service_role;

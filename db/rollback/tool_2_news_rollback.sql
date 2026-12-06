-- Rollback of 20261214_tool_2_news: drops the announcements and who has seen them. One transaction.
begin;
set local lock_timeout = '5s';

drop function if exists public.news_unseen(text);
drop function if exists public.news_seen(text, bigint[]);
drop table if exists public.app_news_seen;
drop table if exists public.app_news;
drop function if exists public.app_news_check();

commit;

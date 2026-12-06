-- Rollback of 20261214_tool_2_news: drops the announcements and who has seen them. One transaction.
-- Run it before tool_1_registry_rollback.sql (the announcements use tool_id() and hub_tools).
-- Order of going back for this change: revert the merge (pages); deploy the previous hub-api; run tool_2_news_rollback.sql;
-- run tool_1_registry_rollback.sql. The database rollbacks come last because the new hub-api reads hub_registry() and the
-- new pages send the new labels.
begin;
set local lock_timeout = '5s';

drop function if exists public.news_unseen(text);
drop function if exists public.news_seen(text, bigint[]);
drop table if exists public.app_news_seen;
drop table if exists public.app_news;
drop function if exists public.app_news_check();

commit;

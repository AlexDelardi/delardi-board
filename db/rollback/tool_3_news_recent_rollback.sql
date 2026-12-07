-- Rollback of 20261215_tool_3_news_recent: drops the recent-announcements list. One transaction.
-- Order of going back: revert the merge (pages); deploy the previous hub-api; run this file.
begin;
set local lock_timeout = '5s';

drop function if exists public.news_recent(text, int);

commit;

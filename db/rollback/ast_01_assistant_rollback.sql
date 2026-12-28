-- Rollback of 20270125_ast_01_assistant: the four functions and the three tables go. To hide the assistant, this file is
-- not needed: update public.ast_settings set enabled = false;
-- FIRST remove the service (assistant-api) or leave it: without the functions it answers with an error, and the page
-- then shows no button. The log and the notes are deleted with their tables: save them first when they are wanted.
-- Safe to run twice.
begin;
set local lock_timeout = '5s';
drop function if exists public.ast_status(text);
drop function if exists public.ast_begin(text, uuid, text, text, text);
drop function if exists public.ast_finish(bigint, jsonb);
drop function if exists public.ast_feedback(bigint, text, boolean, text);
drop table if exists public.ast_log;
drop table if exists public.ast_notes;
drop table if exists public.ast_settings;
commit;
notify pgrst, 'reload schema';

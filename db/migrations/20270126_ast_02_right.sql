-- The Catalogue assistant gets a right of its own (the owner, 28 Dec 2026), so it can be given in Access to people who do
-- not edit the Catalogue.
--   1. board_users.can_ask_assistant ("Ask the assistant" in Access), false by default. On the run that makes the column,
--      and on no later one, it is given to whoever had the assistant until now: who sees and manages the Catalogue.
--   2. ast_status and ast_begin ask for it, with "See the Catalogue". "Manage the Catalogue" no longer opens the assistant.
--   3. acc_right_keys: Access gives and takes it.
-- No service changes. Safe to run twice. Undo: db/rollback/ast_02_right_rollback.sql. Test: db/tests/ast_t2_right.sql.
set local lock_timeout = '5s';

do $$
begin
  if not exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'board_users' and column_name = 'can_ask_assistant') then
    alter table public.board_users add column can_ask_assistant boolean not null default false;
    update public.board_users set can_ask_assistant = true where can_manage_catalogue and can_view_catalogue and not can_ask_assistant;
  end if;
end $$;
comment on column public.board_users.can_ask_assistant is 'May ask the Catalogue assistant. Needs can_view_catalogue.';

-- include: db/functions/acc_right_keys.sql
-- include: db/functions/ast_status.sql
-- include: db/functions/ast_begin.sql

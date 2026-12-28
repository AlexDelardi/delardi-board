-- The Catalogue assistant ("Ask"), the database step (the owner approved the design, 28 Dec 2026). Staff ask about
-- pieces; the service reads the Catalogue and writes nothing but its own log.
--   1. ast_settings: the one row with the switch (off), the model, the questions a day per person and the month's money.
--   2. ast_notes: short how-to notes the assistant may read when approved. No row here: they are loaded as data.
--   3. ast_log: every accepted question with what came of it, kept 90 days.
--   4. ast_status, ast_begin, ast_finish, ast_feedback: the service's four calls.
-- Nothing that exists changes. Safe to run twice: a second run leaves the settings, the notes and the log as they are.
-- Undo: db/rollback/ast_01_assistant_rollback.sql. Test: db/tests/ast_t1_assistant.sql.
set local lock_timeout = '5s';

create table if not exists public.ast_settings (
  id          smallint primary key default 1 check (id = 1),
  enabled     boolean not null default false,
  model       text not null default 'claude-sonnet-5-6' check (model in ('claude-sonnet-5-6', 'claude-haiku-5-5')),
  daily_limit int not null default 40 check (daily_limit >= 0),
  monthly_usd numeric not null default 20 check (monthly_usd >= 0)
);
alter table public.ast_settings enable row level security;
revoke all on table public.ast_settings from public, anon, authenticated;
insert into public.ast_settings (id) values (1) on conflict (id) do nothing;
comment on table public.ast_settings is 'The Catalogue assistant: its one row. enabled = false hides it at once.';

create table if not exists public.ast_notes (
  key      text primary key,
  title    text not null,
  body_en  text not null default '',
  body_ru  text not null default '',
  approved boolean not null default false
);
alter table public.ast_notes enable row level security;
revoke all on table public.ast_notes from public, anon, authenticated;
comment on table public.ast_notes is 'Notes the Catalogue assistant may read once approved.';

create table if not exists public.ast_log (
  id           bigint generated always as identity primary key,
  at           timestamptz not null default now(),
  actor        text not null,
  conversation uuid not null,
  lang         text,
  model        text,
  question     text not null,
  answer       text,
  status       text,
  card_ids     text[] not null default '{}',
  found_ids    text[] not null default '{}',
  lookups      jsonb,
  usd          numeric not null default 0,
  ms           int,
  helpful      boolean,
  feedback     text,
  -- what the month's budget counts: ast_finish sets status, and until it does a question holds 0.10, so that none passes unpaid
  spent        numeric generated always as (case when status is null then 0.10 else usd end) stored
);
alter table public.ast_log enable row level security;
revoke all on table public.ast_log from public, anon, authenticated;
revoke all on sequence public.ast_log_id_seq from public, anon, authenticated;
create index if not exists ast_log_actor_at on public.ast_log (actor, at);
create index if not exists ast_log_at on public.ast_log (at);
comment on table public.ast_log is 'The Catalogue assistant: one line per accepted question, kept 90 days.';

-- include: db/functions/ast_status.sql
-- include: db/functions/ast_begin.sql
-- include: db/functions/ast_finish.sql
-- include: db/functions/ast_feedback.sql

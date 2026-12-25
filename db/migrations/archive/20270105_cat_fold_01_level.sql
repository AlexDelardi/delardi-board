-- Catalogue, folding, step 1: the level above a reference.
-- One card per design with buttons for its versions (gold, carat, strap colour) needs to know which references belong
-- together. In this database "design" already means one reference (cat_models), so the new level is called a fold.
-- New objects only: no reference, piece, price, sale or photo changes, and nothing reads the new tables yet.
-- The rows are filled afterwards by cat_fold_fill(), on the owner's yes. Safe to run twice.
-- Undo: db/rollback/cat_fold_01_level_rollback.sql. Tests: db/tests/cat_t8_fold_key.sql, cat_t9_fold_decide.sql.
set local lock_timeout = '5s';

create table if not exists public.cat_folds (
  fold_id         bigint generated always as identity primary key,
  brand_key       text not null,
  retail_category text not null,
  design_no       text not null,                       -- the number shown for the whole fold
  created_at      timestamptz not null default now()
);
comment on table public.cat_folds is 'One row per folded design: two or more references that stand on one Catalogue card. Written by the cat_fold_* functions only.';

create table if not exists public.cat_fold_members (
  model_id   text primary key references public.cat_models(model_id) on update cascade on delete cascade,
  brand_key  text not null,
  rule_key   text,                                     -- what the brand's rule read; two references with one key look like one design
  read_as    text,                                     -- what the rule read (cat_fold_row); when it changes, the reference is judged anew
  fold_id    bigint references public.cat_folds(fold_id) on delete restrict,
  state      text not null check (state in ('alone', 'joined', 'check', 'apart')),
  suggested  text[] not null default '{}',             -- check: the references it may belong with
  reasons    text[] not null default '{}',             -- check: why the rule was not sure. alone with reasons: sold out, asked when it can be sold again
  decided_by text,                                     -- a person's answer; empty: the rule's. A person's answer is never overwritten by the rule
  decided_at timestamptz not null default now(),
  constraint cat_fold_members_joined_has_fold check ((state = 'joined') = (fold_id is not null))
);
comment on table public.cat_fold_members is 'What is known about folding one reference. alone: nothing like it. joined: on the card of its fold. check: a person is asked. apart: a person said it stands alone. Written by the cat_fold_* functions only.';
create index if not exists cat_fold_members_fold_id_idx on public.cat_fold_members (fold_id) where fold_id is not null;
create index if not exists cat_fold_members_rule_key_idx on public.cat_fold_members (brand_key, rule_key);

create table if not exists public.cat_fold_log (
  id       bigint generated always as identity primary key,
  at       timestamptz not null default now(),
  actor    text not null,
  actor_id uuid references public.board_users(id) on delete set null,
  model_id text not null,                              -- no link: the log outlives the reference
  answer   text not null check (answer in ('join', 'apart', 'undo')),
  was      jsonb not null                              -- every row the answer changed, as it was before
);
comment on table public.cat_fold_log is 'Every answer a person gave about folding, with the rows as they were before, so the last one can be undone.';
create index if not exists cat_fold_log_actor_id_idx on public.cat_fold_log (actor_id) where actor_id is not null;
create index if not exists cat_fold_log_model_id_idx on public.cat_fold_log (model_id);
drop trigger if exists cat_fold_log_actor_links on public.cat_fold_log;
create trigger cat_fold_log_actor_links before insert or update of actor on public.cat_fold_log
  for each row execute function public.acc_fill_actor_links('actor', 'actor_id');

alter table public.cat_folds enable row level security;
alter table public.cat_fold_members enable row level security;
alter table public.cat_fold_log enable row level security;
revoke all on public.cat_folds, public.cat_fold_members, public.cat_fold_log from public, anon, authenticated;
grant all on public.cat_folds, public.cat_fold_members, public.cat_fold_log to service_role;
revoke all on sequence public.cat_folds_fold_id_seq, public.cat_fold_log_id_seq from public, anon, authenticated;
grant all on sequence public.cat_folds_fold_id_seq, public.cat_fold_log_id_seq to service_role;

-- include: db/functions/cat_fold_key.sql
-- include: db/functions/cat_fold_row.sql
-- include: db/functions/cat_fold_row_key.sql
-- include: db/functions/cat_fold_suggest.sql
-- include: db/functions/cat_fold_tidy.sql
-- include: db/functions/cat_fold_fresh.sql
-- include: db/functions/cat_fold_assign.sql
-- include: db/functions/cat_fold_fill.sql
-- include: db/functions/cat_fold_decide.sql
-- include: db/functions/cat_fold_carry.sql

drop trigger if exists cat_fold_members_carry on public.cat_fold_members;
create trigger cat_fold_members_carry after delete on public.cat_fold_members
  for each row execute function public.cat_fold_carry();

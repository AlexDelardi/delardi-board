-- Rollback of 20261229_acc_w5_03a_people_links: back to before wave 5, slice 5.3a. One transaction. Then
-- notify pgrst, 'reload schema';
-- Nothing read the links yet, so no screen, service or page goes back with it.
--   * DROPPED: the seven link triggers (*_person_links), the function acc_fill_person_links, the eight link columns
--     (ops_tickets.seller_id, pos_drafts.seller_id, perf_seller_rules.person_id, perf_ticket_marks.person_id,
--     crm_clients.client_owner_id and assigned_owner_id, tsk_tasks.owner_id and helper_id, with their indexes),
--     crm_sales_reps.person_id and crm_rep_aliases.person_id, the function acc_person_of, and board_users.sells.
--   * The former sellers this step added are deleted: a person is one of them only when every mark the step gave
--     is still there (role 'Former sales executive', switched off, the sign-in value 'none:...', no passcode, no
--     right) and nothing points at them (Access's history, news seen, a manager card). Any other person is kept.
--   * perf_seller_months.person_id existed before: the links the step filled there stay (they name the person the
--     row's seller is, which perf_save_month also writes), except those to a former seller deleted here, which its
--     reference empties (on delete set null).
-- No name column and no "last changed" date is written: dropping a column writes no row.
-- Order of going back: run this file, then reload the REST schema. Safe to run twice.
begin;
set local lock_timeout = '5s';

-- 1. The triggers and their function
drop trigger if exists ops_tickets_person_links on public.ops_tickets;
drop trigger if exists pos_drafts_person_links on public.pos_drafts;
drop trigger if exists perf_seller_months_person_links on public.perf_seller_months;
drop trigger if exists perf_seller_rules_person_links on public.perf_seller_rules;
drop trigger if exists perf_ticket_marks_person_links on public.perf_ticket_marks;
drop trigger if exists crm_clients_person_links on public.crm_clients;
drop trigger if exists tsk_tasks_person_links on public.tsk_tasks;
drop function if exists public.acc_fill_person_links();

-- 2. The link columns (their indexes and references go with them)
alter table public.ops_tickets       drop column if exists seller_id;
alter table public.pos_drafts        drop column if exists seller_id;
alter table public.perf_seller_rules drop column if exists person_id;
alter table public.perf_ticket_marks drop column if exists person_id;
alter table public.crm_clients       drop column if exists client_owner_id;
alter table public.crm_clients       drop column if exists assigned_owner_id;
alter table public.tsk_tasks         drop column if exists owner_id;
alter table public.tsk_tasks         drop column if exists helper_id;
alter table public.crm_sales_reps    drop column if exists person_id;
alter table public.crm_rep_aliases   drop column if exists person_id;
drop function if exists public.acc_person_of(text);

-- 3. The former sellers this step added (only while "sells" still marks them)
do $$
begin
  if exists (select 1 from information_schema.columns
              where table_schema = 'public' and table_name = 'board_users' and column_name = 'sells') then
    delete from public.board_users u
     where u.role = 'Former sales executive' and not u.active and u.sells
       and u.signin_hash like 'none:%' and u.passcode_enc is null and u.passcode_set_at is null
       and not exists (select 1 from jsonb_each(to_jsonb(u)) e where e.key like 'can\_%' and e.value = 'true'::jsonb)
       and not exists (select 1 from public.acc_log l where l.person_id = u.id)
       and not exists (select 1 from public.app_news_seen s where s.person_id = u.id)
       and not exists (select 1 from public.perf_manager_cards c where c.person_id = u.id);
  end if;
end $$;

-- 4. "Sells"
alter table public.board_users drop column if exists sells;

-- ---------------------------------------------------------------------------------------------------------------
-- End check: what the step added is gone
do $$
declare n integer;
begin
  if to_regprocedure('public.acc_person_of(text)') is not null then raise exception 'acc_person_of: still there'; end if;
  if to_regprocedure('public.acc_fill_person_links()') is not null then raise exception 'acc_fill_person_links: still there'; end if;
  select count(*) into n from information_schema.columns
   where table_schema = 'public'
     and (table_name, column_name) in (('board_users', 'sells'), ('crm_sales_reps', 'person_id'), ('crm_rep_aliases', 'person_id'),
          ('ops_tickets', 'seller_id'), ('pos_drafts', 'seller_id'), ('perf_seller_rules', 'person_id'),
          ('perf_ticket_marks', 'person_id'), ('crm_clients', 'client_owner_id'), ('crm_clients', 'assigned_owner_id'),
          ('tsk_tasks', 'owner_id'), ('tsk_tasks', 'helper_id'));
  if n > 0 then raise exception '% column(s) of the step still there', n; end if;
  select count(*) into n from pg_trigger where not tgisinternal and tgname like '%\_person\_links';
  if n > 0 then raise exception '% link trigger(s) still there', n; end if;
end $$;

commit;

-- People, wave 5, slice 3, step 1 (5.3a): one list of people, and a person link beside every seller and owner name.
-- Like every migration here, this file has no "begin" and "commit" of its own (db/dev/make_paste.sh makes the paste).
set local lock_timeout = '5s';

-- What changes for people: nothing they can see. Every screen, service and function keeps reading and writing the
-- names as today; the links are filled beside them and kept filled. The only new sight is in Access: the former
-- sellers are listed under "Switched off" (approved 19 Dec 2026).
--
-- 1. board_users.sells ("Sells"): true for every person who has a seller label (crm_rep_label) when this step runs.
--    The rule, documented: sells = (crm_rep_label is set). It marks the current sellers and the one who starts in
--    January; a sales person with no label does not sell. Set once, when the column is made; a run again keeps it.
-- 2. The former sellers become people: each row of the old seller list (crm_sales_reps) that is switched off, is not
--    'Unassigned', and that no person's label points at, becomes a switched-off person, made from the row itself:
--    name = its label, label = its label, role 'Former sales executive', sells, no rights, and a sign-in value that
--    no passcode can match ('none:' and a random uuid; a passcode's value is 64 hex characters, and sign-in also
--    asks for active). The step stops, changing nothing, when such a label is already a person's name, when two of
--    them share a label, or when a switched-on seller has no person.
-- 3. crm_sales_reps.person_id and crm_rep_aliases.person_id: the person each seller and each old spelling stands for.
--    'Unassigned' ("Shared (store)") has none: the store as a whole.
-- 4. acc_person_of(name): the person a stored name stands for (db/functions/acc_person_of.sql).
-- 5. Link columns, each beside its name: ops_tickets.seller_id, pos_drafts.seller_id, perf_seller_rules.person_id,
--    perf_ticket_marks.person_id, crm_clients.client_owner_id and assigned_owner_id, tsk_tasks.owner_id and
--    helper_id; perf_seller_months.person_id exists and its empty rows are filled. A link is cleared if its person
--    is ever deleted (people are switched off, not deleted).
-- 6. Every existing row is linked from its name. No "last changed" date moves: the client records are written as a
--    system recount (crm.system_recompute), and the other tables have no trigger that would write one.
-- 7. A trigger on each of the seven tables keeps the link filled from the name for every row written afterwards
--    (db/functions/acc_fill_person_links.sql), so every writer keeps working as it is.
-- Safe to run twice. Undo: db/rollback/acc_w5_03a_people_links_rollback.sql.

-- ---------------------------------------------------------------------------------------------------------------
-- 1. "Sells"
do $$
begin
  if not exists (select 1 from information_schema.columns
                  where table_schema = 'public' and table_name = 'board_users' and column_name = 'sells') then
    alter table public.board_users add column sells boolean not null default false;
    update public.board_users set sells = true where nullif(btrim(crm_rep_label), '') is not null;
  end if;
end $$;

-- ---------------------------------------------------------------------------------------------------------------
-- 3 (the columns first): who each seller and each old spelling is
alter table public.crm_sales_reps add column if not exists person_id uuid references public.board_users(id) on delete set null;
alter table public.crm_rep_aliases add column if not exists person_id uuid references public.board_users(id) on delete set null;

-- ---------------------------------------------------------------------------------------------------------------
-- 2. The former sellers become switched-off people, made from the seller list
do $$
declare n integer;
begin
  -- a switched-on seller (not 'Unassigned') must already be a person: the step does not guess who
  select count(*) into n from public.crm_sales_reps r
   where r.active and lower(btrim(r.source_name)) <> 'unassigned'
     and not exists (select 1 from public.board_users u where btrim(u.crm_rep_label) = btrim(r.label));
  if n > 0 then
    raise exception '% switched-on seller(s) in crm_sales_reps have no person whose label (crm_rep_label) is theirs', n;
  end if;
  -- the former sellers still to add: no two may share a label, and no label may already be a person's name
  select count(*) into n from (
    select lower(btrim(r.label)) from public.crm_sales_reps r
     where not r.active and lower(btrim(r.source_name)) <> 'unassigned'
       and not exists (select 1 from public.board_users u where btrim(u.crm_rep_label) = btrim(r.label))
     group by 1 having count(*) > 1) x;
  if n > 0 then
    raise exception '% label(s) are shared by two former sellers: each would be the same person', n;
  end if;
  select count(*) into n from public.crm_sales_reps r
   where not r.active and lower(btrim(r.source_name)) <> 'unassigned'
     and not exists (select 1 from public.board_users u where btrim(u.crm_rep_label) = btrim(r.label))
     and (btrim(r.label) = '' or exists (select 1 from public.board_users u where lower(btrim(u.name)) = lower(btrim(r.label))));
  if n > 0 then
    raise exception '% former seller label(s) are empty or already a person''s name: rename first', n;
  end if;
  insert into public.board_users (name, signin_hash, active, crm_rep_label, role, sells)
  select btrim(r.label), 'none:' || gen_random_uuid()::text, false, btrim(r.label), 'Former sales executive', true
    from public.crm_sales_reps r
   where not r.active and lower(btrim(r.source_name)) <> 'unassigned'
     and not exists (select 1 from public.board_users u where btrim(u.crm_rep_label) = btrim(r.label))
   order by r.id;
end $$;

-- 3. Each seller's person: the person whose label is the seller's (a switched-on one before a switched-off one)
do $$
declare n integer;
begin
  select count(*) into n from public.crm_sales_reps r
   where lower(btrim(r.source_name)) <> 'unassigned'
     and (select count(*) from public.board_users u where btrim(u.crm_rep_label) = btrim(r.label)
           and u.active = (select bool_or(w.active) from public.board_users w where btrim(w.crm_rep_label) = btrim(r.label))) > 1;
  if n > 0 then
    raise exception '% seller(s) in crm_sales_reps match two people by label: the step does not guess', n;
  end if;
  update public.crm_sales_reps r
     set person_id = (select u.id from public.board_users u where btrim(u.crm_rep_label) = btrim(r.label)
                       order by u.active desc limit 1)
   where lower(btrim(r.source_name)) <> 'unassigned'
     and r.person_id is null;
end $$;

-- ---------------------------------------------------------------------------------------------------------------
-- 4. The resolver
-- include: db/functions/acc_person_of.sql

-- 3 (end). Each old spelling's person: the person of the seller it names
update public.crm_rep_aliases a set person_id = public.acc_person_of(a.source_name)
 where a.person_id is null and public.acc_person_of(a.source_name) is not null;

-- ---------------------------------------------------------------------------------------------------------------
-- 5. The link columns, and an index where a reader will look a person up
alter table public.ops_tickets       add column if not exists seller_id uuid references public.board_users(id) on delete set null;
alter table public.pos_drafts        add column if not exists seller_id uuid references public.board_users(id) on delete set null;
alter table public.perf_seller_rules add column if not exists person_id uuid references public.board_users(id) on delete set null;
alter table public.perf_ticket_marks add column if not exists person_id uuid references public.board_users(id) on delete set null;
alter table public.crm_clients       add column if not exists client_owner_id uuid references public.board_users(id) on delete set null;
alter table public.crm_clients       add column if not exists assigned_owner_id uuid references public.board_users(id) on delete set null;
alter table public.tsk_tasks         add column if not exists owner_id uuid references public.board_users(id) on delete set null;
alter table public.tsk_tasks         add column if not exists helper_id uuid references public.board_users(id) on delete set null;
create index if not exists ops_tickets_seller_id on public.ops_tickets (seller_id) where seller_id is not null;
create index if not exists crm_clients_client_owner_id on public.crm_clients (client_owner_id) where client_owner_id is not null;
create index if not exists crm_clients_assigned_owner_id on public.crm_clients (assigned_owner_id) where assigned_owner_id is not null;
create index if not exists tsk_tasks_owner_id on public.tsk_tasks (owner_id) where owner_id is not null;
create index if not exists tsk_tasks_helper_id on public.tsk_tasks (helper_id) where helper_id is not null;

-- ---------------------------------------------------------------------------------------------------------------
-- 6. Every existing row linked from its name. Only rows whose link would change are written. No "last changed"
--    date moves: crm_clients' own trigger keeps it during a system recount; the other tables have no such trigger,
--    and the link triggers (7) are made after this and never write a date.
update public.ops_tickets t set seller_id = public.acc_person_of(t.seller)
 where t.seller_id is distinct from public.acc_person_of(t.seller);
update public.pos_drafts d set seller_id = public.acc_person_of(d.seller)
 where d.seller_id is distinct from public.acc_person_of(d.seller);
update public.perf_seller_rules r set person_id = public.acc_person_of(r.seller)
 where r.person_id is distinct from public.acc_person_of(r.seller);
update public.perf_ticket_marks m set person_id = public.acc_person_of(m.seller)
 where m.person_id is distinct from public.acc_person_of(m.seller);
update public.tsk_tasks t set owner_id = public.acc_person_of(t.owner), helper_id = public.acc_person_of(t.helper)
 where t.owner_id is distinct from public.acc_person_of(t.owner) or t.helper_id is distinct from public.acc_person_of(t.helper);
-- the target split: its links filled since 1 Dec 2026 stay as they are; only the empty ones are filled
update public.perf_seller_months s set person_id = public.acc_person_of(s.seller)
 where s.person_id is null and public.acc_person_of(s.seller) is not null;
select set_config('crm.system_recompute', 'on', true);
update public.crm_clients c
   set client_owner_id = public.acc_person_of(c.client_owner), assigned_owner_id = public.acc_person_of(c.assigned_owner)
 where c.client_owner_id is distinct from public.acc_person_of(c.client_owner)
    or c.assigned_owner_id is distinct from public.acc_person_of(c.assigned_owner);
select set_config('crm.system_recompute', 'off', true);

-- ---------------------------------------------------------------------------------------------------------------
-- 7. The links stay filled for every row written from now on
-- include: db/functions/acc_fill_person_links.sql
drop trigger if exists ops_tickets_person_links on public.ops_tickets;
create trigger ops_tickets_person_links before insert or update of seller on public.ops_tickets
  for each row execute function public.acc_fill_person_links('seller', 'seller_id');
drop trigger if exists pos_drafts_person_links on public.pos_drafts;
create trigger pos_drafts_person_links before insert or update of seller on public.pos_drafts
  for each row execute function public.acc_fill_person_links('seller', 'seller_id');
drop trigger if exists perf_seller_months_person_links on public.perf_seller_months;
create trigger perf_seller_months_person_links before insert or update of seller on public.perf_seller_months
  for each row execute function public.acc_fill_person_links('seller', 'person_id');
drop trigger if exists perf_seller_rules_person_links on public.perf_seller_rules;
create trigger perf_seller_rules_person_links before insert or update of seller on public.perf_seller_rules
  for each row execute function public.acc_fill_person_links('seller', 'person_id');
drop trigger if exists perf_ticket_marks_person_links on public.perf_ticket_marks;
create trigger perf_ticket_marks_person_links before insert or update of seller on public.perf_ticket_marks
  for each row execute function public.acc_fill_person_links('seller', 'person_id');
drop trigger if exists crm_clients_person_links on public.crm_clients;
create trigger crm_clients_person_links before insert or update of client_owner, assigned_owner on public.crm_clients
  for each row execute function public.acc_fill_person_links('client_owner', 'client_owner_id', 'assigned_owner', 'assigned_owner_id');
drop trigger if exists tsk_tasks_person_links on public.tsk_tasks;
create trigger tsk_tasks_person_links before insert or update of owner, helper on public.tsk_tasks
  for each row execute function public.acc_fill_person_links('owner', 'owner_id', 'helper', 'helper_id');

-- ---------------------------------------------------------------------------------------------------------------
-- End check (counts only; no name is printed)
do $$
declare
  v text; n integer;
  -- table, name column, link column
  links constant text[][] := array[
    ['ops_tickets', 'seller', 'seller_id'], ['pos_drafts', 'seller', 'seller_id'],
    ['perf_seller_months', 'seller', 'person_id'], ['perf_seller_rules', 'seller', 'person_id'],
    ['perf_ticket_marks', 'seller', 'person_id'], ['crm_clients', 'client_owner', 'client_owner_id'],
    ['crm_clients', 'assigned_owner', 'assigned_owner_id'], ['tsk_tasks', 'owner', 'owner_id'],
    ['tsk_tasks', 'helper', 'helper_id']];
  i integer;
begin
  -- every name that stands for a person has its link, and it is that person (all nine columns)
  for i in 1 .. array_length(links, 1) loop
    execute format('select count(*) from public.%I where lower(btrim(coalesce(%I, ''''))) not in ('''', ''unassigned'', ''shared (store)'')'
                   ' and public.acc_person_of(%I) is null', links[i][1], links[i][2], links[i][2]) into n;
    if n > 0 then
      raise exception '%.%: % row(s) hold a name that is no person (not a person''s name, a seller or an old spelling)',
        links[i][1], links[i][2], n;
    end if;
    execute format('select count(*) from public.%I where %I is distinct from public.acc_person_of(%I)',
                   links[i][1], links[i][3], links[i][2]) into n;
    if n > 0 then
      raise exception '%.%: % row(s) are not linked to the person of their name', links[i][1], links[i][3], n;
    end if;
  end loop;
  -- every seller but 'Unassigned' is a person, and every old spelling of one
  select count(*) into n from public.crm_sales_reps where lower(btrim(source_name)) <> 'unassigned' and person_id is null;
  if n > 0 then raise exception '% seller(s) in crm_sales_reps have no person', n; end if;
  select count(*) into n from public.crm_sales_reps where lower(btrim(source_name)) = 'unassigned' and person_id is not null;
  if n > 0 then raise exception '''Unassigned'' must stay no person'; end if;
  select count(*) into n from public.crm_rep_aliases a
   where a.person_id is null and lower(btrim(a.source_name)) <> 'unassigned';
  if n > 0 then raise exception '% old spelling(s) in crm_rep_aliases have no person', n; end if;
  -- the former sellers: switched off, no rights, no passcode, a sign-in value no passcode can match
  select count(*) into n from public.board_users u
   where u.role = 'Former sales executive'
     and (u.active or not u.sells or u.signin_hash not like 'none:%' or u.passcode_enc is not null
          or exists (select 1 from jsonb_each(to_jsonb(u)) e where e.key like 'can\_%' and e.value = 'true'::jsonb));
  if n > 0 then raise exception '% former seller(s) are switched on, hold a right or can sign in', n; end if;
  if exists (select 1 from public.board_users u where u.active and u.signin_hash like 'none:%') then
    raise exception 'a switched-on person has no sign-in value';
  end if;
  -- no former seller shares a name with anyone else, even by case or spaces
  if exists (select 1 from public.board_users f join public.board_users o on o.id <> f.id and lower(btrim(o.name)) = lower(btrim(f.name))
              where f.role = 'Former sales executive') then
    raise exception 'a former seller shares a name with another person';
  end if;
  -- the two functions: service_role only
  foreach v in array array['public.acc_person_of(text)', 'public.acc_fill_person_links()'] loop
    if not has_function_privilege('service_role', v, 'execute') or has_function_privilege('anon', v, 'execute')
       or has_function_privilege('authenticated', v, 'execute') or has_function_privilege('public', v, 'execute') then
      raise exception '%: the rights are not service_role only', v;
    end if;
  end loop;
  -- the seven triggers
  select count(*) into n from pg_trigger t
   where not t.tgisinternal and t.tgfoid = 'public.acc_fill_person_links()'::regprocedure
     and t.tgrelid in ('public.ops_tickets'::regclass, 'public.pos_drafts'::regclass, 'public.perf_seller_months'::regclass,
                       'public.perf_seller_rules'::regclass, 'public.perf_ticket_marks'::regclass,
                       'public.crm_clients'::regclass, 'public.tsk_tasks'::regclass);
  if n <> 7 then raise exception 'the link triggers: % of 7', n; end if;
end $$;

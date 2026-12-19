-- People, wave 5, slice 3, step 1 (5.3a): one list of people, and a person link beside every seller and owner name.
-- Like every migration here, this file has no "begin" and "commit" of its own (db/dev/make_paste.sh makes the paste).
set local lock_timeout = '5s';
-- Every table the step changes is locked up front, in the order the till takes them, so that no writer can slip in
-- between the steps and no two of them can wait on each other. Adding a column needs this lock anyway.
lock table public.crm_clients, public.ops_tickets, public.pos_drafts, public.perf_seller_months, public.perf_seller_rules,
  public.perf_ticket_marks, public.tsk_tasks, public.board_users, public.crm_sales_reps, public.crm_rep_aliases
  in access exclusive mode;

-- What changes for people: nothing they can see. Every screen, service and function keeps reading and writing the
-- names as today; the links are filled beside them and kept filled. The only new sight is in Access: the former
-- sellers are listed under "Switched off" (approved 19 Dec 2026), each marked "No passcode".
-- Names and labels are compared without case and without spaces around them, everywhere in this step.
--
-- 1. board_users.sells ("Sells"): true for every person who has a seller label (crm_rep_label) when this step runs,
--    except the store's own label 'Shared (store)'. The rule, documented: sells = (crm_rep_label is set and is not
--    the store's). It marks the current sellers and the one who starts in January; a sales person with no label does
--    not sell. Set once, when the column is made; a run again keeps it.
-- 2. The former sellers become people: each row of the old seller list (crm_sales_reps) that is switched off, is not
--    'Unassigned' (nor labelled 'Shared (store)'), that no person's label points at, and whose source name is on at
--    least one ticket (ops_tickets.seller) or client (crm_clients.client_owner or assigned_owner), becomes a
--    switched-off person, made from the row itself: name = its label, label = its label, role 'Former sales
--    executive', sells, no rights, and a sign-in value that no passcode can match ('none:' and a random uuid; a
--    passcode's value is 64 hex characters, and sign-in also asks for active). A row nothing names (the import's
--    empty 'Sales rep N' rows) never becomes a person, and stays with no person. Access shows such a person as
--    "No passcode", and refuses to switch them on until a passcode is issued (acc_person_json, acc_save_person).
--    The step stops, changing nothing, when such a label is already a person's name, when two of them share a label,
--    when a switched-on seller has no person, or when it would add another number of people than it counted.
-- 3. crm_sales_reps.person_id and crm_rep_aliases.person_id: the person each seller and each old spelling stands for
--    (acc_rep_person: the person whose label is the seller's label). 'Unassigned' ("Shared (store)") has none: the
--    store as a whole.
-- 4. acc_person_of(name, kind): the person a stored name stands for (db/functions/acc_person_of.sql). A seller or
--    client owner name is read from the seller list first (source name, old spelling, label), and only then as a
--    person's name, so that a seller's name is never taken for another person who happens to be called so; a task
--    owner is read as a person's name first.
-- 5. Link columns, each beside its name: ops_tickets.seller_id, pos_drafts.seller_id, perf_seller_rules.person_id,
--    perf_ticket_marks.person_id, crm_clients.client_owner_id and assigned_owner_id, tsk_tasks.owner_id;
--    perf_seller_months.person_id exists and its empty rows of the split are filled (a month saved the old way, with
--    no share, stays unlinked: Performance reads a linked row as a split row). A link is cleared if its person
--    is ever deleted (people are switched off, not deleted).
--    tsk_tasks.helper is free text (often several people, "X, Y") and stays plain text, with no link.
-- 6. Every existing row is linked from its name. No "last changed" date moves: the client records are written as a
--    system recount (crm.system_recompute, set for this transaction only), and the other tables have no trigger that
--    would write one.
-- 7. A trigger on each of the seven tables keeps the link filled from the name for every row written afterwards
--    (db/functions/acc_fill_person_links.sql), so every writer keeps working as it is. Four more keep the seller
--    list's links current (db/functions/acc_fill_seller_list_links.sql): a seller row added or renamed, an old
--    spelling added or moved, and a person's seller label set or changed, a person switched on or off, or deleted.
-- 8. The new links stay out of what the screens are sent: pos_ticket_detail leaves ticket.seller_id out (crm-api
--    leaves the two client links out of the client card, crm/src/api/index.ts v15).
-- Safe to run twice. Undo: db/rollback/acc_w5_03a_people_links_rollback.sql. Read-only check of the links at any
-- later time: db/checks/people_links.sql.

-- ---------------------------------------------------------------------------------------------------------------
-- 1. "Sells"
do $$
begin
  if not exists (select 1 from information_schema.columns
                  where table_schema = 'public' and table_name = 'board_users' and column_name = 'sells') then
    alter table public.board_users add column sells boolean not null default false;
    update public.board_users set sells = true
     where lower(btrim(coalesce(crm_rep_label, ''))) not in ('', 'shared (store)');
  end if;
end $$;

-- ---------------------------------------------------------------------------------------------------------------
-- 3 (the columns first): who each seller and each old spelling is
alter table public.crm_sales_reps add column if not exists person_id uuid references public.board_users(id) on delete set null;
alter table public.crm_rep_aliases add column if not exists person_id uuid references public.board_users(id) on delete set null;

-- ---------------------------------------------------------------------------------------------------------------
-- 2. The former sellers become switched-off people, made from the seller list
do $$
declare n integer; v_found integer; v_added integer;
begin
  -- a switched-on seller (not 'Unassigned') must already be a person: the step does not guess who
  select count(*) into n from public.crm_sales_reps r
   where r.active and lower(btrim(r.source_name)) <> 'unassigned'
     and not exists (select 1 from public.board_users u where lower(btrim(u.crm_rep_label)) = lower(btrim(r.label)));
  if n > 0 then
    raise exception '% switched-on seller(s) in crm_sales_reps have no person whose label (crm_rep_label) is theirs', n;
  end if;
  -- the former sellers still to add (the same rows as the insert below)
  create temporary table zz_acc_former on commit drop as
    select r.id, btrim(r.label) as label from public.crm_sales_reps r
     where not r.active and lower(btrim(r.source_name)) <> 'unassigned' and lower(btrim(r.label)) <> 'shared (store)'
       and not exists (select 1 from public.board_users u where lower(btrim(u.crm_rep_label)) = lower(btrim(r.label)))
       and (exists (select 1 from public.ops_tickets t where lower(btrim(t.seller)) = lower(btrim(r.source_name)))
            or exists (select 1 from public.crm_clients c
                        where lower(btrim(c.client_owner)) = lower(btrim(r.source_name))
                           or lower(btrim(c.assigned_owner)) = lower(btrim(r.source_name))));
  select count(*) into v_found from zz_acc_former;
  -- no two may share a label, and no label may already be a person's name
  select count(*) into n from (select lower(label) from zz_acc_former group by 1 having count(*) > 1) x;
  if n > 0 then
    raise exception '% label(s) are shared by two former sellers: each would be the same person', n;
  end if;
  select count(*) into n from zz_acc_former f
   where f.label = '' or exists (select 1 from public.board_users u where lower(btrim(u.name)) = lower(f.label));
  if n > 0 then
    raise exception '% former seller label(s) are empty or already a person''s name: rename first', n;
  end if;
  insert into public.board_users (name, signin_hash, active, crm_rep_label, role, sells)
  select f.label, 'none:' || gen_random_uuid()::text, false, f.label, 'Former sales executive', true
    from zz_acc_former f
   order by f.id;
  get diagnostics v_added = row_count;
  if v_added <> v_found then
    raise exception 'former sellers: % counted, % added', v_found, v_added;
  end if;
  drop table zz_acc_former;
end $$;

-- 3. Each seller's person: the person whose label is the seller's (a switched-on one before a switched-off one)
-- include: db/functions/acc_rep_person.sql
do $$
declare n integer;
begin
  select count(*) into n from public.crm_sales_reps r
   where lower(btrim(r.source_name)) <> 'unassigned'
     and (select count(*) from public.board_users u where lower(btrim(u.crm_rep_label)) = lower(btrim(r.label))
           and u.active = (select bool_or(w.active) from public.board_users w where lower(btrim(w.crm_rep_label)) = lower(btrim(r.label)))) > 1;
  if n > 0 then
    raise exception '% seller(s) in crm_sales_reps match two people by label: the step does not guess', n;
  end if;
  update public.crm_sales_reps r set person_id = public.acc_rep_person(r.source_name, r.label)
   where r.person_id is distinct from public.acc_rep_person(r.source_name, r.label);
end $$;
-- each old spelling: the person of the seller it names
update public.crm_rep_aliases a set person_id = r.person_id
  from public.crm_sales_reps r
 where r.source_name = a.source_name and a.person_id is distinct from r.person_id;

-- ---------------------------------------------------------------------------------------------------------------
-- 4. The resolver (its first form, with one argument, made by an earlier draft of this step, goes)
drop function if exists public.acc_person_of(text);
-- include: db/functions/acc_person_of.sql

-- ---------------------------------------------------------------------------------------------------------------
-- 5. The link columns, and an index where a reader will look a person up
alter table public.ops_tickets       add column if not exists seller_id uuid references public.board_users(id) on delete set null;
alter table public.pos_drafts        add column if not exists seller_id uuid references public.board_users(id) on delete set null;
alter table public.perf_seller_rules add column if not exists person_id uuid references public.board_users(id) on delete set null;
alter table public.perf_ticket_marks add column if not exists person_id uuid references public.board_users(id) on delete set null;
alter table public.crm_clients       add column if not exists client_owner_id uuid references public.board_users(id) on delete set null;
alter table public.crm_clients       add column if not exists assigned_owner_id uuid references public.board_users(id) on delete set null;
alter table public.tsk_tasks         add column if not exists owner_id uuid references public.board_users(id) on delete set null;
create index if not exists ops_tickets_seller_id on public.ops_tickets (seller_id) where seller_id is not null;
create index if not exists crm_clients_client_owner_id on public.crm_clients (client_owner_id) where client_owner_id is not null;
create index if not exists crm_clients_assigned_owner_id on public.crm_clients (assigned_owner_id) where assigned_owner_id is not null;
create index if not exists tsk_tasks_owner_id on public.tsk_tasks (owner_id) where owner_id is not null;

-- ---------------------------------------------------------------------------------------------------------------
-- 6. Every existing row linked from its name. Only rows whose link would change are written. No "last changed"
--    date moves: crm_clients' own trigger keeps it during a system recount; the other tables have no such trigger,
--    and the link triggers (7) are made after this and never write a date.
update public.ops_tickets t set seller_id = public.acc_person_of(t.seller, 'seller')
 where t.seller_id is distinct from public.acc_person_of(t.seller, 'seller');
update public.pos_drafts d set seller_id = public.acc_person_of(d.seller, 'seller')
 where d.seller_id is distinct from public.acc_person_of(d.seller, 'seller');
update public.perf_seller_rules r set person_id = public.acc_person_of(r.seller, 'seller')
 where r.person_id is distinct from public.acc_person_of(r.seller, 'seller');
update public.perf_ticket_marks m set person_id = public.acc_person_of(m.seller, 'seller')
 where m.person_id is distinct from public.acc_person_of(m.seller, 'seller');
update public.tsk_tasks t set owner_id = public.acc_person_of(t.owner, 'person')
 where t.owner_id is distinct from public.acc_person_of(t.owner, 'person');
-- the target split: its links filled since 1 Dec 2026 stay as they are; only the empty ones of the split are filled.
-- A month saved the old way (no share: share_pct is null) keeps its rows unlinked, because Performance reads such a
-- row by its seller name and shows a linked one as a split row (the person's label as its name, the person picked in
-- the form, the months a person sees): linking them would change what Performance shows. 5.3b moves those readers.
update public.perf_seller_months s set person_id = public.acc_person_of(s.seller, 'seller')
 where s.person_id is null and s.share_pct is not null and public.acc_person_of(s.seller, 'seller') is not null;
select set_config('crm.system_recompute', 'on', true);
update public.crm_clients c
   set client_owner_id = public.acc_person_of(c.client_owner, 'seller'),
       assigned_owner_id = public.acc_person_of(c.assigned_owner, 'seller')
 where c.client_owner_id is distinct from public.acc_person_of(c.client_owner, 'seller')
    or c.assigned_owner_id is distinct from public.acc_person_of(c.assigned_owner, 'seller');
select set_config('crm.system_recompute', 'off', true);

-- ---------------------------------------------------------------------------------------------------------------
-- 7. The links stay filled for every row written from now on (the first argument: the kind of name)
-- include: db/functions/acc_fill_person_links.sql
drop trigger if exists ops_tickets_person_links on public.ops_tickets;
create trigger ops_tickets_person_links before insert or update of seller on public.ops_tickets
  for each row execute function public.acc_fill_person_links('seller', 'seller', 'seller_id');
drop trigger if exists pos_drafts_person_links on public.pos_drafts;
create trigger pos_drafts_person_links before insert or update of seller on public.pos_drafts
  for each row execute function public.acc_fill_person_links('seller', 'seller', 'seller_id');
drop trigger if exists perf_seller_months_person_links on public.perf_seller_months;
create trigger perf_seller_months_person_links before insert or update of seller on public.perf_seller_months
  for each row when (new.share_pct is not null) execute function public.acc_fill_person_links('seller', 'seller', 'person_id');
drop trigger if exists perf_seller_rules_person_links on public.perf_seller_rules;
create trigger perf_seller_rules_person_links before insert or update of seller on public.perf_seller_rules
  for each row execute function public.acc_fill_person_links('seller', 'seller', 'person_id');
drop trigger if exists perf_ticket_marks_person_links on public.perf_ticket_marks;
create trigger perf_ticket_marks_person_links before insert or update of seller on public.perf_ticket_marks
  for each row execute function public.acc_fill_person_links('seller', 'seller', 'person_id');
drop trigger if exists crm_clients_person_links on public.crm_clients;
create trigger crm_clients_person_links before insert or update of client_owner, assigned_owner on public.crm_clients
  for each row execute function public.acc_fill_person_links('seller', 'client_owner', 'client_owner_id', 'assigned_owner', 'assigned_owner_id');
drop trigger if exists tsk_tasks_person_links on public.tsk_tasks;
create trigger tsk_tasks_person_links before insert or update of owner on public.tsk_tasks
  for each row execute function public.acc_fill_person_links('person', 'owner', 'owner_id');
-- the seller list's own links
-- include: db/functions/acc_fill_seller_list_links.sql
drop trigger if exists crm_sales_reps_person_link on public.crm_sales_reps;
create trigger crm_sales_reps_person_link before insert or update of source_name, label on public.crm_sales_reps
  for each row execute function public.acc_fill_seller_list_links();
drop trigger if exists crm_sales_reps_alias_links on public.crm_sales_reps;
create trigger crm_sales_reps_alias_links after update on public.crm_sales_reps
  for each row when (old.person_id is distinct from new.person_id) execute function public.acc_fill_seller_list_links();
drop trigger if exists crm_rep_aliases_person_link on public.crm_rep_aliases;
create trigger crm_rep_aliases_person_link before insert or update of source_name on public.crm_rep_aliases
  for each row execute function public.acc_fill_seller_list_links();
drop trigger if exists board_users_seller_list_links on public.board_users;
create trigger board_users_seller_list_links after insert or delete or update of crm_rep_label, active on public.board_users
  for each row execute function public.acc_fill_seller_list_links();

-- ---------------------------------------------------------------------------------------------------------------
-- 8. Access says "No passcode" for a person made without one, and refuses to switch them on before one is issued;
--    a ticket's detail leaves the new seller link out
-- include: db/functions/acc_person_json.sql
-- include: db/functions/acc_save_person.sql
-- include: db/functions/pos_ticket_detail.sql

-- ---------------------------------------------------------------------------------------------------------------
-- End check (counts only; no name is printed)
do $$
declare
  v text; n integer;
  -- table, name column, link column, kind of name, which rows (perf_seller_months: the split's, not the old way's)
  links constant text[][] := array[
    ['ops_tickets', 'seller', 'seller_id', 'seller', 'true'], ['pos_drafts', 'seller', 'seller_id', 'seller', 'true'],
    ['perf_seller_months', 'seller', 'person_id', 'seller', 'share_pct is not null'], ['perf_seller_rules', 'seller', 'person_id', 'seller', 'true'],
    ['perf_ticket_marks', 'seller', 'person_id', 'seller', 'true'], ['crm_clients', 'client_owner', 'client_owner_id', 'seller', 'true'],
    ['crm_clients', 'assigned_owner', 'assigned_owner_id', 'seller', 'true'], ['tsk_tasks', 'owner', 'owner_id', 'person', 'true']];
  i integer;
  -- the names that stand for the store as a whole: no one, and rightly so
  v_store text[] := array['', 'unassigned', 'shared (store)']
    || array(select lower(btrim(r.label)) from public.crm_sales_reps r where lower(btrim(r.source_name)) = 'unassigned')
    || array(select lower(btrim(a.alias)) from public.crm_rep_aliases a where lower(btrim(a.source_name)) = 'unassigned');
begin
  -- every name that stands for a person has its link, and it is that person (all eight columns)
  for i in 1 .. array_length(links, 1) loop
    execute format('select count(*) from public.%I where (%s) and lower(btrim(coalesce(%I, ''''))) <> all ($1)'
                   ' and public.acc_person_of(%I, %L) is null', links[i][1], links[i][5], links[i][2], links[i][2], links[i][4])
      into n using v_store;
    if n > 0 then
      raise exception '%.%: % row(s) hold a name that is no person (not a person''s name, a seller or an old spelling)',
        links[i][1], links[i][2], n;
    end if;
    execute format('select count(*) from public.%I where (%s) and %I is distinct from public.acc_person_of(%I, %L)',
                   links[i][1], links[i][5], links[i][3], links[i][2], links[i][4]) into n;
    if n > 0 then
      raise exception '%.%: % row(s) are not linked to the person of their name', links[i][1], links[i][3], n;
    end if;
  end loop;
  -- every seller but 'Unassigned' that is switched on or named on a ticket or a client is a person
  select count(*) into n from public.crm_sales_reps r
   where lower(btrim(r.source_name)) <> 'unassigned' and r.person_id is null
     and (r.active or exists (select 1 from public.ops_tickets t where lower(btrim(t.seller)) = lower(btrim(r.source_name)))
          or exists (select 1 from public.crm_clients c where lower(btrim(c.client_owner)) = lower(btrim(r.source_name))
                                                           or lower(btrim(c.assigned_owner)) = lower(btrim(r.source_name))));
  if n > 0 then raise exception '% seller(s) in crm_sales_reps have no person', n; end if;
  select count(*) into n from public.crm_sales_reps where lower(btrim(source_name)) = 'unassigned' and person_id is not null;
  if n > 0 then raise exception '''Unassigned'' must stay no person'; end if;
  -- each seller's source name and label, and each old spelling, read back as the seller's own person
  select count(*) into n from public.crm_sales_reps r
   where lower(btrim(r.source_name)) <> 'unassigned'
     and (public.acc_person_of(r.source_name, 'seller') is distinct from r.person_id
          or public.acc_person_of(r.label, 'seller') is distinct from r.person_id);
  if n > 0 then raise exception '% seller(s) in crm_sales_reps whose name or label reads as another person', n; end if;
  -- a month saved the old way: no link was added to it
  if exists (select 1 from public.perf_seller_months s where s.share_pct is null and s.person_id is not null) then
    raise exception 'a row of a month saved the old way has a person link';
  end if;
  select count(*) into n from public.crm_rep_aliases a
    left join public.crm_sales_reps r on r.source_name = a.source_name
   where a.person_id is distinct from r.person_id or public.acc_person_of(a.alias, 'seller') is distinct from a.person_id;
  if n > 0 then raise exception '% old spelling(s) in crm_rep_aliases are not their seller''s person', n; end if;
  -- the former sellers: switched off, no rights, no passcode, a sign-in value no passcode can match
  select count(*) into n from public.board_users u
   where u.role = 'Former sales executive'
     and (u.active or not u.sells or u.signin_hash not like 'none:%' or u.passcode_enc is not null
          or exists (select 1 from jsonb_each(to_jsonb(u)) e where e.key like 'can\_%' and e.value = 'true'::jsonb));
  if n > 0 then raise exception '% former seller(s) are switched on, hold a right or can sign in', n; end if;
  if exists (select 1 from public.board_users u where u.active and u.signin_hash like 'none:%') then
    raise exception 'a switched-on person has no sign-in value';
  end if;
  if exists (select 1 from public.board_users u where u.sells and lower(btrim(u.crm_rep_label)) = 'shared (store)') then
    raise exception 'the store''s label marks someone as selling';
  end if;
  -- no former seller shares a name with anyone else, even by case or spaces
  if exists (select 1 from public.board_users f join public.board_users o on o.id <> f.id and lower(btrim(o.name)) = lower(btrim(f.name))
              where f.role = 'Former sales executive') then
    raise exception 'a former seller shares a name with another person';
  end if;
  -- the four functions: service_role only
  foreach v in array array['public.acc_person_of(text, text)', 'public.acc_fill_person_links()', 'public.acc_rep_person(text, text)',
                           'public.acc_fill_seller_list_links()'] loop
    if not has_function_privilege('service_role', v, 'execute') or has_function_privilege('anon', v, 'execute')
       or has_function_privilege('authenticated', v, 'execute') or has_function_privilege('public', v, 'execute') then
      raise exception '%: the rights are not service_role only', v;
    end if;
  end loop;
  if to_regprocedure('public.acc_person_of(text)') is not null then raise exception 'acc_person_of(text): the first form is still there'; end if;
  -- the triggers: seven on the link columns, four on the seller list
  select count(*) into n from pg_trigger t
   where not t.tgisinternal and t.tgfoid = 'public.acc_fill_person_links()'::regprocedure
     and t.tgrelid in ('public.ops_tickets'::regclass, 'public.pos_drafts'::regclass, 'public.perf_seller_months'::regclass,
                       'public.perf_seller_rules'::regclass, 'public.perf_ticket_marks'::regclass,
                       'public.crm_clients'::regclass, 'public.tsk_tasks'::regclass);
  if n <> 7 then raise exception 'the link triggers: % of 7', n; end if;
  select count(*) into n from pg_trigger t
   where not t.tgisinternal and t.tgfoid = 'public.acc_fill_seller_list_links()'::regprocedure;
  if n <> 4 then raise exception 'the seller list triggers: % of 4', n; end if;
end $$;

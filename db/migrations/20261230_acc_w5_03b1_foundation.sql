-- People, wave 5, slice 3b, step 1 (5.3b1): the foundation the tools' readers and writers move onto, and the Sells tick.
-- Like every migration here, this file has no "begin" and "commit" of its own (db/dev/make_paste.sh makes the paste).
-- 5.3b goes live as five migrations in one sitting (_03b1_foundation, _03b2_till, _03b3_perf, _03b4_crm,
-- _03b5_tasks_list), each with its undo in db/rollback/; they are undone in reverse order (03b5 first, this one last),
-- and only then the 5.3a undo (db/rollback/acc_w5_03a_people_links_rollback.sql), which no longer works alone.
set local lock_timeout = '5s';
-- Every table the step changes is locked up front, in the order the till takes them (5.3a's order, each ticket or
-- suspended sale followed by its lines).
lock table public.crm_clients, public.ops_tickets, public.ops_ticket_lines, public.pos_drafts, public.pos_draft_lines,
  public.perf_seller_months, public.perf_seller_rules, public.perf_ticket_marks, public.tsk_tasks, public.board_users,
  public.crm_sales_reps, public.crm_rep_aliases
  in access exclusive mode;

-- What changes for people: Access gets a "Sells" tick ("Продаёт") on the person panel, saved and written to its
-- history; a seller's sales rep name may then not be the store's nor another seller's. Nothing else shows yet: the
-- tools move onto what follows in the next four steps. Names are compared without case and outer spaces throughout.
--
-- 0. acc_person_of also reads the sales rep name of a person who sells (for a seller not on the old seller list).
-- 1. acc_sellers (view): the one list of sellers, board_users where sells: person_id, name, label (the sales rep name,
--    else the name), active. Pick lists take the active ones; the store is not in it (it has no person).
-- 2. acc_seller_names (view): every spelling a seller is known by (a person's own name and sales rep name, selling now
--    or not, so a seller whose Sells tick is taken away keeps their past sales; the seller list's source names and
--    labels and the old spellings that have a person), lowercased and trimmed, with the person
--    acc_person_of(spelling, 'seller') reads (or, for the sales rep name of someone who does not sell now, that person)
--    and that person's label. One row per spelling; a spelling that is no one (the store, or two people) is left out,
--    as acc_person_of leaves it.
-- 3. acc_seller_label(person): the label the lists show for a person link.
-- 4. acc_seller_pick(who, msg): the link a writer stores for the seller picked: no one for the store, else the
--    switched-on seller acc_person_of reads, else the writer's own refusal.
-- 5. acc_fill_person_links both ways: a statement that sets the link itself gets the person's name beside it; a
--    statement that writes only the name gets the link filled from it, as before. The seven link triggers fire on the
--    link columns too, and the one on perf_seller_months no longer skips the months saved the old way (no share).
-- 6. ops_ticket_lines.seller_id and pos_draft_lines.seller_id: the line's own seller (empty: the ticket's or the
--    suspended sale's seller), filled from the line's name (extra.seller, seller), each with an index on the rows
--    that have one. No trigger: the till writes them (5.3b2). pos_ticket_detail is not changed here (03b2 gives it
--    its new text, which calls pos_seller_label from 03b2): until then a ticket's detail carries the line's seller_id,
--    and the sales-api of before 5.3b passes only the line keys it names (LINE_KEYS, without seller_id), so no screen
--    gets it. A step includes no function file whose text needs a later step (db/tests/acc_t5_step_by_step.sql).
-- 7. The months saved the old way (perf_seller_months, share_pct null) are linked from their seller name.
-- 8. Access: acc_person_json says sells, acc_save_person saves it (written to Access's history as field 'sells') and
--    refuses a seller's sales rep name that is the store's, and anyone's sales rep name that is someone else's (a
--    person's name or sales rep name, or a seller list spelling of another person).
--
-- WHEN TO RUN: board_users is locked with the rest (access exclusive), so sign-ins and every page that reads the
-- people wait until the backfill is done: run it in a quiet minute. And T3 (Performance's readers, 03b3) goes live in
-- the same sitting: from 7 on, the months saved the old way carry a person link, which only the new readers expect.
-- Safe to run twice. Undo: db/rollback/acc_w5_03b1_foundation_rollback.sql.

-- ---------------------------------------------------------------------------------------------------------------
-- The link triggers go first: the backfills below write link columns, which the new triggers would answer by writing
-- the person's name over the stored one. They are made again in 5, after the backfills.
drop trigger if exists ops_tickets_person_links on public.ops_tickets;
drop trigger if exists pos_drafts_person_links on public.pos_drafts;
drop trigger if exists perf_seller_months_person_links on public.perf_seller_months;
drop trigger if exists perf_seller_rules_person_links on public.perf_seller_rules;
drop trigger if exists perf_ticket_marks_person_links on public.perf_ticket_marks;
drop trigger if exists crm_clients_person_links on public.crm_clients;
drop trigger if exists tsk_tasks_person_links on public.tsk_tasks;

-- ---------------------------------------------------------------------------------------------------------------
-- 0. The resolver reads one more spelling: the sales rep name of a person who sells and is not on the old seller
--    list yet (a seller added in Access), so that a label picks its seller everywhere. Every link whose name now
--    reads as someone is filled (no row in production today: every seller's label is on the old list); no
--    "last changed" date moves (crm_clients as a system recount, as 5.3a did).
-- include: db/functions/acc_person_of.sql
update public.ops_tickets t set seller_id = public.acc_person_of(t.seller, 'seller')
 where t.seller_id is distinct from public.acc_person_of(t.seller, 'seller');
update public.pos_drafts d set seller_id = public.acc_person_of(d.seller, 'seller')
 where d.seller_id is distinct from public.acc_person_of(d.seller, 'seller');
update public.perf_seller_rules r set person_id = public.acc_person_of(r.seller, 'seller')
 where r.person_id is distinct from public.acc_person_of(r.seller, 'seller');
update public.perf_ticket_marks m set person_id = public.acc_person_of(m.seller, 'seller')
 where m.person_id is distinct from public.acc_person_of(m.seller, 'seller');
update public.perf_seller_months s set person_id = public.acc_person_of(s.seller, 'seller')
 where s.share_pct is not null and s.person_id is distinct from public.acc_person_of(s.seller, 'seller');
update public.tsk_tasks t set owner_id = public.acc_person_of(t.owner, 'person')
 where t.owner_id is distinct from public.acc_person_of(t.owner, 'person');
select set_config('crm.system_recompute', 'on', true);
update public.crm_clients c
   set client_owner_id = public.acc_person_of(c.client_owner, 'seller'),
       assigned_owner_id = public.acc_person_of(c.assigned_owner, 'seller')
 where c.client_owner_id is distinct from public.acc_person_of(c.client_owner, 'seller')
    or c.assigned_owner_id is distinct from public.acc_person_of(c.assigned_owner, 'seller');
select set_config('crm.system_recompute', 'off', true);

-- ---------------------------------------------------------------------------------------------------------------
-- 6. A line's own seller, linked
alter table public.ops_ticket_lines add column if not exists seller_id uuid references public.board_users(id) on delete set null;
alter table public.pos_draft_lines  add column if not exists seller_id uuid references public.board_users(id) on delete set null;
create index if not exists ops_ticket_lines_seller_id_idx on public.ops_ticket_lines(seller_id) where seller_id is not null;
create index if not exists pos_draft_lines_seller_id_idx on public.pos_draft_lines(seller_id) where seller_id is not null;
update public.ops_ticket_lines l set seller_id = public.acc_person_of(l.extra->>'seller', 'seller')
 where l.seller_id is distinct from public.acc_person_of(l.extra->>'seller', 'seller');
update public.pos_draft_lines l set seller_id = public.acc_person_of(l.seller, 'seller')
 where l.seller_id is distinct from public.acc_person_of(l.seller, 'seller');

-- ---------------------------------------------------------------------------------------------------------------
-- 7. The months saved the old way, linked from their seller name (no trigger fires: dropped above)
update public.perf_seller_months s set person_id = public.acc_person_of(s.seller, 'seller')
 where s.share_pct is null and s.person_id is distinct from public.acc_person_of(s.seller, 'seller');

-- ---------------------------------------------------------------------------------------------------------------
-- 3, 4. Reading a link, and picking a seller
-- include: db/functions/acc_seller_label.sql
-- include: db/functions/acc_seller_pick.sql

-- ---------------------------------------------------------------------------------------------------------------
-- 5. The links and names kept in step, both ways; the triggers fire on the name and on the link
-- include: db/functions/acc_fill_person_links.sql
create trigger ops_tickets_person_links before insert or update of seller, seller_id on public.ops_tickets
  for each row execute function public.acc_fill_person_links('seller', 'seller', 'seller_id');
create trigger pos_drafts_person_links before insert or update of seller, seller_id on public.pos_drafts
  for each row execute function public.acc_fill_person_links('seller', 'seller', 'seller_id');
create trigger perf_seller_months_person_links before insert or update of seller, person_id on public.perf_seller_months
  for each row execute function public.acc_fill_person_links('seller', 'seller', 'person_id');
create trigger perf_seller_rules_person_links before insert or update of seller, person_id on public.perf_seller_rules
  for each row execute function public.acc_fill_person_links('seller', 'seller', 'person_id');
create trigger perf_ticket_marks_person_links before insert or update of seller, person_id on public.perf_ticket_marks
  for each row execute function public.acc_fill_person_links('seller', 'seller', 'person_id');
create trigger crm_clients_person_links before insert or update of client_owner, client_owner_id, assigned_owner, assigned_owner_id on public.crm_clients
  for each row execute function public.acc_fill_person_links('seller', 'client_owner', 'client_owner_id', 'assigned_owner', 'assigned_owner_id');
create trigger tsk_tasks_person_links before insert or update of owner, owner_id on public.tsk_tasks
  for each row execute function public.acc_fill_person_links('person', 'owner', 'owner_id');

-- ---------------------------------------------------------------------------------------------------------------
-- 1. The one list of sellers
create or replace view public.acc_sellers with (security_invoker = true) as
select u.id as person_id,
       u.name,
       coalesce(nullif(btrim(u.crm_rep_label), ''), u.name) as label,
       u.active
  from public.board_users u
 where u.sells;
revoke all on public.acc_sellers from public, anon, authenticated;
grant all on public.acc_sellers to service_role;

-- 2. Every spelling a seller is known by -> the person and the label (a bridge for free text with no link, like
--    acc_person_of; read by services that print names written as text). A person's own name and sales rep name are
--    listed whether or not the person sells now, so a seller whose Sells tick is taken away (one never on the seller
--    list included) is still known by both on their past sales. Each spelling is the person acc_person_of reads, with
--    one more step for a sales rep name of someone who does not sell now (acc_person_of reads it only while they sell):
--    it is theirs when exactly one person has it and no seller list name, label or old spelling is that spelling
--    (where acc_person_of's earlier steps would decide). Names are unique, and a sales rep name is unique against
--    everyone's names and sales rep names (acc_save_person), so no spelling is taken from someone else.
create or replace view public.acc_seller_names with (security_invoker = true) as
with s(spelling) as (
  select lower(btrim(u.name)) from public.board_users u
  union
  select lower(btrim(u.crm_rep_label)) from public.board_users u
  union
  select lower(btrim(r.source_name)) from public.crm_sales_reps r where r.person_id is not null
  union
  select lower(btrim(r.label)) from public.crm_sales_reps r where r.person_id is not null
  union
  select lower(btrim(a.alias)) from public.crm_rep_aliases a where a.person_id is not null
), k as (
  select s.spelling,
         coalesce(public.acc_person_of(s.spelling, 'seller'),
                  (select case when count(*) = 1 then (array_agg(u.id))[1] end
                     from public.board_users u
                    where lower(btrim(u.crm_rep_label)) = s.spelling
                      and not exists (select 1 from public.crm_sales_reps r
                                       where s.spelling in (lower(btrim(r.source_name)), lower(btrim(r.label))))
                      and not exists (select 1 from public.crm_rep_aliases a where lower(btrim(a.alias)) = s.spelling))
         ) as person_id
    from s where coalesce(s.spelling, '') not in ('', 'unassigned', 'shared (store)')
)
select k.spelling,
       k.person_id,
       coalesce(nullif(btrim(u.crm_rep_label), ''), u.name) as label
  from k
  join public.board_users u on u.id = k.person_id;
revoke all on public.acc_seller_names from public, anon, authenticated;
grant all on public.acc_seller_names to service_role;

-- ---------------------------------------------------------------------------------------------------------------
-- 8. Access: Sells read and saved
-- include: db/functions/acc_person_json.sql
-- include: db/functions/acc_save_person.sql

-- ---------------------------------------------------------------------------------------------------------------
-- End check (counts only; no name is printed)
do $$
declare
  v text; n integer; r record;
  -- table, name column, link column, kind of name: every row, the months saved the old way included
  links constant text[][] := array[
    ['ops_tickets', 'seller', 'seller_id', 'seller'], ['pos_drafts', 'seller', 'seller_id', 'seller'],
    ['perf_seller_months', 'seller', 'person_id', 'seller'], ['perf_seller_rules', 'seller', 'person_id', 'seller'],
    ['perf_ticket_marks', 'seller', 'person_id', 'seller'], ['crm_clients', 'client_owner', 'client_owner_id', 'seller'],
    ['crm_clients', 'assigned_owner', 'assigned_owner_id', 'seller'], ['tsk_tasks', 'owner', 'owner_id', 'person'],
    ['pos_draft_lines', 'seller', 'seller_id', 'seller']];
  i integer;
begin
  -- every link is the person of its name (all nine columns)
  for i in 1 .. array_length(links, 1) loop
    execute format('select count(*) from public.%I where %I is distinct from public.acc_person_of(%I, %L)',
                   links[i][1], links[i][3], links[i][2], links[i][4]) into n;
    if n > 0 then
      raise exception '%.%: % row(s) are not linked to the person of their name', links[i][1], links[i][3], n;
    end if;
  end loop;
  select count(*) into n from public.ops_ticket_lines l
   where l.seller_id is distinct from public.acc_person_of(l.extra->>'seller', 'seller');
  if n > 0 then raise exception 'ops_ticket_lines.seller_id: % row(s) are not linked to the person of their seller', n; end if;
  -- the two line links: emptied if the person were deleted
  select count(*) into n from pg_constraint c
   where c.contype = 'f' and c.confrelid = 'public.board_users'::regclass and c.confdeltype = 'n'
     and (c.conrelid, c.conkey) in (('public.ops_ticket_lines'::regclass, array[(select attnum from pg_attribute where attrelid = 'public.ops_ticket_lines'::regclass and attname = 'seller_id')]),
                                    ('public.pos_draft_lines'::regclass, array[(select attnum from pg_attribute where attrelid = 'public.pos_draft_lines'::regclass and attname = 'seller_id')]));
  if n <> 2 then raise exception 'the line links: % of 2 references to board_users (on delete set null)', n; end if;
  -- the store is no seller: no seller's label is the store's, and the store's spellings pick no one
  if exists (select 1 from public.acc_sellers s where lower(btrim(s.label)) in ('unassigned', 'shared (store)')) then
    raise exception 'a seller''s label is the store''s';
  end if;
  if public.acc_seller_pick('Shared (store)', 'zz') is not null or public.acc_seller_pick('Unassigned', 'zz') is not null then
    raise exception 'acc_seller_pick: the store must be no one';
  end if;
  -- one row per spelling, and each the person acc_person_of reads
  if exists (select 1 from public.acc_seller_names group by spelling having count(*) > 1) then
    raise exception 'acc_seller_names: a spelling is listed twice';
  end if;
  if exists (select 1 from public.acc_seller_names x
              where (x.person_id is distinct from public.acc_person_of(x.spelling, 'seller')
                     -- or the sales rep name of someone who does not sell now (acc_person_of reads it only while they do)
                     and not (public.acc_person_of(x.spelling, 'seller') is null
                              and exists (select 1 from public.board_users u where u.id = x.person_id and not u.sells
                                                                               and lower(btrim(u.crm_rep_label)) = x.spelling)))
                 or x.label is distinct from public.acc_seller_label(x.person_id)) then
    raise exception 'acc_seller_names: a spelling is not its person''s';
  end if;
  -- the new functions and views: service_role only
  foreach v in array array['public.acc_seller_pick(text, text)', 'public.acc_seller_label(uuid)', 'public.acc_fill_person_links()',
                           'public.acc_person_json(uuid)', 'public.acc_save_person(text, jsonb, text, text)'] loop
    if not has_function_privilege('service_role', v, 'execute') or has_function_privilege('anon', v, 'execute')
       or has_function_privilege('authenticated', v, 'execute') or has_function_privilege('public', v, 'execute') then
      raise exception '%: the rights are not service_role only', v;
    end if;
  end loop;
  foreach v in array array['public.acc_sellers', 'public.acc_seller_names'] loop
    if not has_table_privilege('service_role', v, 'select') or has_table_privilege('anon', v, 'select')
       or has_table_privilege('authenticated', v, 'select') or has_table_privilege('public', v, 'select') then
      raise exception '%: the rights are not service_role only', v;
    end if;
    if not exists (select 1 from pg_class c where c.oid = v::regclass and 'security_invoker=true' = any (c.reloptions)) then
      raise exception '%: not read with the caller''s rights', v;
    end if;
  end loop;
  -- the triggers: seven, each on its names and links, none with a condition; the seller list's four as before
  select count(*) into n from pg_trigger t
   where not t.tgisinternal and t.tgfoid = 'public.acc_fill_person_links()'::regprocedure;
  if n <> 7 then raise exception 'the link triggers: % of 7', n; end if;
  for r in select t.tgname, t.tgrelid, t.tgqual, t.tgargs, t.tgnargs,
                  (select array_agg(a.attname::text order by a.attname) from unnest(t.tgattr::int2[]) x(k)
                     join pg_attribute a on a.attrelid = t.tgrelid and a.attnum = x.k) as cols
             from pg_trigger t where not t.tgisinternal and t.tgfoid = 'public.acc_fill_person_links()'::regprocedure loop
    if r.tgqual is not null then raise exception '%: still has a condition', r.tgname; end if;
    -- the columns it fires on are exactly its arguments after the first (the names and links)
    if r.cols is distinct from (select array_agg(x order by x)
                                  from unnest((array_remove(string_to_array(encode(r.tgargs, 'escape'), '\000'), ''))[2:]) x) then
      raise exception '%: does not fire on exactly its names and links', r.tgname;
    end if;
  end loop;
  select count(*) into n from pg_trigger t
   where not t.tgisinternal and t.tgfoid = 'public.acc_fill_seller_list_links()'::regprocedure;
  if n <> 4 then raise exception 'the seller list triggers: % of 4', n; end if;
  -- no trigger on the line links: the till writes them
  if exists (select 1 from pg_trigger t where not t.tgisinternal
              and t.tgrelid in ('public.ops_ticket_lines'::regclass, 'public.pos_draft_lines'::regclass)
              and t.tgfoid = 'public.acc_fill_person_links()'::regprocedure) then
    raise exception 'a link trigger on the lines';
  end if;
end $$;

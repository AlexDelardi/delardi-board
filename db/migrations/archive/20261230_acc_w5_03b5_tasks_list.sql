-- People, wave 5, slice 3b, step 5 (5.3b5): Tasks by the person link, and the old seller list as a view.
-- Like every migration here, this file has no "begin" and "commit" of its own (db/dev/make_paste.sh makes the paste).
-- 5.3b goes live as five migrations in one sitting (_03b1_foundation, _03b2_till, _03b3_perf, _03b4_crm,
-- _03b5_tasks_list), each with its undo in db/rollback/; they are undone in reverse order (this one first, 03b1 last).
-- This step's undo is db/rollback/acc_w5_03b5_tasks_list_rollback.sql, run before the undo of 03b4.
set local lock_timeout = '5s';
-- The tables the step changes or fills are locked up front: the suspended sale and its lines, the ticket and its lines
-- (the line links are filled again at the end), the tasks, the people, then the seller list (renamed: access
-- exclusive). This is NOT the till's order: pos_post_sale and pos_suspend first pick the seller (acc_seller_pick reads
-- crm_sales_reps, crm_rep_aliases and board_users) and only then lock the suspended sale and write the ticket. A post
-- that has picked its seller when this step starts can therefore deadlock with it: PostgreSQL then stops one of the two
-- (or the step's lock_timeout of 5s stops it). A stopped post is refused and sold again; a stopped step changes nothing
-- and is run again (db/migrations/README.md, 5.3b go-live). A writer that only reads the seller list (acc_person_of,
-- through the till, the CRM or Performance) waits a moment and then reads the renamed table.
lock table public.pos_drafts, public.pos_draft_lines, public.ops_tickets, public.ops_ticket_lines, public.tsk_tasks, public.board_users
  in exclusive mode;
-- the seller list: its stored rows (a second run finds them as crm_rep_names, behind the view crm_sales_reps; a LOCK
-- on the view would lock what it reads, board_users included, in access exclusive mode), then the old spellings
do $$
begin
  if to_regclass('public.crm_rep_names') is null then
    lock table public.crm_sales_reps in access exclusive mode;
  else
    lock table public.crm_rep_names in access exclusive mode;
  end if;
end $$;
lock table public.crm_rep_aliases in access exclusive mode;

-- What changes for people: nothing that shows. Tasks counts and hands over a person's tasks by the link; the old
-- seller list shows the label and "active" of the linked person (in production the same values today: pre-checks P2,
-- P8).
--
-- 1. Tasks: tsk_save stores the owner's link (owner_id) with the name, for a new task (the person saving it) and for a
--    task given to someone (the person checked there). acc_tasks_of counts the tasks a person owns by owner_id, and
--    acc_switch_off hands them over by owner_id, storing the taker's name and link (or neither, when no one takes
--    them). The helper stays free text, by name. tasks-api passes the owner's name through: no deploy.
-- 2. The old seller list as a view. The table crm_sales_reps is renamed crm_rep_names (its rows, id sequence,
--    constraints, indexes, rights and row security move with it; its two triggers are renamed with it). A view
--    crm_sales_reps takes its place, with the same five columns in the same order and types (id, source_name, label,
--    active, person_id): for a row linked to a person, the label is the person's (the sales rep name, else the name)
--    and "active" is the person's (switched on and Sells); a row with no person (the store, the import's 'Sales rep N'
--    rows) keeps its own. It reads with the caller's rights and is open to service_role only, like the table.
--    acc_seller_list_write(), an INSTEAD OF INSERT, UPDATE and DELETE trigger, sends writes to crm_rep_names, so the
--    Colibri import (crm_import_apply adds a seller, crm_import_undo takes it away) keeps working unchanged. The view
--    acc_seller_names follows the table (it reads the stored spellings, as before).
-- 3. The seller list's links are kept on crm_rep_names: acc_rep_person and acc_fill_seller_list_links (its two triggers
--    on the table, one on crm_rep_aliases, one on board_users) work on the stored rows, and keep a link once set: a
--    person added, switched on or given another sales rep name in Access only links the rows that have no person yet,
--    and never clears or moves a link (the link is the truth: a sales rep name changed in Access renames the seller in
--    the view). A row of the list keeps its person when its label is changed.
--    acc_person_of, acc_seller_pick and acc_save_person are not changed (03b1 includes them, so their text works
--    before and after this step): they read a seller's source name, link and old spellings through crm_sales_reps (the
--    same in the view as in the table), and a label as stored on the row: from crm_rep_names once it exists (this
--    step), else from the table crm_sales_reps. So a label a person was known by keeps reading as that person after
--    their sales rep name changes in Access, and no one else may take it; the new name reads as them too (a seller's
--    sales rep name, acc_person_of's step 3b). acc_seller_pick reads only the store's row, which keeps its own label.
-- 4. Nothing else reads the old list: the Colibri loaders (ops_load_tickets, crm_import_*, crm_rep_source) read the
--    view by its old name; no service reads it (qa/test_seller_list_readers.py keeps it so).
-- 5. The line links filled again (5.3b2's backfill: a line with its own seller and no link, if a post started under the
--    old till text before 03b2 took its lock).
--
-- Safe to run twice. Undo: db/rollback/acc_w5_03b5_tasks_list_rollback.sql.

-- ---------------------------------------------------------------------------------------------------------------
-- Before: the stored rows of the list, and what the resolver answers for every spelling on it, for the end check (the
-- table under its old name; on a second run, under its new one)
drop table if exists pg_temp.zz_b5_rows;
drop table if exists pg_temp.zz_b5_before;
do $$
declare
  t text := case when to_regclass('public.crm_rep_names') is null then 'crm_sales_reps' else 'crm_rep_names' end;
begin
  execute format('create temp table zz_b5_rows on commit drop as select r.id, r.source_name, r.label, r.active, r.person_id from public.%I r', t);
  execute format('create temp table zz_b5_before on commit drop as
                  select s.spelling, public.acc_person_of(s.spelling, ''seller'') as seller_person,
                         public.acc_person_of(s.spelling, ''person'') as task_person
                    from (select r.source_name as spelling from public.%I r union select r.label from public.%I r
                          union select a.alias from public.crm_rep_aliases a) s', t, t);
end $$;

-- ---------------------------------------------------------------------------------------------------------------
-- 1. Tasks
-- include: db/functions/tsk_save.sql
-- include: db/functions/acc_tasks_of.sql
-- include: db/functions/acc_switch_off.sql

-- ---------------------------------------------------------------------------------------------------------------
-- 2. The table renamed (once: the second run finds the view under the old name)
do $$
begin
  if to_regclass('public.crm_rep_names') is null then
    alter table public.crm_sales_reps rename to crm_rep_names;
    alter trigger crm_sales_reps_person_link on public.crm_rep_names rename to crm_rep_names_person_link;
    alter trigger crm_sales_reps_alias_links on public.crm_rep_names rename to crm_rep_names_alias_links;
  end if;
end $$;

-- 3. The link triggers on the renamed table (before the view: the trigger function names the table)
-- include: db/functions/acc_rep_person.sql
-- include: db/functions/acc_fill_seller_list_links.sql

-- 2. The view, its defaults (a row added without an id or "active" gets them, as from the table) and its write trigger
create or replace view public.crm_sales_reps with (security_invoker = true) as
select r.id,
       r.source_name,
       case when u.id is null then r.label else coalesce(nullif(btrim(u.crm_rep_label), ''), u.name) end as label,
       case when u.id is null then r.active else u.active and u.sells end as active,
       r.person_id
  from public.crm_rep_names r
  left join public.board_users u on u.id = r.person_id;
alter view public.crm_sales_reps alter column id set default nextval('public.crm_sales_reps_id_seq'::regclass);
alter view public.crm_sales_reps alter column active set default true;
revoke all on public.crm_sales_reps from public, anon, authenticated;
grant all on public.crm_sales_reps to service_role;
-- include: db/functions/acc_seller_list_write.sql
drop trigger if exists crm_sales_reps_write on public.crm_sales_reps;
create trigger crm_sales_reps_write instead of insert or update or delete on public.crm_sales_reps
  for each row execute function public.acc_seller_list_write();

-- ---------------------------------------------------------------------------------------------------------------
-- 5. The line links again (5.3b2's backfill, for the lines with a seller of their own and no link yet)
update public.ops_ticket_lines l set seller_id = public.acc_person_of(l.extra->>'seller', 'seller')
 where l.seller_id is null and nullif(btrim(l.extra->>'seller'), '') is not null
   and public.acc_person_of(l.extra->>'seller', 'seller') is not null;
update public.pos_draft_lines l set seller_id = public.acc_person_of(l.seller, 'seller')
 where l.seller_id is null and nullif(btrim(l.seller), '') is not null
   and public.acc_person_of(l.seller, 'seller') is not null;

-- ---------------------------------------------------------------------------------------------------------------
-- End check (counts only; no name is printed)
do $$
declare
  v text; n integer;
begin
  -- the view: the table's five columns, in order and type; one row per stored row; the stored rows unchanged
  if (select string_agg(a.attname || ':' || format_type(a.atttypid, a.atttypmod), ',' order by a.attnum) from pg_attribute a
       where a.attrelid = 'public.crm_sales_reps'::regclass and a.attnum > 0 and not a.attisdropped)
     <> 'id:integer,source_name:text,label:text,active:boolean,person_id:uuid' then
    raise exception 'crm_sales_reps: the view does not have the five columns of the table';
  end if;
  if (select c.relkind from pg_class c where c.oid = 'public.crm_sales_reps'::regclass) <> 'v'
     or (select c.relkind from pg_class c where c.oid = 'public.crm_rep_names'::regclass) <> 'r' then
    raise exception 'crm_sales_reps is not a view over the table crm_rep_names';
  end if;
  if (select count(*) from public.crm_sales_reps) <> (select count(*) from public.crm_rep_names) then
    raise exception 'crm_sales_reps: not one row per stored row';
  end if;
  select count(*) into n from zz_b5_rows b full join public.crm_rep_names r on r.id = b.id
   where (b.id, b.source_name, b.label, b.active, b.person_id) is distinct from (r.id, r.source_name, r.label, r.active, r.person_id);
  if n > 0 then raise exception 'crm_rep_names: % row(s) are not the rows of the table before', n; end if;
  -- a row with no person shows its own label and "active"; a linked row the person's
  select count(*) into n from public.crm_sales_reps v join public.crm_rep_names r on r.id = v.id
   where (r.person_id is null and (v.label, v.active) is distinct from (r.label, r.active))
      or (r.person_id is not null and (v.label, v.active) is distinct from
            (select (public.acc_seller_label(u.id), u.active and u.sells) from public.board_users u where u.id = r.person_id));
  if n > 0 then raise exception 'crm_sales_reps: % row(s) do not show what their person or their own row says', n; end if;
  -- the resolver answers as before for every spelling of the list
  select count(*) into n from zz_b5_before b
   where b.seller_person is distinct from public.acc_person_of(b.spelling, 'seller')
      or b.task_person is distinct from public.acc_person_of(b.spelling, 'person');
  if n > 0 then raise exception 'acc_person_of: % spelling(s) read otherwise than before', n; end if;
  -- the write trigger, and the link triggers on the renamed table
  if not exists (select 1 from pg_trigger t where t.tgrelid = 'public.crm_sales_reps'::regclass and not t.tgisinternal
                    and t.tgfoid = 'public.acc_seller_list_write()'::regprocedure and t.tgtype & 64 = 64
                    and t.tgtype & (4 | 8 | 16) = (4 | 8 | 16)) then
    raise exception 'crm_sales_reps: no INSTEAD OF INSERT, UPDATE and DELETE trigger';
  end if;
  select count(*) into n from pg_trigger t
   where not t.tgisinternal and t.tgfoid = 'public.acc_fill_seller_list_links()'::regprocedure
     and t.tgrelid in ('public.crm_rep_names'::regclass, 'public.crm_rep_aliases'::regclass, 'public.board_users'::regclass);
  if n <> 4 then raise exception 'the seller list triggers: % of 4', n; end if;
  -- no function reads the old list under either name, but the resolver and its two helpers (the store's spellings,
  -- the uniqueness of a sales rep name), the link triggers and the Colibri loaders
  select count(*) into n from pg_proc p
   where p.pronamespace = 'public'::regnamespace
     and (p.prosrc like '%crm_sales_reps%' or p.prosrc like '%crm_rep_names%' or p.prosrc like '%crm_rep_aliases%')
     and p.proname not in ('acc_person_of', 'acc_rep_person', 'acc_fill_seller_list_links', 'acc_seller_list_write',
                           'acc_seller_pick', 'acc_save_person', 'ops_load_tickets', 'crm_rep_source')
     and p.proname not like 'crm\_import\_%';
  if n > 0 then raise exception '% function(s) read the old seller list', n; end if;
  -- the tasks: every owner link is the person of its name
  select count(*) into n from public.tsk_tasks t where t.owner_id is distinct from public.acc_person_of(t.owner, 'person');
  if n > 0 then raise exception 'tsk_tasks.owner_id: % row(s) are not linked to the person of their owner', n; end if;
  -- the line links
  select count(*) into n from public.ops_ticket_lines l where l.seller_id is distinct from public.acc_person_of(l.extra->>'seller', 'seller');
  if n > 0 then raise exception 'ops_ticket_lines.seller_id: % row(s) are not linked to the person of their seller', n; end if;
  select count(*) into n from public.pos_draft_lines l where l.seller_id is distinct from public.acc_person_of(l.seller, 'seller');
  if n > 0 then raise exception 'pos_draft_lines.seller_id: % row(s) are not linked to the person of their seller', n; end if;
  -- the rights: the view, the table and the step's functions service_role only; nothing open to the outside roles
  foreach v in array array['public.crm_sales_reps', 'public.crm_rep_names'] loop
    if not (has_table_privilege('service_role', v, 'select') and has_table_privilege('service_role', v, 'insert')
            and has_table_privilege('service_role', v, 'update') and has_table_privilege('service_role', v, 'delete'))
       or has_table_privilege('anon', v, 'select, insert, update, delete')
       or has_table_privilege('authenticated', v, 'select, insert, update, delete')
       or has_table_privilege('public', v, 'select, insert, update, delete') then
      raise exception '%: the rights are not service_role only', v;
    end if;
  end loop;
  if not exists (select 1 from pg_class c where c.oid = 'public.crm_sales_reps'::regclass and 'security_invoker=true' = any (c.reloptions)) then
    raise exception 'crm_sales_reps: not read with the caller''s rights';
  end if;
  foreach v in array array['public.tsk_save(text, jsonb)', 'public.acc_tasks_of(text, uuid, uuid)', 'public.acc_switch_off(text, uuid, uuid)',
                           'public.acc_rep_person(text, text)', 'public.acc_fill_seller_list_links()', 'public.acc_seller_list_write()'] loop
    if not has_function_privilege('service_role', v, 'execute') or has_function_privilege('anon', v, 'execute')
       or has_function_privilege('authenticated', v, 'execute') or has_function_privilege('public', v, 'execute') then
      raise exception '%: the rights are not service_role only', v;
    end if;
  end loop;
  select count(*) into n from public.lock_open_objects() o where o.kind <> 'default';   -- the platform's own default rights (Supabase) are not ours
  if n > 0 then raise exception '% object(s) open to the outside roles', n; end if;
end $$;

-- People, wave 5, slice 3b, step 2 (5.3b2): the till reads and writes the seller links.
-- Like every migration here, this file has no "begin" and "commit" of its own (db/dev/make_paste.sh makes the paste).
-- 5.3b goes live as five migrations in one sitting (_03b1_foundation, _03b2_till, _03b3_perf, _03b4_crm,
-- _03b5_tasks_list), each with its undo in db/rollback/; they are undone in reverse order (03b5 first, 03b1 last). This
-- step's undo is db/rollback/acc_w5_03b2_till_rollback.sql, run after the undo of 03b3 and before the undo of 03b1.
set local lock_timeout = '5s';
-- The tables the step writes are locked up front, in the order pos_post_sale takes them (the suspended sale it
-- resumes, then the ticket and its lines), so that no sale is posted or suspended between the new functions and the
-- backfill, and a post running at the same moment waits instead of deadlocking.
lock table public.pos_drafts, public.pos_draft_lines, public.ops_tickets, public.ops_ticket_lines in exclusive mode;

-- What changes for people: nothing, while the seller list and the people agree (pre-checks P1 and P2). The till
-- offers the same sellers, shows the same labels and prints the same receipts. What it stores changes:
--
-- 1. pos_post_sale: the seller (and a line's own seller) is picked with acc_seller_pick, with today's refusals
--    ('choose a seller', 'choose a seller: <label> is not a current sales rep'); the ticket stores the link
--    (ops_tickets.seller_id) and the person's name beside it, the store 'Unassigned' with no link. A line whose seller
--    is not the sale's stores its link (ops_ticket_lines.seller_id) and the name in extra.seller, as before. The CRM's
--    copy (crm_transactions.advisor) takes the same name. A label or a Colibri spelling is accepted alike, so that the
--    sales-api from before this step keeps working in the minutes before its deploy.
-- 2. pos_suspend: the same for a suspended sale and its lines (pos_drafts.seller_id, pos_draft_lines.seller_id).
--    pos_rep_source stays for older callers: a thin wrapper over acc_seller_pick that answers the name to store.
-- 3. The labels the till shows come from the link (pos_seller_label: acc_seller_label of the link; 'Shared (store)'
--    for the store's name with no link; nothing for a name that is no one): pos_drafts_list, pos_drafts_view,
--    pos_receipt_text ("Seller: ", the same text as before while the label is the same), pos_ticket_detail (a
--    seller_label beside the ticket's and each line's seller; the links stay out), pos_ticket_find and pos_ticket_list
--    (a seller_label on every row).
-- 4. pos_ticket_find and pos_ticket_list filter by the link: the seller sent (a label, or a Colibri spelling) is the
--    person acc_person_of reads, and the store's names find the tickets with no link.
-- 5. The line links filled again for the lines written since 5.3b1 by the till of before this step (a line seller in
--    extra.seller, or on a suspended line, and no link).
--
-- After it: deploy sales-api (registry/src/api/index.ts), which reads the sellers from acc_sellers and the labels
-- from the database. Safe to run twice. Undo: db/rollback/acc_w5_03b2_till_rollback.sql.

-- ---------------------------------------------------------------------------------------------------------------
-- 3. The label the till shows
-- include: db/functions/pos_seller_label.sql

-- 1, 2. The writers
-- include: db/functions/pos_rep_source.sql
-- include: db/functions/pos_post_sale.sql
-- include: db/functions/pos_suspend.sql

-- 3, 4. The readers
-- include: db/functions/pos_drafts_list.sql
-- include: db/functions/pos_drafts_view.sql
-- include: db/functions/pos_receipt_text.sql
-- include: db/functions/pos_ticket_detail.sql
-- include: db/functions/pos_ticket_find.sql
-- include: db/functions/pos_ticket_list.sql

-- ---------------------------------------------------------------------------------------------------------------
-- 5. The line links again (5.3b1's backfill, for the lines with a seller of their own and no link yet)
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
  -- every link is the person of its name: the tickets and suspended sales (the triggers) and their lines
  select count(*) into n from public.ops_tickets t where t.seller_id is distinct from public.acc_person_of(t.seller, 'seller');
  if n > 0 then raise exception 'ops_tickets.seller_id: % row(s) are not linked to the person of their seller', n; end if;
  select count(*) into n from public.pos_drafts d where d.seller_id is distinct from public.acc_person_of(d.seller, 'seller');
  if n > 0 then raise exception 'pos_drafts.seller_id: % row(s) are not linked to the person of their seller', n; end if;
  select count(*) into n from public.ops_ticket_lines l
   where l.seller_id is distinct from public.acc_person_of(l.extra->>'seller', 'seller');
  if n > 0 then raise exception 'ops_ticket_lines.seller_id: % row(s) are not linked to the person of their seller', n; end if;
  select count(*) into n from public.pos_draft_lines l where l.seller_id is distinct from public.acc_person_of(l.seller, 'seller');
  if n > 0 then raise exception 'pos_draft_lines.seller_id: % row(s) are not linked to the person of their seller', n; end if;
  -- the till no longer reads the old seller list
  select count(*) into n from pg_proc p
   where p.pronamespace = 'public'::regnamespace and p.proname like 'pos\_%' and p.prosrc like '%crm_sales_reps%';
  if n > 0 then raise exception 'the till: % function(s) still read crm_sales_reps', n; end if;
  -- the store reads as the store
  if public.pos_seller_label(null, 'Unassigned') is distinct from 'Shared (store)' then
    raise exception 'pos_seller_label: the store is not ''Shared (store)''';
  end if;
  -- the functions of the step: service_role only
  foreach v in array array['public.pos_seller_label(uuid, text)', 'public.pos_rep_source(text)', 'public.pos_post_sale(jsonb, text)',
                           'public.pos_suspend(jsonb, text)', 'public.pos_drafts_list(text)', 'public.pos_drafts_view(text, boolean)',
                           'public.pos_receipt_text(uuid, text)', 'public.pos_ticket_detail(uuid)', 'public.pos_ticket_find(jsonb, boolean)',
                           'public.pos_ticket_list(jsonb)'] loop
    if not has_function_privilege('service_role', v, 'execute') or has_function_privilege('anon', v, 'execute')
       or has_function_privilege('authenticated', v, 'execute') or has_function_privilege('public', v, 'execute') then
      raise exception '%: the rights are not service_role only', v;
    end if;
  end loop;
end $$;

-- People, wave 5, slice 3b, step 3 (5.3b3): Performance reads and writes the person links.
-- Like every migration here, this file has no "begin" and "commit" of its own (db/dev/make_paste.sh makes the paste).
-- 5.3b goes live as five migrations in one sitting (_03b1_foundation, _03b2_till, _03b3_perf, _03b4_crm,
-- _03b5_tasks_list), each with its undo in db/rollback/; they are undone in reverse order (03b5 first, 03b1 last). This
-- step's undo is db/rollback/acc_w5_03b3_perf_rollback.sql, run after the undo of 03b4 and before the undo of 03b2.
-- It goes live in the same sitting as 03b1: since 03b1 the months saved the old way carry a person link, which only
-- these readers expect.
set local lock_timeout = '5s';
-- The tables Performance writes are locked up front, so that no target, payout, correction or rule is saved between
-- the old functions and the new ones.
lock table public.perf_seller_months, public.perf_seller_rules, public.perf_ticket_marks in exclusive mode;

-- What changes for people: the sellers are the people with the Sells tick in Access (acc_sellers), tied to the
-- person and shown by label (the sales rep name, else the name), wherever their tickets were written under another
-- spelling (a Colibri spelling, or the person's name the till stores since 03b2). In production every switched-on
-- seller's label is their ticket name (pre-check P4), so the lists read the same; a former seller's months, tickets and
-- rules are shown under their label.
--
-- 1. perf_sellers: the switched-on sellers of acc_sellers; seller = label.
-- 2. perf_earlier_sellers: the former sellers (Sells, switched off) whose link is on a posted ticket of the last 24
--    months, once each, by label. A name on a ticket with no person (the store) is no longer offered.
-- 3. perf_tickets (dropped and made again: it answers one more column, seller_id after seller): whose sale it is goes
--    by the link: the correction's person, else the seller rule's, else the ticket's (ops_tickets.seller_id); seller =
--    that person's label, a name with no person as stored. Its readers (perf_period, perf_brands,
--    perf_manager_card_json, perf_incentive, perf_month) read it by column name and are unchanged or changed here.
-- 4. perf_incentive: one line per person (coalesce(person_id::text, name)), seller = label; person_id on every line
--    with a person.
-- 5. perf_month: the split and last month's split by person, under the label; on_list = the person is a switched-on
--    seller; a ticket correction's seller by label.
-- 6. perf_my: the person only (their rows by person_id, their line of the estimate by person_id).
-- 7. perf_save_month: the split is keyed by the person: a row not sent is deleted by person_id; a person's row is
--    updated by person_id, else made with the person's name. A row with no person goes as before when a split is
--    sent (refused while it holds counts or a paid amount).
-- 8. perf_save_payout: the row of acc_person_of(seller sent, 'seller'); a row with no person by its stored name.
-- 9. perf_mark_ticket: the seller sent (a label, or a Colibri spelling from an older page) is a person who sells,
--    current or former: the correction stores the link and the person's name. Else, unlinked as before: exactly a
--    name a ticket carries that is no one, or the name already on this ticket's correction.
-- 10. perf_rules / perf_rule_add: a seller rule shows its person's label, on_list follows Sells and switched on; a new
--    rule stores the person's link and name. perf_rule_remove is unchanged.
-- No Performance function reads the old seller list (crm_sales_reps, crm_rep_aliases) any more.
--
-- perf-api is unchanged and not deployed (it passes the names through). The Performance page changes one sentence
-- ("needs the Sells tick in Access") and is merged after. Safe to run twice. Undo: db/rollback/acc_w5_03b3_perf_rollback.sql.

-- ---------------------------------------------------------------------------------------------------------------
-- 1, 2. The sellers
-- include: db/functions/perf_sellers.sql
-- include: db/functions/perf_earlier_sellers.sql

-- 3. The tickets: one more column, so the function is made again (its rights with it)
drop function if exists public.perf_tickets(date, date, smallint);
-- include: db/functions/perf_tickets.sql

-- 4-6. The readers
-- include: db/functions/perf_incentive.sql
-- include: db/functions/perf_month.sql
-- include: db/functions/perf_my.sql
-- include: db/functions/perf_rules.sql

-- 7-10. The writers
-- include: db/functions/perf_save_month.sql
-- include: db/functions/perf_save_payout.sql
-- include: db/functions/perf_mark_ticket.sql
-- include: db/functions/perf_rule_add.sql

-- ---------------------------------------------------------------------------------------------------------------
-- End check (counts only; no name is printed)
do $$
declare
  v text; n integer;
begin
  -- Performance no longer reads the old seller list
  select count(*) into n from pg_proc p
   where p.pronamespace = 'public'::regnamespace and p.proname like 'perf\_%'
     and (p.prosrc like '%crm_sales_reps%' or p.prosrc like '%crm_rep_aliases%');
  if n > 0 then raise exception 'Performance: % function(s) still read the old seller list', n; end if;
  -- every month row with a name that reads as a person is linked to that person (03b1's backfill and the trigger)
  select count(*) into n from public.perf_seller_months s
   where s.person_id is null and public.acc_person_of(s.seller, 'seller') is not null;
  if n > 0 then raise exception 'perf_seller_months: % row(s) read as a person and are not linked', n; end if;
  -- the tickets answer the link
  if not exists (select 1 from pg_proc p where p.oid = 'public.perf_tickets(date, date, smallint)'::regprocedure
                    and 'seller_id' = any (p.proargnames)) then
    raise exception 'perf_tickets: no seller_id';
  end if;
  -- the functions of the step: service_role only
  foreach v in array array['public.perf_sellers()', 'public.perf_earlier_sellers(smallint)', 'public.perf_tickets(date, date, smallint)',
                           'public.perf_incentive(date, smallint)', 'public.perf_month(date, smallint)', 'public.perf_my(text, date, uuid, smallint)',
                           'public.perf_rules(text)', 'public.perf_save_month(jsonb, text)', 'public.perf_save_payout(jsonb, text)',
                           'public.perf_mark_ticket(uuid, jsonb, text)', 'public.perf_rule_add(jsonb, text)'] loop
    if not has_function_privilege('service_role', v, 'execute') or has_function_privilege('anon', v, 'execute')
       or has_function_privilege('authenticated', v, 'execute') or has_function_privilege('public', v, 'execute') then
      raise exception '%: the rights are not service_role only', v;
    end if;
  end loop;
end $$;

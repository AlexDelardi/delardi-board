-- People links (slice 5.3a, 20261229_acc_w5_03a_people_links): are the person links beside the seller and owner
-- names still what the names say? Read-only: it changes nothing and may be run on production at any time (as the
-- owner in the Supabase SQL Editor; acc_person_of is open to the owner and service_role only). One row of counts;
-- no name and no id is returned. Every count is 0 when all is well.
--   *_differ                  rows whose link is not the person acc_person_of reads from the name beside it
--                             (perf_seller_months: the split's rows, links written by perf_save_month too)
--   old_way_rows_linked       rows of a month saved the old way (no share) that carry a link: they stay unlinked
--   reps_without_person       sellers in crm_sales_reps with no person, leaving out 'Unassigned' (the store) and
--                             the switched-off rows no ticket and no client names (the import's empty 'Sales rep N')
--   reps_reading_otherwise    sellers whose source name or label reads as another person than their own
--   aliases_differ            old spellings whose person is not their seller's, or that read as another person
select
  (select count(*) from public.ops_tickets where seller_id is distinct from public.acc_person_of(seller, 'seller')) as tickets_differ,
  (select count(*) from public.pos_drafts where seller_id is distinct from public.acc_person_of(seller, 'seller')) as drafts_differ,
  (select count(*) from public.perf_seller_months where share_pct is not null and person_id is distinct from public.acc_person_of(seller, 'seller')) as split_differ,
  (select count(*) from public.perf_seller_months where share_pct is null and person_id is not null) as old_way_rows_linked,
  (select count(*) from public.perf_seller_rules where person_id is distinct from public.acc_person_of(seller, 'seller')) as rules_differ,
  (select count(*) from public.perf_ticket_marks where person_id is distinct from public.acc_person_of(seller, 'seller')) as marks_differ,
  (select count(*) from public.crm_clients where client_owner_id is distinct from public.acc_person_of(client_owner, 'seller')) as client_owner_differ,
  (select count(*) from public.crm_clients where assigned_owner_id is distinct from public.acc_person_of(assigned_owner, 'seller')) as assigned_owner_differ,
  (select count(*) from public.tsk_tasks where owner_id is distinct from public.acc_person_of(owner, 'person')) as task_owner_differ,
  (select count(*) from public.crm_sales_reps r
    where lower(btrim(r.source_name)) <> 'unassigned' and r.person_id is null
      and (r.active or exists (select 1 from public.ops_tickets t where lower(btrim(t.seller)) = lower(btrim(r.source_name)))
           or exists (select 1 from public.crm_clients c where lower(btrim(c.client_owner)) = lower(btrim(r.source_name))
                                                            or lower(btrim(c.assigned_owner)) = lower(btrim(r.source_name))))) as reps_without_person,
  (select count(*) from public.crm_sales_reps r
    where lower(btrim(r.source_name)) <> 'unassigned'
      and (public.acc_person_of(r.source_name, 'seller') is distinct from r.person_id
           or public.acc_person_of(r.label, 'seller') is distinct from r.person_id)) as reps_reading_otherwise,
  (select count(*) from public.crm_rep_aliases a left join public.crm_sales_reps r on r.source_name = a.source_name
    where a.person_id is distinct from r.person_id or public.acc_person_of(a.alias, 'seller') is distinct from a.person_id) as aliases_differ;

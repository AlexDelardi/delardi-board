-- People links (slices 5.3a and 5.3b: 20261229_acc_w5_03a_people_links, 20261230_acc_w5_03b*): are the person links
-- beside the seller and owner names still what the names say? Read-only: it changes nothing and may be run on
-- production at any time (as the owner in the Supabase SQL Editor; acc_person_of is open to the owner and service_role only). One row of counts;
-- no name and no id is returned. Every count is 0 when all is well. Written for the database after 5.3b5 (it reads
-- crm_rep_names, which 5.3b5 makes) and after 20270104_reg_01_post_refs (it reads pos_post_refs); the text for before
-- them is in git history.
--   *_differ                  rows whose link is not the person acc_person_of reads from the name beside it
--                             (perf_seller_months: every row, the months saved the old way (no share) too, linked
--                             since 5.3b1; the ticket lines: the line's own seller, extra.seller, and the suspended
--                             lines' seller: a line with no seller of its own has no link)
--   reps_without_person       sellers in the seller list (crm_rep_names, the stored rows behind the view
--                             crm_sales_reps since 5.3b5) with no person, leaving out 'Unassigned' (the store) and
--                             the switched-off rows no ticket and no client names (the import's empty 'Sales rep N')
--   reps_reading_otherwise    sellers whose source name or label reads as another person than their own
--   aliases_differ            old spellings whose person is not their seller's, or that read as another person
--   logs_unlinked             rows of the twenty-one "who did it" columns (the logs and stamps of slice 5.3c, and
--                             pos_post_refs of slice 6.4) whose name is exactly a person's name and whose link is
--                             empty. A row written by the system, an import or a helper has no person and is not
--                             counted
select
  (select count(*) from public.ops_tickets where seller_id is distinct from public.acc_person_of(seller, 'seller')) as tickets_differ,
  (select count(*) from public.pos_drafts where seller_id is distinct from public.acc_person_of(seller, 'seller')) as drafts_differ,
  (select count(*) from public.ops_ticket_lines where seller_id is distinct from public.acc_person_of(extra->>'seller', 'seller')) as ticket_lines_differ,
  (select count(*) from public.pos_draft_lines where seller_id is distinct from public.acc_person_of(seller, 'seller')) as draft_lines_differ,
  (select count(*) from public.perf_seller_months where person_id is distinct from public.acc_person_of(seller, 'seller')) as months_differ,
  (select count(*) from public.perf_seller_rules where person_id is distinct from public.acc_person_of(seller, 'seller')) as rules_differ,
  (select count(*) from public.perf_ticket_marks where person_id is distinct from public.acc_person_of(seller, 'seller')) as marks_differ,
  (select count(*) from public.crm_clients where client_owner_id is distinct from public.acc_person_of(client_owner, 'seller')) as client_owner_differ,
  (select count(*) from public.crm_clients where assigned_owner_id is distinct from public.acc_person_of(assigned_owner, 'seller')) as assigned_owner_differ,
  (select count(*) from public.tsk_tasks where owner_id is distinct from public.acc_person_of(owner, 'person')) as task_owner_differ,
  (select count(*) from public.crm_rep_names r
    where lower(btrim(r.source_name)) <> 'unassigned' and r.person_id is null
      and (r.active or exists (select 1 from public.ops_tickets t where lower(btrim(t.seller)) = lower(btrim(r.source_name)))
           or exists (select 1 from public.crm_clients c where lower(btrim(c.client_owner)) = lower(btrim(r.source_name))
                                                            or lower(btrim(c.assigned_owner)) = lower(btrim(r.source_name))))) as reps_without_person,
  (select count(*) from public.crm_rep_names r
    where lower(btrim(r.source_name)) <> 'unassigned'
      and (public.acc_person_of(r.source_name, 'seller') is distinct from r.person_id
           or public.acc_person_of(r.label, 'seller') is distinct from r.person_id)) as reps_reading_otherwise,
  (select count(*) from public.crm_rep_aliases a left join public.crm_rep_names r on r.source_name = a.source_name
    where a.person_id is distinct from r.person_id or public.acc_person_of(a.alias, 'seller') is distinct from a.person_id) as aliases_differ,
  (select sum(x.n) from (
    select count(*) n from public.crm_events t join public.board_users u on u.name = t.actor where t.actor_id is null
    union all select count(*) from public.crm_contacts t join public.board_users u on u.name = t.created_by where t.created_by_id is null
    union all select count(*) from public.crm_export_log t join public.board_users u on u.name = t.actor where t.actor_id is null
    union all select count(*) from public.crm_merge_log t join public.board_users u on u.name = t.actor where t.actor_id is null
    union all select count(*) from public.ops_piece_events t join public.board_users u on u.name = t.actor where t.actor_id is null
    union all select count(*) from public.ops_piece_changes t join public.board_users u on u.name = t.actor where t.actor_id is null
    union all select count(*) from public.ops_link_runs t join public.board_users u on u.name = t.actor where t.actor_id is null
    union all select count(*) from public.stk_train_events t join public.board_users u on u.name = t.actor where t.actor_id is null
    union all select count(*) from public.write_log t join public.board_users u on u.name = t.actor where t.actor_id is null
    union all select count(*) from public.usage_logins t join public.board_users u on u.name = t.who where t.who_id is null
    union all select count(*) from public.acc_log t join public.board_users u on u.name = t.actor where t.actor_id is null
    union all select count(*) from public.tsk_tasks t join public.board_users u on u.name = t.created_by where t.created_by_id is null
    union all select count(*) from public.tsk_log t join public.board_users u on u.name = t.actor where t.actor_id is null
    union all select count(*) from public.tsk_comments t join public.board_users u on u.name = t.author where t.author_id is null
    union all select count(*) from public.tsk_checklist t join public.board_users u on u.name = t.done_by where t.done_by_id is null
    union all select count(*) from public.perf_input_log t join public.board_users u on u.name = t.actor where t.actor_id is null
    union all select count(*) from public.pos_settings_log t join public.board_users u on u.name = t.actor where t.actor_id is null
    union all select count(*) from public.pos_drafts t join public.board_users u on u.name = t.created_by where t.created_by_id is null
    union all select count(*) from public.ops_tickets t join public.board_users u on u.name = t.entered_by where t.entered_by_id is null
    union all select count(*) from public.ops_tickets t join public.board_users u on u.name = t.voided_by where t.voided_by_id is null
    union all select count(*) from public.pos_post_refs t join public.board_users u on u.name = t.actor where t.actor_id is null
    union all select count(*) from public.cat_fold_log t join public.board_users u on u.name = t.actor where t.actor_id is null) x) as logs_unlinked;

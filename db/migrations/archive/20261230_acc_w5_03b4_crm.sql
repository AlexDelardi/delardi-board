-- People, wave 5, slice 3b, step 4 (5.3b4): the CRM reads and writes the person links.
-- Like every migration here, this file has no "begin" and "commit" of its own (db/dev/make_paste.sh makes the paste).
-- 5.3b goes live as five migrations in one sitting (_03b1_foundation, _03b2_till, _03b3_perf, _03b4_crm,
-- _03b5_tasks_list), each with its undo in db/rollback/; they are undone in reverse order (03b5 first, 03b1 last). This
-- step's undo is db/rollback/acc_w5_03b4_crm_rollback.sql, run after the undo of 03b5 and before the undo of 03b3.
set local lock_timeout = '5s';
-- The client records are locked up front. Every CRM writer takes them before it reads the sales views: an owner
-- assignment, a client added by hand and a merge write crm_clients first (crm_open_record, then the update) and read
-- crm_sale_facts after (a merge's recount); the till's recount (crm_recompute_purchases) is an update of crm_clients
-- that reads crm_client_totals_next. So with crm_clients held first (exclusive: the screens still read it), no owner is
-- written between the old functions and the new ones, and no writer that waits here holds a view this step replaces.
-- The views themselves are taken by "create or replace" (each for a moment, while the screens' reads finish).
lock table public.crm_clients in exclusive mode;

-- What changes for people: the CRM shows and picks owners and sales people through the person links (Access's Sells
-- tick, acc_sellers), by label. In production every seller is linked and every label is the old list's (pre-checks
-- P1-P4), so the lists, the owners and the figures read the same; "Sales people seen" counts one person once under
-- two spellings (pre-check P7: no client changes today).
--
-- 1. crm_sale_facts: one more column at the end, advisor_id, the seller's person: for a ticket line that names its
--    own seller (extra.seller, the advisor column's own test), the line's link (ops_ticket_lines.seller_id; empty for
--    the store, so a store line on a named seller's ticket is not credited to that seller); else the ticket's link
--    (ops_tickets.seller_id). For a line of history, the person its name reads as (acc_person_of(advisor, 'seller')).
-- 2. crm_client_totals_next: advisors_seen counts people, not spellings: distinct coalesce(advisor_id, the name
--    lower-cased and trimmed). crm_recompute_purchases stores what that view counts (its text is unchanged); the
--    clients whose stored count changes are counted again here, as a system recount (no "last changed" date moves).
-- 3. crm_queue: owner_label from the person (the effective owner's link: the person's label as acc_seller_label gives
--    it, 'Shared (store)' for the store's name with no link, nothing for a name that is no one; written out in the view,
--    so that it depends on no function of 03b1 or 03b2); three columns at the end: owner_id (the
--    assigned owner's link when there is an assigned owner, else the Colibri owner's: an owner assigned to the store
--    has no link even over a named Colibri owner), owner_kind ('named': a switched-on seller; 'store': no owner, or the
--    store; 'left': anyone else) and historic_owner_label (the Colibri owner's label, as owner_label).
-- 4. crm_assign_owner and crm_client_add pick the owner with acc_seller_pick (a label, or a Colibri spelling, as the
--    crm-api of before this step sends; the same sentence as before when refused) and store the person's name and
--    link ('Unassigned' with no link for the store); the history shows labels.
-- 5. crm_cockpit: the seller sent (a label; or the store) is a person (or the store), and the clients are the ones
--    crm_queue gives that owner. crm_insights reads the owner from crm_queue (owner_label, owner_kind; the store is
--    still called 'shared' in its answer). crm_attention_ids: "shared, active" is owner_kind <> 'named'.
-- 6. crm_merge carries the person links with the owner names; cat_model_buyers names the seller by the label of the
--    line's person, else the name as stored. crm_export_rows is not changed: it still gives the owner's stored name, so
--    the crm-api of before this step (v15) labels it from the old list during the deploy minutes; v16 puts crm_queue's
--    owner_label in its place (same columns and the same file as v15 gives while every seller is linked).
--
-- A record with no owner name at all (client_owner and assigned_owner both empty) now counts as the store: it is in
-- the owner_status=unassigned filter (owner_kind 'store') and in the store's cockpit; before, only 'Unassigned' was.
-- Production on 19 Dec 2026: 0 such clients, so no list changes today.
-- No CRM function but the Colibri loaders (crm_import_*, crm_rep_source, crm_owner_cleanup_*) reads the old seller
-- list (crm_sales_reps, crm_rep_aliases) any more; ops_sale_lines, crm_lines, crm_lines_next, crm_lines_copy,
-- crm_client_now and ops_sales_compare* are not changed (the 5.2b comparison).
--
-- After it: deploy crm-api (v16) and crm-cockpit, which read the sellers from acc_sellers and acc_seller_names. Until
-- they are deployed the old services keep working (they send Colibri spellings and labels, which the writers accept).
-- Safe to run twice. Undo: db/rollback/acc_w5_03b4_crm_rollback.sql.

-- ---------------------------------------------------------------------------------------------------------------
-- 1. The sale's seller, as a person (one column at the end; the views that read crm_sale_facts keep theirs)
CREATE OR REPLACE VIEW public.crm_sale_facts WITH (security_invoker='true') AS
 SELECT l.purchase_no AS id,
    cm.client_now AS client_id,
    k.sold_at,
    COALESCE(
        CASE
            WHEN ((COALESCE(btrim(m.brand), ''::text) = ''::text) OR (lower(btrim(m.brand)) = 'unassigned'::text)) THEN NULL::text
            WHEN (m.brand = COALESCE(t.brand, l.brand_raw)) THEN m.brand
            ELSE public.crm_brand_canon(m.brand)
        END, t.brand, l.brand_raw) AS brand,
    public.crm_category_word(m.retail_category, t.category, m.category) AS category,
        CASE
            WHEN (t.id IS NOT NULL) THEN t.item
            ELSE l.item_name
        END AS item,
        CASE
            WHEN (l.kind = 'refund'::text) THEN (- l.qty)
            ELSE l.qty
        END AS qty,
    (
        CASE
            WHEN (l.kind = 'refund'::text) THEN (- l.price_current)
            ELSE l.price_current
        END)::numeric(14,0) AS gross_uzs,
    l.discount_pct,
    (
        CASE
            WHEN (l.kind = 'refund'::text) THEN (- l.net)
            ELSE l.net
        END)::numeric(14,0) AS net_uzs,
    COALESCE(NULLIF(btrim((l.extra ->> 'seller'::text)), ''::text), k.seller) AS advisor,
        CASE
            WHEN (t.id IS NOT NULL) THEN t.article
            ELSE l.article
        END AS article,
    t.import_batch,
    COALESCE(l.model_id, t.cat_model_id) AS cat_model_id,
    l.line_id AS ticket_line_id,
        CASE
            WHEN (t.id IS NOT NULL) THEN t.brand
            ELSE l.brand_raw
        END AS brand_stored,
    k.ticket_id,
    k.ticket_no,
    'ticket'::text AS origin,
    k.client_id AS client_on_ticket,
    m.retail_category AS category_catalogue,
    l.item_name AS item_ticket,
    l.article AS article_ticket,
    l.variant_id AS variant_ticket,
    COALESCE(l.variant_id,
        CASE
            WHEN (t.cat_model_id = COALESCE(l.model_id, t.cat_model_id)) THEN t.cat_variant_id
            ELSE NULL::text
        END) AS variant_known,
        CASE
            WHEN (NULLIF(btrim((l.extra ->> 'seller'::text)), ''::text) IS NOT NULL) THEN l.seller_id
            ELSE k.seller_id
        END AS advisor_id
   FROM ((((public.crm_client_now cm
     JOIN public.ops_tickets k ON ((k.client_id = cm.client_id)))
     JOIN public.ops_ticket_lines l ON ((l.ticket_id = k.ticket_id)))
     LEFT JOIN public.crm_transactions t ON ((t.ticket_line_id = l.line_id)))
     LEFT JOIN public.cat_models m ON ((m.model_id = COALESCE(l.model_id, t.cat_model_id))))
  WHERE ((k.status = 'posted'::text) AND (k.source <> 'training'::text))
UNION ALL
 SELECT t.id,
    cm.client_now AS client_id,
    t.sold_at,
    COALESCE(
        CASE
            WHEN ((COALESCE(btrim(m.brand), ''::text) = ''::text) OR (lower(btrim(m.brand)) = 'unassigned'::text)) THEN NULL::text
            WHEN (m.brand = t.brand) THEN t.brand
            ELSE public.crm_brand_canon(m.brand)
        END, t.brand) AS brand,
    public.crm_category_word(m.retail_category, t.category, m.category) AS category,
    t.item,
    t.qty,
    t.gross_uzs,
    t.discount_pct,
    t.net_uzs,
    t.advisor,
    t.article,
    t.import_batch,
    t.cat_model_id,
    t.ticket_line_id,
    t.brand AS brand_stored,
    NULL::uuid AS ticket_id,
    NULL::text AS ticket_no,
        CASE
            WHEN (t.sold_at < '2023-01-01'::date) THEN 'history'::text
            ELSE 'unlinked'::text
        END AS origin,
    NULL::text AS client_on_ticket,
    m.retail_category AS category_catalogue,
    NULL::text AS item_ticket,
    NULL::text AS article_ticket,
    NULL::text AS variant_ticket,
    t.cat_variant_id AS variant_known,
    public.acc_person_of(t.advisor, 'seller'::text) AS advisor_id
   FROM ((public.crm_client_now cm
     JOIN public.crm_transactions t ON ((t.client_id = cm.client_id)))
     LEFT JOIN public.cat_models m ON ((m.model_id = t.cat_model_id)))
  WHERE (t.ticket_line_id IS NULL)
UNION ALL
 SELECT t.id,
    NULL::text AS client_id,
    t.sold_at,
    COALESCE(
        CASE
            WHEN ((COALESCE(btrim(m.brand), ''::text) = ''::text) OR (lower(btrim(m.brand)) = 'unassigned'::text)) THEN NULL::text
            WHEN (m.brand = t.brand) THEN t.brand
            ELSE public.crm_brand_canon(m.brand)
        END, t.brand) AS brand,
    public.crm_category_word(m.retail_category, t.category, m.category) AS category,
    t.item,
    t.qty,
    t.gross_uzs,
    t.discount_pct,
    t.net_uzs,
    t.advisor,
    t.article,
    t.import_batch,
    t.cat_model_id,
    t.ticket_line_id,
    t.brand AS brand_stored,
    NULL::uuid AS ticket_id,
    NULL::text AS ticket_no,
        CASE
            WHEN (t.sold_at < '2023-01-01'::date) THEN 'history'::text
            ELSE 'unlinked'::text
        END AS origin,
    NULL::text AS client_on_ticket,
    m.retail_category AS category_catalogue,
    NULL::text AS item_ticket,
    NULL::text AS article_ticket,
    NULL::text AS variant_ticket,
    t.cat_variant_id AS variant_known,
    public.acc_person_of(t.advisor, 'seller'::text) AS advisor_id
   FROM (public.crm_transactions t
     LEFT JOIN public.cat_models m ON ((m.model_id = t.cat_model_id)))
  WHERE ((t.ticket_line_id IS NULL) AND (t.client_id IS NULL));
revoke all on public.crm_sale_facts from public, anon, authenticated;
grant all on public.crm_sale_facts to service_role;

-- 2. Sales people seen: people, not spellings
CREATE OR REPLACE VIEW public.crm_client_totals_next WITH (security_invoker='true') AS
 SELECT client_id,
    sum(net_uzs) AS lifetime_spend_uzs,
    (NULLIF(count(DISTINCT sold_at), 0))::integer AS purchase_occasions,
    (sum(qty))::integer AS items_bought,
    min(sold_at) AS first_purchase_at,
    max(sold_at) AS last_purchase_at,
    (NULLIF(count(DISTINCT COALESCE((advisor_id)::text, lower(btrim(advisor)))), 0))::integer AS advisors_seen,
    (count(*))::integer AS lines,
    (count(*) FILTER (WHERE (origin <> 'ticket'::text)))::integer AS history_lines,
    sum(net_uzs) FILTER (WHERE (origin <> 'ticket'::text)) AS history_net_uzs
   FROM public.crm_sale_facts n
  GROUP BY client_id;
revoke all on public.crm_client_totals_next from public, anon, authenticated;
grant all on public.crm_client_totals_next to service_role;

-- ---------------------------------------------------------------------------------------------------------------
-- 3. The owner, from the person (owner_label in place; three columns at the end)
CREATE OR REPLACE VIEW public.crm_queue WITH (security_invoker='true') AS
 SELECT v.client_id,
    v.record_type,
    v.record_state,
    v.in_colibri,
    v.in_marketing,
    v.abc_class,
    v.rfm_segment,
    v.lifecycle_status,
    v.client_owner,
    v.lifetime_spend_uzs,
    v.last_purchase_at,
    v.conflict_fields,
    v.gap_fields,
    v.settled_fields,
    v.queue_class,
    v.reviewed_by,
    v.reviewed_at,
    v.review_notes,
    v.updated_at,
    v.related_party,
    v.historic_owner,
    v.review_status,
    v.display_name,
    v.name_search,
    v.do_not_contact,
    v.merged_into,
    v.state_reason,
    v.first_purchase_at,
    v.purchase_occasions,
    v.brands_bought,
    v.birth_month,
    v.in_telegram,
    v.last_contact_on,
    v.last_contact_by,
    v.last_contact_channel,
    v.review_rank,
    v.lifecycle_rank,
    v.owner_label,
    v.added_by_hand,
    v.how_met,
    (EXTRACT(day FROM COALESCE(k.dob_confirmed, k.dob_colibri, k.dob_marketing)))::integer AS birth_day_any,
    (EXTRACT(month FROM COALESCE(k.dob_confirmed, k.dob_colibri, k.dob_marketing)))::integer AS birth_month_any,
    (k.dob_confirmed IS NOT NULL) AS birth_confirmed,
        CASE
            WHEN (k.assigned_owner IS NOT NULL) THEN k.assigned_owner_id
            ELSE k.client_owner_id
        END AS owner_id,
        CASE
            WHEN ((
            CASE
                WHEN (k.assigned_owner IS NOT NULL) THEN k.assigned_owner_id
                ELSE k.client_owner_id
            END) IS NOT NULL) THEN
            CASE
                WHEN (EXISTS ( SELECT 1
                   FROM public.board_users u
                  WHERE ((u.id =
                        CASE
                            WHEN (k.assigned_owner IS NOT NULL) THEN k.assigned_owner_id
                            ELSE k.client_owner_id
                        END) AND u.active AND u.sells))) THEN 'named'::text
                ELSE 'left'::text
            END
            WHEN (lower(btrim(COALESCE(v.client_owner, ''::text))) = ANY (ARRAY[''::text, 'unassigned'::text, 'shared (store)'::text])) THEN 'store'::text
            ELSE 'left'::text
        END AS owner_kind,
    COALESCE(( SELECT COALESCE(NULLIF(btrim(u.crm_rep_label), ''::text), u.name) AS label
           FROM public.board_users u
          WHERE (u.id = k.client_owner_id)),
        CASE
            WHEN ((k.client_owner_id IS NULL) AND (lower(btrim(k.client_owner)) = ANY (ARRAY['unassigned'::text, 'shared (store)'::text]))) THEN 'Shared (store)'::text
            ELSE NULL::text
        END) AS historic_owner_label
   FROM (( SELECT q.client_id,
            q.record_type,
            q.record_state,
            q.in_colibri,
            q.in_marketing,
            q.abc_class,
            q.rfm_segment,
            q.lifecycle_status,
            q.client_owner,
            q.lifetime_spend_uzs,
            q.last_purchase_at,
            q.conflict_fields,
            q.gap_fields,
            q.settled_fields,
            q.queue_class,
            q.reviewed_by,
            q.reviewed_at,
            q.review_notes,
            q.updated_at,
            q.related_party,
            q.historic_owner,
            q.review_status,
            q.display_name,
            q.name_search,
            q.do_not_contact,
            q.merged_into,
            q.state_reason,
            q.first_purchase_at,
            q.purchase_occasions,
            q.brands_bought,
            q.birth_month,
            q.in_telegram,
            q.last_contact_on,
            q.last_contact_by,
            q.last_contact_channel,
            q.review_rank,
            q.lifecycle_rank,
            q.owner_label,
            c.added_by_hand,
            c.how_met
           FROM (( SELECT c_1.client_id,
                    c_1.record_type,
                    c_1.record_state,
                    c_1.in_colibri,
                    c_1.in_marketing,
                    c_1.abc_class,
                    c_1.rfm_segment,
                    c_1.lifecycle_status,
                    COALESCE(c_1.assigned_owner, c_1.client_owner) AS client_owner,
                    c_1.lifetime_spend_uzs,
                    c_1.last_purchase_at,
                    n.conflict_fields,
                    n.gap_fields,
                    n.settled_fields,
                        CASE
                            WHEN (n.conflict_fields > 0) THEN 'conflict'::text
                            WHEN (n.gap_fields > 0) THEN 'gap'::text
                            ELSE 'clean'::text
                        END AS queue_class,
                    c_1.reviewed_by,
                    c_1.reviewed_at,
                    c_1.review_notes,
                    c_1.updated_at,
                    c_1.related_party,
                    c_1.client_owner AS historic_owner,
                    s.rs AS review_status,
                    COALESCE(public.crm_blank(c_1.name_confirmed), public.crm_blank(c_1.name_colibri), public.crm_blank(c_1.name_marketing), public.crm_blank(c_1.name_telegram)) AS display_name,
                    translate(lower(concat_ws(' '::text, c_1.name_confirmed, c_1.name_colibri, c_1.name_marketing, c_1.name_telegram)), 'ё'::text, 'е'::text) AS name_search,
                    c_1.do_not_contact,
                    c_1.merged_into,
                    c_1.state_reason,
                    c_1.first_purchase_at,
                    c_1.purchase_occasions,
                    ( SELECT (count(DISTINCT t.brand))::integer AS count
                           FROM public.crm_sale_facts t
                          WHERE ((t.client_id = c_1.client_id) AND (t.brand IS NOT NULL) AND (t.brand <> 'Unassigned'::text))) AS brands_bought,
                    (EXTRACT(month FROM c_1.dob_confirmed))::integer AS birth_month,
                    c_1.in_telegram,
                    lc.contacted_on AS last_contact_on,
                    lc.by_name AS last_contact_by,
                    lc.channel AS last_contact_channel,
                        CASE s.rs
                            WHEN 'decision'::text THEN 1
                            WHEN 'confirm'::text THEN 2
                            WHEN 'set_aside'::text THEN 3
                            WHEN 'lead'::text THEN 4
                            WHEN 'clean'::text THEN 5
                            WHEN 'checked'::text THEN 6
                            WHEN 'merged'::text THEN 7
                            WHEN 'deleted'::text THEN 8
                            ELSE 9
                        END AS review_rank,
                        CASE c_1.lifecycle_status
                            WHEN 'Active'::text THEN 1
                            WHEN 'At risk'::text THEN 2
                            WHEN 'Lapsed'::text THEN 3
                            WHEN 'Dormant'::text THEN 4
                            ELSE 5
                        END AS lifecycle_rank,
                    COALESCE(( SELECT COALESCE(NULLIF(btrim(u.crm_rep_label), ''::text), u.name) AS label
                           FROM public.board_users u
                          WHERE (u.id =
                                CASE
                                    WHEN (c_1.assigned_owner IS NOT NULL) THEN c_1.assigned_owner_id
                                    ELSE c_1.client_owner_id
                                END)),
                        CASE
                            WHEN ((
                            CASE
                                WHEN (c_1.assigned_owner IS NOT NULL) THEN c_1.assigned_owner_id
                                ELSE c_1.client_owner_id
                            END IS NULL) AND (lower(btrim(COALESCE(c_1.assigned_owner, c_1.client_owner))) = ANY (ARRAY['unassigned'::text, 'shared (store)'::text]))) THEN 'Shared (store)'::text
                            ELSE NULL::text
                        END) AS owner_label
                   FROM (((public.crm_clients c_1
                     CROSS JOIN LATERAL ( SELECT (count(*) FILTER (WHERE ((v_1.f)::text = 'conflict'::text)))::integer AS conflict_fields,
                            (count(*) FILTER (WHERE ((v_1.f)::text = 'gap'::text)))::integer AS gap_fields,
                            (count(*) FILTER (WHERE ((v_1.f)::text = ANY (ARRAY['agreed'::text, 'client'::text, 'delardi'::text, 'manual'::text, 'rule'::text]))))::integer AS settled_fields
                           FROM ( VALUES (c_1.name_flag), (c_1.phone_flag), (c_1.gender_flag), (c_1.dob_flag)) v_1(f)) n)
                     CROSS JOIN LATERAL ( SELECT
                                CASE c_1.record_state
                                    WHEN 'merged'::text THEN 'merged'::text
                                    WHEN 'deleted'::text THEN 'deleted'::text
                                    WHEN 'to_delete'::text THEN 'deleted'::text
                                    WHEN 'parked'::text THEN 'set_aside'::text
                                    WHEN 'confirmed'::text THEN 'checked'::text
                                    ELSE
                                    CASE
WHEN ((c_1.record_type = 'prospect'::text) AND c_1.in_telegram AND (NOT c_1.in_colibri) AND (NOT c_1.in_marketing)) THEN 'lead'::text
WHEN (n.conflict_fields > 0) THEN 'decision'::text
WHEN (n.gap_fields > 0) THEN 'confirm'::text
ELSE 'clean'::text
                                    END
                                END AS rs) s)
                     LEFT JOIN LATERAL ( SELECT x.contacted_on,
                            x.by_name,
                            x.channel
                           FROM public.crm_contacts x
                          WHERE (x.client_id = c_1.client_id)
                          ORDER BY x.contacted_on DESC, x.id DESC
                         LIMIT 1) lc ON (true))) q
             JOIN public.crm_clients c ON ((c.client_id = q.client_id)))) v
     JOIN public.crm_clients k ON ((k.client_id = v.client_id)));
revoke all on public.crm_queue from public, anon, authenticated;
grant all on public.crm_queue to service_role;

-- ---------------------------------------------------------------------------------------------------------------
-- 4. The writers
-- include: db/functions/crm_assign_owner.sql
-- include: db/functions/crm_client_add.sql
-- include: db/functions/crm_merge.sql

-- 5, 6. The readers
-- include: db/functions/crm_cockpit.sql
-- include: db/functions/crm_insights.sql
-- include: db/functions/crm_attention_ids.sql
-- include: db/functions/cat_model_buyers.sql

-- ---------------------------------------------------------------------------------------------------------------
-- 2. The stored count of sales people seen, for the clients whose count changes (a system recount: no "last changed"
--    date moves)
select set_config('crm.system_recompute', 'on', true);
select public.crm_recompute_purchases(coalesce(array_agg(c.client_id), '{}'))
  from public.crm_clients c
  left join public.crm_client_totals_next t on t.client_id = c.client_id
 where c.advisors_seen is distinct from t.advisors_seen;
select set_config('crm.system_recompute', 'off', true);

-- ---------------------------------------------------------------------------------------------------------------
-- End check (counts only; no name is printed)
do $$
declare
  v text; n integer;
begin
  -- the CRM no longer reads the old seller list, but for the Colibri loaders
  select count(*) into n from pg_proc p
   where p.pronamespace = 'public'::regnamespace
     and (p.proname like 'crm\_%' or p.proname = 'cat_model_buyers')
     and p.proname not like 'crm\_import\_%' and p.proname not like 'crm\_owner\_cleanup\_%' and p.proname <> 'crm_rep_source'
     and (p.prosrc like '%crm_sales_reps%' or p.prosrc like '%crm_rep_aliases%');
  if n > 0 then raise exception 'CRM: % function(s) still read the old seller list', n; end if;
  if exists (select 1 from pg_views w where w.schemaname = 'public' and w.viewname in ('crm_queue', 'crm_sale_facts', 'crm_client_totals_next')
                and (w.definition like '%crm_sales_reps%' or w.definition like '%crm_rep_aliases%')) then
    raise exception 'CRM: a view still reads the old seller list';
  end if;
  -- the new columns, at the end
  if (select array_agg(a.attname::text order by a.attnum desc) from (select * from pg_attribute where attrelid = 'public.crm_queue'::regclass
        and attnum > 0 and not attisdropped order by attnum desc limit 3) a) <> array['historic_owner_label', 'owner_kind', 'owner_id'] then
    raise exception 'crm_queue: the three owner columns are not at the end';
  end if;
  if (select a.attname from pg_attribute a where a.attrelid = 'public.crm_sale_facts'::regclass and a.attnum > 0 and not a.attisdropped
       order by a.attnum desc limit 1) <> 'advisor_id' then
    raise exception 'crm_sale_facts: advisor_id is not the last column';
  end if;
  -- every client has an owner kind
  select count(*) into n from public.crm_queue q where q.owner_kind is null or q.owner_kind not in ('named', 'store', 'left');
  if n > 0 then raise exception 'crm_queue: % row(s) without an owner kind', n; end if;
  -- the stored count of sales people seen is the view's
  select count(*) into n from public.crm_clients c left join public.crm_client_totals_next t on t.client_id = c.client_id
   where c.advisors_seen is distinct from t.advisors_seen;
  if n > 0 then raise exception 'crm_clients: % client(s) with another count of sales people seen', n; end if;
  -- the views: read with the caller's rights, service_role only
  foreach v in array array['public.crm_queue', 'public.crm_sale_facts', 'public.crm_client_totals_next'] loop
    if not has_table_privilege('service_role', v, 'select') or has_table_privilege('anon', v, 'select')
       or has_table_privilege('authenticated', v, 'select') or has_table_privilege('public', v, 'select') then
      raise exception '%: the rights are not service_role only', v;
    end if;
    if not exists (select 1 from pg_class c where c.oid = v::regclass and 'security_invoker=true' = any (c.reloptions)) then
      raise exception '%: not read with the caller''s rights', v;
    end if;
  end loop;
  -- the functions of the step: service_role only
  foreach v in array array['public.crm_assign_owner(text, text, text, text)', 'public.crm_client_add(jsonb, text)',
                           'public.crm_merge(text, text, text, text)', 'public.crm_cockpit(text, date, integer)',
                           'public.crm_insights(boolean)', 'public.crm_attention_ids(text)',
                           'public.cat_model_buyers(text)'] loop
    if not has_function_privilege('service_role', v, 'execute') or has_function_privilege('anon', v, 'execute')
       or has_function_privilege('authenticated', v, 'execute') or has_function_privilege('public', v, 'execute') then
      raise exception '%: the rights are not service_role only', v;
    end if;
  end loop;
end $$;

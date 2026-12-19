-- Rollback of 20261230_acc_w5_03b4_crm: back to after wave 5, slice 5.3b step 3 (03b3). One transaction. Then
-- notify pgrst, 'reload schema';
-- ORDER: 5.3b is undone in reverse: the rollback of 03b5 first, then this one, then
-- db/rollback/acc_w5_03b3_perf_rollback.sql, db/rollback/acc_w5_03b2_till_rollback.sql and
-- db/rollback/acc_w5_03b1_foundation_rollback.sql (and only then, if 5.3a is to go too, the 5.3a rollback).
-- Deploy crm-api v15 and the crm-cockpit of before this step after it (crm/src/api/index.ts and
-- crm/src/api-cockpit/index.ts at commit 3ad4626): the v16 service reads crm_queue's owner columns, which go.
--   * The eight functions go back to their texts after 03b3 (copied below from db/functions/ at commit 3ad4626), with
--     their rights: crm_assign_owner, crm_client_add, crm_merge, crm_cockpit, crm_insights, crm_attention_ids,
--     crm_export_rows, cat_model_buyers.
--   * The views go back to their texts after 03b3 (db/schema.sql at commit 3ad4626): crm_queue loses owner_id,
--     owner_kind and historic_owner_label and reads owner_label from the old seller list again; crm_sale_facts loses
--     advisor_id; crm_client_totals_next counts spellings again. A view cannot lose a column in place, so crm_queue and
--     crm_sale_facts are dropped and made again, and with crm_sale_facts the views built on it: crm_client_totals_next,
--     crm_lines_next and crm_lines, made again with their texts unchanged (same columns, option and rights).
--   * The stored count of sales people seen is counted again for the clients whose count changes back (a system
--     recount: no "last changed" date moves).
--   * Kept: the owner names and links the new functions wrote. An owner picked since 03b4 is stored under the person's
--     name, which for every switched-on seller is the seller list's source name (pre-check P4): the old functions read
--     it as before. A record added by hand keeps the owner's label in its history line (the old function wrote the
--     source name there: the same text while P4 holds).
-- Safe to run twice.
begin;
set local lock_timeout = '5s';
-- the client records first, as the migration takes them (every CRM writer takes them before the sales views)
lock table public.crm_clients in exclusive mode;

-- ---------------------------------------------------------------------------------------------------------------
-- The views, as they were after 03b3 (db/schema.sql at commit 3ad4626): the readers of crm_sale_facts go first
drop view if exists public.crm_queue;
drop view if exists public.crm_lines;
drop view if exists public.crm_lines_next;
drop view if exists public.crm_client_totals_next;
drop view if exists public.crm_sale_facts;

CREATE VIEW public.crm_sale_facts WITH (security_invoker='true') AS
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
        END) AS variant_known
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
    t.cat_variant_id AS variant_known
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
    t.cat_variant_id AS variant_known
   FROM (public.crm_transactions t
     LEFT JOIN public.cat_models m ON ((m.model_id = t.cat_model_id)))
  WHERE ((t.ticket_line_id IS NULL) AND (t.client_id IS NULL));
revoke all on public.crm_sale_facts from public, anon, authenticated;
grant all on public.crm_sale_facts to service_role;

CREATE VIEW public.crm_client_totals_next WITH (security_invoker='true') AS
 SELECT client_id,
    sum(net_uzs) AS lifetime_spend_uzs,
    (NULLIF(count(DISTINCT sold_at), 0))::integer AS purchase_occasions,
    (sum(qty))::integer AS items_bought,
    min(sold_at) AS first_purchase_at,
    max(sold_at) AS last_purchase_at,
    (NULLIF(count(DISTINCT advisor), 0))::integer AS advisors_seen,
    (count(*))::integer AS lines,
    (count(*) FILTER (WHERE (origin <> 'ticket'::text)))::integer AS history_lines,
    sum(net_uzs) FILTER (WHERE (origin <> 'ticket'::text)) AS history_net_uzs
   FROM public.crm_sale_facts n
  GROUP BY client_id;
revoke all on public.crm_client_totals_next from public, anon, authenticated;
grant all on public.crm_client_totals_next to service_role;

CREATE VIEW public.crm_lines_next WITH (security_invoker='true') AS
 SELECT f.id,
    f.client_id,
    f.sold_at,
    f.brand,
    f.category,
    f.item,
    f.qty,
    f.gross_uzs,
    f.discount_pct,
    f.net_uzs,
    f.advisor,
    f.article,
    f.import_batch,
    f.cat_model_id,
    d.variant_id AS cat_variant_id,
    d.name_ru AS cat_name_ru,
    d.name_en AS cat_name_en,
    d.thumb_url AS cat_thumb_url,
    f.ticket_line_id,
    f.brand_stored,
    f.ticket_id,
    f.ticket_no,
    f.origin,
    f.client_on_ticket,
    f.category_catalogue,
    f.item_ticket,
    f.article_ticket,
    f.variant_ticket
   FROM ((public.crm_sale_facts f
     LEFT JOIN LATERAL ( SELECT COALESCE(f.variant_known, ( SELECT x.variant_id
                   FROM public.cat_match_article(f.article) x(model_id, variant_id)
                  WHERE ((f.cat_model_id IS NOT NULL) AND (x.model_id = f.cat_model_id)))) AS v) a ON (true))
     LEFT JOIN LATERAL public.cat_txn_display(f.cat_model_id, a.v, f.item) d(variant_id, name_ru, name_en, thumb_url) ON (true));
revoke all on public.crm_lines_next from public, anon, authenticated;
grant all on public.crm_lines_next to service_role;

CREATE VIEW public.crm_lines WITH (security_invoker='true') AS
 SELECT id,
    client_id,
    sold_at,
    brand,
    category,
    item,
    qty,
    gross_uzs,
    discount_pct,
    net_uzs,
    advisor,
    article,
    import_batch,
    cat_model_id,
    cat_variant_id,
    cat_name_ru,
    cat_name_en,
    cat_thumb_url,
    ticket_line_id,
    brand_stored,
    ticket_id,
    ticket_no
   FROM public.crm_lines_next;
revoke all on public.crm_lines from public, anon, authenticated;
grant all on public.crm_lines to service_role;

CREATE VIEW public.crm_queue WITH (security_invoker='true') AS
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
    (k.dob_confirmed IS NOT NULL) AS birth_confirmed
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
                    ( SELECT r.label
                           FROM public.crm_sales_reps r
                          WHERE (r.source_name = COALESCE(c_1.assigned_owner, c_1.client_owner))
                         LIMIT 1) AS owner_label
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
-- The eight functions, as they were after 03b3 (db/functions/ at commit 3ad4626)
CREATE OR REPLACE FUNCTION public.crm_assign_owner(p_id text, p_owner text, p_reason text, p_actor text)
 RETURNS void
 LANGUAGE plpgsql
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare r crm_clients%rowtype; v_old text; v_old_label text; v_new_label text; v_reason text := crm_blank(p_reason);
begin
  r := crm_open_record(p_id);
  select label into v_new_label from crm_sales_reps where source_name = p_owner and active;
  if v_new_label is null then perform crm_fail('Choose a current sales rep or the shared list.'); end if;
  v_old := coalesce(r.assigned_owner, r.client_owner);
  if v_old = p_owner then perform crm_fail('That is already the owner.'); end if;
  if v_reason is not null and char_length(v_reason) > 300 then perform crm_fail('Keep the reason under 300 characters.'); end if;
  select label into v_old_label from crm_sales_reps where source_name = v_old;
  update crm_clients set assigned_owner = p_owner, assigned_by = p_actor, assigned_at = now(),
    assignment_reason = 'manual' || coalesce(': ' || v_reason, '')
  where client_id = p_id;
  insert into crm_events (client_id, actor, action, field, old_value, new_value, note)
  values (p_id, p_actor, 'owner_assigned', 'owner', coalesce(v_old_label, case when v_old is null then null else 'Former owner' end),
          v_new_label, coalesce(v_reason, 'Reassigned by hand.'));
end $function$;
revoke execute on function public.crm_assign_owner(text, text, text, text) from public, anon, authenticated;
grant execute on function public.crm_assign_owner(text, text, text, text) to service_role;

CREATE OR REPLACE FUNCTION public.crm_client_add(p jsonb, p_actor text)
 RETURNS text
 LANGUAGE plpgsql
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare
  v_name text := crm_blank(p->>'name');
  v_phone text := crm_blank(p->>'phone');
  v_norm text;
  v_gender text := crm_blank(p->>'gender');
  v_dob date;
  v_owner text := crm_blank(p->>'owner');
  v_src text;
  v_how text := crm_blank(p->>'how_met');
  v_note text := crm_blank(p->>'note');
  v_force boolean := coalesce((p->>'force')::boolean, false);
  v_id text;
  v_dups text[];
begin
  if v_name is null or char_length(v_name) < 3 then perform crm_fail('Write the client''s name.'); end if;
  if char_length(v_name) > 120 then perform crm_fail('Keep the name under 120 characters.'); end if;
  if v_gender is not null and v_gender not in ('M', 'F') then perform crm_fail('Gender must be M or F.'); end if;
  if v_how is not null and char_length(v_how) > 80 then perform crm_fail('Keep how you met under 80 characters.'); end if;
  if v_note is not null and char_length(v_note) > 500 then perform crm_fail('Keep the note under 500 characters.'); end if;
  begin
    v_dob := nullif(p->>'dob', '')::date;
  exception when others then perform crm_fail('That is not a date.');
  end;
  if v_dob is not null and crm_plausible_dob(v_dob, current_date) is null then
    perform crm_fail('That date of birth is outside the plausible range.');
  end if;
  if v_phone is not null then
    v_norm := crm_phone_norm(v_phone);
    if v_norm is null or length(regexp_replace(v_norm, '\D', '', 'g')) > 15 then perform crm_fail('That is not a phone number.'); end if;
  end if;

  if v_owner is null then
    v_src := 'Unassigned';
  else
    select source_name into v_src from crm_sales_reps where (label = v_owner or source_name = v_owner) and active limit 1;
    if v_src is null then perform crm_fail('Choose a current sales rep or the shared list.'); end if;
  end if;

  if not v_force then
    select array_agg(x order by x) into v_dups from (
      select c.client_id x from crm_clients c
      where c.record_state not in ('merged', 'deleted')
        and ( (v_norm is not null and c.client_id = any (crm_phone_ids(regexp_replace(v_norm, '\D', '', 'g'))))
              or crm_name_key(coalesce(c.name_confirmed, c.name_colibri, c.name_marketing)) = crm_name_key(v_name) )
      limit 5) d;
    if v_dups is not null then
      perform crm_fail('Already on file: ' || array_to_string(v_dups, ', ') || '. Open that record, or say it is a different person.');
    end if;
  end if;

  -- wave 3.4: the next number from the PRS sequence (two adds at the same moment no longer get the same one)
  v_id := crm_next_client_id('PRS');

  insert into crm_clients (client_id, record_type, record_state, in_colibri, in_marketing,
    name_marketing, phone_marketing, gender_marketing, dob_marketing, match_phone,
    client_owner, assigned_owner, assigned_by, assigned_at, assignment_reason,
    added_by_hand, how_met)
  values (v_id, 'prospect', 'open', false, true,
    v_name, v_phone, v_gender, v_dob, v_norm,
    v_src, v_src, p_actor, now(), 'manual: added by hand',
    true, v_how);

  perform crm_recompute_flags(v_id);
  insert into crm_events (client_id, actor, action, field, new_value, note)
    values (v_id, p_actor, 'created_by_hand', null, v_src, v_how);
  if v_note is not null then perform crm_add_note(v_id, v_note, p_actor); end if;
  return v_id;
end $function$;
revoke execute on function public.crm_client_add(jsonb, text) from public, anon, authenticated;
grant execute on function public.crm_client_add(jsonb, text) to service_role;

CREATE OR REPLACE FUNCTION public.crm_merge(p_keep text, p_drop text, p_reason text, p_actor text)
 RETURNS void
 LANGUAGE plpgsql
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare k crm_clients%rowtype; d crm_clients%rowtype; v_reason text := crm_blank(p_reason); v_tx bigint[];
begin
  if p_keep = p_drop then perform crm_fail('Choose two different records.'); end if;
  if p_keep < p_drop then k := crm_open_record(p_keep); d := crm_open_record(p_drop);
  else d := crm_open_record(p_drop); k := crm_open_record(p_keep); end if;
  if v_reason is not null and char_length(v_reason) > 300 then perform crm_fail('Keep the reason under 300 characters.'); end if;

  select coalesce(array_agg(id order by id), '{}') into v_tx from crm_transactions where client_id = p_drop;
  insert into crm_merge_log (actor, survivor_id, duplicate_id, survivor_before, duplicate_before, moved_tx)
  values (p_actor, p_keep, p_drop, to_jsonb(k), to_jsonb(d), v_tx);

  update crm_transactions set client_id = p_keep where client_id = p_drop;
  update crm_telegram_chats set client_id = p_keep where client_id = p_drop;
  update crm_telegram_chats set suggested_ids = array_remove(suggested_ids, p_drop)
                                               || case when p_keep = any(suggested_ids) then '{}'::text[] else array[p_keep] end
    where p_drop = any(suggested_ids);
  update crm_missed_demand set client_id = p_keep where client_id = p_drop;
  update crm_contacts set client_id = p_keep where client_id = p_drop;
  update crm_important_dates set client_id = p_keep where client_id = p_drop;
  if exists (select 1 from crm_personal where client_id = p_drop) then
    insert into crm_personal (client_id) values (p_keep) on conflict do nothing;
    update crm_personal kp set
      ring_sizes  = case when cardinality(kp.ring_sizes) > 0 then kp.ring_sizes else dp.ring_sizes end,
      wrist_cm    = coalesce(kp.wrist_cm, dp.wrist_cm),
      necklace_cm = coalesce(kp.necklace_cm, dp.necklace_cm),
      sizes_note  = coalesce(kp.sizes_note, dp.sizes_note),
      sizes_by    = coalesce(kp.sizes_by, dp.sizes_by), sizes_at = coalesce(kp.sizes_at, dp.sizes_at),
      metals      = case when cardinality(kp.metals) > 0 then kp.metals else dp.metals end,
      stones      = case when cardinality(kp.stones) > 0 then kp.stones else dp.stones end,
      styles      = case when cardinality(kp.styles) > 0 then kp.styles else dp.styles end,
      fav_brands  = coalesce(kp.fav_brands, dp.fav_brands),
      dislikes    = coalesce(kp.dislikes, dp.dislikes),
      prefs_note  = coalesce(kp.prefs_note, dp.prefs_note),
      prefs_by    = coalesce(kp.prefs_by, dp.prefs_by), prefs_at = coalesce(kp.prefs_at, dp.prefs_at),
      address     = coalesce(kp.address, dp.address),
      address_by  = coalesce(kp.address_by, dp.address_by), address_at = coalesce(kp.address_at, dp.address_at),
      about       = coalesce(kp.about, dp.about),
      about_by    = coalesce(kp.about_by, dp.about_by), about_at = coalesce(kp.about_at, dp.about_at)
    from crm_personal dp where kp.client_id = p_keep and dp.client_id = p_drop;
  end if;

  update crm_clients set
    name_colibri     = coalesce(crm_blank(k.name_colibri), d.name_colibri),
    name_marketing   = coalesce(crm_blank(k.name_marketing), d.name_marketing),
    phone_colibri    = coalesce(crm_blank(k.phone_colibri), d.phone_colibri),
    phone_marketing  = coalesce(crm_blank(k.phone_marketing), d.phone_marketing),
    gender_colibri   = coalesce(crm_blank(k.gender_colibri), d.gender_colibri),
    gender_marketing = coalesce(crm_blank(k.gender_marketing), d.gender_marketing),
    dob_colibri      = coalesce(k.dob_colibri, d.dob_colibri),
    dob_marketing    = coalesce(k.dob_marketing, d.dob_marketing),
    patronymic       = coalesce(crm_blank(k.patronymic), d.patronymic),
    email            = coalesce(crm_blank(k.email), d.email),
    channel_raw      = coalesce(crm_blank(k.channel_raw), d.channel_raw),
    marketing_consent = coalesce(k.marketing_consent, d.marketing_consent),
    purchase_for_raw = coalesce(crm_blank(k.purchase_for_raw), d.purchase_for_raw),
    awareness_source_raw = coalesce(crm_blank(k.awareness_source_raw), d.awareness_source_raw),
    online_interest_raw  = coalesce(crm_blank(k.online_interest_raw), d.online_interest_raw),
    brand_preference_raw = coalesce(crm_blank(k.brand_preference_raw), d.brand_preference_raw),
    form_submitted_at = coalesce(k.form_submitted_at, d.form_submitted_at),
    in_colibri   = k.in_colibri or d.in_colibri,
    in_marketing = k.in_marketing or d.in_marketing,
    in_telegram  = k.in_telegram or d.in_telegram,
    telegram_id    = coalesce(crm_blank(k.telegram_id), d.telegram_id),
    name_telegram  = coalesce(crm_blank(k.name_telegram), d.name_telegram),
    phone_telegram = coalesce(crm_blank(k.phone_telegram), d.phone_telegram),
    match_phone    = coalesce(crm_blank(k.match_phone), d.match_phone),
    record_type  = case when 'client' in (k.record_type, d.record_type) then 'client' else 'prospect' end,
    related_party  = k.related_party or d.related_party,
    do_not_contact = k.do_not_contact or d.do_not_contact,
    contact_note   = coalesce(k.contact_note, d.contact_note),
    referred_by    = coalesce(k.referred_by, d.referred_by),
    client_owner   = case when coalesce(k.assigned_owner, k.client_owner) is null then d.client_owner else k.client_owner end,
    assigned_owner = case when coalesce(k.assigned_owner, k.client_owner) is null then d.assigned_owner else k.assigned_owner end,
    lifecycle_status = case when d.last_purchase_at > coalesce(k.last_purchase_at, date '1900-01-01') then d.lifecycle_status else coalesce(k.lifecycle_status, d.lifecycle_status) end,
    rfm_segment      = case when d.last_purchase_at > coalesce(k.last_purchase_at, date '1900-01-01') then d.rfm_segment else coalesce(k.rfm_segment, d.rfm_segment) end,
    abc_class        = least(k.abc_class, d.abc_class)
  where client_id = p_keep;

  update crm_clients set
    name_flag   = case when name_flag   = 'rule' then 'none' else name_flag end,
    phone_flag  = case when phone_flag  = 'rule' then 'none' else phone_flag end,
    gender_flag = case when gender_flag = 'rule' then 'none' else gender_flag end,
    dob_flag    = case when dob_flag    = 'rule' then 'none' else dob_flag end
  where client_id = p_keep;
  perform crm_recompute_flags(p_keep);

  -- records merged into the one merged now follow it to the survivor, so a merge chain never grows (the sales of
  -- a merged record read under the record it points at; crm_client_now follows two steps)
  update crm_clients set merged_into = p_keep where merged_into = p_drop;
  update crm_clients set record_state = 'merged', merged_into = p_keep,
    state_reason = v_reason, state_by = p_actor, state_at = now()
  where client_id = p_drop;
  -- The purchase figures, once the merged record points at its survivor: from then on its tickets read under the
  -- survivor (crm_lines follows merged_into), so the survivor's six figures hold both records' purchases and the
  -- merged record's are empty. Before the classes are counted again below.
  perform crm_recompute_purchases(array[p_keep, p_drop]);

  insert into crm_events (client_id, actor, action, new_value, note) values
    (p_drop, p_actor, 'merged_into', p_keep, coalesce(v_reason, 'Same person as ' || p_keep || '.')),
    (p_keep, p_actor, 'merged_from', p_drop, coalesce(v_reason, 'Same person as ' || p_drop || '.') ||
       ' ' || cardinality(v_tx) || ' purchase line(s) moved here.');
  perform crm_recompute_segments('merge');
end $function$;
revoke execute on function public.crm_merge(text, text, text, text) from public, anon, authenticated;
grant execute on function public.crm_merge(text, text, text, text) to service_role;

CREATE OR REPLACE FUNCTION public.crm_cockpit(p_rep text, p_today date DEFAULT CURRENT_DATE, p_days integer DEFAULT 230)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare v_src text; v_label text; v_days int := greatest(coalesce(p_days, 230), 1); v jsonb;
begin
  select source_name, label into v_src, v_label from crm_sales_reps where lower(btrim(label)) = lower(btrim(coalesce(p_rep, ''))) order by active desc, id limit 1;
  if v_src is null then raise exception 'No sales rep with that name.'; end if;
  with mine as (
    select q.client_id, q.display_name, q.record_type, q.lifetime_spend_uzs, q.last_purchase_at, q.last_contact_on, q.last_contact_channel,
           q.do_not_contact, q.related_party, q.lifecycle_status, q.abc_class, q.birth_day_any, q.birth_month_any, q.birth_confirmed,
           extract(year from coalesce(k.dob_confirmed, k.dob_colibri, k.dob_marketing))::int birth_year
      from crm_queue q join crm_clients k on k.client_id = q.client_id
     where q.client_owner = v_src and q.merged_into is null and k.record_state in ('open', 'confirmed', 'parked')   -- live records only
  ), raw_dates as (
    select m.client_id, m.display_name, 'birthday'::text kind, null::text label, m.birth_month_any mm, m.birth_day_any dd,
           case when m.birth_confirmed then m.birth_year end yy, m.birth_confirmed confirmed, m.do_not_contact
      from mine m where m.birth_month_any is not null and m.birth_day_any is not null
    union all
    select m.client_id, m.display_name, i.kind, i.label, i.month, i.day, i.year, true, m.do_not_contact
      from crm_important_dates i join mine m on m.client_id = i.client_id
  ), dates as (
    select r.*, o.occ, (o.occ - p_today) in_days
      from raw_dates r cross join lateral (
        select (make_date(extract(year from p_today)::int + g, r.mm, 1) + (r.dd - 1)) occ from generate_series(-1, 1) g
         where (make_date(extract(year from p_today)::int + g, r.mm, 1) + (r.dd - 1)) between p_today - 7 and p_today + 30
         order by 1 limit 1) o
  ), due as (
    select m.*, case when m.last_contact_on is null then 'never' else 'overdue' end reason, (p_today - m.last_contact_on) days_since
      from mine m
     where not m.do_not_contact and not m.related_party and (m.last_contact_on is null or p_today - m.last_contact_on >= v_days)
  ), buys as (
    select t.client_id, t.sold_at, sum(coalesce(t.qty, 1)) items, sum(coalesce(t.net_uzs, 0)) net,
           row_number() over (partition by t.client_id order by t.sold_at desc) rn
      from crm_sale_facts t join mine m on m.client_id = t.client_id   -- the sales as the screens read them (the tickets and the history)
     where t.sold_at between p_today - 75 and p_today - 2 group by t.client_id, t.sold_at
  ), follow as (
    select b.client_id, m.display_name, b.sold_at, (p_today - b.sold_at) days_since, b.items, b.net,
           case when p_today - b.sold_at >= 60 then 'two_months' when p_today - b.sold_at >= 14 then 'two_weeks' else 'two_days' end stage
      from buys b join mine m on m.client_id = b.client_id
     where b.rn = 1 and not m.do_not_contact and not m.related_party and (m.last_contact_on is null or m.last_contact_on < b.sold_at or (m.last_contact_on = b.sold_at and m.last_contact_channel = 'visit'))
  ), missed as (
    select d.id, d.client_id, m.display_name, d.asked_at, d.kind, d.brand, d.excerpt
      from crm_missed_demand d join mine m on m.client_id = d.client_id where d.status = 'open'
  )
  select jsonb_build_object(
    'rep', v_label, 'as_of', p_today, 'days', v_days,
    'summary', jsonb_build_object(
      'clients', (select count(*) from mine), 'spend', (select coalesce(sum(lifetime_spend_uzs), 0) from mine),
      'contacted_30d', (select count(*) from mine where last_contact_on >= p_today - 30),
      'never_contacted', (select count(*) from due where reason = 'never'), 'overdue', (select count(*) from due where reason = 'overdue'),
      'dates_next_30', (select count(*) from dates where in_days >= 0), 'follow_ups', (select count(*) from follow), 'missed_open', (select count(*) from missed)),
    'dates', coalesce((select jsonb_agg(jsonb_build_object('client_id', client_id, 'name', display_name, 'kind', kind, 'label', label, 'on', occ, 'in_days', in_days,
                 'confirmed', confirmed, 'years', case when yy is not null and extract(year from occ)::int > yy then extract(year from occ)::int - yy end,
                 'do_not_contact', do_not_contact) order by in_days, display_name, kind) from dates), '[]'::jsonb),
    'to_contact_total', (select count(*) from due),
    'to_contact', coalesce((select jsonb_agg(z.j order by z.ord) from (
        select jsonb_build_object('client_id', client_id, 'name', display_name, 'reason', reason, 'days_since', days_since, 'last_contact_on', last_contact_on,
                 'last_purchase_at', last_purchase_at, 'spend', lifetime_spend_uzs, 'lifecycle', lifecycle_status, 'abc', abc_class, 'record_type', record_type) j,
               row_number() over (order by lifetime_spend_uzs desc nulls last, last_purchase_at desc nulls last, client_id) ord
          from due order by ord limit 60) z), '[]'::jsonb),
    'follow_ups', coalesce((select jsonb_agg(jsonb_build_object('client_id', client_id, 'name', display_name, 'sold_at', sold_at, 'days_since', days_since,
                 'stage', stage, 'items', items, 'net', net) order by days_since, display_name) from follow), '[]'::jsonb),
    'missed', coalesce((select jsonb_agg(jsonb_build_object('id', id, 'client_id', client_id, 'name', display_name, 'asked_at', asked_at, 'kind', kind,
                 'brand', brand, 'excerpt', excerpt) order by asked_at desc) from missed), '[]'::jsonb))
    into v;
  return v;
end $function$;
revoke execute on function public.crm_cockpit(text, date, integer) from public, anon, authenticated;
grant execute on function public.crm_cockpit(text, date, integer) to service_role;

CREATE OR REPLACE FUNCTION public.crm_insights(p_include_related boolean DEFAULT false)
 RETURNS jsonb
 LANGUAGE sql
 STABLE
 SET search_path TO 'public', 'pg_temp'
AS $function$
with
asof as (select (now() at time zone 'Asia/Tashkent')::date as d),
reps as (select source_name, label, active from crm_sales_reps),
live as (
  select c.*, coalesce(c.assigned_owner, c.client_owner) as owner_src
  from crm_clients c
  where c.record_state not in ('merged','deleted','to_delete')
    and (p_include_related or not c.related_party)
),
bd as (
  select l.client_id, l.record_type,
         coalesce(crm_blank(l.name_confirmed), crm_blank(l.name_colibri), crm_blank(l.name_marketing)) as display_name,
         coalesce(l.dob_confirmed, l.dob_colibri, l.dob_marketing) as bd_date,
         (l.dob_confirmed is not null) as bd_confirmed,
         crm_next_birthday(coalesce(l.dob_confirmed, l.dob_colibri, l.dob_marketing), (select d from asof)) as next_bd,
         l.abc_class, l.lifecycle_status, l.rfm_segment, l.lifetime_spend_uzs as spend,
         case when l.owner_src is null then null else coalesce(r.label, 'Unassigned') end as owner_label
  from live l left join reps r on r.source_name = l.owner_src
  where coalesce(l.dob_confirmed, l.dob_colibri, l.dob_marketing) is not null and not coalesce(l.do_not_contact, false)
),
cl as (
  select l.client_id, l.abc_class, l.lifecycle_status, l.rfm_segment, l.related_party,
         l.lifetime_spend_uzs as spend, l.purchase_occasions as occ,
         l.first_purchase_at, l.last_purchase_at, l.do_not_contact,
         extract(year from l.first_purchase_at)::int as first_year,
         case when l.owner_src is null then null else coalesce(r.label, 'Unassigned') end as owner_label,
         case when l.owner_src is null or l.owner_src = 'Unassigned' then 'shared'
              when coalesce(r.active, false) then 'named' else 'left' end as owner_kind,
         l.client_id in (select client_id from bd where next_bd - (select d from asof) between 0 and 30) as bday30
  from live l left join reps r on r.source_name = l.owner_src
  where l.record_type = 'client' and coalesce(l.purchase_occasions, 0) > 0
),
tx as (
  select t.client_id, t.sold_at, extract(year from t.sold_at)::int as y,
         coalesce(nullif(t.brand, ''), 'Unassigned') as brand,
         coalesce(nullif(t.category, ''), 'Unassigned') as category,
         t.qty, t.net_uzs, cl.first_year
  -- wave 3.4: the brand as crm_lines gives it (the Catalogue's for a matched line)
  from crm_sale_facts t join cl on cl.client_id = t.client_id
),
per_client_brands as (
  select client_id, count(distinct brand) filter (where brand <> 'Unassigned') as nb
  from tx group by client_id
)
select jsonb_build_object(
  'as_of', (select d from asof),
  'basis', case when p_include_related then 'all' else 'retail' end,
  'last_recalculated', (select jsonb_build_object('ran_at', ran_at, 'as_of', as_of, 'trigger', trigger)
                        from crm_recompute_runs order by ran_at desc limit 1),
  'headline', (select jsonb_build_object(
      'clients', count(*),
      'spend', coalesce(sum(spend), 0),
      'active', count(*) filter (where lifecycle_status = 'Active'),
      'active_spend', coalesce(sum(spend) filter (where lifecycle_status = 'Active'), 0),
      'repeat', count(*) filter (where occ > 1),
      'priority', count(*) filter (where rfm_segment in ('Cannot lose','At risk - high value')),
      'priority_spend', coalesce(sum(spend) filter (where rfm_segment in ('Cannot lose','At risk - high value')), 0),
      'birthdays_30', (select count(*) from bd where next_bd - (select d from asof) between 0 and 30)
    ) from cl),
  'related', (select jsonb_build_object('clients', count(*), 'spend', coalesce(sum(lifetime_spend_uzs), 0))
              from crm_clients where related_party and record_type = 'client'
                and record_state not in ('merged','deleted','to_delete')),
  'grid', (select coalesce(jsonb_agg(jsonb_build_object('abc', abc_class, 'lifecycle', lifecycle_status,
              'clients', n, 'spend', s) order by abc_class, lifecycle_status), '[]')
           from (select abc_class, lifecycle_status, count(*) n, sum(spend) s from cl group by 1, 2) g),
  'segments', (select coalesce(jsonb_agg(jsonb_build_object('segment', rfm_segment, 'clients', n, 'spend', s,
              'named', named, 'shared', shared, 'left', lft, 'active', act) order by s desc), '[]')
           from (select rfm_segment, count(*) n, sum(spend) s,
                        count(*) filter (where owner_kind = 'named') named,
                        count(*) filter (where owner_kind = 'shared') shared,
                        count(*) filter (where owner_kind = 'left') lft,
                        count(*) filter (where lifecycle_status = 'Active') act
                 from cl group by 1) g),
  'owners', (select coalesce(jsonb_agg(jsonb_build_object('owner', owner, 'kind', kind, 'clients', n, 'spend', s,
              'a_class', a, 'active', act, 'at_risk', ar, 'lapsed', lp, 'dormant', dm, 'priority', pr,
              'birthdays_30', b30) order by case kind when 'named' then 0 when 'shared' then 1 else 2 end, owner), '[]')
           from (select case when owner_kind = 'left' then 'Owner has left' else owner_label end owner,
                        owner_kind kind, count(*) n, sum(spend) s,
                        count(*) filter (where abc_class = 'A') a,
                        count(*) filter (where lifecycle_status = 'Active') act,
                        count(*) filter (where lifecycle_status = 'At risk') ar,
                        count(*) filter (where lifecycle_status = 'Lapsed') lp,
                        count(*) filter (where lifecycle_status = 'Dormant') dm,
                        count(*) filter (where rfm_segment in ('Cannot lose','At risk - high value')) pr,
                        count(*) filter (where bday30) b30
                 from cl group by 1, 2) g),
  'years', (select coalesce(jsonb_agg(jsonb_build_object('year', y, 'revenue', rev, 'lines', lines, 'pieces', pcs,
              'buyers', buyers, 'new_clients', coalesce(nc.n, 0), 'new_revenue', new_rev,
              'returning_buyers', ret, 'returning_revenue', ret_rev) order by y), '[]')
           from (select y, sum(net_uzs) rev, count(*) lines, sum(qty) pcs, count(distinct client_id) buyers,
                        coalesce(sum(net_uzs) filter (where first_year = y), 0) new_rev,
                        count(distinct client_id) filter (where first_year < y) ret,
                        coalesce(sum(net_uzs) filter (where first_year < y), 0) ret_rev
                 from tx group by y) yy
           left join (select first_year, count(*) n from cl group by 1) nc on nc.first_year = yy.y),
  'frequency', (select coalesce(jsonb_agg(jsonb_build_object('bucket', b, 'clients', n, 'spend', s) order by o), '[]')
           from (select case when occ = 1 then '1' when occ = 2 then '2' when occ <= 4 then '3-4' else '5+' end b,
                        min(least(occ, 5)) o, count(*) n, sum(spend) s from cl group by 1) f),
  'brands', (select coalesce(jsonb_agg(jsonb_build_object('brand', brand, 'revenue', rev, 'lines', lines,
              'clients', n) order by rev desc), '[]')
           from (select brand, sum(net_uzs) rev, count(*) lines, count(distinct client_id) n from tx group by 1) b),
  'brand_years', (select coalesce(jsonb_agg(jsonb_build_object('brand', brand, 'year', y, 'revenue', rev)
              order by brand, y), '[]')
           from (select brand, y, sum(net_uzs) rev from tx group by 1, 2) b),
  'categories', (select coalesce(jsonb_agg(jsonb_build_object('category', category, 'revenue', rev, 'lines', lines,
              'clients', n) order by rev desc), '[]')
           from (select category, sum(net_uzs) rev, count(*) lines, count(distinct client_id) n from tx group by 1) c),
  'multi_brand', (select coalesce(jsonb_agg(jsonb_build_object('bucket', b, 'clients', n, 'spend', s) order by b), '[]')
           from (select case when coalesce(p.nb, 0) >= 3 then '3+' else coalesce(p.nb, 0)::text end b,
                        count(*) n, sum(cl.spend) s
                 from cl left join per_client_brands p using (client_id) group by 1) m),
  'brand_pairs', (select coalesce(jsonb_agg(jsonb_build_object('a', a, 'b', b, 'clients', n) order by n desc, a, b), '[]')
           from (select a, b, n from (
                   select x.brand a, y.brand b, count(distinct x.client_id) n
                   from (select distinct client_id, brand from tx where brand <> 'Unassigned') x
                   join (select distinct client_id, brand from tx where brand <> 'Unassigned') y
                     on x.client_id = y.client_id and x.brand < y.brand
                   group by 1, 2) p order by n desc, a, b limit 8) q),
  'birthdays', jsonb_build_object(
      'on_file', (select count(*) from bd),
      'confirmed', (select count(*) from bd where bd_confirmed),
      'to_confirm', (select count(*) from bd where not bd_confirmed),
      'missing', (select count(*) from live where coalesce(dob_confirmed, dob_colibri, dob_marketing) is null),
      'do_not_contact', (select count(*) from live where coalesce(dob_confirmed, dob_colibri, dob_marketing) is not null and coalesce(do_not_contact, false)),
      'by_month', (select jsonb_agg(jsonb_build_object('month', m, 'clients', coalesce(n, 0), 'spend', coalesce(s, 0), 'to_confirm', coalesce(tc, 0)) order by m)
                   from generate_series(1, 12) m
                   left join (select extract(month from bd_date)::int mm, count(*) n, sum(spend) s,
                                     count(*) filter (where not bd_confirmed) tc
                              from bd group by 1) x on x.mm = m),
      'upcoming', (select coalesce(jsonb_agg(jsonb_build_object(
                     'client_id', client_id, 'display_name', display_name, 'record_type', record_type,
                     'date', to_char(next_bd, 'YYYY-MM-DD'), 'days', next_bd - (select d from asof),
                     'owner', owner_label, 'abc', abc_class, 'lifecycle', lifecycle_status,
                     'segment', rfm_segment, 'spend', spend, 'confirmed', bd_confirmed)
                   order by next_bd, spend desc nulls last), '[]')
                   from bd where next_bd - (select d from asof) between 0 and 30)
  )
)
$function$;
revoke execute on function public.crm_insights(boolean) from public, anon, authenticated;
grant execute on function public.crm_insights(boolean) to service_role;

CREATE OR REPLACE FUNCTION public.crm_attention_ids(p_key text)
 RETURNS text[]
 LANGUAGE sql
 STABLE
 SET search_path TO 'public', 'pg_temp'
AS $function$
  -- wave 3.4: only the columns read here, so the queue's per-client brand count (brands_bought) is not computed
  with q as (select client_id, review_status, record_type, related_party, lifecycle_status, client_owner, display_name
             from crm_queue where review_status not in ('merged','deleted')),
  reps as (select source_name from crm_sales_reps where active),
  dup as (
    select e.client_id, m[1] other
    from crm_events e, regexp_matches(coalesce(e.note, ''), '\m((?:DLD|PRS)-\d{3,4})\M', 'g') m
    where e.action = 'duplicate_suspect' and m[1] <> e.client_id
  ), dup_open as (
    select d.client_id, d.other from dup d
    where not exists (select 1 from crm_events x where x.action = 'duplicate_cleared'
                        and ((x.client_id = d.client_id and x.new_value = d.other) or (x.client_id = d.other and x.new_value = d.client_id)))
      and exists (select 1 from q where q.client_id = d.client_id)
      and exists (select 1 from q where q.client_id = d.other)
  ), resolved as (
    select client_id, field, max(at) at from crm_events where action = 'field_resolved' group by 1, 2
  ), last_applied as (
    select max(id) id from crm_import_batches where status = 'applied'
  )
  select coalesce(array_agg(distinct id order by id), '{}') from (
    select client_id id from dup_open where p_key = 'duplicates'
    union all select other from dup_open where p_key = 'duplicates'
    union all
    select e.client_id from crm_events e join resolved r on r.client_id = e.client_id and r.field = e.field and e.at > r.at
    where p_key = 'changed_after_check' and e.action = 'colibri_changed'
      and exists (select 1 from q where q.client_id = e.client_id)
    union all
    select q.client_id from q join crm_clients c using (client_id), last_applied la
    where p_key = 'new_from_refresh' and c.created_by_batch = la.id and q.review_status in ('decision','confirm')
    union all
    select q.client_id from q
    where p_key = 'shared_active' and q.record_type = 'client' and not q.related_party
      and q.lifecycle_status in ('Active','At risk')
      and (q.client_owner is null or q.client_owner = 'Unassigned' or q.client_owner not in (select source_name from reps))
    union all
    select q.client_id from q join crm_clients c using (client_id)
    where p_key = 'no_phone' and q.record_type = 'client' and c.phone_flag = 'none' and crm_blank(c.phone_telegram) is null
    union all
    select q.client_id from q join crm_clients c using (client_id)
    where p_key = 'no_dob' and q.record_type = 'client' and c.dob_flag = 'none'
    union all
    select q.client_id from q
    where p_key = 'initials_only' and q.review_status <> 'lead' and coalesce(q.display_name, '') !~ '[[:alpha:]]{3,}'
    union all
    select distinct t.client_id from crm_sale_facts t join q using (client_id)   -- wave 3.4: the brand as the CRM shows it
    where p_key = 'brand_unassigned' and t.brand = 'Unassigned'
    union all
    select s.id from crm_telegram_chats ch, unnest(ch.suggested_ids) s(id)
    where p_key = 'telegram_to_confirm' and ch.link_status = 'suggested' and exists (select 1 from q where q.client_id = s.id)
  ) x
$function$;
revoke execute on function public.crm_attention_ids(text) from public, anon, authenticated;
grant execute on function public.crm_attention_ids(text) to service_role;

CREATE OR REPLACE FUNCTION public.crm_export_rows(p_ids text[], p_phones boolean DEFAULT true)
 RETURNS TABLE(sort_ord integer, client_id text, display_name text, phone_main text, phones_other text[], birth_day integer, birth_month integer, birth_year integer, birth_confirmed boolean, client_owner text, record_type text, review_status text, abc_class text, rfm_segment text, lifecycle_status text, lifetime_spend_uzs numeric, purchase_occasions integer, first_purchase_at date, last_purchase_at date, last_contact_on date, last_contact_by text, last_contact_channel text, do_not_contact boolean, in_telegram boolean, added_by_hand boolean, how_met text, related_party boolean)
 LANGUAGE sql
 STABLE
 SET search_path TO 'public', 'pg_temp'
AS $function$
  with src as (
    select q.*, c.dob_confirmed, c.dob_colibri, c.dob_marketing,
           c.phone_confirmed, c.phone_colibri, c.phone_marketing, c.phone_telegram
    from crm_queue q join crm_clients c using (client_id)
    where q.client_id = any(p_ids)
      and coalesce(q.review_status, '') not in ('merged', 'deleted')
  ),
  listed as (
    select s.client_id, t.n, t.ord
    from src s,
    lateral unnest(
      array[coalesce(s.phone_confirmed, '')]
      || string_to_array(coalesce(s.phone_colibri, ''), ';')
      || array[coalesce(s.phone_marketing, ''), coalesce(s.phone_telegram, '')]
    ) with ordinality as t(n, ord)
  ),
  cleaned as (
    select client_id, btrim(n) as n, regexp_replace(n, '\D', '', 'g') as d, ord
    from listed where length(regexp_replace(n, '\D', '', 'g')) >= 7
  ),
  uniq as (
    select distinct on (client_id, d) client_id, n, ord from cleaned order by client_id, d, ord
  ),
  ranked as (
    select client_id, n, ord, row_number() over (partition by client_id order by ord) as rn from uniq
  ),
  phones as (
    select client_id,
           max(n) filter (where rn = 1) as phone_main,
           array_remove(array_agg(n order by ord) filter (where rn > 1), null) as phones_other
    from ranked group by client_id
  ),
  bd as (
    select client_id, coalesce(dob_confirmed, dob_colibri, dob_marketing) as d,
           (dob_confirmed is not null) as conf
    from src
  )
  select
    array_position(p_ids, s.client_id)::int,
    s.client_id, s.display_name,
    case when p_phones then p.phone_main end,
    case when p_phones then coalesce(p.phones_other, '{}') end,
    extract(day from bd.d)::int, extract(month from bd.d)::int,
    case when bd.d is null then null else extract(year from bd.d)::int end,
    bd.conf,
    s.client_owner, s.record_type, s.review_status,
    s.abc_class, s.rfm_segment, s.lifecycle_status,
    s.lifetime_spend_uzs, s.purchase_occasions,
    s.first_purchase_at, s.last_purchase_at,
    s.last_contact_on, s.last_contact_by, s.last_contact_channel,
    coalesce(s.do_not_contact, false), coalesce(s.in_telegram, false),
    coalesce(s.added_by_hand, false), s.how_met, coalesce(s.related_party, false)
  from src s
  left join phones p using (client_id)
  left join bd using (client_id)
  order by 1
$function$;
revoke execute on function public.crm_export_rows(text[], boolean) from public, anon, authenticated;
grant execute on function public.crm_export_rows(text[], boolean) to service_role;

CREATE OR REPLACE FUNCTION public.cat_model_buyers(p_model text)
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
  -- Who bought a design: the sales as the screens read them (crm_lines_next: the tickets, and the lines of history
  -- that have no ticket). A voided or a training ticket is not in that reading; the client is the record the sale
  -- belongs to now (a merged record's sales are its survivor's); the seller is the ticket line's.
  select coalesce(jsonb_agg(r order by r->>'sold_at' desc, (r->>'id')::bigint desc), '[]'::jsonb)
  from (
    select jsonb_build_object(
      'id', t.id,
      'sold_at', t.sold_at,
      'client_id', t.client_id,
      'client_name', q.display_name,
      'related_party', coalesce(c.related_party, false),
      'seller', coalesce(rp.label, t.advisor),
      'variant_id', t.cat_variant_id,
      'size', l.size,
      'serial', l.serial_raw,
      'qty', t.qty,
      'net_uzs', t.net_uzs,
      'ticket_id', t.ticket_id,
      'ticket_no', coalesce(k.display_no, k.ticket_no),
      'refund', coalesce(l.kind = 'refund', false) or coalesce(t.qty, 0) < 0) r
    from crm_lines_next t
    left join crm_clients c on c.client_id = t.client_id
    left join crm_queue q on q.client_id = t.client_id
    left join crm_sales_reps rp on rp.source_name = t.advisor
    left join ops_ticket_lines l on l.line_id = t.ticket_line_id
    left join ops_tickets k on k.ticket_id = l.ticket_id
    where t.cat_model_id = p_model
  ) x
$function$;
revoke execute on function public.cat_model_buyers(text) from public, anon, authenticated;
grant execute on function public.cat_model_buyers(text) to service_role;

-- ---------------------------------------------------------------------------------------------------------------
-- The stored count of sales people seen, as the old view counts it
select set_config('crm.system_recompute', 'on', true);
select public.crm_recompute_purchases(coalesce(array_agg(c.client_id), '{}'))
  from public.crm_clients c
  left join public.crm_client_totals_next t on t.client_id = c.client_id
 where c.advisors_seen is distinct from t.advisors_seen;
select set_config('crm.system_recompute', 'off', true);

commit;

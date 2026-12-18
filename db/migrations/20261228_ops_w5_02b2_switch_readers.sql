-- Sales, wave 5, slice 2, part B, step 2 (5.2b-2): the screens read the sales from the tickets.
-- Like every migration here, this file has no "begin" and "commit" of its own (db/dev/make_paste.sh makes the paste).
set local lock_timeout = '5s';

-- What changes for people: the CRM's purchase lists, totals, filters, follow-ups and "who bought this" are read
-- from the till's tickets (and, for the 2022 lines that have no ticket, from the history the CRM holds). Decided
-- differences show: the Catalogue's type as the category; the ticket's price before discount; the ticket line's
-- seller. The CRM's copy of the sales is still written by the till, so going back is one paste.
--
-- 1. crm_lines_copy: the CRM's copy as the screens read it until now (the text crm_lines had). The comparison
--    keeps reading it.
-- 2. crm_category_word(): the category in the CRM's words, the Catalogue's type first.
-- 3. crm_client_now: each client record and the record its purchases belong to now (a merged record's purchases are
--    its survivor's, one or two merges on). Written so that a filter on one client uses the indexes.
-- 4. crm_sale_facts: one row per purchase line, the sale's facts only (no Catalogue name or picture), so that
--    lists, totals and filters do not call the Catalogue line by line. Ticket lines of posted, non-training tickets
--    with a client; lines of history with no ticket. The history keeps the design and colour the CRM matched
--    (the copy's cat_model_id and cat_variant_id).
-- 5. crm_lines_next: the facts, plus the colour, names and picture worked out from the Catalogue when read. Same 28
--    columns. crm_client_totals_next counts the facts.
-- 6. crm_lines: the first 22 columns of crm_lines_next. The CRM service reads it as before; no service change.
-- 7. Readers moved: the client list's brand count (crm_queue), the cockpit, "who bought this" (cat_model_buyers),
--    the stored totals (crm_recompute_purchases, also after a merge), the delete guard, the brand helper,
--    the insights, the health page and the attention lists. The comparison compares crm_lines_copy with the new
--    reading.
-- 8. Indexes for the Catalogue's article match (cat_match_article), the brand helper (crm_brand_canon) and the
--    records merged into a client (crm_client_now).
-- 9. Every client's six stored figures are counted again from the new reading.
-- Safe to run twice. Undo: db/rollback/ops_w5_02b2_switch_readers_rollback.sql.

-- ---------------------------------------------------------------------------------------------------------------
-- 8 first: indexes. On production they are made BEFORE this file, each in a transaction of its own
--    (db/checks/ops_w5_02b2_indexes_first.sql, one statement at a time), so that this file takes no lock that
--    the till waits on while it runs. Here they are "if not exists" and cost nothing.
create index if not exists cat_variants_article_key on public.cat_variants ((upper(regexp_replace(variant_id, '[\s\-]+', '', 'g'))));
create index if not exists cat_article_alias_upper on public.cat_article_alias ((upper(article)));
-- the brand helper (crm_brand_canon) looks a brand up by its lower-case spelling, in the ticket lines and in the
-- copy: one index each (the ticket lines before the copy, the order in which the till writes them)
create index if not exists ops_ticket_lines_brand_lower on public.ops_ticket_lines ((lower(brand_raw)));
create index if not exists crm_transactions_brand_lower on public.crm_transactions ((lower(brand)));
-- whose purchases a record's are (crm_client_now): the records merged into a given one
create index if not exists crm_clients_merged_into on public.crm_clients (merged_into);

-- ---------------------------------------------------------------------------------------------------------------
-- 1. The copy's reading, under its own name
CREATE OR REPLACE VIEW public.crm_lines_copy WITH (security_invoker='true') AS
 SELECT t.id,
    t.client_id,
    t.sold_at,
    COALESCE(
        CASE
            WHEN ((COALESCE(btrim(m.brand), ''::text) = ''::text) OR (lower(btrim(m.brand)) = 'unassigned'::text)) THEN NULL::text
            WHEN (m.brand = t.brand) THEN t.brand
            ELSE public.crm_brand_canon(m.brand)
        END, t.brand) AS brand,
    t.category,
    t.item,
    t.qty,
    t.gross_uzs,
    t.discount_pct,
    t.net_uzs,
    t.advisor,
    t.article,
    t.import_batch,
    t.cat_model_id,
    t.cat_variant_id,
    t.cat_name_ru,
    t.cat_name_en,
    t.cat_thumb_url,
    t.ticket_line_id,
    t.brand AS brand_stored,
    tl.ticket_id,
    tk.ticket_no
   FROM (((public.crm_transactions t
     LEFT JOIN public.cat_models m ON ((m.model_id = t.cat_model_id)))
     LEFT JOIN public.ops_ticket_lines tl ON ((tl.line_id = t.ticket_line_id)))
     LEFT JOIN public.ops_tickets tk ON ((tk.ticket_id = tl.ticket_id)));
revoke all on public.crm_lines_copy from public, anon, authenticated;
grant all on public.crm_lines_copy to service_role;

-- ---------------------------------------------------------------------------------------------------------------
-- 2. The category in the CRM's words
-- include: db/functions/crm_category_word.sql

-- ---------------------------------------------------------------------------------------------------------------
-- 3. Whose purchases a client record's are now
-- Three parts, so that a filter on client_now reaches a column with an index in each: the record itself (its key);
-- a record merged once, into one that is not merged itself (c.merged_into); a record merged twice (c2.merged_into,
-- then c.merged_into = c2.client_id). The same answer as coalesce(nullif(c2.merged_into, ''), c.merged_into).
create or replace view public.crm_client_now with (security_invoker = true) as
select c.client_id, c.client_id as client_now
  from public.crm_clients c
 where coalesce(c.merged_into, '') = ''
union all
select c.client_id, c.merged_into
  from public.crm_clients c
  left join public.crm_clients c2 on c2.client_id = c.merged_into
 where coalesce(c.merged_into, '') <> '' and coalesce(c2.merged_into, '') = ''
union all
select c.client_id, c2.merged_into
  from public.crm_clients c
  join public.crm_clients c2 on c2.client_id = c.merged_into
 where coalesce(c.merged_into, '') <> '' and coalesce(c2.merged_into, '') <> '';
revoke all on public.crm_client_now from public, anon, authenticated;
grant all on public.crm_client_now to service_role;

-- ---------------------------------------------------------------------------------------------------------------
-- 4. The sale's facts
create or replace view public.crm_sale_facts with (security_invoker = true) as
select l.purchase_no                                                     as id,
       cm.client_now                                                     as client_id,
       k.sold_at                                                         as sold_at,
       coalesce(case when coalesce(btrim(m.brand), '') = '' or lower(btrim(m.brand)) = 'unassigned' then null
                     when m.brand = coalesce(t.brand, l.brand_raw) then m.brand
                     else public.crm_brand_canon(m.brand) end,
                t.brand, l.brand_raw) as brand,
       public.crm_category_word(m.retail_category, t.category, m.category) as category,
       case when t.id is not null then t.item else l.item_name end       as item,
       case when l.kind = 'refund' then -l.qty else l.qty end            as qty,
       (case when l.kind = 'refund' then -l.price_current else l.price_current end)::numeric(14,0) as gross_uzs,
       l.discount_pct,
       (case when l.kind = 'refund' then -l.net else l.net end)::numeric(14,0) as net_uzs,
       coalesce(nullif(btrim(l.extra ->> 'seller'), ''), k.seller)       as advisor,
       case when t.id is not null then t.article else l.article end      as article,
       t.import_batch,
       coalesce(l.model_id, t.cat_model_id)                              as cat_model_id,
       l.line_id                                                         as ticket_line_id,
       case when t.id is not null then t.brand else l.brand_raw end      as brand_stored,
       k.ticket_id,
       k.ticket_no,
       'ticket'::text                                                    as origin,
       k.client_id                                                       as client_on_ticket,
       m.retail_category                                                 as category_catalogue,
       l.item_name                                                       as item_ticket,
       l.article                                                         as article_ticket,
       l.variant_id                                                      as variant_ticket,
       -- the colour: the ticket line's own; else the one the copy matched, when the copy's design is the line's
       coalesce(l.variant_id, case when t.cat_model_id = coalesce(l.model_id, t.cat_model_id) then t.cat_variant_id end) as variant_known
  from public.crm_client_now cm
  join public.ops_tickets k on k.client_id = cm.client_id
  join public.ops_ticket_lines l on l.ticket_id = k.ticket_id
  left join public.crm_transactions t on t.ticket_line_id = l.line_id
  left join public.cat_models m on m.model_id = coalesce(l.model_id, t.cat_model_id)
 where k.status = 'posted' and k.source <> 'training'
union all
select t.id,
       cm.client_now,
       t.sold_at,
       coalesce(case when coalesce(btrim(m.brand), '') = '' or lower(btrim(m.brand)) = 'unassigned' then null
                     when m.brand = t.brand then t.brand
                     else public.crm_brand_canon(m.brand) end,
                t.brand),
       public.crm_category_word(m.retail_category, t.category, m.category),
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
       t.brand,
       null::uuid,
       null::text,
       case when t.sold_at < date '2023-01-01' then 'history' else 'unlinked' end,
       null::text,
       m.retail_category,
       null::text,
       null::text,
       null::text,
       t.cat_variant_id
  from public.crm_client_now cm
  join public.crm_transactions t on t.client_id = cm.client_id
  left join public.cat_models m on m.model_id = t.cat_model_id
 where t.ticket_line_id is null
union all
select t.id,
       null::text,
       t.sold_at,
       coalesce(case when coalesce(btrim(m.brand), '') = '' or lower(btrim(m.brand)) = 'unassigned' then null
                     when m.brand = t.brand then t.brand
                     else public.crm_brand_canon(m.brand) end,
                t.brand),
       public.crm_category_word(m.retail_category, t.category, m.category),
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
       t.brand,
       null::uuid,
       null::text,
       case when t.sold_at < date '2023-01-01' then 'history' else 'unlinked' end,
       null::text,
       m.retail_category,
       null::text,
       null::text,
       null::text,
       t.cat_variant_id
  from public.crm_transactions t
  left join public.cat_models m on m.model_id = t.cat_model_id
 where t.ticket_line_id is null and t.client_id is null;
revoke all on public.crm_sale_facts from public, anon, authenticated;
grant all on public.crm_sale_facts to service_role;

-- ---------------------------------------------------------------------------------------------------------------
-- 5. The facts with the Catalogue's colour, names and picture (a colour matched from the article only when it is
--    a colour of the line's design)
create or replace view public.crm_lines_next with (security_invoker = true) as
select f.id, f.client_id, f.sold_at, f.brand, f.category, f.item, f.qty, f.gross_uzs, f.discount_pct, f.net_uzs,
       f.advisor, f.article, f.import_batch, f.cat_model_id,
       d.variant_id as cat_variant_id, d.name_ru as cat_name_ru, d.name_en as cat_name_en, d.thumb_url as cat_thumb_url,
       f.ticket_line_id, f.brand_stored, f.ticket_id, f.ticket_no, f.origin, f.client_on_ticket, f.category_catalogue,
       f.item_ticket, f.article_ticket, f.variant_ticket
  from public.crm_sale_facts f
  left join lateral (select coalesce(f.variant_known,
                                     (select x.variant_id from public.cat_match_article(f.article) x
                                       where f.cat_model_id is not null and x.model_id = f.cat_model_id)) as v) a on true
  left join lateral public.cat_txn_display(f.cat_model_id, a.v, f.item) d on true;

create or replace view public.crm_client_totals_next with (security_invoker = true) as
select client_id,
       sum(net_uzs)                                                      as lifetime_spend_uzs,
       nullif(count(distinct sold_at), 0)::int                           as purchase_occasions,
       sum(qty)::int                                                     as items_bought,
       min(sold_at)                                                      as first_purchase_at,
       max(sold_at)                                                      as last_purchase_at,
       nullif(count(distinct advisor), 0)::int                           as advisors_seen,
       count(*)::int                                                     as lines,
       count(*) filter (where origin <> 'ticket')::int                   as history_lines,
       sum(net_uzs) filter (where origin <> 'ticket')                    as history_net_uzs
  from public.crm_sale_facts n
 group by client_id;

-- ---------------------------------------------------------------------------------------------------------------
-- 6. The screens' purchase lines
create or replace view public.crm_lines with (security_invoker = true) as
select id, client_id, sold_at, brand, category, item, qty, gross_uzs, discount_pct, net_uzs, advisor, article,
       import_batch, cat_model_id, cat_variant_id, cat_name_ru, cat_name_en, cat_thumb_url, ticket_line_id,
       brand_stored, ticket_id, ticket_no
  from public.crm_lines_next;

-- ---------------------------------------------------------------------------------------------------------------
-- 7. The readers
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

-- include: db/functions/crm_cockpit.sql
-- include: db/functions/cat_model_buyers.sql
-- include: db/functions/crm_recompute_purchases.sql
-- include: db/functions/crm_merge.sql
-- include: db/functions/pos_void_ticket.sql
-- include: db/functions/crm_set_state.sql
-- include: db/functions/crm_brand_canon.sql
-- include: db/functions/crm_insights.sql
-- include: db/functions/crm_health.sql
-- include: db/functions/crm_attention_ids.sql
-- include: db/functions/ops_sales_compare.sql
-- include: db/functions/ops_sales_compare_detail.sql
-- include: db/functions/ops_load_tickets.sql
-- include: db/functions/ops_link_crm_tickets.sql

-- ---------------------------------------------------------------------------------------------------------------
-- 9. The stored figures, counted again
-- (as the nightly recount does: a system recount does not count as a change of the record, so the records'
-- "last changed" stays as it is; and only records whose figures change are written)
select set_config('crm.system_recompute', 'on', true);
select public.crm_recompute_purchases(array(select client_id from public.crm_clients));
select set_config('crm.system_recompute', 'off', true);
-- the classes that follow from the figures (ABC, RFM, lifecycle), as the nightly run counts them
select public.crm_recompute_segments('daily', 'Sales read from the tickets (wave 5, slice 5.2b step 2).');

-- ---------------------------------------------------------------------------------------------------------------
-- End check
do $$
declare v text;
begin
  foreach v in array array['crm_lines', 'crm_lines_copy', 'crm_lines_next', 'crm_sale_facts', 'crm_client_now',
                           'crm_client_totals_next', 'crm_queue'] loop
    if not exists (select 1 from pg_class c where c.oid = ('public.' || v)::regclass
                      and c.reloptions @> array['security_invoker=true']) then
      raise exception '%: the option security_invoker is missing', v;
    end if;
    if has_table_privilege('anon', 'public.' || v, 'select')
       or has_table_privilege('authenticated', 'public.' || v, 'select')
       or not has_table_privilege('service_role', 'public.' || v, 'select') then
      raise exception '%: the rights are not service_role only', v;
    end if;
  end loop;
  foreach v in array array['crm_lines_copy', 'crm_lines_next'] loop
    if exists (
         select 1
           from (select attnum, attname, atttypid, atttypmod from pg_attribute
                  where attrelid = 'public.crm_lines'::regclass and attnum > 0 and not attisdropped) a
           full join (select attnum, attname, atttypid, atttypmod from pg_attribute
                       where attrelid = ('public.' || v)::regclass and attnum > 0 and attnum <= 22 and not attisdropped) b
             using (attnum)
          where a.attname is distinct from b.attname or a.atttypid is distinct from b.atttypid
             or a.atttypmod is distinct from b.atttypmod) then
      raise exception '%: its first 22 columns are not the columns of crm_lines', v;
    end if;
  end loop;
  -- the same lines on both sides: none only in the copy, none only in the tickets, none read twice
  if exists (select 1 from public.ops_sales_compare_detail() d
              where d.what = 'line' and d.field in ('only_in_copy', 'only_in_tickets', 'copy_twice')) then
    raise exception 'the new reading and the copy do not hold the same lines: see db/checks/sales_compare.sql';
  end if;
  -- a merge chain is followed two steps (crm_client_now): none may be longer
  if exists (select 1 from public.crm_clients a join public.crm_clients b on b.client_id = a.merged_into
               join public.crm_clients c on c.client_id = b.merged_into where c.merged_into is not null) then
    raise exception 'a client record is merged three deep: crm_client_now would not follow it';
  end if;
end $$;

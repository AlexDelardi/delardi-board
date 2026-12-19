-- Rollback of 20261228_ops_w5_02b2_switch_readers: back to slice 5.2b step 1. One transaction. Then
-- notify pgrst, 'reload schema';
-- The screens read the CRM's copy of the sales again (crm_transactions, through crm_lines), as before the slice. No
-- service and no page goes back with it: crm-api reads crm_lines with the same columns either way, and the CRM page's
-- Russian labels for the new category words stay (harmless: they are not used once the copy's words are back).
--   * crm_lines reads the copy again (its text before the slice, which crm_lines_copy holds); crm_queue's brand count
--     reads crm_lines again (its text at commit 3f903e7). Both are replaced in place: same columns, same option and
--     rights.
--   * crm_lines_next goes back to the text of step 1 (archive/20261227_ops_w5_02b1_finish_reading.sql) and
--     crm_client_totals_next to the text of 5.2a (archive/20261226_ops_w5_02a_sales_side_by_side.sql), replaced in
--     place.
--   * crm_recompute_purchases, crm_merge, crm_set_state, crm_cockpit, cat_model_buyers, crm_insights, crm_health,
--     crm_attention_ids, crm_brand_canon, ops_sales_compare_detail and ops_sales_compare go back to their texts
--     before this slice (copied below from db/functions/ at commit 3f903e7), with their rights.
--   * DROPPED, the readers first: the views crm_sale_facts, crm_client_now and crm_lines_copy; the function
--     crm_category_word; the five indexes cat_variants_article_key, cat_article_alias_upper,
--     ops_ticket_lines_brand_lower, crm_transactions_brand_lower and crm_clients_merged_into.
--   * Every client's six stored figures are counted again from the copy (crm_recompute_purchases as it was).
-- Not undone, and harmless:
--   * a merge made while the slice was live left the merged record with empty figures; the count above gives it
--     what the copy holds under it (nothing: a merge moves the copy's lines to the survivor), so it stays empty;
--   * the till wrote the copy all along, so the copy holds every sale made while the slice was live; a sale the
--     copy never had (a ticket line with no line in the copy) is not in the copy's figures again, as before the slice.
-- Order of going back: run this file, then reload the REST schema. Safe to run twice.
begin;
set local lock_timeout = '5s';

-- ---------------------------------------------------------------------------------------------------------------
-- 1. The screens' purchase lines read the copy again (the text crm_lines had before this slice, the one
--    crm_lines_copy holds). crm_lines no longer reads crm_lines_next.
CREATE OR REPLACE VIEW public.crm_lines WITH (security_invoker='true') AS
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

-- the client list's brand count reads crm_lines again (the text of db/schema.sql at commit 3f903e7)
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
                           FROM public.crm_lines t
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

-- ---------------------------------------------------------------------------------------------------------------
-- 2. crm_lines_next as step 1 made it (archive/20261227_ops_w5_02b1_finish_reading.sql) and crm_client_totals_next
--    as 5.2a made it (archive/20261226_ops_w5_02a_sales_side_by_side.sql): they no longer read crm_sale_facts.
--    Same columns, so they are replaced in place and keep their option and rights.
create or replace view public.crm_lines_next with (security_invoker = true) as
select s.purchase_no                                                     as id,
       s.client_now                                                      as client_id,
       s.sold_on                                                         as sold_at,
       coalesce(case when coalesce(btrim(m.brand), '') = '' or lower(btrim(m.brand)) = 'unassigned' then null
                     when m.brand = coalesce(t.brand, s.brand_raw) then m.brand
                     else public.crm_brand_canon(m.brand) end,
                t.brand, s.brand_raw)                                    as brand,
       coalesce(nullif(btrim(m.retail_category), ''), t.category, m.category) as category,
       case when t.id is not null then t.item else s.item_name end       as item,
       s.qty,
       s.gross_uzs,
       s.discount_pct,
       s.net_uzs,
       s.seller                                                          as advisor,
       case when t.id is not null then t.article else s.article end      as article,
       t.import_batch,
       s.model_id                                                        as cat_model_id,
       d.variant_id                                                      as cat_variant_id,
       d.name_ru                                                         as cat_name_ru,
       d.name_en                                                         as cat_name_en,
       d.thumb_url                                                       as cat_thumb_url,
       s.line_id                                                         as ticket_line_id,
       case when t.id is not null then t.brand else s.brand_raw end      as brand_stored,
       s.ticket_id,
       s.ticket_no,
       'ticket'::text                                                    as origin,
       s.client_id                                                       as client_on_ticket,
       m.retail_category                                                 as category_catalogue,
       s.item_name                                                       as item_ticket,
       s.article                                                         as article_ticket,
       s.variant_id                                                      as variant_ticket
  from public.ops_sale_lines s
  left join public.crm_transactions t on t.ticket_line_id = s.line_id
  left join public.cat_models m on m.model_id = s.model_id
  left join lateral (select coalesce(s.variant_id, (public.cat_match_article(case when t.id is not null then t.article else s.article end)).variant_id) as variant_in) a on true
  left join lateral public.cat_txn_display(s.model_id, a.variant_in, case when t.id is not null then t.item else s.item_name end) d on true
 where s.counts and s.has_client
union all
select t.id,
       coalesce(nullif(c2.merged_into, ''), nullif(c.merged_into, ''), t.client_id),
       t.sold_at,
       coalesce(case when coalesce(btrim(m.brand), '') = '' or lower(btrim(m.brand)) = 'unassigned' then null
                     when m.brand = t.brand then t.brand
                     else public.crm_brand_canon(m.brand) end,
                t.brand),
       coalesce(nullif(btrim(m.retail_category), ''), t.category),
       t.item,
       t.qty,
       t.gross_uzs,
       t.discount_pct,
       t.net_uzs,
       t.advisor,
       t.article,
       t.import_batch,
       a.model_id,
       d.variant_id,
       d.name_ru,
       d.name_en,
       d.thumb_url,
       t.ticket_line_id,
       t.brand,
       null::uuid,
       null::text,
       case when t.sold_at < date '2023-01-01' then 'history' else 'unlinked' end,
       null::text,
       m.retail_category,
       null::text,
       null::text,
       null::text
  from public.crm_transactions t
  left join lateral public.cat_match_article(t.article) a on true
  left join public.cat_models m on m.model_id = a.model_id
  left join lateral public.cat_txn_display(a.model_id, a.variant_id, t.item) d on true
  left join public.crm_clients c on c.client_id = t.client_id
  left join public.crm_clients c2 on c2.client_id = nullif(c.merged_into, '')
 where t.ticket_line_id is null;

create or replace view public.crm_client_totals_next with (security_invoker = true) as
select n.client_id,
       sum(n.net_uzs)                                                    as lifetime_spend_uzs,
       nullif(count(distinct n.sold_at), 0)::int                         as purchase_occasions,
       sum(n.qty)::int                                                   as items_bought,
       min(n.sold_at)                                                    as first_purchase_at,
       max(n.sold_at)                                                    as last_purchase_at,
       nullif(count(distinct n.advisor), 0)::int                         as advisors_seen,
       count(*)::int                                                     as lines,
       (count(*) filter (where n.origin <> 'ticket'))::int               as history_lines,
       sum(n.net_uzs) filter (where n.origin <> 'ticket')                as history_net_uzs
  from public.crm_lines_next n
 group by n.client_id;

-- ---------------------------------------------------------------------------------------------------------------
-- 3. The fourteen functions, as they were before this slice (db/functions/ at commit 3f903e7)
-- ops_load_tickets: no client recount after a load
CREATE OR REPLACE FUNCTION public.ops_load_tickets(p jsonb, p_actor text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
 SET statement_timeout TO '120s'
AS $function$
declare
  v_t jsonb; v_l jsonb; v_no text; v_tid uuid; v_status text; v_sold_at date;
  v_seller_raw text; v_seller text; v_new ops_ticket_lines; v_old ops_ticket_lines;
  v_same boolean; v_n int; v_model text; v_variant text; v_pieces uuid[]; v_line record;
  v_old_sold_at date; v_remap boolean; v_piece uuid;
  n_new int := 0; n_changed int := 0; n_same int := 0; n_lines int := 0; n_pay int := 0; n_sold int := 0;
  n_crm int := 0; n_remap int := 0;
  v_unmapped text[] := '{}'; v_mixed text[] := '{}'; v_changed text[] := '{}'; v_unmatched text[] := '{}';
  v_ambiguous text[] := '{}';
  v_match jsonb := '{}'; v_last_run date; v_golive date; v_refused text[] := '{}';
  v_till uuid; v_till_ok text[] := '{}'; v_till_diff text[] := '{}';
begin
  if p_actor is null or btrim(p_actor) = '' then raise exception 'actor required'; end if;
  v_last_run := (select (max(run_at) at time zone 'Asia/Tashkent')::date from cat_import_runs);
  v_golive := (select go_live_date from pos_settings where id = 1);

  for v_t in select value from jsonb_array_elements(coalesce(p->'tickets', '[]'::jsonb)) loop
    v_no := v_t->>'ticket_no';
    v_sold_at := (v_t->>'sold_at')::date;
    -- a till sale carries this receipt's number: the same sale. It is compared, and never written a second time
    select ticket_id into v_till from ops_tickets
     where store_id = 1 and source = 'delardi' and status = 'posted' and upper(colibri_no) = upper(btrim(v_no));
    if v_till is not null then
      if pos_check_colibri(v_till, v_t) then v_till_ok := v_till_ok || v_no; else v_till_diff := v_till_diff || v_no; end if;
      continue;
    end if;
    -- from the go-live date the Delardi sales tool owns the tickets: the Colibri export may not write them
    if v_golive is not null and v_sold_at >= v_golive then
      v_refused := v_refused || v_no;
      continue;
    end if;

    -- seller: the lowest line_no's seller when lines carry one, else the ticket's; mapped alias first, then a rep's name
    v_seller_raw := coalesce(
      (select x->>'seller_raw' from jsonb_array_elements(coalesce(v_t->'lines', '[]'::jsonb)) x
        order by (x->>'line_no')::int limit 1),
      v_t->>'seller_raw');
    v_seller := coalesce(
      (select a.source_name from crm_rep_aliases a where lower(btrim(a.alias)) = lower(btrim(v_seller_raw))
        order by a.alias limit 1),
      (select s.source_name from crm_sales_reps s where s.source_name = btrim(v_seller_raw)));
    if v_seller is null and v_seller_raw is not null and not (btrim(v_seller_raw) = any (v_unmapped)) then
      v_unmapped := v_unmapped || btrim(v_seller_raw);
    end if;
    if (select count(distinct lower(btrim(x->>'seller_raw')))
          from jsonb_array_elements(coalesce(v_t->'lines', '[]'::jsonb)) x) > 1 then
      v_mixed := v_mixed || v_no;
    end if;

    select ticket_id, status, sold_at into v_tid, v_status, v_old_sold_at
      from ops_tickets where store_id = 1 and source = 'colibri' and ticket_no = v_no;

    if v_tid is null then
      insert into ops_tickets(store_id, source, ticket_no, sold_at, seller, seller_raw, client_raw, note, source_file)
      values (1, 'colibri', v_no, v_sold_at, v_seller, v_seller_raw, v_t->>'client_raw', v_t->>'note', v_t->>'source_file')
      returning ticket_id, status into v_tid, v_status;
      n_new := n_new + 1;
      v_same := false;
    else
      -- same content? A sold line that the export now shows with another serial or kind, or no longer shows, is kept
      -- as is (below); once its conflict review has been raised (same note, open or resolved) it counts as same.
      v_same := (select (t.sold_at, t.seller_raw, t.client_raw, t.note)
                        is not distinct from (v_sold_at, v_seller_raw, v_t->>'client_raw', v_t->>'note')
                   from ops_tickets t where t.ticket_id = v_tid)
        and not exists (
              select 1 from ops_ticket_lines o
               where o.ticket_id = v_tid
                 and not exists (select 1 from jsonb_array_elements(coalesce(v_t->'lines', '[]'::jsonb)) x
                                  where (x->>'line_no')::int = o.line_no)
                 and not (o.piece_id is not null and exists (
                            select 1 from ops_review r
                             where r.piece_id = o.piece_id and r.kind = 'ticket_conflict'
                               and (r.status = 'open'
                                    or r.note = format('ticket %s line %s sold this piece but is missing from the sales '
                                                       'export', v_no, o.line_no)))))
        and not exists (
              select 1 from jsonb_array_elements(coalesce(v_t->'lines', '[]'::jsonb)) x
               cross join lateral jsonb_populate_record(null::ops_ticket_lines,
                            x || jsonb_build_object('extra', jsonb_build_object('sk', x->'sk', 'vip', x->'vip'))) n
               where not exists (
                       select 1 from ops_ticket_lines o
                        where o.ticket_id = v_tid and o.line_no = n.line_no
                          and ((o.kind, o.article, o.colour, o.item_name, o.size, o.qty, o.price_list, o.price_current,
                                o.discount_pct, o.discount_amt, o.net, o.brand_raw, o.serial_raw,
                                -- the line's own seller (extra.seller) is not from the export: left out here, kept below
                                case when jsonb_typeof(o.extra) = 'object' then o.extra - 'seller' else o.extra end)
                               is not distinct from
                               (n.kind, n.article, n.colour, n.item_name, n.size, n.qty, n.price_list, n.price_current,
                                n.discount_pct, n.discount_amt, n.net, n.brand_raw, n.serial_raw, n.extra)
                               or (o.piece_id is not null
                                   and (upper(btrim(o.serial_raw)) is distinct from upper(btrim(n.serial_raw))
                                        or o.kind is distinct from n.kind)
                                   and exists (
                                         select 1 from ops_review r
                                          where r.piece_id = o.piece_id and r.kind = 'ticket_conflict'
                                            and (r.status = 'open'
                                                 or r.note = format('ticket %s line %s sold this piece but the sales '
                                                                    'export now shows serial %s (%s)', v_no, o.line_no,
                                                                    coalesce(n.serial_raw, 'none'), n.kind)))))))
        and not exists (
              (select method, amount from ops_ticket_payments where ticket_id = v_tid
               except all
               select x.method, x.amount::numeric(14,0)
                 from jsonb_to_recordset(coalesce(v_t->'payments', '[]'::jsonb)) x(method text, amount numeric))
              union all
              (select x.method, x.amount::numeric(14,0)
                 from jsonb_to_recordset(coalesce(v_t->'payments', '[]'::jsonb)) x(method text, amount numeric)
               except all
               select method, amount from ops_ticket_payments where ticket_id = v_tid));

      if v_same then
        n_same := n_same + 1;
        -- refresh the mappings: seller, and each line's model/variant (same per-run cache as below)
        v_remap := false;
        update ops_tickets set seller = v_seller, updated_at = now()
         where ticket_id = v_tid and seller is distinct from v_seller;
        if found then v_remap := true; end if;
        for v_old in select o.* from ops_ticket_lines o where o.ticket_id = v_tid order by o.line_no loop
          v_model := null; v_variant := null;
          if v_old.article is not null then
            if v_match ? v_old.article then
              v_model := v_match->v_old.article->>0; v_variant := v_match->v_old.article->>1;
            else
              select m.model_id, m.variant_id into v_model, v_variant from cat_match_article(v_old.article) m;
              if v_model is null then v_variant := null; end if;
              v_match := v_match || jsonb_build_object(v_old.article, jsonb_build_array(v_model, v_variant));
            end if;
          end if;
          if (v_old.model_id, v_old.variant_id) is distinct from (v_model, v_variant) then
            update ops_ticket_lines set model_id = v_model, variant_id = v_variant where line_id = v_old.line_id;
            v_remap := true;
          end if;
        end loop;
        if v_remap then n_remap := n_remap + 1; end if;
      else
        n_changed := n_changed + 1;
        v_changed := v_changed || v_no;
        -- moved to an earlier date after it sold pieces: flag each piece (the date is still updated)
        if v_sold_at < v_old_sold_at then
          for v_piece in
            select distinct o.piece_id from ops_ticket_lines o where o.ticket_id = v_tid and o.piece_id is not null
          loop
            insert into ops_review(piece_id, kind, note)
            select v_piece, 'ticket_conflict',
                   format('ticket %s date moved from %s to %s after it sold this piece', v_no,
                          to_char(v_old_sold_at, 'YYYY-MM-DD'), to_char(v_sold_at, 'YYYY-MM-DD'))
             where not exists (select 1 from ops_review r
                                where r.piece_id = v_piece and r.kind = 'ticket_conflict' and r.status = 'open');
          end loop;
        end if;
        update ops_tickets
           set sold_at = v_sold_at, seller = v_seller, seller_raw = v_seller_raw, client_raw = v_t->>'client_raw',
               note = v_t->>'note', source_file = v_t->>'source_file', updated_at = now()
         where ticket_id = v_tid;

        -- stored lines that vanished from the payload: sold lines stay and are flagged, others go
        for v_old in
          select o.* from ops_ticket_lines o
           where o.ticket_id = v_tid
             and not exists (select 1 from jsonb_array_elements(coalesce(v_t->'lines', '[]'::jsonb)) x
                              where (x->>'line_no')::int = o.line_no)
        loop
          if v_old.piece_id is null then
            select count(*) into v_n from crm_transactions where ticket_line_id = v_old.line_id;
            n_crm := n_crm + v_n;
            delete from ops_ticket_lines where line_id = v_old.line_id;
          else
            insert into ops_review(piece_id, kind, note)
            select v_old.piece_id, 'ticket_conflict',
                   format('ticket %s line %s sold this piece but is missing from the sales export', v_no, v_old.line_no)
             where not exists (select 1 from ops_review r
                                where r.piece_id = v_old.piece_id and r.kind = 'ticket_conflict' and r.status = 'open');
          end if;
        end loop;

        delete from ops_ticket_payments where ticket_id = v_tid;
      end if;
    end if;

    if not v_same then
      -- lines: insert new, update changed in place, keep sold lines whose serial or kind would change
      for v_l in select value from jsonb_array_elements(coalesce(v_t->'lines', '[]'::jsonb)) loop
        v_new := jsonb_populate_record(null::ops_ticket_lines,
                   v_l || jsonb_build_object('extra', jsonb_build_object('sk', v_l->'sk', 'vip', v_l->'vip')));
        v_model := null; v_variant := null;
        if v_new.article is not null then
          if v_match ? v_new.article then
            v_model := v_match->v_new.article->>0; v_variant := v_match->v_new.article->>1;
          else
            select m.model_id, m.variant_id into v_model, v_variant from cat_match_article(v_new.article) m;
            if v_model is null then v_variant := null; end if;
            v_match := v_match || jsonb_build_object(v_new.article, jsonb_build_array(v_model, v_variant));
          end if;
        end if;

        select * into v_old from ops_ticket_lines where ticket_id = v_tid and line_no = v_new.line_no;
        if not found then
          insert into ops_ticket_lines(ticket_id, line_no, kind, article, colour, item_name, size, model_id, variant_id,
                                       serial_raw, brand_raw, qty, price_list, price_current, discount_pct, discount_amt,
                                       net, extra)
          values (v_tid, v_new.line_no, v_new.kind, v_new.article, v_new.colour, v_new.item_name, v_new.size, v_model,
                  v_variant, v_new.serial_raw, v_new.brand_raw, v_new.qty, v_new.price_list, v_new.price_current,
                  v_new.discount_pct, v_new.discount_amt, v_new.net, v_new.extra);
          n_lines := n_lines + 1;
        elsif (v_old.kind, v_old.article, v_old.colour, v_old.item_name, v_old.size, v_old.qty, v_old.price_list,
               v_old.price_current, v_old.discount_pct, v_old.discount_amt, v_old.net, v_old.brand_raw, v_old.serial_raw,
               case when jsonb_typeof(v_old.extra) = 'object' then v_old.extra - 'seller' else v_old.extra end)
              is distinct from
              (v_new.kind, v_new.article, v_new.colour, v_new.item_name, v_new.size, v_new.qty, v_new.price_list,
               v_new.price_current, v_new.discount_pct, v_new.discount_amt, v_new.net, v_new.brand_raw, v_new.serial_raw,
               v_new.extra) then
          if v_old.piece_id is not null
             and (upper(btrim(v_old.serial_raw)) is distinct from upper(btrim(v_new.serial_raw))
                  or v_old.kind is distinct from v_new.kind) then
            insert into ops_review(piece_id, kind, note)
            select v_old.piece_id, 'ticket_conflict',
                   format('ticket %s line %s sold this piece but the sales export now shows serial %s (%s)',
                          v_no, v_old.line_no, coalesce(v_new.serial_raw, 'none'), v_new.kind)
             where not exists (select 1 from ops_review r
                                where r.piece_id = v_old.piece_id and r.kind = 'ticket_conflict' and r.status = 'open');
          else
            update ops_ticket_lines
               set kind = v_new.kind, article = v_new.article, colour = v_new.colour, item_name = v_new.item_name,
                   size = v_new.size, model_id = v_model, variant_id = v_variant, serial_raw = v_new.serial_raw,
                   brand_raw = v_new.brand_raw, qty = v_new.qty, price_list = v_new.price_list,
                   price_current = v_new.price_current, discount_pct = v_new.discount_pct,
                   discount_amt = v_new.discount_amt, net = v_new.net,
                   extra = case when jsonb_typeof(v_old.extra) = 'object' and v_old.extra ? 'seller'
                                then v_new.extra || jsonb_build_object('seller', v_old.extra -> 'seller')
                                else v_new.extra end
             where line_id = v_old.line_id;
            n_lines := n_lines + 1;
          end if;
        end if;
      end loop;

      insert into ops_ticket_payments(ticket_id, method, amount, raw)
      select v_tid, x.method, x.amount, x.raw
        from jsonb_to_recordset(coalesce(v_t->'payments', '[]'::jsonb)) x(method text, amount numeric, raw text);
      get diagnostics v_n = row_count;
      n_pay := n_pay + v_n;
    end if;

    -- piece rule: sale lines with a serial and no piece, on posted tickets
    if v_status = 'posted' then
      for v_line in
        select l.line_id, l.brand_raw, l.serial_raw from ops_ticket_lines l
         where l.ticket_id = v_tid and l.kind = 'sale' and l.serial_raw is not null and btrim(l.serial_raw) <> ''
           and l.piece_id is null
         order by l.line_no
      loop
        select array_agg(o.piece_id) into v_pieces
          from ops_pieces o join cat_import_runs c on c.id = o.last_seen_run
         where o.store_id = 1
           and ops_brand_key(o.brand) = ops_brand_key(v_line.brand_raw)
           and upper(btrim(o.serial)) = upper(btrim(v_line.serial_raw))
           and o.state not in ('sold', 'not_received')
           and v_sold_at >= (c.run_at at time zone 'Asia/Tashkent')::date;
        if cardinality(v_pieces) = 1 then
          update ops_ticket_lines set piece_id = v_pieces[1] where line_id = v_line.line_id;
          perform ops_apply_ticket_line(v_line.line_id, p_actor);
          if exists (select 1 from ops_pieces where piece_id = v_pieces[1] and sold_line_id = v_line.line_id) then
            n_sold := n_sold + 1;
          end if;
        elsif cardinality(v_pieces) > 1 and not (v_no = any (v_ambiguous)) then
          v_ambiguous := v_ambiguous || v_no;
        end if;
      end loop;

      if v_sold_at >= v_last_run and not (v_no = any (v_unmatched)) and exists (
           select 1 from ops_ticket_lines l
            where l.ticket_id = v_tid and l.kind = 'sale' and l.serial_raw is not null and btrim(l.serial_raw) <> ''
              and l.piece_id is null) then
        v_unmatched := v_unmatched || v_no;
      end if;
    end if;
  end loop;

  return jsonb_build_object(
    'tickets_new', n_new, 'tickets_changed', n_changed, 'tickets_same', n_same,
    'lines', n_lines, 'payments', n_pay, 'pieces_sold', n_sold,
    'sellers_unmapped', to_jsonb(v_unmapped), 'mixed_sellers', to_jsonb(v_mixed), 'changed', to_jsonb(v_changed),
    'sales_unmatched', to_jsonb(v_unmatched),
    'crm_links_cleared', n_crm, 'remapped', n_remap, 'pieces_ambiguous', to_jsonb(v_ambiguous),
    'refused_after_go_live', to_jsonb(v_refused),
    'till_matched', to_jsonb(v_till_ok), 'till_differs', to_jsonb(v_till_diff));
end $function$;
revoke execute on function public.ops_load_tickets(jsonb, text) from public, anon, authenticated;
grant execute on function public.ops_load_tickets(jsonb, text) to service_role;

-- ops_link_crm_tickets: no client recount after a load
CREATE OR REPLACE FUNCTION public.ops_link_crm_tickets(p_actor text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare n_linked int := 0; v_n int; v_pass int; n_changed int; v_changed jsonb; v_result jsonb;
begin
  if p_actor is null or btrim(p_actor) = '' then raise exception 'actor required'; end if;

  -- pass 1: article with colour suffix; pass 2: article alone (on what pass 1 left)
  for v_pass in 1..2 loop
    with crm as (
      select c.id, c.sold_at::date d, upper(btrim(c.article)) a, c.net_uzs amt,
             row_number() over (partition by c.sold_at::date, upper(btrim(c.article)), c.net_uzs order by c.id) rn
        from crm_transactions c
       where c.ticket_line_id is null and c.article is not null and c.net_uzs is not null
    ), lines as (
      select x.line_id, x.d, x.a, x.amt,
             row_number() over (partition by x.d, x.a, x.amt
                                order by x.store_id, x.ticket_no, x.line_no, x.line_id) rn
        from (select l.line_id, t.sold_at d, t.store_id, t.ticket_no, l.line_no,
                     upper(btrim(case when v_pass = 1 then l.article || ' ' || l.colour else l.article end)) a,
                     case l.kind when 'refund' then -l.net else l.net end amt
                from ops_ticket_lines l join ops_tickets t using (ticket_id)
               where t.source = 'colibri' and l.article is not null and l.net is not null
                 and (v_pass = 2 or l.colour is not null)
                 and not exists (select 1 from crm_transactions u where u.ticket_line_id = l.line_id)) x
    )
    update crm_transactions c set ticket_line_id = p.line_id
      from (select crm.id, lines.line_id from crm join lines using (d, a, amt, rn)) p
     where c.id = p.id;
    get diagnostics v_n = row_count;
    n_linked := n_linked + v_n;
  end loop;
  -- a ticket line just linked takes the number of its line in the copy (one purchase, one number)
  update ops_ticket_lines l set purchase_no = c.id
    from crm_transactions c
   where c.ticket_line_id = l.line_id and l.purchase_no <> c.id;

  -- client recompute for every Colibri ticket with linked lines (crm_transactions.client_id is not null)
  with u as (
    update ops_tickets t set client_id = k.client_id, updated_at = now()
      from (select l.ticket_id,
                   case when count(distinct c.client_id) = 1 then min(c.client_id) end client_id
              from crm_transactions c join ops_ticket_lines l on l.line_id = c.ticket_line_id
             group by l.ticket_id) k
     where t.ticket_id = k.ticket_id and t.source = 'colibri' and t.client_id is distinct from k.client_id
    returning t.ticket_no)
  select count(*), coalesce(jsonb_agg(ticket_no order by ticket_no), '[]'::jsonb) into n_changed, v_changed from u;

  v_result := jsonb_build_object(
    'linked', n_linked,
    'tickets_client_changed', n_changed,
    'tickets_client_changed_list', v_changed,
    'tickets_with_client', (select count(*) from ops_tickets where source = 'colibri' and client_id is not null),
    'tickets_mixed_clients', (
      select coalesce(jsonb_agg(ticket_no order by ticket_no), '[]'::jsonb)
        from (select t.ticket_no
                from crm_transactions c join ops_ticket_lines l on l.line_id = c.ticket_line_id
                join ops_tickets t using (ticket_id)
               where t.source = 'colibri'
               group by t.ticket_id, t.ticket_no having count(distinct c.client_id) > 1) m),
    'crm_unlinked_2023plus', (select count(*) from crm_transactions
                               where ticket_line_id is null and sold_at >= date '2023-01-01'),
    'lines_unlinked', (select count(*) from ops_ticket_lines l join ops_tickets t using (ticket_id)
                        where t.source = 'colibri'
                          and not exists (select 1 from crm_transactions c where c.ticket_line_id = l.line_id)));

  insert into ops_link_runs(actor, result) values (p_actor, v_result);
  return v_result;
end $function$;
revoke execute on function public.ops_link_crm_tickets(text) from public, anon, authenticated;
grant execute on function public.ops_link_crm_tickets(text) to service_role;

-- pos_void_ticket: refreshes only the clients of the copy's lines it deletes
CREATE OR REPLACE FUNCTION public.pos_void_ticket(p_ticket uuid, p_reason text, p_actor text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare
  t        ops_tickets%rowtype;
  v_reason text := nullif(btrim(p_reason), '');
  v_actor  text := coalesce(nullif(btrim(p_actor), ''), 'unknown');
  pc       record;
  n        int := 0;
  v_ids    text[];
begin
  select * into t from ops_tickets where ticket_id = p_ticket for update;
  if not found then raise exception 'ticket % not found', p_ticket; end if;
  if t.source not in ('delardi', 'training') then raise exception 'only sales from this tool can be voided'; end if;
  if t.status = 'void' then raise exception 'already void'; end if;
  if v_reason is null then raise exception 'give a reason'; end if;

  update ops_tickets
     set status = 'void', void_reason = v_reason, voided_by = v_actor, voided_at = now(), updated_at = now()
   where ticket_id = p_ticket;

  if t.source = 'delardi' then
    -- pieces locked in piece_id order (as posting does)
    perform 1 from ops_pieces
     where piece_id in (select piece_id from ops_ticket_lines where ticket_id = p_ticket and piece_id is not null)
     order by piece_id for update;
    for pc in select o.piece_id
                from ops_ticket_lines l
                join ops_pieces o on o.piece_id = l.piece_id and o.state = 'sold' and o.sold_line_id = l.line_id
               where l.ticket_id = p_ticket
               order by o.piece_id loop
      update ops_pieces
         set state = 'in_stock', state_since = now(), sold_line_id = null, updated_at = now()
       where piece_id = pc.piece_id;
      insert into ops_piece_events(piece_id, from_state, to_state, reason, ref_kind, ref_id, actor)
      values (pc.piece_id, 'sold', 'in_stock', 'void: ' || v_reason, 'ticket', t.ticket_no, v_actor);
      n := n + 1;
    end loop;

    with del as (
      delete from crm_transactions
       where ticket_line_id in (select line_id from ops_ticket_lines where ticket_id = p_ticket)
      returning client_id)
    select array_agg(distinct client_id) into v_ids from del;
    if v_ids is not null then perform crm_recompute_purchases(v_ids); end if;
  end if;

  return jsonb_build_object('ticket_no', t.ticket_no, 'pieces_returned', n);
end $function$;
revoke execute on function public.pos_void_ticket(uuid, text, text) from public, anon, authenticated;
grant execute on function public.pos_void_ticket(uuid, text, text) to service_role;

-- crm_recompute_purchases: counts the copy again
CREATE OR REPLACE FUNCTION public.crm_recompute_purchases(p_ids text[])
 RETURNS void
 LANGUAGE sql
 SET search_path TO 'public', 'pg_temp'
AS $function$
  update crm_clients c set
    lifetime_spend_uzs = a.net, purchase_occasions = a.occ, items_bought = a.items,
    first_purchase_at = a.f, last_purchase_at = a.l, advisors_seen = a.adv
  from (select x.id,
               sum(t.net_uzs) net, nullif(count(distinct t.sold_at), 0)::int occ, sum(t.qty)::int items,
               min(t.sold_at) f, max(t.sold_at) l, nullif(count(distinct t.advisor), 0)::int adv
        from unnest(p_ids) x(id) left join crm_transactions t on t.client_id = x.id
        group by x.id) a
  where c.client_id = a.id
$function$;
revoke execute on function public.crm_recompute_purchases(text[]) from public, anon, authenticated;
grant execute on function public.crm_recompute_purchases(text[]) to service_role;

-- crm_merge: counts the survivor from the copy again (the merged record keeps its figures)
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

  update crm_clients c set
    lifetime_spend_uzs = a.net, purchase_occasions = a.occ, items_bought = a.items,
    first_purchase_at = a.f, last_purchase_at = a.l, advisors_seen = a.adv
  from (select sum(net_uzs) as net, count(distinct sold_at)::int as occ, sum(qty)::int as items,
               min(sold_at) as f, max(sold_at) as l, count(distinct advisor)::int as adv
        from crm_transactions where client_id = p_keep) a
  where c.client_id = p_keep and a.occ > 0;

  update crm_clients set
    name_flag   = case when name_flag   = 'rule' then 'none' else name_flag end,
    phone_flag  = case when phone_flag  = 'rule' then 'none' else phone_flag end,
    gender_flag = case when gender_flag = 'rule' then 'none' else gender_flag end,
    dob_flag    = case when dob_flag    = 'rule' then 'none' else dob_flag end
  where client_id = p_keep;
  perform crm_recompute_flags(p_keep);

  update crm_clients set record_state = 'merged', merged_into = p_keep,
    state_reason = v_reason, state_by = p_actor, state_at = now()
  where client_id = p_drop;

  insert into crm_events (client_id, actor, action, new_value, note) values
    (p_drop, p_actor, 'merged_into', p_keep, coalesce(v_reason, 'Same person as ' || p_keep || '.')),
    (p_keep, p_actor, 'merged_from', p_drop, coalesce(v_reason, 'Same person as ' || p_drop || '.') ||
       ' ' || cardinality(v_tx) || ' purchase line(s) moved here.');
  perform crm_recompute_segments('merge');
end $function$;
revoke execute on function public.crm_merge(text, text, text, text) from public, anon, authenticated;
grant execute on function public.crm_merge(text, text, text, text) to service_role;

-- crm_set_state: the delete guard reads the copy
CREATE OR REPLACE FUNCTION public.crm_set_state(p_id text, p_state text, p_reason text, p_actor text)
 RETURNS void
 LANGUAGE plpgsql
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare r crm_clients%rowtype; v_reason text := crm_blank(p_reason); v_conflicts int;
begin
  select * into r from crm_clients where client_id = p_id for update;
  if not found then perform crm_fail('No record with that reference.'); end if;
  if r.record_state = 'merged' then perform crm_fail('This record was merged into another one and cannot be changed.'); end if;
  if p_state not in ('open','confirmed','parked','deleted') then perform crm_fail('Unknown record state.'); end if;
  if p_state = r.record_state then perform crm_fail('The record is already in that state.'); end if;
  -- wave 3.4: a record with purchases is never deleted (the purchases would vanish from the totals with it); merge it
  -- into the right record or set it aside instead. The row lock above and the purchase lines' foreign key keep a
  -- purchase from arriving between this check and the update.
  if p_state = 'deleted' and exists (select 1 from crm_transactions t where t.client_id = p_id) then
    perform crm_fail('This client has purchases, so the record cannot be deleted. Merge it into the right record, or set it aside.');
  end if;
  if r.record_state in ('deleted','to_delete') and p_state <> 'open' then
    perform crm_fail('This record is deleted. Restore it before changing it.');
  end if;
  if p_state in ('parked','deleted') and (v_reason is null or char_length(v_reason) < 3) then
    perform crm_fail('Give a short reason.');
  end if;
  if v_reason is not null and char_length(v_reason) > 300 then perform crm_fail('Keep the reason under 300 characters.'); end if;
  if p_state = 'confirmed' then
    select count(*) into v_conflicts from (values (r.name_flag),(r.phone_flag),(r.gender_flag),(r.dob_flag)) v(f) where f = 'conflict';
    if v_conflicts > 0 then perform crm_fail('Settle every field where the sources differ before marking the record checked.'); end if;
  end if;

  update crm_clients set
    record_state = p_state,
    state_reason = case when p_state in ('parked','deleted') then v_reason end,
    state_by = p_actor, state_at = now(),
    reviewed_by = case when p_state = 'confirmed' then p_actor end,
    reviewed_at = case when p_state = 'confirmed' then now() end
  where client_id = p_id;

  insert into crm_events (client_id, actor, action, field, old_value, new_value, note)
  values (p_id, p_actor, 'state_changed', 'record_state', r.record_state, p_state, v_reason);
  if r.record_type = 'client' and (p_state = 'deleted' or r.record_state in ('deleted','to_delete')) then
    perform crm_recompute_segments('state');
  end if;
end $function$;
revoke execute on function public.crm_set_state(text, text, text, text) from public, anon, authenticated;
grant execute on function public.crm_set_state(text, text, text, text) to service_role;

-- crm_cockpit: the follow-ups read the copy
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
      from crm_transactions t join mine m on m.client_id = t.client_id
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

-- cat_model_buyers: "who bought this" reads the copy
CREATE OR REPLACE FUNCTION public.cat_model_buyers(p_model text)
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
  select coalesce(jsonb_agg(r order by r->>'sold_at' desc, (r->>'id')::bigint desc), '[]'::jsonb)
  from (
    select jsonb_build_object(
      'id', t.id,
      'sold_at', t.sold_at,
      'client_id', coalesce(nullif(c.merged_into, ''), t.client_id),
      'client_name', coalesce(qm.display_name, q.display_name),
      'related_party', coalesce(c.related_party, false),
      'seller', coalesce(rp.label, t.advisor),
      'variant_id', t.cat_variant_id,
      'size', l.size,
      'serial', l.serial_raw,
      'qty', t.qty,
      'net_uzs', t.net_uzs,
      'ticket_id', k.ticket_id,
      'ticket_no', coalesce(k.display_no, k.ticket_no),
      'refund', coalesce(l.kind = 'refund', false) or coalesce(t.qty, 0) < 0) r
    from crm_transactions t
    left join crm_clients c on c.client_id = t.client_id
    left join crm_queue q on q.client_id = t.client_id
    left join crm_queue qm on qm.client_id = nullif(c.merged_into, '')
    left join crm_sales_reps rp on rp.source_name = t.advisor
    left join ops_ticket_lines l on l.line_id = t.ticket_line_id
    left join ops_tickets k on k.ticket_id = l.ticket_id
    where t.cat_model_id = p_model
      and (k.ticket_id is null or (k.status = 'posted' and k.source <> 'training'))
  ) x
$function$;
revoke execute on function public.cat_model_buyers(text) from public, anon, authenticated;
grant execute on function public.cat_model_buyers(text) to service_role;

-- crm_insights: reads crm_lines (the copy again)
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
  from crm_lines t join cl on cl.client_id = t.client_id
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

-- crm_health: reads crm_lines (the copy again)
CREATE OR REPLACE FUNCTION public.crm_health()
 RETURNS jsonb
 LANGUAGE sql
 STABLE
 SET search_path TO 'public', 'pg_temp'
AS $function$
  -- wave 3.4: only the columns read here, so the queue's per-client brand count (brands_bought) is not computed
  with q as (select q.review_status, q.reviewed_at, c.name_flag, c.phone_flag, c.gender_flag, c.dob_flag
             from crm_queue q join crm_clients c using (client_id)),
  live as (select * from q where review_status not in ('merged','deleted','lead')),
  f as (
    select 'name' field, name_flag flag from live union all
    select 'phone', phone_flag from live union all
    select 'gender', gender_flag from live union all
    select 'dob', dob_flag from live
  ),
  keys(k, ord) as (values ('duplicates',1),('changed_after_check',2),('new_from_refresh',3),('shared_active',4),
                          ('no_phone',5),('no_dob',6),('initials_only',7),('brand_unassigned',8),('telegram_to_confirm',9)),
  raw as (
    select 'contact_channel' f, channel_raw v from crm_clients union all
    select 'purchase_for', purchase_for_raw from crm_clients union all
    select 'awareness_source', awareness_source_raw from crm_clients union all
    select 'online_interest', online_interest_raw from crm_clients union all
    select 'brand_preference', brand_preference_raw from crm_clients
  )
  select jsonb_build_object(
    'as_of', (now() at time zone 'Asia/Tashkent')::date,
    'status', (select jsonb_build_object(
        'records', count(*) filter (where review_status not in ('merged','deleted','lead')),
        'decision', count(*) filter (where review_status = 'decision'),
        'confirm', count(*) filter (where review_status = 'confirm'),
        'clean', count(*) filter (where review_status = 'clean'),
        'checked', count(*) filter (where review_status = 'checked'),
        'set_aside', count(*) filter (where review_status = 'set_aside'),
        'done', count(*) filter (where review_status in ('clean','checked')),
        'deleted', count(*) filter (where review_status = 'deleted'),
        'merged', count(*) filter (where review_status = 'merged'),
        'leads', count(*) filter (where review_status = 'lead'),
        'reviewed', count(*) filter (where reviewed_at is not null and review_status not in ('merged','deleted','lead')))
      from q),
    'fields', (select jsonb_object_agg(field, j) from (
        select field, jsonb_build_object(
          'settled', count(*) filter (where flag in ('agreed','client','delardi','manual','rule')),
          'conflict', count(*) filter (where flag = 'conflict'),
          'gap', count(*) filter (where flag = 'gap'),
          'none', count(*) filter (where flag = 'none' or flag is null)) j
        from f group by field) x),
    'trend', (select coalesce(jsonb_agg(jsonb_build_object('day', day, 'records', records, 'decision', decision,
                'confirm', confirm, 'done', done, 'set_aside', set_aside) order by day), '[]'::jsonb)
              from crm_health_snapshots where day >= (now() at time zone 'Asia/Tashkent')::date - 180),
    'activity', (select coalesce(jsonb_agg(jsonb_build_object('day', d, 'records', n) order by d), '[]'::jsonb) from (
        select (at at time zone 'Asia/Tashkent')::date d, count(distinct client_id) n from crm_events
        where at >= now() - interval '60 days'
          and action in ('field_resolved','field_reset','single_source_accepted','state_changed','merged_from',
                         'duplicate_cleared','note','do_not_contact_set','contact_note_set','referred_by_set',
                         'telegram_linked','telegram_rejected','missed_demand_set')
          and actor <> 'system'
        group by 1) a),
    'attention', (select jsonb_agg(jsonb_build_object('key', k, 'count', cardinality(ids),
                     'spend', (select coalesce(sum(lifetime_spend_uzs), 0) from crm_clients where client_id = any(ids))) order by ord)
                  from (select k, ord, crm_attention_ids(k) ids from keys) a),
    'lines', (select jsonb_build_object(
        'total', count(*), 'no_brand', count(*) filter (where brand = 'Unassigned'),
        'no_brand_spend', coalesce(sum(net_uzs) filter (where brand = 'Unassigned'), 0),
        'no_category', count(*) filter (where category is null or category = 'Unassigned'),
        'no_seller', count(*) filter (where advisor is null)) from crm_lines),   -- wave 3.4: the brand as the CRM shows it
    'unmapped', (select count(distinct (f, v)) from raw
                 where v is not null and not exists (select 1 from crm_value_mappings m where m.field = raw.f and m.raw_value = raw.v)),
    'refresh', jsonb_build_object(
        'staged', (select jsonb_build_object('id', id, 'created_at', created_at, 'period_from', period_from, 'period_to', period_to,
                     'to_decide', summary->'to_decide')
                   from crm_import_batches where status = 'staged' order by id desc limit 1),
        'last', (select jsonb_build_object('id', id, 'decided_at', decided_at, 'period_from', period_from, 'period_to', period_to,
                   'report_date', report_date, 'applied', summary->'applied')
                 from crm_import_batches where status = 'applied' order by id desc limit 1))
  )
$function$;
revoke execute on function public.crm_health() from public, anon, authenticated;
grant execute on function public.crm_health() to service_role;

-- crm_attention_ids: reads crm_lines (the copy again)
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
    select distinct t.client_id from crm_lines t join q using (client_id)   -- wave 3.4: the brand as the CRM shows it
    where p_key = 'brand_unassigned' and t.brand = 'Unassigned'
    union all
    select s.id from crm_telegram_chats ch, unnest(ch.suggested_ids) s(id)
    where p_key = 'telegram_to_confirm' and ch.link_status = 'suggested' and exists (select 1 from q where q.client_id = s.id)
  ) x
$function$;
revoke execute on function public.crm_attention_ids(text) from public, anon, authenticated;
grant execute on function public.crm_attention_ids(text) to service_role;

-- crm_brand_canon: looks a brand up in the copy only
CREATE OR REPLACE FUNCTION public.crm_brand_canon(p text)
 RETURNS text
 LANGUAGE sql
 STABLE
 SET search_path TO 'public', 'pg_temp'
AS $function$
  select case
    when k is null then null
    when k in ('hublot') then 'Hublot'
    when k in ('bulgari', 'bvlgari') then 'Bulgari'
    when k in ('gp', 'girard perregaux', 'girard-perregaux', 'girardperregaux') then 'Girard-Perregaux'
    when k in ('messika') then 'Messika'
    when k in ('stephen webster') then 'Stephen Webster'
    when k in ('leo pizzo') then 'Leo Pizzo'
    when k in ('dinh van') then 'Dinh Van'
    when k in ('gerald charles') then 'Gerald Charles'
    when k in ('fabio collection', 'fabio') then 'Fabio Collection'
    else coalesce((select brand from crm_transactions where lower(brand) = k and brand <> 'Unassigned' limit 1), initcap(btrim(p)))
  end
  from (select nullif(lower(btrim(regexp_replace(coalesce(p, ''), '\s+', ' ', 'g'))), '') as k) x
$function$;
revoke execute on function public.crm_brand_canon(text) from public, anon, authenticated;
grant execute on function public.crm_brand_canon(text) to service_role;

-- ops_sales_compare_detail: compares crm_lines (the copy again) with crm_lines_next
CREATE OR REPLACE FUNCTION public.ops_sales_compare_detail()
 RETURNS TABLE(what text, field text, id bigint, ticket_line_id uuid, client_id text, day date, brand text)
 LANGUAGE sql
 STABLE
 SET search_path TO 'public', 'pg_temp'
AS $function$
  -- Where the CRM's copy of the sales (crm_lines) and the reading from the tickets (crm_lines_next) differ.
  -- One row per difference: what it is about (line, client, day, brand), the field, and the ids to find it.
  -- No name and no amount is returned. Read-only. The counts of these rows are ops_sales_compare().
  with o as (select * from crm_lines),
       n as (select * from crm_lines_next),
       j as (select o.id, n.ticket_line_id, n.client_id, n.origin,
                    o.client_id o_client, o.sold_at o_sold, n.sold_at n_sold, o.brand o_brand, n.brand n_brand,
                    o.qty o_qty, n.qty n_qty, o.gross_uzs o_gross, n.gross_uzs n_gross,
                    o.discount_pct o_disc, n.discount_pct n_disc, o.net_uzs o_net, n.net_uzs n_net,
                    o.advisor o_adv, n.advisor n_adv, o.cat_model_id o_model, n.cat_model_id n_model
               from o join n on n.id = o.id),
       -- what the screens show beside the sale's facts: the copy's stored value against the new reading's.
       -- The CRM's own category is put in the Catalogue's words first ('Necklace / Pendant' is 'necklace').
       shown as (select o.id, n.ticket_line_id, n.client_id,
                        case lower(btrim(o.category)) when 'necklace / pendant' then 'necklace'
                             else lower(btrim(o.category)) end o_cat, lower(btrim(n.category)) n_cat,
                        o.cat_variant_id o_var, n.cat_variant_id n_var,
                        o.cat_name_ru o_ru, n.cat_name_ru n_ru, o.cat_name_en o_en, n.cat_name_en n_en,
                        o.cat_thumb_url o_pic, n.cat_thumb_url n_pic,
                        (select lower(btrim(m.category)) from cat_models m where m.model_id = n.cat_model_id) broad
                   from o join n on n.id = o.id),
       -- what a ticket line holds beside what the copy holds (the copy's wording is shown until it is frozen)
       side as (select n.id, n.ticket_line_id, n.client_id, n.item, n.item_ticket, n.article, n.article_ticket
                  from n where n.origin = 'ticket'),
       od as (select sold_at, count(*) lines, sum(net_uzs) net, sum(qty) qty from o group by 1),
       nd as (select sold_at, count(*) lines, sum(net_uzs) net, sum(qty) qty from n group by 1),
       ob as (select coalesce(o.brand, '') brand, count(*) lines, sum(net_uzs) net from o group by 1),
       nb as (select coalesce(n.brand, '') brand, count(*) lines, sum(net_uzs) net from n group by 1)
  -- lines the two do not share
  select 'line', 'only_in_copy', o.id, o.ticket_line_id, o.client_id, null::date, null::text
    from o where not exists (select 1 from n where n.id = o.id)
  union all
  -- (a ticket line always has a number now, so "the copy lacks it" is: no line of the copy with that number)
  select 'line', 'only_in_tickets', n.id, n.ticket_line_id, n.client_id, null, null
    from n where n.origin = 'ticket' and not exists (select 1 from o where o.id = n.id)
  union all
  select 'line', 'copy_twice', n.id, n.ticket_line_id, n.client_id, null, null
    from n where n.ticket_line_id in (select x.ticket_line_id from n x where x.ticket_line_id is not null
                                       group by 1 having count(*) > 1)
  union all
  select 'line', 'unlinked', n.id, null, n.client_id, null, null from n where n.origin = 'unlinked'
  -- the sale's facts, line by line
  union all
  select 'line', f.field, j.id, j.ticket_line_id, j.client_id, null, null
    from j cross join lateral (values
           ('client',   j.o_client is distinct from j.client_id),
           ('date',     j.o_sold   is distinct from j.n_sold),
           ('brand',    j.o_brand  is distinct from j.n_brand),
           ('qty',      j.o_qty    is distinct from j.n_qty),
           ('gross',    j.o_gross  is distinct from j.n_gross),
           ('discount', coalesce(j.o_disc, 0) <> coalesce(j.n_disc, 0)),
           ('discount_empty_or_zero', j.o_disc is distinct from j.n_disc and coalesce(j.o_disc, 0) = coalesce(j.n_disc, 0)),
           ('net',      j.o_net    is distinct from j.n_net),
           ('seller',   nullif(btrim(j.o_adv), '') is distinct from nullif(btrim(j.n_adv), '')),
           ('model',    j.o_model  is distinct from j.n_model)) f(field, differs)
   where f.differs
  -- what the screens show: category (the Catalogue's type wins, owner's decision 18 Dec 2026, so a difference
  -- here is the wording the CRM will change to), colour, the two names and the picture
  union all
  select 'line', f.field, s.id, s.ticket_line_id, s.client_id, null, null
    from shown s cross join lateral (values
           -- category_broad: the copy holds the design's broad category (watch, jewellery, accessory), as the till
           -- writes it, where the new reading shows the type (ring, necklace ...). Expected: more detail, no fault.
           ('category', s.o_cat is distinct from s.n_cat and s.o_cat is distinct from s.broad),
           ('category_broad', s.o_cat is distinct from s.n_cat and s.o_cat is not distinct from s.broad),
           ('colour',   s.o_var is distinct from s.n_var),
           ('name_ru',  nullif(btrim(s.o_ru), '') is distinct from nullif(btrim(s.n_ru), '')),
           ('name_en',  nullif(btrim(s.o_en), '') is distinct from nullif(btrim(s.n_en), '')),
           ('picture',  nullif(btrim(s.o_pic), '') is distinct from nullif(btrim(s.n_pic), ''))) f(field, differs)
   where f.differs
  -- the wording the ticket holds beside the copy's
  union all
  select 'line', f.field, s.id, s.ticket_line_id, s.client_id, null, null
    from side s cross join lateral (values
           ('item',     nullif(btrim(s.item), '') is distinct from nullif(btrim(s.item_ticket), '')),
           ('article',  upper(btrim(s.article)) is distinct from upper(btrim(s.article_ticket)))) f(field, differs)
   where f.differs
  -- the six stored figures of a client record against a fresh count
  union all
  select 'client', f.field, null, null, c.client_id, null, null
    from crm_clients c join crm_client_totals_next t on t.client_id = c.client_id
    cross join lateral (values
           ('spend',        c.lifetime_spend_uzs is distinct from t.lifetime_spend_uzs),
           ('visits',       c.purchase_occasions is distinct from t.purchase_occasions),
           ('items',        c.items_bought       is distinct from t.items_bought),
           ('first',        c.first_purchase_at  is distinct from t.first_purchase_at),
           ('last',         c.last_purchase_at   is distinct from t.last_purchase_at),
           ('sellers_seen', coalesce(c.advisors_seen, 0) <> coalesce(t.advisors_seen, 0)),
           ('sellers_seen_empty_or_zero', c.advisors_seen is distinct from t.advisors_seen
                                          and coalesce(c.advisors_seen, 0) = coalesce(t.advisors_seen, 0))) f(field, differs)
   where f.differs
  union all
  select 'client', 'stored_without_lines', null, null, c.client_id, null, null
    from crm_clients c
   where c.record_state is distinct from 'merged'
     and (coalesce(c.lifetime_spend_uzs, 0) <> 0 or coalesce(c.purchase_occasions, 0) <> 0 or coalesce(c.items_bought, 0) <> 0
          or c.first_purchase_at is not null or c.last_purchase_at is not null or coalesce(c.advisors_seen, 0) <> 0)
     and not exists (select 1 from crm_client_totals_next t where t.client_id = c.client_id)
  -- day by day and brand by brand
  union all
  select 'day', f.field, null, null, null, coalesce(od.sold_at, nd.sold_at), null
    from od full join nd using (sold_at)
    cross join lateral (values ('lines', od.lines is distinct from nd.lines), ('net', od.net is distinct from nd.net),
                               ('qty', od.qty is distinct from nd.qty)) f(field, differs)
   where f.differs
  union all
  select 'brand', f.field, null, null, null, null, nullif(brand, '')
    from ob full join nb using (brand)
    cross join lateral (values ('lines', ob.lines is distinct from nb.lines), ('net', ob.net is distinct from nb.net)) f(field, differs)
   where f.differs
$function$;
revoke execute on function public.ops_sales_compare_detail() from public, anon, authenticated;
grant execute on function public.ops_sales_compare_detail() to service_role;

-- ops_sales_compare: counts crm_lines
CREATE OR REPLACE FUNCTION public.ops_sales_compare()
 RETURNS jsonb
 LANGUAGE sql
 STABLE
 SET search_path TO 'public', 'pg_temp'
AS $function$
  -- One answer of counts: the size of both readings, and how many differences of each kind
  -- ops_sales_compare_detail() lists. A kind with no difference is not named. Read-only.
  select jsonb_build_object(
    'copy_lines',      (select count(*) from crm_lines),
    'next_lines',      (select count(*) from crm_lines_next),
    'next_from_tickets', (select count(*) from crm_lines_next where origin = 'ticket'),
    'next_history',    (select count(*) from crm_lines_next where origin = 'history'),
    'ticket_lines_counted', (select count(*) from ops_sale_lines where counts),
    'ticket_lines_no_client', (select count(*) from ops_sale_lines where counts and not has_client),
    'tickets_of_merged_clients', (select count(distinct ticket_id) from ops_sale_lines where client_merged),
    'clients_with_lines', (select count(*) from crm_client_totals_next),
    'differences', coalesce((select jsonb_object_agg(k, n order by k)
                               from (select what || '.' || field k, count(*) n
                                       from ops_sales_compare_detail() group by 1) d), '{}'::jsonb))
$function$;
revoke execute on function public.ops_sales_compare() from public, anon, authenticated;
grant execute on function public.ops_sales_compare() to service_role;

-- ---------------------------------------------------------------------------------------------------------------
-- 4. What the slice added, the readers first: nothing reads these any more
drop view if exists public.crm_sale_facts;
drop view if exists public.crm_client_now;
drop view if exists public.crm_lines_copy;
drop function if exists public.crm_category_word(text, text, text);
-- The five indexes stay: dropping one would lock the till's tables, and they are harmless to the old state
-- (the old brand helper uses one of them).

-- ---------------------------------------------------------------------------------------------------------------
-- 5. The stored figures, counted from the copy again
select set_config('crm.system_recompute', 'on', true);
select public.crm_recompute_purchases(array(select client_id from public.crm_clients));
select set_config('crm.system_recompute', 'off', true);
select public.crm_recompute_segments('daily', 'Sales read from the copy again (undo of wave 5, slice 5.2b step 2).');

-- ---------------------------------------------------------------------------------------------------------------
-- End check: the slice's objects are gone; the views read with the caller's rights and are open to service_role
-- only; crm_lines reads the copy again
do $$
declare v text;
begin
  foreach v in array array['crm_sale_facts', 'crm_client_now', 'crm_lines_copy'] loop
    if to_regclass('public.' || v) is not null then raise exception '%: still there', v; end if;
  end loop;
  if to_regprocedure('public.crm_category_word(text, text, text)') is not null then
    raise exception 'crm_category_word: still there';
  end if;
  foreach v in array array['crm_lines', 'crm_lines_next', 'crm_client_totals_next', 'crm_queue'] loop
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
  if (select count(*) from public.crm_lines) <> (select count(*) from public.crm_transactions) then
    raise exception 'crm_lines does not read the copy';
  end if;
end $$;

commit;

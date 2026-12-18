-- Sales, wave 5, slice 2, part A (5.2a): the new way to read sales, from the tickets, next to the CRM's copy.
-- Like every migration here, this file has no "begin" and "commit" of its own. In the Supabase SQL Editor run the
-- paste db/dev/make_paste.sh makes of it (one transaction, then  notify pgrst, 'reload schema';).
set local lock_timeout = '5s';

-- Today a sale is written twice: on the ticket (ops_tickets, ops_ticket_lines) and, when the ticket has a client,
-- as a copy in the CRM's purchase list (crm_transactions, read through the view crm_lines). This migration adds
-- three views and two functions that read the same sales from the tickets, and a comparison of the two.
--
-- What changes for people: nothing. No screen, service or function reads the new objects yet. Every writer of
-- crm_transactions keeps writing it. No data, table, column, trigger or existing function changes. The switch of
-- the readers is a later slice (5.2b), after the comparison is clean or every difference has the owner's decision.
--
--   ops_sale_lines          one row per ticket line with its ticket's facts, and what the line counts for
--   crm_lines_next          the client's purchase list: the columns of crm_lines, in the same order, then six more
--   crm_client_totals_next  per client: spend, visits, items, first and last purchase, sellers seen
--   ops_sales_compare()         one row of counts: where the copy and the new reading differ
--   ops_sales_compare_detail()  the lines and clients behind those counts: ids and the field, no name, no amount
--
-- Rules (design v2, section 4):
--   * Nothing is stored. The link from a line of the copy to its ticket line is read from the copy
--     (crm_transactions.ticket_line_id), so a purchase keeps the id it has today.
--   * A line of the copy whose ticket line is on a ticket that does not count (void, training) or that names no
--     client is in neither part of crm_lines_next. The comparison lists it as 'only_in_copy'; nothing is dropped
--     from the copy.
--   * A line of the copy with no ticket line is kept (only its client follows a merge): 'history' when sold before 2023 (before ticket
--     history starts), 'unlinked' otherwise. No ticket, payment, seller or serial is invented for it.
--   * The ticket is never changed to fix a reading. A ticket of a client record that was merged into another shows
--     under the surviving record at read time (crm_clients.merged_into, followed up to two steps).
--   * Unknown stays empty: nothing is turned into zero.
--   * The sale's facts come from the ticket: client, date, quantity, price, discount, net, seller, model. What only
--     the copy holds is kept from the copy for now, with the ticket's or the Catalogue's value beside it: the
--     category, the item's wording, the article's wording, the colour picked for the client's card and its names
--     and picture, the import batch. The view does not choose between them; 5.2b decides, case by case.
-- Safe to run twice. Undo: db/rollback/ops_w5_02a_sales_side_by_side_rollback.sql drops the five objects.

-- ---------------------------------------------------------------------------------------------------------------
-- 1. One row per ticket line.
--    qty, gross_uzs, discount_amt and net_uzs are negative on a refund line, as the CRM's copy holds them.
--    seller: the line's own seller when the ticket wrote one on the line (extra->>'seller'), else the ticket's.
--    counts: the ticket is posted and is not a training ticket. The same test as the view ops_ticket_monthly.
--    client_now: the client the ticket names, or the record that one was merged into.
create or replace view public.ops_sale_lines with (security_invoker = true) as
select l.line_id,
       l.ticket_id,
       l.line_no,
       k.store_id,
       k.source,
       k.status,
       k.ticket_no,
       k.display_no,
       k.sold_at                                                         as sold_on,
       l.kind,
       case when l.kind = 'refund' then -l.qty else l.qty end            as qty,
       l.price_list,
       (case when l.kind = 'refund' then -l.price_current else l.price_current end)::numeric(14,0) as gross_uzs,
       l.discount_pct,
       (case when l.kind = 'refund' then -l.discount_amt else l.discount_amt end)::numeric(14,0) as discount_amt,
       (case when l.kind = 'refund' then -l.net else l.net end)::numeric(14,0) as net_uzs,
       coalesce(nullif(btrim(l.extra ->> 'seller'), ''), k.seller)       as seller,
       k.seller                                                          as ticket_seller,
       k.client_id,
       coalesce(nullif(c2.merged_into, ''), nullif(c.merged_into, ''), k.client_id) as client_now,
       l.model_id,
       l.variant_id,
       l.piece_id,
       l.serial_raw                                                      as serial,
       l.article,
       l.colour,
       l.item_name,
       l.size,
       l.brand_raw,
       (k.status = 'posted' and k.source <> 'training')                  as counts,
       (k.client_id is not null)                                         as has_client,
       (nullif(c.merged_into, '') is not null)                           as client_merged
  from public.ops_ticket_lines l
  join public.ops_tickets k on k.ticket_id = l.ticket_id
  left join public.crm_clients c on c.client_id = k.client_id
  left join public.crm_clients c2 on c2.client_id = nullif(c.merged_into, '');

revoke all on public.ops_sale_lines from public, anon, authenticated;
grant all on public.ops_sale_lines to service_role;

-- ---------------------------------------------------------------------------------------------------------------
-- 2. The client's purchase list. The first 22 columns are those of crm_lines, same names, types and order.
--    Part one: every ticket line that counts and has a client. The id is the one its line of the copy has; a line
--    the copy lacks has no id yet (the comparison counts it).
--    Part two: the lines of the copy with no ticket line, as they are but for the client, which follows a merge.
--    brand: as in crm_lines. The Catalogue's brand for a matched line (in the CRM's spelling), else the copy's,
--    else the ticket line's. brand_stored: the copy's as it is, empty too; the ticket line's when the copy has no line.
--    category, item, article, colour (cat_variant_id): the copy's value as it is, empty too, when the line has a
--    line of the copy; the ticket's (for the category: the Catalogue's, as the till writes it) only when it has none.
create or replace view public.crm_lines_next with (security_invoker = true) as
select t.id,
       s.client_now                                                      as client_id,
       s.sold_on                                                         as sold_at,
       coalesce(case when coalesce(btrim(m.brand), '') = '' or lower(btrim(m.brand)) = 'unassigned' then null
                     when m.brand = coalesce(t.brand, s.brand_raw) then m.brand
                     else public.crm_brand_canon(m.brand) end,
                t.brand, s.brand_raw)                                    as brand,
       case when t.id is not null then t.category else m.category end    as category,
       case when t.id is not null then t.item else s.item_name end       as item,
       s.qty,
       s.gross_uzs,
       s.discount_pct,
       s.net_uzs,
       s.seller                                                          as advisor,
       case when t.id is not null then t.article else s.article end      as article,
       t.import_batch,
       s.model_id                                                        as cat_model_id,
       case when t.id is not null then t.cat_variant_id else s.variant_id end as cat_variant_id,
       t.cat_name_ru,
       t.cat_name_en,
       t.cat_thumb_url,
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
 where s.counts and s.has_client
union all
select t.id,
       coalesce(nullif(c2.merged_into, ''), nullif(c.merged_into, ''), t.client_id),
       t.sold_at,
       coalesce(case when coalesce(btrim(m.brand), '') = '' or lower(btrim(m.brand)) = 'unassigned' then null
                     when m.brand = t.brand then t.brand
                     else public.crm_brand_canon(m.brand) end,
                t.brand),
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
  left join public.cat_models m on m.model_id = t.cat_model_id
  left join public.crm_clients c on c.client_id = t.client_id
  left join public.crm_clients c2 on c2.client_id = nullif(c.merged_into, '')
 where t.ticket_line_id is null;

revoke all on public.crm_lines_next from public, anon, authenticated;
grant all on public.crm_lines_next to service_role;

-- ---------------------------------------------------------------------------------------------------------------
-- 3. Per client, the six figures the client record stores (crm_clients: lifetime_spend_uzs, purchase_occasions,
--    items_bought, first_purchase_at, last_purchase_at, advisors_seen), counted as crm_recompute_purchases counts
--    them, from crm_lines_next. All lines count, history too, as today. history_lines and history_net_uzs say how
--    much of it is history, so that a report can leave it out.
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

revoke all on public.crm_client_totals_next from public, anon, authenticated;
grant all on public.crm_client_totals_next to service_role;

-- ---------------------------------------------------------------------------------------------------------------
-- 4. The comparison.
-- include: db/functions/ops_sales_compare_detail.sql
-- include: db/functions/ops_sales_compare.sql

-- ---------------------------------------------------------------------------------------------------------------
-- End check: the three views read with the caller's rights and are open to service_role only.
do $$
declare v text;
begin
  foreach v in array array['ops_sale_lines', 'crm_lines_next', 'crm_client_totals_next'] loop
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
  -- the first 22 columns of crm_lines_next are the columns of crm_lines: name, type, order
  if exists (
       select 1
         from (select attnum, attname, atttypid, atttypmod from pg_attribute
                where attrelid = 'public.crm_lines'::regclass and attnum > 0 and not attisdropped) a
         full join (select attnum, attname, atttypid, atttypmod from pg_attribute
                     where attrelid = 'public.crm_lines_next'::regclass and attnum > 0 and attnum <= 22 and not attisdropped) b
           using (attnum)
        where a.attname is distinct from b.attname or a.atttypid is distinct from b.atttypid
           or a.atttypmod is distinct from b.atttypmod) then
    raise exception 'crm_lines_next: its first 22 columns are not the columns of crm_lines';
  end if;
end $$;

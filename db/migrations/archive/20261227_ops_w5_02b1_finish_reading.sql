-- Sales, wave 5, slice 2, part B, step 1 (5.2b-1): the new reading of sales is finished. Nothing switches.
-- Like every migration here, this file has no "begin" and "commit" of its own. In the Supabase SQL Editor run the
-- paste db/dev/make_paste.sh makes of it (one transaction, then  notify pgrst, 'reload schema';).
set local lock_timeout = '5s';

-- What changes for people: nothing on the screens. Every screen still reads the CRM's copy of the sales
-- (crm_lines); the till still writes it. Two things change under them:
--   * The till (pos_post_sale) gives the copy's new line the purchase number of its ticket line, in place of a
--     number of the copy's own. One number, taken from the same sequence as before.
--   * The till's ticket page shows, on tickets 500 and 580, the seller Colibri recorded for one line each (below).
--
-- 1. ops_ticket_lines.purchase_no: the number the CRM knows a purchase by, on the ticket line itself.
--    A line that has a line in the copy takes that line's id. Every other line, and every new line, takes the next
--    number of the copy's own sequence (crm_transactions_id_seq), so a number is never used twice between the two.
--    Unique, never empty. No link table and no second write: the line is born with its number.
-- 2. The seller Colibri recorded per line. Colibri split tickets 500 and 580 between two sellers; the ticket holds
--    one seller, the copy holds each line's. Owner's decision (18 Dec 2026): keep Colibri's on the line. The line
--    of those two tickets whose seller in the copy differs from the ticket's gets it as the line's own seller
--    (extra.seller, the field the till already writes for such a line). The ticket's seller stays. No name is
--    written here: the value is read from the copy.
--    The Colibri loader (ops_load_tickets) keeps a line's own seller when it loads the ticket again: before, it
--    would have taken the line for changed and written the export's fields over it.
-- 3. An index to find a client's tickets (ops_tickets.client_id).
-- 4. ops_sale_lines gains the column purchase_no, at the end.
-- 5. crm_lines_next reads more from the tickets and the Catalogue and less from the copy. Same 28 columns.
--      id              the ticket line's purchase_no (history lines: the copy's id, as before)
--      category        the Catalogue's type of the design (cat_models.retail_category: ring, necklace, strap ...)
--                      for a matched line; else the copy's category; else the design's broad category.
--                      Owner's decision (18 Dec 2026): the Catalogue's type wins.
--      cat_variant_id, cat_name_ru, cat_name_en, cat_thumb_url
--                      worked out at reading time by the rule that fills them into the copy today: the ticket's
--                      colour, else the colour the article names (cat_match_article), then cat_txn_display with
--                      the item's wording. So the copy no longer has to be refreshed when the Catalogue changes.
--      cat_model_id    (history lines) the design the article names today, by the same rule.
--    Still from the copy until it is frozen: the item's and the article's wording, the stored brand, the import
--    batch. The sale's facts come from the ticket, as before.
-- 6. The comparison (ops_sales_compare_detail) compares what the screens will show: the copy's line against the
--    new reading's, field by field, names, picture, colour and category too.
--    'only_in_tickets' is now: a counted ticket line with a client whose number no line of the copy has.
-- Safe to run twice. Undo: db/rollback/ops_w5_02b1_finish_reading_rollback.sql.

-- ---------------------------------------------------------------------------------------------------------------
-- 3 comes first. A client's tickets. It is made before anything touches the ticket lines, so that this file takes
-- the two tables in the order the till does (ticket, then lines) and a sale posted meanwhile waits a moment in
-- place of failing.
create index if not exists ops_tickets_client on public.ops_tickets (client_id) where client_id is not null;

-- ---------------------------------------------------------------------------------------------------------------
-- 1. The purchase number
do $$
begin
  if exists (select 1 from public.crm_transactions where ticket_line_id is not null group by ticket_line_id having count(*) > 1) then
    raise exception 'a ticket line has two lines in the copy: decide which number it keeps before this runs';
  end if;
end $$;
alter table public.ops_ticket_lines add column if not exists purchase_no bigint;
update public.ops_ticket_lines l set purchase_no = t.id
  from public.crm_transactions t
 where t.ticket_line_id = l.line_id and l.purchase_no is null;
-- the sequence is past every number of the copy (it is, unless a line of the copy was once written with a number
-- of its own choosing): made sure here, so that a fresh number can never be one the copy already uses
select setval('public.crm_transactions_id_seq',
              greatest((select coalesce(max(id), 1) from public.crm_transactions),
                       (select last_value from public.crm_transactions_id_seq)), true);
update public.ops_ticket_lines set purchase_no = nextval('public.crm_transactions_id_seq') where purchase_no is null;
alter table public.ops_ticket_lines
  alter column purchase_no set default nextval('public.crm_transactions_id_seq'),
  alter column purchase_no set not null;
create unique index if not exists ops_ticket_lines_purchase_no_key on public.ops_ticket_lines (purchase_no);
comment on column public.ops_ticket_lines.purchase_no is
  'The number the CRM knows this purchase by. From the sequence of the old copy (crm_transactions), so the numbers of old lines are kept.';

-- the till writes the copy's line under the ticket line's number
-- include: db/functions/pos_post_sale.sql
-- the Colibri loader's link step: a line it links takes the number of its line in the copy
-- include: db/functions/ops_link_crm_tickets.sql

-- ---------------------------------------------------------------------------------------------------------------
-- 2. Colibri's seller on the lines of tickets 500 and 580 where it is not the ticket's
do $$
declare n int;
begin
  update public.ops_ticket_lines l
     set extra = coalesce(l.extra, '{}'::jsonb) || jsonb_build_object('seller', btrim(t.advisor))
    from public.ops_tickets k, public.crm_transactions t
   where k.ticket_id = l.ticket_id and t.ticket_line_id = l.line_id
     and k.source = 'colibri' and k.ticket_no in ('500', '580')
     and (l.extra is null or jsonb_typeof(l.extra) = 'object')
     and nullif(btrim(l.extra ->> 'seller'), '') is null
     and nullif(btrim(t.advisor), '') is not null
     and btrim(t.advisor) is distinct from btrim(k.seller);
  get diagnostics n = row_count;
  -- two lines are known (one on each ticket); more would mean the data is not what was checked
  if n > 2 then raise exception 'the seller fix would write % lines, 2 were expected: nothing is changed', n; end if;
end $$;

-- the Colibri loader keeps a line's own seller: the export does not hold it, so it is neither a change of the
-- ticket nor overwritten when the ticket is loaded again
-- include: db/functions/ops_load_tickets.sql

-- ---------------------------------------------------------------------------------------------------------------
-- 4. One row per ticket line, with its purchase number (the new column comes last)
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
       (nullif(c.merged_into, '') is not null)                           as client_merged,
       l.purchase_no
  from public.ops_ticket_lines l
  join public.ops_tickets k on k.ticket_id = l.ticket_id
  left join public.crm_clients c on c.client_id = k.client_id
  left join public.crm_clients c2 on c2.client_id = nullif(c.merged_into, '');

-- ---------------------------------------------------------------------------------------------------------------
-- 5. The client's purchase list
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

-- ---------------------------------------------------------------------------------------------------------------
-- 6. The comparison
-- include: db/functions/ops_sales_compare_detail.sql

-- ---------------------------------------------------------------------------------------------------------------
-- End check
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
  if exists (select 1 from public.ops_ticket_lines l join public.crm_transactions t on t.ticket_line_id = l.line_id
              where t.id <> l.purchase_no) then
    raise exception 'a ticket line and its line of the copy have different numbers';
  end if;
  if exists (select 1 from public.ops_ticket_lines l join public.crm_transactions t on t.id = l.purchase_no
              where t.ticket_line_id is distinct from l.line_id) then
    raise exception 'a ticket line has the number of another line of the copy';
  end if;
end $$;

-- Rollback of 20261227_ops_w5_02b1_finish_reading: back to slice 5.2a. One transaction. Then
-- notify pgrst, 'reload schema';
-- Nobody sees a difference on a screen but one: the till's ticket page shows the ticket's seller again on every
-- line of Colibri's tickets 500 and 580. No page and no service goes back with it (none reads what this drops).
--   * The three views are as 5.2a made them: ops_sale_lines has no purchase_no, crm_lines_next reads the id, the
--     category, the colour, the names and the picture from the copy again. ops_sale_lines cannot lose a column in
--     place, so the three are dropped (the one that reads another first) and made again, each with
--     security_invoker and its rights for service_role only.
--   * pos_post_sale, ops_link_crm_tickets, ops_load_tickets and ops_sales_compare_detail go back to their texts
--     before this slice (copied below from db/functions/ at commit 281fcd6). ops_sales_compare is not changed by
--     the slice and stays.
--   * The line's own seller the slice wrote is taken off again: only from lines of Colibri's tickets 500 and 580.
--     A line of the till's own tickets (source 'delardi' or 'training') is never touched, whatever its number.
--   * The index ops_tickets_client and the column ops_ticket_lines.purchase_no (with its index) are DROPPED.
-- Not undone, and harmless:
--   * the numbers the ticket lines took from the sequence crm_transactions_id_seq stay used: the copy's numbers
--     have gaps there, and the sequence is not set back;
--   * a line of the copy the till wrote while the slice was live keeps its number (the one its ticket line had);
--     it is an ordinary number of the copy;
--   * a line Colibri's loader wrote over while the slice was live is as the loader left it.
-- Safe to run twice.
begin;
set local lock_timeout = '5s';

-- ---------------------------------------------------------------------------------------------------------------
-- 1. The seller on the lines of Colibri's tickets 500 and 580: off again. Before the new loader goes, so that the
--    old one finds the lines as it wrote them.
--    Only a seller the migration can have written: the one the copy's line holds. A line that had another seller
--    of its own before keeps it.
update public.ops_ticket_lines l
   set extra = l.extra - 'seller'
  from public.ops_tickets k, public.crm_transactions t
 where k.ticket_id = l.ticket_id and t.ticket_line_id = l.line_id
   and k.source = 'colibri' and k.ticket_no in ('500', '580')
   and jsonb_typeof(l.extra) = 'object' and l.extra ? 'seller'
   and l.extra ->> 'seller' = btrim(t.advisor);

-- ---------------------------------------------------------------------------------------------------------------
-- 2. The three views of 5.2a (the text of 20261226_ops_w5_02a_sales_side_by_side.sql)
drop view if exists public.crm_client_totals_next;
drop view if exists public.crm_lines_next;
drop view if exists public.ops_sale_lines;

create view public.ops_sale_lines with (security_invoker = true) as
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

create view public.crm_lines_next with (security_invoker = true) as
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

create view public.crm_client_totals_next with (security_invoker = true) as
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
-- 3. The four functions, as they were before this slice
-- pos_post_sale: the copy's line takes a number of its own again
CREATE OR REPLACE FUNCTION public.pos_post_sale(p jsonb, p_actor text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare
  v_mode     text;
  v_main     text;
  v_cno      text := nullif(btrim(p->>'colibri_no'), '');
  v_other    text;
  v_dmode    text;
  v_notice   bigint;
  v_lines    jsonb := case when jsonb_typeof(p->'lines') = 'array' then p->'lines' else '[]'::jsonb end;
  v_pays     jsonb := case when jsonb_typeof(p->'payments') = 'array' then p->'payments' else '[]'::jsonb end;
  v_client   text := nullif(btrim(p->>'client_id'), '');
  v_walk     boolean := coalesce((p->>'walk_in')::boolean, false);
  v_draft    bigint := nullif(btrim(p->>'draft_id'), '')::bigint;
  v_seller   text;
  v_label    text;
  l          jsonb;
  pay        jsonb;
  v_src      text;
  v_line_src text[] := '{}';
  v_price    numeric;
  v_disc     numeric;
  v_net      numeric;
  v_total    numeric := 0;
  v_paid     numeric := 0;
  v_cash     numeric := 0;
  v_amount   numeric;
  v_ct       text;
  pc         record;
  v_held     bigint;
  v_tid      uuid;
  v_tno      text;
  v_line     uuid;
  v_txn      bigint;
  i          int;
  d          record;
  -- wave 4.2a
  v_reason   text := nullif(btrim(p->>'discount_reason'), '');
  v_max      numeric := 0;
  v_over     text;
  -- wave 4.2b
  v_new      jsonb := pos_new_client_in(case when jsonb_typeof(p->'new_client') = 'object' then p->'new_client' end);
  v_new_id   text;
  v_msg      text;
begin
  -- shape
  if jsonb_array_length(v_lines) = 0 then raise exception 'no lines'; end if;
  if exists (select 1 from jsonb_array_elements(v_lines) e where nullif(e->>'piece_id', '') is null) then
    raise exception 'no lines: a line has no piece';
  end if;
  if (select count(distinct (e->>'piece_id')::uuid) from jsonb_array_elements(v_lines) e) <> jsonb_array_length(v_lines) then
    raise exception 'piece listed twice';
  end if;
  -- wave 4.2b: exactly one of a client on file, Walk-in, or a new client (the held form)
  if (v_client is not null)::int + v_walk::int + (v_new is not null)::int <> 1 then
    raise exception 'choose a client or walk-in';
  end if;
  if v_client is not null and not exists (select 1 from crm_clients where client_id = v_client
                                                                       and record_state not in ('merged', 'deleted')) then
    raise exception 'choose a client or walk-in: client % not found', v_client;
  end if;
  -- wave 4.2b: a new client is a CRM record: only a person with the CRM edit right may make one (as in the CRM),
  -- in live and in training alike
  if v_new is not null and not pos_can_add_client(p_actor) then
    raise exception 'Your account cannot add clients. Choose a client on file, or Walk-in.';
  end if;

  -- sellers: label → source_name, current reps only
  v_label := nullif(btrim(p->>'seller'), '');
  if v_label is null then raise exception 'choose a seller'; end if;
  select min(source_name), count(*) into v_seller, i from crm_sales_reps where label = v_label and active;
  if i <> 1 then raise exception 'choose a seller: % is not a current sales rep', v_label; end if;
  for l in select e from jsonb_array_elements(v_lines) e loop
    v_label := nullif(btrim(l->>'seller'), '');
    if v_label is null then
      v_line_src := v_line_src || v_seller;
    else
      select min(source_name), count(*) into v_src, i from crm_sales_reps where label = v_label and active;
      if i <> 1 then raise exception 'choose a seller: % is not a current sales rep', v_label; end if;
      v_line_src := v_line_src || v_src;
    end if;
  end loop;

  -- prices and discounts
  for l in select e from jsonb_array_elements(v_lines) e loop
    v_disc := coalesce((l->>'discount_pct')::numeric, 0);
    if v_disc < 0 or v_disc > 100 then raise exception 'discount must be 0 to 100'; end if;
    -- the line and CRM columns are numeric(6,4): at most 99.9999, four decimals
    if v_disc >= 100 then raise exception 'discount must be 0 to 100, and below 100 (it cannot be stored)'; end if;
    if v_disc <> round(v_disc, 4) then raise exception 'discount must be 0 to 100 with at most 4 decimals'; end if;
    v_price := (l->>'price_uzs')::numeric;
    if v_price is null or v_price <= 0 then raise exception 'price must be positive'; end if;
    if v_price <> trunc(v_price) then raise exception 'price must be positive whole so''m'; end if;
    v_total := v_total + pos_line_net(v_price, v_disc, (l->>'net_uzs')::numeric);
    v_max := greatest(v_max, v_disc);
  end loop;
  -- wave 4.2a: a discount above 10% needs a reason (one per sale); above 40% only a person with the
  -- "Manage the till" right (the administrator) may post it, in live and in training alike
  if length(v_reason) > 500 then raise exception 'The discount reason is too long: at most 500 characters.'; end if;
  if v_max > 10 and v_reason is null then
    raise exception 'A discount above 10%% needs a reason. Write why on the sale.';
  end if;
  if v_max > 40 and not ops_has_right(p_actor, 'manage_till') then
    raise exception 'Only the administrator can post a discount above 40%%. Suspend the sale, or lower the discount.';
  end if;

  -- mode (held steady against a switch while posting); the screen says which mode it shows, and a till
  -- switched since the page last heard is refused, so a post is never real while the page says training
  select mode, cash_notice_uzs, main_ticket_no into v_mode, v_notice, v_main from pos_settings where id = 1 for share;
  -- the Colibri receipt number: needed while Colibri numbers are the main ones; one posted sale per number, and
  -- never the number of a receipt the register already holds from a Colibri export
  if length(v_cno) > 40 then raise exception 'Colibri receipt number is too long'; end if;
  if v_main = 'colibri' and v_cno is null then raise exception 'Colibri receipt number is needed'; end if;
  if v_mode = 'live' and v_cno is not null then
    perform pg_advisory_xact_lock(hashtext('pos_colibri_no:' || upper(v_cno)));
    select ticket_no into v_other from ops_tickets
     where store_id = 1 and source = 'delardi' and status = 'posted' and upper(colibri_no) = upper(v_cno);
    if found then raise exception 'Colibri receipt % is already on sale %', v_cno, v_other; end if;
    if exists (select 1 from ops_tickets where store_id = 1 and source = 'colibri' and upper(ticket_no) = upper(v_cno)) then
      raise exception 'Colibri receipt % is already in the register, loaded from Colibri', v_cno;
    end if;
  end if;
  if p ? 'expect_mode' and (p->>'expect_mode') is distinct from v_mode then
    raise exception 'the till was switched to % — reload', v_mode;
  end if;

  -- pieces: locked in piece_id order, then checked
  perform 1 from ops_pieces
   where piece_id in (select (e->>'piece_id')::uuid from jsonb_array_elements(v_lines) e)
   order by piece_id for update;
  -- the suspended sale being posted: locked after the pieces (as pos_suspend does), so a cancel or a
  -- re-suspend from another device waits for this post, and a draft gone or of the other mode is refused
  if v_draft is not null then
    select mode into v_dmode from pos_drafts where draft_id = v_draft for update;
    if not found then raise exception 'suspended sale % no longer exists', v_draft; end if;
    if v_dmode <> v_mode then raise exception 'suspended sale % belongs to the other mode', v_draft; end if;
  end if;
  for pc in select o.piece_id, o.serial, o.state, o.price_uzs cur_price, (e->>'price_uzs')::numeric line_price
              from jsonb_array_elements(v_lines) e
              left join ops_pieces o on o.piece_id = (e->>'piece_id')::uuid
             order by (e->>'piece_id')::uuid loop
    if pc.piece_id is null then raise exception 'piece not found'; end if;
    if pc.state <> 'in_stock' then raise exception 'piece % is not in stock', pc.serial; end if;
    -- wave 4.2a: the price is the piece's Inventory price (ops_pieces.price_uzs, what the till's search shows), read
    -- under the lock; a typed price, or one that changed since the piece was added, is refused
    if pc.cur_price is null then raise exception 'Piece % has no price in Inventory. It cannot be sold until it has one.', pc.serial; end if;
    if pc.line_price is distinct from pc.cur_price then
      raise exception 'The price of piece % is % so''m in Inventory. Remove the piece and add it again.', pc.serial, pos_fmt_uzs(pc.cur_price);
    end if;
    select min(draft_id) into v_held from pos_draft_lines
     where mode = v_mode and piece_id = pc.piece_id and draft_id is distinct from v_draft;
    if v_held is not null then raise exception 'piece % is in suspended sale %', pc.serial, v_held; end if;
  end loop;
  -- wave 4.2b: up to five suspended sales: another one waiting no longer blocks this post (its pieces still do, above)

  -- payments
  for pay in select e from jsonb_array_elements(v_pays) e loop
    v_amount := (pay->>'amount')::numeric;
    if coalesce(pay->>'method', '') not in ('cash', 'card', 'transfer') then
      raise exception 'payment method must be cash, card or transfer';
    end if;
    if pay->>'method' = 'card' and coalesce(pay->>'card_type', '') not in ('uzcard', 'humo', 'visa') then
      raise exception 'card payment needs a card type';
    end if;
    if v_amount is null or v_amount <= 0 or v_amount <> trunc(v_amount) then
      raise exception 'payment amount must be a positive whole sum';
    end if;
    v_paid := v_paid + v_amount;
    if pay->>'method' = 'cash' then v_cash := v_cash + v_amount; end if;
  end loop;
  if v_paid <> v_total then raise exception 'payments % do not match total %', v_paid, v_total; end if;

  -- wave 4.2b: the new client, with the CRM's own function and checks, after every check of the sale and before the
  -- ticket number is drawn (a refusal leaves no gap in the till's numbers). A record already on file is refused with
  -- the till's sentence. In training the record is made and undone at once (the refusals are the same; nothing stays).
  if v_new is not null then
    begin
      v_new_id := crm_client_add(v_new, p_actor);
      if v_mode <> 'live' then raise exception using errcode = 'DLTRN', message = 'training: undo the new client'; end if;
    exception
      when sqlstate 'DLTRN' then v_new_id := null;
      when sqlstate 'P0001' then
        get stacked diagnostics v_msg = message_text;
        if v_msg like 'Already on file: %' then
          raise exception '%', regexp_replace(v_msg, '\. Open that record, or say it is a different person\.$',
                                              '. Choose that client for this sale, or say it is a different person.');
        end if;
        raise exception '%', v_msg;
    end;
    if v_mode = 'live' then v_client := v_new_id; end if;
  end if;

  -- ticket
  v_tno := case when v_mode = 'live' then 'D-' || lpad(nextval('pos_ticket_no_seq')::text, 6, '0')
                else 'T-' || lpad(nextval('pos_training_no_seq')::text, 6, '0') end;
  insert into ops_tickets(store_id, source, ticket_no, sold_at, seller, client_id, walk_in, entered_by, fiscal_ref, status,
                          colibri_no, display_no, discount_reason, client_raw)
  values (1, case when v_mode = 'live' then 'delardi' else 'training' end, v_tno,
          (now() at time zone 'Asia/Tashkent')::date, v_seller, v_client,
          v_walk or (v_new is not null and v_mode <> 'live'),   -- wave 4.2b: a training new client is a Walk-in
          p_actor,
          nullif(btrim(p->>'fiscal_ref'), ''), 'posted',
          v_cno, case when v_main = 'colibri' then v_cno end,
          case when v_max > 10 then v_reason end,   -- wave 4.2a: kept only when a line is above 10%
          case when v_new is not null and v_mode <> 'live' then v_new->>'name' end)   -- wave 4.2b: its typed name only
  returning ticket_id into v_tid;
  -- wave 4.2b: the CRM record made for this sale says so, with the ticket (how a till-made client is told apart)
  if v_new_id is not null then
    insert into crm_events (client_id, actor, action, note)
    values (v_new_id, coalesce(nullif(btrim(p_actor), ''), 'unknown'), 'created_at_till',
            'Added at the till with ticket ' || case when v_main = 'colibri' then v_cno else v_tno end || '.');
  end if;

  -- lines, in the order given
  i := 0;
  for l in select e from jsonb_array_elements(v_lines) e loop
    i := i + 1;
    v_price := (l->>'price_uzs')::numeric;
    v_disc  := coalesce((l->>'discount_pct')::numeric, 0);
    v_net   := pos_line_net(v_price, v_disc, (l->>'net_uzs')::numeric);
    select o.piece_id, o.serial, o.brand, coalesce(o.article, m.article) article, o.size, o.model_id, o.variant_id,
           v.colour_code, m.model_name, m.category,
           o.price_uzs price_list
      into pc
      from ops_pieces o
      left join cat_models m on m.model_id = o.model_id
      left join cat_variants v on v.variant_id = o.variant_id
     where o.piece_id = (l->>'piece_id')::uuid;
    insert into ops_ticket_lines(ticket_id, line_no, kind, qty, article, colour, item_name, size, model_id, variant_id,
                                 serial_raw, brand_raw, price_list, price_current, discount_pct, discount_amt, net,
                                 extra, piece_id)
    values (v_tid, i, 'sale', 1, pc.article, pc.colour_code, pc.model_name, pc.size, pc.model_id, pc.variant_id,
            pc.serial, pc.brand, pc.price_list, v_price, v_disc, v_price - v_net, v_net,
            case when v_line_src[i] is distinct from v_seller then jsonb_build_object('seller', v_line_src[i]) end,
            case when v_mode = 'live' then pc.piece_id end)
    returning line_id into v_line;

    if v_mode = 'live' then
      perform ops_apply_ticket_line(v_line, p_actor);
      if not exists (select 1 from ops_pieces where piece_id = pc.piece_id and state = 'sold' and sold_line_id = v_line) then
        raise exception 'piece % could not be marked sold', pc.serial;
      end if;
      if v_client is not null then
        insert into crm_transactions(client_id, sold_at, brand, category, item, qty, gross_uzs, discount_pct, net_uzs,
                                     advisor, article, cat_model_id, cat_variant_id, ticket_line_id)
        values (v_client, (now() at time zone 'Asia/Tashkent')::date, pc.brand, pc.category, pc.model_name, 1,
                v_price, v_disc, v_net, v_line_src[i], pc.article, pc.model_id, pc.variant_id, v_line)
        returning id into v_txn;
        -- the insert trigger links by article; the till knows the exact model and variant, so they win
        if pc.model_id is not null then
          select * into d from cat_txn_display(pc.model_id, pc.variant_id, pc.model_name);
          update crm_transactions
             set cat_model_id = pc.model_id, cat_variant_id = coalesce(pc.variant_id, d.variant_id),
                 cat_name_ru = d.name_ru, cat_name_en = d.name_en, cat_thumb_url = d.thumb_url
           where id = v_txn;
        end if;
      end if;
    end if;
  end loop;

  -- payments: a Visa card is stored as method 'visa' (as Colibri does); the card type is kept either way
  for pay in select e from jsonb_array_elements(v_pays) e loop
    v_ct := case when pay->>'method' = 'card' then pay->>'card_type' end;
    insert into ops_ticket_payments(ticket_id, method, amount, raw, card_type)
    values (v_tid, case when v_ct = 'visa' then 'visa' else pay->>'method' end, (pay->>'amount')::numeric,
            case when v_ct = 'visa' then 'visa' else pay->>'method' end, v_ct);
  end loop;

  if v_mode = 'live' and v_client is not null then
    -- a prospect (e.g. added with "+ New" at the till) becomes a client with its first purchase,
    -- as crm_import_apply does for Colibri sales (which the till replaces after go-live)
    update crm_clients set record_type = 'client' where client_id = v_client and record_type = 'prospect';
    if found then
      insert into crm_events (client_id, actor, action, note)
      values (v_client, coalesce(nullif(btrim(p_actor), ''), 'unknown'), 'became_client',
              'First purchase at the till, ticket ' || v_tno || '.');
    end if;
    perform crm_recompute_purchases(array[v_client]);
  end if;

  update ops_tickets set receipt_text = pos_receipt_text(v_tid) where ticket_id = v_tid;
  -- wave 4.2a: a live sale with a line above 10% leaves ONE notice for the administrator in Access (sec_notices,
  -- kind 'discount'): who posted, the ticket, the highest discount, the reason, and the lines above 10%.
  -- Training sales never do.
  if v_mode = 'live' and v_max > 10 then
    select string_agg(coalesce(o.serial, '?') || ' ' || trim_scale(coalesce((e.x->>'discount_pct')::numeric, 0)) || '%', ', ' order by e.n)
      into v_over
      from jsonb_array_elements(v_lines) with ordinality e(x, n)
      left join ops_pieces o on o.piece_id = (e.x->>'piece_id')::uuid
     where coalesce((e.x->>'discount_pct')::numeric, 0) > 10;
    perform sec_notice('discount',
      format('Discount above 10%% by %s on ticket %s: highest %s%%. Reason: %s. Lines: %s.',
             coalesce(nullif(btrim(p_actor), ''), 'unknown'), case when v_main = 'colibri' then v_cno else v_tno end,
             trim_scale(v_max), v_reason, v_over),
      null, coalesce(nullif(btrim(p_actor), ''), 'unknown'));
  end if;
  if v_draft is not null then
    delete from pos_drafts where draft_id = v_draft and mode = v_mode;
    insert into pos_settings_log(actor, field, new_value)
    values (coalesce(nullif(btrim(p_actor), ''), 'unknown'), 'draft_posted', v_draft || ' → ' || v_tno);
  end if;

  return jsonb_build_object('ticket_id', v_tid, 'ticket_no', v_tno, 'display_no', case when v_main = 'colibri' then v_cno else v_tno end, 'colibri_no', v_cno, 'mode', v_mode, 'total', v_total,
                            'cash_notice', v_cash > v_notice, 'new_client_id', v_new_id);   -- wave 4.2b: new_client_id
end $function$;
revoke execute on function public.pos_post_sale(jsonb, text) from public, anon, authenticated;
grant execute on function public.pos_post_sale(jsonb, text) to service_role;

-- ops_link_crm_tickets: no number to move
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

-- ops_load_tickets: as before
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
                                o.discount_pct, o.discount_amt, o.net, o.brand_raw, o.serial_raw, o.extra)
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
               v_old.extra)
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
                   discount_amt = v_new.discount_amt, net = v_new.net, extra = v_new.extra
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

-- ops_sales_compare_detail: the comparison of 5.2a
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
       -- the CRM's own categories in the Catalogue's words, to compare the two
       side as (select n.id, n.ticket_line_id, n.client_id, n.origin, n.cat_model_id,
                       case lower(btrim(n.category)) when 'necklace / pendant' then 'necklace'
                            else lower(btrim(n.category)) end cat_kept,
                       lower(btrim(n.category_catalogue)) cat_cat,
                       (select lower(btrim(m.category)) from cat_models m where m.model_id = n.cat_model_id) cat_broad,
                       n.item, n.item_ticket, n.article, n.article_ticket, n.cat_variant_id, n.variant_ticket
                  from n),
       od as (select sold_at, count(*) lines, sum(net_uzs) net, sum(qty) qty from o group by 1),
       nd as (select sold_at, count(*) lines, sum(net_uzs) net, sum(qty) qty from n group by 1),
       ob as (select coalesce(o.brand, '') brand, count(*) lines, sum(net_uzs) net from o group by 1),
       nb as (select coalesce(n.brand, '') brand, count(*) lines, sum(net_uzs) net from n group by 1)
  -- lines the two do not share
  select 'line', 'only_in_copy', o.id, o.ticket_line_id, o.client_id, null::date, null::text
    from o where not exists (select 1 from n where n.id = o.id)
  union all
  select 'line', 'only_in_tickets', null, n.ticket_line_id, n.client_id, null, null from n where n.id is null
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
  -- what only the copy holds, beside the ticket's or the Catalogue's value
  union all
  select 'line', f.field, s.id, s.ticket_line_id, s.client_id, null, null
    from side s cross join lateral (values
           -- category_broad: the copy holds the design's broad category (watch, jewellery, accessory), as the till
           -- writes it, where the Catalogue also knows the type (ring, necklace ...). Not a disagreement: less detail.
           ('category', s.id is not null and s.cat_model_id is not null and s.cat_kept is distinct from s.cat_cat
                        and s.cat_kept is distinct from s.cat_broad),
           ('category_broad', s.id is not null and s.cat_model_id is not null and s.cat_kept is distinct from s.cat_cat
                        and s.cat_kept is not distinct from s.cat_broad),
           ('item',     s.origin = 'ticket' and nullif(btrim(s.item), '') is distinct from nullif(btrim(s.item_ticket), '')),
           ('article',  s.origin = 'ticket' and upper(btrim(s.article)) is distinct from upper(btrim(s.article_ticket))),
           ('colour',   s.origin = 'ticket' and s.id is not null and s.variant_ticket is not null
                        and s.cat_variant_id is distinct from s.variant_ticket),
           ('colour_kept_only', s.origin = 'ticket' and s.variant_ticket is null and s.cat_variant_id is not null)) f(field, differs)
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

-- ---------------------------------------------------------------------------------------------------------------
-- 4. The index and the column
drop index if exists public.ops_tickets_client;
alter table public.ops_ticket_lines drop column if exists purchase_no;

-- ---------------------------------------------------------------------------------------------------------------
-- End check: the three views read with the caller's rights and are open to service_role only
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
end $$;

commit;

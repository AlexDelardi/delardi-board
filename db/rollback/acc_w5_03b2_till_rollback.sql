-- Rollback of 20261230_acc_w5_03b2_till: back to after wave 5, slice 5.3b step 1 (03b1). One transaction. Then
-- notify pgrst, 'reload schema';
-- ORDER: 5.3b is undone in reverse: the rollbacks of 03b5, 03b4 and 03b3 first, then this one, then
-- db/rollback/acc_w5_03b1_foundation_rollback.sql (and only then, if 5.3a is to go too, the 5.3a rollback).
-- Deploy the sales-api from before 5.3b2 with it (registry/src/api/index.ts at commit b1962db): the new sales-api reads
-- seller_label, which the old functions do not send (it would then show every seller as 'Unassigned').
--   * The nine till functions go back to their texts after 03b1 (copied below from db/functions/ at commit b1962db),
--     with their rights: pos_rep_source, pos_post_sale, pos_suspend, pos_drafts_list, pos_drafts_view,
--     pos_receipt_text, pos_ticket_detail, pos_ticket_find, pos_ticket_list.
--   * DROPPED: pos_seller_label.
--   * Kept: the links the new till wrote (ops_tickets.seller_id, pos_drafts.seller_id, the line links; the 03b1 undo
--     drops the line columns) and the names it stored (the person's name, which for every switched-on seller is the
--     seller list's source name, pre-check P4, so the old functions read them as before; the store stays 'Unassigned').
-- Safe to run twice.
begin;
set local lock_timeout = '5s';
lock table public.pos_drafts, public.pos_draft_lines, public.ops_tickets, public.ops_ticket_lines in exclusive mode;

-- ---------------------------------------------------------------------------------------------------------------
-- The nine functions, as they were after 03b1 (db/functions/ at commit b1962db)
CREATE OR REPLACE FUNCTION public.pos_rep_source(p_label text)
 RETURNS text
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare v_src text; n int;
begin
  select min(source_name), count(*) into v_src, n from crm_sales_reps where label = btrim(p_label) and active;
  if n <> 1 then raise exception 'choose a seller: % is not a current sales rep', btrim(p_label); end if;
  return v_src;
end $function$;
revoke execute on function public.pos_rep_source(text) from public, anon, authenticated;
grant execute on function public.pos_rep_source(text) to service_role;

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
        -- the copy's line takes the number of its ticket line (ops_ticket_lines.purchase_no)
        insert into crm_transactions(id, client_id, sold_at, brand, category, item, qty, gross_uzs, discount_pct, net_uzs,
                                     advisor, article, cat_model_id, cat_variant_id, ticket_line_id)
        values ((select purchase_no from ops_ticket_lines where line_id = v_line), v_client, (now() at time zone 'Asia/Tashkent')::date, pc.brand, pc.category, pc.model_name, 1,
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

CREATE OR REPLACE FUNCTION public.pos_suspend(p jsonb, p_actor text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare
  v_mode   text;
  v_lines  jsonb := case when jsonb_typeof(p->'lines') = 'array' then p->'lines' else '[]'::jsonb end;
  v_client text := nullif(btrim(p->>'client_id'), '');
  v_walk   boolean := coalesce((p->>'walk_in')::boolean, false);
  v_draft  bigint := nullif(btrim(p->>'draft_id'), '')::bigint;
  v_seller text;
  v_srcs   text[] := '{}';
  l        jsonb;
  v_price  numeric;
  v_disc   numeric;
  pc       record;
  v_held   bigint;
  i        int;
  v_reason text := nullif(btrim(p->>'discount_reason'), '');   -- wave 4.2a
  v_new    jsonb := pos_new_client_in(case when jsonb_typeof(p->'new_client') = 'object' then p->'new_client' end);   -- wave 4.2b
  v_count  int;
  v_old    jsonb;   -- wave 4.2b: the form the resumed sale holds
begin
  -- shape
  if jsonb_array_length(v_lines) = 0 then raise exception 'no lines'; end if;
  if exists (select 1 from jsonb_array_elements(v_lines) e where nullif(e->>'piece_id', '') is null) then
    raise exception 'no lines: a line has no piece';
  end if;
  if (select count(distinct (e->>'piece_id')::uuid) from jsonb_array_elements(v_lines) e) <> jsonb_array_length(v_lines) then
    raise exception 'piece listed twice';
  end if;
  if v_client is not null and v_walk then raise exception 'choose a client or walk-in'; end if;
  -- wave 4.2b: a held new client is the sale's client: not with a client on file or Walk-in
  if v_new is not null and (v_client is not null or v_walk) then raise exception 'choose a client or walk-in'; end if;
  if v_client is not null and not exists (select 1 from crm_clients where client_id = v_client
                                                                       and record_state not in ('merged', 'deleted')) then
    raise exception 'choose a client or walk-in: client % not found', v_client;
  end if;

  -- sellers (optional while suspended)
  if nullif(btrim(p->>'seller'), '') is not null then v_seller := pos_rep_source(p->>'seller'); end if;
  for l in select e from jsonb_array_elements(v_lines) e loop
    v_srcs := v_srcs || case when nullif(btrim(l->>'seller'), '') is not null then pos_rep_source(l->>'seller') end;
  end loop;

  -- prices (optional) and discounts, as pos_post_sale checks them
  for l in select e from jsonb_array_elements(v_lines) e loop
    v_disc := coalesce((l->>'discount_pct')::numeric, 0);
    if v_disc < 0 or v_disc >= 100 then raise exception 'discount must be 0 to 100, and below 100'; end if;
    if v_disc <> round(v_disc, 4) then raise exception 'discount must be 0 to 100 with at most 4 decimals'; end if;
    v_price := (l->>'price_uzs')::numeric;
    if v_price is not null and (v_price <= 0 or v_price <> trunc(v_price)) then
      raise exception 'price must be positive whole so''m';
    end if;
    if v_price is not null and l->>'net_uzs' is not null then perform pos_line_net(v_price, v_disc, (l->>'net_uzs')::numeric); end if;
  end loop;

  if length(v_reason) > 500 then raise exception 'The discount reason is too long: at most 500 characters.'; end if;

  -- mode (held steady against a switch); as pos_post_sale, a page showing another mode is refused
  select mode into v_mode from pos_settings where id = 1 for share;
  if p ? 'expect_mode' and (p->>'expect_mode') is distinct from v_mode then
    raise exception 'the till was switched to % — reload', v_mode;
  end if;

  -- pieces: locked in piece_id order, then checked under the lock; the draft row after them,
  -- the same order as pos_post_sale (pieces, then deleting its draft), so the two cannot deadlock
  perform 1 from ops_pieces
   where piece_id in (select (e->>'piece_id')::uuid from jsonb_array_elements(v_lines) e)
   order by piece_id for update;
  if v_draft is not null then
    select new_client into v_old from pos_drafts where draft_id = v_draft and mode = v_mode for update;
    if not found then raise exception 'suspended sale % not found', v_draft; end if;
    -- wave 4.2b: no client on file, not Walk-in, no new_client key: the held form stays as stored
    if v_client is null and not v_walk and not (p ? 'new_client') then v_new := v_old; end if;
  end if;
  -- wave 4.2b: storing a new or changed form needs the CRM edit right; keeping the stored one needs none
  if v_new is not null and v_new is distinct from v_old and not pos_can_add_client(p_actor) then
    raise exception 'Your account cannot add clients. Choose a client on file, or Walk-in.';
  end if;
  for pc in select o.piece_id, o.serial, o.state, o.price_uzs cur_price, (e->>'price_uzs')::numeric line_price
              from jsonb_array_elements(v_lines) e
              left join ops_pieces o on o.piece_id = (e->>'piece_id')::uuid
             order by (e->>'piece_id')::uuid loop
    if pc.piece_id is null then raise exception 'piece not found'; end if;
    if pc.state <> 'in_stock' then raise exception 'piece % is not in stock', pc.serial; end if;
    -- wave 4.2a: a price, when given, is the piece's Inventory price (as pos_post_sale checks it)
    if pc.line_price is not null and pc.line_price is distinct from pc.cur_price then
      if pc.cur_price is null then raise exception 'Piece % has no price in Inventory. It cannot be sold until it has one.', pc.serial; end if;
      raise exception 'The price of piece % is % so''m in Inventory. Remove the piece and add it again.', pc.serial, pos_fmt_uzs(pc.cur_price);
    end if;
    select min(draft_id) into v_held from pos_draft_lines
     where mode = v_mode and piece_id = pc.piece_id and draft_id is distinct from v_draft;
    if v_held is not null then raise exception 'piece % is in suspended sale %', pc.serial, v_held; end if;
  end loop;
  -- wave 4.2b: at most five suspended sales per mode. The count is taken under a transaction advisory lock of the
  -- mode, the last lock this function takes (after the pieces and the draft row), so two devices suspending at the
  -- same moment are counted one after the other (the second sees the first's sale once it commits) and the order of
  -- locks stays the one pos_post_sale uses. Re-suspending a resumed sale (v_draft) adds none and is not counted.
  if v_draft is null then
    perform pg_advisory_xact_lock(hashtext('pos_drafts:' || v_mode));
    select count(*) into v_count from pos_drafts where mode = v_mode;
    if v_count >= 5 then
      raise exception 'Five sales are already suspended. Resume or cancel one of them first.';
    end if;
    insert into pos_drafts(mode, client_id, walk_in, seller, fiscal_ref, created_by, discount_reason, new_client)
    values (v_mode, v_client, v_walk, v_seller, nullif(btrim(p->>'fiscal_ref'), ''),
            coalesce(nullif(btrim(p_actor), ''), 'unknown'), v_reason, v_new)
    returning draft_id into v_draft;
  else
    update pos_drafts
       set client_id = v_client, walk_in = v_walk, seller = v_seller, fiscal_ref = nullif(btrim(p->>'fiscal_ref'), ''),
           discount_reason = v_reason, new_client = v_new, updated_at = now()
     where draft_id = v_draft;
    delete from pos_draft_lines where draft_id = v_draft;
  end if;

  i := 0;
  for l in select e from jsonb_array_elements(v_lines) e loop
    i := i + 1;
    insert into pos_draft_lines(draft_id, line_no, piece_id, price_uzs, discount_pct, net_uzs, seller, mode)
    values (v_draft, i, (l->>'piece_id')::uuid, (l->>'price_uzs')::bigint, coalesce((l->>'discount_pct')::numeric, 0),
            case when l->>'price_uzs' is not null and l->>'net_uzs' is not null
                 then pos_line_net((l->>'price_uzs')::numeric, coalesce((l->>'discount_pct')::numeric, 0), (l->>'net_uzs')::numeric)::bigint end,
            v_srcs[i], v_mode);
  end loop;

  return jsonb_build_object('draft_id', v_draft);
end $function$;
revoke execute on function public.pos_suspend(jsonb, text) from public, anon, authenticated;
grant execute on function public.pos_suspend(jsonb, text) to service_role;

CREATE OR REPLACE FUNCTION public.pos_drafts_list(p_mode text)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
begin
  if p_mode is null or p_mode not in ('training', 'live') then raise exception 'mode must be training or live'; end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object(
             'draft_id', d.draft_id, 'created_by', d.created_by, 'created_at', d.created_at,
             'client_id', d.client_id, 'walk_in', d.walk_in, 'discount_reason', d.discount_reason,
             'seller', (select r.label from crm_sales_reps r where r.source_name = d.seller),
             'lines', coalesce((
               select jsonb_agg(jsonb_build_object(
                        'piece_id', l.piece_id, 'serial', o.serial, 'brand', o.brand, 'model_name', m.model_name,
                        'price_uzs', o.price_uzs, 'discount_pct', trim_scale(l.discount_pct),
                        'net_uzs', case when l.price_uzs is not distinct from o.price_uzs then l.net_uzs end, 'image', m.image_key,
                        'seller', (select r.label from crm_sales_reps r where r.source_name = l.seller))
                      order by l.line_no)
                 from pos_draft_lines l
                 join ops_pieces o on o.piece_id = l.piece_id
                 left join cat_models m on m.model_id = o.model_id
                where l.draft_id = d.draft_id), '[]'::jsonb))
           order by d.created_at desc, d.draft_id desc)
      from pos_drafts d where d.mode = p_mode), '[]'::jsonb);
end $function$;
revoke execute on function public.pos_drafts_list(text) from public, anon, authenticated;
grant execute on function public.pos_drafts_list(text) to service_role;

CREATE OR REPLACE FUNCTION public.pos_drafts_view(p_mode text, p_with_clients boolean)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
begin
  if p_mode is null or p_mode not in ('training', 'live') then raise exception 'mode must be training or live'; end if;
  return coalesce((
    select jsonb_agg(x.doc || jsonb_build_object(
             'pieces', jsonb_array_length(x.doc->'lines'),
             'total', (select coalesce(sum(coalesce((l->>'net_uzs')::numeric,
                                                    pos_line_net((l->>'price_uzs')::numeric, (l->>'discount_pct')::numeric, null))), 0)
                         from jsonb_array_elements(x.doc->'lines') l where l->>'price_uzs' is not null))
           order by x.created_at desc, x.draft_id desc)
      from (
        select d.draft_id, d.created_at, jsonb_build_object(
                 'draft_id', d.draft_id, 'created_by', d.created_by, 'created_at', d.created_at, 'updated_at', d.updated_at,
                 'client_id', d.client_id, 'walk_in', d.walk_in, 'discount_reason', d.discount_reason,
                 'has_new_client', d.new_client is not null,
                 'client_name', case when p_with_clients and d.client_id is not null
                                     then (select q.display_name from crm_queue q where q.client_id = d.client_id) end,
                 'new_client', case when p_with_clients then d.new_client end,
                 'seller', (select r.label from crm_sales_reps r where r.source_name = d.seller),
                 'lines', coalesce((
                   select jsonb_agg(jsonb_build_object(
                            'piece_id', l.piece_id, 'serial', o.serial, 'brand', o.brand, 'model_name', m.model_name,
                            'price_uzs', o.price_uzs, 'discount_pct', trim_scale(l.discount_pct),
                            'net_uzs', case when l.price_uzs is not distinct from o.price_uzs then l.net_uzs end, 'image', m.image_key,
                            'seller', (select r.label from crm_sales_reps r where r.source_name = l.seller))
                          order by l.line_no)
                     from pos_draft_lines l
                     join ops_pieces o on o.piece_id = l.piece_id
                     left join cat_models m on m.model_id = o.model_id
                    where l.draft_id = d.draft_id), '[]'::jsonb)) doc
          from pos_drafts d where d.mode = p_mode) x), '[]'::jsonb);
end $function$;
revoke execute on function public.pos_drafts_view(text, boolean) from public, anon, authenticated;
grant execute on function public.pos_drafts_view(text, boolean) to service_role;

CREATE OR REPLACE FUNCTION public.pos_receipt_text(p_ticket uuid, p_lang text DEFAULT 'en'::text)
 RETURNS text
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare t ops_tickets%rowtype; v text[] := '{}'; r record; v_total numeric; ru boolean := (p_lang = 'ru');
begin
  select * into t from ops_tickets where ticket_id = p_ticket;
  if not found then raise exception 'ticket % not found', p_ticket; end if;
  if t.source = 'training' then
    v := array_append(v, case when ru then 'УЧЕБНЫЙ ЧЕК — НЕ ПРОДАЖА' else 'TRAINING — NOT A SALE' end);
  end if;
  v := array_append(v, 'DELARDI'::text);
  v := array_append(v, coalesce((select case when ru then coalesce(nullif(btrim(shop_address_ru), ''), shop_address)
                                             else shop_address end from pos_settings where id = 1), ''));
  v := array_append(v, format(case when ru then 'Чек %s · %s' else 'Ticket %s · %s' end, coalesce(t.display_no, t.ticket_no),
                              to_char(t.loaded_at at time zone 'Asia/Tashkent', 'DD.MM.YYYY HH24:MI')));
  v := array_append(v, (case when ru then 'Продавец: ' else 'Seller: ' end)
                       || coalesce((select label from crm_sales_reps where source_name = t.seller), ''));
  v := array_append(v, (case when ru then 'Клиент: ' else 'Client: ' end)
                       || case when t.client_id is null then (case when ru then 'Без карты клиента' else 'Walk-in' end)
                               else coalesce((select display_name from crm_queue where client_id = t.client_id), t.client_id) end);
  for r in select l.*, m.retail_category,
                  (select string_agg(case when ru then pos_key_label_ru(k) else pos_key_label(k) end, ', ')
                     from unnest(m.metal_keys) k) metals
             from ops_ticket_lines l left join cat_models m on m.model_id = l.model_id
            where l.ticket_id = p_ticket order by l.line_no loop
    v := array_append(v, coalesce(nullif(concat_ws(' · ', r.brand_raw, r.item_name), ''), '—'));
    v := array_append(v, concat_ws(' · ', (case when ru then 'Арт. ' else 'Ref. ' end) || coalesce(nullif(btrim(r.article), ''), '—'),
                                   case when ru then pos_key_label_ru(r.retail_category) else pos_key_label(r.retail_category) end,
                                   nullif(r.metals, ''),
                                   (case when ru then 'Размер ' else 'Size ' end) || nullif(btrim(r.size), '')));
    if nullif(btrim(r.serial_raw), '') is not null then
      v := array_append(v, (case when ru then 'С/Н ' else 'S/N ' end) || btrim(r.serial_raw));
    end if;
    v := array_append(v, format('%s −%s%% = %s', pos_fmt_uzs(r.price_current), trim_scale(coalesce(r.discount_pct, 0)),
                     pos_fmt_uzs(r.net)));
  end loop;
  select coalesce(sum(net), 0) into v_total from ops_ticket_lines where ticket_id = p_ticket;
  v := array_append(v, (case when ru then 'Итого ' else 'Total ' end) || pos_fmt_uzs(v_total));
  for r in select * from ops_ticket_payments where ticket_id = p_ticket order by payment_id loop
    v := array_append(v, (case when r.method = 'cash' then (case when ru then 'Наличные' else 'Cash' end)
                    when r.method = 'transfer' then (case when ru then 'Перевод' else 'Transfer' end)
                    when r.card_type = 'uzcard' then 'Uzcard' when r.card_type = 'humo' then 'Humo'
                    when r.card_type = 'visa' or r.method = 'visa' then 'Visa' else initcap(r.method) end
               || ' ' || pos_fmt_uzs(r.amount)));
  end loop;
  return array_to_string(v, E'\n');
end $function$;
revoke execute on function public.pos_receipt_text(uuid, text) from public, anon, authenticated;
grant execute on function public.pos_receipt_text(uuid, text) to service_role;

CREATE OR REPLACE FUNCTION public.pos_ticket_detail(p_ticket uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare t ops_tickets%rowtype;
begin
  select * into t from ops_tickets where ticket_id = p_ticket;
  if not found then return null; end if;
  return jsonb_build_object(
    'ticket', to_jsonb(t) - 'seller_raw' - 'card_no' - 'source_file' - 'seller_id',
    -- a line's seller link (ops_ticket_lines.seller_id, wave 5 slice 5.3b) stays out, as the ticket's does
    'lines', coalesce((select jsonb_agg((to_jsonb(l) - 'extra' - 'ticket_id' - 'seller_id')
                                        || jsonb_build_object('seller', l.extra->>'seller') order by l.line_no)
                         from ops_ticket_lines l where l.ticket_id = t.ticket_id), '[]'::jsonb),
    'payments', coalesce((select jsonb_agg(to_jsonb(y) - 'ticket_id' order by y.payment_id)
                            from ops_ticket_payments y where y.ticket_id = t.ticket_id), '[]'::jsonb),
    'client_name', coalesce((select display_name from crm_queue where client_id = t.client_id), t.client_raw));
end $function$;
revoke execute on function public.pos_ticket_detail(uuid) from public, anon, authenticated;
grant execute on function public.pos_ticket_detail(uuid) to service_role;

CREATE OR REPLACE FUNCTION public.pos_ticket_find(p jsonb, p_match_client boolean)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare
  v_p      jsonb := case when jsonb_typeof(p) = 'object' then p else '{}'::jsonb end;
  v_q      text := nullif(btrim(coalesce(v_p->>'q', '')), '');
  v_like   text;
  v_from   date := nullif(btrim(v_p->>'from'), '')::date;
  v_to     date := nullif(btrim(v_p->>'to'), '')::date;
  v_seller text := nullif(btrim(v_p->>'seller'), '');
  v_source text := nullif(btrim(v_p->>'source'), '');
  v_status text := nullif(btrim(v_p->>'status'), '');
  v_train  boolean := coalesce((v_p->>'training')::boolean, false);
  v_page   int := greatest(coalesce(nullif(btrim(v_p->>'page'), '')::int, 1), 1);
  v_res    jsonb;
begin
  if v_source is not null and v_source not in ('colibri', 'delardi') then
    raise exception 'source must be colibri or delardi';
  end if;
  if v_status is not null and v_status not in ('posted', 'void') then
    raise exception 'status must be posted or void';
  end if;
  if v_from is null and v_to is null then
    v_from := (now() at time zone 'Asia/Tashkent')::date - 29;
  end if;
  -- \ % _ escaped, so the text matches literally
  if v_q is not null then v_like := '%' || regexp_replace(v_q, '([\\%_])', '\\\1', 'g') || '%'; end if;

  with f as (
    select t.ticket_id, t.ticket_no, t.colibri_no, t.display_no, t.colibri_check, t.source, t.sold_at, t.status, t.seller, t.client_id, t.walk_in, t.loaded_at,
           case when p_match_client then coalesce(cq.display_name, t.client_raw) end client_name,
           (select coalesce(sum(case l.kind when 'refund' then -l.net else l.net end), 0)
              from ops_ticket_lines l where l.ticket_id = t.ticket_id) net,
           (select count(*) from ops_ticket_lines l where l.ticket_id = t.ticket_id) n_lines,
           (select nullif(concat_ws(' ', l.brand_raw, l.item_name), '')
              from ops_ticket_lines l where l.ticket_id = t.ticket_id order by l.line_no limit 1) first_item
      from ops_tickets t
      left join crm_queue cq on cq.client_id = t.client_id
     where (case when v_train then t.source = 'training' else t.source <> 'training' end)
       and (v_from is null or t.sold_at >= v_from)
       and (v_to is null or t.sold_at <= v_to)
       and (v_seller is null or t.seller = v_seller)
       and (v_source is null or t.source = v_source)
       and (v_status is null or t.status = v_status)
       and (v_q is null
            or upper(t.ticket_no) = upper(v_q) or upper(t.colibri_no) = upper(v_q)
            or (p_match_client and (t.client_raw ilike v_like escape '\'
                                   or cq.display_name ilike v_like escape '\'))
            or exists (select 1 from ops_ticket_lines l
                        where l.ticket_id = t.ticket_id
                          and (l.serial_raw ilike v_like escape '\' or l.article ilike v_like escape '\'
                               or l.brand_raw ilike v_like escape '\')))
  )
  select jsonb_build_object(
           'count', (select count(*) from f),
           'void_count', (select count(*) from f where status = 'void'),
           'net_total', (select coalesce(sum(net), 0) from f where status = 'posted'),
           'page', v_page,
           'rows', coalesce((select jsonb_agg(jsonb_build_object(
                       'ticket_id', x.ticket_id, 'ticket_no', x.ticket_no, 'display_no', coalesce(x.display_no, x.ticket_no), 'colibri_no', x.colibri_no, 'colibri_check', x.colibri_check, 'source', x.source, 'sold_at', x.sold_at,
                       'status', x.status, 'seller', x.seller, 'client_id', x.client_id, 'client_name', x.client_name,
                       'walk_in', x.walk_in,
                       'items', x.first_item || case when x.n_lines > 1 then ' ×' || x.n_lines else '' end,
                       'lines', x.n_lines, 'net', x.net) order by x.sold_at desc, x.ticket_no desc)
                      from (select * from f order by sold_at desc, ticket_no desc
                             limit 50 offset (v_page - 1) * 50) x), '[]'::jsonb))
    into v_res;
  return v_res;
end $function$;
revoke execute on function public.pos_ticket_find(jsonb, boolean) from public, anon, authenticated;
grant execute on function public.pos_ticket_find(jsonb, boolean) to service_role;

CREATE OR REPLACE FUNCTION public.pos_ticket_list(p jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare
  v_p      jsonb := case when jsonb_typeof(p) = 'object' then p else '{}'::jsonb end;
  v_q      text := nullif(btrim(coalesce(v_p->>'q', '')), '');
  v_like   text;
  v_from   date := nullif(btrim(v_p->>'from'), '')::date;
  v_to     date := nullif(btrim(v_p->>'to'), '')::date;
  v_seller text := nullif(btrim(v_p->>'seller'), '');
  v_source text := nullif(btrim(v_p->>'source'), '');
  v_status text := nullif(btrim(v_p->>'status'), '');
  v_train  boolean := coalesce((v_p->>'training')::boolean, false);
  v_page   int := greatest(coalesce(nullif(btrim(v_p->>'page'), '')::int, 1), 1);
  v_res    jsonb;
begin
  if v_source is not null and v_source not in ('colibri', 'delardi') then
    raise exception 'source must be colibri or delardi';
  end if;
  if v_status is not null and v_status not in ('posted', 'void') then
    raise exception 'status must be posted or void';
  end if;
  if v_from is null and v_to is null then
    v_from := (now() at time zone 'Asia/Tashkent')::date - 29;
  end if;
  -- \ % _ escaped, so the text matches literally
  if v_q is not null then v_like := '%' || regexp_replace(v_q, '([\\%_])', '\\\1', 'g') || '%'; end if;

  with f as (
    select t.ticket_id, t.ticket_no, t.colibri_no, t.display_no, t.colibri_check, t.source, t.sold_at, t.status, t.seller, t.client_id, t.walk_in, t.loaded_at,
           coalesce(cq.display_name, t.client_raw) client_name,
           (select coalesce(sum(case l.kind when 'refund' then -l.net else l.net end), 0)
              from ops_ticket_lines l where l.ticket_id = t.ticket_id) net,
           (select count(*) from ops_ticket_lines l where l.ticket_id = t.ticket_id) n_lines,
           (select nullif(concat_ws(' ', l.brand_raw, l.item_name), '')
              from ops_ticket_lines l where l.ticket_id = t.ticket_id order by l.line_no limit 1) first_item
      from ops_tickets t
      left join crm_queue cq on cq.client_id = t.client_id
     where (case when v_train then t.source = 'training' else t.source <> 'training' end)
       and (v_from is null or t.sold_at >= v_from)
       and (v_to is null or t.sold_at <= v_to)
       and (v_seller is null or t.seller = v_seller)
       and (v_source is null or t.source = v_source)
       and (v_status is null or t.status = v_status)
       and (v_q is null
            or upper(t.ticket_no) = upper(v_q) or upper(t.colibri_no) = upper(v_q)
            or t.client_raw ilike v_like escape '\'
            or cq.display_name ilike v_like escape '\'
            or exists (select 1 from ops_ticket_lines l
                        where l.ticket_id = t.ticket_id
                          and (l.serial_raw ilike v_like escape '\' or l.article ilike v_like escape '\'
                               or l.brand_raw ilike v_like escape '\')))
  )
  select jsonb_build_object(
           'count', (select count(*) from f),
           'void_count', (select count(*) from f where status = 'void'),
           'net_total', (select coalesce(sum(net), 0) from f where status = 'posted'),
           'page', v_page,
           'rows', coalesce((select jsonb_agg(jsonb_build_object(
                       'ticket_id', x.ticket_id, 'ticket_no', x.ticket_no, 'display_no', coalesce(x.display_no, x.ticket_no), 'colibri_no', x.colibri_no, 'colibri_check', x.colibri_check, 'source', x.source, 'sold_at', x.sold_at,
                       'status', x.status, 'seller', x.seller, 'client_id', x.client_id, 'client_name', x.client_name,
                       'walk_in', x.walk_in,
                       'items', x.first_item || case when x.n_lines > 1 then ' ×' || x.n_lines else '' end,
                       'lines', x.n_lines, 'net', x.net) order by x.sold_at desc, x.ticket_no desc)
                      from (select * from f order by sold_at desc, ticket_no desc
                             limit 50 offset (v_page - 1) * 50) x), '[]'::jsonb))
    into v_res;
  return v_res;
end $function$;
revoke execute on function public.pos_ticket_list(jsonb) from public, anon, authenticated;
grant execute on function public.pos_ticket_list(jsonb) to service_role;

-- ---------------------------------------------------------------------------------------------------------------
-- The label helper, read by nothing now
drop function if exists public.pos_seller_label(uuid, text);

commit;

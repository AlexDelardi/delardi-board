-- Rollback of 20261223_reg_w4_2a_guardrails: the till's price lock, discount reason, discount notice and the 40% rule
-- go. pos_post_sale, pos_suspend, pos_drafts_list and ops_has_right go back to their bodies before 4.2a (copied from the
-- database as it stood after 20261222_perf_w4_1e_manager_rules.sql). One transaction.
-- The reasons typed on posted tickets and on suspended sales are DROPPED with their columns; the notices of kind
-- 'discount' already in sec_notices stay (they are plain text, and Access lists them under their kind name).
-- Order of going back: revert the merge (the till page); deploy the previous sales-api; run this file; then
-- notify pgrst, 'reload schema';
begin;
set local lock_timeout = '5s';

-- part B (20261223_reg_w4_2b_drafts_clients.sql) is built on this part: roll it back first (its file), or this stops
do $$
begin
  if to_regprocedure('public.pos_drafts_view(text,boolean)') is not null
     or exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'pos_drafts' and column_name = 'new_client') then
    raise exception 'Part B (reg_w4_2b) is still applied. Run rollback/reg_w4_2b_drafts_clients_rollback.sql first, then this.';
  end if;
end $$;

CREATE OR REPLACE FUNCTION public.ops_has_right(p_actor text, p_right text)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
  select coalesce((
    select case p_right when 'manage_stock' then u.can_manage_stock
                        when 'edit_stock' then u.can_manage_stock and u.can_edit_stock
                         when 'view_stock' then u.can_view_stock
                        when 'view_cost' then u.can_view_cost
                        when 'view_performance' then u.can_view_performance
                        when 'manage_catalogue' then u.can_view_catalogue and u.can_manage_catalogue
                        else false end
      from board_users u
     where u.name = p_actor and u.active
     limit 1), false);
$function$;
revoke execute on function public.ops_has_right(text, text) from public, anon, authenticated;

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
begin
  -- shape
  if jsonb_array_length(v_lines) = 0 then raise exception 'no lines'; end if;
  if exists (select 1 from jsonb_array_elements(v_lines) e where nullif(e->>'piece_id', '') is null) then
    raise exception 'no lines: a line has no piece';
  end if;
  if (select count(distinct (e->>'piece_id')::uuid) from jsonb_array_elements(v_lines) e) <> jsonb_array_length(v_lines) then
    raise exception 'piece listed twice';
  end if;
  if (v_client is null and not v_walk) or (v_client is not null and v_walk) then
    raise exception 'choose a client or walk-in';
  end if;
  if v_client is not null and not exists (select 1 from crm_clients where client_id = v_client
                                                                       and record_state not in ('merged', 'deleted')) then
    raise exception 'choose a client or walk-in: client % not found', v_client;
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
  end loop;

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
  for pc in select o.piece_id, o.serial, o.state
              from jsonb_array_elements(v_lines) e
              left join ops_pieces o on o.piece_id = (e->>'piece_id')::uuid
             order by (e->>'piece_id')::uuid loop
    if pc.piece_id is null then raise exception 'piece not found'; end if;
    if pc.state <> 'in_stock' then raise exception 'piece % is not in stock', pc.serial; end if;
    select min(draft_id) into v_held from pos_draft_lines
     where mode = v_mode and piece_id = pc.piece_id and draft_id is distinct from v_draft;
    if v_held is not null then raise exception 'piece % is in suspended sale %', pc.serial, v_held; end if;
  end loop;
  if exists (select 1 from pos_drafts where mode = v_mode and draft_id is distinct from v_draft) then
    raise exception 'another sale is suspended';
  end if;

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

  -- ticket
  v_tno := case when v_mode = 'live' then 'D-' || lpad(nextval('pos_ticket_no_seq')::text, 6, '0')
                else 'T-' || lpad(nextval('pos_training_no_seq')::text, 6, '0') end;
  insert into ops_tickets(store_id, source, ticket_no, sold_at, seller, client_id, walk_in, entered_by, fiscal_ref, status,
                          colibri_no, display_no)
  values (1, case when v_mode = 'live' then 'delardi' else 'training' end, v_tno,
          (now() at time zone 'Asia/Tashkent')::date, v_seller, v_client, v_walk, p_actor,
          nullif(btrim(p->>'fiscal_ref'), ''), 'posted',
          v_cno, case when v_main = 'colibri' then v_cno end)
  returning ticket_id into v_tid;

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
  if v_draft is not null then
    delete from pos_drafts where draft_id = v_draft and mode = v_mode;
    insert into pos_settings_log(actor, field, new_value)
    values (coalesce(nullif(btrim(p_actor), ''), 'unknown'), 'draft_posted', v_draft || ' → ' || v_tno);
  end if;

  return jsonb_build_object('ticket_id', v_tid, 'ticket_no', v_tno, 'display_no', case when v_main = 'colibri' then v_cno else v_tno end, 'colibri_no', v_cno, 'mode', v_mode, 'total', v_total,
                            'cash_notice', v_cash > v_notice);
end $function$;
revoke execute on function public.pos_post_sale(jsonb, text) from public, anon, authenticated;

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
    perform 1 from pos_drafts where draft_id = v_draft and mode = v_mode for update;
    if not found then raise exception 'suspended sale % not found', v_draft; end if;
  end if;
  for pc in select o.piece_id, o.serial, o.state
              from jsonb_array_elements(v_lines) e
              left join ops_pieces o on o.piece_id = (e->>'piece_id')::uuid
             order by (e->>'piece_id')::uuid loop
    if pc.piece_id is null then raise exception 'piece not found'; end if;
    if pc.state <> 'in_stock' then raise exception 'piece % is not in stock', pc.serial; end if;
    select min(draft_id) into v_held from pos_draft_lines
     where mode = v_mode and piece_id = pc.piece_id and draft_id is distinct from v_draft;
    if v_held is not null then raise exception 'piece % is in suspended sale %', pc.serial, v_held; end if;
  end loop;
  -- one till: a new suspended sale only while none of this mode exists (pos_post_sale refuses every post
  -- while another draft exists, so two would block each other); checked after the holds
  if v_draft is null and exists (select 1 from pos_drafts where mode = v_mode) then
    raise exception 'another sale is suspended';
  end if;

  if v_draft is null then
    -- pos_drafts_one_per_mode makes the one-till rule atomic: two devices suspending at the same moment
    -- cannot both pass the check above and both insert
    begin
      insert into pos_drafts(mode, client_id, walk_in, seller, fiscal_ref, created_by)
      values (v_mode, v_client, v_walk, v_seller, nullif(btrim(p->>'fiscal_ref'), ''),
              coalesce(nullif(btrim(p_actor), ''), 'unknown'))
      returning draft_id into v_draft;
    exception when unique_violation then
      raise exception 'another sale is suspended';
    end;
  else
    update pos_drafts
       set client_id = v_client, walk_in = v_walk, seller = v_seller, fiscal_ref = nullif(btrim(p->>'fiscal_ref'), ''),
           updated_at = now()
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
             'client_id', d.client_id, 'walk_in', d.walk_in,
             'seller', (select r.label from crm_sales_reps r where r.source_name = d.seller),
             'lines', coalesce((
               select jsonb_agg(jsonb_build_object(
                        'piece_id', l.piece_id, 'serial', o.serial, 'brand', o.brand, 'model_name', m.model_name,
                        'price_uzs', l.price_uzs, 'discount_pct', trim_scale(l.discount_pct), 'net_uzs', l.net_uzs, 'image', m.image_key,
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

alter table public.pos_drafts drop column if exists discount_reason;
alter table public.ops_tickets drop column if exists discount_reason;

commit;

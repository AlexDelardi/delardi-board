-- BEFORE THIS: undo 20270123_cat_photo_01_shared_file when it is live (db/rollback/cat_photo_01_shared_file_rollback.sql). This file
-- brings back a cat_photo_remove that always names its files for deletion, also a file another design still shows.
-- Rollback of 20270101_ops_w5_05_freeze_copy: back to after wave 5, slice 5.3c (the CRM's copy of the sales is written
-- again). One transaction. Then
-- notify pgrst, 'reload schema';
-- No page goes back with it. The service crm-import of follow-up 5.5 refuses a Colibri ticket load by itself: to load
-- Colibri tickets again, deploy the crm-import of before 5.5 (crm/src/import-api at commit b62b3c1).
--   * The table crm_purchase_history is renamed crm_transactions again; its two freeze triggers and their function
--     crm_purchase_history_frozen are dropped; service_role holds every right on it again; the link to the ticket
--     line empties itself again when the ticket line is deleted (ON DELETE SET NULL). No row is touched.
--   * The four refreshers of the copy are back, with their two triggers: cat_link_transactions, edt_photo_crm_refresh,
--     cat_photos_relink (trigger on cat_photos) and crm_transactions_cat_link (trigger on the copy). The step's own
--     cat_link_purchase_history (the Catalogue load's match of the two link columns) is dropped: cat_load calls
--     cat_link_transactions again, which does the same and refreshes the stored names and picture too.
--   * pos_post_sale, pos_void_ticket, crm_merge, cat_load, cat_photo_add, cat_photo_remove, cat_photo_main,
--     cat_photo_batch, crm_brand_canon, the six crm_import_ functions, ops_load_tickets, ops_link_crm_tickets,
--     ops_sales_compare and ops_sales_compare_detail go back to their texts of before the step (copied below from
--     db/functions/ at commit b62b3c1), with their rights: the loaders and the comparison are open to service_role
--     again, and so is the view crm_lines_copy. The comments the step wrote are taken off.
-- Not undone, and harmless for the screens (they read the tickets either way, since slice 5.2b step 2):
--   * a sale posted while the step was live has no line in the copy, and a sale of before the step that was voided
--     while it was live still has one. The comparison (db/checks/sales_compare.sql) names them: line.only_in_tickets
--     and line.only_in_copy. They matter only if slice 5.2b step 2 were rolled back too (its migration then stops
--     until the copy holds the same lines);
--   * a merge made while the step was live rewrote no line of the copy: the copy's lines of the merged record still
--     name it, and read under its survivor (crm_client_now);
--   * the copy's stored names and picture (cat_name_ru, cat_name_en, cat_thumb_url) were not refreshed while the
--     step was live (its two Catalogue link columns, cat_model_id and cat_variant_id, were, by every Catalogue
--     load): the next Catalogue load refreshes all five columns (cat_link_transactions).
-- Safe to run twice.
begin;
set local lock_timeout = '5s';

-- The locks, all of them up front and each in the strongest mode this file needs, so that none is taken or raised
-- later, in the order the step took them, which is the order the till takes them when it posts a sale (the ticket
-- line, then the copy's line, whose insert trigger reads the Catalogue's photos), and the old name:
--   ops_ticket_lines   ACCESS EXCLUSIVE: the link from the copy is dropped and made again (ON DELETE SET NULL), and
--                      dropping it takes this lock on the table the link points at;
--   the copy           ACCESS EXCLUSIVE: the rename, its triggers, its link;
--   cat_photos         ACCESS EXCLUSIVE: its trigger cat_photos_relink is made again;
--   crm_merge_log      SHARE UPDATE EXCLUSIVE: a column comment; it stops no reader and no writer.
-- Nothing else is locked later in a way a reader or a writer waits for (replacing a function, a grant and a revoke
-- lock no table; the comment on the view crm_lines_copy takes SHARE UPDATE EXCLUSIVE on that view alone). A sale
-- in flight holds its locks in this same order. A Catalogue load (cat_load) takes them the other way round (it can
-- move a photo, then matches the purchase history, then reads the ticket lines): run this file in a quiet minute,
-- with no Catalogue load running. When it gives up (lock timeout or deadlock) it has changed nothing, and is simply
-- run again.
do $$
begin
  if to_regclass('public.crm_transactions') is not null and to_regclass('public.crm_purchase_history') is not null then
    raise exception 'both crm_transactions and crm_purchase_history exist: nothing was changed';
  end if;
  lock table public.ops_ticket_lines in access exclusive mode;
  if to_regclass('public.crm_purchase_history') is not null then
    lock table public.crm_purchase_history in access exclusive mode;
  else
    lock table public.crm_transactions in access exclusive mode;
  end if;
  lock table public.cat_photos in access exclusive mode;
  lock table public.crm_merge_log in share update exclusive mode;
  if to_regclass('public.crm_purchase_history') is not null then
    drop trigger if exists crm_purchase_history_frozen on public.crm_purchase_history;
    drop trigger if exists crm_purchase_history_frozen_truncate on public.crm_purchase_history;
    alter table public.crm_purchase_history rename to crm_transactions;
  end if;
end $$;
drop function if exists public.crm_purchase_history_frozen();
drop function if exists public.cat_link_purchase_history();
comment on table public.crm_transactions is null;
comment on column public.ops_ticket_lines.purchase_no is
  'The number the CRM knows this purchase by. From the sequence of the old copy (crm_transactions), so the numbers of old lines are kept.';
comment on column public.crm_merge_log.moved_tx is null;
grant all on table public.crm_transactions to service_role;
grant all on table public.crm_lines_copy to service_role;
comment on view public.crm_lines_copy is null;

-- the link to the ticket line empties itself again (both tables are already locked ACCESS EXCLUSIVE: see the top)
do $$
begin
  if (select c.confdeltype from pg_constraint c
       where c.conrelid = 'public.crm_transactions'::regclass and c.conname = 'crm_transactions_ticket_line_id_fkey') is distinct from 'n' then
    alter table public.crm_transactions drop constraint if exists crm_transactions_ticket_line_id_fkey;
    alter table public.crm_transactions add constraint crm_transactions_ticket_line_id_fkey
      foreign key (ticket_line_id) references public.ops_ticket_lines(line_id) on delete set null;
  end if;
end $$;

-- ---------------------------------------------------------------------------------------------------------------
-- The four refreshers of the copy and their two triggers (db/functions/ at commit b62b3c1)
CREATE OR REPLACE FUNCTION public.cat_link_transactions()
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare n integer;
begin
  update crm_transactions t set cat_model_id = x.model_id, cat_variant_id = d.variant_id,
    cat_name_ru = d.name_ru, cat_name_en = d.name_en, cat_thumb_url = d.thumb_url
  from (select id, item, (cat_match_article(article)).* from crm_transactions) x
  cross join lateral cat_txn_display(x.model_id, x.variant_id, x.item) d
  where x.id = t.id and (t.cat_model_id, t.cat_variant_id, t.cat_name_ru, t.cat_name_en, t.cat_thumb_url)
    is distinct from (x.model_id, d.variant_id, d.name_ru, d.name_en, d.thumb_url);
  get diagnostics n = row_count;
  return n;
end $function$;
revoke execute on function public.cat_link_transactions() from public, anon, authenticated;
grant execute on function public.cat_link_transactions() to service_role;

CREATE OR REPLACE FUNCTION public.edt_photo_crm_refresh(p_model text)
 RETURNS void
 LANGUAGE sql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
  update crm_transactions t set cat_variant_id = d.variant_id, cat_name_ru = d.name_ru, cat_name_en = d.name_en, cat_thumb_url = d.thumb_url
    from (select id, item, cat_model_id, (cat_match_article(article)).variant_id v0 from crm_transactions where cat_model_id = p_model) x
    cross join lateral cat_txn_display(x.cat_model_id, x.v0, x.item) d
   where t.id = x.id and t.cat_thumb_url is distinct from d.thumb_url;
$function$;
revoke execute on function public.edt_photo_crm_refresh(text) from public, anon, authenticated;
grant execute on function public.edt_photo_crm_refresh(text) to service_role;

CREATE OR REPLACE FUNCTION public.cat_photos_relink()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
begin
  update crm_transactions t set cat_variant_id = d.variant_id, cat_name_ru = d.name_ru, cat_name_en = d.name_en, cat_thumb_url = d.thumb_url
  from (select id, item, cat_model_id, (cat_match_article(article)).variant_id v0 from crm_transactions where cat_model_id = new.model_id) x
  cross join lateral cat_txn_display(x.cat_model_id, x.v0, x.item) d
  where t.id = x.id and t.cat_thumb_url is distinct from d.thumb_url;
  return null;
end $function$;
revoke execute on function public.cat_photos_relink() from public, anon, authenticated;
grant execute on function public.cat_photos_relink() to service_role;

CREATE OR REPLACE FUNCTION public.crm_transactions_cat_link()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare r record; d record;
begin
  select * into r from cat_match_article(new.article);
  select * into d from cat_txn_display(r.model_id, r.variant_id, new.item);
  new.cat_model_id := r.model_id; new.cat_variant_id := d.variant_id;
  new.cat_name_ru := d.name_ru; new.cat_name_en := d.name_en; new.cat_thumb_url := d.thumb_url;
  return new;
end $function$;
revoke execute on function public.crm_transactions_cat_link() from public, anon, authenticated;
grant execute on function public.crm_transactions_cat_link() to service_role;

drop trigger if exists cat_photos_relink on public.cat_photos;
create trigger cat_photos_relink after insert or update on public.cat_photos
  for each row execute function public.cat_photos_relink();
drop trigger if exists crm_transactions_cat_link on public.crm_transactions;
create trigger crm_transactions_cat_link before insert or update of article, item on public.crm_transactions
  for each row execute function public.crm_transactions_cat_link();

-- ---------------------------------------------------------------------------------------------------------------
-- The nineteen functions the step changed, as they were (db/functions/ at commit b62b3c1), with their rights
-- pos_post_sale: writes the line of the copy again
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
  v_sid      uuid;
  v_label    text;
  v_lid      uuid;
  v_line_ids uuid[] := '{}';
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

  -- sellers (wave 5, slice 5.3b): the label the page sent (or a Colibri spelling, from a service of before 5.3b) picks
  -- a switched-on seller, or the store (no one); the link is stored with the person's name beside it, the store as
  -- 'Unassigned' with no link. A line's own seller only where it is not the sale's.
  v_label := nullif(btrim(p->>'seller'), '');
  if v_label is null then raise exception 'choose a seller'; end if;
  v_sid := acc_seller_pick(v_label, format('choose a seller: %s is not a current sales rep', v_label));
  v_seller := coalesce((select u.name from board_users u where u.id = v_sid), 'Unassigned');
  for l in select e from jsonb_array_elements(v_lines) e loop
    v_label := nullif(btrim(l->>'seller'), '');
    if v_label is null then
      v_line_src := v_line_src || v_seller;
      v_line_ids := v_line_ids || v_sid;
    else
      v_lid := acc_seller_pick(v_label, format('choose a seller: %s is not a current sales rep', v_label));
      v_src := coalesce((select u.name from board_users u where u.id = v_lid), 'Unassigned');
      v_line_src := v_line_src || v_src;
      v_line_ids := v_line_ids || v_lid;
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
  insert into ops_tickets(store_id, source, ticket_no, sold_at, seller, seller_id, client_id, walk_in, entered_by, fiscal_ref, status,
                          colibri_no, display_no, discount_reason, client_raw)
  values (1, case when v_mode = 'live' then 'delardi' else 'training' end, v_tno,
          (now() at time zone 'Asia/Tashkent')::date, v_seller, v_sid, v_client,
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
                                 extra, seller_id, piece_id)
    values (v_tid, i, 'sale', 1, pc.article, pc.colour_code, pc.model_name, pc.size, pc.model_id, pc.variant_id,
            pc.serial, pc.brand, pc.price_list, v_price, v_disc, v_price - v_net, v_net,
            case when v_line_src[i] is distinct from v_seller then jsonb_build_object('seller', v_line_src[i]) end,
            case when v_line_src[i] is distinct from v_seller then v_line_ids[i] end,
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

-- pos_void_ticket: deletes the lines of the copy again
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
    -- the ticket's client too: the sale leaves the new reading whether or not the copy held it
    v_ids := array_remove(coalesce(v_ids, '{}') || t.client_id, null);
    if cardinality(v_ids) > 0 then perform crm_recompute_purchases(v_ids); end if;
  end if;

  return jsonb_build_object('ticket_no', t.ticket_no, 'pieces_returned', n);
end $function$;
revoke execute on function public.pos_void_ticket(uuid, text, text) from public, anon, authenticated;
grant execute on function public.pos_void_ticket(uuid, text, text) to service_role;

-- crm_merge: moves the lines of the copy to the survivor again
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
    -- the person links go with the names (wave 5, slice 5.3b)
    client_owner_id   = case when coalesce(k.assigned_owner, k.client_owner) is null then d.client_owner_id else k.client_owner_id end,
    assigned_owner_id = case when coalesce(k.assigned_owner, k.client_owner) is null then d.assigned_owner_id else k.assigned_owner_id end,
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

-- cat_load: refreshes the copy after a load again
CREATE OR REPLACE FUNCTION public.cat_load(p jsonb, p_source text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
 SET statement_timeout TO '120s'
AS $function$
declare run_id bigint; c jsonb; v_variants_removed int; v_variants_kept int; v_ops jsonb;
begin
  -- A load and a sale must not wait on each other: the load takes the piece register first and for itself
  -- (reads go on), so anything changing a piece either finishes before the load starts or waits for it to end.
  lock table ops_pieces in exclusive mode;
  -- then the catalogue writers' lock (see cat_refresh_stock), so a cache rebuild started by a read finishes first
  -- and none starts while the load runs. This order matters: the register first, this second.
  perform pg_advisory_xact_lock(hashtext('cat_refresh_stock'));
  perform set_config('cat.skip_v2', 'on', true);  -- one v2 rebuild at load end, not inside the mid-load overlay
  insert into cat_import_runs(source_file, source_built, notes)
    values (p_source, p->>'built', 'full load') returning id into run_id;

  create temp table _load_variant_ids on commit drop as
    select distinct e->>'variant_id' variant_id from jsonb_array_elements(p->'variants') e;

  delete from cat_links where true;
  delete from cat_attributes a where a.variant_id in (select variant_id from _load_variant_ids);
  delete from cat_pieces where true;
  delete from cat_expected_keys where true;

  -- the designs that were gone before this load, for the two counts at the end (newly hidden, back)
  create temp table _load_gone_before on commit drop as
    select model_id from cat_models where gone_since is not null;

  -- The designs Colibri no longer sends. The guards are the ones the load has always had: a design still shipping
  -- (cat_incoming), one a stock upload created or marked to order, and one we hold a piece of are never on this list.
  create temp table _load_models_gone on commit drop as
    select model_id from cat_models
     where model_id not in (select e->>'model_id' from jsonb_array_elements(p->'models') e)
       and new_since is null   -- created by a stock upload (marked new or not), not in Colibri yet
       and not to_order        -- marked to order by a stock upload
       and model_id not in (select model_id from cat_incoming)
       and model_id not in (select x.model_id from ops_pieces x where x.model_id is not null and x.state not in ('sold', 'not_received'));   -- we hold a piece of it
  -- Hidden, never deleted: the row stays, and with it the colours, photos, error reports and brand-catalogue values
  -- that hang on it. The first load that misses the design dates it; later loads leave the date alone. Its stock
  -- figures go to zero here, as its colours' do further down; cat_refresh_stock() at the end counts the piece
  -- register and finds the same zero (a design with a held piece is never on the list).
  update cat_models m set gone_since = coalesce(m.gone_since, now()), in_stock = false, qty_stock = 0
   where m.model_id in (select model_id from _load_models_gone)
     and (m.gone_since is null or m.in_stock or m.qty_stock <> 0);
  -- A design that was gone and is not on the list now is back: Colibri sends it again (the insert below says so too),
  -- or one of the guards keeps it (marked to order, shipping, a piece held).
  update cat_models m set gone_since = null
   where m.gone_since is not null and m.model_id not in (select model_id from _load_models_gone);

  insert into cat_models
    select (r).* from (select jsonb_populate_record(null::cat_models,
      e || jsonb_build_object('import_run', run_id, 'updated_at', now(), 'search_text', '', 'gone_since', null)) r   -- a design in the load is never gone, whatever the payload carries
      from jsonb_array_elements(p->'models') e) s
  on conflict (model_id) do update set
    article = excluded.article, brand = excluded.brand, brand_raw = excluded.brand_raw, category = excluded.category,
    retail_category = excluded.retail_category, subcategory = excluded.subcategory, collection = excluded.collection,
    model_name = excluded.model_name, gender = coalesce(excluded.gender, cat_models.gender), material = excluded.material,
    name_en = excluded.name_en, name_ru = excluded.name_ru, in_stock = excluded.in_stock,
    qty_stock = excluded.qty_stock, price_min_uzs = excluded.price_min_uzs, price_max_uzs = excluded.price_max_uzs,
    latest_arrival_year = excluded.latest_arrival_year, arrival_years = excluded.arrival_years,
    variant_count = excluded.variant_count, completeness = excluded.completeness,
    missing_crucial = excluded.missing_crucial, has_unconfirmed = excluded.has_unconfirmed,
    import_run = excluded.import_run, updated_at = excluded.updated_at,
    gone_since = null;   -- sent again: back in the Catalogue

  insert into cat_variants
    select (r).* from (select jsonb_populate_record(null::cat_variants,
      e || jsonb_build_object('import_run', run_id, 'updated_at', now())) r
      from jsonb_array_elements(p->'variants') e) s
  on conflict (variant_id) do update set
    model_id = excluded.model_id, colour_code = excluded.colour_code, colour_name_en = excluded.colour_name_en,
    colour_name_ru = excluded.colour_name_ru, material = excluded.material, in_stock = excluded.in_stock,
    qty_stock = excluded.qty_stock, qty_in = excluded.qty_in, qty_sold = excluded.qty_sold,
    price_uzs = excluded.price_uzs, arrival_years = excluded.arrival_years,
    description_ru = excluded.description_ru, description_en = excluded.description_en,
    found_online = excluded.found_online, confidence = excluded.confidence, sources = excluded.sources,
    conflicts = excluded.conflicts, notes = excluded.notes, sort_order = excluded.sort_order,
    import_run = excluded.import_run, updated_at = excluded.updated_at, qty_transit = excluded.qty_transit;

  insert into cat_pieces(serial, variant_id, size, price_uzs, import_run, barcode)
    select x.serial, x.variant_id, x.size, x.price_uzs, run_id, nullif(btrim(x.barcode), '')
    from jsonb_to_recordset(p->'pieces') as x(serial text, variant_id text, size text, price_uzs bigint, barcode text);

  -- variants Colibri no longer sends: removed if nothing points at them, else kept and out of stock.
  -- The colours of a gone design are always kept (last line), so what hangs on a colour stays with it.
  delete from cat_variants v
   where v.variant_id not in (select variant_id from _load_variant_ids)
     and not exists (select 1 from cat_pieces x where x.variant_id = v.variant_id)
     and not exists (select 1 from cat_incoming x where x.variant_id = v.variant_id)
     and not exists (select 1 from cat_reports x where x.variant_id = v.variant_id)
     and not exists (select 1 from cat_overlay x where x.variant_id = v.variant_id)
     and not exists (select 1 from ops_pieces x where x.variant_id = v.variant_id and x.state not in ('sold', 'not_received'))   -- we hold a piece in it
     and not v.to_order   -- a colour marked to order
     and not exists (select 1 from cat_models x where x.model_id = v.model_id and x.new_since is not null)   -- a colour of a design the upload created
     and not exists (select 1 from cat_models x where x.model_id = v.model_id and x.gone_since is not null);   -- a colour of a gone design: hidden with it, not removed
  get diagnostics v_variants_removed = row_count;
  update cat_variants v set in_stock = false, qty_stock = 0
   where v.variant_id not in (select variant_id from _load_variant_ids)
     and not exists (select 1 from cat_incoming x where x.variant_id = v.variant_id)
     and (v.in_stock or v.qty_stock <> 0);
  -- colours of designs still in the Catalogue that the load did not bring (a gone design's colours are not counted)
  v_variants_kept := (select count(*) from cat_variants v where v.variant_id not in (select variant_id from _load_variant_ids)
                        and not exists (select 1 from cat_models x where x.model_id = v.model_id and x.gone_since is not null));

  insert into cat_attributes(variant_id, key, value, value_num, flag, import_run)
    select x.variant_id, x.key, x.value, x.value_num, x.flag, run_id
    from jsonb_to_recordset(p->'attributes') as x(variant_id text, key text, value text, value_num numeric, flag text);
  insert into cat_links select * from jsonb_populate_recordset(null::cat_links, p->'links');
  insert into cat_expected_keys select * from jsonb_populate_recordset(null::cat_expected_keys, p->'expected');
  perform cat_merge_sizes();       -- one model per design: size-coded references fold into it
  -- The fold can choose a gone design as the one that stays (it is the one named in an alias, or the one with photos)
  -- and fold into it a reference this load brought. Colibri then does send that design, under another size: not gone.
  update cat_models m set gone_since = null
   where m.gone_since is not null
     and exists (select 1 from cat_article_alias a
                  where a.model_id = m.model_id
                    and a.article in (select e->>'model_id' from jsonb_array_elements(p->'models') e)
                    and not exists (select 1 from cat_models x where x.model_id = a.article));
  perform cat_apply_incoming();    -- pieces shipped but not in Colibri yet: "in transit"
  perform cat_apply_overlay();     -- brand-catalogue values (brand wins) survive every reload
  perform cat_link_transactions();   -- CRM purchase lines follow the new catalogue
  v_ops := ops_sync_pieces(run_id);  -- the piece register takes in what this load brings
  -- Both refreshes below end with cat_refresh_hidden for every design, so "hidden" follows gone_since before the
  -- search text, the facets, the v2 filter cache and cat_reference() are rebuilt: a gone design is out of all of
  -- them in this same load, and one that came back is in.
  perform cat_refresh_to_order(null);   -- the designs' to-order columns from their colours (a size fold moves marks)
  perform cat_refresh_stock();       -- counts, prices and sizes are the register's, never the load's own
  perform cat_rebuild_search();
  perform cat_rebuild_facets();
  perform cat_rebuild_facets_v2_safe();   -- keep the v2 filter cache in step with this load
  update cat_facet_revision set dirty = false where singleton;
  -- 'models' and 'variants' count what is in the Catalogue as the load leaves it, as they always did: a gone design
  -- and its colours used to be deleted before the count, now they are left out of it. 'models_gone' is how many
  -- designs are gone in all; 'models_hidden' the ones this load hid, 'models_back' the ones it brought back.
  -- 'models_removed' and 'photos_unlinked' keep their places for whoever reads them: a load removes no design and
  -- no photo any more, so both are 0.
  c := jsonb_build_object(
    'models', (select count(*) from cat_models where gone_since is null),
    'variants', (select count(*) from cat_variants v
                  where not exists (select 1 from cat_models x where x.model_id = v.model_id and x.gone_since is not null)),
    'pieces', (select count(*) from cat_pieces), 'attributes', (select count(*) from cat_attributes),
    'links', (select count(*) from cat_links), 'expected', (select count(*) from cat_expected_keys),
    'overlay', (select count(*) from cat_overlay),
    'in_transit', (select coalesce(sum(qty_transit),0) from cat_variants),
    'models_removed', 0, 'photos_unlinked', 0,
    'models_hidden', (select count(*) from cat_models where gone_since is not null
                       and model_id not in (select model_id from _load_gone_before)),
    'models_back', (select count(*) from cat_models where gone_since is null
                     and model_id in (select model_id from _load_gone_before)),
    'models_gone', (select count(*) from cat_models where gone_since is not null),
    'variants_removed', v_variants_removed, 'variants_kept_not_in_load', v_variants_kept,
    'ops', v_ops);
  update cat_import_runs set counts = c where id = run_id;
  drop table _load_variant_ids;
  drop table _load_models_gone;
  drop table _load_gone_before;
  return c || jsonb_build_object('run', run_id);
end $function$;
revoke execute on function public.cat_load(jsonb, text) from public, anon, authenticated;
grant execute on function public.cat_load(jsonb, text) to service_role;

-- cat_photo_add: refreshes the copy again
CREATE OR REPLACE FUNCTION public.cat_photo_add(p_piece uuid, p jsonb, p_actor text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare g record; v_full text := btrim(coalesce(p->>'path_full', '')); v_thumb text := btrim(coalesce(p->>'path_thumb', ''));
  v_file text := btrim(coalesce(p->>'source_file', ''));
begin
  select * into g from edt_photo_guard(p_piece, p_actor);
  if v_full = '' or v_thumb = '' or v_file = '' then raise exception 'The photo is missing its file.'; end if;
  if (select count(*) from cat_photos where model_id = g.o_model and variant_id = g.o_variant) >= 12 then
    raise exception 'This colour already has 12 photos.';
  end if;
  if exists (select 1 from cat_photos where (model_id = g.o_model and source_file = v_file) or path_full = v_full) then
    raise exception 'This photo is already on this design.';
  end if;
  begin
    insert into cat_photos(model_id, variant_id, ord, path_full, path_thumb, width, height, bytes_full, bytes_thumb, source, source_file, added_by)
      values (g.o_model, g.o_variant,
              coalesce((select max(ord) from cat_photos where model_id = g.o_model and variant_id = g.o_variant), 0) + 1,
              v_full, v_thumb, (p->>'width')::int, (p->>'height')::int, (p->>'bytes_full')::int, (p->>'bytes_thumb')::int,
              'manual', v_file, p_actor);
  exception when unique_violation then
    raise exception 'This photo is already on this design.';
  end;
  delete from cat_photos_removed where model_id = g.o_model and source_file = v_file;
  insert into ops_piece_changes(piece_id, field, old_value, new_value, source, actor) values (p_piece, 'photo', null, 'added', 'manual', p_actor);
  perform edt_photo_image_key(g.o_model);
  perform edt_photo_crm_refresh(g.o_model);
  return edt_photo_answer(g.o_model, g.o_variant);
end $function$;
revoke execute on function public.cat_photo_add(uuid, jsonb, text) from public, anon, authenticated;
grant execute on function public.cat_photo_add(uuid, jsonb, text) to service_role;

-- cat_photo_remove: refreshes the copy again
CREATE OR REPLACE FUNCTION public.cat_photo_remove(p_piece uuid, p_photo bigint, p_actor text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare g record; r record; v_file text;
begin
  select * into g from edt_photo_guard(p_piece, p_actor);
  select c.variant_id, c.path_full, c.path_thumb into r from cat_photos c where c.id = p_photo and c.model_id = g.o_model;
  if not found then raise exception 'That photo is not of this design.'; end if;
  select c.source_file into v_file from cat_photos c where c.id = p_photo;
  delete from cat_photos where id = p_photo;
  if v_file is not null then
    insert into cat_photos_removed(model_id, source_file, removed_by) values (g.o_model, v_file, p_actor)
      on conflict (model_id, source_file) do update set removed_at = now(), removed_by = excluded.removed_by;
  end if;
  insert into ops_piece_changes(piece_id, field, old_value, new_value, source, actor) values (p_piece, 'photo', 'removed', null, 'manual', p_actor);
  perform edt_photo_renumber(g.o_model, r.variant_id);
  perform edt_photo_image_key(g.o_model);
  -- after image_key: the relink trigger runs on insert/update only, and before image_key moves
  perform edt_photo_crm_refresh(g.o_model);
  return edt_photo_answer(g.o_model, g.o_variant)
         || jsonb_build_object('removed', jsonb_build_object('path_full', r.path_full, 'path_thumb', r.path_thumb));
end $function$;
revoke execute on function public.cat_photo_remove(uuid, bigint, text) from public, anon, authenticated;
grant execute on function public.cat_photo_remove(uuid, bigint, text) to service_role;

-- cat_photo_main: refreshes the copy again
CREATE OR REPLACE FUNCTION public.cat_photo_main(p_piece uuid, p_photo bigint, p_actor text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare g record; v_var text; v_thumb text;
begin
  select * into g from edt_photo_guard(p_piece, p_actor);
  select c.variant_id, c.path_thumb into v_var, v_thumb from cat_photos c where c.id = p_photo and c.model_id = g.o_model;
  if not found then raise exception 'That photo is not of this design.'; end if;
  update cat_photos set ord = 0 where id = p_photo;
  perform edt_photo_renumber(g.o_model, v_var);
  -- the design's one main photo: the list cards show it
  if exists (select 1 from cat_models where model_id = g.o_model and image_key is distinct from v_thumb) then
    update cat_models set image_key = v_thumb where model_id = g.o_model;
    insert into ops_piece_changes(piece_id, field, old_value, new_value, source, actor) values (p_piece, 'photo', null, 'main', 'manual', p_actor);
  end if;
  perform edt_photo_crm_refresh(g.o_model);
  return edt_photo_answer(g.o_model, g.o_variant);
end $function$;
revoke execute on function public.cat_photo_main(uuid, bigint, text) from public, anon, authenticated;
grant execute on function public.cat_photo_main(uuid, bigint, text) to service_role;

-- cat_photo_batch: refreshes the copy again
CREATE OR REPLACE FUNCTION public.cat_photo_batch(p jsonb, p_commit boolean)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare v_model text := btrim(coalesce(p->>'model_id', '')); v_var text := nullif(btrim(coalesce(p->>'variant_id', '')), '');
  v_file text := btrim(coalesce(p->>'source_file', '')); v_full text := btrim(coalesce(p->>'path_full', ''));
  v_thumb text := btrim(coalesce(p->>'path_thumb', ''));
begin
  if v_model = '' or v_file = '' then raise exception 'The photo is missing its design or file name.'; end if;
  perform 1 from cat_models where model_id = v_model for update;
  if not found then raise exception 'That design is not in the catalogue.'; end if;
  if exists (select 1 from cat_photos where model_id = v_model and source_file = v_file) then
    return jsonb_build_object('status', 'exists');
  end if;
  if exists (select 1 from cat_photos_removed where model_id = v_model and source_file = v_file) then
    return jsonb_build_object('status', 'removed');
  end if;
  if not p_commit then return jsonb_build_object('status', 'new'); end if;
  if v_full = '' or v_thumb = '' then raise exception 'The photo is missing its file.'; end if;
  insert into cat_photos(model_id, variant_id, ord, path_full, path_thumb, width, height, bytes_full, bytes_thumb, source, source_file, source_slug)
    values (v_model, v_var,
            coalesce((select max(ord) from cat_photos where model_id = v_model and variant_id is not distinct from v_var), 0) + 1,
            v_full, v_thumb, (p->>'width')::int, (p->>'height')::int, (p->>'bytes_full')::int, (p->>'bytes_thumb')::int,
            'website', v_file, nullif(p->>'source_slug', ''));
  perform edt_photo_image_key(v_model);
  perform edt_photo_crm_refresh(v_model);
  return jsonb_build_object('status', 'added');
end $function$;
revoke execute on function public.cat_photo_batch(jsonb, boolean) from public, anon, authenticated;
grant execute on function public.cat_photo_batch(jsonb, boolean) to service_role;

-- crm_brand_canon: names crm_transactions again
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
    -- a brand spelled as the sales already spell it: the stored label of the CRM's copy first, then a ticket line's.
    -- Read from the two tables themselves: crm_lines calls this function, so it cannot read crm_lines.
    else coalesce((select brand from crm_transactions where lower(brand) = k and brand <> 'Unassigned' limit 1),
                  (select brand_raw from ops_ticket_lines where lower(brand_raw) = k and brand_raw <> 'Unassigned' limit 1),
                  initcap(btrim(p)))
  end
  from (select nullif(lower(btrim(regexp_replace(coalesce(p, ''), '\s+', ' ', 'g'))), '') as k) x
$function$;
revoke execute on function public.crm_brand_canon(text) from public, anon, authenticated;
grant execute on function public.crm_brand_canon(text) to service_role;

-- crm_import_prepare: open to service_role again
CREATE OR REPLACE FUNCTION public.crm_import_prepare(p_batch bigint)
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare b crm_import_batches%rowtype; v_summary jsonb;
begin
  select * into b from crm_import_batches where id = p_batch for update;
  if not found then perform crm_fail('No such refresh.'); end if;
  if b.status <> 'staged' then perform crm_fail('This refresh has already been decided.'); end if;

  update crm_import_lines set phone_norm = null, advisor = null, advisor_raw = null, brand = null, category = null,
    client_id = null, match = null, candidates = null, new_key = null, dup_tx_id = null, fill_brand = null, fill_advisor = null
  where batch_id = p_batch;
  update crm_import_sales set used = false where batch_id = p_batch;
  update crm_import_cards set client_id = null, match = null where batch_id = p_batch;

  update crm_import_lines l set phone_norm = x.phone
  from (select name_key, min(phone_norm) phone from crm_import_buyers
        where batch_id = p_batch and phone_norm is not null
        group by name_key having count(distinct phone_norm) = 1) x
  where l.batch_id = p_batch and l.name_key = x.name_key;

  with recs as (
    select c.client_id, coalesce(case when c.record_state = 'merged' then c.merged_into end, c.client_id) as target,
           c.record_state, crm_name_key(c.name_colibri) as nk,
           crm_phones_of(c.phone_colibri, c.phone_marketing, c.phone_confirmed, c.match_phone) as phones
    from crm_clients c
  ), keyphones as (
    select name_key, array_agg(distinct phone_norm) phones from crm_import_buyers
    where batch_id = p_batch and phone_norm is not null group by name_key
  ), keys as (
    select distinct l.name_key from crm_import_lines l where l.batch_id = p_batch
  ), cand as (
    select k.name_key,
      array(select distinct r.target from recs r where r.nk = k.name_key and r.record_state not in ('deleted','to_delete')) as by_name,
      array(select distinct r.target from recs r, keyphones kp
            where kp.name_key = k.name_key and r.record_state not in ('deleted','to_delete') and r.phones && kp.phones) as by_phone,
      exists (select 1 from recs r where r.nk = k.name_key and r.record_state in ('deleted','to_delete')) as hits_deleted
    from keys k
  )
  update crm_import_lines l set
    client_id = case
      when cardinality(c.by_name) = 1 and (cardinality(c.by_phone) = 0 or c.by_phone = c.by_name) then c.by_name[1]
      when cardinality(c.by_name) = 0 and cardinality(c.by_phone) = 1 then c.by_phone[1] end,
    match = case
      when cardinality(c.by_name) = 1 and (cardinality(c.by_phone) = 0 or c.by_phone = c.by_name) then 'name'
      when cardinality(c.by_name) = 0 and cardinality(c.by_phone) = 1 then 'phone'
      when cardinality(c.by_name) = 0 and cardinality(c.by_phone) = 0 and not c.hits_deleted then 'new'
      else 'ambiguous' end,
    candidates = case when not (cardinality(c.by_name) = 1 and (cardinality(c.by_phone) = 0 or c.by_phone = c.by_name))
                       and not (cardinality(c.by_name) = 0 and cardinality(c.by_phone) <= 1)
                      then array(select distinct x from unnest(c.by_name || c.by_phone) x) end
  from cand c
  where l.batch_id = p_batch and l.name_key = c.name_key;
  update crm_import_lines set candidates = '{}' where batch_id = p_batch and match = 'ambiguous' and candidates is null;
  update crm_import_lines set client_id = case when decision in ('new','skip') then null else decision end,
         match = case when decision = 'new' then 'new' when decision = 'skip' then 'ambiguous' else 'decided' end
  where batch_id = p_batch and match = 'ambiguous' and decision is not null;
  update crm_import_lines set new_key = coalesce(name_key, 'row' || row_no) where batch_id = p_batch and match = 'new';

  with l as (
    select row_no, coalesce(client_id, x.cand) as cid, sold_at, qty, net, gross, coalesce(btrim(article), '') art
    from crm_import_lines il
    left join lateral unnest(case when il.match = 'ambiguous' then il.candidates end) as x(cand) on true
    where il.batch_id = p_batch and (il.client_id is not null or il.match = 'ambiguous')
  ), ln as (
    select *, row_number() over (partition by cid, sold_at, qty, net, gross, art order by row_no) rn from l
  ), t as (
    select id, client_id cid, sold_at, qty, net_uzs net, gross_uzs gross, coalesce(btrim(article), '') art,
           row_number() over (partition by client_id, sold_at, qty, net_uzs, gross_uzs, coalesce(btrim(article), '') order by id) rn
    from crm_transactions
  ), m as (
    select distinct on (ln.row_no) ln.row_no, ln.cid, t.id
    from ln join t using (cid, sold_at, qty, net, gross, art, rn)
    order by ln.row_no, t.id
  )
  update crm_import_lines il set dup_tx_id = m.id,
    client_id = coalesce(il.client_id, m.cid),
    match = case when il.match = 'ambiguous' then 'decided' else il.match end
  from m where il.batch_id = p_batch and il.row_no = m.row_no;

  with s as (
    select row_no, sold_at, regexp_replace(btrim(article), '\s+[A-Z]{2}$', '') art, qty, seller, brand_raw,
           row_number() over (partition by sold_at, regexp_replace(btrim(article), '\s+[A-Z]{2}$', ''), qty order by row_no) rn
    from crm_import_sales where batch_id = p_batch
  ), l as (
    select row_no, sold_at, btrim(article) art, qty,
           row_number() over (partition by sold_at, btrim(article), qty order by row_no) rn
    from crm_import_lines where batch_id = p_batch
  ), m as (
    select l.row_no, s.row_no srow, s.seller, s.brand_raw from l join s using (sold_at, art, qty, rn)
  ), u as (
    update crm_import_sales s set used = true from m where s.batch_id = p_batch and s.row_no = m.srow returning s.row_no
  )
  update crm_import_lines il set advisor_raw = nullif(m.seller, ''), advisor = crm_rep_source(nullif(m.seller, '')),
         brand = crm_brand_canon(nullif(m.brand_raw, ''))
  from m where il.batch_id = p_batch and il.row_no = m.row_no;

  update crm_import_lines il set
    fill_brand = case when t.brand = 'Unassigned' and il.brand is not null then il.brand end,
    fill_advisor = case when t.advisor is null then il.advisor end
  from crm_transactions t
  where il.batch_id = p_batch and il.dup_tx_id = t.id;

  update crm_import_lines il set
    brand = coalesce(
      (select t.brand from crm_transactions t where btrim(t.article) = btrim(il.article) and t.brand <> 'Unassigned'
       group by t.brand order by count(*) desc limit 1),
      il.brand, crm_guess_brand(il.item), 'Unassigned'),
    category = coalesce(
      (select t.category from crm_transactions t where btrim(t.article) = btrim(il.article) and t.category <> 'Unassigned'
       group by t.category order by count(*) desc limit 1),
      crm_guess_category(il.item))
  where il.batch_id = p_batch and il.dup_tx_id is null;

  with recs as (
    select c.client_id, crm_name_key(c.name_colibri) nk,
           crm_phones_of(c.phone_colibri, null, null, null) phones
    from crm_clients c where c.record_state not in ('merged','deleted','to_delete')
  ), ph as (
    select k.row_no, array(select distinct r.client_id from recs r where k.phone_norm = any(r.phones)) ids
    from crm_import_cards k where k.batch_id = p_batch
  ), nm as (
    select k.row_no, array(select distinct r.client_id from recs r
                           where r.nk in (k.name_key, crm_name_key(concat_ws(' ', k.surname, k.first_name)))) ids
    from crm_import_cards k where k.batch_id = p_batch
  )
  update crm_import_cards k set
    client_id = case when cardinality(ph.ids) = 1 then ph.ids[1]
                     when cardinality(ph.ids) > 1 and cardinality(array(select unnest(ph.ids) intersect select unnest(nm.ids))) = 1
                       then (array(select unnest(ph.ids) intersect select unnest(nm.ids)))[1]
                     when cardinality(ph.ids) = 0 and cardinality(nm.ids) = 1 then nm.ids[1] end,
    match = case when cardinality(ph.ids) = 1 then 'phone'
                 when cardinality(ph.ids) > 1 and cardinality(array(select unnest(ph.ids) intersect select unnest(nm.ids))) = 1 then 'phone'
                 when cardinality(ph.ids) = 0 and cardinality(nm.ids) = 1 then 'name'
                 when cardinality(ph.ids) + cardinality(nm.ids) = 0 then 'none' else 'ambiguous' end
  from ph join nm using (row_no)
  where k.batch_id = p_batch and k.row_no = ph.row_no;
  update crm_import_cards k set match = 'new_client'
  where k.batch_id = p_batch and k.match = 'none'
    and exists (select 1 from crm_import_lines l where l.batch_id = p_batch and l.match = 'new'
                and (l.phone_norm = k.phone_norm or l.name_key in (k.name_key, crm_name_key(concat_ws(' ', k.surname, k.first_name)))));

  v_summary := crm_import_summary(p_batch);
  update crm_import_batches set summary = v_summary where id = p_batch;
  return v_summary;
end $function$;
revoke execute on function public.crm_import_prepare(bigint) from public, anon, authenticated;
grant execute on function public.crm_import_prepare(bigint) to service_role;

-- crm_import_apply: open to service_role again
CREATE OR REPLACE FUNCTION public.crm_import_apply(p_batch bigint, p_actor text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare
  b crm_import_batches%rowtype; v_sum jsonb; r record; k record; v_id text; v_label int;
  v_note text; v_touched text[] := '{}'; v_new text[] := '{}'; v_owner text; v_active boolean;
  v_golive date; v_refused int := 0;
begin
  select * into b from crm_import_batches where id = p_batch for update;
  if not found then perform crm_fail('No such refresh.'); end if;
  if b.status <> 'staged' then perform crm_fail('This refresh has already been decided.'); end if;
  v_sum := crm_import_prepare(p_batch);        -- against the file as it stands now
  if (v_sum->'to_decide'->>'lines')::int > 0 then
    perform crm_fail('Some lines could belong to more than one client. Decide them first.');
  end if;
  -- from the go-live date the Delardi sales tool owns purchases: lines dated on or after it are not applied
  v_golive := (select go_live_date from pos_settings where id = 1);
  if v_golive is not null then
    v_refused := (select count(*) from crm_import_lines
                   where batch_id = p_batch and dup_tx_id is null and coalesce(decision, '') <> 'skip'
                     and sold_at >= v_golive and (client_id is not null or match = 'new'));
  end if;
  -- Every existing record this refresh may touch, as it stands now, so an
  -- undo can put it back exactly.
  insert into crm_import_changes (batch_id, client_id, kind, old_value)
  select p_batch, c.client_id, 'client_row', (to_jsonb(c) - 'updated_at')::text
  from crm_clients c
  where c.client_id in (select client_id from crm_import_lines where batch_id = p_batch and client_id is not null
                        union select client_id from crm_import_cards where batch_id = p_batch and client_id is not null);
  v_note := 'Colibri refresh, ' || to_char(coalesce(b.period_from, b.period_to), 'DD.MM.YYYY') || '–' || to_char(b.period_to, 'DD.MM.YYYY') || '.';

  -- 1. A seller the file has never seen gets the next label, not yet assignable.
  select coalesce(max(substring(label from 'Sales rep (\d+)')::int), 0) into v_label from crm_sales_reps;
  for r in select distinct advisor_raw from crm_import_lines
           where batch_id = p_batch and advisor is null and advisor_raw is not null and dup_tx_id is null
           order by advisor_raw loop
    v_label := v_label + 1;
    insert into crm_sales_reps (source_name, label, active) values (r.advisor_raw, 'Sales rep ' || v_label, false);
    insert into crm_import_changes (batch_id, kind, new_value) values (p_batch, 'rep_created', 'Sales rep ' || v_label);
    update crm_import_lines set advisor = r.advisor_raw where batch_id = p_batch and advisor_raw = r.advisor_raw;
  end loop;

  -- 2. New clients, one per name, numbered on from the last reference.
  for r in select new_key, min(btrim(name_raw)) name_raw, min(phone_norm) phone,
                  (array_agg(advisor order by net desc nulls last))[1] top_advisor
           from crm_import_lines
           where batch_id = p_batch and match = 'new' and dup_tx_id is null and coalesce(decision, '') <> 'skip'
             and (v_golive is null or sold_at < v_golive)
           group by new_key order by min(sold_at), new_key loop
    v_id := crm_next_client_id('DLD');             -- wave 3.4: from the DLD sequence
    select * into k from crm_import_cards
    where batch_id = p_batch and match = 'new_client'
      and (phone_norm = r.phone or name_key = r.new_key or crm_name_key(concat_ws(' ', surname, first_name)) = r.new_key)
    order by (phone_norm = r.phone) desc nulls last, row_no limit 1;
    v_active := exists (select 1 from crm_sales_reps where source_name = r.top_advisor and active);
    v_owner := case when v_active then r.top_advisor else 'Unassigned' end;
    insert into crm_clients (client_id, record_type, in_colibri, in_marketing, name_colibri, phone_colibri, gender_colibri,
                             dob_colibri, patronymic, client_owner, assigned_owner, assigned_by, assigned_at, assignment_reason,
                             created_by_batch)
    values (v_id, 'client', true, false, r.name_raw, coalesce(r.phone, k.phone_norm),
            case upper(btrim(k.gender)) when 'М' then 'M' when 'M' then 'M' when 'Ж' then 'F' when 'F' then 'F' end,
            crm_plausible_dob(k.dob, coalesce(b.report_date, b.period_to)), nullif(btrim(k.patronymic), ''),
            coalesce(r.top_advisor, 'Unassigned'), v_owner, p_actor, now(),
            case when v_active then 'rule: new client, owned by the rep who made the sale'
                 else 'rule: new client, seller not a current rep — shared list' end,
            p_batch);
    perform crm_recompute_flags(v_id);
    update crm_import_lines set client_id = v_id where batch_id = p_batch and match = 'new' and new_key = r.new_key;
    insert into crm_import_changes (batch_id, client_id, kind) values (p_batch, v_id, 'client_created');
    insert into crm_events (client_id, actor, action, note) values (v_id, p_actor, 'created_by_import', v_note);
    v_new := v_new || v_id;
  end loop;

  -- 3. The new lines.
  with ins as (
    insert into crm_transactions (client_id, sold_at, brand, category, item, qty, gross_uzs, discount_pct, net_uzs, advisor, article, import_batch)
    select client_id, sold_at, brand, category, item, qty, gross, discount_pct, net, advisor, btrim(article), p_batch
    from crm_import_lines
    where batch_id = p_batch and dup_tx_id is null and client_id is not null and coalesce(decision, '') <> 'skip'
      and (v_golive is null or sold_at < v_golive)
    returning id, client_id
  )
  insert into crm_import_changes (batch_id, client_id, kind, tx_id) select p_batch, client_id, 'tx_added', id from ins;
  select coalesce(array_agg(distinct client_id), '{}') into v_touched
  from crm_import_changes where batch_id = p_batch and kind = 'tx_added';

  -- 4. Known lines: a brand or seller the file lacked.
  insert into crm_import_changes (batch_id, client_id, kind, field, old_value, new_value, tx_id)
  select p_batch, t.client_id, 'tx_field', 'brand', t.brand, l.fill_brand, t.id
  from crm_import_lines l join crm_transactions t on t.id = l.dup_tx_id
  where l.batch_id = p_batch and l.fill_brand is not null;
  insert into crm_import_changes (batch_id, client_id, kind, field, old_value, new_value, tx_id)
  select p_batch, t.client_id, 'tx_field', 'advisor', t.advisor, l.fill_advisor, t.id
  from crm_import_lines l join crm_transactions t on t.id = l.dup_tx_id
  where l.batch_id = p_batch and l.fill_advisor is not null;
  update crm_transactions t set brand = l.fill_brand from crm_import_lines l
  where l.batch_id = p_batch and l.dup_tx_id = t.id and l.fill_brand is not null;
  update crm_transactions t set advisor = l.fill_advisor from crm_import_lines l
  where l.batch_id = p_batch and l.dup_tx_id = t.id and l.fill_advisor is not null;

  -- 5. A questionnaire-only person who has now bought becomes a client.
  for r in select distinct l.client_id, min(btrim(l.name_raw)) name_raw, min(l.phone_norm) phone
           from crm_import_lines l join crm_clients c on c.client_id = l.client_id
           where l.batch_id = p_batch and l.dup_tx_id is null and c.record_type = 'prospect'
             and (v_golive is null or l.sold_at < v_golive)
           group by l.client_id loop
    insert into crm_import_changes (batch_id, client_id, kind, field, old_value, new_value)
    select p_batch, r.client_id, 'field_changed', f, o, n
    from crm_clients c, lateral (values ('record_type', c.record_type, 'client'),
                                        ('in_colibri', c.in_colibri::text, 'true'),
                                        ('name_colibri', c.name_colibri, coalesce(c.name_colibri, r.name_raw)),
                                        ('phone_colibri', c.phone_colibri, coalesce(c.phone_colibri, r.phone))) v(f, o, n)
    where c.client_id = r.client_id and o is distinct from n;
    update crm_clients set record_type = 'client', in_colibri = true,
      name_colibri = coalesce(name_colibri, r.name_raw), phone_colibri = coalesce(phone_colibri, r.phone)
    where client_id = r.client_id;
    insert into crm_events (client_id, actor, action, note) values (r.client_id, p_actor, 'became_client', v_note);
  end loop;

  -- 6. What the POS cards now say.
  for r in select * from crm_import_card_changes(p_batch) loop
    insert into crm_import_changes (batch_id, client_id, kind, field, old_value, new_value)
    values (p_batch, r.client_id, 'field_changed',
            case r.field when 'phone' then 'phone_colibri' when 'dob' then 'dob_colibri' when 'gender' then 'gender_colibri'
                         when 'name' then 'name_colibri' else r.field end, r.old_value, r.new_value);
    if r.field = 'phone' then
      update crm_clients set phone_colibri = r.new_value,
        phone_flag = case when phone_flag = 'rule' then 'none' else phone_flag end where client_id = r.client_id;
    elsif r.field = 'dob' then
      update crm_clients set dob_colibri = r.new_value::date,
        dob_flag = case when dob_flag = 'rule' then 'none' else dob_flag end where client_id = r.client_id;
    elsif r.field = 'gender' then
      update crm_clients set gender_colibri = r.new_value,
        gender_flag = case when gender_flag = 'rule' then 'none' else gender_flag end where client_id = r.client_id;
    elsif r.field = 'name' then
      update crm_clients set name_colibri = r.new_value,
        name_flag = case when name_flag = 'rule' then 'none' else name_flag end where client_id = r.client_id;
    elsif r.field = 'patronymic' then
      update crm_clients set patronymic = r.new_value where client_id = r.client_id;
    end if;
    perform crm_recompute_flags(r.client_id);
    insert into crm_events (client_id, actor, action, field, old_value, new_value, note)
    values (r.client_id, p_actor, 'colibri_changed', r.field,
            case when r.field = 'phone' then null else r.old_value end,
            case when r.field = 'phone' then null else r.new_value end, v_note);
  end loop;

  -- 7. Totals, a line in each client's history, then the classes.
  perform crm_recompute_purchases(v_touched);
  insert into crm_events (client_id, actor, action, new_value, note)
  select c.client_id, p_actor, 'purchases_imported', count(*)::text,
         v_note || ' ' || count(*) || ' line(s), ' || to_char(sum(t.net_uzs), 'FM999G999G999G999') || ' UZS.'
  from crm_import_changes c join crm_transactions t on t.id = c.tx_id
  where c.batch_id = p_batch and c.kind = 'tx_added'
  group by c.client_id;
  perform crm_recompute_segments('import');
  update crm_import_changes x set new_value = (to_jsonb(c) - 'updated_at')::text
  from crm_clients c where x.batch_id = p_batch and x.kind = 'client_row' and c.client_id = x.client_id;

  update crm_import_batches set status = 'applied', decided_at = now(), decided_by = p_actor,
    summary = v_sum || jsonb_build_object('refused_after_go_live', v_refused, 'applied', jsonb_build_object(
      'new_clients', cardinality(v_new), 'clients_touched', cardinality(v_touched),
      'lines_added', (select count(*) from crm_import_changes where batch_id = p_batch and kind = 'tx_added')))
  where id = p_batch;
  delete from crm_import_buyers where batch_id = p_batch;
  delete from crm_import_sales where batch_id = p_batch;
  delete from crm_import_cards where batch_id = p_batch;
  return (select summary from crm_import_batches where id = p_batch);
end $function$;
revoke execute on function public.crm_import_apply(bigint, text) from public, anon, authenticated;
grant execute on function public.crm_import_apply(bigint, text) to service_role;

-- crm_import_undo: open to service_role again
CREATE OR REPLACE FUNCTION public.crm_import_undo(p_batch bigint, p_actor text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare b crm_import_batches%rowtype; v_ids text[]; v_worked int; v_kept int := 0; r record;
  v_patch jsonb; v_n int; v_set text; v_redo text[] := '{}';
begin
  select * into b from crm_import_batches where id = p_batch for update;
  if not found or b.status <> 'applied' then perform crm_fail('Only an applied refresh can be undone.'); end if;
  if exists (select 1 from crm_import_batches where status = 'applied' and id > p_batch) then
    perform crm_fail('A later refresh has been applied. Undo that one first.');
  end if;
  select count(*) into v_worked from crm_events e join crm_clients c on c.client_id = e.client_id
  where c.created_by_batch = p_batch
    and e.action not in ('created_by_import','purchases_imported','colibri_changed','class_changed');
  if v_worked > 0 then
    perform crm_fail('Clients this refresh created have been worked on since. Undoing it would lose that work.');
  end if;
  if exists (select 1 from crm_clients where record_state = 'merged'
             and (created_by_batch = p_batch or merged_into in (select client_id from crm_clients where created_by_batch = p_batch))) then
    perform crm_fail('A client this refresh created has been merged since. Undo the merge first.');
  end if;

  select coalesce(array_agg(distinct client_id), '{}') into v_ids
  from crm_import_changes where batch_id = p_batch and client_id is not null;

  delete from crm_transactions where import_batch = p_batch;

  -- Values the refresh changed go back, unless someone has changed them since.
  for r in select * from crm_import_changes where batch_id = p_batch and kind = 'tx_field' loop
    execute format('update crm_transactions set %I = $1 where id = $2 and %I is not distinct from $3', r.field, r.field)
      using r.old_value, r.tx_id, r.new_value;
  end loop;
  -- Each record the refresh touched goes back to how it stood before, field by
  -- field, unless someone has changed that field since.
  for r in select x.client_id, x.old_value::jsonb b, x.new_value::jsonb a, to_jsonb(c) - 'updated_at' cur
           from crm_import_changes x join crm_clients c on c.client_id = x.client_id
           where x.batch_id = p_batch and x.kind = 'client_row' loop
    select coalesce(jsonb_object_agg(k, r.b->k), '{}'::jsonb),
           count(*) filter (where r.cur->k is distinct from r.a->k)
      into v_patch, v_n
    from jsonb_object_keys(r.b) k
    where r.b->k is distinct from r.a->k;
    select coalesce(jsonb_object_agg(k, v), '{}'::jsonb) into v_patch
    from jsonb_each(v_patch) e(k, v) where r.cur->k is not distinct from r.a->k;
    v_kept := v_kept + v_n;
    if v_n > 0 then v_redo := v_redo || r.client_id; end if;
    if v_patch <> '{}'::jsonb then
      select string_agg(format('%I = p.%I', k, k), ', ') into v_set from jsonb_object_keys(v_patch) k;
      execute format('update crm_clients c set %s from jsonb_populate_record(null::crm_clients, $1) p where c.client_id = $2', v_set)
        using v_patch, r.client_id;
    end if;
  end loop;

  delete from crm_events where client_id in (select client_id from crm_clients where created_by_batch = p_batch);
  delete from crm_clients where created_by_batch = p_batch;
  delete from crm_sales_reps s using crm_import_changes c
  where c.batch_id = p_batch and c.kind = 'rep_created' and s.label = c.new_value
    and not exists (select 1 from crm_transactions t where t.advisor = s.source_name);

  select coalesce(array_agg(x), '{}') into v_ids from unnest(v_ids) x where exists (select 1 from crm_clients where client_id = x);
  perform crm_recompute_purchases(v_ids);
  -- Flags are re-derived only where someone changed a value since the refresh.
  perform crm_recompute_flags(x) from unnest(v_redo) x;
  insert into crm_events (client_id, actor, action, note)
  select x, p_actor, 'import_undone', 'Colibri refresh #' || p_batch || ' undone.' from unnest(v_ids) x;
  perform crm_recompute_segments('import');
  update crm_import_batches set status = 'undone', undone_at = now(), undone_by = p_actor,
    summary = summary || jsonb_build_object('undo', jsonb_build_object('values_kept', v_kept))
  where id = p_batch;
  return (select summary from crm_import_batches where id = p_batch);
end $function$;
revoke execute on function public.crm_import_undo(bigint, text) from public, anon, authenticated;
grant execute on function public.crm_import_undo(bigint, text) to service_role;

-- crm_import_summary: open to service_role again
CREATE OR REPLACE FUNCTION public.crm_import_summary(p_batch bigint)
 RETURNS jsonb
 LANGUAGE sql
 STABLE
 SET search_path TO 'public', 'pg_temp'
AS $function$
  with b as (select * from crm_import_batches where id = p_batch),
  l as (select * from crm_import_lines where batch_id = p_batch),
  fresh as (select * from l where dup_tx_id is null and coalesce(decision, '') <> 'skip'),
  missing as (
    select t.* from crm_transactions t, b
    where t.sold_at between coalesce(b.period_from, b.period_to) and b.period_to
      and not exists (select 1 from l where l.dup_tx_id = t.id)
      and t.import_batch is distinct from p_batch
  ),
  ch as (select * from crm_import_card_changes(p_batch))
  select jsonb_build_object(
    'period_from', (select period_from from b), 'period_to', (select period_to from b),
    'report_date', (select report_date from b),
    'lines', (select count(*) from l),
    'known_lines', (select count(*) from l where dup_tx_id is not null),
    'added', jsonb_build_object(
      'lines', (select count(*) from fresh where client_id is not null and match <> 'new'),
      'spend', (select coalesce(sum(net), 0) from fresh where client_id is not null and match <> 'new'),
      'clients', (select count(distinct client_id) from fresh where client_id is not null and match <> 'new')),
    'new_clients', jsonb_build_object(
      'clients', (select count(distinct new_key) from fresh where match = 'new'),
      'lines', (select count(*) from fresh where match = 'new'),
      'spend', (select coalesce(sum(net), 0) from fresh where match = 'new')),
    'to_decide', jsonb_build_object(
      'lines', (select count(*) from fresh where match = 'ambiguous'),
      'names', (select count(distinct name_key) from fresh where match = 'ambiguous')),
    'skipped', (select count(*) from l where decision = 'skip' and dup_tx_id is null),
    'by_phone', (select count(distinct client_id) from fresh where match = 'phone'),
    'no_brand', (select count(*) from fresh where brand = 'Unassigned'),
    'no_seller', (select count(*) from fresh where advisor is null),
    'missing_from_export', jsonb_build_object('lines', (select count(*) from missing),
                                              'spend', (select coalesce(sum(net_uzs), 0) from missing)),
    'cards', jsonb_build_object(
      'total', (select count(*) from crm_import_cards where batch_id = p_batch),
      'matched', (select count(*) from crm_import_cards where batch_id = p_batch and match in ('phone','name')),
      'new_client', (select count(*) from crm_import_cards where batch_id = p_batch and match = 'new_client'),
      'unmatched', (select count(*) from crm_import_cards where batch_id = p_batch and match = 'none'),
      'ambiguous', (select count(*) from crm_import_cards where batch_id = p_batch and match = 'ambiguous')),
    'changes', (select coalesce(jsonb_object_agg(field, n), '{}'::jsonb) from (select field, count(*) n from ch group by field) x),
    'fills', jsonb_build_object(
      'brand', (select count(*) from l where fill_brand is not null),
      'seller', (select count(*) from l where fill_advisor is not null)),
    'unknown_sellers', (select count(distinct advisor_raw) from l where advisor is null and advisor_raw is not null),
    'sales_rows', (select count(*) from crm_import_sales where batch_id = p_batch),
    'sales_used', (select count(*) from crm_import_sales where batch_id = p_batch and used)
  )
$function$;
revoke execute on function public.crm_import_summary(bigint) from public, anon, authenticated;
grant execute on function public.crm_import_summary(bigint) to service_role;

-- crm_import_detail: open to service_role again
CREATE OR REPLACE FUNCTION public.crm_import_detail(p_batch bigint)
 RETURNS jsonb
 LANGUAGE sql
 STABLE
 SET search_path TO 'public', 'pg_temp'
AS $function$
  with b as (select * from crm_import_batches where id = p_batch),
  l as (select l.*, r.label seller_label from crm_import_lines l left join crm_sales_reps r on r.source_name = l.advisor
        where l.batch_id = p_batch),
  fresh as (select * from l where dup_tx_id is null),
  q as (select client_id, display_name, record_type, lifetime_spend_uzs, last_purchase_at, client_owner, review_status from crm_queue),
  ql as (select q.*, r.label owner_label from q left join crm_sales_reps r on r.source_name = q.client_owner),
  ch as (select * from crm_import_card_changes(p_batch) where (select status from b) = 'staged')
  select jsonb_build_object(
    'batch', (select jsonb_build_object('id', id, 'status', status, 'created_at', created_at, 'created_by', created_by,
                'period_from', period_from, 'period_to', period_to, 'report_date', report_date,
                'decided_at', decided_at, 'decided_by', decided_by, 'undone_at', undone_at, 'undone_by', undone_by,
                'files', (select coalesce(jsonb_agg(jsonb_build_object('kind', x->>'kind', 'name', x->>'name')), '[]'::jsonb)
                          from jsonb_array_elements(files) x where x ? 'kind'),
                'summary', summary) from b),
    'new_clients', (select coalesce(jsonb_agg(j order by j->>'first', j->>'name'), '[]'::jsonb) from (
        select jsonb_build_object('key', fl.new_key, 'name', min(btrim(fl.name_raw)), 'lines', count(*), 'spend', sum(fl.net),
          'first', min(fl.sold_at), 'last', max(fl.sold_at), 'decided', bool_or(fl.decision = 'new'),
          'seller', (array_agg(coalesce(fl.seller_label, case when fl.advisor_raw is not null then '+' end) order by fl.net desc nulls last))[1],
          'card', (select jsonb_build_object('gender', case upper(btrim(k.gender)) when 'М' then 'M' when 'M' then 'M' when 'Ж' then 'F' when 'F' then 'F' end,
                          'dob', crm_plausible_dob(k.dob, coalesce((select report_date from b), (select period_to from b))) is not null,
                          'phone', k.phone_norm is not null)
                   from crm_import_cards k where k.batch_id = p_batch and k.match = 'new_client'
                     and (k.phone_norm = min(fl.phone_norm) or k.name_key = fl.new_key
                          or crm_name_key(concat_ws(' ', k.surname, k.first_name)) = fl.new_key)
                   order by (k.phone_norm = min(fl.phone_norm)) desc nulls last, k.row_no limit 1)) j
        from fresh fl where fl.match = 'new' and coalesce(fl.decision, '') <> 'skip' group by fl.new_key) x),
    'to_decide', (select coalesce(jsonb_agg(j order by j->>'name'), '[]'::jsonb) from (
        select jsonb_build_object('name_key', fl.name_key, 'name', min(btrim(fl.name_raw)), 'lines', count(*), 'spend', sum(fl.net),
          'first', min(fl.sold_at), 'last', max(fl.sold_at), 'decision', min(fl.decision),
          'candidates', (select coalesce(jsonb_agg(jsonb_build_object('client_id', ql.client_id, 'name', ql.display_name,
                            'record_type', ql.record_type, 'spend', ql.lifetime_spend_uzs, 'last', ql.last_purchase_at,
                            'owner', coalesce(ql.owner_label, 'Unassigned'),
                            'by', case when crm_name_key(c.name_colibri) = fl.name_key then 'name' else 'phone' end)
                            order by ql.client_id), '[]'::jsonb)
                         from ql join crm_clients c using (client_id)
                         where ql.client_id in (select unnest(f2.candidates) from fresh f2 where f2.name_key = fl.name_key))) j
        from fresh fl where fl.candidates is not null group by fl.name_key) x),
    'by_phone', (select coalesce(jsonb_agg(j), '[]'::jsonb) from (
        select jsonb_build_object('client_id', fl.client_id, 'name', min(ql.display_name), 'export_name', min(btrim(fl.name_raw)),
          'lines', count(*), 'spend', sum(fl.net)) j
        from fresh fl join ql using (client_id) where fl.match = 'phone' group by fl.client_id) x),
    'added', (select coalesce(jsonb_agg(j order by (j->>'spend')::numeric desc), '[]'::jsonb) from (
        select jsonb_build_object('client_id', fl.client_id, 'name', min(ql.display_name), 'lines', count(*), 'spend', sum(fl.net),
          'last', max(fl.sold_at), 'record_type', min(ql.record_type)) j
        from fresh fl join ql using (client_id)
        where fl.match in ('name','phone','decided') and coalesce(fl.decision, '') <> 'skip' group by fl.client_id) x),
    'changes', (select coalesce(jsonb_agg(jsonb_build_object('client_id', ch.client_id, 'name', ql.display_name, 'field', ch.field,
                   'old', case when ch.field = 'phone' then null else ch.old_value end,
                   'new', case when ch.field = 'phone' then null else ch.new_value end) order by ch.field, ch.client_id), '[]'::jsonb)
                from ch left join ql using (client_id)),
    'fills', (select jsonb_build_object(
        'brand', (select coalesce(jsonb_object_agg(fill_brand, n), '{}'::jsonb) from (
                    select fill_brand, count(*) n from l where fill_brand is not null group by 1) y),
        'seller', (select count(*) from l where fill_advisor is not null))),
    'no_brand', (select coalesce(jsonb_agg(jsonb_build_object('sold_at', sold_at, 'item', left(item, 90), 'net', net,
                   'name', coalesce((select display_name from q where q.client_id = fl.client_id), btrim(name_raw)))
                   order by sold_at), '[]'::jsonb)
                 from fresh fl where brand = 'Unassigned' and coalesce(decision, '') <> 'skip'),
    'missing', (select coalesce(jsonb_agg(jsonb_build_object('client_id', t.client_id, 'name', q.display_name, 'sold_at', t.sold_at,
                   'item', left(t.item, 90), 'brand', t.brand, 'net', t.net_uzs) order by t.sold_at desc), '[]'::jsonb)
                from crm_transactions t join q using (client_id), b
                where b.status = 'staged'
                  and t.sold_at between coalesce(b.period_from, b.period_to) and b.period_to
                  and not exists (select 1 from l where l.dup_tx_id = t.id)),
    'done', case when (select status from b) in ('applied','undone') then jsonb_build_object(
        'created', (select coalesce(jsonb_agg(jsonb_build_object('client_id', x.client_id, 'name', q.display_name)
                      order by x.client_id), '[]'::jsonb)
                    from crm_import_changes x left join q using (client_id) where x.batch_id = p_batch and x.kind = 'client_created'),
        'added', (select coalesce(jsonb_agg(j order by (j->>'spend')::numeric desc), '[]'::jsonb) from (
                    select jsonb_build_object('client_id', x.client_id, 'name', min(q.display_name), 'lines', count(*),
                      'spend', coalesce(sum(t.net_uzs), 0)) j
                    from crm_import_changes x left join crm_transactions t on t.id = x.tx_id left join q on q.client_id = x.client_id
                    where x.batch_id = p_batch and x.kind = 'tx_added' group by x.client_id) y),
        'fields', (select coalesce(jsonb_agg(jsonb_build_object('client_id', x.client_id, 'name', q.display_name, 'field', x.field,
                      'old', case when x.field like 'phone%' then null else x.old_value end,
                      'new', case when x.field like 'phone%' then null else x.new_value end) order by x.id), '[]'::jsonb)
                   from crm_import_changes x left join q using (client_id) where x.batch_id = p_batch and x.kind = 'field_changed'),
        'line_fields', (select count(*) from crm_import_changes where batch_id = p_batch and kind = 'tx_field'),
        'reps_created', (select count(*) from crm_import_changes where batch_id = p_batch and kind = 'rep_created'))
      end
  )
$function$;
revoke execute on function public.crm_import_detail(bigint) from public, anon, authenticated;
grant execute on function public.crm_import_detail(bigint) to service_role;

-- crm_import_decide: open to service_role again
CREATE OR REPLACE FUNCTION public.crm_import_decide(p_batch bigint, p_name_key text, p_decision text, p_actor text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare b crm_import_batches%rowtype; n int;
begin
  select * into b from crm_import_batches where id = p_batch for update;
  if not found or b.status <> 'staged' then perform crm_fail('This refresh is no longer waiting for a decision.'); end if;
  if p_decision not in ('new','skip','clear') and not exists (
       select 1 from crm_import_lines l join crm_clients c on c.client_id = p_decision
       where l.batch_id = p_batch and l.name_key = p_name_key and p_decision = any(l.candidates)
         and c.record_state not in ('merged','deleted','to_delete')) then
    perform crm_fail('Choose one of the suggested clients, a new client, or leave the line out.');
  end if;
  update crm_import_lines set decision = nullif(p_decision, 'clear')
  where batch_id = p_batch and name_key = p_name_key and candidates is not null and dup_tx_id is null;
  get diagnostics n = row_count;
  if n = 0 then perform crm_fail('There is nothing to decide for that name.'); end if;
  return crm_import_prepare(p_batch);
end $function$;
revoke execute on function public.crm_import_decide(bigint, text, text, text) from public, anon, authenticated;
grant execute on function public.crm_import_decide(bigint, text, text, text) to service_role;

-- ops_load_tickets: open to service_role again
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

  -- the client figures read the tickets: recount every client after a load (only records whose figures change are written)
  perform crm_recompute_purchases(array(select client_id from crm_clients));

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

-- ops_link_crm_tickets: open to service_role again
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

  -- the client figures read the tickets: recount every client after a load (only records whose figures change are written)
  perform crm_recompute_purchases(array(select client_id from crm_clients));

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

-- ops_sales_compare: open to service_role again
CREATE OR REPLACE FUNCTION public.ops_sales_compare()
 RETURNS jsonb
 LANGUAGE sql
 STABLE
 SET search_path TO 'public', 'pg_temp'
AS $function$
  -- One answer of counts: the size of both readings, and how many differences of each kind
  -- ops_sales_compare_detail() lists. A kind with no difference is not named. Read-only.
  select jsonb_build_object(
    'copy_lines',      (select count(*) from crm_lines_copy),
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

-- ops_sales_compare_detail: open to service_role again
CREATE OR REPLACE FUNCTION public.ops_sales_compare_detail()
 RETURNS TABLE(what text, field text, id bigint, ticket_line_id uuid, client_id text, day date, brand text)
 LANGUAGE sql
 STABLE
 SET search_path TO 'public', 'pg_temp'
AS $function$
  -- Where the CRM's copy of the sales (crm_lines_copy, the view the screens read until slice 5.2b step 2) and the
  -- reading from the tickets (crm_lines_next, which the screens read now through crm_lines) differ.
  -- One row per difference: what it is about (line, client, day, brand), the field, and the ids to find it.
  -- No name and no amount is returned. Read-only. The counts of these rows are ops_sales_compare().
  with o as (select * from crm_lines_copy),
       n as (select * from crm_lines_next),
       j as (select o.id, n.ticket_line_id, n.client_id, n.origin,
                    o.client_id o_client, o.sold_at o_sold, n.sold_at n_sold, o.brand o_brand, n.brand n_brand,
                    o.qty o_qty, n.qty n_qty, o.gross_uzs o_gross, n.gross_uzs n_gross,
                    o.discount_pct o_disc, n.discount_pct n_disc, o.net_uzs o_net, n.net_uzs n_net,
                    o.advisor o_adv, n.advisor n_adv, o.cat_model_id o_model, n.cat_model_id n_model
               from o join n on n.id = o.id),
       -- what the screens show beside the sale's facts: the copy's stored value against the new reading's.
       -- The new reading gives the category in the CRM's words (crm_category_word), so the two compare as they are.
       shown as (select o.id, n.ticket_line_id, n.client_id,
                        lower(btrim(o.category)) o_cat, lower(btrim(n.category)) n_cat,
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

comment on function public.crm_import_prepare(bigint) is null;
comment on function public.crm_import_apply(bigint, text) is null;
comment on function public.crm_import_undo(bigint, text) is null;
comment on function public.crm_import_summary(bigint) is null;
comment on function public.crm_import_detail(bigint) is null;
comment on function public.crm_import_decide(bigint, text, text, text) is null;
comment on function public.ops_load_tickets(jsonb, text) is null;
comment on function public.ops_link_crm_tickets(text) is null;
comment on function public.ops_sales_compare() is null;
comment on function public.ops_sales_compare_detail() is null;

-- ---------------------------------------------------------------------------------------------------------------
-- End check: the copy is writable again under its old name, nothing names the new one, and the functions this file
-- restores are open to service_role (only those: a function of an extension or of the platform in schema public is
-- not this file's business)
do $$
declare v text;
begin
  if to_regclass('public.crm_transactions') is null or to_regclass('public.crm_purchase_history') is not null then
    raise exception 'the table is not back under its old name';
  end if;
  if exists (select 1 from pg_trigger t where t.tgrelid = 'public.crm_transactions'::regclass and not t.tgisinternal
                and t.tgname <> 'crm_transactions_cat_link') then
    raise exception 'crm_transactions: a trigger other than crm_transactions_cat_link is on it';
  end if;
  foreach v in array array['select', 'insert', 'update', 'delete'] loop
    if not has_table_privilege('service_role', 'public.crm_transactions', v) then
      raise exception 'crm_transactions: service_role lacks %', v;
    end if;
  end loop;
  select string_agg(p.proname::text, ', ' order by p.proname) into v from pg_proc p
   where p.pronamespace = 'public'::regnamespace and p.prosrc ~ '\mcrm_purchase_history\M';
  if v is not null then raise exception 'function texts still name crm_purchase_history: %', v; end if;
  if to_regprocedure('public.cat_link_purchase_history()') is not null or to_regprocedure('public.crm_purchase_history_frozen()') is not null then
    raise exception 'a function of the step is still there';
  end if;
  select string_agg(f.sig, ', ' order by f.sig) into v
    from unnest(array[
      'public.cat_link_transactions()', 'public.edt_photo_crm_refresh(text)', 'public.cat_photos_relink()', 'public.crm_transactions_cat_link()',
      'public.pos_post_sale(jsonb,text)', 'public.pos_void_ticket(uuid,text,text)', 'public.crm_merge(text,text,text,text)',
      'public.cat_load(jsonb,text)', 'public.cat_photo_add(uuid,jsonb,text)', 'public.cat_photo_remove(uuid,bigint,text)',
      'public.cat_photo_main(uuid,bigint,text)', 'public.cat_photo_batch(jsonb,boolean)', 'public.crm_brand_canon(text)',
      'public.crm_import_prepare(bigint)', 'public.crm_import_apply(bigint,text)', 'public.crm_import_undo(bigint,text)',
      'public.crm_import_summary(bigint)', 'public.crm_import_detail(bigint)', 'public.crm_import_decide(bigint,text,text,text)',
      'public.ops_load_tickets(jsonb,text)', 'public.ops_link_crm_tickets(text)',
      'public.ops_sales_compare()', 'public.ops_sales_compare_detail()']) f(sig)
   where to_regprocedure(f.sig) is null or not has_function_privilege('service_role', to_regprocedure(f.sig), 'execute');
  if v is not null then raise exception 'missing or closed to service_role: %', v; end if;
  if (select count(*) from public.lock_open_objects() o where o.kind <> 'default') > 0 then
    raise exception 'something is open to the outside roles';
  end if;
end $$;

commit;

-- public.pos_suspend(p jsonb, p_actor text)
-- Generated from the database by db/dev/export_functions.sh. Change the function here, then make the migration
-- with db/dev/make_paste.sh — see db/functions/README.md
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
  v_sid    uuid;
  v_srcs   text[] := '{}';
  v_ids    uuid[] := '{}';
  v_lid    uuid;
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

  -- sellers (optional while suspended). Wave 5, slice 5.3b: as pos_post_sale, a label (or a Colibri spelling) picks
  -- a switched-on seller or the store; the link is stored with the person's name, the store as 'Unassigned', no link
  if nullif(btrim(p->>'seller'), '') is not null then
    v_sid := acc_seller_pick(p->>'seller', format('choose a seller: %s is not a current sales rep', btrim(p->>'seller')));
    v_seller := coalesce((select u.name from board_users u where u.id = v_sid), 'Unassigned');
  end if;
  for l in select e from jsonb_array_elements(v_lines) e loop
    v_lid := null;
    if nullif(btrim(l->>'seller'), '') is not null then
      v_lid := acc_seller_pick(l->>'seller', format('choose a seller: %s is not a current sales rep', btrim(l->>'seller')));
      v_srcs := v_srcs || coalesce((select u.name from board_users u where u.id = v_lid), 'Unassigned');
    else
      v_srcs := v_srcs || null::text;
    end if;
    v_ids := v_ids || v_lid;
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
    insert into pos_drafts(mode, client_id, walk_in, seller, seller_id, fiscal_ref, created_by, discount_reason, new_client)
    values (v_mode, v_client, v_walk, v_seller, v_sid, nullif(btrim(p->>'fiscal_ref'), ''),
            coalesce(nullif(btrim(p_actor), ''), 'unknown'), v_reason, v_new)
    returning draft_id into v_draft;
  else
    update pos_drafts
       set client_id = v_client, walk_in = v_walk, seller = v_seller, seller_id = v_sid, fiscal_ref = nullif(btrim(p->>'fiscal_ref'), ''),
           discount_reason = v_reason, new_client = v_new, updated_at = now()
     where draft_id = v_draft;
    delete from pos_draft_lines where draft_id = v_draft;
  end if;

  i := 0;
  for l in select e from jsonb_array_elements(v_lines) e loop
    i := i + 1;
    insert into pos_draft_lines(draft_id, line_no, piece_id, price_uzs, discount_pct, net_uzs, seller, seller_id, mode)
    values (v_draft, i, (l->>'piece_id')::uuid, (l->>'price_uzs')::bigint, coalesce((l->>'discount_pct')::numeric, 0),
            case when l->>'price_uzs' is not null and l->>'net_uzs' is not null
                 then pos_line_net((l->>'price_uzs')::numeric, coalesce((l->>'discount_pct')::numeric, 0), (l->>'net_uzs')::numeric)::bigint end,
            v_srcs[i], v_ids[i], v_mode);
  end loop;

  return jsonb_build_object('draft_id', v_draft);
end $function$;
revoke execute on function public.pos_suspend(jsonb, text) from public, anon, authenticated;
grant execute on function public.pos_suspend(jsonb, text) to service_role;

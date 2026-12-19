-- Cash Registry, wave 4.2a (20261223_reg_w4_2a_guardrails.sql): the price locked to Inventory, a reason above 10%,
-- one notice per live sale above 10% (none in training), above 40% only with the "Manage the till" right.
-- Invented fixtures. Rolled back.
begin;
alter sequence pos_ticket_no_seq restart;
alter sequence pos_training_no_seq restart;

-- expects pos_post_sale(p, actor) to refuse with a message starting with p_prefix, and to leave no ticket and no notice
create function pg_temp.g_refused(p jsonb, p_actor text, p_prefix text) returns void language plpgsql as $$
declare n0 bigint := (select count(*) from ops_tickets); m0 bigint := (select count(*) from sec_notices);
begin
  begin
    perform pos_post_sale(p, p_actor);
  exception when others then
    if sqlerrm not like p_prefix || '%' then raise exception 'expected "%", got "%"', p_prefix, sqlerrm; end if;
    if (select count(*) from ops_tickets) <> n0 then raise exception 'a refused post left a ticket'; end if;
    if (select count(*) from sec_notices) <> m0 then raise exception 'a refused post left a notice'; end if;
    return;
  end;
  raise exception 'expected "%", but the post went through', p_prefix;
end $$;
create function pg_temp.g_suspend_refused(p jsonb, p_prefix text) returns void language plpgsql as $$
begin
  begin
    perform pos_suspend(p, 'Zz Seller');
  exception when others then
    if sqlerrm not like p_prefix || '%' then raise exception 'expected "%", got "%"', p_prefix, sqlerrm; end if;
    return;
  end;
  raise exception 'expected "%", but the suspend went through', p_prefix;
end $$;

do $$
declare
  pl jsonb; r jsonb; res jsonb; p1 uuid; p2 uuid; p3 uuid; p4 uuid; p5 uuid; p6 uuid; v_d bigint; n0 bigint;
  base jsonb; one jsonb;
begin
  insert into ops_stores(store_id, code, name)
  select 1, 'POS-STORE', 'POS store' where not exists (select 1 from ops_stores where store_id = 1);
  update pos_settings set mode = 'training', main_ticket_no = 'till', cash_notice_uzs = 170000000;
  -- wave 5, slice 5.3b: a seller is a person who sells, the sales rep name their label, and on the seller list
  insert into board_users(name, signin_hash, active, sells, crm_rep_label) values ('ZZP G7 Source', 'zzp-hash-reg-t7-1', true, true, 'G7 Rep');
  insert into crm_sales_reps(source_name, label) values ('ZZP G7 Source', 'G7 Rep');
  insert into board_users(name, signin_hash, active, can_view_sales, can_post_sales, can_manage_till) values
    ('Zz Seller', 'zz-hash-g7-1', true, true, true, false),
    ('Zz Admin',  'zz-hash-g7-2', true, true, true, true),
    ('Zz Gone',   'zz-hash-g7-3', false, true, true, true);

  pl := jsonb_build_object('built', 'reg t7',
    'models', jsonb_build_array(jsonb_build_object('model_id', 'ZZ-G7', 'article', 'ZZ-ART-G7', 'brand', 'G7 Brand',
                'brand_raw', jsonb_build_array('G7 Brand'), 'category', 'jewellery', 'retail_category', 'Jewellery',
                'collection', 'Zz Collection', 'model_name', 'Zz Ring', 'in_stock', true, 'qty_stock', 6,
                'arrival_years', '[]'::jsonb, 'variant_count', 1, 'completeness', 0, 'missing_crucial', '[]'::jsonb,
                'has_unconfirmed', false, 'metal_keys', '[]'::jsonb, 'stone_keys', '[]'::jsonb,
                'size_keys', '[]'::jsonb, 'qty_transit', 0)),
    'variants', jsonb_build_array(jsonb_build_object('variant_id', 'ZZ-G7-V1', 'model_id', 'ZZ-G7', 'colour_code', 'WG',
                'in_stock', true, 'qty_stock', 6, 'qty_in', 6, 'qty_sold', 0, 'arrival_years', '[]'::jsonb,
                'found_online', false, 'sources', '[]'::jsonb, 'sort_order', 1, 'qty_transit', 0)),
    'pieces', jsonb_build_array(
      jsonb_build_object('serial', 'ZZ.07.00001', 'variant_id', 'ZZ-G7-V1', 'size', '16', 'price_uzs', 10000000),
      jsonb_build_object('serial', 'ZZ.07.00002', 'variant_id', 'ZZ-G7-V1', 'size', '17', 'price_uzs', 20000000),
      jsonb_build_object('serial', 'ZZ.07.00003', 'variant_id', 'ZZ-G7-V1', 'size', '18', 'price_uzs', 30000000),
      jsonb_build_object('serial', 'ZZ.07.00004', 'variant_id', 'ZZ-G7-V1', 'size', '18', 'price_uzs', 40000000),
      jsonb_build_object('serial', 'ZZ.07.00005', 'variant_id', 'ZZ-G7-V1', 'size', '18', 'price_uzs', 50000000),
      jsonb_build_object('serial', 'ZZ.07.00006', 'variant_id', 'ZZ-G7-V1', 'size', '18', 'price_uzs', 60000000)),
    'attributes', '[]'::jsonb, 'links', '[]'::jsonb, 'expected', '[]'::jsonb);
  r := cat_load(pl, 'reg t7');
  select piece_id into p1 from ops_pieces where serial = 'ZZ.07.00001';
  select piece_id into p2 from ops_pieces where serial = 'ZZ.07.00002';
  select piece_id into p3 from ops_pieces where serial = 'ZZ.07.00003';
  select piece_id into p4 from ops_pieces where serial = 'ZZ.07.00004';
  select piece_id into p5 from ops_pieces where serial = 'ZZ.07.00005';
  select piece_id into p6 from ops_pieces where serial = 'ZZ.07.00006';
  assert p6 is not null and (select price_uzs from ops_pieces where piece_id = p1) = 10000000, 'fixture pieces with prices';

  base := jsonb_build_object('walk_in', true, 'seller', 'G7 Rep');

  ---------------------------------------------------------------- 1. the price is the Inventory price
  -- the search, the source the till takes the price from, shows the piece's price
  res := pos_search_pieces('ZZ.07.00001', 'training');
  assert (res->0->>'price_uzs')::bigint = 10000000, 'search shows the Inventory price ' || res::text;
  perform pg_temp.g_refused(base || jsonb_build_object(
    'lines', jsonb_build_array(jsonb_build_object('piece_id', p1, 'price_uzs', 9000000)),
    'payments', jsonb_build_array(jsonb_build_object('method', 'cash', 'amount', 9000000))), 'Zz Seller',
    'The price of piece ZZ.07.00001 is 10 000 000 so''m in Inventory. Remove the piece and add it again.');
  perform pg_temp.g_refused(base || jsonb_build_object(
    'lines', jsonb_build_array(jsonb_build_object('piece_id', p1, 'price_uzs', 12000000)),
    'payments', jsonb_build_array(jsonb_build_object('method', 'cash', 'amount', 12000000))), 'Zz Seller',
    'The price of piece ZZ.07.00001 is');
  -- a price changed in Inventory after the piece was added: the old price is refused
  update ops_pieces set price_uzs = 11000000 where piece_id = p1;
  perform pg_temp.g_refused(base || jsonb_build_object(
    'lines', jsonb_build_array(jsonb_build_object('piece_id', p1, 'price_uzs', 10000000)),
    'payments', jsonb_build_array(jsonb_build_object('method', 'cash', 'amount', 10000000))), 'Zz Seller',
    'The price of piece ZZ.07.00001 is 11 000 000 so''m');
  update ops_pieces set price_uzs = 10000000 where piece_id = p1;
  -- a piece with no price cannot be sold
  update ops_pieces set price_uzs = null where piece_id = p6;
  perform pg_temp.g_refused(base || jsonb_build_object(
    'lines', jsonb_build_array(jsonb_build_object('piece_id', p6, 'price_uzs', 1000)),
    'payments', jsonb_build_array(jsonb_build_object('method', 'cash', 'amount', 1000))), 'Zz Seller',
    'Piece ZZ.07.00006 has no price in Inventory.');
  update ops_pieces set price_uzs = 60000000 where piece_id = p6;
  -- the Inventory price posts (training), and the ticket line has it as list and current price
  res := pos_post_sale(base || jsonb_build_object(
    'lines', jsonb_build_array(jsonb_build_object('piece_id', p1, 'price_uzs', 10000000, 'discount_pct', 10)),
    'payments', jsonb_build_array(jsonb_build_object('method', 'cash', 'amount', 9000000))), 'Zz Seller');
  assert (select price_list = 10000000 and price_current = 10000000 and net = 9000000 from ops_ticket_lines
           where ticket_id = (res->>'ticket_id')::uuid), 'posted at the Inventory price';
  -- exactly 10%: no reason needed, none stored
  assert (select discount_reason is null from ops_tickets where ticket_id = (res->>'ticket_id')::uuid), '10% keeps no reason';

  -- pos_suspend: a price, when given, must be the Inventory price; an empty price is still allowed
  perform pg_temp.g_suspend_refused(base || jsonb_build_object(
    'lines', jsonb_build_array(jsonb_build_object('piece_id', p2, 'price_uzs', 19000000))),
    'The price of piece ZZ.07.00002 is 20 000 000 so''m in Inventory.');
  v_d := (pos_suspend(base || jsonb_build_object('lines', jsonb_build_array(jsonb_build_object('piece_id', p2))), 'Zz Seller')->>'draft_id')::bigint;
  perform pos_cancel_draft(v_d, 'Zz Seller');

  ---------------------------------------------------------------- 2. above 10% needs a reason
  one := base || jsonb_build_object(
    'lines', jsonb_build_array(jsonb_build_object('piece_id', p1, 'price_uzs', 10000000, 'discount_pct', 10.0001)),
    'payments', jsonb_build_array(jsonb_build_object('method', 'cash', 'amount', 8999990)));
  perform pg_temp.g_refused(one, 'Zz Seller', 'A discount above 10% needs a reason. Write why on the sale.');
  perform pg_temp.g_refused(one || jsonb_build_object('discount_reason', '   '), 'Zz Seller', 'A discount above 10% needs a reason.');
  perform pg_temp.g_refused(one || jsonb_build_object('discount_reason', repeat('z', 501)), 'Zz Seller', 'The discount reason is too long');
  -- one reason for the whole sale, even when one line of several is above 10%
  perform pg_temp.g_refused(base || jsonb_build_object(
    'lines', jsonb_build_array(jsonb_build_object('piece_id', p1, 'price_uzs', 10000000, 'discount_pct', 0),
                               jsonb_build_object('piece_id', p2, 'price_uzs', 20000000, 'discount_pct', 15)),
    'payments', jsonb_build_array(jsonb_build_object('method', 'cash', 'amount', 27000000))), 'Zz Seller', 'A discount above 10% needs a reason.');
  n0 := (select count(*) from sec_notices);
  res := pos_post_sale(one || jsonb_build_object('discount_reason', '  Zz loyal client  '), 'Zz Seller');
  assert (select discount_reason = 'Zz loyal client' and source = 'training' from ops_tickets where ticket_id = (res->>'ticket_id')::uuid),
         'reason stored, trimmed';
  assert (select receipt_text not like '%Zz loyal client%' from ops_tickets where ticket_id = (res->>'ticket_id')::uuid),
         'the reason is not on the receipt';
  assert pos_ticket_detail((res->>'ticket_id')::uuid)->'ticket'->>'discount_reason' = 'Zz loyal client', 'ticket detail carries the reason';
  ---------------------------------------------------------------- 3. the notice: never in training
  assert (select count(*) from sec_notices) = n0, 'no notice for a training sale';

  -- a reason sent with no line above 10% is not kept
  res := pos_post_sale(base || jsonb_build_object('discount_reason', 'Zz not needed',
    'lines', jsonb_build_array(jsonb_build_object('piece_id', p1, 'price_uzs', 10000000, 'discount_pct', 5)),
    'payments', jsonb_build_array(jsonb_build_object('method', 'cash', 'amount', 9500000))), 'Zz Seller');
  assert (select discount_reason is null from ops_tickets where ticket_id = (res->>'ticket_id')::uuid), 'reason under 10% not kept';

  ---------------------------------------------------------------- 4. above 40%: the "Manage the till" right
  assert ops_has_right('Zz Admin', 'manage_till') and not ops_has_right('Zz Seller', 'manage_till')
     and not ops_has_right('Zz Gone', 'manage_till') and not ops_has_right('Nobody', 'manage_till'), 'manage_till right';
  one := base || jsonb_build_object('discount_reason', 'Zz damaged box',
    'lines', jsonb_build_array(jsonb_build_object('piece_id', p1, 'price_uzs', 10000000, 'discount_pct', 40.0001)),
    'payments', jsonb_build_array(jsonb_build_object('method', 'cash', 'amount', 5999990)));
  perform pg_temp.g_refused(one, 'Zz Seller', 'Only the administrator can post a discount above 40%. Suspend the sale, or lower the discount.');
  perform pg_temp.g_refused(one, 'Zz Gone', 'Only the administrator can post a discount above 40%.');
  -- the reason comes first when both are missing
  perform pg_temp.g_refused(one - 'discount_reason', 'Zz Admin', 'A discount above 10% needs a reason.');
  -- exactly 40% is not "above"
  res := pos_post_sale(base || jsonb_build_object('discount_reason', 'Zz forty',
    'lines', jsonb_build_array(jsonb_build_object('piece_id', p1, 'price_uzs', 10000000, 'discount_pct', 40)),
    'payments', jsonb_build_array(jsonb_build_object('method', 'cash', 'amount', 6000000))), 'Zz Seller');
  assert res->>'ticket_no' like 'T-%', '40% posts for anyone with a reason';
  res := pos_post_sale(one, 'Zz Admin');
  assert res->>'ticket_no' like 'T-%', 'above 40% posts for the administrator';
  -- anyone may suspend, resume (list) and edit such a sale; only the post is limited
  v_d := (pos_suspend(one - 'payments', 'Zz Seller')->>'draft_id')::bigint;
  assert (select discount_reason = 'Zz damaged box' from pos_drafts where draft_id = v_d), 'the reason is kept with the suspended sale';
  res := pos_drafts_list('training');
  assert res->0->>'discount_reason' = 'Zz damaged box' and (res->0->'lines'->0->>'price_uzs')::bigint = 10000000
     and (res->0->'lines'->0->>'discount_pct')::numeric = 40.0001, 'the list carries the reason ' || res::text;
  res := pos_suspend(one - 'payments' || jsonb_build_object('draft_id', v_d, 'discount_reason', 'Zz edited',
    'lines', jsonb_build_array(jsonb_build_object('piece_id', p1, 'price_uzs', 10000000, 'discount_pct', 45))), 'Zz Seller');
  assert (select discount_reason = 'Zz edited' from pos_drafts where draft_id = v_d), 'edited by a person without the right';
  perform pg_temp.g_refused(one || jsonb_build_object('draft_id', v_d, 'discount_reason', 'Zz edited',
    'lines', jsonb_build_array(jsonb_build_object('piece_id', p1, 'price_uzs', 10000000, 'discount_pct', 45)),
    'payments', jsonb_build_array(jsonb_build_object('method', 'cash', 'amount', 5500000))), 'Zz Seller', 'Only the administrator can post');
  assert exists (select 1 from pos_drafts where draft_id = v_d), 'a refused post keeps the suspended sale';
  res := pos_post_sale(one || jsonb_build_object('draft_id', v_d, 'discount_reason', 'Zz edited',
    'lines', jsonb_build_array(jsonb_build_object('piece_id', p1, 'price_uzs', 10000000, 'discount_pct', 45)),
    'payments', jsonb_build_array(jsonb_build_object('method', 'cash', 'amount', 5500000))), 'Zz Admin');
  assert not exists (select 1 from pos_drafts where draft_id = v_d), 'the administrator posts the resumed sale';
  -- a suspended sale whose piece was repriced: listed at the new price, without its old "Set total" amount
  v_d := (pos_suspend(base || jsonb_build_object('lines', jsonb_build_array(
    jsonb_build_object('piece_id', p2, 'price_uzs', 20000000, 'discount_pct', 5.1034, 'net_uzs', 18979320))), 'Zz Seller')->>'draft_id')::bigint;
  assert (pos_drafts_list('training')->0->'lines'->0->>'net_uzs')::bigint = 18979320, 'net kept while the price is unchanged';
  update ops_pieces set price_uzs = 21000000 where piece_id = p2;
  res := pos_drafts_list('training');
  assert (res->0->'lines'->0->>'price_uzs')::bigint = 21000000 and res->0->'lines'->0->'net_uzs' = 'null'::jsonb, 'repriced draft ' || res::text;
  perform pos_cancel_draft(v_d, 'Zz Seller');
  update ops_pieces set price_uzs = 20000000 where piece_id = p2;

  ---------------------------------------------------------------- 3. the notice, live
  perform pos_set_mode('live', 'Zz Admin');
  n0 := (select count(*) from sec_notices);
  -- live, at or under 10%: no notice
  res := pos_post_sale(base || jsonb_build_object(
    'lines', jsonb_build_array(jsonb_build_object('piece_id', p3, 'price_uzs', 30000000, 'discount_pct', 10)),
    'payments', jsonb_build_array(jsonb_build_object('method', 'cash', 'amount', 27000000))), 'Zz Seller');
  assert (select count(*) from sec_notices) = n0, 'no notice at 10%';
  -- live, two lines above 10% and one under: ONE notice, by the person who posted
  res := pos_post_sale(base || jsonb_build_object('discount_reason', 'Zz birthday of a regular client',
    'lines', jsonb_build_array(jsonb_build_object('piece_id', p4, 'price_uzs', 40000000, 'discount_pct', 15),
                               jsonb_build_object('piece_id', p5, 'price_uzs', 50000000, 'discount_pct', 5),
                               jsonb_build_object('piece_id', p6, 'price_uzs', 60000000, 'discount_pct', 25.5)),
    'payments', jsonb_build_array(jsonb_build_object('method', 'card', 'card_type', 'humo', 'amount', 126200000))), 'Zz Seller');
  assert (select count(*) from sec_notices) = n0 + 1, 'one notice for the sale';
  assert (select kind = 'discount' and person = 'Zz Seller' and read_at is null
             and body = 'Discount above 10% by Zz Seller on ticket ' || (res->>'ticket_no')
                        || ': highest 25.5%. Reason: Zz birthday of a regular client. Lines: ZZ.07.00004 15%, ZZ.07.00006 25.5%.'
            from sec_notices order by id desc limit 1),
         'notice body ' || (select body from sec_notices order by id desc limit 1);
  assert (select discount_reason = 'Zz birthday of a regular client' and source = 'delardi' from ops_tickets
           where ticket_id = (res->>'ticket_id')::uuid), 'live ticket keeps the reason';
end $$;

-- the till's ticket number when Colibri numbers are the main ones: the notice names the number the sale goes by
do $$
declare p uuid; res jsonb;
begin
  update pos_settings set main_ticket_no = 'colibri';
  insert into ops_pieces(store_id, brand, serial, state, price_uzs) values (1, 'G7 Brand', 'ZZ.07.00010', 'in_stock', 1000000) returning piece_id into p;
  res := pos_post_sale(jsonb_build_object('walk_in', true, 'seller', 'G7 Rep', 'colibri_no', 'ZZ-C-7001', 'discount_reason', 'Zz display piece',
    'lines', jsonb_build_array(jsonb_build_object('piece_id', p, 'price_uzs', 1000000, 'discount_pct', 20)),
    'payments', jsonb_build_array(jsonb_build_object('method', 'cash', 'amount', 800000))), 'Zz Admin');
  assert (select body like 'Discount above 10% by Zz Admin on ticket ZZ-C-7001: highest 20%.%' from sec_notices order by id desc limit 1),
         'notice names the Colibri number';
end $$;

-- closed to outsiders, as before
do $$
begin
  assert not has_function_privilege('anon', 'public.pos_post_sale(jsonb, text)', 'execute')
     and not has_function_privilege('authenticated', 'public.pos_post_sale(jsonb, text)', 'execute')
     and not has_function_privilege('anon', 'public.pos_suspend(jsonb, text)', 'execute')
     and not has_function_privilege('anon', 'public.pos_drafts_list(text)', 'execute')
     and not has_function_privilege('authenticated', 'public.ops_has_right(text, text)', 'execute')
     and has_function_privilege('service_role', 'public.pos_post_sale(jsonb, text)', 'execute'), 'rights unchanged';
end $$;

select 'reg_t7 ok' as result;
rollback;

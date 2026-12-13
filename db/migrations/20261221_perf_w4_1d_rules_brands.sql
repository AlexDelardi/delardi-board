-- Performance, wave 4, slice 1 (task 4.1-7): the "Whose sale it is" rules get a screen, and the Brands tab reads
-- arrivals from the Inventory register.
-- Needs 20261221_perf_w4_1a_target_split.sql (perf_sellers), 20261212_dev_2_access.sql (perf_mark_ticket as it is now,
-- board_users.can_edit_performance), 20261123_perf_4_brand_names.sql (perf_brands as it is now) and the register
-- (ops_pieces.price_uzs, ops_pieces.arrived_on, ops_receipts.arrival_date).
-- Like every migration here, this file has no "begin" and "commit" of its own. In the Supabase SQL Editor run it in
-- one go as:  begin;  <this whole file>  commit;  then  notify pgrst, 'reload schema';  (three functions are new).
set local lock_timeout = '5s';

-- What this changes:
--   1. The rules that decide how a ticket is counted (perf_basis_rules: a client or words in the note take a sale out
--      of the retail basis; perf_seller_rules: words in the note name the real seller) can be read, added and removed.
--      No rule is in this file: rules are data (the repository is public).
--        perf_rules(p_actor)                    → both lists, each rule with how many tickets of the last 12 months it
--                                                 decides, the number of tickets corrected by hand, and the people a
--                                                 seller rule can name. Needs See Performance.
--        perf_rule_add(p, p_actor)              → one rule added. Needs Edit Performance.
--        perf_rule_remove(p_kind, p_id, p_actor) → one rule removed. Needs Edit Performance.
--      Both tables gain added_by and added_at (empty on the rules already there: who added those is not known).
--      Adding and removing is written to perf_input_log ('rule_add', 'rule_remove') with the rule.
--      perf_tickets is not changed: it reads the two tables as before, so a rule added or removed changes how the
--      tickets are counted from the next read.
--   2. perf_mark_ticket ("Correct ticket"): the seller typed there was free text. It must now be a name the tool knows:
--      a person of the list (perf_sellers), a name at least one ticket carries, or the name already on this ticket's
--      correction (so an old correction can be saved again with another field changed). Anything else is refused.
--      Nothing stored is rewritten.
--   3. perf_brands reads arrivals from the Inventory register (ops_pieces) instead of perf_arrivals, with the same
--      output shape, plus one new key, arrival_cover, that says what the figures cover.
--        * A piece counts as arrived when the register holds it and it is neither in transit nor "not received".
--        * Its arrival date is the date of its arrival document (ops_receipts.arrival_date), else the day it was
--          marked arrived (ops_pieces.arrived_on). The invoice date is never taken for it.
--        * A piece with neither date has no arrival month: it is left out of the arrivals by month and by year and
--          counted in arrival_cover.undated_units ("before the register"). It is still in the stock figures.
--        * Value: the piece's own retail price as the register holds it today (ops_pieces.price_uzs; a sold piece
--          without one: the list price of the line it was sold on), in USD at the rate of the month it arrived
--          (perf_fx: the rate typed for that month, else 12,000). A piece with no price adds nothing to the value.
--        * Sold from them: pieces whose state is sold. Still on hand: every other piece that arrived.
--        * On hand by year of arrival uses the same date. Stock units and value are as before (the piece's own price).
--      Sales by brand, last year over the same months, and the brand spelling are as in perf_4.
--      perf_arrivals and perf_load_arrivals stay in place, UNUSED from here on: nothing reads the table any more.
--      Dropping them is left to a later wave.
-- Everything new is closed to anon, authenticated and PUBLIC; only the perf-api service calls it. Safe to run twice.

-- ------------------------------------------------------------------ who added a rule, and when
alter table public.perf_basis_rules add column if not exists added_by text, add column if not exists added_at timestamptz;
alter table public.perf_seller_rules add column if not exists added_by text, add column if not exists added_at timestamptz;

-- ------------------------------------------------------------------ the rules, read
-- → { since, can_edit, people: perf_sellers(), marks, marks_recent,
--     basis:  [{ id, kind: 'client' | 'note', pattern, basis, note, client_name, added_by, added_at, tickets }],
--     seller: [{ id, pattern, seller, seller_name, on_list, added_by, added_at, tickets }] }
-- tickets: the posted tickets sold since `since` (twelve months back from today in Tashkent), every store, that this rule
-- decides today, exactly as perf_tickets applies the rules: a ticket corrected by hand on that point is not counted, and
-- where two rules match the one perf_tickets takes gets the ticket (a client rule before a note rule, then the oldest).
-- marks: tickets corrected by hand, all time; marks_recent: those sold since `since`.
-- seller is the name the tickets carry; seller_name is the person's label when the name is still on the list.
create or replace function public.perf_rules(p_actor text) returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare
  v_since date := ((now() at time zone 'Asia/Tashkent')::date - interval '12 months')::date;
  v_people jsonb;
begin
  if not ops_has_right(p_actor, 'view_performance') then raise exception 'Your account cannot open Performance.'; end if;
  v_people := perf_sellers();
  return (
    with w as (
      select o.ticket_id, o.note, k.basis as k_basis, nullif(btrim(k.seller), '') as k_seller,
             coalesce(nullif(btrim(k.client_id), ''), o.client_id) as client_id
        from ops_tickets o left join perf_ticket_marks k on k.ticket_id = o.ticket_id
       where o.status = 'posted' and o.source <> 'training' and o.sold_at >= v_since
    ), bw as (
      select (select r.rule_id from perf_basis_rules r
               where (r.kind = 'client' and r.pattern = w.client_id) or (r.kind = 'note' and w.note ilike '%' || r.pattern || '%')
               order by (r.kind = 'client') desc, r.rule_id limit 1) as rule_id
        from w where w.k_basis is null
    ), bc as (select rule_id, count(*) n from bw where rule_id is not null group by rule_id),
    sw as (
      select (select r.rule_id from perf_seller_rules r where w.note ilike '%' || r.pattern || '%' order by r.rule_id limit 1) as rule_id
        from w where w.k_seller is null
    ), sc as (select rule_id, count(*) n from sw where rule_id is not null group by rule_id)
    select jsonb_build_object(
      'since', v_since,
      'can_edit', exists (select 1 from board_users u where u.name = p_actor and u.active and u.can_edit_performance),
      'people', v_people,
      'marks', (select count(*) from perf_ticket_marks),
      'marks_recent', (select count(*) from perf_ticket_marks k join ops_tickets o on o.ticket_id = k.ticket_id where o.sold_at >= v_since),
      'basis', coalesce((select jsonb_agg(jsonb_build_object('id', r.rule_id, 'kind', r.kind, 'pattern', r.pattern, 'basis', r.basis, 'note', r.note,
                   'client_name', case when r.kind = 'client' then
                       (select coalesce(nullif(btrim(c.name_confirmed), ''), nullif(btrim(c.name_colibri), ''), nullif(btrim(c.name_marketing), ''))
                          from crm_clients c where c.client_id = r.pattern) end,
                   'added_by', r.added_by, 'added_at', r.added_at, 'tickets', coalesce(bc.n, 0)) order by (r.kind = 'client') desc, r.rule_id)
                 from perf_basis_rules r left join bc on bc.rule_id = r.rule_id), '[]'::jsonb),
      'seller', coalesce((select jsonb_agg(jsonb_build_object('id', r.rule_id, 'pattern', r.pattern, 'seller', r.seller,
                   'seller_name', coalesce((select x->>'label' from jsonb_array_elements(v_people) x where x->>'seller' = r.seller limit 1),
                                           (select min(q.label) from crm_sales_reps q where q.source_name = r.seller), r.seller),
                   'on_list', exists (select 1 from jsonb_array_elements(v_people) x where x->>'seller' = r.seller),
                   'added_by', r.added_by, 'added_at', r.added_at, 'tickets', coalesce(sc.n, 0)) order by r.rule_id)
                 from perf_seller_rules r left join sc on sc.rule_id = r.rule_id), '[]'::jsonb)));
end $$;
revoke execute on function public.perf_rules(text) from public, anon, authenticated;

-- ------------------------------------------------------------------ add one rule
-- p: { kind: 'client', pattern: <client reference>, basis, note? }   sales to that client are left out of retail
--    { kind: 'note',   pattern: <words>, basis, note? }              a note with those words leaves the sale out of retail
--    { kind: 'seller', pattern: <words>, person_id }                 a note with those words gives the sale to that person
-- basis: founder, trade, staff, cost_transfer or other. The words: 3 to 80 characters, any case, and none of % _ \
-- (in the match they would stand for "anything", and a rule could swallow every ticket). The person is one of
-- perf_sellers(); the rule stores the name the tickets carry for that person. The same rule twice is refused.
-- → perf_rules(p_actor).
create or replace function public.perf_rule_add(p jsonb, p_actor text) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_kind text := btrim(coalesce(p->>'kind', ''));
  v_pattern text := btrim(coalesce(p->>'pattern', ''));
  v_basis text := btrim(coalesce(p->>'basis', ''));
  v_note text := nullif(btrim(coalesce(p->>'note', '')), '');
  v_person text := lower(btrim(coalesce(p->>'person_id', '')));
  v_seller text; v_id bigint;
begin
  if not ops_has_right(p_actor, 'view_performance') then raise exception 'Your account cannot open Performance.'; end if;
  if not exists (select 1 from board_users u where u.name = p_actor and u.active and u.can_edit_performance) then
    raise exception 'This account cannot edit Performance.';
  end if;
  if jsonb_typeof(p) is distinct from 'object' or v_kind not in ('client', 'note', 'seller') then raise exception 'Choose what kind of rule it is.'; end if;
  if length(v_note) > 200 then raise exception 'The reason can be at most 200 characters.'; end if;
  -- one rule change at a time, so the same rule cannot be added twice at the same moment
  perform pg_advisory_xact_lock(hashtext('perf_rules'));

  if v_kind = 'client' then
    v_pattern := upper(v_pattern);
    if v_pattern = '' then raise exception 'Type the client''s reference.'; end if;
    if not exists (select 1 from crm_clients c where c.client_id = v_pattern) then raise exception 'No client with that reference.'; end if;
  else
    if length(v_pattern) < 3 then raise exception 'The words must be at least 3 characters long.'; end if;
    if length(v_pattern) > 80 then raise exception 'The words can be at most 80 characters.'; end if;
    if v_pattern ~ '[%_\\]' then raise exception 'The words cannot contain %%, _ or \.'; end if;
  end if;

  if v_kind in ('client', 'note') then
    if v_basis not in ('founder', 'trade', 'staff', 'cost_transfer', 'other') then raise exception 'Choose why the sale is left out of retail.'; end if;
    if exists (select 1 from perf_basis_rules r where r.kind = v_kind and lower(btrim(r.pattern)) = lower(v_pattern)) then
      raise exception 'There is already a rule for that.';
    end if;
    insert into perf_basis_rules(kind, pattern, basis, note, added_by, added_at) values (v_kind, v_pattern, v_basis, v_note, p_actor, now())
      returning rule_id into v_id;
    insert into perf_input_log(actor, what, ref, old, new)
      values (p_actor, 'rule_add', 'basis:' || v_id, null, (select to_jsonb(r) from perf_basis_rules r where r.rule_id = v_id));
  else
    select x->>'seller' into v_seller from jsonb_array_elements(perf_sellers()) x where lower(x->>'person_id') = v_person limit 1;
    if v_seller is null then raise exception 'Choose the person from the list.'; end if;
    if exists (select 1 from perf_seller_rules r where lower(btrim(r.pattern)) = lower(v_pattern)) then
      raise exception 'There is already a rule for that.';
    end if;
    insert into perf_seller_rules(pattern, seller, added_by, added_at) values (v_pattern, v_seller, p_actor, now()) returning rule_id into v_id;
    insert into perf_input_log(actor, what, ref, old, new)
      values (p_actor, 'rule_add', 'seller:' || v_id, null, (select to_jsonb(r) from perf_seller_rules r where r.rule_id = v_id));
  end if;
  return perf_rules(p_actor);
end $$;
revoke execute on function public.perf_rule_add(jsonb, text) from public, anon, authenticated;

-- ------------------------------------------------------------------ remove one rule
-- p_kind: 'basis' (a rule that leaves a sale out of retail) or 'seller'. → perf_rules(p_actor).
create or replace function public.perf_rule_remove(p_kind text, p_id bigint, p_actor text) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare v_old jsonb;
begin
  if not ops_has_right(p_actor, 'view_performance') then raise exception 'Your account cannot open Performance.'; end if;
  if not exists (select 1 from board_users u where u.name = p_actor and u.active and u.can_edit_performance) then
    raise exception 'This account cannot edit Performance.';
  end if;
  if p_kind is null or p_kind not in ('basis', 'seller') then raise exception 'Choose what kind of rule it is.'; end if;
  perform pg_advisory_xact_lock(hashtext('perf_rules'));
  if p_kind = 'basis' then
    delete from perf_basis_rules r where r.rule_id = p_id returning to_jsonb(r) into v_old;
  else
    delete from perf_seller_rules r where r.rule_id = p_id returning to_jsonb(r) into v_old;
  end if;
  if v_old is null then raise exception 'That rule was not found. Open the list again.'; end if;
  insert into perf_input_log(actor, what, ref, old, new) values (p_actor, 'rule_remove', p_kind || ':' || p_id, v_old, null);
  return perf_rules(p_actor);
end $$;
revoke execute on function public.perf_rule_remove(text, bigint, text) from public, anon, authenticated;

-- ------------------------------------------------------------------ "Correct ticket": the seller is a known name
-- As in 20261212_dev_2_access.sql, plus the check on the seller.
create or replace function public.perf_mark_ticket(p_ticket uuid, p jsonb, p_actor text) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_basis text := nullif(btrim(coalesce(p->>'basis', '')), '');
  v_seller text := nullif(btrim(coalesce(p->>'seller', '')), '');
  v_client text := nullif(upper(btrim(coalesce(p->>'client_id', ''))), '');
  v_old jsonb;
begin
  if not ops_has_right(p_actor, 'view_performance') then raise exception 'Your account cannot open Performance.'; end if;
  if not exists (select 1 from board_users u where u.name = p_actor and u.active and u.can_edit_performance) then
    raise exception 'This account cannot edit Performance.';
  end if;
  if not exists (select 1 from ops_tickets where ticket_id = p_ticket and source <> 'training') then raise exception 'No ticket with that reference.'; end if;
  if v_basis is not null and v_basis not in ('retail', 'founder', 'trade', 'staff', 'cost_transfer', 'other') then raise exception 'That is not a basis.'; end if;
  if v_client is not null and not exists (select 1 from crm_clients where client_id = v_client) then raise exception 'No client with that reference.'; end if;
  -- the seller: a person of the list, a name some ticket carries, or the name already on this ticket's correction
  if v_seller is not null
     and not exists (select 1 from jsonb_array_elements(perf_sellers()) x where x->>'seller' = v_seller)
     and not exists (select 1 from ops_tickets o where o.seller = v_seller and o.source <> 'training')
     and not exists (select 1 from perf_ticket_marks k where k.ticket_id = p_ticket and btrim(k.seller) = v_seller) then
    raise exception 'Choose the seller from the list.';
  end if;
  select to_jsonb(k) - 'updated_at' into v_old from perf_ticket_marks k where k.ticket_id = p_ticket;
  if v_basis is null and v_seller is null and v_client is null then
    delete from perf_ticket_marks where ticket_id = p_ticket;
  else
    insert into perf_ticket_marks(ticket_id, basis, seller, client_id, note, updated_by)
    values (p_ticket, v_basis, v_seller, v_client, nullif(btrim(coalesce(p->>'note', '')), ''), p_actor)
    on conflict (ticket_id) do update set basis = excluded.basis, seller = excluded.seller, client_id = excluded.client_id,
      note = excluded.note, updated_by = excluded.updated_by, updated_at = now();
  end if;
  insert into perf_input_log(actor, what, ref, old, new)
  values (p_actor, 'ticket', p_ticket::text, v_old, (select to_jsonb(k) - 'updated_at' from perf_ticket_marks k where k.ticket_id = p_ticket));
end $$;
revoke execute on function public.perf_mark_ticket(uuid, jsonb, text) from public, anon, authenticated;

-- ------------------------------------------------------------------ brands: arrivals from the register
-- The sales part (per, ln, s, cb) is word for word as in 20261123_perf_4_brand_names.sql.
create or replace function public.perf_brands(p_from date, p_to date, p_store smallint default 1) returns jsonb
language sql stable security definer set search_path = public, pg_temp as $$
  with per as (
    -- the day after the last month of the period that has a ticket: last year is compared over the same months,
    -- as perf_year does. A period with no ticket at all is compared whole.
    select coalesce((select least(p_to, (date_trunc('month', max(sold_at)) + interval '1 month')::date) from ops_tickets
                      where store_id = p_store and status = 'posted' and source <> 'training' and sold_at >= p_from and sold_at < p_to), p_to) cmp_to
  ), ln as (
    -- every line of a retail ticket in the period (cur) or in the same period a year before (ly)
    -- the brand is the catalogue's when the line has a model (older tickets spell some brands differently), else as sold
    select w.which, lower(btrim(coalesce(nullif(btrim(cm.brand), ''), nullif(btrim(l.brand_raw), ''), '—'))) k,
           coalesce(nullif(btrim(cm.brand), ''), nullif(btrim(l.brand_raw), ''), '—') brand, t.ticket_id,
           (case l.kind when 'refund' then -1 else 1 end) sgn, l.net, coalesce(l.price_current, l.price_list, l.net) * coalesce(l.qty, 1) gross, coalesce(l.qty, 1) qty, l.kind
      from per cross join lateral (values ('cur', p_from, p_to), ('ly', (p_from - interval '1 year')::date, (per.cmp_to - interval '1 year')::date)) w(which, f, t2)
      cross join lateral perf_tickets(w.f, w.t2, p_store) t
      join ops_ticket_lines l on l.ticket_id = t.ticket_id
      left join cat_models cm on cm.model_id = l.model_id
     where t.basis = 'retail'
  ), s as (
    select k, max(brand) filter (where which = 'cur') brand_cur, max(brand) brand_any,
           coalesce(sum(sgn * net) filter (where which = 'cur'), 0) net, coalesce(sum(sgn * gross) filter (where which = 'cur'), 0) gross,
           coalesce(sum(sgn * qty) filter (where which = 'cur'), 0) units, count(distinct ticket_id) filter (where which = 'cur' and kind = 'sale') tickets,
           coalesce(sum(sgn * net) filter (where which = 'ly'), 0) ly_net, coalesce(sum(sgn * qty) filter (where which = 'ly'), 0) ly_units
      from ln group by k
  ), pc as (
    -- every piece of the register, with the day it arrived (its arrival document, else the day it was marked arrived;
    -- never the invoice date) and its own retail price (a sold piece without one: the list price of the line it was sold on)
    select lower(btrim(o.brand)) k, o.brand, o.state,
           coalesce(r.arrival_date, o.arrived_on) arrived,
           coalesce(o.price_uzs, (select coalesce(l.price_list, l.price_current) from ops_ticket_lines l where l.line_id = o.sold_line_id)) price_uzs
      from ops_pieces o left join ops_receipts r on r.receipt_id = o.receipt_id
     where o.store_id = p_store and o.state <> 'not_received'
  ), st as (
    -- on hand is what has arrived; pieces still on their way are counted beside it
    select k, max(brand) brand, count(*) filter (where state <> 'in_transit') units, count(*) filter (where state = 'in_transit') incoming,
           sum(price_uzs) filter (where state <> 'in_transit') value_uzs
      from pc where state <> 'sold' group by k
  ), pm as (
    -- arrivals by brand and month: the pieces that reached the boutique and have an arrival date
    select k, max(brand) brand, date_trunc('month', arrived)::date as month, count(*) units,
           coalesce(round(sum(price_uzs / perf_fx(p_store, date_trunc('month', arrived)::date)), 2), 0) rrp_usd,
           count(*) filter (where state = 'sold') sold_units, count(*) filter (where state <> 'sold') left_units
      from pc where state <> 'in_transit' and arrived is not null group by k, date_trunc('month', arrived)::date
  ), ar as (
    select k, max(brand) brand, sum(units) units, sum(rrp_usd) rrp_usd, sum(sold_units) sold_units, sum(left_units) left_units
      from pm where month >= p_from and month < p_to group by k
  ), keys as (select k from s union select k from st union select k from ar),
  -- one spelling per brand on screen: the catalogue's, where the catalogue has the brand
  cb as (select lower(btrim(brand)) k, min(btrim(brand)) brand from cat_models where btrim(coalesce(brand, '')) <> '' group by 1),
  tot as (select coalesce(sum(net), 0) net from s)
  select jsonb_build_object(
    'from', p_from, 'to', p_to, 'through', ((select cmp_to from per) - interval '1 month')::date,
    'total', jsonb_build_object('net', (select net from tot), 'units', (select coalesce(sum(units), 0) from s), 'ly_net', (select coalesce(sum(ly_net), 0) from s),
               'stock_units', (select coalesce(sum(units), 0) from st), 'stock_value', (select coalesce(sum(value_uzs), 0) from st), 'incoming_units', (select coalesce(sum(incoming), 0) from st),
               'arr_units', (select coalesce(sum(units), 0) from ar), 'arr_rrp_usd', (select coalesce(sum(rrp_usd), 0) from ar)),
    'brands', coalesce((select jsonb_agg(jsonb_build_object(
        'brand', coalesce(cb.brand, s.brand_cur, s.brand_any, st.brand, ar.brand), 'net', coalesce(s.net, 0),
        'share', case when (select net from tot) > 0 then round(coalesce(s.net, 0) / (select net from tot), 4) end,
        'discount_pct', case when s.gross > 0 then round((s.gross - s.net) / s.gross, 4) end,
        'units', coalesce(s.units, 0), 'tickets', coalesce(s.tickets, 0), 'asp', case when s.units > 0 then round(s.net / s.units) end,
        'ly_net', coalesce(s.ly_net, 0), 'ly_units', coalesce(s.ly_units, 0),
        'stock_units', coalesce(st.units, 0), 'stock_value', st.value_uzs, 'incoming_units', coalesce(st.incoming, 0),
        'arr_units', ar.units, 'arr_rrp_usd', ar.rrp_usd, 'arr_sold_units', ar.sold_units, 'arr_left_units', ar.left_units)
        order by coalesce(s.net, 0) desc, coalesce(s.ly_net, 0) desc, coalesce(st.units, 0) desc, keys.k)
      from keys left join s on s.k = keys.k left join st on st.k = keys.k left join ar on ar.k = keys.k left join cb on cb.k = keys.k), '[]'::jsonb),
    -- arrivals by year, all brands together, for the chart
    'arrival_years', coalesce((select jsonb_agg(jsonb_build_object('year', y.year, 'units', y.units, 'rrp_usd', y.rrp_usd, 'sold_units', y.sold_units, 'left_units', y.left_units) order by y.year)
        from (select extract(year from month)::int as year, sum(units) units, sum(rrp_usd) rrp_usd, sum(sold_units) sold_units, sum(left_units) left_units from pm group by 1) y), '[]'::jsonb),
    -- arrivals month by month through the year of the period, all brands together
    'arrival_months', (select jsonb_agg(jsonb_build_object('month', g.m, 'units', coalesce(a.units, 0), 'rrp_usd', coalesce(a.rrp_usd, 0), 'sold_units', coalesce(a.sold_units, 0), 'left_units', coalesce(a.left_units, 0)) order by g.m)
        from (select (date_trunc('year', p_from) + make_interval(months => i))::date m from generate_series(0, 11) i) g
        left join (select month, sum(units) units, sum(rrp_usd) rrp_usd, sum(sold_units) sold_units, sum(left_units) left_units from pm group by month) a on a.month = g.m),
    -- what the arrival figures cover: the register, and the pieces it holds without an arrival date (they are in no month)
    'arrival_cover', (select jsonb_build_object('source', 'register', 'first_month', (select min(month) from pm),
                        'undated_units', count(*) filter (where arrived is null),
                        'undated_sold_units', count(*) filter (where arrived is null and state = 'sold'),
                        'undated_left_units', count(*) filter (where arrived is null and state <> 'sold'))
                        from pc where state <> 'in_transit'),
    -- what is on hand today, by the year it arrived, where the arrival date is known
    'on_hand_by_arrival', jsonb_build_object(
      'unknown', (select count(*) from pc where state not in ('sold', 'in_transit') and arrived is null),
      'years', coalesce((select jsonb_agg(jsonb_build_object('year', z.y, 'units', z.n) order by z.y)
                 from (select extract(year from arrived)::int y, count(*) n from pc
                        where state not in ('sold', 'in_transit') and arrived is not null group by 1) z), '[]'::jsonb)));
$$;
revoke execute on function public.perf_brands(date, date, smallint) from public, anon, authenticated;

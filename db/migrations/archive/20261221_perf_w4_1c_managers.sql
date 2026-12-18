-- Performance, wave 4, slice 1 (task 4.1-6): the managers' scorecards.
-- Needs 20261221_perf_w4_1b_rights_my.sql (board_users.can_view_manager_kpis) and 20261120_perf_1_performance.sql
-- (perf_tickets, perf_months, perf_input_log).
-- Like every migration here, this file has no "begin" and "commit" of its own. In the Supabase SQL Editor run it in
-- one go as:  begin;  <this whole file>  commit;  then  notify pgrst, 'reload schema';  (the functions are new).
set local lock_timeout = '5s';

-- What this adds:
--   * A scorecard: one card per manager per month, made of lines the administrator types in. Nothing about any
--     real scheme is in this file: every amount, threshold, name and date is data on the card.
--       perf_manager_cards  one row per manager (a person in board_users) and month: currency, the first and last
--                           day counted (empty: the whole month), the stores it is measured on, a note, "Paid".
--       perf_manager_lines  the card's lines, in order. A card with no lines is allowed: it stands for a manager
--                           whose KPIs are not agreed yet.
--   * Three kinds of line. Amounts are whole numbers in the card's currency.
--       sellout   config {bands: [{from, pays}, …], amount}. Net retail sales against the stores' plan, both for the
--                 WHOLE month, on the retail basis of the tool (perf_tickets: related parties and trade are out).
--                 Attainment = sum of net sales ÷ sum of plans over the card's stores that have a plan that month, so
--                 each store weighs by its share of the combined plan. It pays the "pays" of the highest band whose
--                 "from" (a ratio: 0.85 is 85%) is at or under the attainment, nothing under the lowest band. The
--                 attainment is compared as computed, not as rounded for the screen (as the commission bands are);
--                 the figure sent for the screen is cut, not rounded, to four decimals (89.996% is shown as 89.99%),
--                 so the card never shows a band's threshold as reached when it was not. A band never pays less
--                 than the band under it.
--                 "amount" is not typed: the save stores the highest "pays" there, as the line's full amount.
--       discount  config {amount, max_pct}. The month's retail discount, the Month screen's figure (perf_period:
--                 (list − paid) ÷ list over the retail tickets, to four decimals), over the card's stores. It pays
--                 the amount when that figure, in %, is at or under max_pct; nothing above. The figure compared is
--                 the one the card shows, two decimals of a per cent, rounded as perf_period rounds it: 8.004% is
--                 8.00% and pays under a ceiling of 8; 8.005% is 8.01% and does not. The Month screen prints the
--                 same figure with ONE decimal, so it can read 8.0% for a month the card shows, and judges, as 8.04%.
--       kpi       config {amount, target, count, from, to, actual_manual}. Yes or no: the amount when the count
--                 reaches the target, else nothing. count 'recaptured' / 'new': DISTINCT CLIENTS with a retail
--                 ticket the tool marks recaptured / new (perf_tickets.lifecycle, the rule the incentive programmes
--                 use) sold from "from" to "to", both inside the month (empty: the whole month). The programmes
--                 count tickets; this counts clients, so two tickets of one client on the day they come back are
--                 one. A ticket without a client on record never counts. With several stores each store judges
--                 "new" and "recaptured" from its own tickets. count 'manual': the administrator types the count
--                 (actual_manual); until it is typed the line is pending and pays nothing.
--                 The line's label is the KPI's name (label, label_ru), so a kpi line must have a label.
--   * Part month: total = round(sum of the lines × days counted ÷ days in the month), days counted from start_date
--     (or the 1st) to end_date (or the last day), both included. Sell-out and discount are still measured on the
--     whole month; a kpi line on its own dates.
--   * Who: every function here checks the actor inside the database: an active person with can_view_performance and
--     can_view_manager_kpis. Edit Performance alone is refused. The sentence is the service's own, answered as 403.
--       perf_managers(p_actor, p_month)            → the month's cards, computed. See its comment.
--       perf_save_manager_card(p, p_actor)         → one card with its lines, created or replaced whole; logged.
--       perf_delete_manager_card(p_card, p_actor)  → one card removed; logged.
--     Changes are written to perf_input_log ('manager_card', 'manager_card_delete') with the card before and after.
-- Everything is closed to anon, authenticated and PUBLIC; only the perf-api service calls it. No existing function
-- or row changes. Safe to run twice.

-- ------------------------------------------------------------------ the tables
create table if not exists public.perf_manager_cards (
  card_id     bigint generated always as identity primary key,
  person_id   uuid not null references public.board_users (id),
  month       date not null check (extract(day from month) = 1),
  currency    text not null default 'USD' check (btrim(currency) <> '' and length(currency) <= 8),
  start_date  date,
  end_date    date,
  stores      smallint[] not null default '{1}' check (cardinality(stores) >= 1),
  note        text,
  paid        numeric(16,0) check (paid >= 0),
  updated_by  text not null,
  updated_at  timestamptz not null default now(),
  unique (person_id, month),
  check (start_date is null or (start_date >= month and start_date < month + interval '1 month')),
  check (end_date is null or (end_date >= month and end_date < month + interval '1 month')),
  check (start_date is null or end_date is null or start_date <= end_date)
);
create table if not exists public.perf_manager_lines (
  card_id   bigint not null references public.perf_manager_cards (card_id) on delete cascade,
  pos       smallint not null check (pos >= 1),
  kind      text not null check (kind in ('sellout', 'discount', 'kpi')),
  label     text,
  label_ru  text,
  config    jsonb not null check (jsonb_typeof(config) = 'object'),
  primary key (card_id, pos)
);
alter table public.perf_manager_cards enable row level security;
alter table public.perf_manager_lines enable row level security;
revoke all on table public.perf_manager_cards, public.perf_manager_lines from public, anon, authenticated;
create index if not exists perf_manager_cards_month on public.perf_manager_cards (month);
comment on table public.perf_manager_cards is 'Performance: one scorecard per manager and month. Read and written only through perf_managers, perf_save_manager_card and perf_delete_manager_card (right: can_view_manager_kpis).';
comment on table public.perf_manager_lines is 'Performance: the lines of a manager''s scorecard. kind sellout | discount | kpi; config as described in 20261221_perf_w4_1c_managers.sql.';

-- ------------------------------------------------------------------ who may
-- The actor must be an active person who sees Performance and holds the managers' right. → their id.
create or replace function public.perf_manager_gate(p_actor text) returns uuid
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare v_id uuid;
begin
  select u.id into v_id from board_users u
   where u.name = p_actor and u.active and u.can_view_performance and u.can_view_manager_kpis;
  if v_id is null then raise exception 'This account does not have access to the managers'' KPIs.'; end if;
  return v_id;
end $$;
revoke execute on function public.perf_manager_gate(text) from public, anon, authenticated;

-- ------------------------------------------------------------------ reading what was typed
-- Two plain checks of a typed value; they read no data.
-- A number from the card: zero or more, not above p_max, whole unless p_decimals says how many decimals it may have.
create or replace function public.perf_manager_num(v jsonb, p_what text, p_decimals int default 0, p_max numeric default 1000000000000) returns numeric
language plpgsql immutable set search_path = public, pg_temp as $$
declare n numeric;
begin
  if v is null or jsonb_typeof(v) = 'null' then return null; end if;
  if jsonb_typeof(v) <> 'number' then raise exception '% must be a number.', p_what; end if;
  n := (v #>> '{}')::numeric;
  if n < 0 then raise exception '% cannot be below zero.', p_what; end if;
  if n > p_max then raise exception '% is too large.', p_what; end if;
  if n <> round(n, p_decimals) then
    if p_decimals = 0 then raise exception '% must be a whole number.', p_what; end if;
    raise exception '% can have at most % decimals.', p_what, p_decimals;
  end if;
  return n;
end $$;
revoke execute on function public.perf_manager_num(jsonb, text, int, numeric) from public, anon, authenticated;

-- A date from the card, written as 2026-11-16.
create or replace function public.perf_manager_date(v jsonb, p_what text) returns date
language plpgsql immutable set search_path = public, pg_temp as $$
begin
  if v is null or jsonb_typeof(v) = 'null' then return null; end if;
  if jsonb_typeof(v) <> 'string' or (v #>> '{}') !~ '^\d{4}-\d{2}-\d{2}$' then raise exception '% must be a date.', p_what; end if;
  begin
    return (v #>> '{}')::date;
  exception when others then
    raise exception '% must be a date.', p_what;
  end;
end $$;
revoke execute on function public.perf_manager_date(jsonb, text) from public, anon, authenticated;

-- ------------------------------------------------------------------ a card as it is stored
-- What was typed, nothing computed: for the log.
create or replace function public.perf_manager_card_stored(p_card bigint, p_actor text) returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare j jsonb;
begin
  perform perf_manager_gate(p_actor);
  select jsonb_build_object('card_id', c.card_id, 'person_id', c.person_id, 'month', c.month, 'currency', c.currency,
           'start_date', c.start_date, 'end_date', c.end_date, 'stores', to_jsonb(c.stores), 'note', c.note, 'paid', c.paid,
           'lines', coalesce((select jsonb_agg(jsonb_build_object('kind', l.kind, 'label', l.label, 'label_ru', l.label_ru, 'config', l.config) order by l.pos)
                                from perf_manager_lines l where l.card_id = c.card_id), '[]'::jsonb))
    into j from perf_manager_cards c where c.card_id = p_card;
  return j;
end $$;
revoke execute on function public.perf_manager_card_stored(bigint, text) from public, anon, authenticated;

-- ------------------------------------------------------------------ a card, computed
-- → { card_id, person_id, name, month, currency, start_date, end_date, stores[], note, updated_by, updated_at,
--     placeholder (no lines: "KPIs not yet confirmed"; then no figures below but lines: []),
--     lines[]: { pos, kind, label, label_ru, config, amount (the line's full amount), actual, target, attainment,
--                result, payout }
--        sellout   actual = net retail sales, target = the plans, attainment = actual ÷ target (four decimals, cut),
--                  result 'band' (band: the {from, pays} reached) | 'not' (under the lowest band) | 'no_target'
--                  (no store of the card has a plan), stores_counted[]
--        discount  actual = the discount in % (two decimals), target = max_pct, result 'met' | 'not' | 'no_data'
--        kpi       actual = the count, target, attainment, result 'met' | 'not' | 'pending' (count by hand, not
--                  typed yet), from, to (the dates counted)
--     subtotal (sum of the payouts), proration {from, to, days, days_in_month, factor}, total, paid,
--     difference (paid − total; null until "Paid" is typed) }
create or replace function public.perf_manager_card_json(p_card bigint, p_actor text) returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare
  c perf_manager_cards%rowtype; l perf_manager_lines%rowtype; s smallint;
  v_to date; v_dim int; v_from date; v_until date; v_days int;
  v_net numeric := 0; v_gross numeric := 0; v_plan numeric := 0; v_plan_net numeric := 0; v_counted jsonb := '[]'::jsonb;
  v_life jsonb := '[]'::jsonb; f record; v_p numeric;
  v_lines jsonb := '[]'::jsonb; v_line jsonb; v_sub numeric := 0; v_total numeric;
  v_att numeric; v_band jsonb; v_disc numeric; v_cnt numeric; v_pay numeric; v_res text; d1 date; d2 date;
begin
  perform perf_manager_gate(p_actor);
  select * into c from perf_manager_cards where card_id = p_card;
  if not found then return null; end if;
  v_to := (c.month + interval '1 month')::date;
  v_dim := v_to - c.month;
  v_from := greatest(coalesce(c.start_date, c.month), c.month);
  v_until := least(coalesce(c.end_date, v_to - 1), v_to - 1);
  v_days := greatest(v_until - v_from + 1, 0);

  -- the month's retail tickets, read once per store of the card
  if exists (select 1 from perf_manager_lines x where x.card_id = c.card_id) then
    foreach s in array c.stores loop
      select coalesce(sum(t.net), 0) as net, coalesce(sum(t.gross), 0) as gross,
             coalesce(jsonb_agg(jsonb_build_object('c', t.client_id, 'k', t.lifecycle, 'd', t.sold_at))
                        filter (where t.lifecycle in ('new', 'recaptured') and t.client_id is not null), '[]'::jsonb) as life
        into f from perf_tickets(c.month, v_to, s) t where t.basis = 'retail';
      v_net := v_net + f.net; v_gross := v_gross + f.gross; v_life := v_life || f.life;
      select m.plan_uzs into v_p from perf_months m where m.store_id = s and m.month = c.month;
      if v_p > 0 then
        v_plan := v_plan + v_p; v_plan_net := v_plan_net + f.net; v_counted := v_counted || to_jsonb(s);
      end if;
    end loop;
  end if;

  for l in select * from perf_manager_lines x where x.card_id = c.card_id order by x.pos loop
    v_line := jsonb_build_object('pos', l.pos, 'kind', l.kind, 'label', l.label, 'label_ru', l.label_ru, 'config', l.config,
                'amount', (l.config->>'amount')::numeric);
    v_pay := 0;
    if l.kind = 'sellout' then
      v_att := case when v_plan > 0 then v_plan_net / v_plan end;
      v_band := null;
      if v_att is not null then
        select b into v_band from jsonb_array_elements(l.config->'bands') b
         where (b->>'from')::numeric <= v_att order by (b->>'from')::numeric desc limit 1;
      end if;
      v_res := case when v_att is null then 'no_target' when v_band is null then 'not' else 'band' end;
      v_pay := coalesce((v_band->>'pays')::numeric, 0);
      v_line := v_line || jsonb_build_object('actual', case when v_plan > 0 then v_plan_net else v_net end, 'target', nullif(v_plan, 0),
                  'attainment', trunc(v_att, 4), 'result', v_res, 'band', v_band, 'stores_counted', v_counted);
    elsif l.kind = 'discount' then
      v_disc := case when v_gross > 0 then round((v_gross - v_net) / v_gross, 4) * 100 end;
      v_res := case when v_disc is null then 'no_data' when v_disc <= (l.config->>'max_pct')::numeric then 'met' else 'not' end;
      if v_res = 'met' then v_pay := (l.config->>'amount')::numeric; end if;
      v_line := v_line || jsonb_build_object('actual', v_disc, 'target', (l.config->>'max_pct')::numeric, 'attainment', null, 'result', v_res);
    else
      d1 := greatest(coalesce((l.config->>'from')::date, c.month), c.month);
      d2 := least(coalesce((l.config->>'to')::date, v_to - 1), v_to - 1);
      if l.config->>'count' = 'manual' then
        v_cnt := (l.config->>'actual_manual')::numeric;
      else
        select count(distinct e->>'c') into v_cnt from jsonb_array_elements(v_life) e
         where e->>'k' = l.config->>'count' and (e->>'d')::date between d1 and d2;
      end if;
      v_res := case when v_cnt is null then 'pending' when v_cnt >= (l.config->>'target')::numeric then 'met' else 'not' end;
      if v_res = 'met' then v_pay := (l.config->>'amount')::numeric; end if;
      v_line := v_line || jsonb_build_object('actual', v_cnt, 'target', (l.config->>'target')::numeric,
                  'attainment', case when v_cnt is not null then round(v_cnt / (l.config->>'target')::numeric, 4) end,
                  'result', v_res, 'from', d1, 'to', d2);
    end if;
    v_pay := round(v_pay);
    v_sub := v_sub + v_pay;
    v_lines := v_lines || jsonb_build_array(v_line || jsonb_build_object('payout', v_pay));
  end loop;

  v_total := round(v_sub * v_days / v_dim);
  return jsonb_build_object('card_id', c.card_id, 'person_id', c.person_id,
    'name', (select u.name from board_users u where u.id = c.person_id),
    'month', c.month, 'currency', c.currency, 'start_date', c.start_date, 'end_date', c.end_date, 'stores', to_jsonb(c.stores),
    'note', c.note, 'updated_by', c.updated_by, 'updated_at', c.updated_at,
    'placeholder', jsonb_array_length(v_lines) = 0, 'lines', v_lines, 'subtotal', v_sub,
    'proration', jsonb_build_object('from', v_from, 'to', v_until, 'days', v_days, 'days_in_month', v_dim, 'factor', round(v_days::numeric / v_dim, 4)),
    'total', v_total, 'paid', c.paid, 'difference', c.paid - v_total);
end $$;
revoke execute on function public.perf_manager_card_json(bigint, text) from public, anon, authenticated;

-- ------------------------------------------------------------------ the month's cards
--   p_month  any day of the month; null: the current month, Tashkent time.
-- → { month, this_month, month_over (false: the month is still running, the figures are so far),
--     people[]: {person_id, name}     every active person, for "Add a card"
--     stores[]: {store_id, name}      the active stores
--     cards[]: perf_manager_card_json, by the person's name }
create or replace function public.perf_managers(p_actor text, p_month date default null) returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare
  v_today date := (now() at time zone 'Asia/Tashkent')::date;
  v_this  date := date_trunc('month', (now() at time zone 'Asia/Tashkent'))::date;
  v_month date := coalesce(date_trunc('month', p_month)::date, v_this);
begin
  perform perf_manager_gate(p_actor);
  return jsonb_build_object('month', v_month, 'this_month', v_this, 'month_over', v_today >= (v_month + interval '1 month')::date,
    'people', coalesce((select jsonb_agg(jsonb_build_object('person_id', u.id, 'name', u.name) order by lower(u.name), u.id)
                          from board_users u where u.active), '[]'::jsonb),
    'stores', coalesce((select jsonb_agg(jsonb_build_object('store_id', s.store_id, 'name', s.name) order by s.store_id)
                          from ops_stores s where s.active), '[]'::jsonb),
    'cards', coalesce((select jsonb_agg(perf_manager_card_json(c.card_id, p_actor) order by lower(u.name), c.card_id)
                         from perf_manager_cards c join board_users u on u.id = c.person_id where c.month = v_month), '[]'::jsonb));
end $$;
revoke execute on function public.perf_managers(text, date) from public, anon, authenticated;

-- ------------------------------------------------------------------ save one card
-- p: { month, person_id, card_id?, currency?, start_date?, end_date?, stores?, note?, paid?,
--      lines: [{kind, label?, label_ru?, config}] }
-- The card and its lines are replaced whole by what is sent.
--   * card_id left out: a new card; refused when the person already has one that month, and for a person who is
--     switched off. card_id sent: it must be that person's card of that month (else the page is out of date).
--   * Dates lie inside the month; the first day counted is not after the last.
--   * At most 8 lines. Each kind's own fields are checked (see the top of the file); anything else in config is
--     dropped. Bands: 1 to 6, "from" above 0 and rising, "pays" a whole amount that never goes down.
--   * The currency, the note and a line's names are text (or left out): a list or an object there is refused.
--   * Two saves of a new card for one person and month at the same moment: the second waits and is told the person
--     already has a card.
-- → the month, as perf_managers gives it.
create or replace function public.perf_save_manager_card(p jsonb, p_actor text) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_me uuid := perf_manager_gate(p_actor);
  v_month date; v_end date; v_person uuid; u board_users%rowtype; cur perf_manager_cards%rowtype; v_has boolean;
  v_card bigint; v_given bigint; v_currency text; v_start date; v_stop date; v_stores smallint[]; v_note text; v_paid numeric;
  ln jsonb; cfg jsonb; v_kind text; v_label text; v_label_ru text; v_clean jsonb; v_pos int := 0; v_rows jsonb := '[]'::jsonb;
  b jsonb; v_prev numeric; v_from numeric; v_pays numeric; v_top numeric; v_bands jsonb; d1 date; d2 date; v_count text;
  v_amount numeric; v_num numeric; v_old jsonb; v_what text;
begin
  if p is null or jsonb_typeof(p) <> 'object' then raise exception 'The card must be an object.'; end if;
  v_month := perf_manager_date(p->'month', 'The month');
  if v_month is null then raise exception 'Say which month the card is for.'; end if;
  v_month := date_trunc('month', v_month)::date;
  v_end := (v_month + interval '1 month')::date - 1;
  if coalesce(p->>'person_id', '') !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then raise exception 'Choose the person the card is for.'; end if;
  v_person := (p->>'person_id')::uuid;
  select * into u from board_users where id = v_person;
  if not found then raise exception 'That person was not found.'; end if;

  if jsonb_typeof(p->'currency') not in ('string', 'null') or jsonb_typeof(p->'note') not in ('string', 'null') then raise exception 'The currency and the note must be text.'; end if;
  -- one save at a time per person and month, so two new cards sent together do not both pass the check below
  perform pg_advisory_xact_lock(hashtextextended('perf_manager_card ' || v_person::text || ' ' || v_month::text, 0));
  select * into cur from perf_manager_cards where person_id = v_person and month = v_month for update;
  v_has := found;
  v_given := perf_manager_num(p->'card_id', 'The card reference', 0, 9000000000000000);
  if v_given is not null then
    if not v_has or cur.card_id <> v_given then raise exception 'This card has changed since the page was opened. Open the month again.'; end if;
  else
    if v_has then raise exception 'This person already has a card for this month.'; end if;
    if not u.active then raise exception 'That person is switched off.'; end if;
  end if;

  v_currency := coalesce(nullif(btrim(coalesce(p->>'currency', '')), ''), 'USD');
  if length(v_currency) > 8 then raise exception 'The currency is too long.'; end if;
  v_start := perf_manager_date(p->'start_date', 'The first day counted');
  v_stop := perf_manager_date(p->'end_date', 'The last day counted');
  if v_start < v_month or v_start > v_end or v_stop < v_month or v_stop > v_end then raise exception 'The days counted must be inside the month.'; end if;
  if v_start > v_stop then raise exception 'The first day counted cannot be after the last.'; end if;
  if p->'stores' is null or jsonb_typeof(p->'stores') = 'null' then
    v_stores := '{1}';
  else
    if jsonb_typeof(p->'stores') <> 'array' or jsonb_array_length(p->'stores') = 0 or jsonb_array_length(p->'stores') > 20 then raise exception 'Choose at least one store.'; end if;
    select array_agg(distinct perf_manager_num(e, 'A store', 0, 32000)::smallint) into v_stores from jsonb_array_elements(p->'stores') e;
    if exists (select 1 from unnest(v_stores) x where x is null or not exists (select 1 from ops_stores s where s.store_id = x)) then raise exception 'That store was not found.'; end if;
  end if;
  v_note := nullif(btrim(coalesce(p->>'note', '')), '');
  if length(v_note) > 500 then raise exception 'The note can be at most 500 characters.'; end if;
  v_paid := perf_manager_num(p->'paid', 'The paid amount');

  if p->'lines' is null or jsonb_typeof(p->'lines') <> 'array' then raise exception 'The lines must be a list.'; end if;
  if jsonb_array_length(p->'lines') > 8 then raise exception 'A card can have at most 8 lines.'; end if;
  for ln in select * from jsonb_array_elements(p->'lines') loop
    v_pos := v_pos + 1;
    if jsonb_typeof(ln) <> 'object' then raise exception 'Line %: it must be an object.', v_pos; end if;
    v_kind := ln->>'kind';
    if v_kind is null or v_kind not in ('sellout', 'discount', 'kpi') then raise exception 'Line %: choose what kind of line it is.', v_pos; end if;
    v_what := 'Line ' || v_pos || ': ';
    if jsonb_typeof(ln->'label') not in ('string', 'null') or jsonb_typeof(ln->'label_ru') not in ('string', 'null') then raise exception 'Line %: the name must be text.', v_pos; end if;
    v_label := nullif(btrim(coalesce(ln->>'label', '')), '');
    v_label_ru := nullif(btrim(coalesce(ln->>'label_ru', '')), '');
    if length(v_label) > 80 or length(v_label_ru) > 80 then raise exception 'Line %: the name can be at most 80 characters.', v_pos; end if;
    cfg := ln->'config';
    if cfg is null or jsonb_typeof(cfg) <> 'object' then raise exception 'Line %: its settings are missing.', v_pos; end if;

    if v_kind = 'sellout' then
      if jsonb_typeof(cfg->'bands') is distinct from 'array' or jsonb_array_length(cfg->'bands') = 0 then raise exception 'Line %: add at least one band.', v_pos; end if;
      if jsonb_array_length(cfg->'bands') > 6 then raise exception 'Line %: at most 6 bands.', v_pos; end if;
      v_prev := null; v_top := 0; v_bands := '[]'::jsonb;
      for b in select * from jsonb_array_elements(cfg->'bands') loop
        if jsonb_typeof(b) <> 'object' then raise exception 'Line %: a band must be an object.', v_pos; end if;
        v_from := perf_manager_num(b->'from', v_what || 'a band''s share of the target', 4, 10);
        v_pays := perf_manager_num(b->'pays', v_what || 'what a band pays');
        if v_from is null or v_from <= 0 then raise exception 'Line %: each band starts above 0%% of the target.', v_pos; end if;
        if v_pays is null then raise exception 'Line %: say what each band pays.', v_pos; end if;
        if v_prev is not null and v_from <= v_prev then raise exception 'Line %: the bands must go up, each starting higher than the one before.', v_pos; end if;
        if v_pays < v_top then raise exception 'Line %: a band cannot pay less than the band under it.', v_pos; end if;
        v_prev := v_from; v_top := greatest(v_top, v_pays);
        v_bands := v_bands || jsonb_build_array(jsonb_build_object('from', v_from, 'pays', v_pays));
      end loop;
      v_clean := jsonb_build_object('amount', v_top, 'bands', v_bands);
    else
      v_amount := perf_manager_num(cfg->'amount', v_what || 'the amount');
      if v_amount is null then raise exception 'Line %: say what the line pays.', v_pos; end if;
      if v_kind = 'discount' then
        v_num := perf_manager_num(cfg->'max_pct', v_what || 'the highest discount', 2, 100);
        if v_num is null then raise exception 'Line %: say the highest discount that still pays.', v_pos; end if;
        v_clean := jsonb_build_object('amount', v_amount, 'max_pct', v_num);
      else
        if v_label is null then raise exception 'Line %: give the KPI a name.', v_pos; end if;
        v_count := cfg->>'count';
        if v_count is null or v_count not in ('recaptured', 'new', 'manual') then raise exception 'Line %: choose how the KPI is counted.', v_pos; end if;
        v_num := perf_manager_num(cfg->'target', v_what || 'the target', 0, 1000000);
        if v_num is null or v_num < 1 then raise exception 'Line %: the target must be 1 or more.', v_pos; end if;
        d1 := perf_manager_date(cfg->'from', v_what || 'the first day');
        d2 := perf_manager_date(cfg->'to', v_what || 'the last day');
        if d1 < v_month or d1 > v_end or d2 < v_month or d2 > v_end then raise exception 'Line %: the dates must be inside the month.', v_pos; end if;
        if d1 > d2 then raise exception 'Line %: the first day cannot be after the last.', v_pos; end if;
        v_clean := jsonb_build_object('amount', v_amount, 'target', v_num, 'count', v_count, 'from', d1, 'to', d2,
                     'actual_manual', case when v_count = 'manual' then perf_manager_num(cfg->'actual_manual', v_what || 'the count typed by hand', 0, 1000000) end);
      end if;
    end if;
    v_rows := v_rows || jsonb_build_array(jsonb_build_object('pos', v_pos, 'kind', v_kind, 'label', v_label, 'label_ru', v_label_ru, 'config', v_clean));
  end loop;

  if v_has then
    v_card := cur.card_id;
    v_old := perf_manager_card_stored(v_card, p_actor);
    update perf_manager_cards set currency = v_currency, start_date = v_start, end_date = v_stop, stores = v_stores, note = v_note,
           paid = v_paid, updated_by = p_actor, updated_at = now() where card_id = v_card;
    delete from perf_manager_lines where card_id = v_card;
  else
    insert into perf_manager_cards(person_id, month, currency, start_date, end_date, stores, note, paid, updated_by)
      values (v_person, v_month, v_currency, v_start, v_stop, v_stores, v_note, v_paid, p_actor) returning card_id into v_card;
  end if;
  insert into perf_manager_lines(card_id, pos, kind, label, label_ru, config)
    select v_card, (r->>'pos')::smallint, r->>'kind', r->>'label', r->>'label_ru', r->'config' from jsonb_array_elements(v_rows) r;
  insert into perf_input_log(actor, what, ref, old, new)
    values (p_actor, 'manager_card', v_month::text || ' ' || u.name, v_old, perf_manager_card_stored(v_card, p_actor));
  return perf_managers(p_actor, v_month);
end $$;
revoke execute on function public.perf_save_manager_card(jsonb, text) from public, anon, authenticated;

-- ------------------------------------------------------------------ delete one card
-- → the month it was in, as perf_managers gives it.
create or replace function public.perf_delete_manager_card(p_card bigint, p_actor text) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare v_me uuid := perf_manager_gate(p_actor); c perf_manager_cards%rowtype; v_old jsonb;
begin
  select * into c from perf_manager_cards where card_id = p_card for update;
  if not found then raise exception 'That card was not found. Open the month again.'; end if;
  v_old := perf_manager_card_stored(p_card, p_actor);
  delete from perf_manager_cards where card_id = p_card;
  insert into perf_input_log(actor, what, ref, old, new)
    values (p_actor, 'manager_card_delete', c.month::text || ' ' || coalesce((select u.name from board_users u where u.id = c.person_id), ''), v_old, null);
  return perf_managers(p_actor, c.month);
end $$;
revoke execute on function public.perf_delete_manager_card(bigint, text) from public, anon, authenticated;

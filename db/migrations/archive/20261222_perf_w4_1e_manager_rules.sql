-- Performance, wave 4, slice 1b (task 4.1b): the managers' scorecards are built from a fixed list of KPI rules, with
-- one bonus per card and a weight per line.
-- Needs 20261221_perf_w4_1c_managers.sql (perf_manager_cards, perf_manager_lines and the functions rewritten here).
-- Like every migration here, this file has no "begin" and "commit" of its own. In the Supabase SQL Editor run it in
-- one go as:  begin;  <this whole file>  commit;  then  notify pgrst, 'reload schema';  (no function is new; the
-- reload is only a precaution).
set local lock_timeout = '5s';

-- What this changes:
--   * A card gets one Bonus (perf_manager_cards.bonus, a whole amount in the card's currency, zero or more): what the
--     card pays when every line is met. It is required when the card has lines. A card with no lines is still allowed
--     (a manager whose KPIs are not agreed yet). Currency, the days counted, the stores, the note and "Paid" stay.
--   * A line is one rule of a fixed list and carries a weight (perf_manager_lines.weight_pct: above 0, up to 100, two
--     decimals): the share of the bonus it carries. The weights of a card's lines add up to exactly 100.
--     The free-form kinds of 1c (sellout with bands and amounts, kpi with an amount) are gone. Five rules:
--       store_target  config {steps: [{from_pct, pays_pct}, …]}, 1 to 3 steps. Net retail sales against the stores'
--                     plan, both for the WHOLE month, on the retail basis (as 1c's sell-out line): sum of net sales ÷
--                     sum of plans over the card's stores that have a plan that month. from_pct: % of the plan (above
--                     0, two decimals, each step higher than the one before); pays_pct: % of the line's share (above
--                     0, up to 100, two decimals, never lower than the step under it). The highest step whose
--                     from_pct ÷ 100 is at or under the attainment (compared as computed, not rounded) pays its
--                     pays_pct of the line's share; under the lowest step nothing; no plan: 'no_target', nothing.
--       discount      config {max_pct}. The month's retail discount, as 1c: two decimals of a per cent, rounded as
--                     perf_period rounds it; at or under max_pct the line pays its whole share.
--       recaptured    config {target, from?, to?}. DISTINCT clients with a retail ticket the tool marks 'recaptured'
--       new_clients   / 'new' (perf_tickets.lifecycle), sold from "from" to "to" (inside the month; empty: the whole
--                     month), as 1c's kpi line counts them. Count at or over the target: the whole share.
--       manual        config {target, actual_manual}. The administrator types the result; until then 'pending', nothing.
--                     A manual line must have a name (label); the other rules show their own name when it is empty.
--     Anything else in config is dropped on save.
--   * Money: share = bonus × weight_pct ÷ 100; payout = share × pays_pct ÷ 100 (store_target, step reached) or share
--     (other rules, met) or 0; each payout rounded to whole units; subtotal = their sum; total = round(subtotal ×
--     days counted ÷ days in the month). max_total = round(bonus × days counted ÷ days in the month): the card when
--     every line is met.
--   * perf_save_manager_card, perf_manager_card_json and perf_manager_card_stored are rewritten with the same
--     arguments, the same gate (perf_manager_gate), lock, log (perf_input_log) and refusals in the same style.
--     perf_managers and perf_delete_manager_card are not changed.
-- Before it changes the kinds, the file stops if a line of the old model is stored (none is in production: checked
-- 14 Dec 2026), so nothing typed the old way is lost or misread. Safe to run twice. Everything stays closed to anon,
-- authenticated and PUBLIC.

-- ------------------------------------------------------------------ the columns and the kinds
alter table public.perf_manager_cards add column if not exists bonus numeric(16,0) check (bonus >= 0);
alter table public.perf_manager_lines add column if not exists weight_pct numeric(5,2) check (weight_pct > 0 and weight_pct <= 100);
do $$
begin
  if exists (select 1 from public.perf_manager_lines where weight_pct is null or kind not in ('store_target', 'discount', 'recaptured', 'new_clients', 'manual')) then
    raise exception 'perf_w4_1e: a manager''s card still has lines of the old kind. Convert or delete those cards by hand first.';
  end if;
end $$;
alter table public.perf_manager_lines alter column weight_pct set not null;
alter table public.perf_manager_lines drop constraint if exists perf_manager_lines_kind_check;
alter table public.perf_manager_lines add constraint perf_manager_lines_kind_check
  check (kind in ('store_target', 'discount', 'recaptured', 'new_clients', 'manual'));
comment on column public.perf_manager_cards.bonus is 'The full amount the card pays when every line is met, in the card''s currency. Required when the card has lines.';
comment on column public.perf_manager_lines.weight_pct is 'The share of the card''s bonus this line carries, in %. A card''s lines add up to 100.';
comment on table public.perf_manager_lines is 'Performance: the lines of a manager''s scorecard. kind store_target | discount | recaptured | new_clients | manual; config as described in 20261222_perf_w4_1e_manager_rules.sql.';

-- ------------------------------------------------------------------ a card as it is stored
-- What was typed, nothing computed: for the log.
create or replace function public.perf_manager_card_stored(p_card bigint, p_actor text) returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare j jsonb;
begin
  perform perf_manager_gate(p_actor);
  select jsonb_build_object('card_id', c.card_id, 'person_id', c.person_id, 'month', c.month, 'currency', c.currency,
           'start_date', c.start_date, 'end_date', c.end_date, 'stores', to_jsonb(c.stores), 'note', c.note, 'bonus', c.bonus, 'paid', c.paid,
           'lines', coalesce((select jsonb_agg(jsonb_build_object('kind', l.kind, 'label', l.label, 'label_ru', l.label_ru,
                                                'weight_pct', l.weight_pct, 'config', l.config) order by l.pos)
                                from perf_manager_lines l where l.card_id = c.card_id), '[]'::jsonb))
    into j from perf_manager_cards c where c.card_id = p_card;
  return j;
end $$;
revoke execute on function public.perf_manager_card_stored(bigint, text) from public, anon, authenticated;

-- ------------------------------------------------------------------ a card, computed
-- → { card_id, person_id, name, month, currency, start_date, end_date, stores[], note, bonus, updated_by, updated_at,
--     placeholder (no lines: "KPIs not yet confirmed"; then lines: []),
--     lines[]: { pos, kind, label, label_ru, weight_pct, config, share (bonus × weight ÷ 100, whole units), actual,
--                target, attainment, result, payout }
--        store_target  actual = net retail sales, target = the plans, attainment = actual ÷ target (a ratio, four
--                      decimals, cut, never rounded up to a step), result 'step' (step: {n, from_pct, pays_pct}, the
--                      step reached) | 'not' (under the lowest step) | 'no_target' (no store of the card has a plan),
--                      stores_counted[]
--        discount      actual = the discount in % (two decimals), target = max_pct, result 'met' | 'not' | 'no_data'
--        recaptured,   actual = the count of clients, target, attainment, result 'met' | 'not', from, to (the dates
--        new_clients   counted)
--        manual        actual = the typed result, target, attainment, result 'met' | 'not' | 'pending' (not typed yet)
--     subtotal (sum of the payouts), proration {from, to, days, days_in_month, factor}, total, max_total (the bonus
--     prorated: the card when every line is met), paid, difference (paid − total; null until "Paid" is typed) }
create or replace function public.perf_manager_card_json(p_card bigint, p_actor text) returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare
  c perf_manager_cards%rowtype; l perf_manager_lines%rowtype; s smallint;
  v_to date; v_dim int; v_from date; v_until date; v_days int;
  v_net numeric := 0; v_gross numeric := 0; v_plan numeric := 0; v_plan_net numeric := 0; v_counted jsonb := '[]'::jsonb;
  v_life jsonb := '[]'::jsonb; f record; v_p numeric;
  v_lines jsonb := '[]'::jsonb; v_line jsonb; v_sub numeric := 0; v_total numeric;
  v_att numeric; v_step jsonb; v_disc numeric; v_cnt numeric; v_share numeric; v_pay numeric; v_res text; d1 date; d2 date;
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
    v_share := c.bonus * l.weight_pct / 100;
    v_line := jsonb_build_object('pos', l.pos, 'kind', l.kind, 'label', l.label, 'label_ru', l.label_ru, 'weight_pct', l.weight_pct,
                'config', l.config, 'share', round(v_share));
    v_pay := 0;
    if l.kind = 'store_target' then
      v_att := case when v_plan > 0 then v_plan_net / v_plan end;
      v_step := null;
      if v_att is not null then
        select jsonb_build_object('n', st.n, 'from_pct', (st.s->>'from_pct')::numeric, 'pays_pct', (st.s->>'pays_pct')::numeric) into v_step
          from jsonb_array_elements(l.config->'steps') with ordinality st(s, n)
         where (st.s->>'from_pct')::numeric / 100 <= v_att order by (st.s->>'from_pct')::numeric desc limit 1;
      end if;
      v_res := case when v_att is null then 'no_target' when v_step is null then 'not' else 'step' end;
      if v_step is not null then v_pay := v_share * (v_step->>'pays_pct')::numeric / 100; end if;
      v_line := v_line || jsonb_build_object('actual', case when v_plan > 0 then v_plan_net else v_net end, 'target', nullif(v_plan, 0),
                  'attainment', trunc(v_att, 4), 'result', v_res, 'step', v_step, 'stores_counted', v_counted);
    elsif l.kind = 'discount' then
      v_disc := case when v_gross > 0 then round((v_gross - v_net) / v_gross, 4) * 100 end;
      v_res := case when v_disc is null then 'no_data' when v_disc <= (l.config->>'max_pct')::numeric then 'met' else 'not' end;
      if v_res = 'met' then v_pay := v_share; end if;
      v_line := v_line || jsonb_build_object('actual', v_disc, 'target', (l.config->>'max_pct')::numeric, 'attainment', null, 'result', v_res);
    elsif l.kind in ('recaptured', 'new_clients') then
      d1 := greatest(coalesce((l.config->>'from')::date, c.month), c.month);
      d2 := least(coalesce((l.config->>'to')::date, v_to - 1), v_to - 1);
      select count(distinct e->>'c') into v_cnt from jsonb_array_elements(v_life) e
       where e->>'k' = case l.kind when 'recaptured' then 'recaptured' else 'new' end and (e->>'d')::date between d1 and d2;
      v_res := case when v_cnt >= (l.config->>'target')::numeric then 'met' else 'not' end;
      if v_res = 'met' then v_pay := v_share; end if;
      v_line := v_line || jsonb_build_object('actual', v_cnt, 'target', (l.config->>'target')::numeric,
                  'attainment', round(v_cnt / (l.config->>'target')::numeric, 4), 'result', v_res, 'from', d1, 'to', d2);
    else
      v_cnt := (l.config->>'actual_manual')::numeric;
      v_res := case when v_cnt is null then 'pending' when v_cnt >= (l.config->>'target')::numeric then 'met' else 'not' end;
      if v_res = 'met' then v_pay := v_share; end if;
      v_line := v_line || jsonb_build_object('actual', v_cnt, 'target', (l.config->>'target')::numeric,
                  'attainment', case when v_cnt is not null then round(v_cnt / (l.config->>'target')::numeric, 4) end, 'result', v_res);
    end if;
    v_pay := coalesce(round(v_pay), 0);
    v_sub := v_sub + v_pay;
    v_lines := v_lines || jsonb_build_array(v_line || jsonb_build_object('payout', v_pay));
  end loop;

  v_total := round(v_sub * v_days / v_dim);
  return jsonb_build_object('card_id', c.card_id, 'person_id', c.person_id,
    'name', (select u.name from board_users u where u.id = c.person_id),
    'month', c.month, 'currency', c.currency, 'start_date', c.start_date, 'end_date', c.end_date, 'stores', to_jsonb(c.stores),
    'note', c.note, 'bonus', c.bonus, 'updated_by', c.updated_by, 'updated_at', c.updated_at,
    'placeholder', jsonb_array_length(v_lines) = 0, 'lines', v_lines, 'subtotal', v_sub,
    'proration', jsonb_build_object('from', v_from, 'to', v_until, 'days', v_days, 'days_in_month', v_dim, 'factor', round(v_days::numeric / v_dim, 4)),
    'total', v_total, 'max_total', round(c.bonus * v_days / v_dim), 'paid', c.paid, 'difference', c.paid - v_total);
end $$;
revoke execute on function public.perf_manager_card_json(bigint, text) from public, anon, authenticated;

-- ------------------------------------------------------------------ save one card
-- p: { month, person_id, card_id?, currency?, start_date?, end_date?, stores?, note?, bonus?, paid?,
--      lines: [{kind, label?, label_ru?, weight_pct, config}] }
-- The card and its lines are replaced whole by what is sent.
--   * card_id left out: a new card; refused when the person already has one that month, and for a person who is
--     switched off. card_id sent: it must be that person's card of that month (else the page is out of date).
--   * Dates lie inside the month; the first day counted is not after the last.
--   * At most 8 lines. Each rule's own fields are checked (see the top of the file); anything else in config is
--     dropped. Each line has a weight; with lines, the weights add up to exactly 100 and the bonus is typed.
--   * The currency, the note and a line's names are text (or left out): a list or an object there is refused.
--   * Two saves of a new card for one person and month at the same moment: the second waits and is told the person
--     already has a card.
-- → the month, as perf_managers gives it.
create or replace function public.perf_save_manager_card(p jsonb, p_actor text) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_me uuid := perf_manager_gate(p_actor);
  v_month date; v_end date; v_person uuid; u board_users%rowtype; cur perf_manager_cards%rowtype; v_has boolean;
  v_card bigint; v_given bigint; v_currency text; v_start date; v_stop date; v_stores smallint[]; v_note text; v_paid numeric; v_bonus numeric;
  ln jsonb; cfg jsonb; v_kind text; v_label text; v_label_ru text; v_clean jsonb; v_pos int := 0; v_rows jsonb := '[]'::jsonb;
  b jsonb; v_prev numeric; v_from numeric; v_pays numeric; v_top numeric; v_steps jsonb; d1 date; d2 date;
  v_num numeric; v_weight numeric; v_sum numeric := 0; v_old jsonb; v_what text;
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
  v_bonus := perf_manager_num(p->'bonus', 'The bonus');
  v_paid := perf_manager_num(p->'paid', 'The paid amount');

  if p->'lines' is null or jsonb_typeof(p->'lines') <> 'array' then raise exception 'The lines must be a list.'; end if;
  if jsonb_array_length(p->'lines') > 8 then raise exception 'A card can have at most 8 lines.'; end if;
  for ln in select * from jsonb_array_elements(p->'lines') loop
    v_pos := v_pos + 1;
    if jsonb_typeof(ln) <> 'object' then raise exception 'Line %: it must be an object.', v_pos; end if;
    v_kind := ln->>'kind';
    if v_kind is null or v_kind not in ('store_target', 'discount', 'recaptured', 'new_clients', 'manual') then raise exception 'Line %: choose a rule.', v_pos; end if;
    v_what := 'Line ' || v_pos || ': ';
    if jsonb_typeof(ln->'label') not in ('string', 'null') or jsonb_typeof(ln->'label_ru') not in ('string', 'null') then raise exception 'Line %: the name must be text.', v_pos; end if;
    v_label := nullif(btrim(coalesce(ln->>'label', '')), '');
    v_label_ru := nullif(btrim(coalesce(ln->>'label_ru', '')), '');
    if length(v_label) > 80 or length(v_label_ru) > 80 then raise exception 'Line %: the name can be at most 80 characters.', v_pos; end if;
    v_weight := perf_manager_num(ln->'weight_pct', v_what || 'the weight', 2, 100);
    if v_weight is null or v_weight = 0 then raise exception 'Line %: give the line a weight above 0%%.', v_pos; end if;
    v_sum := v_sum + v_weight;
    cfg := ln->'config';
    if cfg is null or jsonb_typeof(cfg) <> 'object' then raise exception 'Line %: its settings are missing.', v_pos; end if;

    if v_kind = 'store_target' then
      if jsonb_typeof(cfg->'steps') is distinct from 'array' or jsonb_array_length(cfg->'steps') = 0 then raise exception 'Line %: add at least one step.', v_pos; end if;
      if jsonb_array_length(cfg->'steps') > 3 then raise exception 'Line %: at most 3 steps.', v_pos; end if;
      v_prev := null; v_top := 0; v_steps := '[]'::jsonb;
      for b in select * from jsonb_array_elements(cfg->'steps') loop
        if jsonb_typeof(b) <> 'object' then raise exception 'Line %: a step must be an object.', v_pos; end if;
        v_from := perf_manager_num(b->'from_pct', v_what || 'a step''s % of the plan', 2, 1000);
        v_pays := perf_manager_num(b->'pays_pct', v_what || 'what a step pays', 2, 100);
        if v_from is null or v_from = 0 then raise exception 'Line %: each step starts above 0%% of the plan.', v_pos; end if;
        if v_pays is null or v_pays = 0 then raise exception 'Line %: each step pays above 0%% of the line.', v_pos; end if;
        if v_prev is not null and v_from <= v_prev then raise exception 'Line %: the steps must go up, each starting higher than the one before.', v_pos; end if;
        if v_pays < v_top then raise exception 'Line %: a step cannot pay less than the step under it.', v_pos; end if;
        v_prev := v_from; v_top := v_pays;
        v_steps := v_steps || jsonb_build_array(jsonb_build_object('from_pct', v_from, 'pays_pct', v_pays));
      end loop;
      v_clean := jsonb_build_object('steps', v_steps);
    elsif v_kind = 'discount' then
      v_num := perf_manager_num(cfg->'max_pct', v_what || 'the highest discount', 2, 100);
      if v_num is null then raise exception 'Line %: say the highest discount that still pays.', v_pos; end if;
      v_clean := jsonb_build_object('max_pct', v_num);
    else
      v_num := perf_manager_num(cfg->'target', v_what || 'the target', 0, 1000000);
      if v_num is null or v_num < 1 then raise exception 'Line %: the target must be 1 or more.', v_pos; end if;
      if v_kind = 'manual' then
        if v_label is null then raise exception 'Line %: give the manual KPI a name.', v_pos; end if;
        v_clean := jsonb_build_object('target', v_num, 'actual_manual', perf_manager_num(cfg->'actual_manual', v_what || 'the result typed', 0, 1000000));
      else
        d1 := perf_manager_date(cfg->'from', v_what || 'the first day');
        d2 := perf_manager_date(cfg->'to', v_what || 'the last day');
        if d1 < v_month or d1 > v_end or d2 < v_month or d2 > v_end then raise exception 'Line %: the dates must be inside the month.', v_pos; end if;
        if d1 > d2 then raise exception 'Line %: the first day cannot be after the last.', v_pos; end if;
        v_clean := jsonb_build_object('target', v_num, 'from', d1, 'to', d2);
      end if;
    end if;
    v_rows := v_rows || jsonb_build_array(jsonb_build_object('pos', v_pos, 'kind', v_kind, 'label', v_label, 'label_ru', v_label_ru,
                                                             'weight_pct', v_weight, 'config', v_clean));
  end loop;
  if v_pos > 0 then
    if v_sum <> 100 then raise exception 'The weights must add up to 100%%. Now they add up to %.', trim_scale(v_sum) || '%'; end if;
    if v_bonus is null then raise exception 'Type the bonus: the full amount if every KPI is met.'; end if;
  end if;

  if v_has then
    v_card := cur.card_id;
    v_old := perf_manager_card_stored(v_card, p_actor);
    update perf_manager_cards set currency = v_currency, start_date = v_start, end_date = v_stop, stores = v_stores, note = v_note,
           bonus = v_bonus, paid = v_paid, updated_by = p_actor, updated_at = now() where card_id = v_card;
    delete from perf_manager_lines where card_id = v_card;
  else
    insert into perf_manager_cards(person_id, month, currency, start_date, end_date, stores, note, bonus, paid, updated_by)
      values (v_person, v_month, v_currency, v_start, v_stop, v_stores, v_note, v_bonus, v_paid, p_actor) returning card_id into v_card;
  end if;
  insert into perf_manager_lines(card_id, pos, kind, label, label_ru, weight_pct, config)
    select v_card, (r->>'pos')::smallint, r->>'kind', r->>'label', r->>'label_ru', (r->>'weight_pct')::numeric, r->'config' from jsonb_array_elements(v_rows) r;
  insert into perf_input_log(actor, what, ref, old, new)
    values (p_actor, 'manager_card', v_month::text || ' ' || u.name, v_old, perf_manager_card_stored(v_card, p_actor));
  return perf_managers(p_actor, v_month);
end $$;
revoke execute on function public.perf_save_manager_card(jsonb, text) from public, anon, authenticated;

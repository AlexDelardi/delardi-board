-- Rollback of 20261222_perf_w4_1e_manager_rules: the managers' scorecards go back to the line kinds of
-- 20261221_perf_w4_1c_managers (sellout, discount, kpi, each with its own amounts). One transaction.
-- The lines of the five rules (store_target, discount, recaptured, new_clients, manual) cannot be read the 1c way: a
-- line there carries its own amount, a 1e line only a weight of the card's bonus. So this file DELETES every line of
-- every card, after writing each card that had lines to perf_input_log (what 'manager_card_rollback', the card as
-- stored before, new empty), so what was typed can be read back and typed again by hand. The cards themselves stay,
-- with no lines ("KPIs not yet confirmed"). Then it drops perf_manager_cards.bonus and perf_manager_lines.weight_pct,
-- puts back the 1c kind check and the three functions exactly as 1c wrote them.
-- Order of going back: revert the merge (pages); deploy the previous perf-api; run this file; then
-- notify pgrst, 'reload schema';
begin;
set local lock_timeout = '5s';

insert into public.perf_input_log(actor, what, ref, old, new)
select 'rollback perf_w4_1e', 'manager_card_rollback', c.month::text || ' ' || coalesce((select u.name from public.board_users u where u.id = c.person_id), ''),
       jsonb_build_object('card_id', c.card_id, 'person_id', c.person_id, 'month', c.month, 'currency', c.currency,
         'start_date', c.start_date, 'end_date', c.end_date, 'stores', to_jsonb(c.stores), 'note', c.note, 'bonus', c.bonus, 'paid', c.paid,
         'lines', (select jsonb_agg(jsonb_build_object('kind', l.kind, 'label', l.label, 'label_ru', l.label_ru, 'weight_pct', l.weight_pct, 'config', l.config) order by l.pos)
                     from public.perf_manager_lines l where l.card_id = c.card_id)),
       null
  from public.perf_manager_cards c
 where exists (select 1 from public.perf_manager_lines l where l.card_id = c.card_id);
delete from public.perf_manager_lines;

alter table public.perf_manager_lines drop constraint if exists perf_manager_lines_kind_check;
alter table public.perf_manager_lines add constraint perf_manager_lines_kind_check check (kind in ('sellout', 'discount', 'kpi'));
alter table public.perf_manager_lines drop column if exists weight_pct;
alter table public.perf_manager_cards drop column if exists bonus;
comment on table public.perf_manager_lines is 'Performance: the lines of a manager''s scorecard. kind sellout | discount | kpi; config as described in 20261221_perf_w4_1c_managers.sql.';

-- ---- the three functions as 20261221_perf_w4_1c_managers.sql wrote them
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
commit;

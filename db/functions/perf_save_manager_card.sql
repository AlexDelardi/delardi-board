-- public.perf_save_manager_card(p jsonb, p_actor text)
-- Generated from the database by db/dev/export_functions.sh. Change the function here, then make the migration
-- with db/dev/make_paste.sh — see db/functions/README.md
CREATE OR REPLACE FUNCTION public.perf_save_manager_card(p jsonb, p_actor text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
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
end $function$;
revoke execute on function public.perf_save_manager_card(jsonb, text) from public, anon, authenticated;
grant execute on function public.perf_save_manager_card(jsonb, text) to service_role;

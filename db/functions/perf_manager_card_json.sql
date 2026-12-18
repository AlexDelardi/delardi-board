-- public.perf_manager_card_json(p_card bigint, p_actor text)
-- Generated from the database by db/dev/export_functions.sh. Change the function here, then make the migration
-- with db/dev/make_paste.sh — see db/functions/README.md
CREATE OR REPLACE FUNCTION public.perf_manager_card_json(p_card bigint, p_actor text)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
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
end $function$;
revoke execute on function public.perf_manager_card_json(bigint, text) from public, anon, authenticated;
grant execute on function public.perf_manager_card_json(bigint, text) to service_role;

-- public.perf_month(p_month date, p_store smallint)
-- Generated from the database by db/dev/export_functions.sh. Change the function here, then make the migration
-- with db/dev/make_paste.sh — see db/functions/README.md
CREATE OR REPLACE FUNCTION public.perf_month(p_month date, p_store smallint DEFAULT 1)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare
  v_month date := date_trunc('month', p_month)::date;
  v_to    date := (date_trunc('month', p_month) + interval '1 month')::date;
  v_year  date := date_trunc('year', v_month)::date;
  inp perf_months%rowtype; cur jsonb; ly jsonb; v_fx numeric; v_trend jsonb;
  v_p jsonb[]; v_tickets jsonb; v_excluded jsonb;                                                            -- wave 6.5b
  v_prev date := (v_month - interval '1 month')::date; v_prev_plan numeric; v_people jsonb := perf_sellers();   -- wave 4.1
begin
  select * into inp from perf_months where store_id = p_store and month = v_month;
  select plan_uzs into v_prev_plan from perf_months where store_id = p_store and month = v_prev;                -- wave 4.1
  v_fx := perf_fx(p_store, v_month);
  -- wave 6, slice 6.5b: every period of the screen from one reading of the tickets: 1 to 13 the trend (13 is the month
  -- itself, 1 the same month last year), 14 the year to date, 15 the same months last year
  select array_agg(k.doc order by k.n) into v_p
    from perf_periods(array(select (v_month - make_interval(months => 12 - i))::date from generate_series(0, 12) i order by i) || v_year || (v_year - interval '1 year')::date,
                      array(select (v_month - make_interval(months => 11 - i))::date from generate_series(0, 12) i order by i) || v_to || (v_to - interval '1 year')::date,
                      p_store) k;
  cur := v_p[13];
  ly  := v_p[1];
  select jsonb_agg(jsonb_build_object('month', g.m, 'net', (g.p->>'net')::numeric, 'net_usd', (g.p->>'net_usd')::numeric,
           'tickets', (g.p->>'tickets')::int, 'atv', (g.p->>'atv')::numeric, 'upt', (g.p->>'upt')::numeric, 'discount_pct', (g.p->>'discount_pct')::numeric,
           'plan', pm.plan_uzs, 'visits', pm.visits,
           'conversion', case when pm.visits > 0 then round((g.p->>'tickets')::numeric / pm.visits, 4) end) order by g.m)
    into v_trend
    from (select (v_month - make_interval(months => 12 - i))::date m, v_p[i + 1] p from generate_series(0, 12) i) g
    left join perf_months pm on pm.store_id = p_store and pm.month = g.m;
  -- the month's tickets once, for the list and for what is left out
  with t as materialized (select * from perf_tickets(v_month, v_to, p_store))
  select (select jsonb_agg(jsonb_build_object('basis', x.basis, 'tickets', x.n, 'net', x.net) order by x.basis)
            from (select basis, count(*) n, sum(net) net from t where basis <> 'retail' group by basis) x),
         (select jsonb_agg(jsonb_build_object('ticket_id', t.ticket_id, 'ticket_no', t.ticket_no, 'sold_at', t.sold_at, 'source', t.source,
                   'seller', t.seller, 'client_id', t.client_id, 'client', t.client_raw, 'note', t.note, 'basis', t.basis, 'basis_by', t.basis_by,
                   'net', t.net, 'units', t.units, 'large', t.large, 'lifecycle', t.lifecycle, 'days_since', t.days_since,
                   'marked', k.ticket_id is not null,
                   'mark', case when k.ticket_id is not null then jsonb_build_object('basis', k.basis, 'seller', coalesce(acc_seller_label(k.person_id), k.seller),
                                  'client_id', k.client_id, 'note', k.note) end) order by t.sold_at, t.ticket_no)
            from t left join perf_ticket_marks k on k.ticket_id = t.ticket_id)
    into v_excluded, v_tickets;
  return jsonb_build_object(
    'month', v_month, 'store_id', p_store, 'fx', v_fx, 'large_from_uzs', 10000 * v_fx,
    'inputs', jsonb_build_object('plan_uzs', inp.plan_uzs, 'plan_tickets', inp.plan_tickets, 'plan_large_tickets', inp.plan_large_tickets,
                'plan_large_uzs', inp.plan_large_uzs, 'visits', inp.visits, 'visits_appointment', inp.visits_appointment, 'fx', inp.fx, 'note', inp.note,
                'updated_by', inp.updated_by, 'updated_at', inp.updated_at,
                -- wave 4.1: the split in its own order; a row saved the old way shows the share its typed plan amounts to
                -- wave 5, slice 5.3b: every row by its person (the months saved the old way are linked since 5.3b1), shown
                -- under the person's label (name); seller is the name stored with the row
                'sellers', coalesce((select jsonb_agg(jsonb_build_object('seller', m.seller, 'plan_uzs', m.plan_uzs, 'commission', m.commission,
                                              'programme_counts', m.programme_counts, 'paid_uzs', m.paid_uzs,
                                              'person_id', m.person_id, 'eligible', m.eligible, 'share_derived', m.share_pct is null,
                                              'share_pct', coalesce(m.share_pct, case when inp.plan_uzs > 0 and m.plan_uzs is not null then round(m.plan_uzs / inp.plan_uzs * 100, 2) end),
                                              'name', coalesce(acc_seller_label(m.person_id), m.seller))
                                              order by m.pos nulls last, m.seller)
                                       from perf_seller_months m where m.store_id = p_store and m.month = v_month), '[]'::jsonb),
                'people', v_people,
                'prev_sellers', coalesce((select jsonb_agg(jsonb_build_object('seller', m.seller, 'person_id', m.person_id,
                                              'on_list', m.person_id is not null
                                                         and exists (select 1 from jsonb_array_elements(v_people) e where (e->>'person_id')::uuid = m.person_id),
                                              'commission', m.commission, 'eligible', m.eligible,
                                              'share_pct', coalesce(m.share_pct, case when v_prev_plan > 0 and m.plan_uzs is not null then round(m.plan_uzs / v_prev_plan * 100, 2) end))
                                              order by m.pos nulls last, m.seller)
                                       from perf_seller_months m
                                      where m.store_id = p_store and m.month = v_prev), '[]'::jsonb)),
    'cur', cur, 'ly', ly,
    'ytd', v_p[14],
    'ytd_ly', v_p[15],
    'plan', case when inp.plan_uzs > 0 then jsonb_build_object('plan', inp.plan_uzs, 'attainment', round((cur->>'net')::numeric / inp.plan_uzs, 4),
                    'gap', (cur->>'net')::numeric - inp.plan_uzs) end,
    'funnel', jsonb_build_object('visits', inp.visits, 'visits_appointment', inp.visits_appointment,
                'conversion', case when inp.visits > 0 then round((cur->>'tickets')::numeric / inp.visits, 4) end),
    'trend', v_trend,
    'bridge', jsonb_build_object(
      'ly', perf_bridge((ly->>'tickets')::numeric, (ly->'large'->>'tickets')::numeric, (ly->>'net')::numeric, (ly->'large'->>'net')::numeric,
                        (cur->>'tickets')::numeric, (cur->'large'->>'tickets')::numeric, (cur->>'net')::numeric, (cur->'large'->>'net')::numeric),
      'plan', case when inp.plan_uzs > 0 and inp.plan_tickets > 0 then
                perf_bridge(inp.plan_tickets, coalesce(inp.plan_large_tickets, 0), inp.plan_uzs, coalesce(inp.plan_large_uzs, 0),
                            (cur->>'tickets')::numeric, (cur->'large'->>'tickets')::numeric, (cur->>'net')::numeric, (cur->'large'->>'net')::numeric) end),
    'excluded', coalesce(v_excluded, '[]'::jsonb),
    'tickets', coalesce(v_tickets, '[]'::jsonb),
    'incentive', perf_incentive(v_month, p_store));
end $function$;
revoke execute on function public.perf_month(date, smallint) from public, anon, authenticated;
grant execute on function public.perf_month(date, smallint) to service_role;

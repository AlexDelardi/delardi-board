-- Rollback of 20270108_perf_w6_01_figures: the seven functions as they were, without perf_periods. Functions only: nothing
-- saved is touched. The page and the service need no change. From January 2027 on the programmes "new client" and "recaptured"
-- then count a second receipt of the client's first day, or of the day of return, again. Safe to run twice.
begin;
set local lock_timeout = '5s';
-- public.perf_tickets(p_from date, p_to date, p_store smallint)
-- Generated from the database by db/dev/export_functions.sh. Change the function here, then make the migration
-- with db/dev/make_paste.sh — see db/functions/README.md
CREATE OR REPLACE FUNCTION public.perf_tickets(p_from date, p_to date, p_store smallint DEFAULT 1)
 RETURNS TABLE(ticket_id uuid, ticket_no text, sold_at date, month date, source text, seller text, seller_id uuid, client_id text, client_raw text, note text, basis text, basis_by text, has_sale boolean, net numeric, gross numeric, units integer, large boolean, lifecycle text, days_since integer)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
  -- wave 5, slice 5.3b: whose sale it is goes by the person link: the correction's (perf_ticket_marks.person_id), else
  -- the seller rule's (perf_seller_rules.person_id), else the ticket's (ops_tickets.seller_id). seller is that person's
  -- label (the sales rep name, else the name); a name with no person (the store, a name that is no one) as stored.
  with t0 as (
    select o.ticket_id, coalesce(o.display_no, o.ticket_no) ticket_no, o.sold_at, date_trunc('month', o.sold_at)::date as month, o.source,
           o.seller as o_seller, o.seller_id as o_seller_id, nullif(btrim(k.seller), '') as k_seller, k.person_id as k_person_id,
           case when nullif(btrim(k.seller), '') is null then
             (select r.rule_id from perf_seller_rules r where o.note ilike '%' || r.pattern || '%' order by r.rule_id limit 1) end as s_rule,
           coalesce(nullif(btrim(k.client_id), ''), o.client_id) as client_id,
           -- a corrected client is shown under its own name, not the name the ticket came with
           case when nullif(btrim(k.client_id), '') is null then o.client_raw
                else (select coalesce(nullif(btrim(c.name_confirmed), ''), nullif(btrim(c.name_colibri), ''), nullif(btrim(c.name_marketing), ''))
                        from crm_clients c where c.client_id = btrim(k.client_id)) end as client_raw, o.note,
           coalesce(k.basis,
                    (select r.basis from perf_basis_rules r
                      where (r.kind = 'client' and r.pattern = coalesce(nullif(btrim(k.client_id), ''), o.client_id))
                         or (r.kind = 'note' and o.note ilike '%' || r.pattern || '%')
                      order by (r.kind = 'client') desc, r.rule_id limit 1),
                    'retail') as basis,
           case when k.basis is not null then 'mark' else 'rule' end as basis_by
      from ops_tickets o
      left join perf_ticket_marks k on k.ticket_id = o.ticket_id
     where o.store_id = p_store and o.status = 'posted' and o.source <> 'training'
  ), t1 as (
    select t0.*,
           case when t0.k_seller is not null then t0.k_person_id when sr.rule_id is not null then sr.person_id else t0.o_seller_id end as seller_id,
           case when t0.k_seller is not null then t0.k_seller when sr.rule_id is not null then sr.seller else t0.o_seller end as seller_name
      from t0 left join perf_seller_rules sr on sr.rule_id = t0.s_rule
  ), t as (
    select t1.*, coalesce(nullif(btrim(u.crm_rep_label), ''), u.name, t1.seller_name) as seller
      from t1 left join board_users u on u.id = t1.seller_id
  ), s as (
    select t.*, coalesce(l.has_sale, false) as has_sale, coalesce(l.net, 0) as net, coalesce(l.gross, 0) as gross, coalesce(l.units, 0)::int as units
      from t
      left join lateral (
        select bool_or(x.kind = 'sale') as has_sale,
               sum(case when x.kind = 'refund' then -x.net else x.net end) as net,
               sum((case when x.kind = 'refund' then -1 else 1 end) * coalesce(x.price_current, x.price_list, x.net) * coalesce(x.qty, 1)) as gross,
               sum((case when x.kind = 'refund' then -1 else 1 end) * coalesce(x.qty, 1)) as units
          from ops_ticket_lines x where x.ticket_id = t.ticket_id) l on true
  ), h as (
    -- the client's previous retail purchase on an earlier day, over all time
    select s.*, (select max(p.sold_at) from s p where p.client_id = s.client_id and p.basis = 'retail' and p.has_sale and p.sold_at < s.sold_at) as prev_at
      from s
  )
  select h.ticket_id, h.ticket_no, h.sold_at, h.month, h.source, h.seller, h.seller_id, h.client_id, h.client_raw, h.note, h.basis, h.basis_by, h.has_sale,
         h.net, h.gross, h.units,
         h.has_sale and h.net >= 10000 * perf_fx(p_store, h.month) as large,
         case when h.basis <> 'retail' or not h.has_sale then null
              when h.client_id is null then 'no_record'
              when h.prev_at is null then 'new'
              when h.sold_at - h.prev_at <= 250 then 'returning'
              else 'recaptured' end as lifecycle,
         (h.sold_at - h.prev_at)::int as days_since
    from h
   where h.sold_at >= p_from and h.sold_at < p_to;
$function$;
revoke execute on function public.perf_tickets(date, date, smallint) from public, anon, authenticated;
grant execute on function public.perf_tickets(date, date, smallint) to service_role;
-- public.perf_period(p_from date, p_to date, p_store smallint)
-- Generated from the database by db/dev/export_functions.sh. Change the function here, then make the migration
-- with db/dev/make_paste.sh — see db/functions/README.md
CREATE OR REPLACE FUNCTION public.perf_period(p_from date, p_to date, p_store smallint DEFAULT 1)
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
  with t as (select * from perf_tickets(p_from, p_to, p_store)),
       r as (select * from t where basis = 'retail'),
       a as (
         select coalesce(sum(net), 0) net, coalesce(sum(gross), 0) gross, count(*) filter (where has_sale) tickets, coalesce(sum(units), 0) units,
                coalesce(sum(net / perf_fx(p_store, month)), 0) net_usd,
                count(*) filter (where has_sale and units >= 2) multi,
                count(*) filter (where large) large_tickets, coalesce(sum(net) filter (where large), 0) large_net,
                count(distinct client_id) filter (where has_sale and client_id is not null) clients
           from r)
  select jsonb_build_object(
    'net', a.net, 'gross', a.gross, 'net_usd', round(a.net_usd, 2),
    'discount_pct', case when a.gross > 0 then round((a.gross - a.net) / a.gross, 4) end,
    'tickets', a.tickets, 'units', a.units,
    'upt', case when a.tickets > 0 then round(a.units::numeric / a.tickets, 2) end,
    'atv', case when a.tickets > 0 then round(a.net / a.tickets) end,
    'asp', case when a.units > 0 then round(a.net / a.units) end,
    'multi_item_share', case when a.tickets > 0 then round(a.multi::numeric / a.tickets, 4) end,
    'large', jsonb_build_object('tickets', a.large_tickets, 'net', a.large_net),
    'base', jsonb_build_object('tickets', a.tickets - a.large_tickets, 'net', a.net - a.large_net,
              'avg', case when a.tickets - a.large_tickets > 0 then round((a.net - a.large_net) / (a.tickets - a.large_tickets)) end),
    'clients', a.clients,
    'lifecycle', (select jsonb_object_agg(k, jsonb_build_object('tickets', (select count(*) from r where r.lifecycle = k),
                           'net', (select coalesce(sum(r.net), 0) from r where r.lifecycle = k)))
                    from unnest(array['new', 'returning', 'recaptured', 'no_record']) k),
    'excluded', jsonb_build_object('tickets', (select count(*) from t where basis <> 'retail'), 'net', (select coalesce(sum(net), 0) from t where basis <> 'retail')))
    from a;
$function$;
revoke execute on function public.perf_period(date, date, smallint) from public, anon, authenticated;
grant execute on function public.perf_period(date, date, smallint) to service_role;
-- public.perf_incentive(p_month date, p_store smallint)
-- Generated from the database by db/dev/export_functions.sh. Change the function here, then make the migration
-- with db/dev/make_paste.sh — see db/functions/README.md
CREATE OR REPLACE FUNCTION public.perf_incentive(p_month date, p_store smallint DEFAULT 1)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare
  v_month date := date_trunc('month', p_month)::date;
  v_to    date := (date_trunc('month', p_month) + interval '1 month')::date;
  sc perf_schemes%rowtype; v_rules jsonb; v_store_net numeric; v_store_plan numeric; v_store_att numeric; v_guard numeric := 1;
  v_sellers jsonb := '[]'::jsonb; s record; pr jsonb; v_auto int; v_cnt int; v_prog jsonb; v_prog_sum numeric; v_cap numeric;
  v_att numeric; v_rate numeric; v_comm numeric; v_total_comm numeric := 0; v_total_prog numeric := 0;
  v_paid_cnt int;                                                                                    -- wave 4.1
begin
  select * into sc from perf_schemes where valid_from <= v_month order by valid_from desc limit 1;
  if not found then return null; end if;
  v_rules := sc.rules;
  v_cap := nullif(v_rules->>'person_cap', '')::numeric;
  select coalesce(sum(net), 0) into v_store_net from perf_tickets(v_month, v_to, p_store) where basis = 'retail';
  select plan_uzs into v_store_plan from perf_months where store_id = p_store and month = v_month;
  v_store_att := case when v_store_plan > 0 then v_store_net / v_store_plan end;
  if jsonb_typeof(v_rules->'guardrail') = 'array' and v_store_att is not null then
    select coalesce((select (g->>'factor')::numeric from jsonb_array_elements(v_rules->'guardrail') g
                      where v_store_att >= (g->>'from')::numeric order by (g->>'from')::numeric desc limit 1), 1) into v_guard;
  end if;

  -- wave 5, slice 5.3b: one line per person (the link: perf_tickets.seller_id, perf_seller_months.person_id), whatever
  -- spelling their tickets carry; a name with no person is a line of its own. seller is the person's label.
  for s in
    select coalesce(acc_seller_label(x.pid), x.name) as seller, x.k, coalesce(t.net, 0) net, coalesce(t.tickets, 0) tickets, m.plan_uzs,
           coalesce(m.commission, true) commission, coalesce(m.programme_counts, '{}'::jsonb) overrides, m.paid_uzs,
           coalesce(m.eligible, true) eligible, m.seller is not null in_split, coalesce(m.person_id, x.pid) person_id, m.share_pct     -- wave 4.1
      from (select u.k, (min(u.pid::text))::uuid pid, min(u.name) name
              from (select coalesce(seller_id::text, seller) k, seller_id pid, seller name from perf_tickets(v_month, v_to, p_store)
                     where basis = 'retail' and seller is not null
                    union all
                    select coalesce(person_id::text, seller), person_id, seller from perf_seller_months where store_id = p_store and month = v_month) u
             group by u.k) x
      left join (select coalesce(seller_id::text, seller) k, sum(net) net, count(*) filter (where has_sale) tickets
                   from perf_tickets(v_month, v_to, p_store) where basis = 'retail' group by 1) t on t.k = x.k
      left join perf_seller_months m on m.store_id = p_store and m.month = v_month and coalesce(m.person_id::text, m.seller) = x.k
     order by coalesce(t.net, 0) desc, 1
  loop
    v_att := case when s.plan_uzs > 0 then s.net / s.plan_uzs end;
    v_rate := 0;
    if s.commission and v_att is not null and jsonb_typeof(v_rules->'bands') = 'array' then
      select coalesce((select (b->>'rate')::numeric from jsonb_array_elements(v_rules->'bands') b
                        where v_att >= (b->>'from')::numeric order by (b->>'from')::numeric desc limit 1), 0) into v_rate;
    end if;
    v_comm := round(greatest(s.net, 0) * v_rate * v_guard);
    v_prog := '[]'::jsonb; v_prog_sum := 0;
    for pr in select * from jsonb_array_elements(coalesce(v_rules->'programmes', '[]'::jsonb)) loop
      -- piece-based programmes count pieces sold less pieces returned in the month, as the sales figures do
      select case pr->'rule'->>'kind'
        when 'multi_item' then (select count(*) from perf_tickets(v_month, v_to, p_store) t
                                 where t.basis = 'retail' and coalesce(t.seller_id::text, t.seller) = s.k and t.has_sale and t.units >= 2)
        when 'lifecycle' then (select count(*) from perf_tickets(v_month, v_to, p_store) t
                                where t.basis = 'retail' and coalesce(t.seller_id::text, t.seller) = s.k and t.lifecycle = pr->'rule'->>'value')
        when 'brand' then (select greatest(coalesce(sum(coalesce(l.qty, 1) * case l.kind when 'refund' then -1 else 1 end), 0), 0) from perf_tickets(v_month, v_to, p_store) t
                             join ops_ticket_lines l on l.ticket_id = t.ticket_id and l.kind in ('sale', 'refund')
                            where t.basis = 'retail' and coalesce(t.seller_id::text, t.seller) = s.k
                              and lower(btrim(l.brand_raw)) in (select lower(btrim(b)) from jsonb_array_elements_text(pr->'rule'->'brands') b))
        when 'category' then (select greatest(coalesce(sum(coalesce(l.qty, 1) * case l.kind when 'refund' then -1 else 1 end), 0), 0) from perf_tickets(v_month, v_to, p_store) t
                                join ops_ticket_lines l on l.ticket_id = t.ticket_id and l.kind in ('sale', 'refund')
                                join cat_models m on m.model_id = l.model_id
                               where t.basis = 'retail' and coalesce(t.seller_id::text, t.seller) = s.k and m.category = pr->'rule'->>'category'
                                 and lower(btrim(coalesce(l.brand_raw, ''))) not in
                                     (select lower(btrim(b)) from jsonb_array_elements_text(coalesce(pr->'rule'->'exclude_brands', '[]'::jsonb)) b))
        else 0 end into v_auto;
      v_cnt := coalesce((s.overrides->>(pr->>'key'))::int, v_auto);
      v_paid_cnt := case when s.eligible then least(v_cnt, (pr->>'max')::int) else 0 end;               -- wave 4.1: not eligible, nothing paid
      v_prog := v_prog || jsonb_build_array(jsonb_build_object('key', pr->>'key', 'label', pr->>'label', 'label_ru', pr->>'label_ru',
                  'pays', (pr->>'pays')::numeric, 'max', (pr->>'max')::int, 'auto', v_auto, 'count', v_cnt, 'overridden', s.overrides ? (pr->>'key'),
                  'paid_count', v_paid_cnt, 'amount', v_paid_cnt * (pr->>'pays')::numeric));
      v_prog_sum := v_prog_sum + v_paid_cnt * (pr->>'pays')::numeric;
    end loop;
    v_sellers := v_sellers || jsonb_build_array(jsonb_build_object('seller', s.seller, 'net', s.net, 'tickets', s.tickets, 'plan', s.plan_uzs,
                  'attainment', round(v_att, 4), 'commission_applies', s.commission, 'rate', v_rate, 'guardrail', v_guard, 'commission', v_comm,
                  'programmes', v_prog, 'programmes_before_cap', v_prog_sum, 'programmes_total', least(v_prog_sum, coalesce(v_cap, v_prog_sum)),
                  'total', v_comm + least(v_prog_sum, coalesce(v_cap, v_prog_sum)), 'paid', s.paid_uzs)
                  || jsonb_build_object('eligible', s.eligible, 'in_split', s.in_split, 'person_id', s.person_id, 'share_pct', s.share_pct));   -- wave 4.1
    v_total_comm := v_total_comm + v_comm;
    v_total_prog := v_total_prog + least(v_prog_sum, coalesce(v_cap, v_prog_sum));
  end loop;
  return jsonb_build_object('scheme', jsonb_build_object('name', sc.name, 'valid_from', sc.valid_from, 'rules', v_rules),
    'store', jsonb_build_object('net', v_store_net, 'plan', v_store_plan, 'attainment', round(v_store_att, 4), 'guardrail', v_guard),
    'sellers', v_sellers,
    'total', jsonb_build_object('commission', v_total_comm, 'programmes', v_total_prog, 'total', v_total_comm + v_total_prog,
               'pct_of_sales', case when v_store_net > 0 then round((v_total_comm + v_total_prog) / v_store_net, 4) end,
               'paid', (select sum(paid_uzs) from perf_seller_months where store_id = p_store and month = v_month)));
end $function$;
revoke execute on function public.perf_incentive(date, smallint) from public, anon, authenticated;
grant execute on function public.perf_incentive(date, smallint) to service_role;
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
  v_ly    date := (v_month - interval '1 year')::date;
  v_year  date := date_trunc('year', v_month)::date;
  inp perf_months%rowtype; cur jsonb; ly jsonb; v_fx numeric; v_trend jsonb;
  v_prev date := (v_month - interval '1 month')::date; v_prev_plan numeric; v_people jsonb := perf_sellers();   -- wave 4.1
begin
  select * into inp from perf_months where store_id = p_store and month = v_month;
  select plan_uzs into v_prev_plan from perf_months where store_id = p_store and month = v_prev;                -- wave 4.1
  v_fx := perf_fx(p_store, v_month);
  cur := perf_period(v_month, v_to, p_store);
  ly  := perf_period(v_ly, (v_ly + interval '1 month')::date, p_store);
  select jsonb_agg(jsonb_build_object('month', g.m, 'net', (k.p->>'net')::numeric, 'net_usd', (k.p->>'net_usd')::numeric,
           'tickets', (k.p->>'tickets')::int, 'atv', (k.p->>'atv')::numeric, 'upt', (k.p->>'upt')::numeric, 'discount_pct', (k.p->>'discount_pct')::numeric,
           'plan', pm.plan_uzs, 'visits', pm.visits,
           'conversion', case when pm.visits > 0 then round((k.p->>'tickets')::numeric / pm.visits, 4) end) order by g.m)
    into v_trend
    from (select (v_month - make_interval(months => i))::date m from generate_series(0, 12) i) g
    cross join lateral (select perf_period(g.m, (g.m + interval '1 month')::date, p_store) p) k
    left join perf_months pm on pm.store_id = p_store and pm.month = g.m;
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
    'ytd', perf_period(v_year, v_to, p_store),
    'ytd_ly', perf_period((v_year - interval '1 year')::date, (v_to - interval '1 year')::date, p_store),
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
    'excluded', coalesce((select jsonb_agg(jsonb_build_object('basis', x.basis, 'tickets', x.n, 'net', x.net) order by x.basis)
                            from (select basis, count(*) n, sum(net) net from perf_tickets(v_month, v_to, p_store) where basis <> 'retail' group by basis) x), '[]'::jsonb),
    'tickets', coalesce((select jsonb_agg(jsonb_build_object('ticket_id', t.ticket_id, 'ticket_no', t.ticket_no, 'sold_at', t.sold_at, 'source', t.source,
                           'seller', t.seller, 'client_id', t.client_id, 'client', t.client_raw, 'note', t.note, 'basis', t.basis, 'basis_by', t.basis_by,
                           'net', t.net, 'units', t.units, 'large', t.large, 'lifecycle', t.lifecycle, 'days_since', t.days_since,
                           'marked', exists (select 1 from perf_ticket_marks k where k.ticket_id = t.ticket_id),
                           'mark', (select jsonb_build_object('basis', k.basis, 'seller', coalesce(acc_seller_label(k.person_id), k.seller), 'client_id', k.client_id, 'note', k.note)
                                      from perf_ticket_marks k where k.ticket_id = t.ticket_id)) order by t.sold_at, t.ticket_no)
                           from perf_tickets(v_month, v_to, p_store) t), '[]'::jsonb),
    'incentive', perf_incentive(v_month, p_store));
end $function$;
revoke execute on function public.perf_month(date, smallint) from public, anon, authenticated;
grant execute on function public.perf_month(date, smallint) to service_role;
-- public.perf_year(p_year integer, p_store smallint)
-- Generated from the database by db/dev/export_functions.sh. Change the function here, then make the migration
-- with db/dev/make_paste.sh — see db/functions/README.md
CREATE OR REPLACE FUNCTION public.perf_year(p_year integer, p_store smallint DEFAULT 1)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare
  v_from date := make_date(p_year, 1, 1);
  v_last date;      -- the last month of the year that has a ticket
  v_to   date;      -- the day after the period compared
  cur jsonb; ly jsonb; v_months jsonb; v_plan_td numeric; v_plan_full numeric;
begin
  select date_trunc('month', max(sold_at))::date into v_last from ops_tickets
   where store_id = p_store and status = 'posted' and source <> 'training' and sold_at >= v_from and sold_at < v_from + interval '1 year';
  v_to := coalesce((v_last + interval '1 month')::date, (v_from + interval '1 year')::date);
  cur := perf_period(v_from, v_to, p_store);
  ly  := perf_period((v_from - interval '1 year')::date, (v_to - interval '1 year')::date, p_store);
  select jsonb_agg(jsonb_build_object('month', g.m, 'in_period', g.m < v_to,
           'net', (k.p->>'net')::numeric, 'tickets', (k.p->>'tickets')::int, 'units', (k.p->>'units')::int, 'atv', (k.p->>'atv')::numeric,
           'upt', (k.p->>'upt')::numeric, 'discount_pct', (k.p->>'discount_pct')::numeric,
           'large_net', (k.p->'large'->>'net')::numeric, 'large_tickets', (k.p->'large'->>'tickets')::int, 'base_net', (k.p->'base'->>'net')::numeric,
           'ly_net', (l.p->>'net')::numeric, 'ly_tickets', (l.p->>'tickets')::int, 'ly_atv', (l.p->>'atv')::numeric,
           'plan', pm.plan_uzs, 'visits', pm.visits,
           'conversion', case when pm.visits > 0 then round((k.p->>'tickets')::numeric / pm.visits, 4) end) order by g.m)
    into v_months
    from (select (v_from + make_interval(months => i))::date m from generate_series(0, 11) i) g
    cross join lateral (select perf_period(g.m, (g.m + interval '1 month')::date, p_store) p) k
    cross join lateral (select perf_period((g.m - interval '1 year')::date, (g.m - interval '11 months')::date, p_store) p) l
    left join perf_months pm on pm.store_id = p_store and pm.month = g.m;
  select sum(plan_uzs) filter (where month < v_to), sum(plan_uzs) into v_plan_td, v_plan_full
    from perf_months where store_id = p_store and month >= v_from and month < v_from + interval '1 year';
  return jsonb_build_object(
    'year', p_year, 'store_id', p_store, 'through', (v_to - interval '1 month')::date, 'complete', v_to = (v_from + interval '1 year')::date,
    'months', v_months, 'cur', cur, 'ly', ly,
    'ly_full', perf_period((v_from - interval '1 year')::date, v_from, p_store),
    'plan', jsonb_build_object('to_date', v_plan_td, 'full', v_plan_full,
              -- attainment only over the months that have a plan, so a year with two planned months is not judged on twelve
              'net_planned_months', (select sum((m->>'net')::numeric) from jsonb_array_elements(v_months) m where (m->>'plan') is not null and (m->>'in_period')::boolean),
              'attainment', case when v_plan_td > 0 then round((select sum((m->>'net')::numeric) from jsonb_array_elements(v_months) m
                                   where (m->>'plan') is not null and (m->>'in_period')::boolean) / v_plan_td, 4) end),
    'bridge', jsonb_build_object('ly',
      perf_bridge((ly->>'tickets')::numeric, (ly->'large'->>'tickets')::numeric, (ly->>'net')::numeric, (ly->'large'->>'net')::numeric,
                  (cur->>'tickets')::numeric, (cur->'large'->>'tickets')::numeric, (cur->>'net')::numeric, (cur->'large'->>'net')::numeric)));
end $function$;
revoke execute on function public.perf_year(integer, smallint) from public, anon, authenticated;
grant execute on function public.perf_year(integer, smallint) to service_role;
-- public.perf_brands(p_from date, p_to date, p_store smallint)
-- Generated from the database by db/dev/export_functions.sh. Change the function here, then make the migration
-- with db/dev/make_paste.sh — see db/functions/README.md
CREATE OR REPLACE FUNCTION public.perf_brands(p_from date, p_to date, p_store smallint DEFAULT 1)
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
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
  ), st as (
    -- on hand is what has arrived; pieces still on their way are counted beside it. A piece is valued as the stock
    -- screens value it: by its own variant and serial.
    select lower(btrim(o.brand)) k, max(o.brand) brand, count(*) filter (where o.state <> 'in_transit') units,
           count(*) filter (where o.state = 'in_transit') incoming,
           sum(o.price_uzs)
             filter (where o.state <> 'in_transit') value_uzs
      from ops_pieces o where o.store_id = p_store and o.state not in ('sold', 'not_received') group by 1
  ), ar as (
    select lower(btrim(a.brand)) k, max(a.brand) brand, sum(a.units) units, sum(a.rrp_usd) rrp_usd, sum(a.sold_units) sold_units, sum(a.left_units) left_units
      from perf_arrivals a where a.month >= p_from and a.month < p_to group by 1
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
        from (select extract(year from month)::int as year, sum(units) units, sum(rrp_usd) rrp_usd, sum(sold_units) sold_units, sum(left_units) left_units from perf_arrivals group by 1) y), '[]'::jsonb),
    -- arrivals month by month through the year of the period, all brands together
    'arrival_months', (select jsonb_agg(jsonb_build_object('month', g.m, 'units', coalesce(a.units, 0), 'rrp_usd', coalesce(a.rrp_usd, 0), 'sold_units', coalesce(a.sold_units, 0), 'left_units', coalesce(a.left_units, 0)) order by g.m)
        from (select (date_trunc('year', p_from) + make_interval(months => i))::date m from generate_series(0, 11) i) g
        left join (select month, sum(units) units, sum(rrp_usd) rrp_usd, sum(sold_units) sold_units, sum(left_units) left_units from perf_arrivals group by month) a on a.month = g.m),
    -- what is on hand today, by the month it arrived, where the arrival date is known
    'on_hand_by_arrival', jsonb_build_object(
      'unknown', (select count(*) from ops_pieces o left join ops_receipts r on r.receipt_id = o.receipt_id
                   where o.store_id = p_store and o.state not in ('sold', 'not_received', 'in_transit') and r.arrival_date is null),
      'years', coalesce((select jsonb_agg(jsonb_build_object('year', z.y, 'units', z.n) order by z.y)
                 from (select extract(year from r.arrival_date)::int y, count(*) n from ops_pieces o join ops_receipts r on r.receipt_id = o.receipt_id
                        where o.store_id = p_store and o.state not in ('sold', 'not_received', 'in_transit') and r.arrival_date is not null group by 1) z), '[]'::jsonb)));
$function$;
revoke execute on function public.perf_brands(date, date, smallint) from public, anon, authenticated;
grant execute on function public.perf_brands(date, date, smallint) to service_role;
-- public.perf_my(p_actor text, p_month date, p_as uuid, p_store smallint)
-- Generated from the database by db/dev/export_functions.sh. Change the function here, then make the migration
-- with db/dev/make_paste.sh — see db/functions/README.md
CREATE OR REPLACE FUNCTION public.perf_my(p_actor text, p_month date DEFAULT NULL::date, p_as uuid DEFAULT NULL::uuid, p_store smallint DEFAULT 1)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare
  me board_users%rowtype;
  v_today date := (now() at time zone 'Asia/Tashkent')::date;
  v_this  date := date_trunc('month', (now() at time zone 'Asia/Tashkent'))::date;
  v_month date; v_end date;
  v_people jsonb := perf_sellers();
  v_editor boolean; v_pid uuid; v_name text;
  v_months jsonb; doc jsonb; inc jsonb; r jsonb; v_rules jsonb;
  v_plan numeric; v_net numeric; v_fx numeric; v_next jsonb; v_comm jsonb;
begin
  select * into me from board_users u where u.name = p_actor and u.active;
  if not found or not me.can_view_my_performance then raise exception 'This account does not have access to My performance.'; end if;
  v_editor := me.can_view_performance and me.can_edit_performance;
  v_month := coalesce(date_trunc('month', p_month)::date, v_this);
  v_end := (v_month + interval '1 month')::date;

  if p_as is not null then
    if not v_editor then raise exception 'This account cannot look at another person''s figures.'; end if;
    select e->>'label' into v_name from jsonb_array_elements(v_people) e where (e->>'person_id')::uuid = p_as;
    if v_name is null then raise exception 'That person is not on the list of salespeople.'; end if;
    v_pid := p_as;
  else
    v_pid := me.id;
    v_name := coalesce((select e->>'label' from jsonb_array_elements(v_people) e where (e->>'person_id')::uuid = me.id), me.name);
  end if;

  -- wave 5, slice 5.3b: the person only. Their months are the rows tied to them (perf_seller_months.person_id; the
  -- months saved the old way are linked since 5.3b1), and their line of the estimate is the one of their link.
  select coalesce(jsonb_agg(x.m order by x.m desc), '[]'::jsonb) into v_months from (
    select s.month as m from perf_seller_months s where s.store_id = p_store and s.person_id = v_pid
    union
    select v_this) x;

  doc := jsonb_build_object('month', v_month, 'this_month', v_this, 'months', v_months, 'name', v_name, 'preview', p_as is not null,
           'estimate', true, 'month_over', v_today >= v_end,
           'days_left', case when v_today >= v_end then 0 when v_today < v_month then v_end - v_month else v_end - 1 - v_today end,
           'state', 'no_target');
  if v_editor then
    doc := doc || jsonb_build_object('view_as', (select coalesce(jsonb_agg(jsonb_build_object('person_id', e->>'person_id', 'name', e->>'label')
                                                           order by e->>'label', e->>'person_id'), '[]'::jsonb) from jsonb_array_elements(v_people) e));
  end if;

  -- the person's one row of the month's estimate; a row tied to somebody else is not theirs
  if exists (select 1 from perf_seller_months s where s.store_id = p_store and s.month = v_month and s.person_id = v_pid) then
    inc := perf_incentive(v_month, p_store);
    select x into r from jsonb_array_elements(coalesce(inc->'sellers', '[]'::jsonb)) x
     where (x->>'person_id')::uuid = v_pid and (x->>'in_split')::boolean limit 1;
  end if;
  v_plan := (r->>'plan')::numeric;
  if r is null or v_plan is null or v_plan <= 0 then return doc; end if;

  v_net := (r->>'net')::numeric;
  v_fx := perf_fx(p_store, v_month);
  v_rules := inc->'scheme'->'rules';
  if (r->>'commission_applies')::boolean then
    -- the next step of the scheme above where they stand now
    if jsonb_typeof(v_rules->'bands') = 'array' then
      select b into v_next from jsonb_array_elements(v_rules->'bands') b
       where (b->>'from')::numeric > v_net / v_plan order by (b->>'from')::numeric limit 1;
    end if;
    v_comm := jsonb_build_object('rate', (r->>'rate')::numeric, 'next_at', (v_next->>'from')::numeric, 'next_rate', (v_next->>'rate')::numeric,
                'to_next_uzs', case when v_next is not null then greatest(ceil((v_next->>'from')::numeric * v_plan - v_net), 0) end);
  end if;
  return doc || jsonb_build_object('state', 'ok',
    'target_uzs', v_plan, 'sold_uzs', v_net, 'to_go_uzs', greatest(v_plan - v_net, 0), 'attainment', round(v_net / v_plan, 4),
    'fx', v_fx, 'target_usd', round(v_plan / v_fx), 'sold_usd', round(v_net / v_fx), 'to_go_usd', round(greatest(v_plan - v_net, 0) / v_fx),
    'commission_applies', (r->>'commission_applies')::boolean, 'commission', v_comm,
    'store', jsonb_build_object('attainment', inc->'store'->'attainment', 'guardrail', inc->'store'->'guardrail'),
    'eligible', (r->>'eligible')::boolean,
    'programmes', case when (r->>'eligible')::boolean then
        coalesce((select jsonb_agg(jsonb_build_object('key', p->'key', 'label', p->'label', 'label_ru', p->'label_ru', 'count', p->'count',
                           'paid_count', p->'paid_count', 'max', p->'max', 'pays', p->'pays', 'amount', p->'amount') order by ord)
                    from jsonb_array_elements(r->'programmes') with ordinality t(p, ord)), '[]'::jsonb)
      else '[]'::jsonb end,
    'programmes_total', (r->>'programmes_total')::numeric,
    'person_cap', nullif(v_rules->>'person_cap', '')::numeric);
end $function$;
revoke execute on function public.perf_my(text, date, uuid, smallint) from public, anon, authenticated;
grant execute on function public.perf_my(text, date, uuid, smallint) to service_role;
drop function if exists public.perf_periods(date[], date[], smallint);
commit;
notify pgrst, 'reload schema';

-- Rollback of 20261230_acc_w5_03b3_perf: back to after wave 5, slice 5.3b step 2 (03b2). One transaction. Then
-- notify pgrst, 'reload schema';
-- ORDER: 5.3b is undone in reverse: the rollbacks of 03b5 and 03b4 first, then this one, then
-- db/rollback/acc_w5_03b2_till_rollback.sql and db/rollback/acc_w5_03b1_foundation_rollback.sql (and only then, if
-- 5.3a is to go too, the 5.3a rollback). No service to deploy: perf-api did not change; the Performance page of before
-- 5.3b3 (one sentence) may be merged back, the new one works with these functions too.
--   * The eleven Performance functions go back to their texts after 03b2 (copied below from db/functions/ at commit
--     1cbd294), with their rights: perf_sellers, perf_earlier_sellers, perf_tickets (dropped and made again: it loses
--     the column seller_id), perf_incentive, perf_month, perf_my, perf_rules, perf_save_month, perf_save_payout,
--     perf_mark_ticket, perf_rule_add.
--   * Kept: the links and names the new functions wrote (a correction's or a rule's person and the person's name; a
--     month row made with the person's name). For every switched-on seller that name is the seller list's source name
--     (pre-check P4), which the old functions read as before. A correction or a rule stored under a former seller's
--     person name (one picked by label since 03b3) shows under that name, apart from the tickets under their Colibri
--     spelling: harmless, a former seller has no line in a current month.
-- Safe to run twice.
begin;
set local lock_timeout = '5s';
lock table public.perf_seller_months, public.perf_seller_rules, public.perf_ticket_marks in exclusive mode;

-- ---------------------------------------------------------------------------------------------------------------
-- The eleven functions, as they were after 03b2 (db/functions/ at commit 1cbd294)
CREATE OR REPLACE FUNCTION public.perf_sellers()
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
  select coalesce(jsonb_agg(jsonb_build_object('person_id', x.id, 'name', x.name, 'label', x.label, 'seller', x.seller) order by x.label, x.name, x.id), '[]'::jsonb)
    from (select u.id, u.name, btrim(u.crm_rep_label) as label,
                 (select min(r.source_name) from crm_sales_reps r where r.active and r.label = btrim(u.crm_rep_label)) as seller
            from board_users u
           where u.active and nullif(btrim(u.crm_rep_label), '') is not null) x
   where x.seller is not null;
$function$;
revoke execute on function public.perf_sellers() from public, anon, authenticated;
grant execute on function public.perf_sellers() to service_role;

CREATE OR REPLACE FUNCTION public.perf_earlier_sellers(p_store smallint DEFAULT 1)
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
  select coalesce(jsonb_agg(jsonb_build_object('seller', s.seller, 'name', s.seller) order by lower(s.seller), s.seller), '[]'::jsonb)
    from (select distinct btrim(o.seller) as seller from ops_tickets o
           where o.store_id = p_store and o.status = 'posted' and o.source <> 'training'
             and o.sold_at >= ((now() at time zone 'Asia/Tashkent')::date - interval '24 months')::date
             and nullif(btrim(o.seller), '') is not null) s
   where not exists (select 1 from jsonb_array_elements(perf_sellers()) x where x->>'seller' = s.seller);
$function$;
revoke execute on function public.perf_earlier_sellers(smallint) from public, anon, authenticated;
grant execute on function public.perf_earlier_sellers(smallint) to service_role;

drop function if exists public.perf_tickets(date, date, smallint);
CREATE OR REPLACE FUNCTION public.perf_tickets(p_from date, p_to date, p_store smallint DEFAULT 1)
 RETURNS TABLE(ticket_id uuid, ticket_no text, sold_at date, month date, source text, seller text, client_id text, client_raw text, note text, basis text, basis_by text, has_sale boolean, net numeric, gross numeric, units integer, large boolean, lifecycle text, days_since integer)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
  with t as (
    select o.ticket_id, coalesce(o.display_no, o.ticket_no) ticket_no, o.sold_at, date_trunc('month', o.sold_at)::date as month, o.source,
           coalesce(nullif(btrim(k.seller), ''),
                    (select r.seller from perf_seller_rules r where o.note ilike '%' || r.pattern || '%' order by r.rule_id limit 1),
                    o.seller) as seller,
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
  select h.ticket_id, h.ticket_no, h.sold_at, h.month, h.source, h.seller, h.client_id, h.client_raw, h.note, h.basis, h.basis_by, h.has_sale,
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

  for s in
    select x.seller, coalesce(t.net, 0) net, coalesce(t.tickets, 0) tickets, m.plan_uzs, coalesce(m.commission, true) commission,
           coalesce(m.programme_counts, '{}'::jsonb) overrides, m.paid_uzs,
           coalesce(m.eligible, true) eligible, m.seller is not null in_split, m.person_id, m.share_pct     -- wave 4.1
      from (select seller from perf_tickets(v_month, v_to, p_store) where basis = 'retail' and seller is not null
            union select seller from perf_seller_months where store_id = p_store and month = v_month) x
      left join (select seller, sum(net) net, count(*) filter (where has_sale) tickets
                   from perf_tickets(v_month, v_to, p_store) where basis = 'retail' group by seller) t on t.seller = x.seller
      left join perf_seller_months m on m.store_id = p_store and m.month = v_month and m.seller = x.seller
     order by coalesce(t.net, 0) desc, x.seller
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
                                 where t.basis = 'retail' and t.seller = s.seller and t.has_sale and t.units >= 2)
        when 'lifecycle' then (select count(*) from perf_tickets(v_month, v_to, p_store) t
                                where t.basis = 'retail' and t.seller = s.seller and t.lifecycle = pr->'rule'->>'value')
        when 'brand' then (select greatest(coalesce(sum(coalesce(l.qty, 1) * case l.kind when 'refund' then -1 else 1 end), 0), 0) from perf_tickets(v_month, v_to, p_store) t
                             join ops_ticket_lines l on l.ticket_id = t.ticket_id and l.kind in ('sale', 'refund')
                            where t.basis = 'retail' and t.seller = s.seller
                              and lower(btrim(l.brand_raw)) in (select lower(btrim(b)) from jsonb_array_elements_text(pr->'rule'->'brands') b))
        when 'category' then (select greatest(coalesce(sum(coalesce(l.qty, 1) * case l.kind when 'refund' then -1 else 1 end), 0), 0) from perf_tickets(v_month, v_to, p_store) t
                                join ops_ticket_lines l on l.ticket_id = t.ticket_id and l.kind in ('sale', 'refund')
                                join cat_models m on m.model_id = l.model_id
                               where t.basis = 'retail' and t.seller = s.seller and m.category = pr->'rule'->>'category'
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
                'sellers', coalesce((select jsonb_agg(jsonb_build_object('seller', m.seller, 'plan_uzs', m.plan_uzs, 'commission', m.commission,
                                              'programme_counts', m.programme_counts, 'paid_uzs', m.paid_uzs,
                                              'person_id', m.person_id, 'eligible', m.eligible, 'share_derived', m.share_pct is null,
                                              'share_pct', coalesce(m.share_pct, case when inp.plan_uzs > 0 and m.plan_uzs is not null then round(m.plan_uzs / inp.plan_uzs * 100, 2) end),
                                              'name', coalesce((select e->>'label' from jsonb_array_elements(v_people) e where (e->>'person_id')::uuid = m.person_id), m.seller))
                                              order by m.pos nulls last, m.seller)
                                       from perf_seller_months m where m.store_id = p_store and m.month = v_month), '[]'::jsonb),
                'people', v_people,
                'prev_sellers', coalesce((select jsonb_agg(jsonb_build_object('seller', m.seller, 'person_id', k.pid, 'on_list', k.pid is not null and k.listed,
                                              'commission', m.commission, 'eligible', m.eligible,
                                              'share_pct', coalesce(m.share_pct, case when v_prev_plan > 0 and m.plan_uzs is not null then round(m.plan_uzs / v_prev_plan * 100, 2) end))
                                              order by m.pos nulls last, m.seller)
                                       from perf_seller_months m
                                       cross join lateral (
                                         select coalesce(m.person_id, (select (e->>'person_id')::uuid from jsonb_array_elements(v_people) e where e->>'seller' = m.seller limit 1)) as pid) k0
                                       cross join lateral (
                                         select k0.pid, exists (select 1 from jsonb_array_elements(v_people) e where (e->>'person_id')::uuid = k0.pid) as listed) k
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
                           'mark', (select jsonb_build_object('basis', k.basis, 'seller', k.seller, 'client_id', k.client_id, 'note', k.note)
                                      from perf_ticket_marks k where k.ticket_id = t.ticket_id)) order by t.sold_at, t.ticket_no)
                           from perf_tickets(v_month, v_to, p_store) t), '[]'::jsonb),
    'incentive', perf_incentive(v_month, p_store));
end $function$;
revoke execute on function public.perf_month(date, smallint) from public, anon, authenticated;
grant execute on function public.perf_month(date, smallint) to service_role;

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
  v_editor boolean; v_pid uuid; v_name text; v_key text; v_mine text;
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

  -- today's name on the tickets for this person, counted only when no other active person maps to the same name
  -- (two people sharing a sales-rep name must never read each other's months)
  select e->>'seller' into v_mine from jsonb_array_elements(v_people) e where (e->>'person_id')::uuid = v_pid
     and (select count(*) from jsonb_array_elements(v_people) o where o->>'seller' = e->>'seller') = 1;
  -- the name their row of this month carries; else today's
  v_key := coalesce(
    (select s.seller from perf_seller_months s where s.store_id = p_store and s.month = v_month and s.person_id = v_pid),
    v_mine);

  -- the months to choose from: a row of a split tied to them, a row saved the old way under their name, and always
  -- the current month. Read from the split's own table only: no pass over the tickets (a month with sales and no
  -- target has nothing to show).
  select coalesce(jsonb_agg(x.m order by x.m desc), '[]'::jsonb) into v_months from (
    select s.month as m from perf_seller_months s
     where s.store_id = p_store and (s.person_id = v_pid or (s.person_id is null and s.seller = v_mine))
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
  if v_key is not null then
    inc := perf_incentive(v_month, p_store);
    select x into r from jsonb_array_elements(coalesce(inc->'sellers', '[]'::jsonb)) x
     where x->>'seller' = v_key and ((x->>'person_id')::uuid = v_pid or (x->>'person_id' is null and v_key = v_mine)) limit 1;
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

CREATE OR REPLACE FUNCTION public.perf_rules(p_actor text)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare
  v_since date := ((now() at time zone 'Asia/Tashkent')::date - interval '12 months')::date;
  v_people jsonb;
begin
  if not ops_has_right(p_actor, 'view_performance') then raise exception 'Your account cannot open Performance.'; end if;
  v_people := perf_sellers();
  return (
    with w as (
      select o.ticket_id, o.note, o.store_id, date_trunc('month', o.sold_at)::date as month, o.sold_at >= v_since as recent,
             k.basis as k_basis, nullif(btrim(k.seller), '') as k_seller,
             coalesce(nullif(btrim(k.client_id), ''), o.client_id) as client_id
        from ops_tickets o left join perf_ticket_marks k on k.ticket_id = o.ticket_id
       where o.status = 'posted' and o.source <> 'training'
    ), paid as (
      select distinct s.store_id, s.month from perf_seller_months s where s.paid_uzs is not null
    ), bw as (
      select w.store_id, w.month, w.recent,
             (select r.rule_id from perf_basis_rules r
               where (r.kind = 'client' and r.pattern = w.client_id) or (r.kind = 'note' and w.note ilike '%' || r.pattern || '%')
               order by (r.kind = 'client') desc, r.rule_id limit 1) as rule_id
        from w where w.k_basis is null
    ), bc as (
      select x.rule_id, count(*) filter (where x.recent) n, count(*) n_all,
             count(distinct (x.store_id, x.month)) filter (where pd.month is not null) n_paid
        from bw x left join paid pd on pd.store_id = x.store_id and pd.month = x.month
       where x.rule_id is not null group by x.rule_id
    ), sw as (
      select w.store_id, w.month, w.recent,
             (select r.rule_id from perf_seller_rules r where w.note ilike '%' || r.pattern || '%' order by r.rule_id limit 1) as rule_id
        from w where w.k_seller is null
    ), sc as (
      select x.rule_id, count(*) filter (where x.recent) n, count(*) n_all,
             count(distinct (x.store_id, x.month)) filter (where pd.month is not null) n_paid
        from sw x left join paid pd on pd.store_id = x.store_id and pd.month = x.month
       where x.rule_id is not null group by x.rule_id
    )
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
                   'added_by', r.added_by, 'added_at', r.added_at, 'tickets', coalesce(bc.n, 0), 'tickets_all', coalesce(bc.n_all, 0),
                   'paid_months', coalesce(bc.n_paid, 0)) order by (r.kind = 'client') desc, r.rule_id)
                 from perf_basis_rules r left join bc on bc.rule_id = r.rule_id), '[]'::jsonb),
      'seller', coalesce((select jsonb_agg(jsonb_build_object('id', r.rule_id, 'pattern', r.pattern, 'seller', r.seller,
                   'seller_name', coalesce((select x->>'label' from jsonb_array_elements(v_people) x where x->>'seller' = r.seller limit 1),
                                           (select min(q.label) from crm_sales_reps q where q.source_name = r.seller), r.seller),
                   'on_list', exists (select 1 from jsonb_array_elements(v_people) x where x->>'seller' = r.seller),
                   'added_by', r.added_by, 'added_at', r.added_at, 'tickets', coalesce(sc.n, 0), 'tickets_all', coalesce(sc.n_all, 0),
                   'paid_months', coalesce(sc.n_paid, 0)) order by r.rule_id)
                 from perf_seller_rules r left join sc on sc.rule_id = r.rule_id), '[]'::jsonb)));
end $function$;
revoke execute on function public.perf_rules(text) from public, anon, authenticated;
grant execute on function public.perf_rules(text) to service_role;

CREATE OR REPLACE FUNCTION public.perf_save_month(p jsonb, p_actor text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare
  v_store smallint := coalesce((p->>'store_id')::smallint, 1);
  v_month date := date_trunc('month', (p->>'month')::date)::date;
  v_old jsonb; v_new jsonb; x jsonb; num text;
  v_plan numeric := (p->>'plan_uzs')::numeric;
  v_people jsonb; v_rows jsonb := '[]'::jsonb; n int; i int := 0; v_sum numeric := 0; v_left numeric; v_amt numeric;
  v_pid uuid; v_seller text; v_share numeric; v_ids uuid[] := '{}'; v_keys text[] := '{}'; r record;
begin
  if not ops_has_right(p_actor, 'view_performance') then raise exception 'Your account cannot open Performance.'; end if;
  if not exists (select 1 from board_users u where u.name = p_actor and u.active and u.can_edit_performance) then
    raise exception 'This account cannot edit Performance.';
  end if;
  if v_month is null then raise exception 'Say which month.'; end if;
  foreach num in array array['plan_uzs', 'plan_tickets', 'plan_large_tickets', 'plan_large_uzs', 'visits', 'visits_appointment'] loop
    if (p->>num) is not null and (p->>num)::numeric < 0 then raise exception 'A figure cannot be below zero.'; end if;
  end loop;
  if (p->>'fx') is not null and (p->>'fx')::numeric <= 0 then raise exception 'The rate must be above zero.'; end if;
  if coalesce((p->>'plan_large_tickets')::int, 0) > coalesce((p->>'plan_tickets')::int, 0) then
    raise exception 'Planned large tickets cannot be more than planned tickets.';
  end if;
  if coalesce((p->>'plan_large_uzs')::numeric, 0) > coalesce((p->>'plan_uzs')::numeric, 0) then
    raise exception 'The planned value of large tickets cannot be more than the plan.';
  end if;
  if coalesce((p->>'visits_appointment')::int, 0) > coalesce((p->>'visits')::int, 0) then
    raise exception 'Appointments cannot be more than visits.';
  end if;
  if p ? 'sellers' and jsonb_typeof(p->'sellers') not in ('array', 'null') then raise exception 'Choose each person from the list.'; end if;
  select jsonb_build_object('month', to_jsonb(m) - 'updated_by' - 'updated_at',
           'sellers', (select coalesce(jsonb_agg(to_jsonb(s) order by s.seller), '[]'::jsonb) from perf_seller_months s where s.store_id = v_store and s.month = v_month))
    into v_old from perf_months m where m.store_id = v_store and m.month = v_month;
  insert into perf_months(store_id, month, plan_uzs, plan_tickets, plan_large_tickets, plan_large_uzs, visits, visits_appointment, fx, note, updated_by)
  values (v_store, v_month, v_plan, (p->>'plan_tickets')::int, (p->>'plan_large_tickets')::int, (p->>'plan_large_uzs')::numeric,
          (p->>'visits')::int, (p->>'visits_appointment')::int, (p->>'fx')::numeric, nullif(btrim(coalesce(p->>'note', '')), ''), p_actor)
  on conflict (store_id, month) do update set plan_uzs = excluded.plan_uzs, plan_tickets = excluded.plan_tickets,
    plan_large_tickets = excluded.plan_large_tickets, plan_large_uzs = excluded.plan_large_uzs, visits = excluded.visits,
    visits_appointment = excluded.visits_appointment, fx = excluded.fx, note = excluded.note, updated_by = excluded.updated_by, updated_at = now();

  if jsonb_typeof(p->'sellers') = 'array' then
    -- wave 4.1: the split as sent
    n := jsonb_array_length(p->'sellers');
    if n > 0 and coalesce(v_plan, 0) <= 0 then raise exception 'Set the store target before splitting it between people.'; end if;
    v_people := perf_sellers();
    for x in select t.value from jsonb_array_elements(p->'sellers') with ordinality t(value, ord) order by t.ord loop
      if jsonb_typeof(x) <> 'object' or coalesce(x->>'person_id', '') !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
        raise exception 'Choose each person from the list.';
      end if;
      v_pid := (x->>'person_id')::uuid;
      if coalesce(x->>'share_pct', '') !~ '^\d{1,3}(\.\d{1,2})?$' or (x->>'share_pct')::numeric <= 0 or (x->>'share_pct')::numeric > 100 then
        raise exception 'A share is a number above 0 and up to 100, with at most two decimals.';
      end if;
      v_share := (x->>'share_pct')::numeric;
      -- a person already in this month's split keeps the seller name of their row; a new one takes it from the list
      select s.seller into v_seller from perf_seller_months s where s.store_id = v_store and s.month = v_month and s.person_id = v_pid;
      if v_seller is null then
        select e->>'seller' into v_seller from jsonb_array_elements(v_people) e where (e->>'person_id')::uuid = v_pid;
      end if;
      if v_seller is null then raise exception 'That person is not on the list of salespeople.'; end if;
      if v_pid = any (v_ids) or v_seller = any (v_keys) then raise exception 'A person can be in the split only once.'; end if;
      v_ids := v_ids || v_pid; v_keys := v_keys || v_seller; v_sum := v_sum + v_share;
      v_rows := v_rows || jsonb_build_array(jsonb_build_object('person_id', v_pid, 'seller', v_seller, 'share_pct', v_share,
                  'commission', coalesce((x->>'commission')::boolean, true), 'eligible', coalesce((x->>'eligible')::boolean, true)));
    end loop;
    if n > 0 and v_sum <> 100 then raise exception 'Shares must add up to 100%%.'; end if;
    -- the month's rows are locked first, so a payout saved at the same moment (perf_save_payout locks its row) is either
    -- seen by the check below or waits and then finds its row gone: a paid amount is never deleted unseen
    perform 1 from perf_seller_months s where s.store_id = v_store and s.month = v_month for update;
    -- a row that is not sent goes, unless it holds counts typed over the tickets or a paid amount
    if exists (select 1 from perf_seller_months s where s.store_id = v_store and s.month = v_month and not (s.seller = any (v_keys))
                  and (s.paid_uzs is not null or s.programme_counts <> '{}'::jsonb)) then
      raise exception 'A person with programme counts or a paid amount saved for this month cannot leave the split. Clear them on the Incentive screen first.';
    end if;
    delete from perf_seller_months s where s.store_id = v_store and s.month = v_month and not (s.seller = any (v_keys));
    v_left := v_plan;
    for x in select t.value from jsonb_array_elements(v_rows) with ordinality t(value, ord) order by t.ord loop
      i := i + 1;
      v_amt := case when i < n then round(v_plan * (x->>'share_pct')::numeric / 100) else v_left end;
      v_left := v_left - v_amt;
      if v_amt < 0 then raise exception 'The store target is too small to split this way.'; end if;
      insert into perf_seller_months(store_id, month, seller, plan_uzs, commission, share_pct, eligible, person_id, pos)
      values (v_store, v_month, x->>'seller', v_amt, (x->>'commission')::boolean, (x->>'share_pct')::numeric, (x->>'eligible')::boolean, (x->>'person_id')::uuid, i)
      on conflict (store_id, month, seller) do update set plan_uzs = excluded.plan_uzs, commission = excluded.commission,
        share_pct = excluded.share_pct, eligible = excluded.eligible, person_id = excluded.person_id, pos = excluded.pos;
    end loop;
  elsif exists (select 1 from perf_seller_months s where s.store_id = v_store and s.month = v_month and s.share_pct is not null) then
    -- wave 4.1: the split was not sent, so it stays; its personal targets follow the store plan
    if coalesce(v_plan, 0) <= 0 then raise exception 'The store target cannot be cleared while it is split between people.'; end if;
    select count(*) into n from perf_seller_months s where s.store_id = v_store and s.month = v_month and s.share_pct is not null;
    v_left := v_plan;
    for r in select s.seller, s.share_pct from perf_seller_months s
              where s.store_id = v_store and s.month = v_month and s.share_pct is not null order by s.pos nulls last, s.seller loop
      i := i + 1;
      v_amt := case when i < n then round(v_plan * r.share_pct / 100) else v_left end;
      v_left := v_left - v_amt;
      if v_amt < 0 then raise exception 'The store target is too small to split this way.'; end if;
      update perf_seller_months s set plan_uzs = v_amt where s.store_id = v_store and s.month = v_month and s.seller = r.seller;
    end loop;
  end if;

  select jsonb_build_object('month', to_jsonb(m) - 'updated_by' - 'updated_at',
           'sellers', (select coalesce(jsonb_agg(to_jsonb(s) order by s.seller), '[]'::jsonb) from perf_seller_months s where s.store_id = v_store and s.month = v_month))
    into v_new from perf_months m where m.store_id = v_store and m.month = v_month;
  if v_old is distinct from v_new then
    insert into perf_input_log(actor, what, ref, old, new) values (p_actor, 'month', v_month::text, v_old, v_new);
  end if;
  return perf_month(v_month, v_store);
end $function$;
revoke execute on function public.perf_save_month(jsonb, text) from public, anon, authenticated;
grant execute on function public.perf_save_month(jsonb, text) to service_role;

CREATE OR REPLACE FUNCTION public.perf_save_payout(p jsonb, p_actor text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare
  v_store smallint := coalesce((p->>'store_id')::smallint, 1);
  v_month date := date_trunc('month', (p->>'month')::date)::date;
  v_seller text := btrim(coalesce(p->>'seller', ''));
  cur perf_seller_months%rowtype; v_counts jsonb; v_paid numeric;
begin
  if not ops_has_right(p_actor, 'view_performance') then raise exception 'Your account cannot open Performance.'; end if;
  if not exists (select 1 from board_users u where u.name = p_actor and u.active and u.can_edit_performance) then
    raise exception 'This account cannot edit Performance.';
  end if;
  if v_month is null then raise exception 'Say which month.'; end if;
  select * into cur from perf_seller_months s where s.store_id = v_store and s.month = v_month and s.seller = v_seller for update;
  if not found then raise exception 'That person is not in this month''s target split. Add them on the Inputs screen first.'; end if;
  v_counts := cur.programme_counts; v_paid := cur.paid_uzs;
  if p ? 'programme_counts' then
    if jsonb_typeof(p->'programme_counts') not in ('object', 'null') then raise exception 'The programme counts were not understood.'; end if;
    v_counts := coalesce((select jsonb_object_agg(e.key, (e.value #>> '{}')::int)
                            from jsonb_each(case when jsonb_typeof(p->'programme_counts') = 'object' then p->'programme_counts' else '{}'::jsonb end) e
                           where e.value <> 'null'::jsonb and (e.value #>> '{}') ~ '^\d{1,4}$'), '{}'::jsonb);
  end if;
  if p ? 'paid_uzs' then
    v_paid := (p->>'paid_uzs')::numeric;
    if v_paid < 0 then raise exception 'A figure cannot be below zero.'; end if;
  end if;
  if v_counts is distinct from cur.programme_counts or v_paid is distinct from cur.paid_uzs then
    update perf_seller_months s set programme_counts = v_counts, paid_uzs = v_paid
     where s.store_id = v_store and s.month = v_month and s.seller = v_seller;
    insert into perf_input_log(actor, what, ref, old, new)
    values (p_actor, 'payout', v_month::text || ' ' || v_seller,
            jsonb_build_object('programme_counts', cur.programme_counts, 'paid_uzs', cur.paid_uzs),
            jsonb_build_object('programme_counts', v_counts, 'paid_uzs', v_paid));
  end if;
  return perf_month(v_month, v_store);
end $function$;
revoke execute on function public.perf_save_payout(jsonb, text) from public, anon, authenticated;
grant execute on function public.perf_save_payout(jsonb, text) to service_role;

CREATE OR REPLACE FUNCTION public.perf_mark_ticket(p_ticket uuid, p jsonb, p_actor text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare
  v_basis text := nullif(btrim(coalesce(p->>'basis', '')), '');
  v_seller text := nullif(btrim(coalesce(p->>'seller', '')), '');
  v_client text := nullif(upper(btrim(coalesce(p->>'client_id', ''))), '');
  v_old jsonb; v_people jsonb; v_key text; v_keys int;
begin
  if not ops_has_right(p_actor, 'view_performance') then raise exception 'Your account cannot open Performance.'; end if;
  if not exists (select 1 from board_users u where u.name = p_actor and u.active and u.can_edit_performance) then
    raise exception 'This account cannot edit Performance.';
  end if;
  if not exists (select 1 from ops_tickets where ticket_id = p_ticket and source <> 'training') then raise exception 'No ticket with that reference.'; end if;
  if v_basis is not null and v_basis not in ('retail', 'founder', 'trade', 'staff', 'cost_transfer', 'other') then raise exception 'That is not a basis.'; end if;
  if v_client is not null and not exists (select 1 from crm_clients where client_id = v_client) then raise exception 'No client with that reference.'; end if;
  if v_seller is not null then
    v_people := perf_sellers();
    -- 1. the name a person of the list carries on tickets, or a name some ticket carries: kept as sent
    if not exists (select 1 from jsonb_array_elements(v_people) x where x->>'seller' = v_seller)
       and not exists (select 1 from ops_tickets o where btrim(o.seller) = v_seller and o.source <> 'training') then
      -- 2. a person of the list by sales-rep name or by the name on their tickets, any case (what a person would type
      --    in the free-text field of the page before this one): stored as the name that person's tickets carry
      select min(x->>'seller'), count(distinct x->>'seller') into v_key, v_keys from jsonb_array_elements(v_people) x
       where lower(btrim(x->>'label')) = lower(v_seller) or lower(x->>'seller') = lower(v_seller);
      if v_keys = 1 then
        v_seller := v_key;
      -- 3. the name already on this ticket's correction stays
      elsif not exists (select 1 from perf_ticket_marks k where k.ticket_id = p_ticket and btrim(k.seller) = v_seller) then
        raise exception 'Choose the seller from the list.';
      end if;
    end if;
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
end $function$;
revoke execute on function public.perf_mark_ticket(uuid, jsonb, text) from public, anon, authenticated;
grant execute on function public.perf_mark_ticket(uuid, jsonb, text) to service_role;

CREATE OR REPLACE FUNCTION public.perf_rule_add(p jsonb, p_actor text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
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
end $function$;
revoke execute on function public.perf_rule_add(jsonb, text) from public, anon, authenticated;
grant execute on function public.perf_rule_add(jsonb, text) to service_role;

commit;

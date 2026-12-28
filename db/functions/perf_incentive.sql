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
  v_t jsonb; v_map jsonb; v_auto_by jsonb := '[]'::jsonb; v_ord int;                                 -- wave 6.5b
  v_big_rule jsonb; v_big_over numeric; v_big_rate numeric; v_big_by jsonb; v_big jsonb; v_big_sum numeric := 0; v_total_big numeric := 0;   -- big ticket bonus
begin
  select * into sc from perf_schemes where valid_from <= v_month order by valid_from desc limit 1;
  if not found then return null; end if;
  v_rules := sc.rules;
  v_cap := nullif(v_rules->>'person_cap', '')::numeric;
  -- wave 6, slice 6.5b: the month's retail tickets, read once. k is the line they belong to: the person, else the name.
  -- is_first: the first receipt of a new client, or of a client who is back after a long time (recaptured). Such a client is
  -- one bonus (the owner, 24 and 25 Dec 2026): a second receipt on that day keeps its place in the month's figures and
  -- earns no bonus of its own, whoever wrote it. A client is new, or back, on one day of a month at most.
  -- The first of two receipts on one day: a sale has a day and no hour, so for the till it is the one posted earlier
  -- (loaded_at is the moment of posting), for Colibri the lower receipt number. If a day ever has both, Colibri's first.
  select coalesce(sum(t.net), 0),
         coalesce(jsonb_agg(jsonb_build_object('ticket_id', t.ticket_id, 'k', coalesce(t.seller_id::text, t.seller), 'pid', t.seller_id, 'name', t.seller,
           'no', t.ticket_no, 'day', t.sold_at, 'net', t.net, 'has_sale', t.has_sale, 'units', t.units, 'lifecycle', t.lifecycle,
           'is_first', t.nth = 1)), '[]'::jsonb)
    into v_store_net, v_t
    from (select x.*, row_number() over (partition by x.client_id, x.lifecycle
                        order by x.sold_at, (o.source = 'delardi'), case when o.source = 'delardi' then o.loaded_at end,
                                 length(o.ticket_no), o.ticket_no collate "C", x.ticket_id) nth
            from perf_tickets(v_month, v_to, p_store) x join ops_tickets o on o.ticket_id = x.ticket_id
           where x.basis = 'retail') t;
  select plan_uzs into v_store_plan from perf_months where store_id = p_store and month = v_month;
  v_store_att := case when v_store_plan > 0 then v_store_net / v_store_plan end;
  if jsonb_typeof(v_rules->'guardrail') = 'array' and v_store_att is not null then
    select coalesce((select (g->>'factor')::numeric from jsonb_array_elements(v_rules->'guardrail') g
                      where v_store_att >= (g->>'from')::numeric order by (g->>'from')::numeric desc limit 1), 1) into v_guard;
  end if;

  -- wave 6, slice 6.5b: what every programme counts from the tickets, once per programme: the line -> the count
  -- piece-based programmes count pieces sold less pieces returned in the month, as the sales figures do
  for pr in select * from jsonb_array_elements(coalesce(v_rules->'programmes', '[]'::jsonb)) loop
    v_map := '{}'::jsonb;
    case pr->'rule'->>'kind'
      when 'multi_item' then
        select coalesce(jsonb_object_agg(c.k, c.n), '{}'::jsonb) into v_map
          from (select t.k, count(*) n from jsonb_to_recordset(v_t) t(k text, has_sale boolean, units int)
                 where t.k is not null and t.has_sale and t.units >= 2 group by t.k) c;
      when 'lifecycle' then
        select coalesce(jsonb_object_agg(c.k, c.n), '{}'::jsonb) into v_map
          from (select t.k, count(*) n from jsonb_to_recordset(v_t) t(k text, lifecycle text, is_first boolean)
                 where t.k is not null and t.lifecycle = pr->'rule'->>'value'
                   and (t.lifecycle not in ('new', 'recaptured') or v_month < date '2027-01-01' or t.is_first)  -- the months before stay as they were
                 group by t.k) c;
      when 'brand' then
        select coalesce(jsonb_object_agg(c.k, c.n), '{}'::jsonb) into v_map
          from (select t.k, greatest(coalesce(sum(coalesce(l.qty, 1) * case l.kind when 'refund' then -1 else 1 end), 0), 0) n
                  from jsonb_to_recordset(v_t) t(ticket_id uuid, k text)
                  join ops_ticket_lines l on l.ticket_id = t.ticket_id and l.kind in ('sale', 'refund')
                 where t.k is not null
                   and lower(btrim(l.brand_raw)) in (select lower(btrim(b)) from jsonb_array_elements_text(pr->'rule'->'brands') b)
                 group by t.k) c;
      when 'category' then
        select coalesce(jsonb_object_agg(c.k, c.n), '{}'::jsonb) into v_map
          from (select t.k, greatest(coalesce(sum(coalesce(l.qty, 1) * case l.kind when 'refund' then -1 else 1 end), 0), 0) n
                  from jsonb_to_recordset(v_t) t(ticket_id uuid, k text)
                  join ops_ticket_lines l on l.ticket_id = t.ticket_id and l.kind in ('sale', 'refund')
                  join cat_models m on m.model_id = l.model_id
                 where t.k is not null and m.category = pr->'rule'->>'category'
                   and lower(btrim(coalesce(l.brand_raw, ''))) not in
                       (select lower(btrim(b)) from jsonb_array_elements_text(coalesce(pr->'rule'->'exclude_brands', '[]'::jsonb)) b)
                 group by t.k) c;
      else null;
    end case;
    v_auto_by := v_auto_by || jsonb_build_array(v_map);
  end loop;

  -- the big ticket bonus (the owner, 28 Dec 2026): a receipt above the scheme's threshold pays its seller a share of the
  -- whole receipt, on top of the commission. The threshold is in dollars, at the internal rate of 12 000 as on every screen,
  -- whatever rate the month has typed. A receipt of exactly the threshold does not count, and two receipts are never added
  -- together. The most a person can earn on programmes and the store's factor do not touch it. The rule is the scheme's:
  -- rules.big_ticket {"over_usd", "rate"}, two numbers above 0, the rate at most 1. With no such rule, or one that is not
  -- valid, there is no "big_ticket" in the answer.
  v_big_rule := v_rules->'big_ticket';
  if jsonb_typeof(v_big_rule->'over_usd') = 'number' and jsonb_typeof(v_big_rule->'rate') = 'number' then
    v_big_over := (v_big_rule->>'over_usd')::numeric * 12000;
    v_big_rate := (v_big_rule->>'rate')::numeric;
    if v_big_over > 0 and v_big_rate > 0 and v_big_rate <= 1 then
      -- the line -> its receipts; a receipt's number is read as a number (999 before 1000)
      select coalesce(jsonb_object_agg(c.k, c.list), '{}'::jsonb) into v_big_by
        from (select t.k, jsonb_agg(jsonb_build_object('ticket_no', t.no, 'sold_at', t.day, 'net', t.net, 'amount', round(t.net * v_big_rate))
                       order by t.day, length(t.no), t.no collate "C", t.ticket_id) list
                from jsonb_to_recordset(v_t) t(ticket_id uuid, k text, no text, day date, net numeric, has_sale boolean)
               where t.k is not null and t.has_sale and t.net > v_big_over
               group by t.k) c;
    end if;
  end if;

  -- wave 5, slice 5.3b: one line per person (the link: perf_tickets.seller_id, perf_seller_months.person_id), whatever
  -- spelling their tickets carry; a name with no person is a line of its own. seller is the person's label.
  for s in
    select coalesce(acc_seller_label(x.pid), x.name) as seller, x.k, coalesce(t.net, 0) net, coalesce(t.tickets, 0) tickets, m.plan_uzs,
           coalesce(m.commission, true) commission, coalesce(m.programme_counts, '{}'::jsonb) overrides, m.paid_uzs,
           coalesce(m.eligible, true) eligible, m.seller is not null in_split, coalesce(m.person_id, x.pid) person_id, m.share_pct     -- wave 4.1
      from (select u.k, (min(u.pid::text))::uuid pid, min(u.name) name
              from (select t.k, t.pid, t.name from jsonb_to_recordset(v_t) t(k text, pid uuid, name text)
                     where t.name is not null
                    union all
                    select coalesce(person_id::text, seller), person_id, seller from perf_seller_months where store_id = p_store and month = v_month) u
             group by u.k) x
      left join (select t.k, sum(t.net) net, count(*) filter (where t.has_sale) tickets
                   from jsonb_to_recordset(v_t) t(k text, net numeric, has_sale boolean) group by 1) t on t.k = x.k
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
    v_prog := '[]'::jsonb; v_prog_sum := 0; v_ord := 0;
    for pr in select * from jsonb_array_elements(coalesce(v_rules->'programmes', '[]'::jsonb)) loop
      v_auto := coalesce((v_auto_by->v_ord->>s.k)::int, 0);
      v_ord := v_ord + 1;
      v_cnt := coalesce((s.overrides->>(pr->>'key'))::int, v_auto);
      v_paid_cnt := case when s.eligible then least(v_cnt, (pr->>'max')::int) else 0 end;               -- wave 4.1: not eligible, nothing paid
      v_prog := v_prog || jsonb_build_array(jsonb_build_object('key', pr->>'key', 'label', pr->>'label', 'label_ru', pr->>'label_ru',
                  'pays', (pr->>'pays')::numeric, 'max', (pr->>'max')::int, 'auto', v_auto, 'count', v_cnt, 'overridden', s.overrides ? (pr->>'key'),
                  'paid_count', v_paid_cnt, 'amount', v_paid_cnt * (pr->>'pays')::numeric));
      v_prog_sum := v_prog_sum + v_paid_cnt * (pr->>'pays')::numeric;
    end loop;
    if v_big_by is not null then                                                                      -- not eligible, nothing paid, as for the programmes
      v_big := case when s.eligible then coalesce(v_big_by->s.k, '[]'::jsonb) else '[]'::jsonb end;
      select coalesce(sum((x->>'amount')::numeric), 0) into v_big_sum from jsonb_array_elements(v_big) x;
    end if;
    v_sellers := v_sellers || jsonb_build_array(jsonb_build_object('seller', s.seller, 'net', s.net, 'tickets', s.tickets, 'plan', s.plan_uzs,
                  'attainment', round(v_att, 4), 'commission_applies', s.commission, 'rate', v_rate, 'guardrail', v_guard, 'commission', v_comm,
                  'programmes', v_prog, 'programmes_before_cap', v_prog_sum, 'programmes_total', least(v_prog_sum, coalesce(v_cap, v_prog_sum)),
                  'total', v_comm + least(v_prog_sum, coalesce(v_cap, v_prog_sum)) + v_big_sum, 'paid', s.paid_uzs)
                  || jsonb_build_object('eligible', s.eligible, 'in_split', s.in_split, 'person_id', s.person_id, 'share_pct', s.share_pct)   -- wave 4.1
                  || case when v_big_by is null then '{}'::jsonb else jsonb_build_object('big_ticket', jsonb_build_object('tickets', v_big, 'amount', v_big_sum)) end);
    v_total_big := v_total_big + v_big_sum;
    v_total_comm := v_total_comm + v_comm;
    v_total_prog := v_total_prog + least(v_prog_sum, coalesce(v_cap, v_prog_sum));
  end loop;
  return jsonb_build_object('scheme', jsonb_build_object('name', sc.name, 'valid_from', sc.valid_from, 'rules', v_rules),
    'store', jsonb_build_object('net', v_store_net, 'plan', v_store_plan, 'attainment', round(v_store_att, 4), 'guardrail', v_guard),
    'sellers', v_sellers,
    'total', jsonb_build_object('commission', v_total_comm, 'programmes', v_total_prog, 'total', v_total_comm + v_total_prog + v_total_big,
               'pct_of_sales', case when v_store_net > 0 then round((v_total_comm + v_total_prog + v_total_big) / v_store_net, 4) end,
               'paid', (select sum(paid_uzs) from perf_seller_months where store_id = p_store and month = v_month))
               || case when v_big_by is null then '{}'::jsonb else jsonb_build_object('big_ticket', v_total_big) end);
end $function$;
revoke execute on function public.perf_incentive(date, smallint) from public, anon, authenticated;
grant execute on function public.perf_incentive(date, smallint) to service_role;

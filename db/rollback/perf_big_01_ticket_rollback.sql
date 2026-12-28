-- Rollback of 20270124_perf_big_01_ticket: the two functions as they were. Functions only: nothing saved is touched.
--
-- FIRST take the rule out of the scheme (the data row: perf_schemes.rules, the key big_ticket), then run this file. The page
-- draws the bonus column and the Inputs frame from the scheme's rule (scheme.rules.big_ticket), which these functions pass
-- on too. In the other order the page shows a column of zeros and the Inputs frame until the rule is gone; no sum is wrong,
-- and no month pays the bonus. The page can stay. Safe to run twice.
begin;
set local lock_timeout = '5s';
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
           'net', t.net, 'has_sale', t.has_sale, 'units', t.units, 'lifecycle', t.lifecycle,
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
  v_fx := 12000;     -- wave 6, slice 6.5b: the internal rate, as on the other tabs (USD_RATE of the page), whatever rate the month has typed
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
    -- the store's share is cut, never rounded up (wave 6, slice 6.5b): only the share is sent, so the page cannot do it itself
    'store', jsonb_build_object('attainment', case when (inc->'store'->>'plan')::numeric > 0 then trunc((inc->'store'->>'net')::numeric / (inc->'store'->>'plan')::numeric, 4) end,
               'guardrail', inc->'store'->'guardrail'),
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
commit;
notify pgrst, 'reload schema';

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
    'person_cap', nullif(v_rules->>'person_cap', '')::numeric)
    -- the big ticket bonus: the person's own receipts and the scheme's rule. Only where the scheme has a valid rule
    || case when (r->>'eligible')::boolean and r ? 'big_ticket' then jsonb_build_object('big_ticket',
              (r->'big_ticket') || jsonb_build_object('over_usd', v_rules->'big_ticket'->'over_usd', 'rate', v_rules->'big_ticket'->'rate')) else '{}'::jsonb end;
end $function$;
revoke execute on function public.perf_my(text, date, uuid, smallint) from public, anon, authenticated;
grant execute on function public.perf_my(text, date, uuid, smallint) to service_role;

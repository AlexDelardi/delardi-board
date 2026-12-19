-- public.perf_save_month(p jsonb, p_actor text)
-- Generated from the database by db/dev/export_functions.sh. Change the function here, then make the migration
-- with db/dev/make_paste.sh — see db/functions/README.md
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
  v_pid uuid; v_seller text; v_share numeric; v_ids uuid[] := '{}'; r record;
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
      -- wave 5, slice 5.3b: a row is the person's (perf_seller_months.person_id), whatever name it was saved under. A
      -- person already in this month's split keeps their row and its name; a new one must be a seller of the list and
      -- gets their own name as the row's name
      select s.seller into v_seller from perf_seller_months s where s.store_id = v_store and s.month = v_month and s.person_id = v_pid;
      if v_seller is null then
        select u.name into v_seller from board_users u
         where u.id = v_pid and exists (select 1 from jsonb_array_elements(v_people) e where (e->>'person_id')::uuid = v_pid);
      end if;
      if v_seller is null then raise exception 'That person is not on the list of salespeople.'; end if;
      if v_pid = any (v_ids) then raise exception 'A person can be in the split only once.'; end if;
      v_ids := v_ids || v_pid; v_sum := v_sum + v_share;
      v_rows := v_rows || jsonb_build_array(jsonb_build_object('person_id', v_pid, 'seller', v_seller, 'share_pct', v_share,
                  'commission', coalesce((x->>'commission')::boolean, true), 'eligible', coalesce((x->>'eligible')::boolean, true)));
    end loop;
    if n > 0 and v_sum <> 100 then raise exception 'Shares must add up to 100%%.'; end if;
    -- the month's rows are locked first, so a payout saved at the same moment (perf_save_payout locks its row) is either
    -- seen by the check below or waits and then finds its row gone: a paid amount is never deleted unseen
    perform 1 from perf_seller_months s where s.store_id = v_store and s.month = v_month for update;
    -- a row that is not sent goes, unless it holds counts typed over the tickets or a paid amount. A row with no person
    -- (a name that is no one) is never sent, so it goes as before
    if exists (select 1 from perf_seller_months s where s.store_id = v_store and s.month = v_month
                  and (s.person_id is null or not (s.person_id = any (v_ids)))
                  and (s.paid_uzs is not null or s.programme_counts <> '{}'::jsonb)) then
      raise exception 'A person with programme counts or a paid amount saved for this month cannot leave the split. Clear them on the Incentive screen first.';
    end if;
    delete from perf_seller_months s where s.store_id = v_store and s.month = v_month
       and (s.person_id is null or not (s.person_id = any (v_ids)));
    v_left := v_plan;
    for x in select t.value from jsonb_array_elements(v_rows) with ordinality t(value, ord) order by t.ord loop
      i := i + 1;
      v_amt := case when i < n then round(v_plan * (x->>'share_pct')::numeric / 100) else v_left end;
      v_left := v_left - v_amt;
      if v_amt < 0 then raise exception 'The store target is too small to split this way.'; end if;
      -- keyed by the person: the link trigger writes the person's name over a new row's name, so the name is no key
      update perf_seller_months s set plan_uzs = v_amt, commission = (x->>'commission')::boolean, share_pct = (x->>'share_pct')::numeric,
             eligible = (x->>'eligible')::boolean, pos = i
       where s.store_id = v_store and s.month = v_month and s.person_id = (x->>'person_id')::uuid;
      if not found then
        insert into perf_seller_months(store_id, month, seller, plan_uzs, commission, share_pct, eligible, person_id, pos)
        values (v_store, v_month, x->>'seller', v_amt, (x->>'commission')::boolean, (x->>'share_pct')::numeric, (x->>'eligible')::boolean, (x->>'person_id')::uuid, i);
      end if;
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

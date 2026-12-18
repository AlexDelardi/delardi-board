-- Performance, wave 4, slice 1 (tasks 4.1-1 to 4.1-3): the month's store target is split between people by share,
-- each person has an "eligible for programmes" mark, and the programme counts typed over the tickets and "Paid" get
-- their own save. Needs 20261120_perf_1_performance.sql and 20261212_dev_2_access.sql (perf_save_month as it is now).
-- Like every migration here, this file has no "begin" and "commit" of its own. In the Supabase SQL Editor run it in
-- one go as:  begin;  <this whole file>  commit;  then  notify pgrst, 'reload schema';  (two functions are new).
-- Without the "begin", "set local" does nothing and a failure half-way would leave the first statements applied.
set local lock_timeout = '5s';

-- Until now:
--   * perf_seller_months held one row per typed seller name with a typed plan in so'm. Nothing tied the rows to the
--     store plan, and nothing tied a row to a person.
--   * perf_save_month() deleted the month's rows and wrote them again, so the programme counts typed over the tickets
--     and "Paid" travelled with every plan save (and were lost if the page did not send them back).
--   * perf_incentive() counted every seller on the programmes.
--
-- What this changes:
--   * perf_seller_months gains share_pct (above 0, up to 100, two decimals; null on rows saved the old way),
--     eligible (for the motivation programmes; true by default), person_id (the person in board_users; null on rows
--     saved the old way) and pos (the row's place in the split as it was sent; the last one takes the rounding).
--   * perf_sellers(): the people who can be given a target. An active person whose sales-rep name (Access,
--     board_users.crm_rep_label) is the label of an active crm_sales_reps row. A rep entry nobody is tied to (the
--     shared store entry) is therefore never on the list. Each comes with "seller": the name the tickets carry for
--     that rep (crm_sales_reps.source_name), which is the key perf_seller_months and perf_tickets() join on.
--   * perf_save_month(p, p_actor), same name and arguments, same two rights checks, same log:
--       - p.sellers is now a list of {person_id, share_pct, commission?, eligible?}, in the order of the screen.
--       - With at least one row: the store plan must be set, every share is above 0 and at most 100 with at most two
--         decimals, the shares total exactly 100.00 ("Shares must add up to 100%."), a person appears once, and a
--         person must be on the perf_sellers() list or already in this month's split (so an old month still saves
--         after somebody has left).
--       - plan_uzs of a row = round(store plan x share / 100); the last row takes what is left, so the rows add up to
--         the store plan exactly.
--       - programme_counts and paid_uzs are no longer written here: a person who stays keeps them. A row that is not
--         sent is removed, unless it holds programme counts or a paid amount: then the save is refused, and they are
--         cleared on the Incentive screen first (decision: a paid amount is never dropped without a word).
--       - p.sellers left out (no key, or null): the split is left as it is. If its rows carry shares and the store
--         plan changed, the personal targets are worked out again from the shares. This is how a month saved the old
--         way (typed plans, no shares) keeps its rows when only the visits or the rate are corrected.
--       - p.sellers = []: the split is emptied (under the same rule for counts and "Paid").
--       - The old shape of a row ({seller, plan_uzs}, no person) is refused: "Choose each person from the list."
--         Rows already stored that way stay, read and compute as before.
--   * perf_save_payout(p, p_actor), new: for one month and one row of the split, the programme counts typed over the
--     tickets and the paid amount. p: {month, store_id?, seller, programme_counts?, paid_uzs?}; a key that is sent
--     replaces what was there, a key left out is not touched. Needs Edit Performance; logged ('payout').
--   * perf_incentive(): a row with eligible = false earns nothing on the programmes (each amount and the total are 0;
--     the counts from the tickets stay in the answer). Each seller also carries eligible, in_split (a row of the split
--     exists), person_id and share_pct. Caps were and stay per person.
--   * perf_month(): inputs.sellers carry person_id, share_pct, share_derived, eligible and name, in the order of the
--     split. A row saved the old way gets share_pct = plan / store plan x 100 (two decimals) with share_derived =
--     true. inputs.people is perf_sellers(); inputs.prev_sellers is the split of the month before, for "Copy last
--     month" (person_id found from the seller name for rows saved the old way; on_list says whether that person can
--     still be chosen).
--
-- The functions are re-created whole from their latest definitions (perf_save_month: 20261212_dev_2_access.sql;
-- perf_incentive and perf_month: 20261120_perf_1_performance.sql; no later migration changed them). The rights stay
-- as they were: the service role only. No data changes. Safe to run twice.

-- ------------------------------------------------------------------ the columns
alter table public.perf_seller_months add column if not exists share_pct numeric(5,2);
alter table public.perf_seller_months add column if not exists eligible boolean not null default true;
alter table public.perf_seller_months add column if not exists person_id uuid;
alter table public.perf_seller_months add column if not exists pos smallint;
do $do$
begin
  if not exists (select 1 from pg_constraint where conname = 'perf_seller_months_share_check' and conrelid = 'public.perf_seller_months'::regclass) then
    alter table public.perf_seller_months add constraint perf_seller_months_share_check check (share_pct > 0 and share_pct <= 100);
  end if;
  -- a person removed from board_users keeps their old rows (the seller name stays); only the link goes
  if not exists (select 1 from pg_constraint where conname = 'perf_seller_months_person_fkey' and conrelid = 'public.perf_seller_months'::regclass) then
    alter table public.perf_seller_months add constraint perf_seller_months_person_fkey
      foreign key (person_id) references public.board_users(id) on delete set null;
  end if;
end $do$;
-- a person once a month
create unique index if not exists perf_seller_months_person_key on public.perf_seller_months (store_id, month, person_id) where person_id is not null;
comment on column public.perf_seller_months.share_pct is 'Share of the store plan, %. Null on a row saved before the target split (typed plan).';
comment on column public.perf_seller_months.eligible is 'Eligible for the motivation programmes this month. False: the programmes pay nothing.';
comment on column public.perf_seller_months.person_id is 'The person (board_users). Null on a row saved before the target split.';
comment on column public.perf_seller_months.pos is 'Place in the split as sent; the last row takes the rounding.';

-- ------------------------------------------------------------------ who can be given a target
create or replace function public.perf_sellers() returns jsonb
language sql stable security definer set search_path = public, pg_temp as $$
  select coalesce(jsonb_agg(jsonb_build_object('person_id', x.id, 'name', x.name, 'label', x.label, 'seller', x.seller) order by x.label, x.name, x.id), '[]'::jsonb)
    from (select u.id, u.name, btrim(u.crm_rep_label) as label,
                 (select min(r.source_name) from crm_sales_reps r where r.active and r.label = btrim(u.crm_rep_label)) as seller
            from board_users u
           where u.active and nullif(btrim(u.crm_rep_label), '') is not null) x
   where x.seller is not null;
$$;
revoke execute on function public.perf_sellers() from public, anon, authenticated;

-- ------------------------------------------------------------------ save the month
-- p: {month, store_id?, plan_uzs?, plan_tickets?, plan_large_tickets?, plan_large_uzs?, visits?, visits_appointment?,
-- fx?, note?, sellers?: [{person_id, share_pct, commission?, eligible?}]}. The month's own figures are replaced by
-- what is sent (a missing or null value clears it). The split: see the head of this file. Logged.
create or replace function public.perf_save_month(p jsonb, p_actor text) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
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
end $$;
revoke execute on function public.perf_save_month(jsonb, text) from public, anon, authenticated;

-- ------------------------------------------------------------------ save one person's counts and "Paid"
-- p: {month, store_id?, seller, programme_counts?: {key: whole number | null}, paid_uzs?: so'm | null}.
-- A count that is null, empty or not a whole number of at most four digits is left out (the tickets count again).
-- The row must be in the month's split. → the month, recomputed. Logged when something changed.
create or replace function public.perf_save_payout(p jsonb, p_actor text) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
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
end $$;
revoke execute on function public.perf_save_payout(jsonb, text) from public, anon, authenticated;

-- ------------------------------------------------------------------ the incentive estimate
-- Whole body from 20261120_perf_1_performance.sql. Lines marked "wave 4.1" differ: a person who is not eligible earns
-- nothing on the programmes, and each seller says whether they are eligible and in the split.
create or replace function public.perf_incentive(p_month date, p_store smallint default 1) returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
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
end $$;
revoke execute on function public.perf_incentive(date, smallint) from public, anon, authenticated;

-- ------------------------------------------------------------------ the month
-- Whole body from 20261120_perf_1_performance.sql. Only "inputs" differs (wave 4.1): the split's new fields, the
-- people who can be chosen, and last month's split.
create or replace function public.perf_month(p_month date, p_store smallint default 1) returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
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
end $$;
revoke execute on function public.perf_month(date, smallint) from public, anon, authenticated;

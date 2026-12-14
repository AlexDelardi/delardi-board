-- Performance, wave 4, slice 1 (task 4.1-7): the "Whose sale it is" rules get a screen, and "Correct ticket" takes its
-- seller from a list.
-- Needs 20261221_perf_w4_1a_target_split.sql (perf_sellers, perf_seller_months.paid_uzs) and 20261212_dev_2_access.sql
-- (perf_mark_ticket as it is now, board_users.can_edit_performance).
-- Like every migration here, this file has no "begin" and "commit" of its own. In the Supabase SQL Editor run it in
-- one go as:  begin;  <this whole file>  commit;  then  notify pgrst, 'reload schema';  (four functions are new).
set local lock_timeout = '5s';

-- What this changes:
--   1. The rules that decide how a ticket is counted (perf_basis_rules: a client or words in the note take a sale out
--      of the retail basis; perf_seller_rules: words in the note name the real seller) can be read, added and removed.
--      No rule is in this file: rules are data (the repository is public).
--        perf_rules(p_actor)                    → both lists, each rule with how many tickets it decides (the last 12
--                                                 months, and all time), in how many of those months a payout is already
--                                                 typed as paid, the number of tickets corrected by hand, and the people
--                                                 a seller rule can name. Needs See Performance.
--        perf_rule_add(p, p_actor)              → one rule added. Needs Edit Performance.
--        perf_rule_remove(p_kind, p_id, p_actor) → one rule removed. Needs Edit Performance.
--      Both tables gain added_by and added_at (empty on the rules already there: who added those is not known).
--      Adding and removing is written to perf_input_log ('rule_add', 'rule_remove') with the rule.
--      perf_tickets is not changed: it reads the two tables as before, so a rule added or removed changes how EVERY
--      ticket is counted from the next read, in past months too (nothing is frozen when a payout is typed as paid).
--      That is why each rule says how many months with a payout typed as paid it reaches: the page asks with it.
--   2. perf_mark_ticket ("Correct ticket"): the seller typed there was free text. It must now be a name the tool knows:
--        * the name a person of the list carries on tickets (perf_sellers), or a name at least one ticket carries:
--          stored as sent;
--        * else a person of the list, by sales-rep name or by the name their tickets carry, capital and small letters
--          alike: stored as the name that person's tickets carry. (The page that is live until the new one is merged
--          has a free-text field; what was typed there keeps working when it names somebody.)
--        * else the name already on this ticket's correction (so an old correction can be saved again with another
--          field changed).
--      Anything else is refused. Nothing stored is rewritten.
--   3. perf_earlier_sellers(p_store): the names on tickets of the last 24 months that are no longer a person of the
--      list, for the "Earlier sellers" group of the seller list in "Correct ticket". The service adds it to the month.
-- perf_brands is NOT touched: Brands keeps reading arrivals from perf_arrivals, as before.
-- Everything new is closed to anon, authenticated and PUBLIC; only the perf-api service calls it. Safe to run twice.

-- ------------------------------------------------------------------ who added a rule, and when
alter table public.perf_basis_rules add column if not exists added_by text, add column if not exists added_at timestamptz;
alter table public.perf_seller_rules add column if not exists added_by text, add column if not exists added_at timestamptz;

-- ------------------------------------------------------------------ the rules, read
-- → { since, can_edit, people: perf_sellers(), marks, marks_recent,
--     basis:  [{ id, kind: 'client' | 'note', pattern, basis, note, client_name, added_by, added_at, tickets, tickets_all, paid_months }],
--     seller: [{ id, pattern, seller, seller_name, on_list, added_by, added_at, tickets, tickets_all, paid_months }] }
-- What a rule decides today, exactly as perf_tickets applies the rules (posted tickets, every store, never a training
-- ticket): a ticket corrected by hand on that point is not counted, and where two rules match the one perf_tickets takes
-- gets the ticket (a client rule before a note rule, then the oldest).
--   tickets      those sold since `since` (twelve months back from today in Tashkent)
--   tickets_all  those of all time: a rule counts every ticket, old and new
--   paid_months  in how many months (per store) of those tickets a payout is already typed as paid
--                (perf_seller_months.paid_uzs): adding or removing the rule changes the figures of those months too
-- marks: tickets corrected by hand, all time; marks_recent: those sold since `since`.
-- seller is the name the tickets carry; seller_name is the person's label when the name is still on the list.
create or replace function public.perf_rules(p_actor text) returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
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
end $$;
revoke execute on function public.perf_rules(text) from public, anon, authenticated;

-- ------------------------------------------------------------------ add one rule
-- p: { kind: 'client', pattern: <client reference>, basis, note? }   sales to that client are left out of retail
--    { kind: 'note',   pattern: <words>, basis, note? }              a note with those words leaves the sale out of retail
--    { kind: 'seller', pattern: <words>, person_id }                 a note with those words gives the sale to that person
-- basis: founder, trade, staff, cost_transfer or other. The words: 3 to 80 characters, any case, and none of % _ \
-- (in the match they would stand for "anything", and a rule could swallow every ticket). The person is one of
-- perf_sellers(); the rule stores the name the tickets carry for that person. The same rule twice is refused.
-- → perf_rules(p_actor).
create or replace function public.perf_rule_add(p jsonb, p_actor text) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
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
end $$;
revoke execute on function public.perf_rule_add(jsonb, text) from public, anon, authenticated;

-- ------------------------------------------------------------------ remove one rule
-- p_kind: 'basis' (a rule that leaves a sale out of retail) or 'seller'. → perf_rules(p_actor).
create or replace function public.perf_rule_remove(p_kind text, p_id bigint, p_actor text) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare v_old jsonb;
begin
  if not ops_has_right(p_actor, 'view_performance') then raise exception 'Your account cannot open Performance.'; end if;
  if not exists (select 1 from board_users u where u.name = p_actor and u.active and u.can_edit_performance) then
    raise exception 'This account cannot edit Performance.';
  end if;
  if p_kind is null or p_kind not in ('basis', 'seller') then raise exception 'Choose what kind of rule it is.'; end if;
  perform pg_advisory_xact_lock(hashtext('perf_rules'));
  if p_kind = 'basis' then
    delete from perf_basis_rules r where r.rule_id = p_id returning to_jsonb(r) into v_old;
  else
    delete from perf_seller_rules r where r.rule_id = p_id returning to_jsonb(r) into v_old;
  end if;
  if v_old is null then raise exception 'That rule was not found. Open the list again.'; end if;
  insert into perf_input_log(actor, what, ref, old, new) values (p_actor, 'rule_remove', p_kind || ':' || p_id, v_old, null);
  return perf_rules(p_actor);
end $$;
revoke execute on function public.perf_rule_remove(text, bigint, text) from public, anon, authenticated;

-- ------------------------------------------------------------------ "Correct ticket": the seller is a known name
-- As in 20261212_dev_2_access.sql, plus the check on the seller.
create or replace function public.perf_mark_ticket(p_ticket uuid, p jsonb, p_actor text) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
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
end $$;
revoke execute on function public.perf_mark_ticket(uuid, jsonb, text) from public, anon, authenticated;

-- ------------------------------------------------------------------ "Correct ticket": the sellers who have left
-- → [{ seller, name }]: every name the store's posted tickets of the last 24 months carry that is not the name of a
-- person of the list (perf_sellers) today, in alphabetical order. name is the name as the tickets store it.
-- Like perf_sellers it takes no actor: the service calls it only for a holder of See Performance, with the month.
create or replace function public.perf_earlier_sellers(p_store smallint default 1) returns jsonb
language sql stable security definer set search_path = public, pg_temp as $$
  select coalesce(jsonb_agg(jsonb_build_object('seller', s.seller, 'name', s.seller) order by lower(s.seller), s.seller), '[]'::jsonb)
    from (select distinct btrim(o.seller) as seller from ops_tickets o
           where o.store_id = p_store and o.status = 'posted' and o.source <> 'training'
             and o.sold_at >= ((now() at time zone 'Asia/Tashkent')::date - interval '24 months')::date
             and nullif(btrim(o.seller), '') is not null) s
   where not exists (select 1 from jsonb_array_elements(perf_sellers()) x where x->>'seller' = s.seller);
$$;
revoke execute on function public.perf_earlier_sellers(smallint) from public, anon, authenticated;

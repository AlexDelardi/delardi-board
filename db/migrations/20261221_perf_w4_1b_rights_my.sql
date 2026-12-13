-- Performance, wave 4, slice 1 (tasks 4.1-4 and 4.1-5): two new rights, and the floor's own tab.
-- Needs 20261221_perf_w4_1a_target_split.sql (perf_sellers, perf_incentive with eligibility), 20261213_board_1_right.sql
-- (acc_right_keys and acc_set_right as they are now) and 20261214_tool_1_registry.sql (app_tools).
-- Like every migration here, this file has no "begin" and "commit" of its own. In the Supabase SQL Editor run it in
-- one go as:  begin;  <this whole file>  commit;  then  notify pgrst, 'reload schema';  (one function is new).
set local lock_timeout = '5s';

-- What this changes:
--   * board_users gains two rights, both off for everyone by default:
--       can_view_my_performance  "My performance": the person's own target, sales and programmes (perf_my below).
--       can_view_manager_kpis    "Managers' KPIs": the managers' scorecards. Needs can_view_performance (a table check,
--                                like Edit Performance). The Managers tab itself comes in a later migration.
--     Only when a column is first added: an active person who manages access and already sees Performance gets it
--     (the same rule as the first grant of Edit Performance). Nobody else. Running the file again gives nothing back.
--   * The Access tool knows both (acc_right_keys, and through it acc_snapshot and acc_person_json). acc_set_right:
--     "Managers' KPIs" is refused without "See Performance", and goes off with it, logged. acc_save_person, "start
--     with the rights of": "Managers' KPIs" is never copied (like access to the Access tool); "My performance" is.
--   * The Performance tool opens with either "See Performance" or "My performance" (app_tools.open_rights), so the
--     home tile, the menu, hub_open and the sign-in log treat a holder of "My performance" alone like anyone else
--     who may open the tool. What they then see is decided by perf-api, action by action.
--   * perf_my(p_actor, p_month, p_as, p_store), new: one person's own month. See its comment.
-- Safe to run twice.

-- ------------------------------------------------------------------ the two rights
do $do$
begin
  if not exists (select 1 from information_schema.columns
                  where table_schema = 'public' and table_name = 'board_users' and column_name = 'can_view_my_performance') then
    alter table public.board_users add column can_view_my_performance boolean not null default false;
    update public.board_users set can_view_my_performance = true where active and can_manage_access and can_view_performance;
  end if;
  if not exists (select 1 from information_schema.columns
                  where table_schema = 'public' and table_name = 'board_users' and column_name = 'can_view_manager_kpis') then
    alter table public.board_users add column can_view_manager_kpis boolean not null default false;
    update public.board_users set can_view_manager_kpis = true where active and can_manage_access and can_view_performance;
  end if;
  -- No path (a direct update, rights copied from another person) may store the managers' right without view.
  if not exists (select 1 from pg_constraint where conname = 'board_users_manager_kpis_needs_view' and conrelid = 'public.board_users'::regclass) then
    alter table public.board_users add constraint board_users_manager_kpis_needs_view
      check (not can_view_manager_kpis or can_view_performance);
  end if;
end $do$;
comment on column public.board_users.can_view_my_performance is 'Performance: may see their own target, sales and programmes ("My performance"). Stands alone: it does not need can_view_performance.';
comment on column public.board_users.can_view_manager_kpis is 'Performance: may see and edit the managers'' scorecards. Needs can_view_performance (a table check and the Access tool keep the two in step).';

-- ------------------------------------------------------------------ the Access tool
-- Whole bodies, copied from 20261213_board_1_right.sql; the only changes are named below.

-- The switches the tool manages, in the order the matrix shows them. Change: the two new rights follow "Edit Performance".
create or replace function public.acc_right_keys() returns text[]
language sql immutable set search_path = public, pg_temp as $$
  select array[
    'can_view_crm', 'can_edit_crm', 'can_view_all_cockpits', 'can_export_crm', 'can_import_crm',
    'can_view_catalogue', 'can_manage_catalogue',
    'can_view_sales', 'can_post_sales', 'can_void_sales', 'can_manage_till',
    'can_view_stock', 'can_manage_stock', 'can_edit_stock', 'can_view_cost',
    'can_view_performance', 'can_edit_performance', 'can_view_manager_kpis', 'can_view_my_performance',
    'can_use_floor_tasks', 'can_use_backoffice_tasks', 'can_manage_tasks', 'can_view_sensitive', 'can_view_email_suggestions',
    'can_manage_access', 'can_view_logins']
$$;
revoke execute on function public.acc_right_keys() from public, anon, authenticated;

-- Changes: "Managers' KPIs" needs "See Performance" (refused in the same words as Edit Performance), and switching
-- "See Performance" off switches it off first, logged. Everything else is as in board_1.
create or replace function public.acc_set_right(p_actor text, p_person uuid, p_right text, p_on boolean) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare me jsonb := acc_me(p_actor); u board_users%rowtype; was boolean; v_on boolean := coalesce(p_on, false);
begin
  if p_right in ('can_refund_sales', 'can_view_board') then raise exception 'That right is not in use.'; end if;
  if p_right is null or not (p_right = any (acc_right_keys())) then raise exception 'That is not a right this tool manages.'; end if;
  select * into u from board_users where id = p_person for update;
  if not found then raise exception 'That person was not found.'; end if;
  if p_right = 'can_manage_access' and not v_on and u.id = (me->>'person_id')::uuid then
    raise exception 'You cannot remove your own access to this tool. Ask for it to be done for you.';
  end if;
  was := coalesce((to_jsonb(u)->>p_right)::boolean, false);
  if p_right = 'can_edit_stock' and v_on and not u.can_manage_stock then
    raise exception '"Edit stock records" needs "Manage stock".';
  end if;
  if p_right in ('can_edit_performance', 'can_view_manager_kpis') and v_on and not u.can_view_performance then
    raise exception 'Give the right to see Performance first.';
  end if;
  -- "Edit Performance" and "Managers' KPIs" need "View Performance": switching the latter off switches them off first
  -- (the table checks forbid either pair for even a moment), logged too
  if p_right = 'can_view_performance' and not v_on and u.can_edit_performance then
    update board_users set can_edit_performance = false where id = p_person;
    insert into acc_log(actor, person_id, person, action, field, old_value, new_value) values (p_actor, u.id, u.name, 'right', 'can_edit_performance', 'true', 'false');
  end if;
  if p_right = 'can_view_performance' and not v_on and u.can_view_manager_kpis then
    update board_users set can_view_manager_kpis = false where id = p_person;
    insert into acc_log(actor, person_id, person, action, field, old_value, new_value) values (p_actor, u.id, u.name, 'right', 'can_view_manager_kpis', 'true', 'false');
  end if;
  if was is distinct from v_on then
    execute format('update board_users set %I = $1 where id = $2', p_right) using v_on, p_person;   -- p_right is one of acc_right_keys()
    insert into acc_log(actor, person_id, person, action, field, old_value, new_value) values (p_actor, u.id, u.name, 'right', p_right, was::text, v_on::text);
  end if;
  -- "Edit stock records" needs "Manage stock": switching the latter off switches the former off, logged too
  if p_right = 'can_manage_stock' and not v_on and u.can_edit_stock then
    update board_users set can_edit_stock = false where id = p_person;
    insert into acc_log(actor, person_id, person, action, field, old_value, new_value) values (p_actor, u.id, u.name, 'right', 'can_edit_stock', 'true', 'false');
  end if;
  return acc_person_json(p_person);
end $$;
revoke execute on function public.acc_set_right(text, uuid, text, boolean) from public, anon, authenticated;

-- Whole body as it stands after 20261125_acc_1_access.sql and the patch in 20261208_fol_4_fix_wave.sql. The one change:
-- in "start with the rights of", "Managers' KPIs" is not copied (it is given by hand, like access to this tool).
create or replace function public.acc_save_person(p_actor text, p_person jsonb, p_hash text default null, p_enc text default null) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  me jsonb := acc_me(p_actor); u board_users%rowtype; v_id uuid; v_name text; v_txt text; v_on boolean; src board_users%rowtype; k text; v_new boolean := false;
begin
  if p_person is null or jsonb_typeof(p_person) <> 'object' then raise exception 'person must be an object.'; end if;
  if not (p_person ? 'person_id') or p_person->>'person_id' is null then
    v_name := btrim(coalesce(p_person->>'name', ''));
    if v_name = '' then raise exception 'Give the person a name.'; end if;
    if length(v_name) > 60 then raise exception 'That name is too long.'; end if;
    if exists (select 1 from board_users where lower(name) = lower(v_name)) then raise exception 'There is already a person with that name.'; end if;
    if coalesce(p_hash, '') = '' or coalesce(p_enc, '') = '' then raise exception 'A new person needs a passcode.'; end if;
    if exists (select 1 from board_users where signin_hash = p_hash) then raise exception 'That passcode is already in use. Generate another.'; end if;
    -- every switch off, whatever the column defaults are: a new person has only what is given here
    insert into board_users(name, signin_hash, passcode_enc, passcode_set_at, active, role) values (v_name, p_hash, p_enc, now(), true, nullif(btrim(coalesce(p_person->>'role', '')), ''))
      returning id into v_id;
    foreach k in array acc_right_keys() loop execute format('update board_users set %I = false where id = $1', k) using v_id; end loop;
    insert into acc_log(actor, person_id, person, action, field, new_value) values (p_actor, v_id, v_name, 'add', 'role', nullif(btrim(coalesce(p_person->>'role', '')), ''));
    v_new := true;
    if p_person ? 'copy_from' and p_person->>'copy_from' is not null then
      select * into src from board_users where id = (p_person->>'copy_from')::uuid;
      if not found then raise exception 'The person to copy rights from was not found.'; end if;
      foreach k in array acc_right_keys() loop
        -- access to this tool and the managers' scorecards are given by hand, never copied
        if k not in ('can_manage_access', 'can_view_manager_kpis') and coalesce((to_jsonb(src)->>k)::boolean, false)
           and not (k = 'can_edit_stock' and not coalesce(src.can_manage_stock, false)) then
          execute format('update board_users set %I = true where id = $1', k) using v_id;
          insert into acc_log(actor, person_id, person, action, field, old_value, new_value) values (p_actor, v_id, v_name, 'right', k, 'false', 'true');
        end if;
      end loop;
    end if;
  else
    v_id := (p_person->>'person_id')::uuid;
  end if;

  -- the fields below are handled the same way for a person just added and for one being changed
  select * into u from board_users where id = v_id for update;
  if not found then raise exception 'That person was not found.'; end if;
  if not v_new and p_person ? 'name' and btrim(coalesce(p_person->>'name', '')) is distinct from u.name then
    raise exception 'A name cannot be changed: it is on this person''s tickets, tasks and notes. Switch the person off and add a new one.';
  end if;
  if p_person ? 'role' then
    v_txt := nullif(btrim(coalesce(p_person->>'role', '')), '');
    if length(v_txt) > 80 then raise exception 'That role is too long.'; end if;
    if v_txt is distinct from u.role then
      update board_users set role = v_txt where id = u.id;
      insert into acc_log(actor, person_id, person, action, field, old_value, new_value) values (p_actor, u.id, u.name, 'profile', 'role', u.role, v_txt);
    end if;
  end if;
  if p_person ? 'rep' then
    v_txt := nullif(btrim(coalesce(p_person->>'rep', '')), '');
    if length(v_txt) > 40 then raise exception 'That sales rep name is too long.'; end if;
    if v_txt is distinct from u.crm_rep_label then
      update board_users set crm_rep_label = v_txt where id = u.id;
      insert into acc_log(actor, person_id, person, action, field, old_value, new_value) values (p_actor, u.id, u.name, 'profile', 'rep', u.crm_rep_label, v_txt);
    end if;
  end if;
  if p_person ? 'active' then
    v_on := coalesce((p_person->>'active')::boolean, false);
    if not v_on and u.id = (me->>'person_id')::uuid then raise exception 'You cannot switch yourself off.'; end if;
    if v_on is distinct from u.active then
      update board_users set active = v_on where id = u.id;
      if not v_on then delete from editor_sessions where display_name = u.name; end if;
      insert into acc_log(actor, person_id, person, action, field, old_value, new_value) values (p_actor, u.id, u.name, 'active', 'active', u.active::text, v_on::text);
    end if;
  end if;
  return acc_person_json(u.id);
end $$;
revoke execute on function public.acc_save_person(text, jsonb, text, text) from public, anon, authenticated;

-- ------------------------------------------------------------------ who may open the Performance tool
-- Either right opens it. Added once; the order of the list has no meaning.
update public.app_tools set open_rights = array_append(open_rights, 'can_view_my_performance')
 where id = 'performance' and not ('can_view_my_performance' = any (open_rights));

-- ------------------------------------------------------------------ my own month
-- What one person sees on the "My performance" tab. The service passes the signed-in name; the page never names a seller.
--   p_actor  the signed-in person: active, with can_view_my_performance. Anyone else is refused.
--   p_month  any day of the month; null: the current month, Tashkent time.
--   p_as     "View as": another person's id. Only for a holder of Edit Performance, and only a person on the
--            perf_sellers() list. Anyone else who sends it is refused (never silently shown their own figures).
-- Whose figures: the person (board_users) → their sales-rep name → the name the tickets carry, as perf_sellers() does.
-- A month's own row of the split wins (a row tied to the person keeps its seller name), and a row tied to somebody
-- else is never read, whatever the seller name says.
-- The figures are one row of perf_incentive(), not a second calculation.
-- → { month, this_month, months[] (every month with a row or a retail sale of theirs, and the current one, newest
--     first), name, preview, estimate (always true: the tickets, before the month is checked), days_left, month_over,
--     state: 'ok' | 'no_target',
--     view_as[]: {person_id, name}                       only for a holder of Edit Performance
--     and with state 'ok':
--     target_uzs, sold_uzs, to_go_uzs, attainment, fx, target_usd, sold_usd, to_go_usd,
--     commission_applies, commission: {rate, next_at, next_rate, to_next_uzs} | null   (next_at null on the top band)
--     store: {attainment, guardrail}                     a ratio and a factor, never an amount
--     eligible, programmes[]: {key, label, label_ru, count, paid_count, max, pays, amount}   (empty when not eligible)
--     programmes_total, person_cap }
-- Never in the answer: another person's row, tickets, clients, the paid amount, the commission amount, the share of
-- the store target (target ÷ share would give the store target), the store's plan or sales, the scheme's cost.
create or replace function public.perf_my(p_actor text, p_month date default null, p_as uuid default null, p_store smallint default 1) returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare
  me board_users%rowtype;
  v_today date := (now() at time zone 'Asia/Tashkent')::date;
  v_this  date := date_trunc('month', (now() at time zone 'Asia/Tashkent'))::date;
  v_month date; v_end date;
  v_people jsonb := perf_sellers();
  v_editor boolean; v_pid uuid; v_name text; v_key text; v_keys text[]; v_first date; v_last date;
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

  -- every name the tickets have carried for this person: today's, and the one on each row tied to them
  v_keys := array(select s.seller from perf_seller_months s where s.store_id = p_store and s.person_id = v_pid
                  union select e->>'seller' from jsonb_array_elements(v_people) e where (e->>'person_id')::uuid = v_pid);
  v_key := coalesce(
    (select s.seller from perf_seller_months s where s.store_id = p_store and s.month = v_month and s.person_id = v_pid),
    (select e->>'seller' from jsonb_array_elements(v_people) e where (e->>'person_id')::uuid = v_pid),
    (select s.seller from perf_seller_months s where s.store_id = p_store and s.person_id = v_pid order by s.month desc limit 1));

  -- the months they worked: a row of a split, or a retail sale counted as theirs; and always the current month
  if cardinality(v_keys) > 0 then
    select date_trunc('month', min(o.sold_at))::date, (date_trunc('month', max(o.sold_at)) + interval '1 month')::date into v_first, v_last
      from ops_tickets o where o.store_id = p_store and o.status = 'posted' and o.source <> 'training';
  end if;
  select coalesce(jsonb_agg(x.m order by x.m desc), '[]'::jsonb) into v_months from (
    select s.month as m from perf_seller_months s
     where s.store_id = p_store and (s.person_id = v_pid or (s.person_id is null and s.seller = any (v_keys)))
    union
    select t.month from perf_tickets(v_first, v_last, p_store) t
     where v_first is not null and t.basis = 'retail' and t.seller = any (v_keys)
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
     where x->>'seller' = v_key and (x->>'person_id' is null or (x->>'person_id')::uuid = v_pid) limit 1;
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
end $$;
revoke execute on function public.perf_my(text, date, uuid, smallint) from public, anon, authenticated;

-- Rollback of 20270121_tsk_w6_02_helper_crm_requests: crm_add_note, crm_cockpit and tsk_save as they were, byte for byte, and Inventory's
-- description in the tool table as it was, in both languages. No task and no client is touched. The Cockpit's requests say no more
-- whether the client may be contacted, a sensitive task can again name somebody under "With" who cannot see it, and a note can again be
-- stored on a record that was merged. The pages may stay: without the word the Cockpit shows no mark, and Tasks still asks in its own
-- window before saving. No service to deploy.
-- Safe to run twice.
begin;
set local lock_timeout = '5s';
-- public.crm_add_note(p_id text, p_note text, p_actor text)
-- Generated from the database by db/dev/export_functions.sh. Change the function here, then make the migration
-- with db/dev/make_paste.sh — see db/functions/README.md
CREATE OR REPLACE FUNCTION public.crm_add_note(p_id text, p_note text, p_actor text)
 RETURNS void
 LANGUAGE plpgsql
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare v_note text := crm_blank(p_note);
begin
  perform 1 from crm_clients where client_id = p_id;
  if not found then perform crm_fail('No record with that reference.'); end if;
  if v_note is null or char_length(v_note) < 2 then perform crm_fail('Write the note first.'); end if;
  if char_length(v_note) > 1000 then perform crm_fail('Keep a note under 1,000 characters.'); end if;
  insert into crm_events (client_id, actor, action, note) values (p_id, p_actor, 'note', v_note);
end $function$;
revoke execute on function public.crm_add_note(text, text, text) from public, anon, authenticated;
grant execute on function public.crm_add_note(text, text, text) to service_role;
-- public.crm_cockpit(p_rep text, p_today date, p_days integer)
-- Generated from the database by db/dev/export_functions.sh. Change the function here, then make the migration
-- with db/dev/make_paste.sh — see db/functions/README.md
CREATE OR REPLACE FUNCTION public.crm_cockpit(p_rep text, p_today date DEFAULT CURRENT_DATE, p_days integer DEFAULT 230)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare
  v_key text := lower(btrim(coalesce(p_rep, ''))); v_store boolean := false; v_person uuid; v_label text;
  v_days int := greatest(coalesce(p_days, 230), 1); v jsonb;
begin
  -- Whose clients (wave 5, slice 5.3b): the store's (its label 'Shared (store)', or 'Unassigned'), or a seller's, by
  -- label (a former seller's too), else by any spelling acc_person_of reads for a person who sells. The clients are
  -- the ones crm_queue gives that owner (owner_id; the store: owner_kind 'store').
  if v_key in ('unassigned', 'shared (store)') then
    v_store := true; v_label := 'Shared (store)';
  else
    select s.person_id, s.label into v_person, v_label from acc_sellers s
     where lower(btrim(s.label)) = v_key order by s.active desc, s.person_id limit 1;
    if v_person is null and v_key <> '' then
      select s.person_id, s.label into v_person, v_label from acc_sellers s where s.person_id = acc_person_of(p_rep, 'seller');
    end if;
    if v_person is null then raise exception 'No sales rep with that name.'; end if;
  end if;
  with mine as (
    select q.client_id, q.display_name, q.record_type, q.lifetime_spend_uzs, q.last_purchase_at, q.last_contact_on, q.last_contact_channel,
           q.do_not_contact, q.related_party, q.lifecycle_status, q.abc_class, q.birth_day_any, q.birth_month_any, q.birth_confirmed,
           extract(year from coalesce(k.dob_confirmed, k.dob_colibri, k.dob_marketing))::int birth_year
      from crm_queue q join crm_clients k on k.client_id = q.client_id
     where (case when v_store then q.owner_kind = 'store' else q.owner_id = v_person end) and q.merged_into is null and k.record_state in ('open', 'confirmed', 'parked')   -- live records only
  ), raw_dates as (
    select m.client_id, m.display_name, 'birthday'::text kind, null::text label, m.birth_month_any mm, m.birth_day_any dd,
           case when m.birth_confirmed then m.birth_year end yy, m.birth_confirmed confirmed, m.do_not_contact
      from mine m where m.birth_month_any is not null and m.birth_day_any is not null
    union all
    select m.client_id, m.display_name, i.kind, i.label, i.month, i.day, i.year, true, m.do_not_contact
      from crm_important_dates i join mine m on m.client_id = i.client_id
  ), dates as (
    select r.*, o.occ, (o.occ - p_today) in_days
      from raw_dates r cross join lateral (
        select (make_date(extract(year from p_today)::int + g, r.mm, 1) + (r.dd - 1)) occ from generate_series(-1, 1) g
         where (make_date(extract(year from p_today)::int + g, r.mm, 1) + (r.dd - 1)) between p_today - 7 and p_today + 30
         order by 1 limit 1) o
  ), due as (
    select m.*, case when m.last_contact_on is null then 'never' else 'overdue' end reason, (p_today - m.last_contact_on) days_since
      from mine m
     where not m.do_not_contact and not m.related_party and (m.last_contact_on is null or p_today - m.last_contact_on >= v_days)
  ), buys as (
    select t.client_id, t.sold_at, sum(coalesce(t.qty, 1)) items, sum(coalesce(t.net_uzs, 0)) net,
           row_number() over (partition by t.client_id order by t.sold_at desc) rn
      from crm_sale_facts t join mine m on m.client_id = t.client_id   -- the sales as the screens read them (the tickets and the history)
     where t.sold_at between p_today - 75 and p_today - 2 group by t.client_id, t.sold_at
  ), follow as (
    select b.client_id, m.display_name, b.sold_at, (p_today - b.sold_at) days_since, b.items, b.net,
           case when p_today - b.sold_at >= 60 then 'two_months' when p_today - b.sold_at >= 14 then 'two_weeks' else 'two_days' end stage
      from buys b join mine m on m.client_id = b.client_id
     where b.rn = 1 and not m.do_not_contact and not m.related_party and (m.last_contact_on is null or m.last_contact_on < b.sold_at or (m.last_contact_on = b.sold_at and m.last_contact_channel = 'visit'))
  ), missed as (
    select d.id, d.client_id, m.display_name, d.asked_at, d.kind, d.brand, d.excerpt
      from crm_missed_demand d join mine m on m.client_id = d.client_id where d.status = 'open'
  )
  select jsonb_build_object(
    'rep', v_label, 'as_of', p_today, 'days', v_days,
    'summary', jsonb_build_object(
      'clients', (select count(*) from mine), 'spend', (select coalesce(sum(lifetime_spend_uzs), 0) from mine),
      'contacted_30d', (select count(*) from mine where last_contact_on >= p_today - 30),
      'never_contacted', (select count(*) from due where reason = 'never'), 'overdue', (select count(*) from due where reason = 'overdue'),
      'dates_next_30', (select count(*) from dates where in_days >= 0), 'follow_ups', (select count(*) from follow), 'missed_open', (select count(*) from missed)),
    'dates', coalesce((select jsonb_agg(jsonb_build_object('client_id', client_id, 'name', display_name, 'kind', kind, 'label', label, 'on', occ, 'in_days', in_days,
                 'confirmed', confirmed, 'years', case when yy is not null and extract(year from occ)::int > yy then extract(year from occ)::int - yy end,
                 'do_not_contact', do_not_contact) order by in_days, display_name, kind) from dates), '[]'::jsonb),
    'to_contact_total', (select count(*) from due),
    'to_contact', coalesce((select jsonb_agg(z.j order by z.ord) from (
        select jsonb_build_object('client_id', client_id, 'name', display_name, 'reason', reason, 'days_since', days_since, 'last_contact_on', last_contact_on,
                 'last_purchase_at', last_purchase_at, 'spend', lifetime_spend_uzs, 'lifecycle', lifecycle_status, 'abc', abc_class, 'record_type', record_type) j,
               row_number() over (order by lifetime_spend_uzs desc nulls last, last_purchase_at desc nulls last, client_id) ord
          from due order by ord limit 60) z), '[]'::jsonb),
    'follow_ups', coalesce((select jsonb_agg(jsonb_build_object('client_id', client_id, 'name', display_name, 'sold_at', sold_at, 'days_since', days_since,
                 'stage', stage, 'items', items, 'net', net) order by days_since, display_name) from follow), '[]'::jsonb),
    'missed', coalesce((select jsonb_agg(jsonb_build_object('id', id, 'client_id', client_id, 'name', display_name, 'asked_at', asked_at, 'kind', kind,
                 'brand', brand, 'excerpt', excerpt) order by asked_at desc) from missed), '[]'::jsonb))
    into v;
  return v;
end $function$;
revoke execute on function public.crm_cockpit(text, date, integer) from public, anon, authenticated;
grant execute on function public.crm_cockpit(text, date, integer) to service_role;
-- public.tsk_save(p_user text, p_task jsonb)
-- Generated from the database by db/dev/export_functions.sh. Change the function here, then make the migration
-- with db/dev/make_paste.sh — see db/functions/README.md
CREATE OR REPLACE FUNCTION public.tsk_save(p_user text, p_task jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare
  me jsonb := tsk_me(p_user); v_manage boolean := (me->>'manage')::boolean;
  v_id uuid := nullif(p_task->>'task_id', '')::uuid; t tsk_tasks%rowtype; v_new boolean := false;
  v_ribbon text; v_scope smallint; v_scope_ribbon text; v_owner text; v_owner_id uuid; v_status text; v_changed text[] := '{}';
  v_title text; v_item jsonb; v_pos int := 0; v_keep bigint[] := '{}'; v_item_id bigint; v_body text; v_done boolean; v_c text; v_ids text[];
begin
  if v_id is null then
    v_new := true;
    v_scope := (p_task->>'scope_id')::smallint;
    select ribbon into v_ribbon from tsk_scopes where scope_id = v_scope;
    if v_ribbon is null then raise exception 'Choose a scope for the task.'; end if;
    if not coalesce((me->>v_ribbon)::boolean, false) then raise exception 'This account cannot add tasks there.'; end if;
    v_title := btrim(coalesce(p_task->>'title', ''));
    if v_title = '' then raise exception 'Give the task a title.'; end if;
    -- the owner is the person saving it (wave 5, slice 5.3b: the link is stored beside the name)
    select u.id into v_owner_id from board_users u where u.name = p_user;
    insert into tsk_tasks(scope_id, title, owner, owner_id, created_by) values (v_scope, left(v_title, 200), p_user, v_owner_id, p_user) returning * into t;
    v_changed := array['created'];
  else
    select * into t from tsk_tasks where task_id = v_id for update;
    if found then select ribbon into v_ribbon from tsk_scopes where scope_id = t.scope_id; end if;
    if not found or not tsk_can_see(me, v_ribbon, t.sensitive) then raise exception 'That task was not found.'; end if;
    if t.archived then raise exception 'This task is archived. Restore it to change it.'; end if;
    if p_task ? 'title' then
      v_title := btrim(coalesce(p_task->>'title', ''));
      if v_title = '' then raise exception 'Give the task a title.'; end if;
      if left(v_title, 200) is distinct from t.title then t.title := left(v_title, 200); v_changed := array_append(v_changed, 'title'::text); end if;
    end if;
    if p_task ? 'scope_id' and (p_task->>'scope_id')::smallint is distinct from t.scope_id then
      select ribbon into v_scope_ribbon from tsk_scopes where scope_id = (p_task->>'scope_id')::smallint;
      if v_scope_ribbon is distinct from v_ribbon then raise exception 'A task stays on its ribbon: choose one of its scopes.'; end if;
      t.scope_id := (p_task->>'scope_id')::smallint; v_changed := array_append(v_changed, 'scope'::text);
    end if;
  end if;

  if p_task ? 'owner' then
    v_owner := nullif(btrim(coalesce(p_task->>'owner', '')), '');
    if v_owner is distinct from t.owner then
      if v_owner is distinct from p_user and not v_manage then raise exception 'Only a manager can give a task to someone else.'; end if;
      if v_owner is not null then
        select u.id into v_owner_id from board_users u where u.name = v_owner and u.active
           and case v_ribbon when 'floor' then u.can_use_floor_tasks else u.can_use_backoffice_tasks end;
        if v_owner_id is null then
          raise exception 'That person does not use this part of the tracker.';
        end if;
      end if;
      -- the link to the person checked here (wave 5, slice 5.3b); no one when the task is given to nobody
      t.owner := v_owner; t.owner_id := v_owner_id; v_changed := array_append(v_changed, 'owner'::text);
    end if;
  end if;
  if p_task ? 'helper' and nullif(btrim(coalesce(p_task->>'helper', '')), '') is distinct from t.helper then
    t.helper := left(nullif(btrim(coalesce(p_task->>'helper', '')), ''), 80); v_changed := array_append(v_changed, 'helper'::text);
  end if;
  if p_task ? 'notes' and nullif(btrim(coalesce(p_task->>'notes', '')), '') is distinct from t.notes then
    t.notes := left(nullif(btrim(coalesce(p_task->>'notes', '')), ''), 8000); v_changed := array_append(v_changed, 'notes'::text);
  end if;
  if p_task ? 'due_on' and nullif(p_task->>'due_on', '')::date is distinct from t.due_on then
    t.due_on := nullif(p_task->>'due_on', '')::date; v_changed := array_append(v_changed, 'due'::text);
  end if;
  if p_task ? 'priority' and (p_task->>'priority') is distinct from t.priority then
    if (p_task->>'priority') not in ('normal', 'high') then raise exception 'Priority is normal or high.'; end if;
    t.priority := p_task->>'priority'; v_changed := array_append(v_changed, 'priority'::text);
  end if;
  if p_task ? 'status' and (p_task->>'status') is distinct from t.status then
    v_status := p_task->>'status';
    if v_status not in ('todo', 'in_progress', 'waiting', 'done') then raise exception 'That is not a status.'; end if;
    t.done_at := case when v_status = 'done' then now() end;
    t.status := v_status; v_changed := array_append(v_changed, ('status:' || v_status)::text);
  end if;
  if p_task ? 'sensitive' and coalesce((p_task->>'sensitive')::boolean, false) is distinct from t.sensitive then
    if v_ribbon <> 'backoffice' or not (me->>'sensitive')::boolean then raise exception 'This account cannot mark a task sensitive.'; end if;
    t.sensitive := coalesce((p_task->>'sensitive')::boolean, false); v_changed := array_append(v_changed, 'sensitive'::text);
  end if;
  if p_task ? 'piece_ref' and nullif(btrim(coalesce(p_task->>'piece_ref', '')), '') is distinct from t.piece_ref then
    t.piece_ref := left(nullif(btrim(coalesce(p_task->>'piece_ref', '')), ''), 80); v_changed := array_append(v_changed, 'piece'::text);
  end if;

  -- a sensitive task is not given to somebody who cannot see it (the owner, 25 Dec 2026; wave 6, slice 6.6). Asked when this save
  -- changes the owner or the mark, of the row as it is under the lock; the rule is the one of tsk_me. Nobody as owner is fine, and
  -- a task that stood that way before can still be changed in its other fields.
  if t.sensitive and t.owner is not null and v_changed && array['owner', 'sensitive']
     and not exists (select 1 from board_users u where u.id = t.owner_id and u.active and u.can_view_sensitive and u.can_use_backoffice_tasks) then
    raise exception 'That person cannot see sensitive tasks. Choose another person.';
  end if;

  update tsk_tasks set scope_id = t.scope_id, title = t.title, notes = t.notes, owner = t.owner, owner_id = t.owner_id, helper = t.helper, due_on = t.due_on, priority = t.priority,
         status = t.status, done_at = t.done_at, sensitive = t.sensitive, piece_ref = t.piece_ref, updated_at = now() where task_id = t.task_id;

  if p_task ? 'clients' then
    if not (me->>'crm')::boolean then raise exception 'Tagging a client needs CRM access.'; end if;
    if jsonb_typeof(p_task->'clients') <> 'array' then raise exception 'clients must be a list.'; end if;
    select coalesce(array_agg(distinct x), '{}') into v_ids from jsonb_array_elements_text(p_task->'clients') x;
    if coalesce(array_length(v_ids, 1), 0) > 30 then raise exception 'A task takes up to 30 clients.'; end if;
    foreach v_c in array v_ids loop
      if not exists (select 1 from crm_clients k where k.client_id = v_c) then raise exception 'That client was not found.'; end if;
    end loop;
    if exists (select 1 from tsk_task_clients k where k.task_id = t.task_id and not (k.client_id = any(v_ids)))
       or exists (select 1 from unnest(v_ids) x where not exists (select 1 from tsk_task_clients k where k.task_id = t.task_id and k.client_id = x)) then
      delete from tsk_task_clients k where k.task_id = t.task_id and not (k.client_id = any(v_ids));
      insert into tsk_task_clients(task_id, client_id, added_by) select t.task_id, x, p_user from unnest(v_ids) x on conflict do nothing;
      v_changed := array_append(v_changed, 'clients'::text);
    end if;
  end if;

  if p_task ? 'checklist' then
    if jsonb_typeof(p_task->'checklist') <> 'array' then raise exception 'checklist must be a list.'; end if;
    if jsonb_array_length(p_task->'checklist') > 40 then raise exception 'A checklist takes up to 40 steps.'; end if;
    for v_item in select * from jsonb_array_elements(p_task->'checklist') loop
      v_pos := v_pos + 1;
      v_body := left(btrim(coalesce(v_item->>'body', '')), 300); v_done := coalesce((v_item->>'done')::boolean, false);
      if v_body = '' then continue; end if;
      v_item_id := nullif(v_item->>'item_id', '')::bigint;
      if v_item_id is not null and exists (select 1 from tsk_checklist c where c.item_id = v_item_id and c.task_id = t.task_id) then
        update tsk_checklist c set body = v_body, sort_order = v_pos,
               done_by = case when v_done and not c.done then p_user when not v_done then null else c.done_by end,
               done_at = case when v_done and not c.done then now() when not v_done then null else c.done_at end, done = v_done
         where c.item_id = v_item_id;
      else
        insert into tsk_checklist(task_id, body, done, sort_order, done_by, done_at)
        values (t.task_id, v_body, v_done, v_pos, case when v_done then p_user end, case when v_done then now() end) returning item_id into v_item_id;
      end if;
      v_keep := array_append(v_keep, v_item_id);
    end loop;
    delete from tsk_checklist c where c.task_id = t.task_id and not (c.item_id = any(v_keep));
    v_changed := array_append(v_changed, 'checklist'::text);
  end if;

  if array_length(v_changed, 1) > 0 then
    insert into tsk_log(task_id, action, actor, payload) values (t.task_id, case when v_new then 'created' else 'changed' end, p_user, jsonb_build_object('changed', to_jsonb(v_changed)));
  end if;
  return tsk_task_json(t.task_id, me);
end $function$;
revoke execute on function public.tsk_save(text, jsonb) from public, anon, authenticated;
grant execute on function public.tsk_save(text, jsonb) to service_role;
update public.app_tools set desc_ru = 'Каждое изделие и где оно: в наличии, в резерве, выдано или в пути.'
 where id = 'inventory' and desc_ru <> 'Каждое изделие и где оно: в наличии, в резерве, выдано или в пути.';
update public.app_tools set desc_en = 'Every piece and where it is: in stock, reserved, out or in transit.'
 where id = 'inventory' and desc_en <> 'Every piece and where it is: in stock, reserved, out or in transit.';
commit;
notify pgrst, 'reload schema';

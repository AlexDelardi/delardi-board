-- Rollback of 20261230_acc_w5_03b1_foundation: back to after wave 5, slice 5.3a. One transaction. Then
-- notify pgrst, 'reload schema';
-- ORDER: 5.3b is undone in reverse: the rollbacks of 03b5, 03b4, 03b3 and 03b2 first, then this one, and only then,
-- if 5.3a is to go too, db/rollback/acc_w5_03a_people_links_rollback.sql. The 5.3a rollback alone no longer works once
-- 5.3b is live (the views below stand on board_users.sells, and the later steps' functions read the links).
--   * DROPPED: the views acc_seller_names and acc_sellers, the functions acc_seller_pick and acc_seller_label, the
--     columns ops_ticket_lines.seller_id and pos_draft_lines.seller_id (with their references and indexes).
--   * acc_person_of, acc_fill_person_links, acc_person_json and acc_save_person go back to their 5.3a texts (copied
--     below from db/functions/ at commit 382b54c), with their rights, and so does pos_ticket_detail (which this step no
--     longer changes and the 03b2 undo already put back: written again, the same text); the seven link triggers back to 5.3a's
--     (on the name columns only; perf_seller_months' only for the split's rows, share_pct is not null).
--   * The months saved the old way (perf_seller_months, share_pct null) lose their links again: their person_id is
--     set to null, as 5.3a left them. That is fine: 5.3a never filled the link on those rows (its trigger skips them),
--     its Performance readers read an empty link by the seller name (perf_month, perf_my), and the name itself is not
--     touched, so Performance shows these months as it did before 5.3b.
--   * Kept: "Sells" as set in Access since (the column is 5.3a's; the history keeps its 'sells' lines, which the
--     page then shows as a field it does not know), the names the triggers wrote beside a link a writer set (each
--     is the linked person's name), and any link filled through acc_person_of's new step (a selling person's sales
--     rep name not on the old seller list; it names the right person, and db/checks/people_links.sql shows it).
--   * access-api and the Access page can stay: an older database ignores "sells" in what it is sent, but sends no
--     "sells" back, so the page shows the Sells tick unticked and a click saves nothing. To avoid that, deploy the
--     access-api and the Access page of before 5.3b (access/ at commit 382b54c) (db/migrations/README.md, 5.3b undo).
-- Safe to run twice.
begin;
set local lock_timeout = '5s';
lock table public.crm_clients, public.ops_tickets, public.ops_ticket_lines, public.pos_drafts, public.pos_draft_lines,
  public.perf_seller_months, public.perf_seller_rules, public.perf_ticket_marks, public.tsk_tasks, public.board_users,
  public.crm_sales_reps, public.crm_rep_aliases
  in access exclusive mode;

-- 1. The views and the two functions
drop view if exists public.acc_seller_names;
drop view if exists public.acc_sellers;
drop function if exists public.acc_seller_pick(text, text);
drop function if exists public.acc_seller_label(uuid);

-- 2. The line links
drop index if exists public.ops_ticket_lines_seller_id_idx;
drop index if exists public.pos_draft_lines_seller_id_idx;
alter table public.ops_ticket_lines drop column if exists seller_id;
alter table public.pos_draft_lines  drop column if exists seller_id;

-- ---------------------------------------------------------------------------------------------------------------
-- 3. The five functions, as they were after 5.3a (db/functions/ at commit 382b54c)
CREATE OR REPLACE FUNCTION public.acc_person_of(p_name text, p_kind text DEFAULT 'person'::text)
 RETURNS uuid
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
-- The person (board_users.id) a name stored as text stands for (wave 5, slice 5.3a). Compared without case and
-- without spaces around it. p_kind says what kind of column the name comes from:
--   'seller' (a seller or a client owner: ops_tickets, pos_drafts, perf_seller_months, perf_seller_rules,
--   perf_ticket_marks, crm_clients) reads the seller list first, because those names were written from it:
--     1. a seller's source name (crm_sales_reps.source_name) -> that row's person;
--     2. an old spelling (crm_rep_aliases.alias) -> its person, or else the person of the seller it names;
--     3. a seller's label (crm_sales_reps.label) -> that row's person;
--     4. a person's own name (board_users.name).
--   'person' (tsk_tasks.owner, written from the list of people): a person's own name first, then 1, 2 and 3.
-- The first step that finds the name decides, even when its answer is no one (a seller with no person): a seller's
-- name is never taken for someone else's. No person (null): an empty name, 'Unassigned' and 'Shared (store)' (the
-- store as a whole), a name no step finds, and a step that finds two different people (it never guesses).
declare
  k text := lower(btrim(coalesce(p_name, '')));
  v uuid[];
  hit boolean;
begin
  if p_kind is null or p_kind not in ('seller', 'person') then
    raise exception 'acc_person_of: the kind is seller or person';
  end if;
  if k in ('', 'unassigned', 'shared (store)') then
    return null;
  end if;
  if p_kind = 'person' then
    select array_agg(u.id) into v from board_users u where lower(btrim(u.name)) = k;
    if v is not null then
      return case when cardinality(v) = 1 then v[1] end;
    end if;
  end if;
  select count(*) > 0, array_agg(distinct r.person_id) filter (where r.person_id is not null) into hit, v
    from crm_sales_reps r where lower(btrim(r.source_name)) = k;
  if hit then
    return case when cardinality(v) = 1 then v[1] end;
  end if;
  select count(*) > 0, array_agg(distinct coalesce(a.person_id, r.person_id)) filter (where coalesce(a.person_id, r.person_id) is not null)
    into hit, v
    from crm_rep_aliases a left join crm_sales_reps r on r.source_name = a.source_name
   where lower(btrim(a.alias)) = k;
  if hit then
    return case when cardinality(v) = 1 then v[1] end;
  end if;
  select count(*) > 0, array_agg(distinct r.person_id) filter (where r.person_id is not null) into hit, v
    from crm_sales_reps r where lower(btrim(r.label)) = k;
  if hit then
    return case when cardinality(v) = 1 then v[1] end;
  end if;
  if p_kind = 'seller' then
    select array_agg(u.id) into v from board_users u where lower(btrim(u.name)) = k;
    if v is not null then
      return case when cardinality(v) = 1 then v[1] end;
    end if;
  end if;
  return null;
end $function$;
revoke execute on function public.acc_person_of(text, text) from public, anon, authenticated;
grant execute on function public.acc_person_of(text, text) to service_role;

CREATE OR REPLACE FUNCTION public.acc_fill_person_links()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
-- Keeps a person link filled from the name beside it (wave 5, slice 5.3a), so that every writer that stores only the
-- name keeps working unchanged. A BEFORE INSERT OR UPDATE OF <name columns> trigger. Its first argument is the kind of
-- name, as acc_person_of takes it ('seller' or 'person'); the others come in pairs: the name column, then its link
-- column (for example 'seller', 'seller', 'seller_id').
--   * a new row whose link is empty takes the person of its name (acc_person_of);
--   * a changed name takes the person of the new name, unless the same statement also set the link itself.
-- It touches nothing else in the row (no "last changed" date).
declare
  n jsonb := to_jsonb(new);
  o jsonb;
  v_set jsonb := '{}'::jsonb;
  i integer := 1;
begin
  if tg_op = 'UPDATE' then
    o := to_jsonb(old);
  end if;
  while i + 1 < tg_nargs loop
    if tg_op = 'INSERT' then
      if n -> tg_argv[i + 1] is null or n -> tg_argv[i + 1] = 'null'::jsonb then
        v_set := v_set || jsonb_build_object(tg_argv[i + 1], acc_person_of(n ->> tg_argv[i], tg_argv[0]));
      end if;
    elsif n -> tg_argv[i] is distinct from o -> tg_argv[i]
          and n -> tg_argv[i + 1] is not distinct from o -> tg_argv[i + 1] then
      v_set := v_set || jsonb_build_object(tg_argv[i + 1], acc_person_of(n ->> tg_argv[i], tg_argv[0]));
    end if;
    i := i + 2;
  end loop;
  if v_set <> '{}'::jsonb then
    new := jsonb_populate_record(new, v_set);
  end if;
  return new;
end $function$;
revoke execute on function public.acc_fill_person_links() from public, anon, authenticated;
grant execute on function public.acc_fill_person_links() to service_role;

CREATE OR REPLACE FUNCTION public.acc_person_json(p_person uuid)
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
  select jsonb_build_object('person_id', u.id, 'name', u.name, 'active', u.active, 'role', u.role, 'rep', u.crm_rep_label,
    'test', u.name ilike 'Claude%' or u.name ilike 'QA %',
    'passcode', case when u.signin_hash like 'none:%' then 'none' when u.passcode_enc is not null then 'viewable' else 'earlier' end, 'passcode_set_at', u.passcode_set_at,
    'last_login', (select max(l.at) from usage_logins l where l.who = u.name),
    'rights', (select jsonb_object_agg(k, coalesce((to_jsonb(u)->>k)::boolean, false)) from unnest(acc_right_keys()) k))
  from board_users u where u.id = p_person
$function$;
revoke execute on function public.acc_person_json(uuid) from public, anon, authenticated;
grant execute on function public.acc_person_json(uuid) to service_role;

CREATE OR REPLACE FUNCTION public.acc_save_person(p_actor text, p_person jsonb, p_hash text DEFAULT NULL::text, p_enc text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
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
    -- a person made without a passcode (a former seller, wave 5 slice 5.3a: sign-in value 'none:...') gets one first
    if v_on and not u.active and u.signin_hash like 'none:%' then raise exception 'Issue a passcode first.'; end if;
    if v_on is distinct from u.active then
      update board_users set active = v_on where id = u.id;
      if not v_on then delete from editor_sessions where display_name = u.name; end if;
      insert into acc_log(actor, person_id, person, action, field, old_value, new_value) values (p_actor, u.id, u.name, 'active', 'active', u.active::text, v_on::text);
    end if;
  end if;
  return acc_person_json(u.id);
end $function$;
revoke execute on function public.acc_save_person(text, jsonb, text, text) from public, anon, authenticated;
grant execute on function public.acc_save_person(text, jsonb, text, text) to service_role;

CREATE OR REPLACE FUNCTION public.pos_ticket_detail(p_ticket uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare t ops_tickets%rowtype;
begin
  select * into t from ops_tickets where ticket_id = p_ticket;
  if not found then return null; end if;
  return jsonb_build_object(
    'ticket', to_jsonb(t) - 'seller_raw' - 'card_no' - 'source_file' - 'seller_id',
    'lines', coalesce((select jsonb_agg((to_jsonb(l) - 'extra' - 'ticket_id')
                                        || jsonb_build_object('seller', l.extra->>'seller') order by l.line_no)
                         from ops_ticket_lines l where l.ticket_id = t.ticket_id), '[]'::jsonb),
    'payments', coalesce((select jsonb_agg(to_jsonb(y) - 'ticket_id' order by y.payment_id)
                            from ops_ticket_payments y where y.ticket_id = t.ticket_id), '[]'::jsonb),
    'client_name', coalesce((select display_name from crm_queue where client_id = t.client_id), t.client_raw));
end $function$;
revoke execute on function public.pos_ticket_detail(uuid) from public, anon, authenticated;
grant execute on function public.pos_ticket_detail(uuid) to service_role;

-- ---------------------------------------------------------------------------------------------------------------
-- 4. The seven link triggers as 5.3a made them
drop trigger if exists ops_tickets_person_links on public.ops_tickets;
create trigger ops_tickets_person_links before insert or update of seller on public.ops_tickets
  for each row execute function public.acc_fill_person_links('seller', 'seller', 'seller_id');
drop trigger if exists pos_drafts_person_links on public.pos_drafts;
create trigger pos_drafts_person_links before insert or update of seller on public.pos_drafts
  for each row execute function public.acc_fill_person_links('seller', 'seller', 'seller_id');
drop trigger if exists perf_seller_months_person_links on public.perf_seller_months;
create trigger perf_seller_months_person_links before insert or update of seller on public.perf_seller_months
  for each row when (new.share_pct is not null) execute function public.acc_fill_person_links('seller', 'seller', 'person_id');
drop trigger if exists perf_seller_rules_person_links on public.perf_seller_rules;
create trigger perf_seller_rules_person_links before insert or update of seller on public.perf_seller_rules
  for each row execute function public.acc_fill_person_links('seller', 'seller', 'person_id');
drop trigger if exists perf_ticket_marks_person_links on public.perf_ticket_marks;
create trigger perf_ticket_marks_person_links before insert or update of seller on public.perf_ticket_marks
  for each row execute function public.acc_fill_person_links('seller', 'seller', 'person_id');
drop trigger if exists crm_clients_person_links on public.crm_clients;
create trigger crm_clients_person_links before insert or update of client_owner, assigned_owner on public.crm_clients
  for each row execute function public.acc_fill_person_links('seller', 'client_owner', 'client_owner_id', 'assigned_owner', 'assigned_owner_id');
drop trigger if exists tsk_tasks_person_links on public.tsk_tasks;
create trigger tsk_tasks_person_links before insert or update of owner on public.tsk_tasks
  for each row execute function public.acc_fill_person_links('person', 'owner', 'owner_id');

-- 5. The months saved the old way: unlinked again (the trigger above fires on the seller name only, so the names stay)
update public.perf_seller_months set person_id = null where share_pct is null and person_id is not null;

-- ---------------------------------------------------------------------------------------------------------------
-- End check: what the step added is gone, and 5.3a's state is back
do $$
declare n integer;
begin
  if to_regclass('public.acc_sellers') is not null or to_regclass('public.acc_seller_names') is not null then
    raise exception 'the seller views: still there';
  end if;
  if to_regprocedure('public.acc_seller_pick(text, text)') is not null or to_regprocedure('public.acc_seller_label(uuid)') is not null then
    raise exception 'acc_seller_pick / acc_seller_label: still there';
  end if;
  select count(*) into n from information_schema.columns
   where table_schema = 'public' and column_name = 'seller_id' and table_name in ('ops_ticket_lines', 'pos_draft_lines');
  if n > 0 then raise exception '% line link column(s) still there', n; end if;
  if exists (select 1 from pg_proc where oid = 'public.acc_person_of(text, text)'::regprocedure and prosrc like '%u.sells%') then
    raise exception 'acc_person_of: not back as it was';
  end if;
  if exists (select 1 from pg_proc where oid = 'public.acc_person_json(uuid)'::regprocedure and prosrc like '%sells%') then
    raise exception 'acc_person_json: not back as it was';
  end if;
  if exists (select 1 from pg_proc where oid = 'public.acc_fill_person_links()'::regprocedure and prosrc like '%board_users%') then
    raise exception 'acc_fill_person_links: not back as it was';
  end if;
  select count(*) into n from pg_trigger t
   where not t.tgisinternal and t.tgfoid = 'public.acc_fill_person_links()'::regprocedure;
  if n <> 7 then raise exception 'the link triggers: % of 7', n; end if;
  if exists (select 1 from public.perf_seller_months where share_pct is null and person_id is not null) then
    raise exception 'a month saved the old way still has a link';
  end if;
end $$;

commit;

-- Rollback of 20261229_acc_w5_03a_people_links: back to before wave 5, slice 5.3a. One transaction. Then
-- notify pgrst, 'reload schema';
-- Once 5.3b is live, this file runs only after the 5.3b rollbacks (03b5 down to 03b1,
-- db/rollback/acc_w5_03b1_foundation_rollback.sql last): alone it stops, because 5.3b's views stand on "Sells".
-- Nothing read the links yet, so no screen, service or page goes back with it (crm-api v15 leaves the two client
-- links out of the card; with the columns gone there is nothing to leave out, so it can stay as it is).
--   * DROPPED: the seven link triggers (*_person_links), the four seller list triggers (crm_sales_reps_person_link,
--     crm_sales_reps_alias_links, crm_rep_aliases_person_link, board_users_seller_list_links), the functions
--     acc_fill_person_links and acc_fill_seller_list_links, the seven link columns (ops_tickets.seller_id,
--     pos_drafts.seller_id, perf_seller_rules.person_id, perf_ticket_marks.person_id, crm_clients.client_owner_id
--     and assigned_owner_id, tsk_tasks.owner_id, with their indexes), crm_sales_reps.person_id and
--     crm_rep_aliases.person_id, the functions acc_person_of and acc_rep_person, and board_users.sells.
--   * acc_person_json, acc_save_person and pos_ticket_detail go back to their texts before this step (copied below
--     from db/functions/ at commit 599a22f), with their rights. A former seller who was given a passcode since shows
--     as "Passcode can be looked up" either way.
--   * The former sellers this step added are deleted: a person is one of them only when every mark the step gave
--     is still there (role 'Former sales executive', switched off, the sign-in value 'none:...', no passcode, no
--     right) and nothing points at them (Access's history, news seen, a manager card). Any other person is kept.
--   * perf_seller_months.person_id existed before: the links the step filled there stay (they name the person the
--     row's seller is, which perf_save_month also writes), except those to a former seller deleted here, which its
--     reference empties (on delete set null).
-- No name column and no "last changed" date is written: dropping a column writes no row.
-- Order of going back: run this file, then reload the REST schema. Safe to run twice.
begin;
set local lock_timeout = '5s';

-- 1. The triggers and their function
drop trigger if exists ops_tickets_person_links on public.ops_tickets;
drop trigger if exists pos_drafts_person_links on public.pos_drafts;
drop trigger if exists perf_seller_months_person_links on public.perf_seller_months;
drop trigger if exists perf_seller_rules_person_links on public.perf_seller_rules;
drop trigger if exists perf_ticket_marks_person_links on public.perf_ticket_marks;
drop trigger if exists crm_clients_person_links on public.crm_clients;
drop trigger if exists tsk_tasks_person_links on public.tsk_tasks;
drop trigger if exists crm_sales_reps_person_link on public.crm_sales_reps;
drop trigger if exists crm_sales_reps_alias_links on public.crm_sales_reps;
drop trigger if exists crm_rep_aliases_person_link on public.crm_rep_aliases;
drop trigger if exists board_users_seller_list_links on public.board_users;
drop function if exists public.acc_fill_person_links();
drop function if exists public.acc_fill_seller_list_links();

-- 2. The link columns (their indexes and references go with them)
alter table public.ops_tickets       drop column if exists seller_id;
alter table public.pos_drafts        drop column if exists seller_id;
alter table public.perf_seller_rules drop column if exists person_id;
alter table public.perf_ticket_marks drop column if exists person_id;
alter table public.crm_clients       drop column if exists client_owner_id;
alter table public.crm_clients       drop column if exists assigned_owner_id;
alter table public.tsk_tasks         drop column if exists owner_id;
alter table public.crm_sales_reps    drop column if exists person_id;
alter table public.crm_rep_aliases   drop column if exists person_id;
drop function if exists public.acc_person_of(text, text);
drop function if exists public.acc_person_of(text);
drop function if exists public.acc_rep_person(text, text);

-- 3. The former sellers this step added (only while "sells" still marks them)
do $$
begin
  if exists (select 1 from information_schema.columns
              where table_schema = 'public' and table_name = 'board_users' and column_name = 'sells') then
    delete from public.board_users u
     where u.role = 'Former sales executive' and not u.active and u.sells
       and u.signin_hash like 'none:%' and u.passcode_enc is null and u.passcode_set_at is null
       and not exists (select 1 from jsonb_each(to_jsonb(u)) e where e.key like 'can\_%' and e.value = 'true'::jsonb)
       and not exists (select 1 from public.acc_log l where l.person_id = u.id)
       and not exists (select 1 from public.app_news_seen s where s.person_id = u.id)
       and not exists (select 1 from public.perf_manager_cards c where c.person_id = u.id);
  end if;
end $$;

-- 4. "Sells"
alter table public.board_users drop column if exists sells;

-- ---------------------------------------------------------------------------------------------------------------
-- 5. The three functions the step changed, as they were before it (db/functions/ at commit 599a22f)
CREATE OR REPLACE FUNCTION public.acc_person_json(p_person uuid)
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
  select jsonb_build_object('person_id', u.id, 'name', u.name, 'active', u.active, 'role', u.role, 'rep', u.crm_rep_label,
    'test', u.name ilike 'Claude%' or u.name ilike 'QA %',
    'passcode', case when u.passcode_enc is not null then 'viewable' else 'earlier' end, 'passcode_set_at', u.passcode_set_at,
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
    'ticket', to_jsonb(t) - 'seller_raw' - 'card_no' - 'source_file',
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
-- End check: what the step added is gone
do $$
declare n integer;
begin
  if to_regprocedure('public.acc_person_of(text, text)') is not null or to_regprocedure('public.acc_person_of(text)') is not null then
    raise exception 'acc_person_of: still there';
  end if;
  if to_regprocedure('public.acc_rep_person(text, text)') is not null then raise exception 'acc_rep_person: still there'; end if;
  if to_regprocedure('public.acc_fill_person_links()') is not null then raise exception 'acc_fill_person_links: still there'; end if;
  if to_regprocedure('public.acc_fill_seller_list_links()') is not null then raise exception 'acc_fill_seller_list_links: still there'; end if;
  if exists (select 1 from pg_proc where oid = 'public.pos_ticket_detail(uuid)'::regprocedure and prosrc like '%seller_id%') then
    raise exception 'pos_ticket_detail: not back as it was';
  end if;
  if exists (select 1 from pg_proc where oid = 'public.acc_person_json(uuid)'::regprocedure and prosrc like '%none:%') then
    raise exception 'acc_person_json: not back as it was';
  end if;
  select count(*) into n from information_schema.columns
   where table_schema = 'public'
     and (table_name, column_name) in (('board_users', 'sells'), ('crm_sales_reps', 'person_id'), ('crm_rep_aliases', 'person_id'),
          ('ops_tickets', 'seller_id'), ('pos_drafts', 'seller_id'), ('perf_seller_rules', 'person_id'),
          ('perf_ticket_marks', 'person_id'), ('crm_clients', 'client_owner_id'), ('crm_clients', 'assigned_owner_id'),
          ('tsk_tasks', 'owner_id'));
  if n > 0 then raise exception '% column(s) of the step still there', n; end if;
  select count(*) into n from pg_trigger where not tgisinternal
   and (tgname like '%\_person\_links' or tgname in ('crm_sales_reps_person_link', 'crm_sales_reps_alias_links',
                                                      'crm_rep_aliases_person_link', 'board_users_seller_list_links'));
  if n > 0 then raise exception '% link trigger(s) still there', n; end if;
end $$;

commit;

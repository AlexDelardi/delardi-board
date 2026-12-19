-- The structure of the database (schema public) as it is now: tables, views, functions, sequences, triggers,
-- indexes, and who may use what. Written by db/dev/refresh_baseline.sh from the local test database. What was
-- checked when it was written: the fingerprint line of that database (qa/drift.sh) equalled
-- db/checks/drift.expected, and that line equalled the row production gave to db/checks/drift.sql when it was
-- last read, on 2026-12-19 (db/checks/drift.production). Production itself was not read by the script.
-- Do not edit by hand: a change is a migration in db/migrations/, and a function's text is changed in its file
-- in db/functions/ (db/README.md).
-- The schema "extensions" with pg_trgm, and the roles named here, must exist before this file is loaded
-- (db/dev/local_db.sh makes them).

--
-- PostgreSQL database dump
--



SET statement_timeout = 0;
SET lock_timeout = 0;
SET idle_in_transaction_session_timeout = 0;
SET client_encoding = 'UTF8';
SET standard_conforming_strings = on;
SELECT pg_catalog.set_config('search_path', '', false);
SET check_function_bodies = false;
SET xmloption = content;
SET client_min_messages = warning;
SET row_security = off;

--
-- Name: pg_trgm; Type: EXTENSION; Schema: -; Owner: -
--

CREATE EXTENSION IF NOT EXISTS pg_trgm WITH SCHEMA extensions;


--
-- Name: EXTENSION pg_trgm; Type: COMMENT; Schema: -; Owner: -
--

COMMENT ON EXTENSION pg_trgm IS 'text similarity measurement and index searching based on trigrams';


--
-- Name: crm_flag; Type: DOMAIN; Schema: public; Owner: -
--

CREATE DOMAIN public.crm_flag AS text
	CONSTRAINT crm_flag_check CHECK ((VALUE = ANY (ARRAY['client'::text, 'delardi'::text, 'agreed'::text, 'rule'::text, 'manual'::text, 'gap'::text, 'conflict'::text, 'none'::text])));


--
-- Name: stk_row; Type: TYPE; Schema: public; Owner: -
--

CREATE TYPE public.stk_row AS (
	piece_id uuid,
	serial text,
	barcode text,
	brand text,
	article text,
	collection text,
	model_name text,
	colour text,
	size text,
	category text,
	state text,
	state_since timestamp with time zone,
	price_uzs numeric
);


--
-- Name: acc_keep_last_admin(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.acc_keep_last_admin() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
begin
  -- Only a change that takes an active administrator out of the role matters.
  if old.active and old.can_manage_access
     and not (tg_op = 'UPDATE' and new.active and new.can_manage_access) then
    perform pg_advisory_xact_lock(hashtext('board_users_keep_last_admin'));
    if not exists (select 1 from public.board_users where active and can_manage_access) then
      raise exception 'This is the last administrator. Give the right to someone else first.' using errcode = 'P0001';
    end if;
  end if;
  return null;
end $$;


--
-- Name: acc_logins(text, integer); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.acc_logins(p_actor text, p_days integer DEFAULT 30) RETURNS jsonb
    LANGUAGE plpgsql STABLE SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
declare me jsonb := acc_me(p_actor);
begin
  if not (me->>'logins')::boolean then raise exception 'This account does not have access to the login log.'; end if;
  return usage_report(p_days);
end $$;


--
-- Name: acc_me(text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.acc_me(p_actor text) RETURNS jsonb
    LANGUAGE plpgsql STABLE SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
declare u board_users%rowtype;
begin
  select * into u from board_users where name = p_actor and active;
  if not found or not u.can_manage_access then raise exception 'This account does not have access to the Access tool.'; end if;
  return jsonb_build_object('name', u.name, 'person_id', u.id, 'logins', u.can_view_logins);
end $$;


--
-- Name: acc_passcode(text, uuid); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.acc_passcode(p_actor text, p_person uuid) RETURNS text
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
declare me jsonb := acc_me(p_actor); u board_users%rowtype;
begin
  select * into u from board_users where id = p_person;
  if not found then raise exception 'That person was not found.'; end if;
  if u.passcode_enc is null then raise exception 'This passcode was set earlier and cannot be shown. Issue a new one.'; end if;
  insert into acc_log(actor, person_id, person, action) values (p_actor, u.id, u.name, 'passcode_view');
  return u.passcode_enc;
end $$;


--
-- Name: acc_person_json(uuid); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.acc_person_json(p_person uuid) RETURNS jsonb
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
  select jsonb_build_object('person_id', u.id, 'name', u.name, 'active', u.active, 'role', u.role, 'rep', u.crm_rep_label,
    'test', u.name ilike 'Claude%' or u.name ilike 'QA %',
    'passcode', case when u.passcode_enc is not null then 'viewable' else 'earlier' end, 'passcode_set_at', u.passcode_set_at,
    'last_login', (select max(l.at) from usage_logins l where l.who = u.name),
    'rights', (select jsonb_object_agg(k, coalesce((to_jsonb(u)->>k)::boolean, false)) from unnest(acc_right_keys()) k))
  from board_users u where u.id = p_person
$$;


--
-- Name: acc_right_keys(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.acc_right_keys() RETURNS text[]
    LANGUAGE sql IMMUTABLE
    SET search_path TO 'public', 'pg_temp'
    AS $$
  select array[
    'can_view_crm', 'can_edit_crm', 'can_view_all_cockpits', 'can_export_crm', 'can_import_crm',
    'can_view_catalogue', 'can_manage_catalogue',
    'can_view_sales', 'can_post_sales', 'can_void_sales', 'can_manage_till',
    'can_view_stock', 'can_manage_stock', 'can_edit_stock', 'can_view_cost',
    'can_view_performance', 'can_edit_performance', 'can_view_manager_kpis', 'can_view_my_performance',
    'can_use_floor_tasks', 'can_use_backoffice_tasks', 'can_manage_tasks', 'can_view_sensitive', 'can_view_email_suggestions',
    'can_manage_access', 'can_view_logins']
$$;


--
-- Name: acc_save_person(text, jsonb, text, text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.acc_save_person(p_actor text, p_person jsonb, p_hash text DEFAULT NULL::text, p_enc text DEFAULT NULL::text) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $_$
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
end $_$;


--
-- Name: acc_set_passcode(text, uuid, text, text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.acc_set_passcode(p_actor text, p_person uuid, p_hash text, p_enc text) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
declare me jsonb := acc_me(p_actor); u board_users%rowtype;
begin
  if coalesce(p_hash, '') = '' or coalesce(p_enc, '') = '' then raise exception 'A passcode is needed.'; end if;
  select * into u from board_users where id = p_person for update;
  if not found then raise exception 'That person was not found.'; end if;
  if exists (select 1 from board_users where signin_hash = p_hash and id <> p_person) then raise exception 'That passcode is already in use. Generate another.'; end if;
  update board_users set signin_hash = p_hash, passcode_enc = p_enc, passcode_set_at = now() where id = p_person;
  delete from editor_sessions where display_name = u.name;
  insert into acc_log(actor, person_id, person, action) values (p_actor, u.id, u.name, 'passcode');
  return acc_person_json(p_person);
end $$;


--
-- Name: acc_set_right(text, uuid, text, boolean); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.acc_set_right(p_actor text, p_person uuid, p_right text, p_on boolean) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $_$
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
end $_$;


--
-- Name: acc_snapshot(text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.acc_snapshot(p_actor text) RETURNS jsonb
    LANGUAGE plpgsql STABLE SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
declare me jsonb := acc_me(p_actor);
begin
  return jsonb_build_object('me', me, 'rights', to_jsonb(acc_right_keys()),
    'people', coalesce((select jsonb_agg(acc_person_json(u.id) order by u.active desc, u.created_at, u.name) from board_users u), '[]'),
    'history', coalesce((select jsonb_agg(to_jsonb(h) order by h.at desc, h.log_id desc) from (
        select log_id, at, actor, person_id, person, action, field, old_value, new_value from acc_log order by at desc, log_id desc limit 200) h), '[]'));
end $$;


--
-- Name: acc_switch_off(text, uuid, uuid); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.acc_switch_off(p_actor text, p_person uuid, p_take uuid DEFAULT NULL::uuid) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
declare
  me jsonb := acc_me(p_actor); u board_users%rowtype; k board_users%rowtype; v_take text; v_rights jsonb; r record;
  v_name text; v_owner text; v_helper text; v_changed text[];
  v_moved integer := 0; v_unassigned integer := 0; v_cleared integer := 0; v_person jsonb;
begin
  select * into u from board_users where id = p_person for update;
  if not found then raise exception 'That person was not found.'; end if;
  if u.id = (me->>'person_id')::uuid then raise exception 'You cannot switch yourself off.'; end if;
  if p_take is not null then
    if p_take = u.id then raise exception 'A person cannot take their own tasks. Choose someone else.'; end if;
    select * into k from board_users where id = p_take for share;
    if not found then raise exception 'The person to take the tasks was not found.'; end if;
    if not k.active then raise exception 'That person is switched off and cannot take tasks. Choose someone else.'; end if;
    if not (k.can_use_floor_tasks or k.can_use_backoffice_tasks) then
      raise exception 'That person does not use the task tracker. Choose someone else.';
    end if;
    v_take := k.name; v_rights := tsk_me(k.name);
  end if;
  v_name := lower(btrim(u.name));

  for r in select t.task_id, t.owner, t.helper, t.sensitive, s.ribbon from tsk_tasks t join tsk_scopes s on s.scope_id = t.scope_id
            where not t.archived and t.status <> 'done' and (lower(btrim(t.owner)) = v_name or lower(btrim(t.helper)) = v_name)
            order by t.task_id for update of t loop
    v_owner := r.owner; v_helper := r.helper; v_changed := '{}';
    if lower(btrim(r.owner)) = v_name then
      if v_take is not null and tsk_can_see(v_rights, r.ribbon, r.sensitive) then
        v_owner := v_take; v_moved := v_moved + 1;
      else
        v_owner := null; v_unassigned := v_unassigned + 1;
      end if;
      v_changed := array_append(v_changed, 'owner'::text);
    end if;
    if lower(btrim(r.helper)) = v_name then
      v_helper := null; v_changed := array_append(v_changed, 'helper'::text); v_cleared := v_cleared + 1;
    elsif v_owner is not null and v_owner is distinct from r.owner and lower(btrim(v_helper)) = lower(btrim(v_owner)) then
      -- the taker was helping on this task and now owns it: nobody helps themself
      v_helper := null; v_changed := array_append(v_changed, 'helper'::text);
    end if;
    update tsk_tasks set owner = v_owner, helper = v_helper, updated_at = now() where task_id = r.task_id;
    insert into tsk_log(task_id, action, actor, payload) values (r.task_id, 'changed', p_actor, jsonb_build_object('changed', to_jsonb(v_changed)));
  end loop;

  v_person := acc_save_person(p_actor, jsonb_build_object('person_id', u.id, 'active', false));
  return jsonb_build_object('person', v_person, 'moved', v_moved, 'unassigned', v_unassigned, 'helper_cleared', v_cleared);
end $$;


--
-- Name: acc_tasks_of(text, uuid, uuid); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.acc_tasks_of(p_actor text, p_person uuid, p_take uuid DEFAULT NULL::uuid) RETURNS jsonb
    LANGUAGE plpgsql STABLE SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
declare me jsonb := acc_me(p_actor); k board_users%rowtype; v_name text; v_out jsonb;
begin
  select lower(btrim(name)) into v_name from board_users where id = p_person;
  if not found then raise exception 'That person was not found.'; end if;
  v_out := jsonb_build_object(
    'owns',  (select count(*) from tsk_tasks t where not t.archived and t.status <> 'done' and lower(btrim(t.owner)) = v_name),
    'helps', (select count(*) from tsk_tasks t where not t.archived and t.status <> 'done' and lower(btrim(t.helper)) = v_name));
  if p_take is not null then
    if p_take = p_person then raise exception 'A person cannot take their own tasks. Choose someone else.'; end if;
    select * into k from board_users where id = p_take;
    if not found then raise exception 'The person to take the tasks was not found.'; end if;
    if not k.active then raise exception 'That person is switched off and cannot take tasks. Choose someone else.'; end if;
    if not (k.can_use_floor_tasks or k.can_use_backoffice_tasks) then
      raise exception 'That person does not use the task tracker. Choose someone else.';
    end if;
    v_out := v_out || jsonb_build_object('cannot_see',
      (select count(*) from tsk_tasks t join tsk_scopes s on s.scope_id = t.scope_id
        where not t.archived and t.status <> 'done' and lower(btrim(t.owner)) = v_name
          and not tsk_can_see(tsk_me(k.name), s.ribbon, t.sensitive)));
  end if;
  return v_out;
end $$;


--
-- Name: app_news_check(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.app_news_check() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
declare v text;
begin
  foreach v in array coalesce(new.tools, '{}') loop
    if v is null or tool_id(v) is distinct from v then
      raise exception 'Announcement: "%" is not a tool id.', coalesce(v, '');
    end if;
  end loop;
  return new;
end $$;


--
-- Name: app_tools_check(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.app_tools_check() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $_$
declare v text; v_old text := case when tg_op = 'UPDATE' then old.id else new.id end;
begin
  foreach v in array new.open_rights loop
    if not exists (select 1 from information_schema.columns c
                    where c.table_schema = 'public' and c.table_name = 'board_users' and c.column_name = v and c.data_type = 'boolean') then
      raise exception 'Tool %: "%" is not a true/false right of a person.', new.id, v;
    end if;
  end loop;
  if new.id in ('home', 'crm_edit', 'catalogue_manage') then
    raise exception 'Tool %: that name is taken and cannot be a tool.', new.id;
  end if;
  if exists (select 1 from public.app_tools t where t.id <> v_old and new.id = any (t.aliases)) then
    raise exception 'Tool %: that id is already an alias of another tool.', new.id;
  end if;
  if (select count(distinct a) from unnest(new.aliases) a) <> coalesce(cardinality(new.aliases), 0) then
    raise exception 'Tool %: an alias is listed twice.', new.id;
  end if;
  foreach v in array new.aliases loop
    if v is null or v !~ '^[a-z]{2,20}$' then
      raise exception 'Tool %: alias "%" must be 2 to 20 lower-case letters.', new.id, coalesce(v, '');
    end if;
    if v in ('home', 'crm_edit', 'catalogue_manage') then
      raise exception 'Tool %: alias "%" is taken and cannot be used.', new.id, v;
    end if;
    if v = new.id or exists (select 1 from public.app_tools t where t.id <> v_old and (t.id = v or v = any (t.aliases))) then
      raise exception 'Tool %: alias "%" is already the id or alias of a tool.', new.id, v;
    end if;
  end loop;
  return new;
end $_$;


--
-- Name: cat_apply_incoming(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.cat_apply_incoming() RETURNS integer
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
declare n integer; r record;
begin
  -- 1. a shipped reference that is another size of a design we have: attach to that model, size on the piece
  update cat_incoming i set model_id = x.model_id, variant_id = x.variant_id, size = coalesce(i.size, x.size)
  from (select i2.serial, coalesce(al.model_id, sib.model_id) model_id, coalesce(al.variant_id, sib.variant_id) variant_id,
               cat_size_from_ref(i2.article) size
        from cat_incoming i2
        left join cat_article_alias al on upper(al.article) = upper(i2.article)
        left join lateral (select v.model_id, v.variant_id from cat_variants v join cat_models m using (model_id)
                           join cat_size_coded_brands b on b.brand = m.brand
                           where left(m.model_id, length(m.model_id)-3) = left(i2.article, length(i2.article)-3)
                             and m.model_id <> i2.article
                             and split_part(v.variant_id, '-', 2) = split_part(i2.variant_id, '-', 2)
                           order by m.in_stock desc, m.model_id limit 1) sib on true
        where not exists (select 1 from cat_variants v where v.variant_id = i2.variant_id)
          and coalesce(al.model_id, sib.model_id) is not null) x
  where x.serial = i.serial;
  -- 2. a reference not in the catalogue at all: copy the model from clone_from (kept for brands without size codes)
  for r in select distinct i.model_id, i.variant_id, i.clone_from, tv.model_id as tmodel
           from cat_incoming i join cat_variants tv on tv.variant_id = i.clone_from
           where i.clone_from is not null and not exists (select 1 from cat_variants v where v.variant_id = i.variant_id) loop
    if not exists (select 1 from cat_models where model_id = r.model_id) then
      insert into cat_models select (jsonb_populate_record(null::cat_models, to_jsonb(m) || jsonb_build_object(
          'model_id', r.model_id, 'article', r.model_id, 'in_stock', false, 'qty_stock', 0,
          'price_min_uzs', null, 'price_max_uzs', null, 'variant_count', 1, 'arrival_years', '{}'::int[],
          'latest_arrival_year', null, 'updated_at', now(),
          'to_order', false, 'order_price_min_uzs', null, 'order_price_max_uzs', null, 'avail_rank', 3,
          'gone_since', null, 'hidden', false))).*   -- the copy is a design that is shipping, whatever the template is
        from cat_models m where m.model_id = r.tmodel;
    end if;
    insert into cat_variants select (jsonb_populate_record(null::cat_variants, to_jsonb(v) || jsonb_build_object(
        'variant_id', r.variant_id, 'model_id', r.model_id, 'in_stock', false, 'qty_stock', 0, 'qty_in', 0, 'qty_sold', 0,
        'price_uzs', null, 'arrival_years', '{}'::int[], 'updated_at', now(),
        'to_order', false, 'order_price_uzs', null, 'order_sizes', null, 'to_order_since', null, 'to_order_by', null))).*
      from cat_variants v where v.variant_id = r.clone_from;
    insert into cat_attributes(variant_id, key, value, value_num, flag, import_run)
      select r.variant_id, a.key, a.value, a.value_num, a.flag, a.import_run from cat_attributes a
      where a.variant_id = r.clone_from and a.key not in ('receipt_name', 'ring_size');
  end loop;
  -- 3. counts: shipped pieces whose serial is not in stock yet
  update cat_variants v set qty_transit = coalesce((select count(*) from cat_incoming i
      where i.variant_id = v.variant_id and not exists (select 1 from cat_pieces p where p.serial = i.serial)), 0)
    where v.qty_transit <> coalesce((select count(*) from cat_incoming i
      where i.variant_id = v.variant_id and not exists (select 1 from cat_pieces p where p.serial = i.serial)), 0);
  update cat_models m set qty_transit = coalesce((select sum(v.qty_transit) from cat_variants v where v.model_id = m.model_id), 0)
    where m.qty_transit <> coalesce((select sum(v.qty_transit) from cat_variants v where v.model_id = m.model_id), 0);
  select count(*) into n from cat_variants where qty_transit > 0;
  return n;
end $$;


--
-- Name: cat_apply_overlay(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.cat_apply_overlay() RETURNS integer
    LANGUAGE sql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$ select public.cat_apply_overlay(null::text[]); $$;


--
-- Name: cat_apply_overlay(text[]); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.cat_apply_overlay(p_models text[]) RETURNS integer
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
declare n integer; r record; added int;
  -- the colours of the designs in scope (null: every colour)
  v_vars text[] := case when p_models is not null then array(select cv.variant_id from cat_variants cv where cv.model_id = any(p_models)) end;
begin
  -- keys each model gains for the first time (for completeness)
  create temp table _ov_new on commit drop as
    select v.model_id, count(distinct o.key) filter (where a.key is null) n_new
    from cat_overlay o join cat_variants v using (variant_id)
    left join cat_attributes a on a.variant_id = o.variant_id and a.key = o.key
    join cat_models m on m.model_id = v.model_id
    join cat_expected_keys e on e.category = m.category and e.key = o.key
    where p_models is null or v.model_id = any(p_models)
    group by v.model_id;
  delete from cat_attributes a using cat_overlay o where a.variant_id = o.variant_id and a.key = o.key
    and (v_vars is null or o.variant_id = any(v_vars));
  insert into cat_attributes(variant_id, key, value, value_num, flag, import_run)
    select o.variant_id, o.key, o.value, o.value_num, o.flag, null
    from cat_overlay o join cat_variants v using (variant_id)
    where p_models is null or v.model_id = any(p_models);
  get diagnostics n = row_count;
  -- model columns that mirror attributes
  update cat_models m set
    name_en = coalesce((select o.value from cat_overlay o join cat_variants v using (variant_id) where v.model_id = m.model_id and o.key = 'name_en' limit 1), m.name_en),
    name_ru = coalesce((select o.value from cat_overlay o join cat_variants v using (variant_id) where v.model_id = m.model_id and o.key = 'name_ru' limit 1), m.name_ru),
    model_name = coalesce((select o.value from cat_overlay o join cat_variants v using (variant_id) where v.model_id = m.model_id and o.key = 'model_name' limit 1), m.model_name),
    collection = coalesce((select o.value from cat_overlay o join cat_variants v using (variant_id) where v.model_id = m.model_id and o.key = 'collection' limit 1), m.collection),
    subcategory = coalesce((select o.value from cat_overlay o join cat_variants v using (variant_id) where v.model_id = m.model_id and o.key = 'subcategory' limit 1), m.subcategory)
  where m.model_id in (select v.model_id from cat_overlay o join cat_variants v using (variant_id))
    and (p_models is null or m.model_id = any(p_models));
  -- sources
  update cat_variants v set sources = (select array_agg(distinct s) from unnest(coalesce(v.sources, '{}') ||
      (select array_agg(distinct split_part(o.source, ', p.', 1)) from cat_overlay o where o.variant_id = v.variant_id)) s)
  where v.variant_id in (select variant_id from cat_overlay) and (v_vars is null or v.variant_id = any(v_vars));
  -- completeness, crucial gaps, unconfirmed marks
  update cat_models m set
    completeness = least(100, m.completeness + round(100.0 * x.n_new / 33)),
    missing_crucial = coalesce((select array_agg(e.key order by e.sort_order) from cat_expected_keys e
        where e.category = m.category and e.crucial and not exists (select 1 from cat_attributes a join cat_variants v using (variant_id)
          where v.model_id = m.model_id and a.key = e.key)), '{}'),
    has_unconfirmed = exists (select 1 from cat_attributes a join cat_variants v using (variant_id)
          where v.model_id = m.model_id and a.flag = 'unconfirmed')
  from _ov_new x where x.model_id = m.model_id;
  -- unconfirmed marks for every design the overlay touches (corrections carry their own flag)
  update cat_models m set has_unconfirmed = x.h
    from (select m2.model_id, exists (select 1 from cat_attributes a join cat_variants v using (variant_id)
                                       where v.model_id = m2.model_id and a.flag = 'unconfirmed') h
            from cat_models m2
           where m2.model_id in (select v.model_id from cat_overlay o join cat_variants v using (variant_id))
             and (p_models is null or m2.model_id = any(p_models))) x
  where m.model_id = x.model_id and m.has_unconfirmed is distinct from x.h;
  -- v2 facet cache: refresh after a floor edit, but not when cat_load already
  -- owns the transaction (it sets cat.skip_v2 and rebuilds once at its end).
  if coalesce(current_setting('cat.skip_v2', true), 'off') <> 'on' then
    perform cat_rebuild_facets_v2_safe();
  end if;
  return n;
end $$;


--
-- Name: cat_avail_rank(boolean, integer, boolean); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.cat_avail_rank(p_in_stock boolean, p_qty_transit integer, p_to_order boolean) RETURNS smallint
    LANGUAGE sql IMMUTABLE SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
  select (case when coalesce(p_in_stock, false) then 0 when coalesce(p_qty_transit, 0) > 0 then 1
               when coalesce(p_to_order, false) then 2 else 3 end)::smallint;
$$;


--
-- Name: cat_clear_new(text, text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.cat_clear_new(p_model text, p_actor text) RETURNS void
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
begin
  if not ops_has_right(p_actor, 'manage_catalogue') then raise exception 'Your account cannot change the catalogue.'; end if;
  update cat_models set is_new = false, updated_at = now() where model_id = p_model and is_new;
end $$;


--
-- Name: cat_filter_match_v2(jsonb, jsonb, text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.cat_filter_match_v2(c jsonb, f jsonb, skip text DEFAULT ''::text) RETURNS boolean
    LANGUAGE sql IMMUTABLE
    SET search_path TO ''
    AS $$
select (skip='category' or ((f->'category' is null or f->'category'='null'::jsonb or f->'category'='[]'::jsonb or exists(select 1 from jsonb_array_elements(case when jsonb_typeof(f->'category')='array' then f->'category' else jsonb_build_array(f->'category') end) x where (c->'category') @> jsonb_build_array(x.value)))) is true)
 and (skip='types' or ((f->'types' is null or f->'types'='null'::jsonb or f->'types'='[]'::jsonb or exists(select 1 from jsonb_array_elements(case when jsonb_typeof(f->'types')='array' then f->'types' else jsonb_build_array(f->'types') end) x where (c->'types') @> jsonb_build_array(x.value)))) is true)
 and (skip='brands' or ((f->'brands' is null or f->'brands'='null'::jsonb or f->'brands'='[]'::jsonb or exists(select 1 from jsonb_array_elements(case when jsonb_typeof(f->'brands')='array' then f->'brands' else jsonb_build_array(f->'brands') end) x where (c->'brands') @> jsonb_build_array(x.value)))) is true)
 and (skip='collections' or ((f->'collections' is null or f->'collections'='null'::jsonb or f->'collections'='[]'::jsonb or exists(select 1 from jsonb_array_elements(case when jsonb_typeof(f->'collections')='array' then f->'collections' else jsonb_build_array(f->'collections') end) x where (c->'collections') @> jsonb_build_array(x.value)))) is true)
 and (skip='availability' or ((f->'availability' is null or f->'availability'='null'::jsonb or f->'availability'='[]'::jsonb or f->'availability'='"all"'::jsonb or exists(select 1 from jsonb_array_elements(case when jsonb_typeof(f->'availability')='array' then f->'availability' else jsonb_build_array(f->'availability') end) x where (c->'availability') @> jsonb_build_array(x.value)))) is true)
 and (skip='materials' or ((f->'materials' is null or f->'materials'='null'::jsonb or f->'materials'='[]'::jsonb or exists(select 1 from jsonb_array_elements(case when jsonb_typeof(f->'materials')='array' then f->'materials' else jsonb_build_array(f->'materials') end) x where (c->'materials') @> jsonb_build_array(x.value)))) is true)
 and (skip='stone_types' or ((f->'stone_types' is null or f->'stone_types'='null'::jsonb or f->'stone_types'='[]'::jsonb or exists(select 1 from jsonb_array_elements(case when jsonb_typeof(f->'stone_types')='array' then f->'stone_types' else jsonb_build_array(f->'stone_types') end) x where (c->'stone_types') @> jsonb_build_array(x.value)))) is true)
 and (skip='stone_presence' or ((f->'stone_presence' is null or f->'stone_presence'='null'::jsonb or f->'stone_presence'='[]'::jsonb or exists(select 1 from jsonb_array_elements(case when jsonb_typeof(f->'stone_presence')='array' then f->'stone_presence' else jsonb_build_array(f->'stone_presence') end) x where (c->'stone_presence') @> jsonb_build_array(x.value)))) is true)
 and (skip='movements' or ((f->'movements' is null or f->'movements'='null'::jsonb or f->'movements'='[]'::jsonb or exists(select 1 from jsonb_array_elements(case when jsonb_typeof(f->'movements')='array' then f->'movements' else jsonb_build_array(f->'movements') end) x where (c->'movements') @> jsonb_build_array(x.value)))) is true)
 and (skip='sizes' or ((f->'sizes' is null or f->'sizes'='null'::jsonb or f->'sizes'='[]'::jsonb or exists(select 1 from jsonb_array_elements(case when jsonb_typeof(f->'sizes')='array' then f->'sizes' else jsonb_build_array(f->'sizes') end) x where (c->'sizes') @> jsonb_build_array(x.value)))) is true)
 and (skip='genders' or ((f->'genders' is null or f->'genders'='null'::jsonb or f->'genders'='[]'::jsonb or exists(select 1 from jsonb_array_elements(case when jsonb_typeof(f->'genders')='array' then f->'genders' else jsonb_build_array(f->'genders') end) x where (c->'genders') @> jsonb_build_array(x.value)))) is true)
 and (skip='case_diameters_mm' or (((coalesce(jsonb_array_length(f->'case_diameters_mm'),0)=0 and not coalesce((f->>'case_unspecified')::boolean,false)) or ((c->'case_diameters_mm') <@ (f->'case_diameters_mm') and (c->'case_diameters_mm') <> '[]'::jsonb) or (coalesce((f->>'case_unspecified')::boolean,false) and (c->'case_diameters_mm')='[]'::jsonb))) is true)
 and (skip='price' or (((f->>'price_min_uzs' is null or (c->>'price')::numeric >= (f->>'price_min_uzs')::numeric) and (f->>'price_max_uzs' is null or (c->>'price')::numeric <= (f->>'price_max_uzs')::numeric))) is true)
 and (((not coalesce((f->>'incomplete')::boolean,false) or (c->>'incomplete')::boolean)) is true)
 and ((not exists(select 1 from regexp_split_to_table(lower(coalesce(f->>'q','')), '\s+') w where w<>'' and case when (c->'known_serials') ? w then coalesce(c->>'serial','')<>w else position(w in c->>'search')=0 end)) is true)
$$;


--
-- Name: cat_filter_v2(jsonb); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.cat_filter_v2(p_request jsonb) RETURNS jsonb
    LANGUAGE sql STABLE
    SET search_path TO ''
    AS $$
with normalised as materialized (select * from public.cat_filter_candidates_v2),
size_catalog as materialized (select size_key,size_meta from public.cat_size_options),
input as (
  select p_request->'filters' f
),
request as (
  select f || jsonb_build_object('sizes',coalesce((select jsonb_agg(e.value order by e.value) from jsonb_array_elements(f->'sizes') e where not exists (
    select 1 from size_catalog sc where to_jsonb(sc.size_key)=e.value and (
      (f->>'category' is not null and f->>'category'<>'jewellery') or
      (jsonb_array_length(f->'types')>0 and not (f->'types') @> jsonb_build_array(sc.size_meta->'product_type'))
    ))),'[]'::jsonb)) f,
    coalesce((select jsonb_agg(jsonb_build_object('field','sizes','removed',e.value,'reason','incompatible_type')) from jsonb_array_elements(f->'sizes') e where exists (
      select 1 from size_catalog sc where to_jsonb(sc.size_key)=e.value and (
        (f->>'category' is not null and f->>'category'<>'jewellery') or
        (jsonb_array_length(f->'types')>0 and not (f->'types') @> jsonb_build_array(sc.size_meta->'product_type'))
      ))),'[]'::jsonb) adjustments
  from input
),
facts as materialized (
  select n.model_id,n.variant_id,n.sort_order,n.origin,n.price,n.size_meta,n.size_key,
    n.c || jsonb_build_object('known_serials',(select coalesce(jsonb_agg(distinct p.serial),'[]'::jsonb) from public.cat_filter_candidates_v2 p
      where p.serial in (select regexp_split_to_table(lower((select f->>'q' from request)),'\s+')))) c
  from normalised n
),
checks as materialized (select facts.*,array_remove(array[case when ((f->'category' is null or f->'category'='null'::jsonb or f->'category'='[]'::jsonb or exists(select 1 from jsonb_array_elements(case when jsonb_typeof(f->'category')='array' then f->'category' else jsonb_build_array(f->'category') end) x where (c->'category') @> jsonb_build_array(x.value)))) is not true then 'category'::text end,
case when ((f->'types' is null or f->'types'='null'::jsonb or f->'types'='[]'::jsonb or exists(select 1 from jsonb_array_elements(case when jsonb_typeof(f->'types')='array' then f->'types' else jsonb_build_array(f->'types') end) x where (c->'types') @> jsonb_build_array(x.value)))) is not true then 'types'::text end,
case when ((f->'brands' is null or f->'brands'='null'::jsonb or f->'brands'='[]'::jsonb or exists(select 1 from jsonb_array_elements(case when jsonb_typeof(f->'brands')='array' then f->'brands' else jsonb_build_array(f->'brands') end) x where (c->'brands') @> jsonb_build_array(x.value)))) is not true then 'brands'::text end,
case when ((f->'collections' is null or f->'collections'='null'::jsonb or f->'collections'='[]'::jsonb or exists(select 1 from jsonb_array_elements(case when jsonb_typeof(f->'collections')='array' then f->'collections' else jsonb_build_array(f->'collections') end) x where (c->'collections') @> jsonb_build_array(x.value)))) is not true then 'collections'::text end,
case when ((f->'availability' is null or f->'availability'='null'::jsonb or f->'availability'='[]'::jsonb or f->'availability'='"all"'::jsonb or exists(select 1 from jsonb_array_elements(case when jsonb_typeof(f->'availability')='array' then f->'availability' else jsonb_build_array(f->'availability') end) x where (c->'availability') @> jsonb_build_array(x.value)))) is not true then 'availability'::text end,
case when ((f->'materials' is null or f->'materials'='null'::jsonb or f->'materials'='[]'::jsonb or exists(select 1 from jsonb_array_elements(case when jsonb_typeof(f->'materials')='array' then f->'materials' else jsonb_build_array(f->'materials') end) x where (c->'materials') @> jsonb_build_array(x.value)))) is not true then 'materials'::text end,
case when ((f->'stone_types' is null or f->'stone_types'='null'::jsonb or f->'stone_types'='[]'::jsonb or exists(select 1 from jsonb_array_elements(case when jsonb_typeof(f->'stone_types')='array' then f->'stone_types' else jsonb_build_array(f->'stone_types') end) x where (c->'stone_types') @> jsonb_build_array(x.value)))) is not true then 'stone_types'::text end,
case when ((f->'stone_presence' is null or f->'stone_presence'='null'::jsonb or f->'stone_presence'='[]'::jsonb or exists(select 1 from jsonb_array_elements(case when jsonb_typeof(f->'stone_presence')='array' then f->'stone_presence' else jsonb_build_array(f->'stone_presence') end) x where (c->'stone_presence') @> jsonb_build_array(x.value)))) is not true then 'stone_presence'::text end,
case when ((f->'movements' is null or f->'movements'='null'::jsonb or f->'movements'='[]'::jsonb or exists(select 1 from jsonb_array_elements(case when jsonb_typeof(f->'movements')='array' then f->'movements' else jsonb_build_array(f->'movements') end) x where (c->'movements') @> jsonb_build_array(x.value)))) is not true then 'movements'::text end,
case when ((f->'sizes' is null or f->'sizes'='null'::jsonb or f->'sizes'='[]'::jsonb or exists(select 1 from jsonb_array_elements(case when jsonb_typeof(f->'sizes')='array' then f->'sizes' else jsonb_build_array(f->'sizes') end) x where (c->'sizes') @> jsonb_build_array(x.value)))) is not true then 'sizes'::text end,
case when ((f->'genders' is null or f->'genders'='null'::jsonb or f->'genders'='[]'::jsonb or exists(select 1 from jsonb_array_elements(case when jsonb_typeof(f->'genders')='array' then f->'genders' else jsonb_build_array(f->'genders') end) x where (c->'genders') @> jsonb_build_array(x.value)))) is not true then 'genders'::text end,
case when (((coalesce(jsonb_array_length(f->'case_diameters_mm'),0)=0 and not coalesce((f->>'case_unspecified')::boolean,false)) or ((c->'case_diameters_mm') <@ (f->'case_diameters_mm') and (c->'case_diameters_mm') <> '[]'::jsonb) or (coalesce((f->>'case_unspecified')::boolean,false) and (c->'case_diameters_mm')='[]'::jsonb))) is not true then 'case_diameters_mm'::text end,
case when (((f->>'price_min_uzs' is null or (c->>'price')::numeric >= (f->>'price_min_uzs')::numeric) and (f->>'price_max_uzs' is null or (c->>'price')::numeric <= (f->>'price_max_uzs')::numeric))) is not true then 'price'::text end,
case when ((not coalesce((f->>'incomplete')::boolean,false) or (c->>'incomplete')::boolean)) is not true then 'incomplete'::text end,
case when (not exists(select 1 from regexp_split_to_table(lower(coalesce(f->>'q','')), '\s+') w where w<>'' and case when (c->'known_serials') ? w then coalesce(c->>'serial','')<>w else position(w in c->>'search')=0 end)) is not true then 'q'::text end],null) failed_groups from facts cross join request),
matched as materialized (select * from checks where cardinality(failed_groups)=0),
models as materialized (
  select m.model_id,m.brand,m.collection,m.model_name,m.latest_arrival_year,m.latest_arrival_date,m.completeness,m.to_order,m.avail_rank,
    bool_or(t.origin='boutique') has_boutique,bool_or(t.origin='transit') has_transit,min(t.price) eligible_min,max(t.price) eligible_max,
    coalesce(array_agg(distinct t.variant_id order by t.variant_id) filter(where t.variant_id is not null),'{}'::text[]) matched_variant_ids,
    (array_agg(t.variant_id order by (t.origin='boutique') desc,(t.origin='transit') desc,coalesce((t.c->'availability') ? 'order',false) desc,t.sort_order nulls last,t.variant_id))[1] preferred_variant_id
  from matched t join public.cat_models m using(model_id)
  group by m.model_id,m.brand,m.collection,m.model_name,m.latest_arrival_year,m.latest_arrival_date,m.completeness,m.to_order,m.avail_rank
),
ordered as (
  select x.*,row_number() over(order by
    case when p_request->>'sort'='newest' then x.avail_rank end asc nulls last,
    
    case when p_request->>'sort'='newest' then x.latest_arrival_date end desc nulls last,
    case when p_request->>'sort'='newest' then x.latest_arrival_year end desc nulls last,
    case when p_request->>'sort' in ('newest','brand') then x.brand end asc nulls last,
    case when p_request->>'sort'='brand' then x.collection end asc nulls last,
    case when p_request->>'sort'='brand' then x.model_name end asc nulls last,
    case when p_request->>'sort'='price_asc' then x.eligible_min end asc nulls last,
    case when p_request->>'sort'='price_desc' then x.eligible_max end desc nulls last,
    case when p_request->>'sort'='completeness' then x.completeness end asc nulls last,x.model_id) rn from models x
),
groups(key,mode) as (values ('category','single'),('types','multi'),('brands','multi'),('collections','multi'),('availability','single'),('materials','multi'),('stone_types','multi'),('stone_presence','single'),('movements','multi'),('case_diameters_mm','multi'),('sizes','multi'),('genders','multi')),
universe as materialized (
  select group_key key,value from public.cat_filter_options_v2
  union select 'case_diameters_mm','"unspecified"'::jsonb
  union select g.key,e.value from groups g cross join request r cross join lateral jsonb_array_elements(case when g.key='case_diameters_mm' then r.f->g.key
    when jsonb_typeof(r.f->g.key)='array' then r.f->g.key when r.f->g.key <> 'null'::jsonb then jsonb_build_array(r.f->g.key) else '[]'::jsonb end) e
),
group_matches as (
  select g.key,t.model_id,t.c from groups g cross join checks t where t.failed_groups <@ array[g.key]
),
counts as materialized (
  select u.key,u.value,coalesce(z.n,0) n from universe u left join (
    select key,value,count(*) n from (select distinct t.key,v.value,t.model_id from group_matches t
      cross join lateral jsonb_array_elements(case when t.key='case_diameters_mm' and t.c->t.key='[]'::jsonb then '["unspecified"]'::jsonb else t.c->t.key end) v
     ) distinct_models group by key,value
  ) z on z.key=u.key and z.value=u.value
),
facet_rows as (
  select g.key,g.mode,
    case when g.key in ('movements','case_diameters_mm') then (r.f->>'category' is null or r.f->>'category'='watch') and (jsonb_array_length(r.f->'types')=0 or r.f->'types' @> '["watch"]'::jsonb)
      when g.key='sizes' then r.f->>'category' is null or r.f->>'category'='jewellery' else true end applicable,
    coalesce((select jsonb_agg(jsonb_build_object('value',ct.value,'count',ct.n,
      'selected',coalesce(case when ct.key='case_diameters_mm' and ct.value='"unspecified"'::jsonb then (r.f->>'case_unspecified')::boolean
        when jsonb_typeof(r.f->ct.key)='array' then r.f->ct.key @> jsonb_build_array(ct.value) else r.f->ct.key=ct.value end,false),
      'disabled',ct.n=0 and not coalesce(case when ct.key='case_diameters_mm' and ct.value='"unspecified"'::jsonb then (r.f->>'case_unspecified')::boolean
        when jsonb_typeof(r.f->ct.key)='array' then r.f->ct.key @> jsonb_build_array(ct.value) else r.f->ct.key=ct.value end,false),
      'metadata',case when ct.key='sizes' then (select sc.size_meta || jsonb_build_object('provenance',(select jsonb_agg(distinct n.origin) from normalised n where n.size_key=sc.size_key)) from size_catalog sc where to_jsonb(sc.size_key)=ct.value limit 1) end) order by ct.value)
      from counts ct where ct.key=g.key),'[]'::jsonb) options
  from groups g cross join request r
),
revision as (select md5(coalesce((select max(id)::text from public.cat_import_runs),'0')||':'||counter::text) id from public.cat_facet_revision where singleton)
select case when p_request->>'action'='facets' and r.f='{"category":null,"types":[],"brands":[],"collections":[],"availability":"all","materials":[],"stone_types":[],"stone_presence":null,"movements":[],"case_diameters_mm":[],"case_unspecified":false,"sizes":[],"genders":[],"price_min_uzs":null,"price_max_uzs":null,"q":"","incomplete":false}'::jsonb and (select unfiltered_facets is not null from public.cat_facet_revision where singleton) then jsonb_build_object('filter_version',2,'normalised_filters',r.f,'adjustments',r.adjustments,'revision',revision.id,
  'total',(select total_models from public.cat_facet_revision where singleton),'facets',(select unfiltered_facets from public.cat_facet_revision where singleton)) else jsonb_build_object('filter_version',2,'normalised_filters',r.f,'adjustments',r.adjustments,'revision',revision.id,'total',(select count(distinct model_id) from matched)) ||
case when p_request->>'action'='facets' then jsonb_build_object('facets',(select jsonb_agg(to_jsonb(facet_rows) order by key) from facet_rows))
else jsonb_build_object('limit',(p_request->>'limit')::int,'offset',(p_request->>'offset')::int,'rows',coalesce((
  select jsonb_agg(
    (select jsonb_object_agg(e.key,e.value) from jsonb_each(to_jsonb(m)) e where e.key = any(array['model_id','article','brand','category','retail_category','subcategory','collection','model_name','gender','material','name_en','name_ru','in_stock','qty_stock','qty_transit','price_min_uzs','price_max_uzs','latest_arrival_year','variant_count','completeness','missing_crucial','has_unconfirmed','image_key','metal_keys','stone_keys','movement','case_mm','to_order','order_price_min_uzs','order_price_max_uzs'])) ||
    jsonb_build_object('matched_variant_ids',x.matched_variant_ids,'preferred_variant_id',x.preferred_variant_id,
      'price_min_uzs',x.eligible_min,'price_max_uzs',x.eligible_max,
      'eligible_availability',jsonb_build_object('boutique',x.has_boutique,'transit',x.has_transit,'order',x.to_order),
      'eligible_attributes',(select jsonb_build_object('materials',t.c->'materials','stone_types',t.c->'stone_types','stone_presence',t.c->'stone_presence','movements',t.c->'movements','case_diameters_mm',t.c->'case_diameters_mm') from matched t where t.variant_id=x.preferred_variant_id limit 1),
      'colours',(select jsonb_agg(jsonb_build_object('variant_id',v.variant_id,'colour_code',v.colour_code,'in_stock',v.in_stock,'qty_transit',v.qty_transit,'to_order',v.to_order) order by v.sort_order,v.variant_id) from public.cat_variants v where v.model_id=m.model_id)) order by x.rn)
  from ordered x join public.cat_models m using(model_id) where x.rn>(p_request->>'offset')::int and x.rn<=(p_request->>'offset')::int+(p_request->>'limit')::int
),'[]'::jsonb)) end end from request r cross join revision
$$;


--
-- Name: cat_link_transactions(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.cat_link_transactions() RETURNS integer
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
declare n integer;
begin
  update crm_transactions t set cat_model_id = x.model_id, cat_variant_id = d.variant_id,
    cat_name_ru = d.name_ru, cat_name_en = d.name_en, cat_thumb_url = d.thumb_url
  from (select id, item, (cat_match_article(article)).* from crm_transactions) x
  cross join lateral cat_txn_display(x.model_id, x.variant_id, x.item) d
  where x.id = t.id and (t.cat_model_id, t.cat_variant_id, t.cat_name_ru, t.cat_name_en, t.cat_thumb_url)
    is distinct from (x.model_id, d.variant_id, d.name_ru, d.name_en, d.thumb_url);
  get diagnostics n = row_count;
  return n;
end $$;


--
-- Name: cat_load(jsonb, text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.cat_load(p jsonb, p_source text) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    SET statement_timeout TO '120s'
    AS $$
declare run_id bigint; c jsonb; v_variants_removed int; v_variants_kept int; v_ops jsonb;
begin
  -- A load and a sale must not wait on each other: the load takes the piece register first and for itself
  -- (reads go on), so anything changing a piece either finishes before the load starts or waits for it to end.
  lock table ops_pieces in exclusive mode;
  -- then the catalogue writers' lock (see cat_refresh_stock), so a cache rebuild started by a read finishes first
  -- and none starts while the load runs. This order matters: the register first, this second.
  perform pg_advisory_xact_lock(hashtext('cat_refresh_stock'));
  perform set_config('cat.skip_v2', 'on', true);  -- one v2 rebuild at load end, not inside the mid-load overlay
  insert into cat_import_runs(source_file, source_built, notes)
    values (p_source, p->>'built', 'full load') returning id into run_id;

  create temp table _load_variant_ids on commit drop as
    select distinct e->>'variant_id' variant_id from jsonb_array_elements(p->'variants') e;

  delete from cat_links where true;
  delete from cat_attributes a where a.variant_id in (select variant_id from _load_variant_ids);
  delete from cat_pieces where true;
  delete from cat_expected_keys where true;

  -- the designs that were gone before this load, for the two counts at the end (newly hidden, back)
  create temp table _load_gone_before on commit drop as
    select model_id from cat_models where gone_since is not null;

  -- The designs Colibri no longer sends. The guards are the ones the load has always had: a design still shipping
  -- (cat_incoming), one a stock upload created or marked to order, and one we hold a piece of are never on this list.
  create temp table _load_models_gone on commit drop as
    select model_id from cat_models
     where model_id not in (select e->>'model_id' from jsonb_array_elements(p->'models') e)
       and new_since is null   -- created by a stock upload (marked new or not), not in Colibri yet
       and not to_order        -- marked to order by a stock upload
       and model_id not in (select model_id from cat_incoming)
       and model_id not in (select x.model_id from ops_pieces x where x.model_id is not null and x.state not in ('sold', 'not_received'));   -- we hold a piece of it
  -- Hidden, never deleted: the row stays, and with it the colours, photos, error reports and brand-catalogue values
  -- that hang on it. The first load that misses the design dates it; later loads leave the date alone. Its stock
  -- figures go to zero here, as its colours' do further down; cat_refresh_stock() at the end counts the piece
  -- register and finds the same zero (a design with a held piece is never on the list).
  update cat_models m set gone_since = coalesce(m.gone_since, now()), in_stock = false, qty_stock = 0
   where m.model_id in (select model_id from _load_models_gone)
     and (m.gone_since is null or m.in_stock or m.qty_stock <> 0);
  -- A design that was gone and is not on the list now is back: Colibri sends it again (the insert below says so too),
  -- or one of the guards keeps it (marked to order, shipping, a piece held).
  update cat_models m set gone_since = null
   where m.gone_since is not null and m.model_id not in (select model_id from _load_models_gone);

  insert into cat_models
    select (r).* from (select jsonb_populate_record(null::cat_models,
      e || jsonb_build_object('import_run', run_id, 'updated_at', now(), 'search_text', '', 'gone_since', null)) r   -- a design in the load is never gone, whatever the payload carries
      from jsonb_array_elements(p->'models') e) s
  on conflict (model_id) do update set
    article = excluded.article, brand = excluded.brand, brand_raw = excluded.brand_raw, category = excluded.category,
    retail_category = excluded.retail_category, subcategory = excluded.subcategory, collection = excluded.collection,
    model_name = excluded.model_name, gender = coalesce(excluded.gender, cat_models.gender), material = excluded.material,
    name_en = excluded.name_en, name_ru = excluded.name_ru, in_stock = excluded.in_stock,
    qty_stock = excluded.qty_stock, price_min_uzs = excluded.price_min_uzs, price_max_uzs = excluded.price_max_uzs,
    latest_arrival_year = excluded.latest_arrival_year, arrival_years = excluded.arrival_years,
    variant_count = excluded.variant_count, completeness = excluded.completeness,
    missing_crucial = excluded.missing_crucial, has_unconfirmed = excluded.has_unconfirmed,
    import_run = excluded.import_run, updated_at = excluded.updated_at,
    gone_since = null;   -- sent again: back in the Catalogue

  insert into cat_variants
    select (r).* from (select jsonb_populate_record(null::cat_variants,
      e || jsonb_build_object('import_run', run_id, 'updated_at', now())) r
      from jsonb_array_elements(p->'variants') e) s
  on conflict (variant_id) do update set
    model_id = excluded.model_id, colour_code = excluded.colour_code, colour_name_en = excluded.colour_name_en,
    colour_name_ru = excluded.colour_name_ru, material = excluded.material, in_stock = excluded.in_stock,
    qty_stock = excluded.qty_stock, qty_in = excluded.qty_in, qty_sold = excluded.qty_sold,
    price_uzs = excluded.price_uzs, arrival_years = excluded.arrival_years,
    description_ru = excluded.description_ru, description_en = excluded.description_en,
    found_online = excluded.found_online, confidence = excluded.confidence, sources = excluded.sources,
    conflicts = excluded.conflicts, notes = excluded.notes, sort_order = excluded.sort_order,
    import_run = excluded.import_run, updated_at = excluded.updated_at, qty_transit = excluded.qty_transit;

  insert into cat_pieces(serial, variant_id, size, price_uzs, import_run, barcode)
    select x.serial, x.variant_id, x.size, x.price_uzs, run_id, nullif(btrim(x.barcode), '')
    from jsonb_to_recordset(p->'pieces') as x(serial text, variant_id text, size text, price_uzs bigint, barcode text);

  -- variants Colibri no longer sends: removed if nothing points at them, else kept and out of stock.
  -- The colours of a gone design are always kept (last line), so what hangs on a colour stays with it.
  delete from cat_variants v
   where v.variant_id not in (select variant_id from _load_variant_ids)
     and not exists (select 1 from cat_pieces x where x.variant_id = v.variant_id)
     and not exists (select 1 from cat_incoming x where x.variant_id = v.variant_id)
     and not exists (select 1 from cat_reports x where x.variant_id = v.variant_id)
     and not exists (select 1 from cat_overlay x where x.variant_id = v.variant_id)
     and not exists (select 1 from ops_pieces x where x.variant_id = v.variant_id and x.state not in ('sold', 'not_received'))   -- we hold a piece in it
     and not v.to_order   -- a colour marked to order
     and not exists (select 1 from cat_models x where x.model_id = v.model_id and x.new_since is not null)   -- a colour of a design the upload created
     and not exists (select 1 from cat_models x where x.model_id = v.model_id and x.gone_since is not null);   -- a colour of a gone design: hidden with it, not removed
  get diagnostics v_variants_removed = row_count;
  update cat_variants v set in_stock = false, qty_stock = 0
   where v.variant_id not in (select variant_id from _load_variant_ids)
     and not exists (select 1 from cat_incoming x where x.variant_id = v.variant_id)
     and (v.in_stock or v.qty_stock <> 0);
  -- colours of designs still in the Catalogue that the load did not bring (a gone design's colours are not counted)
  v_variants_kept := (select count(*) from cat_variants v where v.variant_id not in (select variant_id from _load_variant_ids)
                        and not exists (select 1 from cat_models x where x.model_id = v.model_id and x.gone_since is not null));

  insert into cat_attributes(variant_id, key, value, value_num, flag, import_run)
    select x.variant_id, x.key, x.value, x.value_num, x.flag, run_id
    from jsonb_to_recordset(p->'attributes') as x(variant_id text, key text, value text, value_num numeric, flag text);
  insert into cat_links select * from jsonb_populate_recordset(null::cat_links, p->'links');
  insert into cat_expected_keys select * from jsonb_populate_recordset(null::cat_expected_keys, p->'expected');
  perform cat_merge_sizes();       -- one model per design: size-coded references fold into it
  -- The fold can choose a gone design as the one that stays (it is the one named in an alias, or the one with photos)
  -- and fold into it a reference this load brought. Colibri then does send that design, under another size: not gone.
  update cat_models m set gone_since = null
   where m.gone_since is not null
     and exists (select 1 from cat_article_alias a
                  where a.model_id = m.model_id
                    and a.article in (select e->>'model_id' from jsonb_array_elements(p->'models') e)
                    and not exists (select 1 from cat_models x where x.model_id = a.article));
  perform cat_apply_incoming();    -- pieces shipped but not in Colibri yet: "in transit"
  perform cat_apply_overlay();     -- brand-catalogue values (brand wins) survive every reload
  perform cat_link_transactions();   -- CRM purchase lines follow the new catalogue
  v_ops := ops_sync_pieces(run_id);  -- the piece register takes in what this load brings
  -- Both refreshes below end with cat_refresh_hidden for every design, so "hidden" follows gone_since before the
  -- search text, the facets, the v2 filter cache and cat_reference() are rebuilt: a gone design is out of all of
  -- them in this same load, and one that came back is in.
  perform cat_refresh_to_order(null);   -- the designs' to-order columns from their colours (a size fold moves marks)
  perform cat_refresh_stock();       -- counts, prices and sizes are the register's, never the load's own
  perform cat_rebuild_search();
  perform cat_rebuild_facets();
  perform cat_rebuild_facets_v2_safe();   -- keep the v2 filter cache in step with this load
  update cat_facet_revision set dirty = false where singleton;
  -- 'models' and 'variants' count what is in the Catalogue as the load leaves it, as they always did: a gone design
  -- and its colours used to be deleted before the count, now they are left out of it. 'models_gone' is how many
  -- designs are gone in all; 'models_hidden' the ones this load hid, 'models_back' the ones it brought back.
  -- 'models_removed' and 'photos_unlinked' keep their places for whoever reads them: a load removes no design and
  -- no photo any more, so both are 0.
  c := jsonb_build_object(
    'models', (select count(*) from cat_models where gone_since is null),
    'variants', (select count(*) from cat_variants v
                  where not exists (select 1 from cat_models x where x.model_id = v.model_id and x.gone_since is not null)),
    'pieces', (select count(*) from cat_pieces), 'attributes', (select count(*) from cat_attributes),
    'links', (select count(*) from cat_links), 'expected', (select count(*) from cat_expected_keys),
    'overlay', (select count(*) from cat_overlay),
    'in_transit', (select coalesce(sum(qty_transit),0) from cat_variants),
    'models_removed', 0, 'photos_unlinked', 0,
    'models_hidden', (select count(*) from cat_models where gone_since is not null
                       and model_id not in (select model_id from _load_gone_before)),
    'models_back', (select count(*) from cat_models where gone_since is null
                     and model_id in (select model_id from _load_gone_before)),
    'models_gone', (select count(*) from cat_models where gone_since is not null),
    'variants_removed', v_variants_removed, 'variants_kept_not_in_load', v_variants_kept,
    'ops', v_ops);
  update cat_import_runs set counts = c where id = run_id;
  drop table _load_variant_ids;
  drop table _load_models_gone;
  drop table _load_gone_before;
  return c || jsonb_build_object('run', run_id);
end $$;


--
-- Name: cat_match_article(text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.cat_match_article(a text, OUT model_id text, OUT variant_id text) RETURNS record
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
  with k as (select upper(regexp_replace(coalesce(a, ''), '[\s\-]+', '', 'g')) k)
  select coalesce(v.model_id, m.model_id, al.model_id), coalesce(v.variant_id, al.variant_id)
  from k
  -- (a colour of a design Colibri still sends comes before the same colour of a gone design)
  left join lateral (select cv.variant_id, cv.model_id from cat_variants cv left join cat_models cm on cm.model_id = cv.model_id
                     where upper(regexp_replace(cv.variant_id, '[\s\-]+', '', 'g')) = k.k
                     order by (cm.gone_since is not null), cv.sort_order limit 1) v on true
  left join lateral (select model_id from cat_models where model_id = k.k limit 1) m on true
  left join lateral (select x.model_id, x.variant_id from cat_article_alias x where upper(x.article) = k.k limit 1) al on true;
$$;


--
-- Name: cat_merge_sizes(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.cat_merge_sizes() RETURNS integer
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
declare g record; o record; canon text; cv text; n int := 0;
begin
  for g in select left(m.model_id, length(m.model_id)-3) base, array_agg(m.model_id order by m.in_stock desc, m.model_id) ids
           from cat_models m join cat_size_coded_brands b on b.brand = m.brand
           where length(m.model_id) > 6
           group by 1 having count(*) > 1 loop
    -- the established model stays: named in an alias, else the one with photos, else in stock, else the lowest reference
    canon := coalesce((select a.model_id from cat_article_alias a where a.model_id = any(g.ids) limit 1),
                      (select m.model_id from cat_models m where m.model_id = any(g.ids)
                       order by exists (select 1 from cat_photos p where p.model_id = m.model_id) desc, m.in_stock desc, m.model_id limit 1));
    for o in select model_id from cat_models where model_id = any(g.ids) and model_id <> canon loop
      for cv in select v.variant_id from cat_variants v where v.model_id = o.model_id loop
        declare tv text := (select t.variant_id from cat_variants t where t.model_id = canon
                             and t.colour_code is not distinct from (select colour_code from cat_variants where variant_id = cv) limit 1);
        begin
          if tv is null then
            update cat_variants set model_id = canon where variant_id = cv;   -- a colour the canonical model lacks
            update ops_pieces p set model_id = canon, size = coalesce(p.size, cat_size_from_ref(o.model_id)), updated_at = now()
             where p.variant_id = cv and p.state not in ('sold', 'not_received');
            tv := cv;
          else
            update cat_pieces p set variant_id = tv, size = coalesce(p.size, cat_size_from_ref(o.model_id)) where p.variant_id = cv;
            update ops_pieces p set variant_id = tv, model_id = canon, size = coalesce(p.size, cat_size_from_ref(o.model_id)), updated_at = now()
             where p.variant_id = cv and p.state not in ('sold', 'not_received');
            update cat_variants t set
              qty_stock = t.qty_stock + s.qty_stock, qty_in = coalesce(t.qty_in,0) + coalesce(s.qty_in,0),
              qty_sold = coalesce(t.qty_sold,0) + coalesce(s.qty_sold,0), in_stock = t.in_stock or s.in_stock,
              price_uzs = coalesce(s.price_uzs, t.price_uzs),
              to_order = t.to_order or s.to_order,
              order_price_uzs = case when s.to_order then s.order_price_uzs else t.order_price_uzs end,
              order_sizes = case when s.to_order then s.order_sizes else t.order_sizes end,
              to_order_since = case when s.to_order then s.to_order_since else t.to_order_since end,
              to_order_by = case when s.to_order then s.to_order_by else t.to_order_by end,
              arrival_years = (select array_agg(distinct y order by y) from unnest(coalesce(t.arrival_years,'{}') || coalesce(s.arrival_years,'{}')) y)
            from cat_variants s where t.variant_id = tv and s.variant_id = cv;
            insert into cat_attributes(variant_id, key, value, value_num, flag, import_run)
              select tv, a.key, a.value, a.value_num, a.flag, a.import_run from cat_attributes a
              where a.variant_id = cv and not exists (select 1 from cat_attributes b where b.variant_id = tv and b.key = a.key);
            delete from cat_attributes where variant_id = cv;
            delete from cat_variants where variant_id = cv;
          end if;
          insert into cat_article_alias(article, model_id, variant_id, size, reason)
            values (o.model_id, canon, tv, cat_size_from_ref(o.model_id), 'same design, another size (size-coded reference)')
            on conflict (article) do update set model_id = excluded.model_id, variant_id = excluded.variant_id;
        end;
      end loop;
      update cat_photos set model_id = canon where model_id = o.model_id
        and not exists (select 1 from cat_photos q where q.model_id = canon);
      delete from cat_models where model_id = o.model_id;
      n := n + 1;
    end loop;
    -- the canonical model's totals
    update cat_models m set
      in_stock = exists (select 1 from cat_variants v where v.model_id = m.model_id and v.in_stock),
      qty_stock = (select coalesce(sum(qty_stock),0) from cat_variants v where v.model_id = m.model_id),
      variant_count = (select count(*) from cat_variants v where v.model_id = m.model_id),
      price_min_uzs = coalesce((select min(p.price_uzs) from cat_pieces p join cat_variants v using (variant_id) where v.model_id = m.model_id), m.price_min_uzs),
      price_max_uzs = coalesce((select max(p.price_uzs) from cat_pieces p join cat_variants v using (variant_id) where v.model_id = m.model_id), m.price_max_uzs)
    where m.model_id = canon;
  end loop;
  return n;
end $$;


--
-- Name: cat_model_buyers(text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.cat_model_buyers(p_model text) RETURNS jsonb
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
  -- Who bought a design: the sales as the screens read them (crm_lines_next: the tickets, and the lines of history
  -- that have no ticket). A voided or a training ticket is not in that reading; the client is the record the sale
  -- belongs to now (a merged record's sales are its survivor's); the seller is the ticket line's.
  select coalesce(jsonb_agg(r order by r->>'sold_at' desc, (r->>'id')::bigint desc), '[]'::jsonb)
  from (
    select jsonb_build_object(
      'id', t.id,
      'sold_at', t.sold_at,
      'client_id', t.client_id,
      'client_name', q.display_name,
      'related_party', coalesce(c.related_party, false),
      'seller', coalesce(rp.label, t.advisor),
      'variant_id', t.cat_variant_id,
      'size', l.size,
      'serial', l.serial_raw,
      'qty', t.qty,
      'net_uzs', t.net_uzs,
      'ticket_id', t.ticket_id,
      'ticket_no', coalesce(k.display_no, k.ticket_no),
      'refund', coalesce(l.kind = 'refund', false) or coalesce(t.qty, 0) < 0) r
    from crm_lines_next t
    left join crm_clients c on c.client_id = t.client_id
    left join crm_queue q on q.client_id = t.client_id
    left join crm_sales_reps rp on rp.source_name = t.advisor
    left join ops_ticket_lines l on l.line_id = t.ticket_line_id
    left join ops_tickets k on k.ticket_id = l.ticket_id
    where t.cat_model_id = p_model
  ) x
$$;


--
-- Name: cat_models_is_new_default(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.cat_models_is_new_default() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
begin
  new.is_new := coalesce(new.is_new, false);
  new.to_order := coalesce(new.to_order, false);
  new.avail_rank := coalesce(new.avail_rank, public.cat_avail_rank(new.in_stock, new.qty_transit, new.to_order));
  new.hidden := coalesce(new.hidden, false);
  return new;
end $$;


--
-- Name: cat_models_list_price(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.cat_models_list_price() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
begin
  new.list_price_min_uzs := case when new.avail_rank = 2 then new.order_price_min_uzs else new.price_min_uzs end;
  new.list_price_max_uzs := case when new.avail_rank = 2 then new.order_price_max_uzs else new.price_max_uzs end;
  return new;
end $$;


--
-- Name: cat_photo_add(uuid, jsonb, text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.cat_photo_add(p_piece uuid, p jsonb, p_actor text) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
declare g record; v_full text := btrim(coalesce(p->>'path_full', '')); v_thumb text := btrim(coalesce(p->>'path_thumb', ''));
  v_file text := btrim(coalesce(p->>'source_file', ''));
begin
  select * into g from edt_photo_guard(p_piece, p_actor);
  if v_full = '' or v_thumb = '' or v_file = '' then raise exception 'The photo is missing its file.'; end if;
  if (select count(*) from cat_photos where model_id = g.o_model and variant_id = g.o_variant) >= 12 then
    raise exception 'This colour already has 12 photos.';
  end if;
  if exists (select 1 from cat_photos where (model_id = g.o_model and source_file = v_file) or path_full = v_full) then
    raise exception 'This photo is already on this design.';
  end if;
  begin
    insert into cat_photos(model_id, variant_id, ord, path_full, path_thumb, width, height, bytes_full, bytes_thumb, source, source_file, added_by)
      values (g.o_model, g.o_variant,
              coalesce((select max(ord) from cat_photos where model_id = g.o_model and variant_id = g.o_variant), 0) + 1,
              v_full, v_thumb, (p->>'width')::int, (p->>'height')::int, (p->>'bytes_full')::int, (p->>'bytes_thumb')::int,
              'manual', v_file, p_actor);
  exception when unique_violation then
    raise exception 'This photo is already on this design.';
  end;
  delete from cat_photos_removed where model_id = g.o_model and source_file = v_file;
  insert into ops_piece_changes(piece_id, field, old_value, new_value, source, actor) values (p_piece, 'photo', null, 'added', 'manual', p_actor);
  perform edt_photo_image_key(g.o_model);
  perform edt_photo_crm_refresh(g.o_model);
  return edt_photo_answer(g.o_model, g.o_variant);
end $$;


--
-- Name: cat_photo_batch(jsonb, boolean); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.cat_photo_batch(p jsonb, p_commit boolean) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
declare v_model text := btrim(coalesce(p->>'model_id', '')); v_var text := nullif(btrim(coalesce(p->>'variant_id', '')), '');
  v_file text := btrim(coalesce(p->>'source_file', '')); v_full text := btrim(coalesce(p->>'path_full', ''));
  v_thumb text := btrim(coalesce(p->>'path_thumb', ''));
begin
  if v_model = '' or v_file = '' then raise exception 'The photo is missing its design or file name.'; end if;
  perform 1 from cat_models where model_id = v_model for update;
  if not found then raise exception 'That design is not in the catalogue.'; end if;
  if exists (select 1 from cat_photos where model_id = v_model and source_file = v_file) then
    return jsonb_build_object('status', 'exists');
  end if;
  if exists (select 1 from cat_photos_removed where model_id = v_model and source_file = v_file) then
    return jsonb_build_object('status', 'removed');
  end if;
  if not p_commit then return jsonb_build_object('status', 'new'); end if;
  if v_full = '' or v_thumb = '' then raise exception 'The photo is missing its file.'; end if;
  insert into cat_photos(model_id, variant_id, ord, path_full, path_thumb, width, height, bytes_full, bytes_thumb, source, source_file, source_slug)
    values (v_model, v_var,
            coalesce((select max(ord) from cat_photos where model_id = v_model and variant_id is not distinct from v_var), 0) + 1,
            v_full, v_thumb, (p->>'width')::int, (p->>'height')::int, (p->>'bytes_full')::int, (p->>'bytes_thumb')::int,
            'website', v_file, nullif(p->>'source_slug', ''));
  perform edt_photo_image_key(v_model);
  perform edt_photo_crm_refresh(v_model);
  return jsonb_build_object('status', 'added');
end $$;


--
-- Name: cat_photo_main(uuid, bigint, text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.cat_photo_main(p_piece uuid, p_photo bigint, p_actor text) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
declare g record; v_var text; v_thumb text;
begin
  select * into g from edt_photo_guard(p_piece, p_actor);
  select c.variant_id, c.path_thumb into v_var, v_thumb from cat_photos c where c.id = p_photo and c.model_id = g.o_model;
  if not found then raise exception 'That photo is not of this design.'; end if;
  update cat_photos set ord = 0 where id = p_photo;
  perform edt_photo_renumber(g.o_model, v_var);
  -- the design's one main photo: the list cards show it
  if exists (select 1 from cat_models where model_id = g.o_model and image_key is distinct from v_thumb) then
    update cat_models set image_key = v_thumb where model_id = g.o_model;
    insert into ops_piece_changes(piece_id, field, old_value, new_value, source, actor) values (p_piece, 'photo', null, 'main', 'manual', p_actor);
  end if;
  perform edt_photo_crm_refresh(g.o_model);
  return edt_photo_answer(g.o_model, g.o_variant);
end $$;


--
-- Name: cat_photo_remove(uuid, bigint, text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.cat_photo_remove(p_piece uuid, p_photo bigint, p_actor text) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
declare g record; r record; v_file text;
begin
  select * into g from edt_photo_guard(p_piece, p_actor);
  select c.variant_id, c.path_full, c.path_thumb into r from cat_photos c where c.id = p_photo and c.model_id = g.o_model;
  if not found then raise exception 'That photo is not of this design.'; end if;
  select c.source_file into v_file from cat_photos c where c.id = p_photo;
  delete from cat_photos where id = p_photo;
  if v_file is not null then
    insert into cat_photos_removed(model_id, source_file, removed_by) values (g.o_model, v_file, p_actor)
      on conflict (model_id, source_file) do update set removed_at = now(), removed_by = excluded.removed_by;
  end if;
  insert into ops_piece_changes(piece_id, field, old_value, new_value, source, actor) values (p_piece, 'photo', 'removed', null, 'manual', p_actor);
  perform edt_photo_renumber(g.o_model, r.variant_id);
  perform edt_photo_image_key(g.o_model);
  -- after image_key: the relink trigger runs on insert/update only, and before image_key moves
  perform edt_photo_crm_refresh(g.o_model);
  return edt_photo_answer(g.o_model, g.o_variant)
         || jsonb_build_object('removed', jsonb_build_object('path_full', r.path_full, 'path_thumb', r.path_thumb));
end $$;


--
-- Name: cat_photos_relink(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.cat_photos_relink() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
begin
  update crm_transactions t set cat_variant_id = d.variant_id, cat_name_ru = d.name_ru, cat_name_en = d.name_en, cat_thumb_url = d.thumb_url
  from (select id, item, cat_model_id, (cat_match_article(article)).variant_id v0 from crm_transactions where cat_model_id = new.model_id) x
  cross join lateral cat_txn_display(x.cat_model_id, x.v0, x.item) d
  where t.id = x.id and t.cat_thumb_url is distinct from d.thumb_url;
  return null;
end $$;


--
-- Name: cat_rebuild_facets(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.cat_rebuild_facets() RETURNS void
    LANGUAGE sql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$ select public.cat_rebuild_facets(null::text[]); $$;


--
-- Name: cat_rebuild_facets(text[]); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.cat_rebuild_facets(p_models text[]) RETURNS void
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
declare
  metals text[][] := array[
    ['white_gold',  '(white|белое)\s*(gold|золото)|\mwg\M'],
    ['yellow_gold', '(yellow|жёлтое|желтое)\s*(gold|золото)|\myg\M'],
    ['rose_gold',   '(rose|red|pink|розовое|красное)\s*(gold|золото)|\m(pg|rg)\M|5n|4n'],
    ['platinum',    'platinum|платин'],
    ['silver',      'silver|серебр|\m925\M'],
    ['steel',       'steel|сталь'],
    ['titanium',    'titan|титан'],
    ['ceramic',     'ceramic|керамик'],
    ['carbon',      'carbon|карбон'],
    ['aluminium',   'alumin|алюмин'],
    ['rubber',      'rubber|каучук'],
    ['leather',     'leather|calf|alligator|кожа'],
    ['gold',        'gold|золот']];
  stones text[][] := array[
    ['diamond',     'diamond|бриллиант|алмаз'],
    ['lab_diamond', 'lab-grown|lab grown|лаборатор'],
    ['sapphire',    'sapphire|сапфир'],
    ['emerald',     'emerald|изумруд'],
    ['ruby',        'ruby|rubies|рубин'],
    ['rubellite',   'rubellite|рубел'],
    ['tsavorite',   'tsavorite|цаворит'],
    ['tanzanite',   'tanzanite|танзанит'],
    ['topaz',       'topaz|топаз'],
    ['amethyst',    'amethyst|аметист'],
    ['pearl',       '(?<!mother.of.)pearl|жемчуг'],
    ['mother_of_pearl', 'mother.of.pearl|перламутр|abalone'],
    ['opal',        '\mopal(?!escent)|опал(?!есц)'],
    ['turquoise',   'turquoise|бирюз'],
    ['malachite',   'malachite|малахит'],
    ['lapis',       'lapis|лазурит'],
    ['onyx',        'onyx|оникс'],
    ['agate',       'agate|агат'],
    ['crystal',     'crystal|кристал|opalescent|опалесц']];
begin
  -- each design's two texts: its metal words (attributes, the design's material, its colours' materials and codes) and
  -- its stone words, as the loop built them
  with t as materialized (
    select m.model_id, m.category,
           lower(coalesce((select string_agg(a.value, ' | ') from cat_attributes a join cat_variants v using (variant_id)
                            where v.model_id = m.model_id and a.key in ('metal','metal_colour','fineness','case_material','bezel_material')), ''))
             || ' | ' || lower(coalesce(m.material, '')) || ' | '
             || lower(coalesce((select string_agg(coalesce(v.material,'') || ' ' || coalesce(v.colour_code,''), ' | ')
                                  from cat_variants v where v.model_id = m.model_id), '')) mtxt,
           lower(coalesce((select string_agg(a.value, ' | ') from cat_attributes a join cat_variants v using (variant_id)
                            where v.model_id = m.model_id and a.key in ('stones','centre_stone_type','gem_set','natural_or_lab')), '')) stxt
      from cat_models m where p_models is null or m.model_id = any(p_models)),
  -- the keys each design's texts match, in the patterns' order: pattern by pattern over all designs (the lateral join
  -- keeps the pattern outside), so each pattern is compiled once
  mh as materialized (
    select h.model_id, array_agg(p.k order by p.i) ks
      from (select i, metals[i][1] k, metals[i][2] re from generate_subscripts(metals, 1) i) p
      cross join lateral (select t.model_id from t where t.mtxt ~ p.re) h
     group by h.model_id),
  sh as materialized (
    select h.model_id, array_agg(p.k order by p.i) ks
      from (select i, stones[i][1] k, stones[i][2] re from generate_subscripts(stones, 1) i) p
      cross join lateral (select t.model_id from t where t.stxt ~ p.re) h
     group by h.model_id),
  -- a gold of a colour drops the plain gold; a watch's strap materials are not its metals
  f as (
    select t.model_id,
           case when t.category = 'watch' then array_remove(array_remove(g.mk, 'leather'), 'rubber') else g.mk end mk,
           coalesce(sh.ks, '{}'::text[]) sk
      from t left join mh on mh.model_id = t.model_id left join sh on sh.model_id = t.model_id
      cross join lateral (select case when coalesce(mh.ks, '{}'::text[]) && array['white_gold','yellow_gold','rose_gold']
                                      then array_remove(coalesce(mh.ks, '{}'::text[]), 'gold') else coalesce(mh.ks, '{}'::text[]) end mk) g)
  update cat_models m set metal_keys = f.mk, stone_keys = f.sk,
    movement = (select lower(a.value) from cat_attributes a join cat_variants v using (variant_id)
                where v.model_id = m.model_id and a.key = 'movement_type' and lower(a.value) in ('automatic','quartz','manual') limit 1),
    case_mm = (select a.value_num from cat_attributes a join cat_variants v using (variant_id)
               where v.model_id = m.model_id and a.key = 'case_diameter_mm' and a.value_num between 10 and 70 limit 1)
    from f
   where m.model_id = f.model_id;

  -- v6 (27 Oct 2026): the sizes a model has in stock, from its physical pieces.
  -- Used by the per-category size filter. Only in-stock piece sizes, cleaned of blanks.
  update cat_models set size_keys = '{}' where size_keys <> '{}' and (p_models is null or model_id = any(p_models));
  update cat_models m set size_keys = s.sizes
    from (select v.model_id, array_agg(distinct btrim(p.size) order by btrim(p.size)) as sizes
          from cat_live_pieces p join cat_variants v using (variant_id)
          where p.size is not null and btrim(p.size) <> ''
          group by v.model_id) s
   where s.model_id = m.model_id and (p_models is null or m.model_id = any(p_models));
end $$;


--
-- Name: cat_rebuild_facets_v2(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.cat_rebuild_facets_v2() RETURNS void
    LANGUAGE plpgsql
    SET search_path TO ''
    AS $_$
declare previous_guard text := current_setting('delardi.facet_refresh_v2',true);
begin
  if previous_guard='on' then return; end if;
  perform set_config('delardi.facet_refresh_v2','on',true);
  perform 1 from public.cat_facet_revision where singleton for update;
  drop table if exists pg_temp._cat_facet_stage_v2;
  create temporary table _cat_facet_stage_v2 on commit drop as
  with attrs as materialized (
  select v.variant_id,
    coalesce(jsonb_object_agg(a.key,jsonb_build_object('value',a.value,'num',a.value_num,'flag',a.flag)) filter(where a.key is not null),'{}'::jsonb) a,
    coalesce(string_agg(a.value,' | ' order by a.key) filter(where a.key in ('metal','metal_colour','fineness','case_material','bezel_material')),'') metal_attr_text,
    coalesce(string_agg(a.value,' | ' order by a.key) filter(where a.key in ('stones','centre_stone_type','gem_set','natural_or_lab')),'') stone_attr_text
  from public.cat_variants v left join public.cat_attributes a using(variant_id)
  group by v.variant_id
),
variant_facts as materialized (
  select v.*, m.category, m.retail_category, x.a,
    lower(coalesce(x.metal_attr_text,'') || ' | ' || coalesce(m.material,'') || ' | ' || coalesce(v.material,'') || ' ' || coalesce(v.colour_code,'')) metal_text,
    lower(coalesce(x.stone_attr_text,'')) stone_text
  from (
    select v.* from public.cat_variants v
    union all
    select (jsonb_populate_record(null::public.cat_variants,jsonb_build_object('model_id',m.model_id))).*
      from public.cat_models m where not exists(select 1 from public.cat_variants v where v.model_id=m.model_id)
  ) v join public.cat_models m using(model_id) left join attrs x using(variant_id)
),
pieces as materialized (
  select v.model_id,v.variant_id,'boutique'::text origin,p.serial,p.size,p.price_uzs::numeric price from variant_facts v join public.cat_live_pieces p using(variant_id)
  union all
  select v.model_id,v.variant_id,'transit',i.serial,i.size,null::numeric from variant_facts v join public.cat_live_incoming i using(variant_id)
    where not exists(select 1 from public.cat_live_pieces p where p.serial=i.serial)
  union all
  select v.model_id,v.variant_id,'historical',null::text,
    case when v.retail_category='ring' and v.a->'ring_size'->>'flag' in ('confirmed','colibri_only') then v.a->'ring_size'->>'value'
      when v.retail_category in ('necklace','bracelet') and v.a->'chain_or_bracelet_length_cm'->>'flag' in ('confirmed','colibri_only')
      then coalesce(v.a->'chain_or_bracelet_length_cm'->>'num',v.a->'chain_or_bracelet_length_cm'->>'value') || ' cm' end,
    v.price_uzs::numeric from variant_facts v
    where not exists(select 1 from public.cat_live_pieces p where p.variant_id=v.variant_id)
      and not exists(select 1 from public.cat_live_incoming i where i.variant_id=v.variant_id and not exists(select 1 from public.cat_live_pieces p where p.serial=i.serial))
),
source as materialized (
  select v.*,p.origin,p.serial,p.price,p.size raw_size,
    case when v.retail_category in ('ring','necklace','bracelet') and nullif(btrim(p.size),'') is not null then
      jsonb_build_object('product_type',v.retail_category,
        'kind',case when v.retail_category='ring' then 'ring_size' when btrim(p.size) ~* '^[0-9]+([.,][0-9]+)?\s*cm$' then 'length' when btrim(p.size) in ('S','M','L','XS','XL') then 'named' else 'source_size' end,
        'system','unspecified',
        'unit',case when v.retail_category<>'ring' and btrim(p.size) ~* '^[0-9]+([.,][0-9]+)?\s*cm$' then 'cm' else null end,
        'value',case when v.retail_category<>'ring' and btrim(p.size) ~* '^[0-9]+([.,][0-9]+)?\s*cm$' then replace(regexp_replace(btrim(p.size),'\s*cm$','','i'),',','.') else btrim(p.size) end)
      end size_meta
  from variant_facts v join pieces p on p.model_id=v.model_id and p.variant_id is not distinct from v.variant_id
),
material_facets as materialized (
  select s.metal_text,s.category,coalesce((select jsonb_agg(k order by k) from (
      select distinct k from (values
        ('white_gold','(white|белое)\s*(gold|золото)|\mwg\M'),
        ('yellow_gold','(yellow|жёлтое|желтое)\s*(gold|золото)|\myg\M'),
        ('rose_gold','(rose|red|pink|розовое|красное)\s*(gold|золото)|\m(pg|rg)\M|5n|4n'),
        ('platinum','platinum|платин'),
        ('silver','silver|серебр|\m925\M'),
        ('steel','steel|сталь'),
        ('titanium','titan|титан'),
        ('ceramic','ceramic|керамик'),
        ('carbon','carbon|карбон'),
        ('aluminium','alumin|алюмин'),
        ('rubber','rubber|каучук'),
        ('leather','leather|calf|alligator|кожа'),
        ('gold','gold|золот')) d(k,pattern)
      where metal_text ~ pattern
        and not (category='watch' and k in ('rubber','leather'))
        and not (k='gold' and metal_text ~ '((white|белое)\s*(gold|золото)|\mwg\M)|((yellow|жёлтое|желтое)\s*(gold|золото)|\myg\M)|((rose|red|pink|розовое|красное)\s*(gold|золото)|\m(pg|rg)\M|5n|4n)')
    ) q),'[]'::jsonb) materials
  from (select distinct metal_text,category from source) s
),
stone_facets as materialized (
  select s.stone_text,coalesce((select jsonb_agg(k order by k) from (
      select distinct k from (values
        ('diamond','diamond|бриллиант|алмаз'),
        ('lab_diamond','lab-grown|lab grown|лаборатор'),
        ('sapphire','sapphire|сапфир'),
        ('emerald','emerald|изумруд'),
        ('ruby','ruby|rubies|рубин'),
        ('rubellite','rubellite|рубел'),
        ('tsavorite','tsavorite|цаворит'),
        ('tanzanite','tanzanite|танзанит'),
        ('topaz','topaz|топаз'),
        ('amethyst','amethyst|аметист'),
        ('pearl','(?<!mother.of.)pearl|жемчуг'),
        ('mother_of_pearl','mother.of.pearl|перламутр|abalone'),
        ('opal','\mopal(?!escent)|опал(?!есц)'),
        ('turquoise','turquoise|бирюз'),
        ('malachite','malachite|малахит'),
        ('lapis','lapis|лазурит'),
        ('onyx','onyx|оникс'),
        ('agate','agate|агат'),
        ('crystal','crystal|кристал|opalescent|опалесц')) d(k,pattern)
      where stone_text ~ pattern
    ) q),'[]'::jsonb) stones
  from (select distinct stone_text from source) s
),
normalised as materialized (
  select s.*,
    case when size_meta is not null then 'sz_'||md5(size_meta::text) end size_key,
    mf.materials,sf.stones,
    case when (a->'case_diameter_mm'->>'num')::numeric between 10 and 70 then (a->'case_diameter_mm'->>'num')::numeric end case_mm_v2,
    case when lower(a->'movement_type'->>'value') in ('automatic','quartz','manual') then lower(a->'movement_type'->>'value') end movement_v2
  from source s join material_facets mf on mf.metal_text=s.metal_text and mf.category=s.category join stone_facets sf on sf.stone_text=s.stone_text
)
  select n.*, case when n.stones<>'[]'::jsonb then 'with_stones'
  when n.a->'stones'->>'flag'='confirmed' and lower(btrim(n.a->'stones'->>'value')) in ('none','no stones','without stones','без камней','нет камней')
    and coalesce(lower(btrim(n.a->'centre_stone_type'->>'value')),'') in ('','none','no stones','without stones','без камней','нет камней') then 'without_stones' else 'unspecified' end stone_presence_v2 from normalised n;

  delete from public.cat_variant_facets f where not exists(select 1 from public.cat_variants v where v.variant_id=f.variant_id);
  insert into public.cat_variant_facets(variant_id,materials,stone_types,stone_presence,case_mm,movement,spec_size_key,spec_size_meta)
  select distinct on(n.variant_id) n.variant_id,
    array(select jsonb_array_elements_text(n.materials)),array(select jsonb_array_elements_text(n.stones)),
    n.stone_presence_v2,n.case_mm_v2,n.movement_v2,
    case when n.origin='historical' then n.size_key end,case when n.origin='historical' then n.size_meta end
  from pg_temp._cat_facet_stage_v2 n where n.variant_id is not null order by n.variant_id,n.origin
  on conflict(variant_id) do update set materials=excluded.materials,stone_types=excluded.stone_types,
    stone_presence=excluded.stone_presence,case_mm=excluded.case_mm,movement=excluded.movement,
    spec_size_key=excluded.spec_size_key,spec_size_meta=excluded.spec_size_meta;

  delete from public.cat_piece_sizes where true;
  insert into public.cat_piece_sizes(source_kind,source_id,variant_id,serial,raw_size,size_key,size_meta)
    select 'boutique',p.id::text,p.variant_id,p.serial,p.size,n.size_key,n.size_meta
    from public.cat_live_pieces p join pg_temp._cat_facet_stage_v2 n on n.variant_id=p.variant_id and n.origin='boutique'
      and n.serial is not distinct from p.serial and n.raw_size is not distinct from p.size and n.price is not distinct from p.price_uzs
    group by p.id,p.variant_id,p.serial,p.size,n.size_key,n.size_meta
    union all
    select 'transit',i.serial,i.variant_id,i.serial,i.size,n.size_key,n.size_meta
    from public.cat_live_incoming i join pg_temp._cat_facet_stage_v2 n on n.variant_id=i.variant_id and n.origin='transit' and n.serial=i.serial;
  insert into public.cat_size_options(size_key,size_meta)
    select distinct size_key,size_meta from pg_temp._cat_facet_stage_v2 where size_key is not null
    on conflict(size_key) do update set size_meta=excluded.size_meta;

  delete from public.cat_filter_candidates_v2 where true;
  with variant_facts as materialized (
  select v.variant_id,v.model_id,v.sort_order,case when v.to_order then v.order_price_uzs else v.price_uzs end price_uzs,f.materials,f.stone_types,f.stone_presence,f.case_mm,f.movement,f.spec_size_key,f.spec_size_meta,v.to_order
  from public.cat_variants v left join public.cat_variant_facets f using(variant_id)
  union all
  select null,m.model_id,null,null,
    array(select jsonb_array_elements_text(o.materials)),array(select jsonb_array_elements_text(o.stones)),
    o.stone_presence_v2,o.case_mm_v2,o.movement_v2,o.size_key,o.size_meta,false
  from public.cat_models m join pg_temp._cat_facet_stage_v2 o using(model_id)
  where o.variant_id is null and not exists(select 1 from public.cat_variants v where v.model_id=m.model_id)
),
pieces as materialized (
  select v.model_id,p.variant_id,'boutique'::text origin,p.serial,p.price_uzs::numeric price,ps.size_key,ps.size_meta
  from public.cat_live_pieces p join variant_facts v using(variant_id)
    left join public.cat_piece_sizes ps on ps.source_kind='boutique' and ps.source_id=p.id::text
  union all
  select v.model_id,i.variant_id,'transit',i.serial,null::numeric,ps.size_key,ps.size_meta
  from public.cat_live_incoming i join variant_facts v using(variant_id)
    left join public.cat_piece_sizes ps on ps.source_kind='transit' and ps.source_id=i.serial
  where not exists(select 1 from public.cat_live_pieces p where p.serial=i.serial)
  union all
  select v.model_id,v.variant_id,'historical',null,v.price_uzs::numeric,v.spec_size_key,v.spec_size_meta
  from variant_facts v where not exists(select 1 from public.cat_live_pieces p where p.variant_id=v.variant_id)
    and not exists(select 1 from public.cat_live_incoming i where i.variant_id=v.variant_id and not exists(select 1 from public.cat_live_pieces p where p.serial=i.serial))
),
normalised as materialized (
  select v.model_id,v.variant_id,v.sort_order,p.origin,p.serial,p.price,p.size_key,p.size_meta,coalesce(v.to_order,false) to_order,
    to_jsonb(coalesce(v.materials,'{}'::text[])) materials,to_jsonb(coalesce(v.stone_types,'{}'::text[])) stones,
    coalesce(v.stone_presence,'unspecified') stone_presence_v2,v.case_mm case_mm_v2,v.movement movement_v2
  from variant_facts v join pieces p on p.model_id=v.model_id and p.variant_id is not distinct from v.variant_id
),
facts as materialized (
  select n.model_id,n.variant_id,n.sort_order,n.origin,n.price,n.size_meta,n.size_key,
    jsonb_build_object('category',jsonb_build_array(m.category),'types',jsonb_build_array(m.retail_category),
      'brands',jsonb_build_array(m.brand),'collections',case when m.collection is null then '[]'::jsonb else jsonb_build_array(jsonb_build_object('brand',m.brand,'collection',m.collection)) end,
      'genders',case when m.gender is null then '[]'::jsonb else jsonb_build_array(m.gender) end,
      'availability',jsonb_build_array('all') || case when n.origin<>'historical' then jsonb_build_array(n.origin) else '[]'::jsonb end ||
        case when n.to_order then '["order"]'::jsonb else '[]'::jsonb end ||
        case when not m.to_order and m.model_id not in(select pp.model_id from pieces pp where pp.origin<>'historical') then '["out"]'::jsonb else '[]'::jsonb end,
      'materials',n.materials,'stone_types',n.stones,
      'stone_presence',jsonb_build_array(n.stone_presence_v2),
      'movements',case when n.movement_v2 is null then '[]'::jsonb else jsonb_build_array(n.movement_v2) end,
      'case_diameters_mm',case when n.case_mm_v2 is null then '[]'::jsonb else jsonb_build_array(n.case_mm_v2) end,
      'sizes',case when n.size_key is null then '[]'::jsonb else jsonb_build_array(n.size_key) end,
      'price',n.price,'incomplete',cardinality(m.missing_crucial)>0,
      'serial',lower(n.serial),
      'known_serials','[]'::jsonb,
      'search',lower(coalesce(m.search_text,''))) c
  from normalised n join public.cat_models m using(model_id)
  where not m.hidden
)
  insert into public.cat_filter_candidates_v2(candidate_id,model_id,variant_id,sort_order,origin,serial,price,size_key,size_meta,c)
  select row_number() over(order by model_id,variant_id,origin,price,size_key,c::text),model_id,variant_id,sort_order,origin,
    c->>'serial',price,size_key,size_meta,c-'known_serials' from facts;
  delete from public.cat_filter_options_v2 where true;
  insert into public.cat_filter_options_v2(group_key,value)
  select distinct g.key,x.value from public.cat_filter_candidates_v2 t
    cross join unnest(array['category','types','brands','collections','availability','materials','stone_types','stone_presence','movements','case_diameters_mm','sizes','genders']) g(key)
    cross join lateral jsonb_array_elements(t.c->g.key) x;

  with payload as (with normalised as materialized (select * from public.cat_filter_candidates_v2),
size_catalog as materialized (select size_key,size_meta from public.cat_size_options),
input as (
  select '{"action":"facets","filter_version":2,"filters":{"category":null,"types":[],"brands":[],"collections":[],"availability":"all","materials":[],"stone_types":[],"stone_presence":null,"movements":[],"case_diameters_mm":[],"case_unspecified":false,"sizes":[],"genders":[],"price_min_uzs":null,"price_max_uzs":null,"q":"","incomplete":false},"sort":"newest","limit":60,"offset":0}'::jsonb->'filters' f
),
request as (
  select f || jsonb_build_object('sizes',coalesce((select jsonb_agg(e.value order by e.value) from jsonb_array_elements(f->'sizes') e where not exists (
    select 1 from size_catalog sc where to_jsonb(sc.size_key)=e.value and (
      (f->>'category' is not null and f->>'category'<>'jewellery') or
      (jsonb_array_length(f->'types')>0 and not (f->'types') @> jsonb_build_array(sc.size_meta->'product_type'))
    ))),'[]'::jsonb)) f,
    coalesce((select jsonb_agg(jsonb_build_object('field','sizes','removed',e.value,'reason','incompatible_type')) from jsonb_array_elements(f->'sizes') e where exists (
      select 1 from size_catalog sc where to_jsonb(sc.size_key)=e.value and (
        (f->>'category' is not null and f->>'category'<>'jewellery') or
        (jsonb_array_length(f->'types')>0 and not (f->'types') @> jsonb_build_array(sc.size_meta->'product_type'))
      ))),'[]'::jsonb) adjustments
  from input
),
facts as materialized (
  select n.model_id,n.variant_id,n.sort_order,n.origin,n.price,n.size_meta,n.size_key,
    n.c || jsonb_build_object('known_serials',(select coalesce(jsonb_agg(distinct p.serial),'[]'::jsonb) from public.cat_filter_candidates_v2 p
      where p.serial in (select regexp_split_to_table(lower((select f->>'q' from request)),'\s+')))) c
  from normalised n
),
checks as materialized (select facts.*,array_remove(array[case when ((f->'category' is null or f->'category'='null'::jsonb or f->'category'='[]'::jsonb or exists(select 1 from jsonb_array_elements(case when jsonb_typeof(f->'category')='array' then f->'category' else jsonb_build_array(f->'category') end) x where (c->'category') @> jsonb_build_array(x.value)))) is not true then 'category'::text end,
case when ((f->'types' is null or f->'types'='null'::jsonb or f->'types'='[]'::jsonb or exists(select 1 from jsonb_array_elements(case when jsonb_typeof(f->'types')='array' then f->'types' else jsonb_build_array(f->'types') end) x where (c->'types') @> jsonb_build_array(x.value)))) is not true then 'types'::text end,
case when ((f->'brands' is null or f->'brands'='null'::jsonb or f->'brands'='[]'::jsonb or exists(select 1 from jsonb_array_elements(case when jsonb_typeof(f->'brands')='array' then f->'brands' else jsonb_build_array(f->'brands') end) x where (c->'brands') @> jsonb_build_array(x.value)))) is not true then 'brands'::text end,
case when ((f->'collections' is null or f->'collections'='null'::jsonb or f->'collections'='[]'::jsonb or exists(select 1 from jsonb_array_elements(case when jsonb_typeof(f->'collections')='array' then f->'collections' else jsonb_build_array(f->'collections') end) x where (c->'collections') @> jsonb_build_array(x.value)))) is not true then 'collections'::text end,
case when ((f->'availability' is null or f->'availability'='null'::jsonb or f->'availability'='[]'::jsonb or f->'availability'='"all"'::jsonb or exists(select 1 from jsonb_array_elements(case when jsonb_typeof(f->'availability')='array' then f->'availability' else jsonb_build_array(f->'availability') end) x where (c->'availability') @> jsonb_build_array(x.value)))) is not true then 'availability'::text end,
case when ((f->'materials' is null or f->'materials'='null'::jsonb or f->'materials'='[]'::jsonb or exists(select 1 from jsonb_array_elements(case when jsonb_typeof(f->'materials')='array' then f->'materials' else jsonb_build_array(f->'materials') end) x where (c->'materials') @> jsonb_build_array(x.value)))) is not true then 'materials'::text end,
case when ((f->'stone_types' is null or f->'stone_types'='null'::jsonb or f->'stone_types'='[]'::jsonb or exists(select 1 from jsonb_array_elements(case when jsonb_typeof(f->'stone_types')='array' then f->'stone_types' else jsonb_build_array(f->'stone_types') end) x where (c->'stone_types') @> jsonb_build_array(x.value)))) is not true then 'stone_types'::text end,
case when ((f->'stone_presence' is null or f->'stone_presence'='null'::jsonb or f->'stone_presence'='[]'::jsonb or exists(select 1 from jsonb_array_elements(case when jsonb_typeof(f->'stone_presence')='array' then f->'stone_presence' else jsonb_build_array(f->'stone_presence') end) x where (c->'stone_presence') @> jsonb_build_array(x.value)))) is not true then 'stone_presence'::text end,
case when ((f->'movements' is null or f->'movements'='null'::jsonb or f->'movements'='[]'::jsonb or exists(select 1 from jsonb_array_elements(case when jsonb_typeof(f->'movements')='array' then f->'movements' else jsonb_build_array(f->'movements') end) x where (c->'movements') @> jsonb_build_array(x.value)))) is not true then 'movements'::text end,
case when ((f->'sizes' is null or f->'sizes'='null'::jsonb or f->'sizes'='[]'::jsonb or exists(select 1 from jsonb_array_elements(case when jsonb_typeof(f->'sizes')='array' then f->'sizes' else jsonb_build_array(f->'sizes') end) x where (c->'sizes') @> jsonb_build_array(x.value)))) is not true then 'sizes'::text end,
case when ((f->'genders' is null or f->'genders'='null'::jsonb or f->'genders'='[]'::jsonb or exists(select 1 from jsonb_array_elements(case when jsonb_typeof(f->'genders')='array' then f->'genders' else jsonb_build_array(f->'genders') end) x where (c->'genders') @> jsonb_build_array(x.value)))) is not true then 'genders'::text end,
case when (((coalesce(jsonb_array_length(f->'case_diameters_mm'),0)=0 and not coalesce((f->>'case_unspecified')::boolean,false)) or ((c->'case_diameters_mm') <@ (f->'case_diameters_mm') and (c->'case_diameters_mm') <> '[]'::jsonb) or (coalesce((f->>'case_unspecified')::boolean,false) and (c->'case_diameters_mm')='[]'::jsonb))) is not true then 'case_diameters_mm'::text end,
case when (((f->>'price_min_uzs' is null or (c->>'price')::numeric >= (f->>'price_min_uzs')::numeric) and (f->>'price_max_uzs' is null or (c->>'price')::numeric <= (f->>'price_max_uzs')::numeric))) is not true then 'price'::text end,
case when ((not coalesce((f->>'incomplete')::boolean,false) or (c->>'incomplete')::boolean)) is not true then 'incomplete'::text end,
case when (not exists(select 1 from regexp_split_to_table(lower(coalesce(f->>'q','')), '\s+') w where w<>'' and case when (c->'known_serials') ? w then coalesce(c->>'serial','')<>w else position(w in c->>'search')=0 end)) is not true then 'q'::text end],null) failed_groups from facts cross join request),
matched as materialized (select * from checks where cardinality(failed_groups)=0),
groups(key,mode) as (values ('category','single'),('types','multi'),('brands','multi'),('collections','multi'),('availability','single'),('materials','multi'),('stone_types','multi'),('stone_presence','single'),('movements','multi'),('case_diameters_mm','multi'),('sizes','multi'),('genders','multi')),
universe as materialized (
  select group_key key,value from public.cat_filter_options_v2
  union select 'case_diameters_mm','"unspecified"'::jsonb
  union select g.key,e.value from groups g cross join request r cross join lateral jsonb_array_elements(case when g.key='case_diameters_mm' then r.f->g.key
    when jsonb_typeof(r.f->g.key)='array' then r.f->g.key when r.f->g.key <> 'null'::jsonb then jsonb_build_array(r.f->g.key) else '[]'::jsonb end) e
),
group_matches as (
  select g.key,t.model_id,t.c from groups g cross join checks t where t.failed_groups <@ array[g.key]
),
counts as materialized (
  select u.key,u.value,coalesce(z.n,0) n from universe u left join (
    select key,value,count(*) n from (select distinct t.key,v.value,t.model_id from group_matches t
      cross join lateral jsonb_array_elements(case when t.key='case_diameters_mm' and t.c->t.key='[]'::jsonb then '["unspecified"]'::jsonb else t.c->t.key end) v
     ) distinct_models group by key,value
  ) z on z.key=u.key and z.value=u.value
),
facet_rows as (
  select g.key,g.mode,
    case when g.key in ('movements','case_diameters_mm') then (r.f->>'category' is null or r.f->>'category'='watch') and (jsonb_array_length(r.f->'types')=0 or r.f->'types' @> '["watch"]'::jsonb)
      when g.key='sizes' then r.f->>'category' is null or r.f->>'category'='jewellery' else true end applicable,
    coalesce((select jsonb_agg(jsonb_build_object('value',ct.value,'count',ct.n,
      'selected',coalesce(case when ct.key='case_diameters_mm' and ct.value='"unspecified"'::jsonb then (r.f->>'case_unspecified')::boolean
        when jsonb_typeof(r.f->ct.key)='array' then r.f->ct.key @> jsonb_build_array(ct.value) else r.f->ct.key=ct.value end,false),
      'disabled',ct.n=0 and not coalesce(case when ct.key='case_diameters_mm' and ct.value='"unspecified"'::jsonb then (r.f->>'case_unspecified')::boolean
        when jsonb_typeof(r.f->ct.key)='array' then r.f->ct.key @> jsonb_build_array(ct.value) else r.f->ct.key=ct.value end,false),
      'metadata',case when ct.key='sizes' then (select sc.size_meta || jsonb_build_object('provenance',(select jsonb_agg(distinct n.origin) from normalised n where n.size_key=sc.size_key)) from size_catalog sc where to_jsonb(sc.size_key)=ct.value limit 1) end) order by ct.value)
      from counts ct where ct.key=g.key),'[]'::jsonb) options
  from groups g cross join request r
)
  select jsonb_build_object('facets',(select jsonb_agg(to_jsonb(facet_rows) order by key) from facet_rows),'total',(select count(distinct model_id) from matched)) v)
  update public.cat_facet_revision set unfiltered_facets=(select (v->'facets') from payload),
    total_models=(select (v->>'total')::bigint from payload) where singleton;

  update public.cat_facet_revision set counter=counter+1,rebuilt_at=clock_timestamp() where singleton;
  perform set_config('delardi.facet_refresh_v2',coalesce(previous_guard,''),true);
exception when others then
  perform set_config('delardi.facet_refresh_v2',coalesce(previous_guard,''),true);
  raise;
end
$_$;


--
-- Name: cat_rebuild_facets_v2_safe(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.cat_rebuild_facets_v2_safe() RETURNS void
    LANGUAGE plpgsql
    SET search_path TO ''
    AS $$
begin
  perform public.cat_rebuild_facets_v2();
exception when others then
  raise warning 'cat_rebuild_facets_v2 failed; v2 facet cache left stale: %', sqlerrm;
end
$$;


--
-- Name: cat_rebuild_search(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.cat_rebuild_search() RETURNS void
    LANGUAGE sql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$ select public.cat_rebuild_search(null::text[]); $$;


--
-- Name: cat_rebuild_search(text[]); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.cat_rebuild_search(p_models text[]) RETURNS void
    LANGUAGE sql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
  update cat_models m set search_text = lower(concat_ws(' ',
      m.article, m.model_id, m.brand, array_to_string(m.brand_raw,' '), m.category, m.retail_category, m.subcategory,
      m.collection, m.model_name, m.name_en, m.name_ru, m.material,
      (select string_agg(concat_ws(' ', v.variant_id, v.colour_code, v.colour_name_en, v.colour_name_ru, v.material,
                                   v.description_ru, v.description_en), ' ') from cat_variants v where v.model_id = m.model_id),
      (select string_agg(a.value, ' ') from cat_attributes a join cat_variants v using (variant_id) where v.model_id = m.model_id),
      (select string_agg(p.serial, ' ') from ops_pieces p join cat_variants v using (variant_id) where v.model_id = m.model_id and p.state in ('in_stock', 'reserved', 'booked_out', 'damaged'))
  )) where p_models is null or m.model_id in (select unnest(p_models));
$$;


--
-- Name: cat_reference(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.cat_reference() RETURNS jsonb
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
  select jsonb_build_object(
    'brands', (select jsonb_agg(jsonb_build_object('brand', brand, 'models', n, 'in_stock', s, 'in_transit', t, 'to_order', o) order by brand)
               from (select brand, count(*) n, count(*) filter (where in_stock) s, count(*) filter (where qty_transit > 0) t,
                            count(*) filter (where to_order) o
                       from (select * from cat_models where not hidden) cat_models group by brand) b),
    'categories', (select jsonb_agg(jsonb_build_object('category', category, 'retail_category', retail_category, 'models', n, 'in_stock', s) order by category, retail_category)
               from (select category, retail_category, count(*) n, count(*) filter (where in_stock) s from (select * from cat_models where not hidden) cat_models group by 1,2) c),
    'collections', (select jsonb_agg(jsonb_build_object('brand', brand, 'collection', collection, 'models', n, 'in_stock', s) order by brand, collection)
               from (select brand, collection, count(*) n, count(*) filter (where in_stock) s from (select * from cat_models where not hidden) cat_models where collection is not null group by 1,2) k),
    'metals', (select jsonb_agg(jsonb_build_object('key', k, 'models', n, 'in_stock', s) order by s desc)
               from (select unnest(metal_keys) k, count(*) n, count(*) filter (where in_stock) s from (select * from cat_models where not hidden) cat_models group by 1) x),
    'stones', (select jsonb_agg(jsonb_build_object('key', k, 'models', n, 'in_stock', s) order by s desc)
               from (select unnest(stone_keys) k, count(*) n, count(*) filter (where in_stock) s from (select * from cat_models where not hidden) cat_models group by 1) x),
    'movements', (select jsonb_agg(jsonb_build_object('key', movement, 'models', n, 'in_stock', s) order by s desc)
               from (select movement, count(*) n, count(*) filter (where in_stock) s from (select * from cat_models where not hidden) cat_models where movement is not null group by 1) x),
    'sizes', (select jsonb_agg(jsonb_build_object('cat', retail_category, 'size', sz, 'models', n, 'in_stock', s) order by retail_category, sz)
               from (select retail_category, unnest(size_keys) sz, count(*) n, count(*) filter (where in_stock) s from (select * from cat_models where not hidden) cat_models group by 1,2) x),
    'case_mm', (select jsonb_build_object('min', min(case_mm), 'max', max(case_mm), 'models', count(*)) from (select * from cat_models where not hidden) cat_models where case_mm is not null),
    'expected', (select jsonb_agg(jsonb_build_object('category', category, 'key', key, 'section', section, 'crucial', crucial) order by category, sort_order) from cat_expected_keys),
    'run', (select jsonb_build_object('id', id, 'run_at', run_at, 'source_built', source_built, 'counts', counts) from cat_import_runs order by id desc limit 1)
  );
$$;


--
-- Name: cat_refresh_arrival_dates(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.cat_refresh_arrival_dates() RETURNS integer
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
declare n integer;
begin
  with d as (
    select p.model_id, max(coalesce(r.arrival_date, r.invoice_date, p.arrived_on)) arr
    from ops_pieces p left join ops_receipts r on r.receipt_id = p.receipt_id
    where p.state = 'in_stock' and p.model_id is not null
    group by p.model_id)
  update cat_models m set latest_arrival_date = d.arr
  from (select m2.model_id, d.arr from cat_models m2 left join d using (model_id)) d
  where d.model_id = m.model_id and m.latest_arrival_date is distinct from d.arr;
  get diagnostics n = row_count;
  return n;
end $$;


--
-- Name: cat_refresh_arrival_dates_trg(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.cat_refresh_arrival_dates_trg() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
begin perform cat_refresh_arrival_dates(); return null; end $$;


--
-- Name: cat_refresh_hidden(text[]); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.cat_refresh_hidden(p_models text[]) RETURNS void
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
begin
  update cat_models m set hidden = x.h
    from (select m2.model_id,
                 ((not m2.to_order and m2.new_since is not null and m2.import_run is null
                   and not exists (select 1 from ops_pieces o where o.model_id = m2.model_id))
                  -- gone: Colibri no longer sends it (gone_since is set and cleared by cat_load only), and none of the
                  -- load's guards holds now: not marked to order, not shipping, no piece of it held. A gone design a
                  -- stock upload puts a piece on is shown at once; the next load then clears its date.
                  or (m2.gone_since is not null and not m2.to_order
                      and not exists (select 1 from cat_incoming i where i.model_id = m2.model_id)
                      and not exists (select 1 from ops_pieces o where o.model_id = m2.model_id and o.state not in ('sold', 'not_received')))) h
            from cat_models m2 where p_models is null or m2.model_id = any(p_models)) x
   where m.model_id = x.model_id and m.hidden is distinct from x.h;
  if found then update cat_facet_revision set dirty = true where singleton and not dirty; end if;
end $$;


--
-- Name: cat_refresh_if_dirty(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.cat_refresh_if_dirty() RETURNS boolean
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    SET statement_timeout TO '120s'
    AS $$
begin
  if not coalesce((select dirty from cat_facet_revision where singleton), false) then return false; end if;
  -- The one lock every catalogue writer takes (a piece change in cat_refresh_stock, a load, this rebuild), so they
  -- run one after another and cannot deadlock on model and revision rows. Busy: leave it for the next read.
  if not pg_try_advisory_xact_lock(hashtext('cat_refresh_stock')) then return false; end if;
  if not coalesce((select dirty from cat_facet_revision where singleton), false) then return false; end if;   -- rebuilt while we looked
  update cat_facet_revision set dirty = false where singleton;
  perform cat_rebuild_search();
  perform cat_rebuild_facets();
  perform cat_rebuild_facets_v2_safe();
  return true;
end $$;


--
-- Name: cat_refresh_stock(text[]); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.cat_refresh_stock(p_models text[] DEFAULT NULL::text[]) RETURNS integer
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
declare n int;
begin
  -- One refresh at a time: two sales of the same colour committed side by side would each count the other's piece
  -- as still in stock. Waiting here means the counts below are read after the other change is committed.
  perform pg_advisory_xact_lock(hashtext('cat_refresh_stock'));
  update cat_variants v set qty_stock = c.s, in_stock = c.s > 0, qty_transit = c.t
    from (select t.variant_id,
                 (count(*) filter (where o.state = 'in_stock'))::int s,
                 (count(*) filter (where o.state = 'in_transit'))::int t
            from cat_variants t left join ops_pieces o on o.variant_id = t.variant_id
           where p_models is null or t.model_id = any(p_models)
           group by t.variant_id) c
   where v.variant_id = c.variant_id
     and (v.qty_stock, v.in_stock, v.qty_transit) is distinct from (c.s, c.s > 0, c.t);

  update cat_models m
     set qty_stock = x.s, in_stock = x.s > 0, qty_transit = x.t,
         price_min_uzs = coalesce(x.pmin, m.price_min_uzs), price_max_uzs = coalesce(x.pmax, m.price_max_uzs),   -- nothing in stock: the last known price stays
         size_keys = x.sizes
    from (select m2.model_id,
                 coalesce((select sum(v.qty_stock) from cat_variants v where v.model_id = m2.model_id), 0)::int s,
                 coalesce((select sum(v.qty_transit) from cat_variants v where v.model_id = m2.model_id), 0)::int t,
                 l.pmin, l.pmax, coalesce(l.sizes, '{}') sizes
            from cat_models m2
            left join lateral (
              select min(p.price_uzs) pmin, max(p.price_uzs) pmax,
                     array_agg(distinct btrim(p.size) order by btrim(p.size)) filter (where p.size is not null and btrim(p.size) <> '') sizes
                from cat_live_pieces p join cat_variants v using (variant_id) where v.model_id = m2.model_id) l on true
           where p_models is null or m2.model_id = any(p_models)) x
   where m.model_id = x.model_id
     and (m.qty_stock, m.in_stock, m.qty_transit, m.price_min_uzs, m.price_max_uzs, m.size_keys)
         is distinct from (x.s, x.s > 0, x.t, coalesce(x.pmin, m.price_min_uzs), coalesce(x.pmax, m.price_max_uzs), x.sizes);
  get diagnostics n = row_count;
  -- the rank (0 in stock, 1 in transit, 2 to order, 3 otherwise) follows the counts
  update cat_models m set avail_rank = cat_avail_rank(m.in_stock, m.qty_transit, m.to_order)
   where (p_models is null or m.model_id = any(p_models))
     and m.avail_rank is distinct from cat_avail_rank(m.in_stock, m.qty_transit, m.to_order);
  update cat_facet_revision set dirty = true where singleton and not dirty;
  perform cat_refresh_hidden(p_models);   -- F8: a piece arrives: shown again
  return n;
end $$;


--
-- Name: cat_refresh_to_order(text[]); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.cat_refresh_to_order(p_models text[]) RETURNS void
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
begin
  perform pg_advisory_xact_lock(hashtext('cat_refresh_stock'));   -- the catalogue writers' lock (see cat_refresh_stock)
  update cat_models m
     set to_order = x.t, order_price_min_uzs = x.pmin, order_price_max_uzs = x.pmax,
         avail_rank = cat_avail_rank(m.in_stock, m.qty_transit, x.t)
    from (select m2.model_id, coalesce(bool_or(v.to_order), false) t,
                 min(v.order_price_uzs) filter (where v.to_order) pmin, max(v.order_price_uzs) filter (where v.to_order) pmax
            from cat_models m2 left join cat_variants v on v.model_id = m2.model_id
           where p_models is null or m2.model_id = any(p_models)
           group by m2.model_id) x
   where m.model_id = x.model_id
     and (m.to_order, m.order_price_min_uzs, m.order_price_max_uzs, m.avail_rank)
         is distinct from (x.t, x.pmin, x.pmax, cat_avail_rank(m.in_stock, m.qty_transit, x.t));
  if found then update cat_facet_revision set dirty = true where singleton and not dirty; end if;
  perform cat_refresh_hidden(p_models);   -- F8: off order and never held: hidden
end $$;


--
-- Name: cat_ru_for(text[]); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.cat_ru_for(vals text[]) RETURNS TABLE(en text, ru text)
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
  select t.en, t.ru from cat_text_ru t where t.en = any(vals) $$;


--
-- Name: cat_size_from_ref(text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.cat_size_from_ref(a text) RETURNS text
    LANGUAGE sql IMMUTABLE
    SET search_path TO 'public', 'pg_temp'
    AS $_$
  select case
    when right(a,3) = '000' or right(a,3) !~ '^[0-9]{2}[0-9]$' then null
    when substr(a,2,1) = 'A' then ltrim(substr(right(a,3),1,2),'0')
    else ltrim(substr(right(a,3),1,2),'0') || ' cm' end $_$;


--
-- Name: cat_stock_changed_trg(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.cat_stock_changed_trg() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
declare ids text[];
begin
  if tg_op = 'INSERT' then
    select array_agg(distinct v.model_id) into ids from new_rows n join cat_variants v on v.variant_id = n.variant_id;
  elsif tg_op = 'DELETE' then
    select array_agg(distinct v.model_id) into ids from old_rows o join cat_variants v on v.variant_id = o.variant_id;
  else
    select array_agg(distinct v.model_id) into ids
      from old_rows o join new_rows n using (piece_id)
      join cat_variants v on v.variant_id in (o.variant_id, n.variant_id)
     where (o.state, o.variant_id, o.size, o.price_uzs, o.serial) is distinct from (n.state, n.variant_id, n.size, n.price_uzs, n.serial);
  end if;
  if ids is not null then perform cat_refresh_stock(ids); end if;
  return null;
end $$;


--
-- Name: cat_txn_display(text, text, text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.cat_txn_display(p_model text, p_variant text, p_item text, OUT variant_id text, OUT name_ru text, OUT name_en text, OUT thumb_url text) RETURNS record
    LANGUAGE plpgsql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $_$
declare
  m record; code text; cnt int; enr_ru text; enr_en text; sib_ru text; sib_en text;
  col_ru text; col_en text; type_ru text; type_en text; label text;
  base constant text := 'https://hugduzqwyqwryicfzipu.supabase.co/storage/v1/object/public/catalogue-photos/';
begin
  variant_id := p_variant;
  if p_model is null then return; end if;
  select * into m from cat_models where model_id = p_model;
  if not found then return; end if;
  select count(*) into cnt from cat_variants v where v.model_id = p_model;
  -- The colour sold, read from Colibri's own words when the article does not say it.
  if variant_id is null and cnt > 1 then
    code := case when p_item ~* 'бел' then 'WG' when p_item ~* '(розов|красн)' then 'PG'
                 when p_item ~* '(жёлт|желт)' then 'YG' end;
    if code is not null then
      select v.variant_id into variant_id from cat_variants v
        where v.model_id = p_model and (upper(v.variant_id) like '%' || code or (code = 'PG' and upper(v.variant_id) like '%RG'))
        order by v.sort_order limit 1;
    end if;
  elsif variant_id is null then
    select v.variant_id into variant_id from cat_variants v where v.model_id = p_model limit 1;
  end if;
  if variant_id is not null then
    code := upper(substring(variant_id from '(WG|YG|PG|RG)$'));
    col_ru := case code when 'WG' then 'белое золото' when 'YG' then 'жёлтое золото' when 'PG' then 'розовое золото' when 'RG' then 'розовое золото' end;
    col_en := case code when 'WG' then 'white gold' when 'YG' then 'yellow gold' when 'PG' then 'rose gold' when 'RG' then 'rose gold' end;
    -- 1. the researched name of the colour sold
    select max(a.value) filter (where a.key = 'name_ru'), max(a.value) filter (where a.key = 'name_en')
      into enr_ru, enr_en from cat_attributes a where a.variant_id = cat_txn_display.variant_id and a.key in ('name_ru','name_en') and a.flag <> 'colibri_only';
  end if;
  -- 2. a sibling colour's researched name, its metal swapped for the colour sold (or dropped)
  if enr_ru is null or enr_en is null then
    select max(a.value) filter (where a.key = 'name_ru'), max(a.value) filter (where a.key = 'name_en')
      into sib_ru, sib_en from cat_attributes a join cat_variants v using (variant_id)
      where v.model_id = p_model and a.key in ('name_ru','name_en') and a.flag <> 'colibri_only';
    if sib_ru is not null and enr_ru is null then
      enr_ru := case when cnt > 1 and sib_ru ~ ',[^,]*золот[^,]*$' then regexp_replace(sib_ru, ',[^,]*$', '') || coalesce(', ' || col_ru, '') else sib_ru end;
    end if;
    if sib_en is not null and enr_en is null then
      enr_en := case when cnt > 1 and sib_en ~* ',[^,]*gold[^,]*$' then regexp_replace(sib_en, ',[^,]*$', '') || coalesce(', ' || col_en, '') else sib_en end;
    end if;
  end if;
  -- 3. type, brand and model or collection
  if enr_ru is null or enr_en is null then
    label := coalesce(m.model_name, m.collection);
    if label is not null then
      type_ru := case m.retail_category when 'ring' then 'Кольцо' when 'earrings' then 'Серьги' when 'necklace' then 'Колье'
        when 'bracelet' then 'Браслет' when 'cufflinks' then 'Запонки' when 'watch' then 'Часы' when 'strap' then 'Ремешок'
        when 'clasp' then 'Застёжка' when 'bracelet_element' then 'Элемент браслета' end;
      type_en := case m.retail_category when 'ring' then 'ring' when 'earrings' then 'earrings' when 'necklace' then 'necklace'
        when 'bracelet' then 'bracelet' when 'cufflinks' then 'cufflinks' when 'watch' then 'watch' when 'strap' then 'strap'
        when 'clasp' then 'clasp' when 'bracelet_element' then 'bracelet element' end;
      enr_ru := coalesce(enr_ru, concat_ws(' ', type_ru, m.brand, label) || coalesce(', ' || col_ru, ''));
      enr_en := coalesce(enr_en, concat_ws(' ', m.brand, label, type_en) || coalesce(', ' || col_en, ''));
    end if;
  end if;
  name_ru := enr_ru; name_en := enr_en;
  -- the colour's first photo, else the model's
  select base || p.path_thumb into thumb_url from cat_photos p
    where p.model_id = p_model and (p.variant_id = cat_txn_display.variant_id or p.variant_id is null)
    order by (p.variant_id is null), p.ord limit 1;
  if thumb_url is null and m.image_key is not null then thumb_url := base || m.image_key; end if;
end $_$;


--
-- Name: cat_variants_to_order_default(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.cat_variants_to_order_default() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
begin
  new.to_order := coalesce(new.to_order, false);
  return new;
end $$;


--
-- Name: crm_accept_single_source(text, text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.crm_accept_single_source(p_id text, p_actor text) RETURNS integer
    LANGUAGE plpgsql
    SET search_path TO 'public', 'pg_temp'
    AS $$
declare r crm_clients%rowtype; v_fields text[] := '{}';
begin
  r := crm_open_record(p_id);
  if r.name_flag = 'gap' then
    update crm_clients set name_confirmed = coalesce(crm_blank(name_colibri), crm_blank(name_marketing)), name_flag = 'rule' where client_id = p_id;
    v_fields := array_append(v_fields, 'name');
  end if;
  if r.phone_flag = 'gap' then
    update crm_clients set phone_confirmed = coalesce(crm_blank(phone_colibri), crm_blank(phone_marketing)), phone_flag = 'rule' where client_id = p_id;
    v_fields := array_append(v_fields, 'phone');
  end if;
  if r.gender_flag = 'gap' then
    update crm_clients set gender_confirmed = coalesce(crm_blank(gender_colibri), crm_blank(gender_marketing)), gender_flag = 'rule' where client_id = p_id;
    v_fields := array_append(v_fields, 'gender');
  end if;
  if r.dob_flag = 'gap' then
    update crm_clients set dob_confirmed = coalesce(dob_colibri, dob_marketing), dob_flag = 'rule' where client_id = p_id;
    v_fields := array_append(v_fields, 'dob');
  end if;
  if cardinality(v_fields) = 0 then perform crm_fail('Nothing on this record is held by one source only.'); end if;
  insert into crm_events (client_id, actor, action, new_value, note)
  values (p_id, p_actor, 'single_source_accepted', array_to_string(v_fields, ','), 'Values held by one source only were accepted as they are.');
  return cardinality(v_fields);
end $$;


--
-- Name: crm_add_note(text, text, text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.crm_add_note(p_id text, p_note text, p_actor text) RETURNS void
    LANGUAGE plpgsql
    SET search_path TO 'public', 'pg_temp'
    AS $$
declare v_note text := crm_blank(p_note);
begin
  perform 1 from crm_clients where client_id = p_id;
  if not found then perform crm_fail('No record with that reference.'); end if;
  if v_note is null or char_length(v_note) < 2 then perform crm_fail('Write the note first.'); end if;
  if char_length(v_note) > 1000 then perform crm_fail('Keep a note under 1,000 characters.'); end if;
  insert into crm_events (client_id, actor, action, note) values (p_id, p_actor, 'note', v_note);
end $$;


--
-- Name: crm_apply_survivorship(text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.crm_apply_survivorship(p_actor text DEFAULT 'system'::text) RETURNS TABLE(fld text, n_agreed integer, n_gap integer, n_conflict integer, n_empty integer)
    LANGUAGE plpgsql
    SET search_path TO 'public', 'pg_temp'
    AS $$
declare v_rows int;
begin
  update public.crm_clients c set
    name_flag = s.f,
    name_confirmed = case when s.f = 'agreed' then public.crm_blank(c.name_colibri) end
  from (
    select client_id,
           case
             when public.crm_blank(name_colibri) is null
              and public.crm_blank(name_marketing) is null then 'none'
             when public.crm_blank(name_marketing) is null then 'gap'
             when public.crm_blank(name_colibri)   is null then 'gap'
             when public.crm_name_agrees(name_colibri, name_marketing) then 'agreed'
             else 'conflict'
           end as f
    from public.crm_clients
  ) s
  where s.client_id = c.client_id
    and c.name_flag in ('none','agreed','gap','conflict');

  update public.crm_clients c set
    phone_flag = s.f,
    phone_confirmed = case when s.f = 'agreed' then public.crm_blank(c.phone_marketing) end
  from (
    select client_id,
           case
             when public.crm_blank(phone_colibri) is null
              and public.crm_blank(phone_marketing) is null then 'none'
             when public.crm_blank(phone_marketing) is null then 'gap'
             when public.crm_blank(phone_colibri)   is null then 'gap'
             when public.crm_contains(phone_colibri, phone_marketing) then 'agreed'
             else 'conflict'
           end as f
    from public.crm_clients
  ) s
  where s.client_id = c.client_id
    and c.phone_flag in ('none','agreed','gap','conflict');

  update public.crm_clients c set
    gender_flag = s.f,
    gender_confirmed = case when s.f = 'agreed' then public.crm_blank(c.gender_colibri) end
  from (
    select client_id,
           case
             when public.crm_blank(gender_colibri) is null
              and public.crm_blank(gender_marketing) is null then 'none'
             when public.crm_blank(gender_marketing) is null then 'gap'
             when public.crm_blank(gender_colibri)   is null then 'gap'
             when gender_colibri = gender_marketing then 'agreed'
             else 'conflict'
           end as f
    from public.crm_clients
  ) s
  where s.client_id = c.client_id
    and c.gender_flag in ('none','agreed','gap','conflict');

  update public.crm_clients c set
    dob_flag = s.f,
    dob_confirmed = case when s.f = 'agreed' then c.dob_colibri end
  from (
    select client_id,
           case
             when dob_colibri is null and dob_marketing is null then 'none'
             when dob_marketing is null then 'gap'
             when dob_colibri   is null then 'gap'
             when dob_colibri = dob_marketing then 'agreed'
             else 'conflict'
           end as f
    from public.crm_clients
  ) s
  where s.client_id = c.client_id
    and c.dob_flag in ('none','agreed','gap','conflict');

  select count(*) into v_rows from public.crm_clients;
  insert into public.crm_events (client_id, actor, action, note)
  values (null, p_actor, 'survivorship_pass', v_rows || ' records evaluated');

  return query
  select x.nm,
         count(*) filter (where x.f='agreed')::int,
         count(*) filter (where x.f='gap')::int,
         count(*) filter (where x.f='conflict')::int,
         count(*) filter (where x.f='none')::int
  from public.crm_clients c
  cross join lateral (values
      ('name',c.name_flag),('phone',c.phone_flag),
      ('gender',c.gender_flag),('dob',c.dob_flag)
  ) as x(nm,f)
  group by x.nm order by x.nm;
end $$;


--
-- Name: crm_assign_owner(text, text, text, text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.crm_assign_owner(p_id text, p_owner text, p_reason text, p_actor text) RETURNS void
    LANGUAGE plpgsql
    SET search_path TO 'public', 'pg_temp'
    AS $$
declare r crm_clients%rowtype; v_old text; v_old_label text; v_new_label text; v_reason text := crm_blank(p_reason);
begin
  r := crm_open_record(p_id);
  select label into v_new_label from crm_sales_reps where source_name = p_owner and active;
  if v_new_label is null then perform crm_fail('Choose a current sales rep or the shared list.'); end if;
  v_old := coalesce(r.assigned_owner, r.client_owner);
  if v_old = p_owner then perform crm_fail('That is already the owner.'); end if;
  if v_reason is not null and char_length(v_reason) > 300 then perform crm_fail('Keep the reason under 300 characters.'); end if;
  select label into v_old_label from crm_sales_reps where source_name = v_old;
  update crm_clients set assigned_owner = p_owner, assigned_by = p_actor, assigned_at = now(),
    assignment_reason = 'manual' || coalesce(': ' || v_reason, '')
  where client_id = p_id;
  insert into crm_events (client_id, actor, action, field, old_value, new_value, note)
  values (p_id, p_actor, 'owner_assigned', 'owner', coalesce(v_old_label, case when v_old is null then null else 'Former owner' end),
          v_new_label, coalesce(v_reason, 'Reassigned by hand.'));
end $$;


--
-- Name: crm_attention_ids(text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.crm_attention_ids(p_key text) RETURNS text[]
    LANGUAGE sql STABLE
    SET search_path TO 'public', 'pg_temp'
    AS $$
  -- wave 3.4: only the columns read here, so the queue's per-client brand count (brands_bought) is not computed
  with q as (select client_id, review_status, record_type, related_party, lifecycle_status, client_owner, display_name
             from crm_queue where review_status not in ('merged','deleted')),
  reps as (select source_name from crm_sales_reps where active),
  dup as (
    select e.client_id, m[1] other
    from crm_events e, regexp_matches(coalesce(e.note, ''), '\m((?:DLD|PRS)-\d{3,4})\M', 'g') m
    where e.action = 'duplicate_suspect' and m[1] <> e.client_id
  ), dup_open as (
    select d.client_id, d.other from dup d
    where not exists (select 1 from crm_events x where x.action = 'duplicate_cleared'
                        and ((x.client_id = d.client_id and x.new_value = d.other) or (x.client_id = d.other and x.new_value = d.client_id)))
      and exists (select 1 from q where q.client_id = d.client_id)
      and exists (select 1 from q where q.client_id = d.other)
  ), resolved as (
    select client_id, field, max(at) at from crm_events where action = 'field_resolved' group by 1, 2
  ), last_applied as (
    select max(id) id from crm_import_batches where status = 'applied'
  )
  select coalesce(array_agg(distinct id order by id), '{}') from (
    select client_id id from dup_open where p_key = 'duplicates'
    union all select other from dup_open where p_key = 'duplicates'
    union all
    select e.client_id from crm_events e join resolved r on r.client_id = e.client_id and r.field = e.field and e.at > r.at
    where p_key = 'changed_after_check' and e.action = 'colibri_changed'
      and exists (select 1 from q where q.client_id = e.client_id)
    union all
    select q.client_id from q join crm_clients c using (client_id), last_applied la
    where p_key = 'new_from_refresh' and c.created_by_batch = la.id and q.review_status in ('decision','confirm')
    union all
    select q.client_id from q
    where p_key = 'shared_active' and q.record_type = 'client' and not q.related_party
      and q.lifecycle_status in ('Active','At risk')
      and (q.client_owner is null or q.client_owner = 'Unassigned' or q.client_owner not in (select source_name from reps))
    union all
    select q.client_id from q join crm_clients c using (client_id)
    where p_key = 'no_phone' and q.record_type = 'client' and c.phone_flag = 'none' and crm_blank(c.phone_telegram) is null
    union all
    select q.client_id from q join crm_clients c using (client_id)
    where p_key = 'no_dob' and q.record_type = 'client' and c.dob_flag = 'none'
    union all
    select q.client_id from q
    where p_key = 'initials_only' and q.review_status <> 'lead' and coalesce(q.display_name, '') !~ '[[:alpha:]]{3,}'
    union all
    select distinct t.client_id from crm_sale_facts t join q using (client_id)   -- wave 3.4: the brand as the CRM shows it
    where p_key = 'brand_unassigned' and t.brand = 'Unassigned'
    union all
    select s.id from crm_telegram_chats ch, unnest(ch.suggested_ids) s(id)
    where p_key = 'telegram_to_confirm' and ch.link_status = 'suggested' and exists (select 1 from q where q.client_id = s.id)
  ) x
$$;


--
-- Name: crm_birthday_ids(integer); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.crm_birthday_ids(p_days integer) RETURNS text[]
    LANGUAGE sql STABLE
    SET search_path TO 'public', 'pg_temp'
    AS $$
  with t as (select (now() at time zone 'Asia/Tashkent')::date as d),
  c as (
    select q.client_id, coalesce(cl.dob_confirmed, cl.dob_colibri, cl.dob_marketing) as dob,
           extract(year from age(t.d, coalesce(cl.dob_confirmed, cl.dob_colibri, cl.dob_marketing)))::int as y, t.d
    from crm_queue q join crm_clients cl using (client_id), t
    where coalesce(cl.dob_confirmed, cl.dob_colibri, cl.dob_marketing) is not null
      and q.review_status not in ('merged','deleted')
  ), n as (
    select client_id, d,
           case when (dob + make_interval(years => y))::date = d then d
                else (dob + make_interval(years => y + 1))::date end as next_bd
    from c
  )
  select coalesce(array_agg(client_id order by next_bd, client_id), '{}')
  from n where next_bd - d between 0 and greatest(0, least(p_days, 366))
$$;


--
-- Name: crm_blank(text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.crm_blank(t text) RETURNS text
    LANGUAGE sql IMMUTABLE PARALLEL SAFE
    SET search_path TO 'public', 'pg_temp'
    AS $$
  select nullif(btrim(coalesce(t,'')),'')
$$;


--
-- Name: crm_brand_canon(text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.crm_brand_canon(p text) RETURNS text
    LANGUAGE sql STABLE
    SET search_path TO 'public', 'pg_temp'
    AS $$
  select case
    when k is null then null
    when k in ('hublot') then 'Hublot'
    when k in ('bulgari', 'bvlgari') then 'Bulgari'
    when k in ('gp', 'girard perregaux', 'girard-perregaux', 'girardperregaux') then 'Girard-Perregaux'
    when k in ('messika') then 'Messika'
    when k in ('stephen webster') then 'Stephen Webster'
    when k in ('leo pizzo') then 'Leo Pizzo'
    when k in ('dinh van') then 'Dinh Van'
    when k in ('gerald charles') then 'Gerald Charles'
    when k in ('fabio collection', 'fabio') then 'Fabio Collection'
    -- a brand spelled as the sales already spell it: the stored label of the CRM's copy first, then a ticket line's.
    -- Read from the two tables themselves: crm_lines calls this function, so it cannot read crm_lines.
    else coalesce((select brand from crm_transactions where lower(brand) = k and brand <> 'Unassigned' limit 1),
                  (select brand_raw from ops_ticket_lines where lower(brand_raw) = k and brand_raw <> 'Unassigned' limit 1),
                  initcap(btrim(p)))
  end
  from (select nullif(lower(btrim(regexp_replace(coalesce(p, ''), '\s+', ' ', 'g'))), '') as k) x
$$;


--
-- Name: crm_category_word(text, text, text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.crm_category_word(p_type text, p_crm text, p_broad text) RETURNS text
    LANGUAGE sql IMMUTABLE
    AS $$
  -- The category of a purchase line in the CRM's words (the words its pages translate). The Catalogue's type of the
  -- design wins (owner's decision, 18 Dec 2026); else the CRM's own category; else the design's broad category.
  select coalesce(
    case lower(btrim(p_type))
      when '' then null
      when 'ring' then 'Ring' when 'necklace' then 'Necklace / pendant' when 'earrings' then 'Earrings'
      when 'bracelet' then 'Bracelet' when 'watch' then 'Watch' when 'strap' then 'Strap' when 'clasp' then 'Clasp'
      when 'bracelet_element' then 'Bracelet element' when 'cufflinks' then 'Cufflinks'
      else initcap(replace(lower(btrim(p_type)), '_', ' ')) end,
    case lower(btrim(p_crm))
      when '' then null when 'unassigned' then null
      when 'jewellery' then 'Jewellery – other' when 'watch' then 'Watch' when 'accessory' then 'Accessory'
      when 'ring' then 'Ring' when 'necklace / pendant' then 'Necklace / pendant' when 'earrings' then 'Earrings'
      when 'bracelet' then 'Bracelet' when 'brooch / other' then 'Brooch / other'
      when 'jewellery – other' then 'Jewellery – other'
      else btrim(p_crm) end,
    case lower(btrim(p_broad))
      when 'jewellery' then 'Jewellery – other' when 'watch' then 'Watch' when 'accessory' then 'Accessory' end,
    nullif(btrim(p_crm), ''))
$$;


--
-- Name: crm_clear_duplicate(text, text, text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.crm_clear_duplicate(p_id text, p_other text, p_actor text) RETURNS void
    LANGUAGE plpgsql
    SET search_path TO 'public', 'pg_temp'
    AS $$
begin
  if p_id = p_other then perform crm_fail('Choose two different records.'); end if;
  perform 1 from crm_clients where client_id = p_id;
  if not found then perform crm_fail('No record with that reference.'); end if;
  perform 1 from crm_clients where client_id = p_other;
  if not found then perform crm_fail('No record with that reference.'); end if;
  insert into crm_events (client_id, actor, action, new_value, note) values
    (p_id, p_actor, 'duplicate_cleared', p_other, 'Checked: not the same person as ' || p_other || '.'),
    (p_other, p_actor, 'duplicate_cleared', p_id, 'Checked: not the same person as ' || p_id || '.');
end $$;


--
-- Name: crm_client_add(jsonb, text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.crm_client_add(p jsonb, p_actor text) RETURNS text
    LANGUAGE plpgsql
    SET search_path TO 'public', 'pg_temp'
    AS $$
declare
  v_name text := crm_blank(p->>'name');
  v_phone text := crm_blank(p->>'phone');
  v_norm text;
  v_gender text := crm_blank(p->>'gender');
  v_dob date;
  v_owner text := crm_blank(p->>'owner');
  v_src text;
  v_how text := crm_blank(p->>'how_met');
  v_note text := crm_blank(p->>'note');
  v_force boolean := coalesce((p->>'force')::boolean, false);
  v_id text;
  v_dups text[];
begin
  if v_name is null or char_length(v_name) < 3 then perform crm_fail('Write the client''s name.'); end if;
  if char_length(v_name) > 120 then perform crm_fail('Keep the name under 120 characters.'); end if;
  if v_gender is not null and v_gender not in ('M', 'F') then perform crm_fail('Gender must be M or F.'); end if;
  if v_how is not null and char_length(v_how) > 80 then perform crm_fail('Keep how you met under 80 characters.'); end if;
  if v_note is not null and char_length(v_note) > 500 then perform crm_fail('Keep the note under 500 characters.'); end if;
  begin
    v_dob := nullif(p->>'dob', '')::date;
  exception when others then perform crm_fail('That is not a date.');
  end;
  if v_dob is not null and crm_plausible_dob(v_dob, current_date) is null then
    perform crm_fail('That date of birth is outside the plausible range.');
  end if;
  if v_phone is not null then
    v_norm := crm_phone_norm(v_phone);
    if v_norm is null or length(regexp_replace(v_norm, '\D', '', 'g')) > 15 then perform crm_fail('That is not a phone number.'); end if;
  end if;

  if v_owner is null then
    v_src := 'Unassigned';
  else
    select source_name into v_src from crm_sales_reps where (label = v_owner or source_name = v_owner) and active limit 1;
    if v_src is null then perform crm_fail('Choose a current sales rep or the shared list.'); end if;
  end if;

  if not v_force then
    select array_agg(x order by x) into v_dups from (
      select c.client_id x from crm_clients c
      where c.record_state not in ('merged', 'deleted')
        and ( (v_norm is not null and c.client_id = any (crm_phone_ids(regexp_replace(v_norm, '\D', '', 'g'))))
              or crm_name_key(coalesce(c.name_confirmed, c.name_colibri, c.name_marketing)) = crm_name_key(v_name) )
      limit 5) d;
    if v_dups is not null then
      perform crm_fail('Already on file: ' || array_to_string(v_dups, ', ') || '. Open that record, or say it is a different person.');
    end if;
  end if;

  -- wave 3.4: the next number from the PRS sequence (two adds at the same moment no longer get the same one)
  v_id := crm_next_client_id('PRS');

  insert into crm_clients (client_id, record_type, record_state, in_colibri, in_marketing,
    name_marketing, phone_marketing, gender_marketing, dob_marketing, match_phone,
    client_owner, assigned_owner, assigned_by, assigned_at, assignment_reason,
    added_by_hand, how_met)
  values (v_id, 'prospect', 'open', false, true,
    v_name, v_phone, v_gender, v_dob, v_norm,
    v_src, v_src, p_actor, now(), 'manual: added by hand',
    true, v_how);

  perform crm_recompute_flags(v_id);
  insert into crm_events (client_id, actor, action, field, new_value, note)
    values (v_id, p_actor, 'created_by_hand', null, v_src, v_how);
  if v_note is not null then perform crm_add_note(v_id, v_note, p_actor); end if;
  return v_id;
end $$;


--
-- Name: crm_cockpit(text, date, integer); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.crm_cockpit(p_rep text, p_today date DEFAULT CURRENT_DATE, p_days integer DEFAULT 230) RETURNS jsonb
    LANGUAGE plpgsql STABLE SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
declare v_src text; v_label text; v_days int := greatest(coalesce(p_days, 230), 1); v jsonb;
begin
  select source_name, label into v_src, v_label from crm_sales_reps where lower(btrim(label)) = lower(btrim(coalesce(p_rep, ''))) order by active desc, id limit 1;
  if v_src is null then raise exception 'No sales rep with that name.'; end if;
  with mine as (
    select q.client_id, q.display_name, q.record_type, q.lifetime_spend_uzs, q.last_purchase_at, q.last_contact_on, q.last_contact_channel,
           q.do_not_contact, q.related_party, q.lifecycle_status, q.abc_class, q.birth_day_any, q.birth_month_any, q.birth_confirmed,
           extract(year from coalesce(k.dob_confirmed, k.dob_colibri, k.dob_marketing))::int birth_year
      from crm_queue q join crm_clients k on k.client_id = q.client_id
     where q.client_owner = v_src and q.merged_into is null and k.record_state in ('open', 'confirmed', 'parked')   -- live records only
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
end $$;


--
-- Name: crm_contact_add(text, date, text, text, text, text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.crm_contact_add(p_id text, p_on date, p_by text, p_channel text, p_note text, p_actor text) RETURNS bigint
    LANGUAGE plpgsql
    SET search_path TO 'public', 'pg_temp'
    AS $$
declare v_note text := crm_blank(p_note); v_id bigint; v_today date := (now() at time zone 'Asia/Tashkent')::date;
begin
  perform crm_open_record(p_id);
  if p_on is null then perform crm_fail('Say when the contact was.'); end if;
  if p_on > v_today then perform crm_fail('A contact cannot be in the future.'); end if;
  if p_on < date '2020-01-01' then perform crm_fail('That date is too far back.'); end if;
  if p_channel is null or p_channel not in ('visit','call','telegram','whatsapp','email','other') then perform crm_fail('Say how the contact was made.'); end if;
  if crm_blank(p_by) is null then perform crm_fail('Say who made the contact.'); end if;
  if v_note is not null and char_length(v_note) > 500 then perform crm_fail('Keep the note under 500 characters.'); end if;
  insert into crm_contacts (client_id, contacted_on, by_name, channel, note, created_by)
  values (p_id, p_on, btrim(p_by), p_channel, v_note, p_actor) returning id into v_id;
  insert into crm_events (client_id, actor, action, new_value, note) values (p_id, p_actor, 'contact_logged', p_channel, to_char(p_on, 'YYYY-MM-DD'));
  return v_id;
end $$;


--
-- Name: crm_contact_remove(text, bigint, text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.crm_contact_remove(p_id text, p_contact bigint, p_actor text) RETURNS void
    LANGUAGE plpgsql
    SET search_path TO 'public', 'pg_temp'
    AS $$
declare x crm_contacts%rowtype;
begin
  perform crm_open_record(p_id);
  select * into x from crm_contacts where id = p_contact and client_id = p_id for update;
  if not found then perform crm_fail('No such contact on this record.'); end if;
  if x.created_by <> p_actor then perform crm_fail('Only the person who logged a contact can remove it.'); end if;
  if x.created_at < now() - interval '15 minutes' then perform crm_fail('A contact can be removed only within 15 minutes of logging it.'); end if;
  delete from crm_contacts where id = p_contact;
  insert into crm_events (client_id, actor, action, new_value, note) values (p_id, p_actor, 'contact_removed', x.channel, to_char(x.contacted_on, 'YYYY-MM-DD'));
end $$;


--
-- Name: crm_contains(text, text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.crm_contains(haystack text, needle text) RETURNS boolean
    LANGUAGE sql IMMUTABLE PARALLEL SAFE
    SET search_path TO 'public', 'pg_temp'
    AS $$
  select case
    when public.crm_blank(needle) is null then true
    when public.crm_blank(haystack) is null then false
    else position(lower(btrim(needle)) in lower(haystack)) > 0
  end
$$;


--
-- Name: crm_date_add(text, text, text, integer, integer, integer, text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.crm_date_add(p_id text, p_kind text, p_label text, p_month integer, p_day integer, p_year integer, p_actor text) RETURNS bigint
    LANGUAGE plpgsql
    SET search_path TO 'public', 'pg_temp'
    AS $$
declare v_label text := crm_blank(p_label); v_id bigint;
begin
  perform crm_open_record(p_id);
  if p_kind is null or p_kind not in ('anniversary','partner_birthday','child_birthday','other') then perform crm_fail('Say what the date is.'); end if;
  if p_kind = 'other' and v_label is null then perform crm_fail('Name the date.'); end if;
  if v_label is not null and char_length(v_label) > 80 then perform crm_fail('Keep the name under 80 characters.'); end if;
  if p_month is null or p_day is null or p_month not between 1 and 12 or p_day not between 1 and 31 then perform crm_fail('That is not a real date.'); end if;
  if p_year is not null and (p_year < 1900 or p_year > extract(year from now())::int + 1) then perform crm_fail('That year is out of range.'); end if;
  begin
    perform make_date(coalesce(p_year, 2000), p_month, p_day);
  exception when others then perform crm_fail('That is not a real date.'); end;
  if (select count(*) from crm_important_dates where client_id = p_id) >= 12 then perform crm_fail('Keep it to twelve dates per client.'); end if;
  insert into crm_important_dates (client_id, kind, label, month, day, year, created_by)
  values (p_id, p_kind, v_label, p_month, p_day, p_year, p_actor) returning id into v_id;
  insert into crm_events (client_id, actor, action, field, new_value, note) values (p_id, p_actor, 'date_added', 'personal', p_kind, v_label);
  return v_id;
end $$;


--
-- Name: crm_date_remove(text, bigint, text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.crm_date_remove(p_id text, p_date bigint, p_actor text) RETURNS void
    LANGUAGE plpgsql
    SET search_path TO 'public', 'pg_temp'
    AS $$
declare x crm_important_dates%rowtype;
begin
  perform crm_open_record(p_id);
  select * into x from crm_important_dates where id = p_date and client_id = p_id for update;
  if not found then perform crm_fail('No such date on this record.'); end if;
  delete from crm_important_dates where id = p_date;
  insert into crm_events (client_id, actor, action, field, new_value, note) values (p_id, p_actor, 'date_removed', 'personal', x.kind, x.label);
end $$;


--
-- Name: crm_export_record(text, text, jsonb, integer, boolean); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.crm_export_record(p_actor text, p_kind text, p_filters jsonb, p_rows integer, p_phones boolean) RETURNS bigint
    LANGUAGE plpgsql
    SET search_path TO 'public', 'pg_temp'
    AS $$
declare
  v_id bigint;
  v_actor text := coalesce(nullif(btrim(p_actor), ''), 'unknown');
  v_kind text := case when p_kind = 'birthdays' then 'birthdays' else 'list' end;
  v_rows integer := greatest(coalesce(p_rows, 0), 0);
  v_phones boolean := coalesce(p_phones, false);
begin
  insert into crm_export_log (actor, kind, filters, rows_out, with_phones)
  values (v_actor, v_kind, coalesce(p_filters, '{}'::jsonb), v_rows, v_phones)
  returning id into v_id;
  -- wave 3.4: a notice for the administrator in Access. Who, which list, how many rows, with or without phone
  -- numbers; never a client's name, number or phone, and not the filters (a search can hold a name or a phone).
  perform sec_notice('crm_export',
    format('CRM export by %s: %s, %s %s, %s.', v_actor,
           case v_kind when 'birthdays' then 'birthday list' else 'client list' end,
           v_rows, case when v_rows = 1 then 'row' else 'rows' end,
           case when v_phones then 'with phone numbers' else 'without phone numbers' end),
    null, v_actor);
  return v_id;
end
$$;


--
-- Name: crm_export_rows(text[], boolean); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.crm_export_rows(p_ids text[], p_phones boolean DEFAULT true) RETURNS TABLE(sort_ord integer, client_id text, display_name text, phone_main text, phones_other text[], birth_day integer, birth_month integer, birth_year integer, birth_confirmed boolean, client_owner text, record_type text, review_status text, abc_class text, rfm_segment text, lifecycle_status text, lifetime_spend_uzs numeric, purchase_occasions integer, first_purchase_at date, last_purchase_at date, last_contact_on date, last_contact_by text, last_contact_channel text, do_not_contact boolean, in_telegram boolean, added_by_hand boolean, how_met text, related_party boolean)
    LANGUAGE sql STABLE
    SET search_path TO 'public', 'pg_temp'
    AS $$
  with src as (
    select q.*, c.dob_confirmed, c.dob_colibri, c.dob_marketing,
           c.phone_confirmed, c.phone_colibri, c.phone_marketing, c.phone_telegram
    from crm_queue q join crm_clients c using (client_id)
    where q.client_id = any(p_ids)
      and coalesce(q.review_status, '') not in ('merged', 'deleted')
  ),
  listed as (
    select s.client_id, t.n, t.ord
    from src s,
    lateral unnest(
      array[coalesce(s.phone_confirmed, '')]
      || string_to_array(coalesce(s.phone_colibri, ''), ';')
      || array[coalesce(s.phone_marketing, ''), coalesce(s.phone_telegram, '')]
    ) with ordinality as t(n, ord)
  ),
  cleaned as (
    select client_id, btrim(n) as n, regexp_replace(n, '\D', '', 'g') as d, ord
    from listed where length(regexp_replace(n, '\D', '', 'g')) >= 7
  ),
  uniq as (
    select distinct on (client_id, d) client_id, n, ord from cleaned order by client_id, d, ord
  ),
  ranked as (
    select client_id, n, ord, row_number() over (partition by client_id order by ord) as rn from uniq
  ),
  phones as (
    select client_id,
           max(n) filter (where rn = 1) as phone_main,
           array_remove(array_agg(n order by ord) filter (where rn > 1), null) as phones_other
    from ranked group by client_id
  ),
  bd as (
    select client_id, coalesce(dob_confirmed, dob_colibri, dob_marketing) as d,
           (dob_confirmed is not null) as conf
    from src
  )
  select
    array_position(p_ids, s.client_id)::int,
    s.client_id, s.display_name,
    case when p_phones then p.phone_main end,
    case when p_phones then coalesce(p.phones_other, '{}') end,
    extract(day from bd.d)::int, extract(month from bd.d)::int,
    case when bd.d is null then null else extract(year from bd.d)::int end,
    bd.conf,
    s.client_owner, s.record_type, s.review_status,
    s.abc_class, s.rfm_segment, s.lifecycle_status,
    s.lifetime_spend_uzs, s.purchase_occasions,
    s.first_purchase_at, s.last_purchase_at,
    s.last_contact_on, s.last_contact_by, s.last_contact_channel,
    coalesce(s.do_not_contact, false), coalesce(s.in_telegram, false),
    coalesce(s.added_by_hand, false), s.how_met, coalesce(s.related_party, false)
  from src s
  left join phones p using (client_id)
  left join bd using (client_id)
  order by 1
$$;


--
-- Name: crm_fail(text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.crm_fail(p_message text) RETURNS void
    LANGUAGE plpgsql
    SET search_path TO 'public', 'pg_temp'
    AS $$
begin
  raise exception using errcode = 'P0001', message = p_message;
end $$;


--
-- Name: crm_guess_brand(text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.crm_guess_brand(p_item text) RETURNS text
    LANGUAGE sql IMMUTABLE
    SET search_path TO 'public', 'pg_temp'
    AS $$
  select case
    when t ~ 'messika|\mmy move\M|glam.?azone' then 'Messika'
    when t ~ 'bvlgari|bulgari|serpenti|\mocto\M|lucea|\mdiva\M|b\.zero' then 'Bulgari'
    when t ~ 'hublot|big bang|classic fusion' then 'Hublot'
    when t ~ 'girard|perregaux|laureato|cat eye|gp 1966|free bridge' then 'Girard-Perregaux'
    when t ~ 'stephen webster|thorn embrace' then 'Stephen Webster'
    when t ~ 'palmiero' then 'Palmiero'
    when t ~ 'leo pizzo' then 'Leo Pizzo'
    when t ~ 'dinh van|menottes' then 'Dinh Van'
    when t ~ 'chronoswiss' then 'Chronoswiss'
    when t ~ 'gerald charles|maestro' then 'Gerald Charles'
    when t ~ 'cyrus|klepcys' then 'Cyrus'
    else null end
  from (select lower(translate(coalesce(p_item, ''), 'ё', 'е')) as t) x
$$;


--
-- Name: crm_guess_category(text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.crm_guess_category(p_item text) RETURNS text
    LANGUAGE sql IMMUTABLE
    SET search_path TO 'public', 'pg_temp'
    AS $$
  select case
    when t = '' then 'Unassigned'
    when t ~ '^(наручные )?час' then 'Watch'
    when t ~ '^(мини-)?серьг' then 'Earrings'
    when t ~ '^(кольц|обручальн|помолвочн)' then 'Ring'
    when t ~ '^(колье|подвеск|чокер)' then 'Necklace / pendant'
    when t ~ '^(теннисный )?браслет' then 'Bracelet'
    when t ~ '^запонк' then 'Brooch / other'
    when t ~ '(ремеш|ремщок|застежк|boucle)' and t !~ '(час|циферблат|корпус|watch|\d\s?(мм|mm)\M|big bang|fusion)' then 'Jewellery – other'
    when t ~ '(час|watch|циферблат|корпус|хронограф|кварц|автоматич|big bang|classic fusion|laureato|\d\s?(мм|mm)\M)' then 'Watch'
    when t ~ '(серьг|earring|пусет|boucles d.oreilles|\mbo\M)' then 'Earrings'
    when t ~ '(колье|чокер|necklace|лариат|collier|ожерель|\mco\M)' then 'Necklace / pendant'
    when t ~ '(браслет|bracelet|\mbt\M|\mbcl\M)' then 'Bracelet'
    when t ~ '(кольц|перстень|\mring\M|bague|\mbg\M)' then 'Ring'
    when t ~ '(подвес|pendant|кулон)' then 'Necklace / pendant'
    when t ~ '(запонк|брош|cufflink)' then 'Brooch / other'
    else 'Jewellery – other' end
  from (select btrim(lower(translate(coalesce(p_item, ''), 'ё', 'е'))) as t) x
$$;


--
-- Name: crm_health(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.crm_health() RETURNS jsonb
    LANGUAGE sql STABLE
    SET search_path TO 'public', 'pg_temp'
    AS $$
  -- wave 3.4: only the columns read here, so the queue's per-client brand count (brands_bought) is not computed
  with q as (select q.review_status, q.reviewed_at, c.name_flag, c.phone_flag, c.gender_flag, c.dob_flag
             from crm_queue q join crm_clients c using (client_id)),
  live as (select * from q where review_status not in ('merged','deleted','lead')),
  f as (
    select 'name' field, name_flag flag from live union all
    select 'phone', phone_flag from live union all
    select 'gender', gender_flag from live union all
    select 'dob', dob_flag from live
  ),
  keys(k, ord) as (values ('duplicates',1),('changed_after_check',2),('new_from_refresh',3),('shared_active',4),
                          ('no_phone',5),('no_dob',6),('initials_only',7),('brand_unassigned',8),('telegram_to_confirm',9)),
  raw as (
    select 'contact_channel' f, channel_raw v from crm_clients union all
    select 'purchase_for', purchase_for_raw from crm_clients union all
    select 'awareness_source', awareness_source_raw from crm_clients union all
    select 'online_interest', online_interest_raw from crm_clients union all
    select 'brand_preference', brand_preference_raw from crm_clients
  )
  select jsonb_build_object(
    'as_of', (now() at time zone 'Asia/Tashkent')::date,
    'status', (select jsonb_build_object(
        'records', count(*) filter (where review_status not in ('merged','deleted','lead')),
        'decision', count(*) filter (where review_status = 'decision'),
        'confirm', count(*) filter (where review_status = 'confirm'),
        'clean', count(*) filter (where review_status = 'clean'),
        'checked', count(*) filter (where review_status = 'checked'),
        'set_aside', count(*) filter (where review_status = 'set_aside'),
        'done', count(*) filter (where review_status in ('clean','checked')),
        'deleted', count(*) filter (where review_status = 'deleted'),
        'merged', count(*) filter (where review_status = 'merged'),
        'leads', count(*) filter (where review_status = 'lead'),
        'reviewed', count(*) filter (where reviewed_at is not null and review_status not in ('merged','deleted','lead')))
      from q),
    'fields', (select jsonb_object_agg(field, j) from (
        select field, jsonb_build_object(
          'settled', count(*) filter (where flag in ('agreed','client','delardi','manual','rule')),
          'conflict', count(*) filter (where flag = 'conflict'),
          'gap', count(*) filter (where flag = 'gap'),
          'none', count(*) filter (where flag = 'none' or flag is null)) j
        from f group by field) x),
    'trend', (select coalesce(jsonb_agg(jsonb_build_object('day', day, 'records', records, 'decision', decision,
                'confirm', confirm, 'done', done, 'set_aside', set_aside) order by day), '[]'::jsonb)
              from crm_health_snapshots where day >= (now() at time zone 'Asia/Tashkent')::date - 180),
    'activity', (select coalesce(jsonb_agg(jsonb_build_object('day', d, 'records', n) order by d), '[]'::jsonb) from (
        select (at at time zone 'Asia/Tashkent')::date d, count(distinct client_id) n from crm_events
        where at >= now() - interval '60 days'
          and action in ('field_resolved','field_reset','single_source_accepted','state_changed','merged_from',
                         'duplicate_cleared','note','do_not_contact_set','contact_note_set','referred_by_set',
                         'telegram_linked','telegram_rejected','missed_demand_set')
          and actor <> 'system'
        group by 1) a),
    'attention', (select jsonb_agg(jsonb_build_object('key', k, 'count', cardinality(ids),
                     'spend', (select coalesce(sum(lifetime_spend_uzs), 0) from crm_clients where client_id = any(ids))) order by ord)
                  from (select k, ord, crm_attention_ids(k) ids from keys) a),
    'lines', (select jsonb_build_object(
        'total', count(*), 'no_brand', count(*) filter (where brand = 'Unassigned'),
        'no_brand_spend', coalesce(sum(net_uzs) filter (where brand = 'Unassigned'), 0),
        'no_category', count(*) filter (where category is null or category = 'Unassigned'),
        'no_seller', count(*) filter (where advisor is null)) from crm_sale_facts),   -- wave 5.2b-2: the sales as the screens read them; wave 3.4: the brand as the CRM shows it
    'unmapped', (select count(distinct (f, v)) from raw
                 where v is not null and not exists (select 1 from crm_value_mappings m where m.field = raw.f and m.raw_value = raw.v)),
    'refresh', jsonb_build_object(
        'staged', (select jsonb_build_object('id', id, 'created_at', created_at, 'period_from', period_from, 'period_to', period_to,
                     'to_decide', summary->'to_decide')
                   from crm_import_batches where status = 'staged' order by id desc limit 1),
        'last', (select jsonb_build_object('id', id, 'decided_at', decided_at, 'period_from', period_from, 'period_to', period_to,
                   'report_date', report_date, 'applied', summary->'applied')
                 from crm_import_batches where status = 'applied' order by id desc limit 1))
  )
$$;


--
-- Name: crm_health_snapshot(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.crm_health_snapshot() RETURNS void
    LANGUAGE sql
    SET search_path TO 'public', 'pg_temp'
    AS $$
  insert into crm_health_snapshots (day, taken_at, records, decision, confirm, done, set_aside, deleted, merged, fields)
  select (now() at time zone 'Asia/Tashkent')::date, now(),
         (h->'status'->>'records')::int, (h->'status'->>'decision')::int, (h->'status'->>'confirm')::int,
         (h->'status'->>'done')::int, (h->'status'->>'set_aside')::int, (h->'status'->>'deleted')::int,
         (h->'status'->>'merged')::int, h->'fields'
  from (select crm_health() h) x
  on conflict (day) do update set taken_at = excluded.taken_at, records = excluded.records, decision = excluded.decision,
    confirm = excluded.confirm, done = excluded.done, set_aside = excluded.set_aside, deleted = excluded.deleted,
    merged = excluded.merged, fields = excluded.fields
$$;


--
-- Name: crm_import_apply(bigint, text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.crm_import_apply(p_batch bigint, p_actor text) RETURNS jsonb
    LANGUAGE plpgsql
    SET search_path TO 'public', 'pg_temp'
    AS $$
declare
  b crm_import_batches%rowtype; v_sum jsonb; r record; k record; v_id text; v_label int;
  v_note text; v_touched text[] := '{}'; v_new text[] := '{}'; v_owner text; v_active boolean;
  v_golive date; v_refused int := 0;
begin
  select * into b from crm_import_batches where id = p_batch for update;
  if not found then perform crm_fail('No such refresh.'); end if;
  if b.status <> 'staged' then perform crm_fail('This refresh has already been decided.'); end if;
  v_sum := crm_import_prepare(p_batch);        -- against the file as it stands now
  if (v_sum->'to_decide'->>'lines')::int > 0 then
    perform crm_fail('Some lines could belong to more than one client. Decide them first.');
  end if;
  -- from the go-live date the Delardi sales tool owns purchases: lines dated on or after it are not applied
  v_golive := (select go_live_date from pos_settings where id = 1);
  if v_golive is not null then
    v_refused := (select count(*) from crm_import_lines
                   where batch_id = p_batch and dup_tx_id is null and coalesce(decision, '') <> 'skip'
                     and sold_at >= v_golive and (client_id is not null or match = 'new'));
  end if;
  -- Every existing record this refresh may touch, as it stands now, so an
  -- undo can put it back exactly.
  insert into crm_import_changes (batch_id, client_id, kind, old_value)
  select p_batch, c.client_id, 'client_row', (to_jsonb(c) - 'updated_at')::text
  from crm_clients c
  where c.client_id in (select client_id from crm_import_lines where batch_id = p_batch and client_id is not null
                        union select client_id from crm_import_cards where batch_id = p_batch and client_id is not null);
  v_note := 'Colibri refresh, ' || to_char(coalesce(b.period_from, b.period_to), 'DD.MM.YYYY') || '–' || to_char(b.period_to, 'DD.MM.YYYY') || '.';

  -- 1. A seller the file has never seen gets the next label, not yet assignable.
  select coalesce(max(substring(label from 'Sales rep (\d+)')::int), 0) into v_label from crm_sales_reps;
  for r in select distinct advisor_raw from crm_import_lines
           where batch_id = p_batch and advisor is null and advisor_raw is not null and dup_tx_id is null
           order by advisor_raw loop
    v_label := v_label + 1;
    insert into crm_sales_reps (source_name, label, active) values (r.advisor_raw, 'Sales rep ' || v_label, false);
    insert into crm_import_changes (batch_id, kind, new_value) values (p_batch, 'rep_created', 'Sales rep ' || v_label);
    update crm_import_lines set advisor = r.advisor_raw where batch_id = p_batch and advisor_raw = r.advisor_raw;
  end loop;

  -- 2. New clients, one per name, numbered on from the last reference.
  for r in select new_key, min(btrim(name_raw)) name_raw, min(phone_norm) phone,
                  (array_agg(advisor order by net desc nulls last))[1] top_advisor
           from crm_import_lines
           where batch_id = p_batch and match = 'new' and dup_tx_id is null and coalesce(decision, '') <> 'skip'
             and (v_golive is null or sold_at < v_golive)
           group by new_key order by min(sold_at), new_key loop
    v_id := crm_next_client_id('DLD');             -- wave 3.4: from the DLD sequence
    select * into k from crm_import_cards
    where batch_id = p_batch and match = 'new_client'
      and (phone_norm = r.phone or name_key = r.new_key or crm_name_key(concat_ws(' ', surname, first_name)) = r.new_key)
    order by (phone_norm = r.phone) desc nulls last, row_no limit 1;
    v_active := exists (select 1 from crm_sales_reps where source_name = r.top_advisor and active);
    v_owner := case when v_active then r.top_advisor else 'Unassigned' end;
    insert into crm_clients (client_id, record_type, in_colibri, in_marketing, name_colibri, phone_colibri, gender_colibri,
                             dob_colibri, patronymic, client_owner, assigned_owner, assigned_by, assigned_at, assignment_reason,
                             created_by_batch)
    values (v_id, 'client', true, false, r.name_raw, coalesce(r.phone, k.phone_norm),
            case upper(btrim(k.gender)) when 'М' then 'M' when 'M' then 'M' when 'Ж' then 'F' when 'F' then 'F' end,
            crm_plausible_dob(k.dob, coalesce(b.report_date, b.period_to)), nullif(btrim(k.patronymic), ''),
            coalesce(r.top_advisor, 'Unassigned'), v_owner, p_actor, now(),
            case when v_active then 'rule: new client, owned by the rep who made the sale'
                 else 'rule: new client, seller not a current rep — shared list' end,
            p_batch);
    perform crm_recompute_flags(v_id);
    update crm_import_lines set client_id = v_id where batch_id = p_batch and match = 'new' and new_key = r.new_key;
    insert into crm_import_changes (batch_id, client_id, kind) values (p_batch, v_id, 'client_created');
    insert into crm_events (client_id, actor, action, note) values (v_id, p_actor, 'created_by_import', v_note);
    v_new := v_new || v_id;
  end loop;

  -- 3. The new lines.
  with ins as (
    insert into crm_transactions (client_id, sold_at, brand, category, item, qty, gross_uzs, discount_pct, net_uzs, advisor, article, import_batch)
    select client_id, sold_at, brand, category, item, qty, gross, discount_pct, net, advisor, btrim(article), p_batch
    from crm_import_lines
    where batch_id = p_batch and dup_tx_id is null and client_id is not null and coalesce(decision, '') <> 'skip'
      and (v_golive is null or sold_at < v_golive)
    returning id, client_id
  )
  insert into crm_import_changes (batch_id, client_id, kind, tx_id) select p_batch, client_id, 'tx_added', id from ins;
  select coalesce(array_agg(distinct client_id), '{}') into v_touched
  from crm_import_changes where batch_id = p_batch and kind = 'tx_added';

  -- 4. Known lines: a brand or seller the file lacked.
  insert into crm_import_changes (batch_id, client_id, kind, field, old_value, new_value, tx_id)
  select p_batch, t.client_id, 'tx_field', 'brand', t.brand, l.fill_brand, t.id
  from crm_import_lines l join crm_transactions t on t.id = l.dup_tx_id
  where l.batch_id = p_batch and l.fill_brand is not null;
  insert into crm_import_changes (batch_id, client_id, kind, field, old_value, new_value, tx_id)
  select p_batch, t.client_id, 'tx_field', 'advisor', t.advisor, l.fill_advisor, t.id
  from crm_import_lines l join crm_transactions t on t.id = l.dup_tx_id
  where l.batch_id = p_batch and l.fill_advisor is not null;
  update crm_transactions t set brand = l.fill_brand from crm_import_lines l
  where l.batch_id = p_batch and l.dup_tx_id = t.id and l.fill_brand is not null;
  update crm_transactions t set advisor = l.fill_advisor from crm_import_lines l
  where l.batch_id = p_batch and l.dup_tx_id = t.id and l.fill_advisor is not null;

  -- 5. A questionnaire-only person who has now bought becomes a client.
  for r in select distinct l.client_id, min(btrim(l.name_raw)) name_raw, min(l.phone_norm) phone
           from crm_import_lines l join crm_clients c on c.client_id = l.client_id
           where l.batch_id = p_batch and l.dup_tx_id is null and c.record_type = 'prospect'
             and (v_golive is null or l.sold_at < v_golive)
           group by l.client_id loop
    insert into crm_import_changes (batch_id, client_id, kind, field, old_value, new_value)
    select p_batch, r.client_id, 'field_changed', f, o, n
    from crm_clients c, lateral (values ('record_type', c.record_type, 'client'),
                                        ('in_colibri', c.in_colibri::text, 'true'),
                                        ('name_colibri', c.name_colibri, coalesce(c.name_colibri, r.name_raw)),
                                        ('phone_colibri', c.phone_colibri, coalesce(c.phone_colibri, r.phone))) v(f, o, n)
    where c.client_id = r.client_id and o is distinct from n;
    update crm_clients set record_type = 'client', in_colibri = true,
      name_colibri = coalesce(name_colibri, r.name_raw), phone_colibri = coalesce(phone_colibri, r.phone)
    where client_id = r.client_id;
    insert into crm_events (client_id, actor, action, note) values (r.client_id, p_actor, 'became_client', v_note);
  end loop;

  -- 6. What the POS cards now say.
  for r in select * from crm_import_card_changes(p_batch) loop
    insert into crm_import_changes (batch_id, client_id, kind, field, old_value, new_value)
    values (p_batch, r.client_id, 'field_changed',
            case r.field when 'phone' then 'phone_colibri' when 'dob' then 'dob_colibri' when 'gender' then 'gender_colibri'
                         when 'name' then 'name_colibri' else r.field end, r.old_value, r.new_value);
    if r.field = 'phone' then
      update crm_clients set phone_colibri = r.new_value,
        phone_flag = case when phone_flag = 'rule' then 'none' else phone_flag end where client_id = r.client_id;
    elsif r.field = 'dob' then
      update crm_clients set dob_colibri = r.new_value::date,
        dob_flag = case when dob_flag = 'rule' then 'none' else dob_flag end where client_id = r.client_id;
    elsif r.field = 'gender' then
      update crm_clients set gender_colibri = r.new_value,
        gender_flag = case when gender_flag = 'rule' then 'none' else gender_flag end where client_id = r.client_id;
    elsif r.field = 'name' then
      update crm_clients set name_colibri = r.new_value,
        name_flag = case when name_flag = 'rule' then 'none' else name_flag end where client_id = r.client_id;
    elsif r.field = 'patronymic' then
      update crm_clients set patronymic = r.new_value where client_id = r.client_id;
    end if;
    perform crm_recompute_flags(r.client_id);
    insert into crm_events (client_id, actor, action, field, old_value, new_value, note)
    values (r.client_id, p_actor, 'colibri_changed', r.field,
            case when r.field = 'phone' then null else r.old_value end,
            case when r.field = 'phone' then null else r.new_value end, v_note);
  end loop;

  -- 7. Totals, a line in each client's history, then the classes.
  perform crm_recompute_purchases(v_touched);
  insert into crm_events (client_id, actor, action, new_value, note)
  select c.client_id, p_actor, 'purchases_imported', count(*)::text,
         v_note || ' ' || count(*) || ' line(s), ' || to_char(sum(t.net_uzs), 'FM999G999G999G999') || ' UZS.'
  from crm_import_changes c join crm_transactions t on t.id = c.tx_id
  where c.batch_id = p_batch and c.kind = 'tx_added'
  group by c.client_id;
  perform crm_recompute_segments('import');
  update crm_import_changes x set new_value = (to_jsonb(c) - 'updated_at')::text
  from crm_clients c where x.batch_id = p_batch and x.kind = 'client_row' and c.client_id = x.client_id;

  update crm_import_batches set status = 'applied', decided_at = now(), decided_by = p_actor,
    summary = v_sum || jsonb_build_object('refused_after_go_live', v_refused, 'applied', jsonb_build_object(
      'new_clients', cardinality(v_new), 'clients_touched', cardinality(v_touched),
      'lines_added', (select count(*) from crm_import_changes where batch_id = p_batch and kind = 'tx_added')))
  where id = p_batch;
  delete from crm_import_buyers where batch_id = p_batch;
  delete from crm_import_sales where batch_id = p_batch;
  delete from crm_import_cards where batch_id = p_batch;
  return (select summary from crm_import_batches where id = p_batch);
end $$;


--
-- Name: crm_import_card_changes(bigint); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.crm_import_card_changes(p_batch bigint) RETURNS TABLE(client_id text, field text, old_value text, new_value text)
    LANGUAGE sql STABLE
    SET search_path TO 'public', 'pg_temp'
    AS $$
  with b as (select coalesce(report_date, (now() at time zone 'Asia/Tashkent')::date) asof from crm_import_batches where id = p_batch),
  k as (
    select k.client_id as cid, count(*) n,
           array_agg(distinct k.phone_norm) filter (where k.phone_norm is not null) phones,
           array_agg(distinct crm_plausible_dob(k.dob, b.asof)) filter (where crm_plausible_dob(k.dob, b.asof) is not null) dobs,
           count(*) filter (where crm_plausible_dob(k.dob, b.asof) is not null) n_dob,
           array_agg(distinct case upper(btrim(k.gender)) when 'М' then 'M' when 'M' then 'M' when 'Ж' then 'F' when 'F' then 'F' end)
             filter (where upper(btrim(k.gender)) in ('М','M','Ж','F')) genders,
           count(*) filter (where upper(btrim(k.gender)) in ('М','M','Ж','F')) n_gender,
           array_agg(distinct btrim(k.patronymic)) filter (where nullif(btrim(k.patronymic), '') is not null) patrs,
           count(*) filter (where nullif(btrim(k.patronymic), '') is not null) n_patr
    from crm_import_cards k, b
    where k.batch_id = p_batch and k.match in ('phone','name') and k.client_id is not null
    group by k.client_id
  ), c as (
    select c.client_id as id, c.phone_colibri, c.dob_colibri, c.gender_colibri, c.patronymic,
           crm_phones_of(c.phone_colibri, null, null, null) old_phones,
           k.n, k.phones, k.dobs, k.n_dob, k.genders, k.n_gender, k.patrs, k.n_patr
    from crm_clients c join k on k.cid = c.client_id
  )
  select id, 'phone', phone_colibri,
         array_to_string(array(select p from unnest(old_phones) p where p = any(phones)) ||
                         array(select p from unnest(phones) p where not p = any(old_phones)), '; ')
  from c where phones is not null and not (phones <@ old_phones and old_phones <@ phones)
  union all
  select id, 'dob', dob_colibri::text, dobs[1]::text
  from c where n_dob = n and cardinality(dobs) = 1 and dob_colibri is distinct from dobs[1]
  union all
  select id, 'gender', gender_colibri, genders[1]
  from c where n_gender = n and cardinality(genders) = 1 and gender_colibri is distinct from genders[1]
  union all
  select id, 'patronymic', patronymic, patrs[1]
  from c where n_patr = n and cardinality(patrs) = 1 and nullif(btrim(patronymic), '') is null
  union all
  select l.client_id, 'name', cc.name_colibri, min(btrim(l.name_raw))
  from crm_import_lines l join crm_clients cc on cc.client_id = l.client_id
  where l.batch_id = p_batch and l.match = 'phone' and l.dup_tx_id is null
    and crm_name_key(cc.name_colibri) is distinct from l.name_key
  group by l.client_id, cc.name_colibri
$$;


--
-- Name: crm_import_decide(bigint, text, text, text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.crm_import_decide(p_batch bigint, p_name_key text, p_decision text, p_actor text) RETURNS jsonb
    LANGUAGE plpgsql
    SET search_path TO 'public', 'pg_temp'
    AS $$
declare b crm_import_batches%rowtype; n int;
begin
  select * into b from crm_import_batches where id = p_batch for update;
  if not found or b.status <> 'staged' then perform crm_fail('This refresh is no longer waiting for a decision.'); end if;
  if p_decision not in ('new','skip','clear') and not exists (
       select 1 from crm_import_lines l join crm_clients c on c.client_id = p_decision
       where l.batch_id = p_batch and l.name_key = p_name_key and p_decision = any(l.candidates)
         and c.record_state not in ('merged','deleted','to_delete')) then
    perform crm_fail('Choose one of the suggested clients, a new client, or leave the line out.');
  end if;
  update crm_import_lines set decision = nullif(p_decision, 'clear')
  where batch_id = p_batch and name_key = p_name_key and candidates is not null and dup_tx_id is null;
  get diagnostics n = row_count;
  if n = 0 then perform crm_fail('There is nothing to decide for that name.'); end if;
  return crm_import_prepare(p_batch);
end $$;


--
-- Name: crm_import_detail(bigint); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.crm_import_detail(p_batch bigint) RETURNS jsonb
    LANGUAGE sql STABLE
    SET search_path TO 'public', 'pg_temp'
    AS $$
  with b as (select * from crm_import_batches where id = p_batch),
  l as (select l.*, r.label seller_label from crm_import_lines l left join crm_sales_reps r on r.source_name = l.advisor
        where l.batch_id = p_batch),
  fresh as (select * from l where dup_tx_id is null),
  q as (select client_id, display_name, record_type, lifetime_spend_uzs, last_purchase_at, client_owner, review_status from crm_queue),
  ql as (select q.*, r.label owner_label from q left join crm_sales_reps r on r.source_name = q.client_owner),
  ch as (select * from crm_import_card_changes(p_batch) where (select status from b) = 'staged')
  select jsonb_build_object(
    'batch', (select jsonb_build_object('id', id, 'status', status, 'created_at', created_at, 'created_by', created_by,
                'period_from', period_from, 'period_to', period_to, 'report_date', report_date,
                'decided_at', decided_at, 'decided_by', decided_by, 'undone_at', undone_at, 'undone_by', undone_by,
                'files', (select coalesce(jsonb_agg(jsonb_build_object('kind', x->>'kind', 'name', x->>'name')), '[]'::jsonb)
                          from jsonb_array_elements(files) x where x ? 'kind'),
                'summary', summary) from b),
    'new_clients', (select coalesce(jsonb_agg(j order by j->>'first', j->>'name'), '[]'::jsonb) from (
        select jsonb_build_object('key', fl.new_key, 'name', min(btrim(fl.name_raw)), 'lines', count(*), 'spend', sum(fl.net),
          'first', min(fl.sold_at), 'last', max(fl.sold_at), 'decided', bool_or(fl.decision = 'new'),
          'seller', (array_agg(coalesce(fl.seller_label, case when fl.advisor_raw is not null then '+' end) order by fl.net desc nulls last))[1],
          'card', (select jsonb_build_object('gender', case upper(btrim(k.gender)) when 'М' then 'M' when 'M' then 'M' when 'Ж' then 'F' when 'F' then 'F' end,
                          'dob', crm_plausible_dob(k.dob, coalesce((select report_date from b), (select period_to from b))) is not null,
                          'phone', k.phone_norm is not null)
                   from crm_import_cards k where k.batch_id = p_batch and k.match = 'new_client'
                     and (k.phone_norm = min(fl.phone_norm) or k.name_key = fl.new_key
                          or crm_name_key(concat_ws(' ', k.surname, k.first_name)) = fl.new_key)
                   order by (k.phone_norm = min(fl.phone_norm)) desc nulls last, k.row_no limit 1)) j
        from fresh fl where fl.match = 'new' and coalesce(fl.decision, '') <> 'skip' group by fl.new_key) x),
    'to_decide', (select coalesce(jsonb_agg(j order by j->>'name'), '[]'::jsonb) from (
        select jsonb_build_object('name_key', fl.name_key, 'name', min(btrim(fl.name_raw)), 'lines', count(*), 'spend', sum(fl.net),
          'first', min(fl.sold_at), 'last', max(fl.sold_at), 'decision', min(fl.decision),
          'candidates', (select coalesce(jsonb_agg(jsonb_build_object('client_id', ql.client_id, 'name', ql.display_name,
                            'record_type', ql.record_type, 'spend', ql.lifetime_spend_uzs, 'last', ql.last_purchase_at,
                            'owner', coalesce(ql.owner_label, 'Unassigned'),
                            'by', case when crm_name_key(c.name_colibri) = fl.name_key then 'name' else 'phone' end)
                            order by ql.client_id), '[]'::jsonb)
                         from ql join crm_clients c using (client_id)
                         where ql.client_id in (select unnest(f2.candidates) from fresh f2 where f2.name_key = fl.name_key))) j
        from fresh fl where fl.candidates is not null group by fl.name_key) x),
    'by_phone', (select coalesce(jsonb_agg(j), '[]'::jsonb) from (
        select jsonb_build_object('client_id', fl.client_id, 'name', min(ql.display_name), 'export_name', min(btrim(fl.name_raw)),
          'lines', count(*), 'spend', sum(fl.net)) j
        from fresh fl join ql using (client_id) where fl.match = 'phone' group by fl.client_id) x),
    'added', (select coalesce(jsonb_agg(j order by (j->>'spend')::numeric desc), '[]'::jsonb) from (
        select jsonb_build_object('client_id', fl.client_id, 'name', min(ql.display_name), 'lines', count(*), 'spend', sum(fl.net),
          'last', max(fl.sold_at), 'record_type', min(ql.record_type)) j
        from fresh fl join ql using (client_id)
        where fl.match in ('name','phone','decided') and coalesce(fl.decision, '') <> 'skip' group by fl.client_id) x),
    'changes', (select coalesce(jsonb_agg(jsonb_build_object('client_id', ch.client_id, 'name', ql.display_name, 'field', ch.field,
                   'old', case when ch.field = 'phone' then null else ch.old_value end,
                   'new', case when ch.field = 'phone' then null else ch.new_value end) order by ch.field, ch.client_id), '[]'::jsonb)
                from ch left join ql using (client_id)),
    'fills', (select jsonb_build_object(
        'brand', (select coalesce(jsonb_object_agg(fill_brand, n), '{}'::jsonb) from (
                    select fill_brand, count(*) n from l where fill_brand is not null group by 1) y),
        'seller', (select count(*) from l where fill_advisor is not null))),
    'no_brand', (select coalesce(jsonb_agg(jsonb_build_object('sold_at', sold_at, 'item', left(item, 90), 'net', net,
                   'name', coalesce((select display_name from q where q.client_id = fl.client_id), btrim(name_raw)))
                   order by sold_at), '[]'::jsonb)
                 from fresh fl where brand = 'Unassigned' and coalesce(decision, '') <> 'skip'),
    'missing', (select coalesce(jsonb_agg(jsonb_build_object('client_id', t.client_id, 'name', q.display_name, 'sold_at', t.sold_at,
                   'item', left(t.item, 90), 'brand', t.brand, 'net', t.net_uzs) order by t.sold_at desc), '[]'::jsonb)
                from crm_transactions t join q using (client_id), b
                where b.status = 'staged'
                  and t.sold_at between coalesce(b.period_from, b.period_to) and b.period_to
                  and not exists (select 1 from l where l.dup_tx_id = t.id)),
    'done', case when (select status from b) in ('applied','undone') then jsonb_build_object(
        'created', (select coalesce(jsonb_agg(jsonb_build_object('client_id', x.client_id, 'name', q.display_name)
                      order by x.client_id), '[]'::jsonb)
                    from crm_import_changes x left join q using (client_id) where x.batch_id = p_batch and x.kind = 'client_created'),
        'added', (select coalesce(jsonb_agg(j order by (j->>'spend')::numeric desc), '[]'::jsonb) from (
                    select jsonb_build_object('client_id', x.client_id, 'name', min(q.display_name), 'lines', count(*),
                      'spend', coalesce(sum(t.net_uzs), 0)) j
                    from crm_import_changes x left join crm_transactions t on t.id = x.tx_id left join q on q.client_id = x.client_id
                    where x.batch_id = p_batch and x.kind = 'tx_added' group by x.client_id) y),
        'fields', (select coalesce(jsonb_agg(jsonb_build_object('client_id', x.client_id, 'name', q.display_name, 'field', x.field,
                      'old', case when x.field like 'phone%' then null else x.old_value end,
                      'new', case when x.field like 'phone%' then null else x.new_value end) order by x.id), '[]'::jsonb)
                   from crm_import_changes x left join q using (client_id) where x.batch_id = p_batch and x.kind = 'field_changed'),
        'line_fields', (select count(*) from crm_import_changes where batch_id = p_batch and kind = 'tx_field'),
        'reps_created', (select count(*) from crm_import_changes where batch_id = p_batch and kind = 'rep_created'))
      end
  )
$$;


--
-- Name: crm_import_discard(bigint, text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.crm_import_discard(p_batch bigint, p_actor text) RETURNS void
    LANGUAGE plpgsql
    SET search_path TO 'public', 'pg_temp'
    AS $$
declare b crm_import_batches%rowtype;
begin
  select * into b from crm_import_batches where id = p_batch for update;
  if not found or b.status <> 'staged' then perform crm_fail('Only a refresh waiting for a decision can be discarded.'); end if;
  update crm_import_batches set status = 'discarded', decided_at = now(), decided_by = p_actor where id = p_batch;
  delete from crm_import_buyers where batch_id = p_batch;
  delete from crm_import_sales where batch_id = p_batch;
  delete from crm_import_cards where batch_id = p_batch;
  delete from crm_import_lines where batch_id = p_batch;
end $$;


--
-- Name: crm_import_list(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.crm_import_list() RETURNS jsonb
    LANGUAGE sql STABLE
    SET search_path TO 'public', 'pg_temp'
    AS $$
  select coalesce(jsonb_agg(jsonb_build_object(
    'id', b.id, 'status', b.status, 'created_at', b.created_at, 'created_by', b.created_by,
    'period_from', b.period_from, 'period_to', b.period_to, 'report_date', b.report_date,
    'decided_at', b.decided_at, 'decided_by', b.decided_by, 'undone_at', b.undone_at, 'undone_by', b.undone_by,
    'files', (select coalesce(jsonb_agg(jsonb_build_object('kind', x->>'kind', 'name', x->>'name')), '[]'::jsonb)
              from jsonb_array_elements(b.files) x where x ? 'kind'),
    'summary', b.summary,
    'latest_applied', b.status = 'applied' and b.id = (select max(id) from crm_import_batches where status = 'applied'))
    order by b.id desc), '[]'::jsonb)
  from crm_import_batches b
$$;


--
-- Name: crm_import_prepare(bigint); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.crm_import_prepare(p_batch bigint) RETURNS jsonb
    LANGUAGE plpgsql
    SET search_path TO 'public', 'pg_temp'
    AS $_$
declare b crm_import_batches%rowtype; v_summary jsonb;
begin
  select * into b from crm_import_batches where id = p_batch for update;
  if not found then perform crm_fail('No such refresh.'); end if;
  if b.status <> 'staged' then perform crm_fail('This refresh has already been decided.'); end if;

  update crm_import_lines set phone_norm = null, advisor = null, advisor_raw = null, brand = null, category = null,
    client_id = null, match = null, candidates = null, new_key = null, dup_tx_id = null, fill_brand = null, fill_advisor = null
  where batch_id = p_batch;
  update crm_import_sales set used = false where batch_id = p_batch;
  update crm_import_cards set client_id = null, match = null where batch_id = p_batch;

  update crm_import_lines l set phone_norm = x.phone
  from (select name_key, min(phone_norm) phone from crm_import_buyers
        where batch_id = p_batch and phone_norm is not null
        group by name_key having count(distinct phone_norm) = 1) x
  where l.batch_id = p_batch and l.name_key = x.name_key;

  with recs as (
    select c.client_id, coalesce(case when c.record_state = 'merged' then c.merged_into end, c.client_id) as target,
           c.record_state, crm_name_key(c.name_colibri) as nk,
           crm_phones_of(c.phone_colibri, c.phone_marketing, c.phone_confirmed, c.match_phone) as phones
    from crm_clients c
  ), keyphones as (
    select name_key, array_agg(distinct phone_norm) phones from crm_import_buyers
    where batch_id = p_batch and phone_norm is not null group by name_key
  ), keys as (
    select distinct l.name_key from crm_import_lines l where l.batch_id = p_batch
  ), cand as (
    select k.name_key,
      array(select distinct r.target from recs r where r.nk = k.name_key and r.record_state not in ('deleted','to_delete')) as by_name,
      array(select distinct r.target from recs r, keyphones kp
            where kp.name_key = k.name_key and r.record_state not in ('deleted','to_delete') and r.phones && kp.phones) as by_phone,
      exists (select 1 from recs r where r.nk = k.name_key and r.record_state in ('deleted','to_delete')) as hits_deleted
    from keys k
  )
  update crm_import_lines l set
    client_id = case
      when cardinality(c.by_name) = 1 and (cardinality(c.by_phone) = 0 or c.by_phone = c.by_name) then c.by_name[1]
      when cardinality(c.by_name) = 0 and cardinality(c.by_phone) = 1 then c.by_phone[1] end,
    match = case
      when cardinality(c.by_name) = 1 and (cardinality(c.by_phone) = 0 or c.by_phone = c.by_name) then 'name'
      when cardinality(c.by_name) = 0 and cardinality(c.by_phone) = 1 then 'phone'
      when cardinality(c.by_name) = 0 and cardinality(c.by_phone) = 0 and not c.hits_deleted then 'new'
      else 'ambiguous' end,
    candidates = case when not (cardinality(c.by_name) = 1 and (cardinality(c.by_phone) = 0 or c.by_phone = c.by_name))
                       and not (cardinality(c.by_name) = 0 and cardinality(c.by_phone) <= 1)
                      then array(select distinct x from unnest(c.by_name || c.by_phone) x) end
  from cand c
  where l.batch_id = p_batch and l.name_key = c.name_key;
  update crm_import_lines set candidates = '{}' where batch_id = p_batch and match = 'ambiguous' and candidates is null;
  update crm_import_lines set client_id = case when decision in ('new','skip') then null else decision end,
         match = case when decision = 'new' then 'new' when decision = 'skip' then 'ambiguous' else 'decided' end
  where batch_id = p_batch and match = 'ambiguous' and decision is not null;
  update crm_import_lines set new_key = coalesce(name_key, 'row' || row_no) where batch_id = p_batch and match = 'new';

  with l as (
    select row_no, coalesce(client_id, x.cand) as cid, sold_at, qty, net, gross, coalesce(btrim(article), '') art
    from crm_import_lines il
    left join lateral unnest(case when il.match = 'ambiguous' then il.candidates end) as x(cand) on true
    where il.batch_id = p_batch and (il.client_id is not null or il.match = 'ambiguous')
  ), ln as (
    select *, row_number() over (partition by cid, sold_at, qty, net, gross, art order by row_no) rn from l
  ), t as (
    select id, client_id cid, sold_at, qty, net_uzs net, gross_uzs gross, coalesce(btrim(article), '') art,
           row_number() over (partition by client_id, sold_at, qty, net_uzs, gross_uzs, coalesce(btrim(article), '') order by id) rn
    from crm_transactions
  ), m as (
    select distinct on (ln.row_no) ln.row_no, ln.cid, t.id
    from ln join t using (cid, sold_at, qty, net, gross, art, rn)
    order by ln.row_no, t.id
  )
  update crm_import_lines il set dup_tx_id = m.id,
    client_id = coalesce(il.client_id, m.cid),
    match = case when il.match = 'ambiguous' then 'decided' else il.match end
  from m where il.batch_id = p_batch and il.row_no = m.row_no;

  with s as (
    select row_no, sold_at, regexp_replace(btrim(article), '\s+[A-Z]{2}$', '') art, qty, seller, brand_raw,
           row_number() over (partition by sold_at, regexp_replace(btrim(article), '\s+[A-Z]{2}$', ''), qty order by row_no) rn
    from crm_import_sales where batch_id = p_batch
  ), l as (
    select row_no, sold_at, btrim(article) art, qty,
           row_number() over (partition by sold_at, btrim(article), qty order by row_no) rn
    from crm_import_lines where batch_id = p_batch
  ), m as (
    select l.row_no, s.row_no srow, s.seller, s.brand_raw from l join s using (sold_at, art, qty, rn)
  ), u as (
    update crm_import_sales s set used = true from m where s.batch_id = p_batch and s.row_no = m.srow returning s.row_no
  )
  update crm_import_lines il set advisor_raw = nullif(m.seller, ''), advisor = crm_rep_source(nullif(m.seller, '')),
         brand = crm_brand_canon(nullif(m.brand_raw, ''))
  from m where il.batch_id = p_batch and il.row_no = m.row_no;

  update crm_import_lines il set
    fill_brand = case when t.brand = 'Unassigned' and il.brand is not null then il.brand end,
    fill_advisor = case when t.advisor is null then il.advisor end
  from crm_transactions t
  where il.batch_id = p_batch and il.dup_tx_id = t.id;

  update crm_import_lines il set
    brand = coalesce(
      (select t.brand from crm_transactions t where btrim(t.article) = btrim(il.article) and t.brand <> 'Unassigned'
       group by t.brand order by count(*) desc limit 1),
      il.brand, crm_guess_brand(il.item), 'Unassigned'),
    category = coalesce(
      (select t.category from crm_transactions t where btrim(t.article) = btrim(il.article) and t.category <> 'Unassigned'
       group by t.category order by count(*) desc limit 1),
      crm_guess_category(il.item))
  where il.batch_id = p_batch and il.dup_tx_id is null;

  with recs as (
    select c.client_id, crm_name_key(c.name_colibri) nk,
           crm_phones_of(c.phone_colibri, null, null, null) phones
    from crm_clients c where c.record_state not in ('merged','deleted','to_delete')
  ), ph as (
    select k.row_no, array(select distinct r.client_id from recs r where k.phone_norm = any(r.phones)) ids
    from crm_import_cards k where k.batch_id = p_batch
  ), nm as (
    select k.row_no, array(select distinct r.client_id from recs r
                           where r.nk in (k.name_key, crm_name_key(concat_ws(' ', k.surname, k.first_name)))) ids
    from crm_import_cards k where k.batch_id = p_batch
  )
  update crm_import_cards k set
    client_id = case when cardinality(ph.ids) = 1 then ph.ids[1]
                     when cardinality(ph.ids) > 1 and cardinality(array(select unnest(ph.ids) intersect select unnest(nm.ids))) = 1
                       then (array(select unnest(ph.ids) intersect select unnest(nm.ids)))[1]
                     when cardinality(ph.ids) = 0 and cardinality(nm.ids) = 1 then nm.ids[1] end,
    match = case when cardinality(ph.ids) = 1 then 'phone'
                 when cardinality(ph.ids) > 1 and cardinality(array(select unnest(ph.ids) intersect select unnest(nm.ids))) = 1 then 'phone'
                 when cardinality(ph.ids) = 0 and cardinality(nm.ids) = 1 then 'name'
                 when cardinality(ph.ids) + cardinality(nm.ids) = 0 then 'none' else 'ambiguous' end
  from ph join nm using (row_no)
  where k.batch_id = p_batch and k.row_no = ph.row_no;
  update crm_import_cards k set match = 'new_client'
  where k.batch_id = p_batch and k.match = 'none'
    and exists (select 1 from crm_import_lines l where l.batch_id = p_batch and l.match = 'new'
                and (l.phone_norm = k.phone_norm or l.name_key in (k.name_key, crm_name_key(concat_ws(' ', k.surname, k.first_name)))));

  v_summary := crm_import_summary(p_batch);
  update crm_import_batches set summary = v_summary where id = p_batch;
  return v_summary;
end $_$;


--
-- Name: crm_import_stage(jsonb, text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.crm_import_stage(p_doc jsonb, p_actor text) RETURNS bigint
    LANGUAGE plpgsql
    SET search_path TO 'public', 'pg_temp'
    AS $$
declare v_batch bigint; v_period text := p_doc->'meta'->>'period';
  v_to date := coalesce(p_doc->'meta'->>'period_to', p_doc->'meta'->>'lines_to')::date;
  v_rep date := (p_doc->'meta'->>'report_date')::date;
begin
  if exists (select 1 from crm_import_batches where status = 'staged') then
    perform crm_fail('Another refresh is waiting for a decision. Apply or discard it first.');
  end if;
  insert into crm_import_batches (created_by, period_from, period_to, report_date, files)
  values (p_actor,
          coalesce(p_doc->'meta'->>'period_from', p_doc->'meta'->>'lines_from')::date,
          least(v_to, coalesce(v_rep - 1, v_to)),
          v_rep,
          coalesce(p_doc->'files', '[]'::jsonb) || jsonb_build_array(jsonb_build_object('period', v_period, 'counts', p_doc->'meta'->'counts')))
  returning id into v_batch;

  insert into crm_import_buyers (batch_id, row_no, surname, first_name, patronymic, phone_raw, phone_norm, items, amount, name_key)
  select v_batch, (r->>0)::int, r->>1, r->>2, r->>3, r->>4, crm_phone_norm(r->>4),
         (r->>5)::numeric::int, (r->>6)::numeric,
         crm_name_key(concat_ws(' ', r->>1, r->>2, r->>3))
  from jsonb_array_elements(coalesce(p_doc->'buyers', '[]'::jsonb)) r;

  insert into crm_import_lines (batch_id, row_no, sold_at, name_raw, name_key, card_no, reg_discount, item, article,
                                colour, size, qty, gross, discount_pct, net, note)
  select v_batch, (r->>0)::int, (r->>1)::date, r->>2, crm_name_key(r->>2), r->>3, (r->>4)::numeric, r->>5, btrim(r->>6),
         r->>7, r->>8, (r->>9)::numeric::int, (r->>10)::numeric, (r->>11)::numeric, (r->>12)::numeric, r->>13
  from jsonb_array_elements(coalesce(p_doc->'lines', '[]'::jsonb)) r;

  insert into crm_import_sales (batch_id, row_no, sold_at, item, article, qty, size, seller, gross, net, discount_pct, note, brand_raw)
  select v_batch, (r->>0)::int, (r->>1)::date, r->>2, btrim(r->>3), (r->>4)::numeric::int, r->>5, btrim(r->>6),
         (r->>7)::numeric, (r->>8)::numeric, (r->>9)::numeric, r->>10, btrim(r->>11)
  from jsonb_array_elements(coalesce(p_doc->'sales', '[]'::jsonb)) r;

  insert into crm_import_cards (batch_id, row_no, surname, first_name, patronymic, phone_raw, phone_norm, dob, gender,
                                reg_discount, super_discount, accumulated, name_key)
  select v_batch, (r->>0)::int, r->>1, r->>2, r->>3, r->>4, crm_phone_norm(r->>4), (r->>5)::date, r->>6,
         (r->>7)::numeric, (r->>8)::numeric, (r->>9)::numeric,
         crm_name_key(concat_ws(' ', r->>1, r->>2, r->>3))
  from jsonb_array_elements(coalesce(p_doc->'cards', '[]'::jsonb)) r;

  return v_batch;
end $$;


--
-- Name: FUNCTION crm_import_stage(p_doc jsonb, p_actor text); Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON FUNCTION public.crm_import_stage(p_doc jsonb, p_actor text) IS 'Stages one Colibri refresh (purchases, daily sales, client cards) into the import tables. The period a refresh speaks for ends the day before the export''s report date when that comes first: an export run during the day may not hold that day''s sales, and without the cap they would be listed as missing from the export.';


--
-- Name: crm_import_summary(bigint); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.crm_import_summary(p_batch bigint) RETURNS jsonb
    LANGUAGE sql STABLE
    SET search_path TO 'public', 'pg_temp'
    AS $$
  with b as (select * from crm_import_batches where id = p_batch),
  l as (select * from crm_import_lines where batch_id = p_batch),
  fresh as (select * from l where dup_tx_id is null and coalesce(decision, '') <> 'skip'),
  missing as (
    select t.* from crm_transactions t, b
    where t.sold_at between coalesce(b.period_from, b.period_to) and b.period_to
      and not exists (select 1 from l where l.dup_tx_id = t.id)
      and t.import_batch is distinct from p_batch
  ),
  ch as (select * from crm_import_card_changes(p_batch))
  select jsonb_build_object(
    'period_from', (select period_from from b), 'period_to', (select period_to from b),
    'report_date', (select report_date from b),
    'lines', (select count(*) from l),
    'known_lines', (select count(*) from l where dup_tx_id is not null),
    'added', jsonb_build_object(
      'lines', (select count(*) from fresh where client_id is not null and match <> 'new'),
      'spend', (select coalesce(sum(net), 0) from fresh where client_id is not null and match <> 'new'),
      'clients', (select count(distinct client_id) from fresh where client_id is not null and match <> 'new')),
    'new_clients', jsonb_build_object(
      'clients', (select count(distinct new_key) from fresh where match = 'new'),
      'lines', (select count(*) from fresh where match = 'new'),
      'spend', (select coalesce(sum(net), 0) from fresh where match = 'new')),
    'to_decide', jsonb_build_object(
      'lines', (select count(*) from fresh where match = 'ambiguous'),
      'names', (select count(distinct name_key) from fresh where match = 'ambiguous')),
    'skipped', (select count(*) from l where decision = 'skip' and dup_tx_id is null),
    'by_phone', (select count(distinct client_id) from fresh where match = 'phone'),
    'no_brand', (select count(*) from fresh where brand = 'Unassigned'),
    'no_seller', (select count(*) from fresh where advisor is null),
    'missing_from_export', jsonb_build_object('lines', (select count(*) from missing),
                                              'spend', (select coalesce(sum(net_uzs), 0) from missing)),
    'cards', jsonb_build_object(
      'total', (select count(*) from crm_import_cards where batch_id = p_batch),
      'matched', (select count(*) from crm_import_cards where batch_id = p_batch and match in ('phone','name')),
      'new_client', (select count(*) from crm_import_cards where batch_id = p_batch and match = 'new_client'),
      'unmatched', (select count(*) from crm_import_cards where batch_id = p_batch and match = 'none'),
      'ambiguous', (select count(*) from crm_import_cards where batch_id = p_batch and match = 'ambiguous')),
    'changes', (select coalesce(jsonb_object_agg(field, n), '{}'::jsonb) from (select field, count(*) n from ch group by field) x),
    'fills', jsonb_build_object(
      'brand', (select count(*) from l where fill_brand is not null),
      'seller', (select count(*) from l where fill_advisor is not null)),
    'unknown_sellers', (select count(distinct advisor_raw) from l where advisor is null and advisor_raw is not null),
    'sales_rows', (select count(*) from crm_import_sales where batch_id = p_batch),
    'sales_used', (select count(*) from crm_import_sales where batch_id = p_batch and used)
  )
$$;


--
-- Name: crm_import_undo(bigint, text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.crm_import_undo(p_batch bigint, p_actor text) RETURNS jsonb
    LANGUAGE plpgsql
    SET search_path TO 'public', 'pg_temp'
    AS $_$
declare b crm_import_batches%rowtype; v_ids text[]; v_worked int; v_kept int := 0; r record;
  v_patch jsonb; v_n int; v_set text; v_redo text[] := '{}';
begin
  select * into b from crm_import_batches where id = p_batch for update;
  if not found or b.status <> 'applied' then perform crm_fail('Only an applied refresh can be undone.'); end if;
  if exists (select 1 from crm_import_batches where status = 'applied' and id > p_batch) then
    perform crm_fail('A later refresh has been applied. Undo that one first.');
  end if;
  select count(*) into v_worked from crm_events e join crm_clients c on c.client_id = e.client_id
  where c.created_by_batch = p_batch
    and e.action not in ('created_by_import','purchases_imported','colibri_changed','class_changed');
  if v_worked > 0 then
    perform crm_fail('Clients this refresh created have been worked on since. Undoing it would lose that work.');
  end if;
  if exists (select 1 from crm_clients where record_state = 'merged'
             and (created_by_batch = p_batch or merged_into in (select client_id from crm_clients where created_by_batch = p_batch))) then
    perform crm_fail('A client this refresh created has been merged since. Undo the merge first.');
  end if;

  select coalesce(array_agg(distinct client_id), '{}') into v_ids
  from crm_import_changes where batch_id = p_batch and client_id is not null;

  delete from crm_transactions where import_batch = p_batch;

  -- Values the refresh changed go back, unless someone has changed them since.
  for r in select * from crm_import_changes where batch_id = p_batch and kind = 'tx_field' loop
    execute format('update crm_transactions set %I = $1 where id = $2 and %I is not distinct from $3', r.field, r.field)
      using r.old_value, r.tx_id, r.new_value;
  end loop;
  -- Each record the refresh touched goes back to how it stood before, field by
  -- field, unless someone has changed that field since.
  for r in select x.client_id, x.old_value::jsonb b, x.new_value::jsonb a, to_jsonb(c) - 'updated_at' cur
           from crm_import_changes x join crm_clients c on c.client_id = x.client_id
           where x.batch_id = p_batch and x.kind = 'client_row' loop
    select coalesce(jsonb_object_agg(k, r.b->k), '{}'::jsonb),
           count(*) filter (where r.cur->k is distinct from r.a->k)
      into v_patch, v_n
    from jsonb_object_keys(r.b) k
    where r.b->k is distinct from r.a->k;
    select coalesce(jsonb_object_agg(k, v), '{}'::jsonb) into v_patch
    from jsonb_each(v_patch) e(k, v) where r.cur->k is not distinct from r.a->k;
    v_kept := v_kept + v_n;
    if v_n > 0 then v_redo := v_redo || r.client_id; end if;
    if v_patch <> '{}'::jsonb then
      select string_agg(format('%I = p.%I', k, k), ', ') into v_set from jsonb_object_keys(v_patch) k;
      execute format('update crm_clients c set %s from jsonb_populate_record(null::crm_clients, $1) p where c.client_id = $2', v_set)
        using v_patch, r.client_id;
    end if;
  end loop;

  delete from crm_events where client_id in (select client_id from crm_clients where created_by_batch = p_batch);
  delete from crm_clients where created_by_batch = p_batch;
  delete from crm_sales_reps s using crm_import_changes c
  where c.batch_id = p_batch and c.kind = 'rep_created' and s.label = c.new_value
    and not exists (select 1 from crm_transactions t where t.advisor = s.source_name);

  select coalesce(array_agg(x), '{}') into v_ids from unnest(v_ids) x where exists (select 1 from crm_clients where client_id = x);
  perform crm_recompute_purchases(v_ids);
  -- Flags are re-derived only where someone changed a value since the refresh.
  perform crm_recompute_flags(x) from unnest(v_redo) x;
  insert into crm_events (client_id, actor, action, note)
  select x, p_actor, 'import_undone', 'Colibri refresh #' || p_batch || ' undone.' from unnest(v_ids) x;
  perform crm_recompute_segments('import');
  update crm_import_batches set status = 'undone', undone_at = now(), undone_by = p_actor,
    summary = summary || jsonb_build_object('undo', jsonb_build_object('values_kept', v_kept))
  where id = p_batch;
  return (select summary from crm_import_batches where id = p_batch);
end $_$;


--
-- Name: crm_insights(boolean); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.crm_insights(p_include_related boolean DEFAULT false) RETURNS jsonb
    LANGUAGE sql STABLE
    SET search_path TO 'public', 'pg_temp'
    AS $$
with
asof as (select (now() at time zone 'Asia/Tashkent')::date as d),
reps as (select source_name, label, active from crm_sales_reps),
live as (
  select c.*, coalesce(c.assigned_owner, c.client_owner) as owner_src
  from crm_clients c
  where c.record_state not in ('merged','deleted','to_delete')
    and (p_include_related or not c.related_party)
),
bd as (
  select l.client_id, l.record_type,
         coalesce(crm_blank(l.name_confirmed), crm_blank(l.name_colibri), crm_blank(l.name_marketing)) as display_name,
         coalesce(l.dob_confirmed, l.dob_colibri, l.dob_marketing) as bd_date,
         (l.dob_confirmed is not null) as bd_confirmed,
         crm_next_birthday(coalesce(l.dob_confirmed, l.dob_colibri, l.dob_marketing), (select d from asof)) as next_bd,
         l.abc_class, l.lifecycle_status, l.rfm_segment, l.lifetime_spend_uzs as spend,
         case when l.owner_src is null then null else coalesce(r.label, 'Unassigned') end as owner_label
  from live l left join reps r on r.source_name = l.owner_src
  where coalesce(l.dob_confirmed, l.dob_colibri, l.dob_marketing) is not null and not coalesce(l.do_not_contact, false)
),
cl as (
  select l.client_id, l.abc_class, l.lifecycle_status, l.rfm_segment, l.related_party,
         l.lifetime_spend_uzs as spend, l.purchase_occasions as occ,
         l.first_purchase_at, l.last_purchase_at, l.do_not_contact,
         extract(year from l.first_purchase_at)::int as first_year,
         case when l.owner_src is null then null else coalesce(r.label, 'Unassigned') end as owner_label,
         case when l.owner_src is null or l.owner_src = 'Unassigned' then 'shared'
              when coalesce(r.active, false) then 'named' else 'left' end as owner_kind,
         l.client_id in (select client_id from bd where next_bd - (select d from asof) between 0 and 30) as bday30
  from live l left join reps r on r.source_name = l.owner_src
  where l.record_type = 'client' and coalesce(l.purchase_occasions, 0) > 0
),
tx as (
  select t.client_id, t.sold_at, extract(year from t.sold_at)::int as y,
         coalesce(nullif(t.brand, ''), 'Unassigned') as brand,
         coalesce(nullif(t.category, ''), 'Unassigned') as category,
         t.qty, t.net_uzs, cl.first_year
  -- wave 3.4: the brand as crm_lines gives it (the Catalogue's for a matched line)
  from crm_sale_facts t join cl on cl.client_id = t.client_id
),
per_client_brands as (
  select client_id, count(distinct brand) filter (where brand <> 'Unassigned') as nb
  from tx group by client_id
)
select jsonb_build_object(
  'as_of', (select d from asof),
  'basis', case when p_include_related then 'all' else 'retail' end,
  'last_recalculated', (select jsonb_build_object('ran_at', ran_at, 'as_of', as_of, 'trigger', trigger)
                        from crm_recompute_runs order by ran_at desc limit 1),
  'headline', (select jsonb_build_object(
      'clients', count(*),
      'spend', coalesce(sum(spend), 0),
      'active', count(*) filter (where lifecycle_status = 'Active'),
      'active_spend', coalesce(sum(spend) filter (where lifecycle_status = 'Active'), 0),
      'repeat', count(*) filter (where occ > 1),
      'priority', count(*) filter (where rfm_segment in ('Cannot lose','At risk - high value')),
      'priority_spend', coalesce(sum(spend) filter (where rfm_segment in ('Cannot lose','At risk - high value')), 0),
      'birthdays_30', (select count(*) from bd where next_bd - (select d from asof) between 0 and 30)
    ) from cl),
  'related', (select jsonb_build_object('clients', count(*), 'spend', coalesce(sum(lifetime_spend_uzs), 0))
              from crm_clients where related_party and record_type = 'client'
                and record_state not in ('merged','deleted','to_delete')),
  'grid', (select coalesce(jsonb_agg(jsonb_build_object('abc', abc_class, 'lifecycle', lifecycle_status,
              'clients', n, 'spend', s) order by abc_class, lifecycle_status), '[]')
           from (select abc_class, lifecycle_status, count(*) n, sum(spend) s from cl group by 1, 2) g),
  'segments', (select coalesce(jsonb_agg(jsonb_build_object('segment', rfm_segment, 'clients', n, 'spend', s,
              'named', named, 'shared', shared, 'left', lft, 'active', act) order by s desc), '[]')
           from (select rfm_segment, count(*) n, sum(spend) s,
                        count(*) filter (where owner_kind = 'named') named,
                        count(*) filter (where owner_kind = 'shared') shared,
                        count(*) filter (where owner_kind = 'left') lft,
                        count(*) filter (where lifecycle_status = 'Active') act
                 from cl group by 1) g),
  'owners', (select coalesce(jsonb_agg(jsonb_build_object('owner', owner, 'kind', kind, 'clients', n, 'spend', s,
              'a_class', a, 'active', act, 'at_risk', ar, 'lapsed', lp, 'dormant', dm, 'priority', pr,
              'birthdays_30', b30) order by case kind when 'named' then 0 when 'shared' then 1 else 2 end, owner), '[]')
           from (select case when owner_kind = 'left' then 'Owner has left' else owner_label end owner,
                        owner_kind kind, count(*) n, sum(spend) s,
                        count(*) filter (where abc_class = 'A') a,
                        count(*) filter (where lifecycle_status = 'Active') act,
                        count(*) filter (where lifecycle_status = 'At risk') ar,
                        count(*) filter (where lifecycle_status = 'Lapsed') lp,
                        count(*) filter (where lifecycle_status = 'Dormant') dm,
                        count(*) filter (where rfm_segment in ('Cannot lose','At risk - high value')) pr,
                        count(*) filter (where bday30) b30
                 from cl group by 1, 2) g),
  'years', (select coalesce(jsonb_agg(jsonb_build_object('year', y, 'revenue', rev, 'lines', lines, 'pieces', pcs,
              'buyers', buyers, 'new_clients', coalesce(nc.n, 0), 'new_revenue', new_rev,
              'returning_buyers', ret, 'returning_revenue', ret_rev) order by y), '[]')
           from (select y, sum(net_uzs) rev, count(*) lines, sum(qty) pcs, count(distinct client_id) buyers,
                        coalesce(sum(net_uzs) filter (where first_year = y), 0) new_rev,
                        count(distinct client_id) filter (where first_year < y) ret,
                        coalesce(sum(net_uzs) filter (where first_year < y), 0) ret_rev
                 from tx group by y) yy
           left join (select first_year, count(*) n from cl group by 1) nc on nc.first_year = yy.y),
  'frequency', (select coalesce(jsonb_agg(jsonb_build_object('bucket', b, 'clients', n, 'spend', s) order by o), '[]')
           from (select case when occ = 1 then '1' when occ = 2 then '2' when occ <= 4 then '3-4' else '5+' end b,
                        min(least(occ, 5)) o, count(*) n, sum(spend) s from cl group by 1) f),
  'brands', (select coalesce(jsonb_agg(jsonb_build_object('brand', brand, 'revenue', rev, 'lines', lines,
              'clients', n) order by rev desc), '[]')
           from (select brand, sum(net_uzs) rev, count(*) lines, count(distinct client_id) n from tx group by 1) b),
  'brand_years', (select coalesce(jsonb_agg(jsonb_build_object('brand', brand, 'year', y, 'revenue', rev)
              order by brand, y), '[]')
           from (select brand, y, sum(net_uzs) rev from tx group by 1, 2) b),
  'categories', (select coalesce(jsonb_agg(jsonb_build_object('category', category, 'revenue', rev, 'lines', lines,
              'clients', n) order by rev desc), '[]')
           from (select category, sum(net_uzs) rev, count(*) lines, count(distinct client_id) n from tx group by 1) c),
  'multi_brand', (select coalesce(jsonb_agg(jsonb_build_object('bucket', b, 'clients', n, 'spend', s) order by b), '[]')
           from (select case when coalesce(p.nb, 0) >= 3 then '3+' else coalesce(p.nb, 0)::text end b,
                        count(*) n, sum(cl.spend) s
                 from cl left join per_client_brands p using (client_id) group by 1) m),
  'brand_pairs', (select coalesce(jsonb_agg(jsonb_build_object('a', a, 'b', b, 'clients', n) order by n desc, a, b), '[]')
           from (select a, b, n from (
                   select x.brand a, y.brand b, count(distinct x.client_id) n
                   from (select distinct client_id, brand from tx where brand <> 'Unassigned') x
                   join (select distinct client_id, brand from tx where brand <> 'Unassigned') y
                     on x.client_id = y.client_id and x.brand < y.brand
                   group by 1, 2) p order by n desc, a, b limit 8) q),
  'birthdays', jsonb_build_object(
      'on_file', (select count(*) from bd),
      'confirmed', (select count(*) from bd where bd_confirmed),
      'to_confirm', (select count(*) from bd where not bd_confirmed),
      'missing', (select count(*) from live where coalesce(dob_confirmed, dob_colibri, dob_marketing) is null),
      'do_not_contact', (select count(*) from live where coalesce(dob_confirmed, dob_colibri, dob_marketing) is not null and coalesce(do_not_contact, false)),
      'by_month', (select jsonb_agg(jsonb_build_object('month', m, 'clients', coalesce(n, 0), 'spend', coalesce(s, 0), 'to_confirm', coalesce(tc, 0)) order by m)
                   from generate_series(1, 12) m
                   left join (select extract(month from bd_date)::int mm, count(*) n, sum(spend) s,
                                     count(*) filter (where not bd_confirmed) tc
                              from bd group by 1) x on x.mm = m),
      'upcoming', (select coalesce(jsonb_agg(jsonb_build_object(
                     'client_id', client_id, 'display_name', display_name, 'record_type', record_type,
                     'date', to_char(next_bd, 'YYYY-MM-DD'), 'days', next_bd - (select d from asof),
                     'owner', owner_label, 'abc', abc_class, 'lifecycle', lifecycle_status,
                     'segment', rfm_segment, 'spend', spend, 'confirmed', bd_confirmed)
                   order by next_bd, spend desc nulls last), '[]')
                   from bd where next_bd - (select d from asof) between 0 and 30)
  )
)
$$;


--
-- Name: crm_merge(text, text, text, text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.crm_merge(p_keep text, p_drop text, p_reason text, p_actor text) RETURNS void
    LANGUAGE plpgsql
    SET search_path TO 'public', 'pg_temp'
    AS $$
declare k crm_clients%rowtype; d crm_clients%rowtype; v_reason text := crm_blank(p_reason); v_tx bigint[];
begin
  if p_keep = p_drop then perform crm_fail('Choose two different records.'); end if;
  if p_keep < p_drop then k := crm_open_record(p_keep); d := crm_open_record(p_drop);
  else d := crm_open_record(p_drop); k := crm_open_record(p_keep); end if;
  if v_reason is not null and char_length(v_reason) > 300 then perform crm_fail('Keep the reason under 300 characters.'); end if;

  select coalesce(array_agg(id order by id), '{}') into v_tx from crm_transactions where client_id = p_drop;
  insert into crm_merge_log (actor, survivor_id, duplicate_id, survivor_before, duplicate_before, moved_tx)
  values (p_actor, p_keep, p_drop, to_jsonb(k), to_jsonb(d), v_tx);

  update crm_transactions set client_id = p_keep where client_id = p_drop;
  update crm_telegram_chats set client_id = p_keep where client_id = p_drop;
  update crm_telegram_chats set suggested_ids = array_remove(suggested_ids, p_drop)
                                               || case when p_keep = any(suggested_ids) then '{}'::text[] else array[p_keep] end
    where p_drop = any(suggested_ids);
  update crm_missed_demand set client_id = p_keep where client_id = p_drop;
  update crm_contacts set client_id = p_keep where client_id = p_drop;
  update crm_important_dates set client_id = p_keep where client_id = p_drop;
  if exists (select 1 from crm_personal where client_id = p_drop) then
    insert into crm_personal (client_id) values (p_keep) on conflict do nothing;
    update crm_personal kp set
      ring_sizes  = case when cardinality(kp.ring_sizes) > 0 then kp.ring_sizes else dp.ring_sizes end,
      wrist_cm    = coalesce(kp.wrist_cm, dp.wrist_cm),
      necklace_cm = coalesce(kp.necklace_cm, dp.necklace_cm),
      sizes_note  = coalesce(kp.sizes_note, dp.sizes_note),
      sizes_by    = coalesce(kp.sizes_by, dp.sizes_by), sizes_at = coalesce(kp.sizes_at, dp.sizes_at),
      metals      = case when cardinality(kp.metals) > 0 then kp.metals else dp.metals end,
      stones      = case when cardinality(kp.stones) > 0 then kp.stones else dp.stones end,
      styles      = case when cardinality(kp.styles) > 0 then kp.styles else dp.styles end,
      fav_brands  = coalesce(kp.fav_brands, dp.fav_brands),
      dislikes    = coalesce(kp.dislikes, dp.dislikes),
      prefs_note  = coalesce(kp.prefs_note, dp.prefs_note),
      prefs_by    = coalesce(kp.prefs_by, dp.prefs_by), prefs_at = coalesce(kp.prefs_at, dp.prefs_at),
      address     = coalesce(kp.address, dp.address),
      address_by  = coalesce(kp.address_by, dp.address_by), address_at = coalesce(kp.address_at, dp.address_at),
      about       = coalesce(kp.about, dp.about),
      about_by    = coalesce(kp.about_by, dp.about_by), about_at = coalesce(kp.about_at, dp.about_at)
    from crm_personal dp where kp.client_id = p_keep and dp.client_id = p_drop;
  end if;

  update crm_clients set
    name_colibri     = coalesce(crm_blank(k.name_colibri), d.name_colibri),
    name_marketing   = coalesce(crm_blank(k.name_marketing), d.name_marketing),
    phone_colibri    = coalesce(crm_blank(k.phone_colibri), d.phone_colibri),
    phone_marketing  = coalesce(crm_blank(k.phone_marketing), d.phone_marketing),
    gender_colibri   = coalesce(crm_blank(k.gender_colibri), d.gender_colibri),
    gender_marketing = coalesce(crm_blank(k.gender_marketing), d.gender_marketing),
    dob_colibri      = coalesce(k.dob_colibri, d.dob_colibri),
    dob_marketing    = coalesce(k.dob_marketing, d.dob_marketing),
    patronymic       = coalesce(crm_blank(k.patronymic), d.patronymic),
    email            = coalesce(crm_blank(k.email), d.email),
    channel_raw      = coalesce(crm_blank(k.channel_raw), d.channel_raw),
    marketing_consent = coalesce(k.marketing_consent, d.marketing_consent),
    purchase_for_raw = coalesce(crm_blank(k.purchase_for_raw), d.purchase_for_raw),
    awareness_source_raw = coalesce(crm_blank(k.awareness_source_raw), d.awareness_source_raw),
    online_interest_raw  = coalesce(crm_blank(k.online_interest_raw), d.online_interest_raw),
    brand_preference_raw = coalesce(crm_blank(k.brand_preference_raw), d.brand_preference_raw),
    form_submitted_at = coalesce(k.form_submitted_at, d.form_submitted_at),
    in_colibri   = k.in_colibri or d.in_colibri,
    in_marketing = k.in_marketing or d.in_marketing,
    in_telegram  = k.in_telegram or d.in_telegram,
    telegram_id    = coalesce(crm_blank(k.telegram_id), d.telegram_id),
    name_telegram  = coalesce(crm_blank(k.name_telegram), d.name_telegram),
    phone_telegram = coalesce(crm_blank(k.phone_telegram), d.phone_telegram),
    match_phone    = coalesce(crm_blank(k.match_phone), d.match_phone),
    record_type  = case when 'client' in (k.record_type, d.record_type) then 'client' else 'prospect' end,
    related_party  = k.related_party or d.related_party,
    do_not_contact = k.do_not_contact or d.do_not_contact,
    contact_note   = coalesce(k.contact_note, d.contact_note),
    referred_by    = coalesce(k.referred_by, d.referred_by),
    client_owner   = case when coalesce(k.assigned_owner, k.client_owner) is null then d.client_owner else k.client_owner end,
    assigned_owner = case when coalesce(k.assigned_owner, k.client_owner) is null then d.assigned_owner else k.assigned_owner end,
    lifecycle_status = case when d.last_purchase_at > coalesce(k.last_purchase_at, date '1900-01-01') then d.lifecycle_status else coalesce(k.lifecycle_status, d.lifecycle_status) end,
    rfm_segment      = case when d.last_purchase_at > coalesce(k.last_purchase_at, date '1900-01-01') then d.rfm_segment else coalesce(k.rfm_segment, d.rfm_segment) end,
    abc_class        = least(k.abc_class, d.abc_class)
  where client_id = p_keep;

  update crm_clients set
    name_flag   = case when name_flag   = 'rule' then 'none' else name_flag end,
    phone_flag  = case when phone_flag  = 'rule' then 'none' else phone_flag end,
    gender_flag = case when gender_flag = 'rule' then 'none' else gender_flag end,
    dob_flag    = case when dob_flag    = 'rule' then 'none' else dob_flag end
  where client_id = p_keep;
  perform crm_recompute_flags(p_keep);

  -- records merged into the one merged now follow it to the survivor, so a merge chain never grows (the sales of
  -- a merged record read under the record it points at; crm_client_now follows two steps)
  update crm_clients set merged_into = p_keep where merged_into = p_drop;
  update crm_clients set record_state = 'merged', merged_into = p_keep,
    state_reason = v_reason, state_by = p_actor, state_at = now()
  where client_id = p_drop;
  -- The purchase figures, once the merged record points at its survivor: from then on its tickets read under the
  -- survivor (crm_lines follows merged_into), so the survivor's six figures hold both records' purchases and the
  -- merged record's are empty. Before the classes are counted again below.
  perform crm_recompute_purchases(array[p_keep, p_drop]);

  insert into crm_events (client_id, actor, action, new_value, note) values
    (p_drop, p_actor, 'merged_into', p_keep, coalesce(v_reason, 'Same person as ' || p_keep || '.')),
    (p_keep, p_actor, 'merged_from', p_drop, coalesce(v_reason, 'Same person as ' || p_drop || '.') ||
       ' ' || cardinality(v_tx) || ' purchase line(s) moved here.');
  perform crm_recompute_segments('merge');
end $$;


--
-- Name: crm_missed_ids(text, text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.crm_missed_ids(p_kind text, p_brand text) RETURNS text[]
    LANGUAGE sql STABLE
    SET search_path TO 'public', 'pg_temp'
    AS $$
  select coalesce(array_agg(distinct m.client_id order by m.client_id), '{}')
  from crm_missed_demand m join crm_clients c using (client_id)
  where m.status = 'open' and c.record_state not in ('merged','deleted','to_delete')
    and (p_kind is null or m.kind = p_kind) and (p_brand is null or m.brand = p_brand)
$$;


--
-- Name: crm_missed_load(jsonb, text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.crm_missed_load(p jsonb, p_source text) RETURNS integer
    LANGUAGE sql
    SET search_path TO 'public', 'pg_temp'
    AS $$
  with ins as (
    insert into crm_missed_demand (telegram_id, client_id, asked_at, kind, brand, excerpt, late, answered, first_reply_minutes, source)
    select r->>'tg', (select client_id from crm_telegram_chats ch where ch.telegram_id = r->>'tg'),
           (r->>'at')::timestamptz, r->>'kind', crm_blank(r->>'brand'), crm_blank(r->>'ex'),
           coalesce((r->>'late')::boolean, false), (r->>'ans')::boolean, (r->>'frm')::numeric, p_source
    from jsonb_array_elements(p) r
    on conflict (telegram_id, asked_at, kind) do nothing
    returning 1)
  select count(*)::int from ins
$$;


--
-- Name: crm_missed_set(text, bigint, text, text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.crm_missed_set(p_id text, p_missed bigint, p_status text, p_actor text) RETURNS void
    LANGUAGE plpgsql
    SET search_path TO 'public', 'pg_temp'
    AS $$
declare m crm_missed_demand%rowtype;
begin
  perform crm_open_record(p_id);
  if p_status not in ('open','followed_up','closed') then perform crm_fail('Choose open, followed up or closed.'); end if;
  select * into m from crm_missed_demand where id = p_missed and client_id = p_id for update;
  if not found then perform crm_fail('No such request on this record.'); end if;
  if m.status = p_status then return; end if;
  update crm_missed_demand set status = p_status, status_by = p_actor, status_at = now() where id = p_missed;
  insert into crm_events (client_id, actor, action, old_value, new_value, note)
  values (p_id, p_actor, 'missed_demand_set', m.status, p_status, m.kind || coalesce(':' || m.brand, ''));
end $$;


--
-- Name: crm_name_agrees(text, text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.crm_name_agrees(colibri text, marketing text) RETURNS boolean
    LANGUAGE sql IMMUTABLE PARALLEL SAFE
    SET search_path TO 'public', 'pg_temp'
    AS $$
  with t as (select btrim(coalesce(marketing,'')) as m),
       p as (select m, position(' ' in m||' ') as pos from t)
  select public.crm_contains(colibri, left(m, pos-1))
     and public.crm_contains(colibri, btrim(substring(m from pos)))
  from p
$$;


--
-- Name: crm_name_key(text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.crm_name_key(p text) RETURNS text
    LANGUAGE sql IMMUTABLE
    SET search_path TO 'public', 'pg_temp'
    AS $$
  select nullif(btrim(regexp_replace(translate(lower(coalesce(p, '')), 'ё', 'е'), '[^a-zа-я0-9]+', ' ', 'g')), '')
$$;


--
-- Name: crm_next_birthday(date, date); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.crm_next_birthday(p_dob date, p_asof date) RETURNS date
    LANGUAGE sql IMMUTABLE
    SET search_path TO 'public', 'pg_temp'
    AS $$
  select case when p_dob is null then null else (
    select case when d >= p_asof then d else
      (select case when extract(month from p_dob) = 2 and extract(day from p_dob) = 29
                    and not (((y + 1) % 4 = 0 and (y + 1) % 100 <> 0) or (y + 1) % 400 = 0)
               then make_date(y + 1, 2, 28)
               else make_date(y + 1, extract(month from p_dob)::int, extract(day from p_dob)::int) end)
      end
    from (select y,
            case when extract(month from p_dob) = 2 and extract(day from p_dob) = 29
                  and not ((y % 4 = 0 and y % 100 <> 0) or y % 400 = 0)
                 then make_date(y, 2, 28)
                 else make_date(y, extract(month from p_dob)::int, extract(day from p_dob)::int) end as d
          from (select extract(year from p_asof)::int as y) yy) x
  ) end
$$;


--
-- Name: crm_next_client_id(text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.crm_next_client_id(p_prefix text) RETURNS text
    LANGUAGE plpgsql
    SET search_path TO 'public', 'pg_temp'
    AS $_$
declare v_n bigint; v_w int; v_id text;
begin
  if p_prefix is null or p_prefix not in ('DLD', 'PRS') then
    raise exception using errcode = 'P0001', message = 'Unknown client number prefix.';
  end if;
  v_w := case p_prefix when 'DLD' then 4 else 3 end;
  loop
    v_n := nextval(case p_prefix when 'DLD' then 'public.crm_client_dld_seq' else 'public.crm_client_prs_seq' end::regclass);
    v_id := p_prefix || '-' || case when length(v_n::text) >= v_w then v_n::text else lpad(v_n::text, v_w, '0') end;
    exit when not exists (select 1 from crm_clients c
                           where c.client_id ~ ('^' || p_prefix || '-\d+$') and substring(c.client_id from 5)::bigint = v_n);
  end loop;
  return v_id;
end $_$;


SET default_tablespace = '';

SET default_table_access_method = heap;

--
-- Name: crm_clients; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.crm_clients (
    client_id text NOT NULL,
    record_type text NOT NULL,
    in_colibri boolean DEFAULT false NOT NULL,
    in_marketing boolean DEFAULT false NOT NULL,
    match_phone text,
    record_state text DEFAULT 'open'::text NOT NULL,
    merged_into text,
    park_reason text,
    name_colibri text,
    name_marketing text,
    name_confirmed text,
    name_flag public.crm_flag DEFAULT 'none'::text NOT NULL,
    phone_colibri text,
    phone_marketing text,
    phone_confirmed text,
    phone_flag public.crm_flag DEFAULT 'none'::text NOT NULL,
    gender_colibri text,
    gender_marketing text,
    gender_confirmed text,
    gender_flag public.crm_flag DEFAULT 'none'::text NOT NULL,
    dob_colibri date,
    dob_marketing date,
    dob_confirmed date,
    dob_flag public.crm_flag DEFAULT 'none'::text NOT NULL,
    patronymic text,
    email text,
    channel_raw text,
    marketing_consent boolean,
    purchase_for_raw text,
    awareness_source_raw text,
    online_interest_raw text,
    brand_preference_raw text,
    form_submitted_at timestamp with time zone,
    form_duplicate boolean DEFAULT false NOT NULL,
    first_purchase_at date,
    last_purchase_at date,
    purchase_occasions integer,
    items_bought integer,
    lifetime_spend_uzs numeric(14,0),
    abc_class text,
    rfm_segment text,
    lifecycle_status text,
    client_owner text,
    advisors_seen integer,
    related_party boolean DEFAULT false NOT NULL,
    reviewed_by text,
    reviewed_at timestamp with time zone,
    review_notes text,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    assigned_owner text,
    assigned_by text,
    assigned_at timestamp with time zone,
    assignment_reason text,
    do_not_contact boolean DEFAULT false NOT NULL,
    contact_note text,
    referred_by text,
    state_reason text,
    state_by text,
    state_at timestamp with time zone,
    created_by_batch bigint,
    in_telegram boolean DEFAULT false NOT NULL,
    telegram_id text,
    name_telegram text,
    phone_telegram text,
    added_by_hand boolean DEFAULT false NOT NULL,
    how_met text,
    CONSTRAINT crm_clients_record_state_check CHECK ((record_state = ANY (ARRAY['open'::text, 'confirmed'::text, 'parked'::text, 'merged'::text, 'to_delete'::text, 'deleted'::text]))),
    CONSTRAINT crm_clients_record_type_check CHECK ((record_type = ANY (ARRAY['client'::text, 'prospect'::text])))
);


--
-- Name: crm_open_record(text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.crm_open_record(p_id text) RETURNS public.crm_clients
    LANGUAGE plpgsql
    SET search_path TO 'public', 'pg_temp'
    AS $$
declare r crm_clients%rowtype;
begin
  select * into r from crm_clients where client_id = p_id for update;
  if not found then perform crm_fail('No record with that reference.'); end if;
  if r.record_state = 'merged' then perform crm_fail('This record was merged into another one and cannot be changed.'); end if;
  if r.record_state in ('deleted','to_delete') then perform crm_fail('This record is deleted. Restore it before changing it.'); end if;
  return r;
end $$;


--
-- Name: crm_owner_cleanup_apply(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.crm_owner_cleanup_apply() RETURNS integer
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
declare v_changed integer;
begin
  insert into crm_owner_cleanup_20261112(client_id, client_owner, assigned_owner)
  select client_id, client_owner, assigned_owner
    from crm_clients
   where client_owner is null or btrim(client_owner) = ''
      or assigned_owner is null or btrim(assigned_owner) = ''
  on conflict (client_id) do nothing;

  update crm_clients set
    client_owner   = case when client_owner is null or btrim(client_owner) = '' then 'Unassigned' else client_owner end,
    assigned_owner = case when assigned_owner is not null and btrim(assigned_owner) <> '' then assigned_owner
                          when btrim(coalesce(client_owner, '')) not in ('', 'Unassigned') then client_owner
                          else 'Unassigned' end
   where client_owner is null or btrim(client_owner) = ''
      or assigned_owner is null or btrim(assigned_owner) = '';
  get diagnostics v_changed = row_count;
  return v_changed;
end $$;


--
-- Name: crm_owner_cleanup_undo(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.crm_owner_cleanup_undo() RETURNS integer
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
declare v_changed integer;
begin
  update crm_clients c
     set client_owner = s.client_owner, assigned_owner = s.assigned_owner
    from crm_owner_cleanup_20261112 s
   where c.client_id = s.client_id
     and (c.client_owner, c.assigned_owner) is distinct from (s.client_owner, s.assigned_owner);
  get diagnostics v_changed = row_count;
  return v_changed;
end $$;


--
-- Name: crm_phone_ids(text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.crm_phone_ids(p_digits text) RETURNS text[]
    LANGUAGE sql STABLE
    SET search_path TO 'public', 'pg_temp'
    AS $$
  select coalesce(array_agg(distinct c.client_id order by c.client_id), '{}')
  from crm_clients c
  cross join lateral unnest(string_to_array(coalesce(c.phone_colibri, ''), ';') ||
                            array[c.phone_marketing, c.phone_confirmed, c.phone_telegram, c.match_phone]) ph
  where length(regexp_replace(coalesce(p_digits, ''), '\D', '', 'g')) >= 4
    and regexp_replace(coalesce(ph, ''), '\D', '', 'g') like '%' || regexp_replace(p_digits, '\D', '', 'g') || '%'
$$;


--
-- Name: crm_phone_norm(text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.crm_phone_norm(p text) RETURNS text
    LANGUAGE sql IMMUTABLE
    SET search_path TO 'public', 'pg_temp'
    AS $$
  select case
    when d is null or length(d) < 7 then null
    when length(d) = 9 then '+998' || d
    else '+' || d end
  from (select nullif(regexp_replace(coalesce(p, ''), '\D', '', 'g'), '') as d) x
$$;


--
-- Name: crm_phones_of(text, text, text, text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.crm_phones_of(p_colibri text, p_marketing text, p_confirmed text, p_match text) RETURNS text[]
    LANGUAGE sql IMMUTABLE
    SET search_path TO 'public', 'pg_temp'
    AS $$
  select coalesce(array_agg(distinct n order by n), '{}')
  from (select crm_phone_norm(x) n
        from unnest(string_to_array(coalesce(p_colibri, ''), ';') || array[p_marketing, p_confirmed, p_match]) x) y
  where n is not null
$$;


--
-- Name: crm_plausible_dob(date, date); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.crm_plausible_dob(p_dob date, p_asof date) RETURNS date
    LANGUAGE sql IMMUTABLE
    SET search_path TO 'public', 'pg_temp'
    AS $$
  select case when p_dob is not null and p_dob >= date '1920-01-01'
                   and p_dob <= (p_asof - interval '18 years')::date then p_dob end
$$;


--
-- Name: crm_recompute_flags(text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.crm_recompute_flags(p_id text) RETURNS void
    LANGUAGE plpgsql
    SET search_path TO 'public', 'pg_temp'
    AS $$
begin
  update crm_clients c set
    name_flag = f2.f,
    name_confirmed = case when f2.f = 'agreed' then crm_blank(c.name_colibri) end
  from (select case
      when crm_blank(name_colibri) is null and crm_blank(name_marketing) is null then 'none'
      when crm_blank(name_marketing) is null or crm_blank(name_colibri) is null then 'gap'
      when crm_name_agrees(name_colibri, name_marketing) then 'agreed' else 'conflict' end as f
    from crm_clients where client_id = p_id) f2
  where c.client_id = p_id and c.name_flag in ('none','agreed','gap','conflict');

  update crm_clients c set
    phone_flag = f2.f,
    phone_confirmed = case when f2.f = 'agreed' then crm_blank(c.phone_marketing) end
  from (select case
      when crm_blank(phone_colibri) is null and crm_blank(phone_marketing) is null then 'none'
      when crm_blank(phone_marketing) is null or crm_blank(phone_colibri) is null then 'gap'
      when crm_contains(phone_colibri, phone_marketing) then 'agreed' else 'conflict' end as f
    from crm_clients where client_id = p_id) f2
  where c.client_id = p_id and c.phone_flag in ('none','agreed','gap','conflict');

  update crm_clients c set
    gender_flag = f2.f,
    gender_confirmed = case when f2.f = 'agreed' then crm_blank(c.gender_colibri) end
  from (select case
      when crm_blank(gender_colibri) is null and crm_blank(gender_marketing) is null then 'none'
      when crm_blank(gender_marketing) is null or crm_blank(gender_colibri) is null then 'gap'
      when gender_colibri = gender_marketing then 'agreed' else 'conflict' end as f
    from crm_clients where client_id = p_id) f2
  where c.client_id = p_id and c.gender_flag in ('none','agreed','gap','conflict');

  update crm_clients c set
    dob_flag = f2.f,
    dob_confirmed = case when f2.f = 'agreed' then c.dob_colibri end
  from (select case
      when dob_colibri is null and dob_marketing is null then 'none'
      when dob_marketing is null or dob_colibri is null then 'gap'
      when dob_colibri = dob_marketing then 'agreed' else 'conflict' end as f
    from crm_clients where client_id = p_id) f2
  where c.client_id = p_id and c.dob_flag in ('none','agreed','gap','conflict');
end $$;


--
-- Name: crm_recompute_purchases(text[]); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.crm_recompute_purchases(p_ids text[]) RETURNS void
    LANGUAGE sql
    SET search_path TO 'public', 'pg_temp'
    AS $$
  -- The six purchase figures a client record stores, counted from the sales as the screens read them
  -- (crm_client_totals_next, from crm_sale_facts: the tickets, and the lines of history that have no ticket). One
  -- definition: this function stores what that view counts. A client with no line gets six empty figures.
  -- A record named here that was merged brings its survivor along (its sales read under the survivor). Only a
  -- record whose figures change is written.
  update crm_clients c set
    lifetime_spend_uzs = a.lifetime_spend_uzs, purchase_occasions = a.purchase_occasions, items_bought = a.items_bought,
    first_purchase_at = a.first_purchase_at, last_purchase_at = a.last_purchase_at, advisors_seen = a.advisors_seen
  from (select x.id, t.lifetime_spend_uzs, t.purchase_occasions, t.items_bought, t.first_purchase_at, t.last_purchase_at, t.advisors_seen
        from (select u.id from unnest(p_ids) u(id)
              union
              select n.client_now from unnest(p_ids) u(id) join crm_client_now n on n.client_id = u.id) x
        left join lateral (select * from crm_client_totals_next n where n.client_id = x.id) t on true) a
  where c.client_id = a.id
    and (c.lifetime_spend_uzs, c.purchase_occasions, c.items_bought, c.first_purchase_at, c.last_purchase_at, c.advisors_seen)
        is distinct from
        (a.lifetime_spend_uzs, a.purchase_occasions, a.items_bought, a.first_purchase_at, a.last_purchase_at, a.advisors_seen)
$$;


--
-- Name: crm_recompute_segments(text, text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.crm_recompute_segments(p_trigger text DEFAULT 'daily'::text, p_note text DEFAULT NULL::text) RETURNS jsonb
    LANGUAGE plpgsql
    SET search_path TO 'public', 'pg_temp'
    AS $$
declare
  v_asof date := (now() at time zone 'Asia/Tashkent')::date;
  v_note text := coalesce(p_note, case p_trigger
      when 'daily' then 'Daily recalculation.'
      when 'merge' then 'Recalculated after a merge.'
      when 'state' then 'Recalculated after a record was deleted or restored.'
      else 'Recalculated.' end);
  v_clients int; v_abc int := 0; v_life int := 0; v_seg int := 0;
begin
  perform set_config('crm.system_recompute', 'on', true);

  select count(*) into v_clients from crm_clients
  where record_type = 'client' and record_state not in ('merged','deleted','to_delete')
    and coalesce(purchase_occasions, 0) > 0;

  with base as (
    select client_id, related_party, last_purchase_at, purchase_occasions as occ,
           lifetime_spend_uzs as n, abc_class, rfm_segment, lifecycle_status
    from crm_clients
    where record_type = 'client' and record_state not in ('merged','deleted','to_delete')
      and coalesce(purchase_occasions, 0) > 0
  ), pop as (
    select n from base where not related_party
  ), tot as (
    select nullif(sum(n), 0) as s, nullif(count(*), 0) as c from pop
  ), calc as (
    select b.*, (v_asof - b.last_purchase_at) as days,
      (select sum(p.n) from pop p where p.n >= b.n) / t.s as cum,
      (select count(*) from pop p where p.n <= b.n)::numeric / t.c as mpct
    from base b cross join tot t
  ), scored as (
    select *,
      case when days <= 180 then 5 when days <= 365 then 4 when days <= 730 then 3
           when days <= 1095 then 2 else 1 end as r,
      least(greatest(occ, 1), 5) as f,
      case when mpct >= 0.8 then 5 when mpct >= 0.6 then 4 when mpct >= 0.4 then 3
           when mpct >= 0.2 then 2 else 1 end as m,
      case when related_party then abc_class
           when cum <= 0.80 then 'A' when cum <= 0.95 then 'B' else 'C' end as abc_new,
      case when days <= 365 then 'Active' when days <= 730 then 'At risk'
           when days <= 1095 then 'Lapsed' else 'Dormant' end as life_new
    from calc
  ), seg as (
    select *, case
      when r >= 4 and f >= 4 then 'Champion'
      when r >= 4 and f >= 2 then 'Loyal'
      when r >= 4 and m >= 4 then 'New high-value'
      when r >= 4 then 'New client'
      when r = 3 and f >= 3 then 'Needs attention'
      when r = 3 and m >= 4 then 'At risk - high value'
      when r = 3 then 'At risk'
      when r <= 2 and m >= 4 then 'Cannot lose'
      when r = 2 then 'Hibernating'
      else 'Lost' end as seg_new
    from scored
  ), chg as (
    select client_id, abc_class as o_abc, abc_new, lifecycle_status as o_life, life_new,
           rfm_segment as o_seg, seg_new
    from seg
    where abc_class is distinct from abc_new or lifecycle_status is distinct from life_new
       or rfm_segment is distinct from seg_new
  ), upd as (
    update crm_clients c set abc_class = chg.abc_new, lifecycle_status = chg.life_new, rfm_segment = chg.seg_new
    from chg where c.client_id = chg.client_id
    returning c.client_id
  ), ev as (
    insert into crm_events (client_id, actor, action, field, old_value, new_value, note)
    select chg.client_id, 'system', 'class_changed', x.f, x.o, x.nv, v_note
    from chg cross join lateral (values
      ('abc_class', chg.o_abc, chg.abc_new),
      ('lifecycle_status', chg.o_life, chg.life_new),
      ('rfm_segment', chg.o_seg, chg.seg_new)) as x(f, o, nv)
    where x.o is distinct from x.nv
    returning field
  )
  select count(*) filter (where field = 'abc_class'),
         count(*) filter (where field = 'lifecycle_status'),
         count(*) filter (where field = 'rfm_segment')
    into v_abc, v_life, v_seg
  from ev;

  insert into crm_recompute_runs (as_of, trigger, clients, abc_changed, lifecycle_changed, segment_changed)
  values (v_asof, p_trigger, v_clients, v_abc, v_life, v_seg);

  perform set_config('crm.system_recompute', 'off', true);
  return jsonb_build_object('as_of', v_asof, 'clients', v_clients,
    'abc_changed', v_abc, 'lifecycle_changed', v_life, 'segment_changed', v_seg);
end $$;


--
-- Name: crm_rep_source(text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.crm_rep_source(p text) RETURNS text
    LANGUAGE sql STABLE
    SET search_path TO 'public', 'pg_temp'
    AS $$
  select coalesce(
    (select source_name from crm_sales_reps where source_name = btrim(p)),
    (select source_name from crm_rep_aliases where lower(alias) = lower(btrim(p))))
$$;


--
-- Name: crm_reset_field(text, text, text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.crm_reset_field(p_id text, p_field text, p_actor text) RETURNS void
    LANGUAGE plpgsql
    SET search_path TO 'public', 'pg_temp'
    AS $$
declare r crm_clients%rowtype; v_old text;
begin
  r := crm_open_record(p_id);
  if p_field = 'name' then
    v_old := r.name_confirmed; update crm_clients set name_flag = 'none', name_confirmed = null where client_id = p_id;
  elsif p_field = 'gender' then
    v_old := r.gender_confirmed; update crm_clients set gender_flag = 'none', gender_confirmed = null where client_id = p_id;
  elsif p_field = 'dob' then
    v_old := to_char(r.dob_confirmed, 'YYYY-MM-DD'); update crm_clients set dob_flag = 'none', dob_confirmed = null where client_id = p_id;
  elsif p_field = 'phone' then
    v_old := null; update crm_clients set phone_flag = 'none', phone_confirmed = null where client_id = p_id;
  else perform crm_fail('Unknown field.'); end if;
  perform crm_recompute_flags(p_id);
  insert into crm_events (client_id, actor, action, field, old_value, note)
  values (p_id, p_actor, 'field_reset', p_field, v_old, 'Back to the automatic comparison.');
end $$;


--
-- Name: crm_resolve_field(text, text, text, text, text, text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.crm_resolve_field(p_id text, p_field text, p_source text, p_value text, p_basis text, p_actor text) RETURNS void
    LANGUAGE plpgsql
    SET search_path TO 'public', 'pg_temp'
    AS $$
declare r crm_clients%rowtype; v_new text; v_old text; v_date date;
begin
  r := crm_open_record(p_id);
  if p_field not in ('name','gender','dob','phone') then perform crm_fail('Unknown field.'); end if;
  if p_source not in ('colibri','marketing','value','telegram') then perform crm_fail('Choose where the value comes from.'); end if;
  if p_source = 'telegram' and p_field <> 'phone' then perform crm_fail('Only a phone number can come from Telegram.'); end if;
  if p_basis not in ('client','delardi') then perform crm_fail('Say how the value was confirmed.'); end if;

  if p_field = 'name' then
    v_old := r.name_confirmed;
    v_new := case p_source when 'colibri' then crm_blank(r.name_colibri)
                           when 'marketing' then crm_blank(r.name_marketing) else crm_blank(p_value) end;
    if v_new is null then perform crm_fail('There is no value to confirm.'); end if;
    v_new := regexp_replace(v_new, '\s+', ' ', 'g');
    if char_length(v_new) < 2 or char_length(v_new) > 120 then perform crm_fail('A name must be 2 to 120 characters.'); end if;
    update crm_clients set name_confirmed = v_new, name_flag = p_basis where client_id = p_id;

  elsif p_field = 'gender' then
    v_old := r.gender_confirmed;
    v_new := case p_source when 'colibri' then crm_blank(r.gender_colibri)
                           when 'marketing' then crm_blank(r.gender_marketing) else upper(crm_blank(p_value)) end;
    if v_new is null then perform crm_fail('There is no value to confirm.'); end if;
    if v_new not in ('F','M') then perform crm_fail('Gender must be F or M.'); end if;
    update crm_clients set gender_confirmed = v_new, gender_flag = p_basis where client_id = p_id;

  elsif p_field = 'dob' then
    v_old := to_char(r.dob_confirmed, 'YYYY-MM-DD');
    if p_source = 'colibri' then v_date := r.dob_colibri;
    elsif p_source = 'marketing' then v_date := r.dob_marketing;
    else
      begin
        v_date := to_date(crm_blank(p_value), 'YYYY-MM-DD');
      exception when others then
        perform crm_fail('A date of birth must be a real date, written YYYY-MM-DD.');
      end;
    end if;
    if v_date is null then perform crm_fail('There is no value to confirm.'); end if;
    if v_date < date '1920-01-01' or v_date > current_date - interval '14 years' then
      perform crm_fail('That date of birth is outside the plausible range.');
    end if;
    v_new := to_char(v_date, 'YYYY-MM-DD');
    update crm_clients set dob_confirmed = v_date, dob_flag = p_basis where client_id = p_id;

  else
    v_old := r.phone_confirmed;
    if p_source = 'value' then
      v_new := crm_phone_norm(p_value);
      if v_new is null or length(regexp_replace(v_new, '\D', '', 'g')) > 15 then perform crm_fail('That is not a phone number.'); end if;
    else
      v_new := case p_source when 'colibri' then crm_blank(split_part(coalesce(r.phone_colibri, ''), ';', 1))
                             when 'marketing' then crm_blank(r.phone_marketing)
                             else crm_blank(r.phone_telegram) end;
      if v_new is null then perform crm_fail('There is no number on file from that source.'); end if;
    end if;
    update crm_clients set phone_confirmed = v_new, phone_flag = p_basis,
      match_phone = coalesce(match_phone, crm_phone_norm(v_new)) where client_id = p_id;
  end if;

  insert into crm_events (client_id, actor, action, field, old_value, new_value, note)
  values (p_id, p_actor, 'field_resolved', p_field, v_old, v_new, p_basis || ':' || p_source);
end $$;


--
-- Name: crm_set_contact(text, boolean, text, text, text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.crm_set_contact(p_id text, p_do_not_contact boolean, p_contact_note text, p_referred_by text, p_actor text) RETURNS void
    LANGUAGE plpgsql
    SET search_path TO 'public', 'pg_temp'
    AS $$
declare r crm_clients%rowtype; v_note text := crm_blank(p_contact_note); v_ref text := crm_blank(p_referred_by); v_changed boolean := false;
begin
  r := crm_open_record(p_id);
  if v_note is not null and char_length(v_note) > 300 then perform crm_fail('Keep the contact note under 300 characters.'); end if;
  if v_ref is not null and char_length(v_ref) > 120 then perform crm_fail('Keep "referred by" under 120 characters.'); end if;
  if p_do_not_contact is not null and p_do_not_contact is distinct from r.do_not_contact then
    insert into crm_events (client_id, actor, action, field, old_value, new_value, note)
    values (p_id, p_actor, 'do_not_contact_set', 'do_not_contact', r.do_not_contact::text, p_do_not_contact::text, v_note);
    v_changed := true;
  end if;
  if v_note is distinct from r.contact_note and not v_changed then
    insert into crm_events (client_id, actor, action, field, old_value, new_value)
    values (p_id, p_actor, 'contact_note_set', 'contact_note', r.contact_note, v_note);
    v_changed := true;
  end if;
  if v_ref is distinct from r.referred_by then
    insert into crm_events (client_id, actor, action, field, old_value, new_value)
    values (p_id, p_actor, 'referred_by_set', 'referred_by', r.referred_by, v_ref);
    v_changed := true;
  end if;
  if not v_changed then perform crm_fail('Nothing has changed.'); end if;
  update crm_clients set
    do_not_contact = coalesce(p_do_not_contact, r.do_not_contact),
    contact_note = v_note, referred_by = v_ref
  where client_id = p_id;
end $$;


--
-- Name: crm_set_personal(text, text, jsonb, text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.crm_set_personal(p_id text, p_group text, p jsonb, p_actor text) RETURNS void
    LANGUAGE plpgsql
    SET search_path TO 'public', 'pg_temp'
    AS $$
declare o crm_personal%rowtype; v_changed text[] := '{}';
  v_rings numeric[]; v_wrist numeric; v_neck int; v_note text;
  v_metals text[]; v_stones text[]; v_styles text[]; v_fav text; v_dis text; v_text text;
begin
  perform crm_open_record(p_id);
  if p_group not in ('sizes','prefs','address','about') then perform crm_fail('Unknown group.'); end if;
  insert into crm_personal (client_id) values (p_id) on conflict do nothing;
  select * into o from crm_personal where client_id = p_id for update;

  if p_group = 'sizes' then
    begin
      v_rings := coalesce((select array_agg(distinct x::numeric order by x::numeric) from jsonb_array_elements_text(coalesce(p->'ring_sizes', '[]')) x), '{}');
      v_wrist := nullif(p->>'wrist_cm', '')::numeric;
      v_neck := nullif(p->>'necklace_cm', '')::int;
    exception when others then perform crm_fail('Sizes must be numbers.'); end;
    if exists (select 1 from unnest(v_rings) r where r < 12 or r > 25 or (r * 2) <> trunc(r * 2)) then perform crm_fail('Ring sizes run from 12 to 25, in halves.'); end if;
    if cardinality(v_rings) > 6 then perform crm_fail('Keep it to six ring sizes.'); end if;
    if v_wrist is not null and (v_wrist < 12 or v_wrist > 25) then perform crm_fail('A wrist is 12 to 25 cm.'); end if;
    if v_neck is not null and (v_neck < 35 or v_neck > 100) then perform crm_fail('A necklace length is 35 to 100 cm.'); end if;
    v_note := crm_blank(p->>'note');
    if v_note is not null and char_length(v_note) > 200 then perform crm_fail('Keep the note under 200 characters.'); end if;
    if v_rings is distinct from o.ring_sizes then v_changed := v_changed || text 'ring_sizes'; end if;
    if v_wrist is distinct from o.wrist_cm then v_changed := v_changed || text 'wrist_cm'; end if;
    if v_neck is distinct from o.necklace_cm then v_changed := v_changed || text 'necklace_cm'; end if;
    if v_note is distinct from o.sizes_note then v_changed := v_changed || text 'sizes_note'; end if;
    if cardinality(v_changed) = 0 then return; end if;
    update crm_personal set ring_sizes = v_rings, wrist_cm = v_wrist, necklace_cm = v_neck, sizes_note = v_note,
      sizes_by = p_actor, sizes_at = now() where client_id = p_id;

  elsif p_group = 'prefs' then
    v_metals := coalesce((select array_agg(distinct x order by x) from jsonb_array_elements_text(coalesce(p->'metals', '[]')) x), '{}');
    v_stones := coalesce((select array_agg(distinct x order by x) from jsonb_array_elements_text(coalesce(p->'stones', '[]')) x), '{}');
    v_styles := coalesce((select array_agg(distinct x order by x) from jsonb_array_elements_text(coalesce(p->'styles', '[]')) x), '{}');
    if not v_metals <@ array['yellow_gold','white_gold','rose_gold','platinum','steel'] then perform crm_fail('Unknown metal.'); end if;
    if not v_stones <@ array['diamonds','coloured_stones','pearls','no_stones'] then perform crm_fail('Unknown stone choice.'); end if;
    if not v_styles <@ array['classic','modern','statement'] then perform crm_fail('Unknown style.'); end if;
    v_fav := crm_blank(p->>'fav_brands'); v_dis := crm_blank(p->>'dislikes'); v_note := crm_blank(p->>'note');
    if coalesce(char_length(v_fav), 0) > 300 or coalesce(char_length(v_dis), 0) > 300 or coalesce(char_length(v_note), 0) > 300 then
      perform crm_fail('Keep each line under 300 characters.'); end if;
    if v_metals is distinct from o.metals then v_changed := v_changed || text 'metals'; end if;
    if v_stones is distinct from o.stones then v_changed := v_changed || text 'stones'; end if;
    if v_styles is distinct from o.styles then v_changed := v_changed || text 'styles'; end if;
    if v_fav is distinct from o.fav_brands then v_changed := v_changed || text 'fav_brands'; end if;
    if v_dis is distinct from o.dislikes then v_changed := v_changed || text 'dislikes'; end if;
    if v_note is distinct from o.prefs_note then v_changed := v_changed || text 'prefs_note'; end if;
    if cardinality(v_changed) = 0 then return; end if;
    update crm_personal set metals = v_metals, stones = v_stones, styles = v_styles, fav_brands = v_fav, dislikes = v_dis,
      prefs_note = v_note, prefs_by = p_actor, prefs_at = now() where client_id = p_id;

  elsif p_group = 'address' then
    v_text := crm_blank(p->>'address');
    if v_text is not null and char_length(v_text) > 500 then perform crm_fail('Keep the address under 500 characters.'); end if;
    if v_text is not distinct from o.address then return; end if;
    v_changed := array['address'];
    update crm_personal set address = v_text, address_by = p_actor, address_at = now() where client_id = p_id;

  else
    v_text := crm_blank(p->>'about');
    if v_text is not null and char_length(v_text) > 2000 then perform crm_fail('Keep it under 2,000 characters.'); end if;
    if v_text is not distinct from o.about then return; end if;
    v_changed := array['about'];
    update crm_personal set about = v_text, about_by = p_actor, about_at = now() where client_id = p_id;
  end if;

  insert into crm_events (client_id, actor, action, field, note)
  values (p_id, p_actor, 'personal_set', p_group, array_to_string(v_changed, ','));
end $$;


--
-- Name: crm_set_state(text, text, text, text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.crm_set_state(p_id text, p_state text, p_reason text, p_actor text) RETURNS void
    LANGUAGE plpgsql
    SET search_path TO 'public', 'pg_temp'
    AS $$
declare r crm_clients%rowtype; v_reason text := crm_blank(p_reason); v_conflicts int;
begin
  select * into r from crm_clients where client_id = p_id for update;
  if not found then perform crm_fail('No record with that reference.'); end if;
  if r.record_state = 'merged' then perform crm_fail('This record was merged into another one and cannot be changed.'); end if;
  if p_state not in ('open','confirmed','parked','deleted') then perform crm_fail('Unknown record state.'); end if;
  if p_state = r.record_state then perform crm_fail('The record is already in that state.'); end if;
  -- wave 3.4: a record with purchases is never deleted (the purchases would vanish from the totals with it); merge it
  -- into the right record or set it aside instead. The purchases are the ones the screens read (crm_lines: the
  -- tickets, and the lines of history). The row lock above and the foreign key of a ticket's client (and of a line
  -- of history) keep a purchase from arriving between this check and the update.
  if p_state = 'deleted' and exists (select 1 from crm_sale_facts t where t.client_id = p_id) then
    perform crm_fail('This client has purchases, so the record cannot be deleted. Merge it into the right record, or set it aside.');
  end if;
  if r.record_state in ('deleted','to_delete') and p_state <> 'open' then
    perform crm_fail('This record is deleted. Restore it before changing it.');
  end if;
  if p_state in ('parked','deleted') and (v_reason is null or char_length(v_reason) < 3) then
    perform crm_fail('Give a short reason.');
  end if;
  if v_reason is not null and char_length(v_reason) > 300 then perform crm_fail('Keep the reason under 300 characters.'); end if;
  if p_state = 'confirmed' then
    select count(*) into v_conflicts from (values (r.name_flag),(r.phone_flag),(r.gender_flag),(r.dob_flag)) v(f) where f = 'conflict';
    if v_conflicts > 0 then perform crm_fail('Settle every field where the sources differ before marking the record checked.'); end if;
  end if;

  update crm_clients set
    record_state = p_state,
    state_reason = case when p_state in ('parked','deleted') then v_reason end,
    state_by = p_actor, state_at = now(),
    reviewed_by = case when p_state = 'confirmed' then p_actor end,
    reviewed_at = case when p_state = 'confirmed' then now() end
  where client_id = p_id;

  insert into crm_events (client_id, actor, action, field, old_value, new_value, note)
  values (p_id, p_actor, 'state_changed', 'record_state', r.record_state, p_state, v_reason);
  if r.record_type = 'client' and (p_state = 'deleted' or r.record_state in ('deleted','to_delete')) then
    perform crm_recompute_segments('state');
  end if;
end $$;


--
-- Name: crm_telegram_link(text, bigint, text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.crm_telegram_link(p_id text, p_chat bigint, p_actor text) RETURNS void
    LANGUAGE plpgsql
    SET search_path TO 'public', 'pg_temp'
    AS $$
declare r crm_clients%rowtype; ch crm_telegram_chats%rowtype; v_phone boolean;
begin
  r := crm_open_record(p_id);
  select * into ch from crm_telegram_chats where id = p_chat for update;
  if not found then perform crm_fail('No such Telegram chat.'); end if;
  if ch.client_id is not null then perform crm_fail('This Telegram chat is already linked to a record.'); end if;
  if not (p_id = any(ch.suggested_ids)) then perform crm_fail('This Telegram chat was not suggested for this record.'); end if;
  v_phone := crm_blank(r.phone_colibri) is null and crm_blank(r.phone_marketing) is null and crm_blank(r.phone_telegram) is null and ch.phone is not null;
  update crm_telegram_chats set client_id = p_id, link_status = 'confirmed', suggested_ids = '{}', decided_by = p_actor, decided_at = now() where id = p_chat;
  update crm_clients set in_telegram = true, telegram_id = coalesce(telegram_id, ch.telegram_id),
    name_telegram = coalesce(crm_blank(name_telegram), ch.display_name),
    phone_telegram = coalesce(crm_blank(phone_telegram), ch.phone), match_phone = coalesce(match_phone, ch.phone)
  where client_id = p_id;
  update crm_missed_demand set client_id = p_id where telegram_id = ch.telegram_id and client_id is null;
  insert into crm_events (client_id, actor, action, new_value, note)
  values (p_id, p_actor, 'telegram_linked', 'confirmed', case when v_phone then 'phone_added' end);
end $$;


--
-- Name: crm_telegram_load(jsonb, text, text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.crm_telegram_load(p jsonb, p_actor text, p_source text) RETURNS jsonb
    LANGUAGE plpgsql
    SET search_path TO 'public', 'pg_temp'
    AS $$
declare r jsonb; v_ids text[]; v_link text; v_chat bigint; v_cid text; v_n int;
  n_loaded int := 0; n_skipped int := 0; n_linked int := 0; n_suggested int := 0; n_leads int := 0;
begin
  for r in select value from jsonb_array_elements(p) loop
    if exists (select 1 from crm_telegram_chats where telegram_id = r->>'tg') then n_skipped := n_skipped + 1; continue; end if;
    v_link := r->>'link';
    v_ids := array(select c.client_id from crm_clients c
                   where c.client_id in (select jsonb_array_elements_text(coalesce(r->'ids', '[]'::jsonb)))
                     and c.record_state not in ('merged','deleted','to_delete') order by c.client_id);
    if v_link = 'phone' and cardinality(v_ids) <> 1 then v_link := case when cardinality(v_ids) > 1 then 'suggested' else 'none' end; end if;
    if v_link = 'suggested' and cardinality(v_ids) = 0 then v_link := 'none'; end if;
    insert into crm_telegram_chats (telegram_id, link_status, match_basis, suggested_ids, display_name, phone, language, segment, dormant, do_not_contact,
      first_contact, last_contact, last_client_message, messages_total, messages_from_client, messages_from_boutique, inquiries,
      replies_over_24h, never_answered, broadcasts_received, interest_brands, purchase_signal, pos_revenue_uzs, pos_items, last_pos_purchase, pos_brands,
      max_discount_pct, flags, last_client_excerpt, as_of, source)
    values (r->>'tg', v_link, r->>'basis', case when v_link = 'suggested' then v_ids else '{}' end,
      crm_blank(r->>'name'), crm_phone_norm(r->>'phone'), r->>'lang', r->>'seg', (r->>'dormant')::boolean, coalesce((r->>'dnc')::boolean, false),
      (r->>'first')::date, (r->>'last')::date, (r->>'lastc')::date, (r->>'mt')::int, (r->>'mc')::int, (r->>'mb')::int, (r->>'inq')::int,
      (r->>'late')::int, (r->>'never')::int, (r->>'bc')::int,
      array(select jsonb_array_elements_text(coalesce(r->'brands', '[]'::jsonb))), coalesce((r->>'sig')::boolean, false),
      (r->>'prev')::numeric, (r->>'pitems')::int, (r->>'plast')::date, array(select jsonb_array_elements_text(coalesce(r->'pbrands', '[]'::jsonb))),
      (r->>'disc')::numeric, array(select jsonb_array_elements_text(coalesce(r->'flags', '[]'::jsonb))), crm_blank(r->>'ex'),
      (r->>'asof')::date, p_source)
    returning id into v_chat;
    n_loaded := n_loaded + 1;
    if v_link = 'phone' then
      v_cid := v_ids[1];
      update crm_telegram_chats set client_id = v_cid where id = v_chat;
      update crm_clients set in_telegram = true, telegram_id = coalesce(telegram_id, r->>'tg'),
        name_telegram = coalesce(crm_blank(name_telegram), crm_blank(r->>'name')),
        phone_telegram = coalesce(crm_blank(phone_telegram), crm_phone_norm(r->>'phone'))
      where client_id = v_cid;
      insert into crm_events (client_id, actor, action, note) values (v_cid, p_actor, 'telegram_linked', 'phone');
      n_linked := n_linked + 1;
    elsif v_link = 'suggested' then
      n_suggested := n_suggested + 1;
    elsif v_link = 'lead' then
      v_cid := crm_next_client_id('PRS');            -- wave 3.4: from the PRS sequence
      insert into crm_clients (client_id, record_type, record_state, in_colibri, in_marketing, in_telegram, telegram_id, name_telegram, phone_telegram, match_phone)
      values (v_cid, 'prospect', 'open', false, false, true, r->>'tg', crm_blank(r->>'name'), crm_phone_norm(r->>'phone'), crm_phone_norm(r->>'phone'));
      update crm_telegram_chats set client_id = v_cid where id = v_chat;
      insert into crm_events (client_id, actor, action, new_value, note)
      values (v_cid, p_actor, 'created_from_telegram', case when coalesce((r->>'sig')::boolean, false) then 'chat_buyer' else 'lead' end, (r->>'lastc'));
      n_leads := n_leads + 1;
    end if;
  end loop;
  return jsonb_build_object('loaded', n_loaded, 'skipped', n_skipped, 'linked', n_linked, 'suggested', n_suggested, 'leads', n_leads);
end $$;


--
-- Name: crm_telegram_reject(text, bigint, text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.crm_telegram_reject(p_id text, p_chat bigint, p_actor text) RETURNS void
    LANGUAGE plpgsql
    SET search_path TO 'public', 'pg_temp'
    AS $$
declare ch crm_telegram_chats%rowtype; v_rest text[];
begin
  perform crm_open_record(p_id);
  select * into ch from crm_telegram_chats where id = p_chat for update;
  if not found then perform crm_fail('No such Telegram chat.'); end if;
  if not (p_id = any(ch.suggested_ids)) then perform crm_fail('This Telegram chat was not suggested for this record.'); end if;
  v_rest := array_remove(ch.suggested_ids, p_id);
  update crm_telegram_chats set suggested_ids = v_rest,
    link_status = case when cardinality(v_rest) = 0 then 'rejected' else link_status end,
    decided_by = p_actor, decided_at = now()
  where id = p_chat;
  insert into crm_events (client_id, actor, action) values (p_id, p_actor, 'telegram_rejected');
end $$;


--
-- Name: crm_telegram_summary(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.crm_telegram_summary() RETURNS jsonb
    LANGUAGE sql STABLE
    SET search_path TO 'public', 'pg_temp'
    AS $$
  with ch as (select * from crm_telegram_chats),
  md as (select * from crm_missed_demand),
  today as (select (now() at time zone 'Asia/Tashkent')::date d),
  lead as (
    select c.*, (select d from today) - c.last_client_message as age
    from ch c join crm_queue q on q.client_id = c.client_id
    where c.link_status = 'lead' and q.review_status = 'lead')
  select jsonb_build_object(
    'as_of', (select max(as_of) from ch),
    'chats', (select count(*) from ch),
    'linked', (select count(*) from ch where link_status in ('phone','confirmed')),
    'to_confirm', (select count(*) from ch where link_status = 'suggested'),
    'leads', (select jsonb_build_object(
        'total', count(*),
        'hot', count(*) filter (where not purchase_signal and age <= 30),
        'warm', count(*) filter (where not purchase_signal and age between 31 and 180),
        'cold', count(*) filter (where not purchase_signal and (age > 180 or age is null)),
        'buyers', count(*) filter (where purchase_signal),
        'with_phone', count(*) filter (where phone is not null)) from lead),
    'missed', (select jsonb_build_object(
        'total', count(*), 'open', count(*) filter (where status = 'open'),
        'clients', count(distinct telegram_id),
        'in_file', count(distinct client_id),
        'first', min(asked_at)::date, 'last', max(asked_at)::date) from md),
    'by_kind', (select coalesce(jsonb_agg(jsonb_build_object('kind', kind, 'requests', n, 'clients', k, 'in_file', f, 'open', o) order by n desc), '[]'::jsonb)
        from (select kind, count(*) n, count(distinct telegram_id) k, count(distinct client_id) f, count(*) filter (where status = 'open') o
              from md group by kind) x),
    'not_carried', (select coalesce(jsonb_agg(jsonb_build_object('brand', brand, 'requests', n, 'clients', k, 'in_file', f) order by n desc, brand), '[]'::jsonb)
        from (select brand, count(*) n, count(distinct telegram_id) k, count(distinct client_id) f from md where kind = 'not_carried' group by brand) x),
    'brands_asked', (select coalesce(jsonb_agg(jsonb_build_object('brand', brand, 'requests', n) order by n desc, brand), '[]'::jsonb)
        from (select brand, count(*) n from md where kind <> 'not_carried' and brand is not null group by brand) x),
    'by_year', (select coalesce(jsonb_agg(jsonb_build_object('year', y, 'requests', n, 'late', l) order by y), '[]'::jsonb)
        from (select extract(year from asked_at)::int y, count(*) filter (where kind <> 'late_reply') n, count(*) filter (where kind = 'late_reply') l
              from md group by 1) x)
  )
$$;


--
-- Name: crm_touch_updated_at(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.crm_touch_updated_at() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path TO 'public', 'pg_temp'
    AS $$
begin
  if coalesce(current_setting('crm.system_recompute', true), 'off') = 'on' then
    new.updated_at = old.updated_at;
  else
    new.updated_at = now();
  end if;
  return new;
end $$;


--
-- Name: crm_transactions_cat_link(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.crm_transactions_cat_link() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
declare r record; d record;
begin
  select * into r from cat_match_article(new.article);
  select * into d from cat_txn_display(r.model_id, r.variant_id, new.item);
  new.cat_model_id := r.model_id; new.cat_variant_id := d.variant_id;
  new.cat_name_ru := d.name_ru; new.cat_name_en := d.name_en; new.cat_thumb_url := d.thumb_url;
  return new;
end $$;


--
-- Name: dev_forget(text, bigint); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.dev_forget(p_actor text, p_id bigint) RETURNS void
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
declare me jsonb := acc_me(p_actor); v_what text;
begin
  update ses_devices set forgotten_at = now()
   where id = p_id and forgotten_at is null and last_used_at > now() - interval '90 days'
     and (ses_devices.created_by is null
          or exists (select 1 from board_users u where u.name = ses_devices.created_by and u.active))
   returning coalesce(name, label, 'unnamed') into v_what;
  if not found then raise exception 'That device is not on the list.'; end if;
  perform sec_notice('device_forgotten', 'Device forgotten: ' || v_what || '.', null, me->>'name');
end $$;


--
-- Name: dev_list(text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.dev_list(p_actor text) RETURNS jsonb
    LANGUAGE plpgsql STABLE SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
declare me jsonb := acc_me(p_actor);
begin
  return coalesce((
    select jsonb_agg(jsonb_build_object('id', d.id, 'name', d.name, 'label', d.label, 'created_by', d.created_by,
             'people', coalesce((select jsonb_agg(p.person order by p.last_at desc, p.person) from ses_device_people p where p.device_id = d.id), '[]'::jsonb),
             'first_seen_at', d.first_seen_at, 'last_used_at', d.last_used_at) order by d.last_used_at desc, d.id desc)
      from ses_devices d
     where d.forgotten_at is null and d.last_used_at > now() - interval '90 days'
       and (d.created_by is null or exists (select 1 from board_users u where u.name = d.created_by and u.active))), '[]'::jsonb);
end $$;


--
-- Name: dev_rename(text, bigint, text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.dev_rename(p_actor text, p_id bigint, p_name text) RETURNS void
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
declare me jsonb := acc_me(p_actor);
begin
  update ses_devices set name = nullif(btrim(left(btrim(regexp_replace(coalesce(p_name, ''), '\s+', ' ', 'g')), 40)), '')
   where id = p_id and forgotten_at is null and last_used_at > now() - interval '90 days'
     and (ses_devices.created_by is null
          or exists (select 1 from board_users u where u.name = ses_devices.created_by and u.active));
  if not found then raise exception 'That device is not on the list.'; end if;
end $$;


--
-- Name: edt_parse_date(jsonb); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.edt_parse_date(p jsonb) RETURNS date
    LANGUAGE plpgsql IMMUTABLE SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $_$
declare v text; d date;
begin
  if p is null or jsonb_typeof(p) = 'null' then return null; end if;
  if jsonb_typeof(p) <> 'string' then raise exception 'That is not a real date.'; end if;
  v := btrim(p #>> '{}');
  if v = '' then return null; end if;
  if v !~ '^\d{4}-\d{2}-\d{2}$' then raise exception 'That is not a real date.'; end if;
  begin d := v::date; exception when others then d := null; end;
  if d is null or to_char(d, 'YYYY-MM-DD') <> v then raise exception 'That is not a real date.'; end if;
  return d;
end $_$;


--
-- Name: edt_photo_answer(text, text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.edt_photo_answer(p_model text, p_variant text) RETURNS jsonb
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
  select jsonb_build_object('photos', edt_photo_list(p_model, p_variant),
                            'main_thumb', (select image_key from cat_models where model_id = p_model));
$$;


--
-- Name: edt_photo_crm_refresh(text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.edt_photo_crm_refresh(p_model text) RETURNS void
    LANGUAGE sql SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
  update crm_transactions t set cat_variant_id = d.variant_id, cat_name_ru = d.name_ru, cat_name_en = d.name_en, cat_thumb_url = d.thumb_url
    from (select id, item, cat_model_id, (cat_match_article(article)).variant_id v0 from crm_transactions where cat_model_id = p_model) x
    cross join lateral cat_txn_display(x.cat_model_id, x.v0, x.item) d
   where t.id = x.id and t.cat_thumb_url is distinct from d.thumb_url;
$$;


--
-- Name: edt_photo_guard(uuid, text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.edt_photo_guard(p_piece uuid, p_actor text, OUT o_model text, OUT o_variant text) RETURNS record
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
begin
  if not ops_has_right(p_actor, 'edit_stock') then raise exception 'Your account cannot edit stock records.'; end if;
  select x.model_id, x.variant_id into o_model, o_variant from ops_pieces x where x.piece_id = p_piece;
  if not found then raise exception 'The piece was not found.'; end if;
  if o_model is null or o_variant is null then raise exception 'This piece has no design in the Catalogue.'; end if;
  perform 1 from cat_models where model_id = o_model for update;
  if not found then raise exception 'This piece has no design in the Catalogue.'; end if;
end $$;


--
-- Name: edt_photo_image_key(text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.edt_photo_image_key(p_model text) RETURNS void
    LANGUAGE sql SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
  update cat_models m
     set image_key = k.thumb
    from (select case when exists (select 1 from cat_photos c join cat_models x on x.model_id = c.model_id
                                    where c.model_id = p_model and c.path_thumb = x.image_key)
                      then (select image_key from cat_models where model_id = p_model)
                      else (select c.path_thumb from cat_photos c where c.model_id = p_model order by c.ord, c.variant_id nulls first, c.id limit 1)
                 end thumb) k
   where m.model_id = p_model and m.image_key is distinct from k.thumb;
$$;


--
-- Name: edt_photo_list(text, text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.edt_photo_list(p_model text, p_variant text) RETURNS jsonb
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
  select coalesce(jsonb_agg(jsonb_build_object('id', f.id, 'variant_id', f.variant_id, 'ord', f.ord,
           'path_full', f.path_full, 'path_thumb', f.path_thumb, 'source', f.source, 'added_by', f.added_by,
           'added_at', f.added_at) order by f.grp, f.ord, f.id), '[]'::jsonb)
  from (select c.*, case when c.variant_id is null then 1 else 0 end grp
          from cat_photos c
         where c.model_id = p_model and (c.variant_id is null or c.variant_id = p_variant)) f;
$$;


--
-- Name: edt_photo_renumber(text, text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.edt_photo_renumber(p_model text, p_variant text) RETURNS void
    LANGUAGE sql SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
  update cat_photos c set ord = r.n
    from (select id, row_number() over (order by ord, id)::int n from cat_photos
           where model_id = p_model and variant_id is not distinct from p_variant) r
   where c.id = r.id and c.ord is distinct from r.n;
$$;


--
-- Name: hub_open(text, text, text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.hub_open(p_name text, p_tool text, p_ip text DEFAULT NULL::text) RETURNS boolean
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
declare t jsonb := hub_tools(p_name); v_id text := tool_id(p_tool);
begin
  if v_id is null then
    raise exception 'That is not a tool.';
  end if;
  if t is null or not coalesce((t->>v_id)::boolean, false) then return false; end if;
  if not exists (select 1 from usage_logins u where u.who = p_name and u.tool = v_id and u.at > now() - interval '1 hour') then
    insert into usage_logins (at, who, tool, ip, is_test, source)
    values (now(), p_name, v_id, nullif(p_ip, 'unknown'), p_name ilike 'Claude%', 'live');
  end if;
  return true;
end $$;


--
-- Name: hub_registry(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.hub_registry() RETURNS jsonb
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
  select coalesce(jsonb_agg(jsonb_build_object(
    'id', t.id, 'aliases', to_jsonb(t.aliases),
    'name', jsonb_build_object('en', t.name_en, 'ru', t.name_ru),
    'short', jsonb_build_object('en', t.short_en, 'ru', t.short_ru),
    'desc', jsonb_build_object('en', t.desc_en, 'ru', t.desc_ru),
    'art', t.art, 'no_right', t.no_right) order by t.position), '[]'::jsonb)
  from public.app_tools t where t.active
$$;


--
-- Name: hub_tools(text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.hub_tools(p_name text) RETURNS jsonb
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
  select coalesce((select jsonb_object_agg(k, x.ok)
                     from public.app_tools t
                    cross join lateral (select exists (select 1 from unnest(t.open_rights) r
                                                        where coalesce((to_jsonb(b) ->> r)::boolean, false)) as ok) x
                    cross join lateral unnest(array[t.id]) k
                    where t.active), '{}'::jsonb)
    || jsonb_build_object(
         'crm_edit', b.can_view_crm and b.can_edit_crm,
         'catalogue_manage', b.can_view_catalogue and b.can_manage_catalogue)
  from public.board_users b where b.name = p_name and b.active
$$;


--
-- Name: lock_open_objects(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.lock_open_objects() RETURNS TABLE(kind text, name text, owner text, scope text)
    LANGUAGE sql STABLE
    SET search_path TO ''
    AS $$
  with outsider(oid) as (
    select 0::oid union all select r.oid from pg_catalog.pg_roles r where r.rolname in ('anon', 'authenticated')
  )
  select 'function', p.oid::pg_catalog.regprocedure::text, pg_catalog.pg_get_userbyid(p.proowner)::text, 'public'
    from pg_catalog.pg_proc p
   where p.pronamespace = 'public'::pg_catalog.regnamespace
     and (pg_catalog.has_function_privilege('anon', p.oid, 'execute')
       or pg_catalog.has_function_privilege('authenticated', p.oid, 'execute')
       or exists (select 1 from pg_catalog.aclexplode(coalesce(p.proacl, pg_catalog.acldefault('f', p.proowner))) a
                   where a.grantee in (select oid from outsider)))
  union all
  select case when c.relkind = 'S' then 'sequence' else 'relation' end, c.oid::pg_catalog.regclass::text,
         pg_catalog.pg_get_userbyid(c.relowner)::text, 'public'
    from pg_catalog.pg_class c
   where c.relnamespace = 'public'::pg_catalog.regnamespace and c.relkind in ('r', 'p', 'v', 'm', 'f', 'S')
     and (exists (select 1 from pg_catalog.aclexplode(c.relacl) a where a.grantee in (select oid from outsider))
       or (c.relkind = 'S' and (pg_catalog.has_sequence_privilege('anon', c.oid, 'usage,select,update')
                             or pg_catalog.has_sequence_privilege('authenticated', c.oid, 'usage,select,update')))
       or (c.relkind <> 'S' and (pg_catalog.has_table_privilege('anon', c.oid, 'select,insert,update,delete,truncate,references,trigger')
                              or pg_catalog.has_table_privilege('authenticated', c.oid, 'select,insert,update,delete,truncate,references,trigger')
                              or pg_catalog.has_any_column_privilege('anon', c.oid, 'select,insert,update,references')
                              or pg_catalog.has_any_column_privilege('authenticated', c.oid, 'select,insert,update,references'))))
  union all
  select 'default',
         pg_catalog.format('%s on %s%s', pg_catalog.pg_get_userbyid(d.defaclrole),
                case d.defaclobjtype when 'r' then 'tables' when 'S' then 'sequences' when 'f' then 'functions' end,
                case when d.defaclnamespace = 0 then '' else ' in schema ' || d.defaclnamespace::pg_catalog.regnamespace::text end),
         pg_catalog.pg_get_userbyid(d.defaclrole)::text,
         case when d.defaclnamespace = 0 then 'global' else d.defaclnamespace::pg_catalog.regnamespace::text end
    from pg_catalog.pg_default_acl d
   where d.defaclobjtype in ('r', 'S', 'f')
     and exists (select 1 from pg_catalog.aclexplode(d.defaclacl) a where a.grantee in (select oid from outsider))
$$;


--
-- Name: news_recent(text, integer); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.news_recent(p_name text, p_limit integer DEFAULT 10) RETURNS jsonb
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
  select coalesce(jsonb_agg(x.j order by x.published_at desc, x.id desc), '[]'::jsonb)
    from public.board_users b
    cross join lateral (select hub_tools(b.name) as t) h
    cross join lateral (
      select n.id, n.published_at,
             jsonb_build_object(
               'id', n.id, 'published_at', n.published_at,
               'title', jsonb_build_object('en', n.title_en, 'ru', n.title_ru),
               'body', jsonb_build_object('en', n.body_en, 'ru', n.body_ru),
               'seen', exists (select 1 from public.app_news_seen s where s.news_id = n.id and s.person_id = b.id)) as j
        from public.app_news n
       where n.published_at > b.created_at
         and (n.tools = '{}'
              or exists (select 1 from unnest(n.tools) k where coalesce((h.t ->> k)::boolean, false)))
       order by n.published_at desc, n.id desc
       limit least(greatest(coalesce(p_limit, 10), 1), 20)
    ) x
   where b.name = p_name and b.active
$$;


--
-- Name: news_seen(text, bigint[]); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.news_seen(p_name text, p_ids bigint[]) RETURNS integer
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
declare v_n int;
begin
  insert into public.app_news_seen (news_id, person_id)
  select n.id, b.id
    from public.board_users b
    join public.app_news n on n.id = any (coalesce(p_ids, '{}'))
   where b.name = p_name and b.active
  on conflict do nothing;
  get diagnostics v_n = row_count;
  return v_n;
end $$;


--
-- Name: news_unseen(text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.news_unseen(p_name text) RETURNS jsonb
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
  select coalesce(jsonb_agg(jsonb_build_object(
           'id', n.id, 'published_at', n.published_at,
           'title', jsonb_build_object('en', n.title_en, 'ru', n.title_ru),
           'body', jsonb_build_object('en', n.body_en, 'ru', n.body_ru)) order by n.published_at, n.id), '[]'::jsonb)
    from public.board_users b
    cross join lateral (select hub_tools(b.name) as t) h
    join public.app_news n on n.published_at > b.created_at
   where b.name = p_name and b.active
     and not exists (select 1 from public.app_news_seen s where s.news_id = n.id and s.person_id = b.id)
     and (n.tools = '{}'
          or (n.published_at > now() - interval '30 days'
              and exists (select 1 from unnest(n.tools) k where coalesce((h.t ->> k)::boolean, false))))
$$;


--
-- Name: ntc_list(text, text, integer); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.ntc_list(p_actor text, p_kind text DEFAULT NULL::text, p_limit integer DEFAULT 50) RETURNS jsonb
    LANGUAGE plpgsql STABLE SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
declare me jsonb := acc_me(p_actor); lim int := least(greatest(coalesce(p_limit, 50), 1), 200);
begin
  return jsonb_build_object(
    'unread', (select count(*) from sec_notices where read_at is null),
    'rows', coalesce((select jsonb_agg(jsonb_build_object('id', x.id, 'created_at', x.created_at, 'kind', x.kind, 'body', x.body,
                        'ip', x.ip, 'person', x.person, 'read', x.read_at is not null) order by x.created_at desc, x.id desc)
                      from (select * from sec_notices where p_kind is null or kind = p_kind
                             order by created_at desc, id desc limit lim) x), '[]'::jsonb));
end $$;


--
-- Name: ntc_read(text, bigint[]); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.ntc_read(p_actor text, p_ids bigint[]) RETURNS integer
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
declare me jsonb := acc_me(p_actor); n int;
begin
  update sec_notices set read_at = now() where read_at is null and (p_ids is null or id = any (p_ids));
  get diagnostics n = row_count;
  return n;
end $$;


--
-- Name: ntc_unread(text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.ntc_unread(p_name text) RETURNS integer
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
  select case when exists (select 1 from board_users u where u.name = p_name and u.active and u.can_manage_access)
              then (select count(*)::int from sec_notices where read_at is null) else 0 end;
$$;


--
-- Name: ops_apply_ticket_line(uuid, text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.ops_apply_ticket_line(p_line uuid, p_actor text) RETURNS void
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
declare v_kind text; v_piece uuid; v_status text; v_state text; v_sold_line uuid;
begin
  select l.kind, l.piece_id, t.status into v_kind, v_piece, v_status
    from ops_ticket_lines l join ops_tickets t using (ticket_id)
   where l.line_id = p_line;
  if not found then raise exception 'ticket line % not found', p_line; end if;
  if v_piece is null or v_status = 'void' then return; end if;

  select state, sold_line_id into v_state, v_sold_line from ops_pieces where piece_id = v_piece for update;

  if v_kind = 'sale' then
    if v_state = 'sold' and v_sold_line = p_line then return; end if;
    if v_state in ('sold', 'not_received') then
      insert into ops_review(piece_id, kind, note)
      select v_piece, 'ticket_conflict', format('sale line %s on a piece that is %s', p_line, v_state)
       where not exists (select 1 from ops_review r
                          where r.piece_id = v_piece and r.kind = 'ticket_conflict' and r.status = 'open');
      return;
    end if;
    update ops_pieces
       set state = 'sold', state_since = now(), sold_line_id = p_line,
           hold_client_id = null, hold_until = null, state_note = null, updated_at = now()
     where piece_id = v_piece;
    insert into ops_piece_events(piece_id, from_state, to_state, reason, ref_kind, ref_id, actor)
    values (v_piece, v_state, 'sold', 'sold', 'ticket_line', p_line::text, p_actor);
    update ops_review set status = 'auto_closed', resolved_at = now(), resolved_by = p_actor
     where piece_id = v_piece and status = 'open';

  elsif v_kind = 'refund' then
    if v_state <> 'sold' then return; end if;
    -- the serial is already live again as another piece (reused after sale): flag instead of failing
    if exists (select 1 from ops_pieces o, ops_pieces me
                where me.piece_id = v_piece and o.piece_id <> v_piece
                  and o.state not in ('sold', 'not_received')
                  and o.brand = me.brand and upper(btrim(o.serial)) = upper(btrim(me.serial))) then
      insert into ops_review(piece_id, kind, note)
      select v_piece, 'ticket_conflict', format('refund line %s but the serial is live as another piece', p_line)
       where not exists (select 1 from ops_review r
                          where r.piece_id = v_piece and r.kind = 'ticket_conflict' and r.status = 'open');
      return;
    end if;
    update ops_pieces
       set state = 'in_stock', state_since = now(), sold_line_id = null, updated_at = now()
     where piece_id = v_piece;
    insert into ops_piece_events(piece_id, from_state, to_state, reason, ref_kind, ref_id, actor)
    values (v_piece, 'sold', 'in_stock', 'refunded', 'ticket_line', p_line::text, p_actor);
  end if;
end $$;


--
-- Name: ops_arrive(uuid, text, text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.ops_arrive(p_piece uuid, p_actor text, p_serial text DEFAULT NULL::text) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
begin
  if not ops_has_right(p_actor, 'manage_stock') then raise exception 'Your account cannot change stock.'; end if;
  return ops_arrive_piece(p_piece, p_actor, p_serial, null, 'manual');
end $$;


--
-- Name: ops_arrive_piece(uuid, text, text, text, text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.ops_arrive_piece(p_piece uuid, p_actor text, p_serial text, p_ref_id text, p_source text) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $_$
declare o record; v_serial text := nullif(btrim(coalesce(p_serial, '')), '');
begin
  select * into o from ops_pieces where piece_id = p_piece for update;
  if not found then raise exception 'The piece was not found.'; end if;
  if o.state <> 'in_transit' then raise exception 'The piece is not in transit.'; end if;
  -- a temporary number (the piece's own, or shaped like one) is not the serial the piece needs
  if v_serial is not null and (upper(v_serial) ~ '^T-\d{6}$' or upper(v_serial) = upper(btrim(coalesce(o.temp_serial, '')))) then
    raise exception 'serial needed';
  end if;
  if o.serial_pending then
    if v_serial is null then raise exception 'serial needed'; end if;
    if exists (select 1 from ops_pieces x where x.piece_id <> p_piece and ops_brand_key(x.brand) = ops_brand_key(o.brand)
                 and upper(btrim(x.serial)) = upper(v_serial) and x.state not in ('sold', 'not_received')) then
      raise exception 'serial already on file';
    end if;
    begin
      update ops_pieces set serial = v_serial, serial_pending = false, updated_at = now() where piece_id = p_piece;
    exception when unique_violation then raise exception 'serial already on file';
    end;
    insert into ops_piece_changes(piece_id, field, old_value, new_value, source, actor) values (p_piece, 'serial', o.serial, v_serial, p_source, p_actor);
  elsif v_serial is not null and upper(v_serial) <> upper(btrim(o.serial)) then
    raise exception 'The piece already has serial %.', o.serial;
  end if;
  update ops_pieces set state = 'in_stock', state_since = now(), arrived_on = (now() at time zone 'Asia/Tashkent')::date, updated_at = now() where piece_id = p_piece;
  insert into ops_piece_events(piece_id, from_state, to_state, reason, ref_kind, ref_id, actor)
    values (p_piece, 'in_transit', 'in_stock', 'arrived', 'manual', p_ref_id, p_actor);
  return jsonb_build_object('piece_id', p_piece, 'serial', coalesce(v_serial, o.serial));
end $_$;


--
-- Name: ops_brand_key(text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.ops_brand_key(p text) RETURNS text
    LANGUAGE sql IMMUTABLE SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
  select case k
           when 'bvlgari' then 'bulgari'
           when 'gp' then 'girardperregaux'
           else k
         end
    from (select regexp_replace(lower(p), '[[:space:][:punct:]\u00a0\u00ab\u00b7\u00bb\u2010-\u2015\u2018-\u201f]',
                                '', 'g') k) x
$$;


--
-- Name: ops_edit_piece(uuid, jsonb, text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.ops_edit_piece(p_piece uuid, p jsonb, p_actor text) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $_$
declare o ops_pieces%rowtype; k text; m cat_models%rowtype; v text; n numeric; c int;
  n_serial text; n_barcode text; n_size text; n_price bigint; n_ship text; n_shipped date; n_arrived date;
  n_model text; n_variant text; n_article text;
  v_changed text[] := '{}';
begin
  if not ops_has_right(p_actor, 'edit_stock') then raise exception 'Your account cannot edit stock records.'; end if;
  select * into o from ops_pieces where piece_id = p_piece for update;
  if not found then raise exception 'The piece was not found.'; end if;
  if p is null or jsonb_typeof(p) <> 'object' then raise exception 'Nothing to change.'; end if;
  for k in select jsonb_object_keys(p) loop
    if k not in ('serial', 'barcode', 'size', 'price_uzs', 'shipment', 'shipped_on', 'arrived_on', 'variant_id', 'model_id') then
      raise exception 'Unknown field: %.', k;
    end if;
  end loop;
  if o.state = 'sold' and (p ? 'serial' or p ? 'price_uzs' or p ? 'model_id' or p ? 'shipment' or p ? 'shipped_on' or p ? 'arrived_on') then
    raise exception 'A sold piece: only barcode, size and colour can be corrected.';
  end if;

  if p ? 'arrived_on' and stk_piece_has_arrival_doc(p_piece) then
    raise exception 'The arrival date comes from the arrival document.';
  end if;

  n_serial := o.serial; n_barcode := o.barcode; n_size := o.size; n_price := o.price_uzs; n_ship := o.shipment;
  n_shipped := o.shipped_on; n_arrived := o.arrived_on; n_model := o.model_id; n_variant := o.variant_id; n_article := o.article;

  if p ? 'serial' then
    v := btrim(coalesce(p->>'serial', ''));
    if v = '' or upper(v) ~ '^T-\d{6}$' or upper(v) = upper(btrim(coalesce(o.temp_serial, ''))) then raise exception 'serial needed'; end if;
    if exists (select 1 from ops_pieces x where x.piece_id <> p_piece and ops_brand_key(x.brand) = ops_brand_key(o.brand)
                 and upper(btrim(x.serial)) = upper(v) and x.state not in ('sold', 'not_received')) then
      raise exception 'serial already on file';
    end if;
    n_serial := v;
  end if;
  foreach k in array array['barcode', 'size', 'shipment'] loop
    continue when not p ? k;
    if jsonb_typeof(p->k) not in ('string', 'number', 'null') then raise exception 'Invalid value for %.', k; end if;
    v := nullif(btrim(coalesce(p->>k, '')), '');
    if k = 'barcode' then n_barcode := v; elsif k = 'size' then n_size := v; else n_ship := v; end if;
  end loop;
  if p ? 'price_uzs' then
    case jsonb_typeof(p->'price_uzs')
      when 'null' then n_price := null;
      when 'number' then
        n := (p->'price_uzs')::text::numeric;
        if n < 0 or n <> trunc(n) or n >= 1e18 then raise exception 'The price must be a whole number of soums.'; end if;
        n_price := n::bigint;
      when 'string' then
        v := btrim(p->>'price_uzs');
        if v = '' then n_price := null;
        elsif v ~ '^\d{1,17}$' then n_price := v::bigint;
        else raise exception 'The price must be a whole number of soums.'; end if;
      else raise exception 'The price must be a whole number of soums.';
    end case;
  end if;
  if p ? 'shipped_on' then n_shipped := edt_parse_date(p->'shipped_on'); end if;
  if p ? 'arrived_on' then n_arrived := edt_parse_date(p->'arrived_on'); end if;

  if p ? 'model_id' then
    v := btrim(coalesce(p->>'model_id', ''));
    if v = '' then raise exception 'Choose the design.'; end if;
    select * into m from cat_models where model_id = v;
    if not found then raise exception 'That design was not found.'; end if;
    if ops_brand_key(m.brand) <> ops_brand_key(o.brand) then raise exception 'That design belongs to another brand.'; end if;
    n_model := m.model_id; n_article := m.article;
  end if;
  if p ? 'variant_id' then
    v := btrim(coalesce(p->>'variant_id', ''));
    if v = '' then raise exception 'Choose the colour.'; end if;
    if not exists (select 1 from cat_variants where variant_id = v and model_id = n_model) then
      raise exception 'That colour is not a colour of this design.';
    end if;
    n_variant := v;
  elsif n_model is distinct from o.model_id then
    select count(*), min(variant_id) into c, v from cat_variants where model_id = n_model;
    if c <> 1 then raise exception 'Choose the colour.'; end if;
    n_variant := v;
  end if;

  if n_serial is not distinct from o.serial and n_barcode is not distinct from o.barcode and n_size is not distinct from o.size
     and n_price is not distinct from o.price_uzs and n_ship is not distinct from o.shipment and n_shipped is not distinct from o.shipped_on
     and n_arrived is not distinct from o.arrived_on and n_variant is not distinct from o.variant_id and n_model is not distinct from o.model_id then
    raise exception 'Nothing to change.';
  end if;

  begin
    update ops_pieces set serial = n_serial, barcode = n_barcode, size = n_size, price_uzs = n_price, shipment = n_ship,
           shipped_on = n_shipped, arrived_on = n_arrived, variant_id = n_variant, model_id = n_model, article = n_article,
           serial_pending = o.serial_pending and n_serial is not distinct from o.serial,
           colibri_serial = case when n_serial is not distinct from o.serial or o.last_seen_run is null or o.serial_pending
                                   then o.colibri_serial
                                 when upper(btrim(n_serial)) = upper(btrim(coalesce(o.colibri_serial, o.serial))) then null
                                 else coalesce(o.colibri_serial, o.serial) end,
           updated_at = now()
     where piece_id = p_piece;
  exception when unique_violation then raise exception 'serial already on file';
  end;

  if n_serial is distinct from o.serial then
    v_changed := array_append(v_changed, 'serial'::text);
    insert into ops_piece_changes(piece_id, field, old_value, new_value, source, actor) values (p_piece, 'serial', o.serial, n_serial, 'manual', p_actor);
  end if;
  if n_barcode is distinct from o.barcode then
    v_changed := array_append(v_changed, 'barcode'::text);
    insert into ops_piece_changes(piece_id, field, old_value, new_value, source, actor) values (p_piece, 'barcode', o.barcode, n_barcode, 'manual', p_actor);
  end if;
  if n_size is distinct from o.size then
    v_changed := array_append(v_changed, 'size'::text);
    insert into ops_piece_changes(piece_id, field, old_value, new_value, source, actor) values (p_piece, 'size', o.size, n_size, 'manual', p_actor);
  end if;
  if n_price is distinct from o.price_uzs then
    v_changed := array_append(v_changed, 'price_uzs'::text);
    insert into ops_piece_changes(piece_id, field, old_value, new_value, source, actor) values (p_piece, 'price', o.price_uzs::text, n_price::text, 'manual', p_actor);
  end if;
  if n_ship is distinct from o.shipment then
    v_changed := array_append(v_changed, 'shipment'::text);
    insert into ops_piece_changes(piece_id, field, old_value, new_value, source, actor) values (p_piece, 'shipment', o.shipment, n_ship, 'manual', p_actor);
  end if;
  if n_shipped is distinct from o.shipped_on then
    v_changed := array_append(v_changed, 'shipped_on'::text);
    insert into ops_piece_changes(piece_id, field, old_value, new_value, source, actor) values (p_piece, 'shipped_on', o.shipped_on::text, n_shipped::text, 'manual', p_actor);
  end if;
  if n_arrived is distinct from o.arrived_on then
    v_changed := array_append(v_changed, 'arrived_on'::text);
    insert into ops_piece_changes(piece_id, field, old_value, new_value, source, actor) values (p_piece, 'arrived_on', o.arrived_on::text, n_arrived::text, 'manual', p_actor);
  end if;
  if n_variant is distinct from o.variant_id then
    v_changed := array_append(v_changed, 'variant_id'::text);
    insert into ops_piece_changes(piece_id, field, old_value, new_value, source, actor) values (p_piece, 'colour', o.variant_id, n_variant, 'manual', p_actor);
  end if;
  if n_model is distinct from o.model_id then
    v_changed := array_append(v_changed, 'model_id'::text);
    insert into ops_piece_changes(piece_id, field, old_value, new_value, source, actor) values (p_piece, 'design', o.model_id, n_model, 'manual', p_actor);
  end if;

  -- a row of an upload that waited for this serial lands now
  if n_serial is distinct from o.serial then perform stk_apply_pending(); end if;
  return jsonb_build_object('changed', to_jsonb(v_changed));
end $_$;


--
-- Name: ops_edit_state(uuid, text, text, text, text, date); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.ops_edit_state(p_piece uuid, p_state text, p_actor text, p_note text, p_client text DEFAULT NULL::text, p_until date DEFAULT NULL::date) RETURNS void
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
declare o record; v_note text := nullif(btrim(coalesce(p_note, '')), ''); v_hold boolean;
begin
  if not ops_has_right(p_actor, 'edit_stock') then raise exception 'Your account cannot edit stock records.'; end if;
  select * into o from ops_pieces where piece_id = p_piece for update;
  if not found then raise exception 'The piece was not found.'; end if;
  if p_state is null or p_state not in ('in_transit', 'in_stock', 'reserved', 'booked_out', 'damaged', 'not_received', 'sold') then
    raise exception 'Unknown status.';
  end if;
  if p_state = 'sold' then raise exception 'A sale is made at the till.'; end if;
  if o.state = 'sold' then raise exception 'A sold piece changes only through its ticket.'; end if;
  if o.state = p_state then raise exception 'The piece already has this status.'; end if;
  if v_note is null then raise exception 'Write why the status is changed.'; end if;
  -- a piece without its serial stays in transit or becomes not received: reserved, booked out and damaged all lead
  -- back to "in stock" through the ordinary buttons, which do not ask for a serial
  if o.serial_pending and p_state not in ('in_transit', 'not_received') then raise exception 'serial needed'; end if;

  v_hold := p_state in ('reserved', 'booked_out');
  begin
    update ops_pieces set state = p_state, state_since = now(),
           state_note = case when p_state = 'in_stock' then null else v_note end,
           hold_client_id = case when v_hold then nullif(btrim(coalesce(p_client, '')), '') end,
           hold_until = case when v_hold then p_until end,
           arrived_on = case when p_state = 'in_stock' and o.state in ('in_transit', 'not_received') and o.arrived_on is null
                             and not stk_piece_has_arrival_doc(p_piece)
                             then (now() at time zone 'Asia/Tashkent')::date else o.arrived_on end,
           updated_at = now()
     where piece_id = p_piece;
  exception when unique_violation then
    -- a Not received piece back to a live status while another live piece of the brand carries its serial
    raise exception 'Another piece already carries this serial.';
  end;
  insert into ops_piece_events(piece_id, from_state, to_state, reason, ref_kind, actor, note)
    values (p_piece, o.state, p_state, 'manual_correction', 'manual', p_actor, v_note);
  -- the status was set by a person: the questions about where the piece is are answered (serial reviews stay open)
  update ops_review set status = 'resolved', resolution = 'status_by_hand', resolved_by = p_actor, resolved_at = now(), note = v_note
   where piece_id = p_piece and status = 'open'
     and kind in ('missing_from_export', 'dropped_from_incoming', 'overdue_in_transit');
end $$;


--
-- Name: ops_has_right(text, text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.ops_has_right(p_actor text, p_right text) RETURNS boolean
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
  select coalesce((
    select case p_right when 'manage_stock' then u.can_manage_stock
                        when 'edit_stock' then u.can_manage_stock and u.can_edit_stock
                         when 'view_stock' then u.can_view_stock
                        when 'view_cost' then u.can_view_cost
                        when 'view_performance' then u.can_view_performance
                        when 'manage_catalogue' then u.can_view_catalogue and u.can_manage_catalogue
                        when 'manage_till' then u.can_manage_till   -- wave 4.2a: "Manage the till" (above 40% discount)
                        else false end
      from board_users u
     where u.name = p_actor and u.active
     limit 1), false);
$$;


--
-- Name: ops_initial_fill(text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.ops_initial_fill(p_actor text) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
declare v_run bigint; v_stock int; v_transit int;
begin
  if not ops_has_right(p_actor, 'manage_stock') then
    raise exception 'not allowed: % lacks manage stock', p_actor;
  end if;
  if exists (select 1 from ops_pieces) then raise exception 'initial fill already done'; end if;

  select max(id) into v_run from cat_import_runs;

  insert into ops_pieces(store_id, brand, serial, article, model_id, variant_id, size, state, last_seen_run, last_seen_at, price_uzs)
  select 1, m.brand, btrim(p.serial), m.article, m.model_id, p.variant_id, p.size, 'in_stock', p.import_run, now(), p.price_uzs
    from cat_pieces p
    join cat_variants v on v.variant_id = p.variant_id
    join cat_models   m on m.model_id   = v.model_id;
  get diagnostics v_stock = row_count;

  insert into ops_pieces(store_id, brand, serial, article, model_id, variant_id, size, state)
  select 1, m.brand, btrim(i.serial), coalesce(i.article, m.article), m.model_id, i.variant_id, i.size, 'in_transit'
    from cat_incoming i
    left join cat_variants v on v.variant_id = i.variant_id
    join cat_models m on m.model_id = coalesce(i.model_id, v.model_id)
   where not exists (select 1 from cat_pieces s where upper(btrim(s.serial)) = upper(btrim(i.serial)));
  get diagnostics v_transit = row_count;

  insert into ops_piece_events(piece_id, from_state, to_state, reason, ref_kind, ref_id, actor)
  select piece_id, null, state, 'initial_load', 'cat_run', v_run::text, p_actor from ops_pieces;

  return jsonb_build_object('in_stock', v_stock, 'in_transit', v_transit);
end $$;


--
-- Name: ops_link_crm_tickets(text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.ops_link_crm_tickets(p_actor text) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
declare n_linked int := 0; v_n int; v_pass int; n_changed int; v_changed jsonb; v_result jsonb;
begin
  if p_actor is null or btrim(p_actor) = '' then raise exception 'actor required'; end if;

  -- pass 1: article with colour suffix; pass 2: article alone (on what pass 1 left)
  for v_pass in 1..2 loop
    with crm as (
      select c.id, c.sold_at::date d, upper(btrim(c.article)) a, c.net_uzs amt,
             row_number() over (partition by c.sold_at::date, upper(btrim(c.article)), c.net_uzs order by c.id) rn
        from crm_transactions c
       where c.ticket_line_id is null and c.article is not null and c.net_uzs is not null
    ), lines as (
      select x.line_id, x.d, x.a, x.amt,
             row_number() over (partition by x.d, x.a, x.amt
                                order by x.store_id, x.ticket_no, x.line_no, x.line_id) rn
        from (select l.line_id, t.sold_at d, t.store_id, t.ticket_no, l.line_no,
                     upper(btrim(case when v_pass = 1 then l.article || ' ' || l.colour else l.article end)) a,
                     case l.kind when 'refund' then -l.net else l.net end amt
                from ops_ticket_lines l join ops_tickets t using (ticket_id)
               where t.source = 'colibri' and l.article is not null and l.net is not null
                 and (v_pass = 2 or l.colour is not null)
                 and not exists (select 1 from crm_transactions u where u.ticket_line_id = l.line_id)) x
    )
    update crm_transactions c set ticket_line_id = p.line_id
      from (select crm.id, lines.line_id from crm join lines using (d, a, amt, rn)) p
     where c.id = p.id;
    get diagnostics v_n = row_count;
    n_linked := n_linked + v_n;
  end loop;
  -- a ticket line just linked takes the number of its line in the copy (one purchase, one number)
  update ops_ticket_lines l set purchase_no = c.id
    from crm_transactions c
   where c.ticket_line_id = l.line_id and l.purchase_no <> c.id;

  -- client recompute for every Colibri ticket with linked lines (crm_transactions.client_id is not null)
  with u as (
    update ops_tickets t set client_id = k.client_id, updated_at = now()
      from (select l.ticket_id,
                   case when count(distinct c.client_id) = 1 then min(c.client_id) end client_id
              from crm_transactions c join ops_ticket_lines l on l.line_id = c.ticket_line_id
             group by l.ticket_id) k
     where t.ticket_id = k.ticket_id and t.source = 'colibri' and t.client_id is distinct from k.client_id
    returning t.ticket_no)
  select count(*), coalesce(jsonb_agg(ticket_no order by ticket_no), '[]'::jsonb) into n_changed, v_changed from u;

  -- the client figures read the tickets: recount every client after a load (only records whose figures change are written)
  perform crm_recompute_purchases(array(select client_id from crm_clients));

  v_result := jsonb_build_object(
    'linked', n_linked,
    'tickets_client_changed', n_changed,
    'tickets_client_changed_list', v_changed,
    'tickets_with_client', (select count(*) from ops_tickets where source = 'colibri' and client_id is not null),
    'tickets_mixed_clients', (
      select coalesce(jsonb_agg(ticket_no order by ticket_no), '[]'::jsonb)
        from (select t.ticket_no
                from crm_transactions c join ops_ticket_lines l on l.line_id = c.ticket_line_id
                join ops_tickets t using (ticket_id)
               where t.source = 'colibri'
               group by t.ticket_id, t.ticket_no having count(distinct c.client_id) > 1) m),
    'crm_unlinked_2023plus', (select count(*) from crm_transactions
                               where ticket_line_id is null and sold_at >= date '2023-01-01'),
    'lines_unlinked', (select count(*) from ops_ticket_lines l join ops_tickets t using (ticket_id)
                        where t.source = 'colibri'
                          and not exists (select 1 from crm_transactions c where c.ticket_line_id = l.line_id)));

  insert into ops_link_runs(actor, result) values (p_actor, v_result);
  return v_result;
end $$;


--
-- Name: ops_load_tickets(jsonb, text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.ops_load_tickets(p jsonb, p_actor text) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    SET statement_timeout TO '120s'
    AS $$
declare
  v_t jsonb; v_l jsonb; v_no text; v_tid uuid; v_status text; v_sold_at date;
  v_seller_raw text; v_seller text; v_new ops_ticket_lines; v_old ops_ticket_lines;
  v_same boolean; v_n int; v_model text; v_variant text; v_pieces uuid[]; v_line record;
  v_old_sold_at date; v_remap boolean; v_piece uuid;
  n_new int := 0; n_changed int := 0; n_same int := 0; n_lines int := 0; n_pay int := 0; n_sold int := 0;
  n_crm int := 0; n_remap int := 0;
  v_unmapped text[] := '{}'; v_mixed text[] := '{}'; v_changed text[] := '{}'; v_unmatched text[] := '{}';
  v_ambiguous text[] := '{}';
  v_match jsonb := '{}'; v_last_run date; v_golive date; v_refused text[] := '{}';
  v_till uuid; v_till_ok text[] := '{}'; v_till_diff text[] := '{}';
begin
  if p_actor is null or btrim(p_actor) = '' then raise exception 'actor required'; end if;
  v_last_run := (select (max(run_at) at time zone 'Asia/Tashkent')::date from cat_import_runs);
  v_golive := (select go_live_date from pos_settings where id = 1);

  for v_t in select value from jsonb_array_elements(coalesce(p->'tickets', '[]'::jsonb)) loop
    v_no := v_t->>'ticket_no';
    v_sold_at := (v_t->>'sold_at')::date;
    -- a till sale carries this receipt's number: the same sale. It is compared, and never written a second time
    select ticket_id into v_till from ops_tickets
     where store_id = 1 and source = 'delardi' and status = 'posted' and upper(colibri_no) = upper(btrim(v_no));
    if v_till is not null then
      if pos_check_colibri(v_till, v_t) then v_till_ok := v_till_ok || v_no; else v_till_diff := v_till_diff || v_no; end if;
      continue;
    end if;
    -- from the go-live date the Delardi sales tool owns the tickets: the Colibri export may not write them
    if v_golive is not null and v_sold_at >= v_golive then
      v_refused := v_refused || v_no;
      continue;
    end if;

    -- seller: the lowest line_no's seller when lines carry one, else the ticket's; mapped alias first, then a rep's name
    v_seller_raw := coalesce(
      (select x->>'seller_raw' from jsonb_array_elements(coalesce(v_t->'lines', '[]'::jsonb)) x
        order by (x->>'line_no')::int limit 1),
      v_t->>'seller_raw');
    v_seller := coalesce(
      (select a.source_name from crm_rep_aliases a where lower(btrim(a.alias)) = lower(btrim(v_seller_raw))
        order by a.alias limit 1),
      (select s.source_name from crm_sales_reps s where s.source_name = btrim(v_seller_raw)));
    if v_seller is null and v_seller_raw is not null and not (btrim(v_seller_raw) = any (v_unmapped)) then
      v_unmapped := v_unmapped || btrim(v_seller_raw);
    end if;
    if (select count(distinct lower(btrim(x->>'seller_raw')))
          from jsonb_array_elements(coalesce(v_t->'lines', '[]'::jsonb)) x) > 1 then
      v_mixed := v_mixed || v_no;
    end if;

    select ticket_id, status, sold_at into v_tid, v_status, v_old_sold_at
      from ops_tickets where store_id = 1 and source = 'colibri' and ticket_no = v_no;

    if v_tid is null then
      insert into ops_tickets(store_id, source, ticket_no, sold_at, seller, seller_raw, client_raw, note, source_file)
      values (1, 'colibri', v_no, v_sold_at, v_seller, v_seller_raw, v_t->>'client_raw', v_t->>'note', v_t->>'source_file')
      returning ticket_id, status into v_tid, v_status;
      n_new := n_new + 1;
      v_same := false;
    else
      -- same content? A sold line that the export now shows with another serial or kind, or no longer shows, is kept
      -- as is (below); once its conflict review has been raised (same note, open or resolved) it counts as same.
      v_same := (select (t.sold_at, t.seller_raw, t.client_raw, t.note)
                        is not distinct from (v_sold_at, v_seller_raw, v_t->>'client_raw', v_t->>'note')
                   from ops_tickets t where t.ticket_id = v_tid)
        and not exists (
              select 1 from ops_ticket_lines o
               where o.ticket_id = v_tid
                 and not exists (select 1 from jsonb_array_elements(coalesce(v_t->'lines', '[]'::jsonb)) x
                                  where (x->>'line_no')::int = o.line_no)
                 and not (o.piece_id is not null and exists (
                            select 1 from ops_review r
                             where r.piece_id = o.piece_id and r.kind = 'ticket_conflict'
                               and (r.status = 'open'
                                    or r.note = format('ticket %s line %s sold this piece but is missing from the sales '
                                                       'export', v_no, o.line_no)))))
        and not exists (
              select 1 from jsonb_array_elements(coalesce(v_t->'lines', '[]'::jsonb)) x
               cross join lateral jsonb_populate_record(null::ops_ticket_lines,
                            x || jsonb_build_object('extra', jsonb_build_object('sk', x->'sk', 'vip', x->'vip'))) n
               where not exists (
                       select 1 from ops_ticket_lines o
                        where o.ticket_id = v_tid and o.line_no = n.line_no
                          and ((o.kind, o.article, o.colour, o.item_name, o.size, o.qty, o.price_list, o.price_current,
                                o.discount_pct, o.discount_amt, o.net, o.brand_raw, o.serial_raw,
                                -- the line's own seller (extra.seller) is not from the export: left out here, kept below
                                case when jsonb_typeof(o.extra) = 'object' then o.extra - 'seller' else o.extra end)
                               is not distinct from
                               (n.kind, n.article, n.colour, n.item_name, n.size, n.qty, n.price_list, n.price_current,
                                n.discount_pct, n.discount_amt, n.net, n.brand_raw, n.serial_raw, n.extra)
                               or (o.piece_id is not null
                                   and (upper(btrim(o.serial_raw)) is distinct from upper(btrim(n.serial_raw))
                                        or o.kind is distinct from n.kind)
                                   and exists (
                                         select 1 from ops_review r
                                          where r.piece_id = o.piece_id and r.kind = 'ticket_conflict'
                                            and (r.status = 'open'
                                                 or r.note = format('ticket %s line %s sold this piece but the sales '
                                                                    'export now shows serial %s (%s)', v_no, o.line_no,
                                                                    coalesce(n.serial_raw, 'none'), n.kind)))))))
        and not exists (
              (select method, amount from ops_ticket_payments where ticket_id = v_tid
               except all
               select x.method, x.amount::numeric(14,0)
                 from jsonb_to_recordset(coalesce(v_t->'payments', '[]'::jsonb)) x(method text, amount numeric))
              union all
              (select x.method, x.amount::numeric(14,0)
                 from jsonb_to_recordset(coalesce(v_t->'payments', '[]'::jsonb)) x(method text, amount numeric)
               except all
               select method, amount from ops_ticket_payments where ticket_id = v_tid));

      if v_same then
        n_same := n_same + 1;
        -- refresh the mappings: seller, and each line's model/variant (same per-run cache as below)
        v_remap := false;
        update ops_tickets set seller = v_seller, updated_at = now()
         where ticket_id = v_tid and seller is distinct from v_seller;
        if found then v_remap := true; end if;
        for v_old in select o.* from ops_ticket_lines o where o.ticket_id = v_tid order by o.line_no loop
          v_model := null; v_variant := null;
          if v_old.article is not null then
            if v_match ? v_old.article then
              v_model := v_match->v_old.article->>0; v_variant := v_match->v_old.article->>1;
            else
              select m.model_id, m.variant_id into v_model, v_variant from cat_match_article(v_old.article) m;
              if v_model is null then v_variant := null; end if;
              v_match := v_match || jsonb_build_object(v_old.article, jsonb_build_array(v_model, v_variant));
            end if;
          end if;
          if (v_old.model_id, v_old.variant_id) is distinct from (v_model, v_variant) then
            update ops_ticket_lines set model_id = v_model, variant_id = v_variant where line_id = v_old.line_id;
            v_remap := true;
          end if;
        end loop;
        if v_remap then n_remap := n_remap + 1; end if;
      else
        n_changed := n_changed + 1;
        v_changed := v_changed || v_no;
        -- moved to an earlier date after it sold pieces: flag each piece (the date is still updated)
        if v_sold_at < v_old_sold_at then
          for v_piece in
            select distinct o.piece_id from ops_ticket_lines o where o.ticket_id = v_tid and o.piece_id is not null
          loop
            insert into ops_review(piece_id, kind, note)
            select v_piece, 'ticket_conflict',
                   format('ticket %s date moved from %s to %s after it sold this piece', v_no,
                          to_char(v_old_sold_at, 'YYYY-MM-DD'), to_char(v_sold_at, 'YYYY-MM-DD'))
             where not exists (select 1 from ops_review r
                                where r.piece_id = v_piece and r.kind = 'ticket_conflict' and r.status = 'open');
          end loop;
        end if;
        update ops_tickets
           set sold_at = v_sold_at, seller = v_seller, seller_raw = v_seller_raw, client_raw = v_t->>'client_raw',
               note = v_t->>'note', source_file = v_t->>'source_file', updated_at = now()
         where ticket_id = v_tid;

        -- stored lines that vanished from the payload: sold lines stay and are flagged, others go
        for v_old in
          select o.* from ops_ticket_lines o
           where o.ticket_id = v_tid
             and not exists (select 1 from jsonb_array_elements(coalesce(v_t->'lines', '[]'::jsonb)) x
                              where (x->>'line_no')::int = o.line_no)
        loop
          if v_old.piece_id is null then
            select count(*) into v_n from crm_transactions where ticket_line_id = v_old.line_id;
            n_crm := n_crm + v_n;
            delete from ops_ticket_lines where line_id = v_old.line_id;
          else
            insert into ops_review(piece_id, kind, note)
            select v_old.piece_id, 'ticket_conflict',
                   format('ticket %s line %s sold this piece but is missing from the sales export', v_no, v_old.line_no)
             where not exists (select 1 from ops_review r
                                where r.piece_id = v_old.piece_id and r.kind = 'ticket_conflict' and r.status = 'open');
          end if;
        end loop;

        delete from ops_ticket_payments where ticket_id = v_tid;
      end if;
    end if;

    if not v_same then
      -- lines: insert new, update changed in place, keep sold lines whose serial or kind would change
      for v_l in select value from jsonb_array_elements(coalesce(v_t->'lines', '[]'::jsonb)) loop
        v_new := jsonb_populate_record(null::ops_ticket_lines,
                   v_l || jsonb_build_object('extra', jsonb_build_object('sk', v_l->'sk', 'vip', v_l->'vip')));
        v_model := null; v_variant := null;
        if v_new.article is not null then
          if v_match ? v_new.article then
            v_model := v_match->v_new.article->>0; v_variant := v_match->v_new.article->>1;
          else
            select m.model_id, m.variant_id into v_model, v_variant from cat_match_article(v_new.article) m;
            if v_model is null then v_variant := null; end if;
            v_match := v_match || jsonb_build_object(v_new.article, jsonb_build_array(v_model, v_variant));
          end if;
        end if;

        select * into v_old from ops_ticket_lines where ticket_id = v_tid and line_no = v_new.line_no;
        if not found then
          insert into ops_ticket_lines(ticket_id, line_no, kind, article, colour, item_name, size, model_id, variant_id,
                                       serial_raw, brand_raw, qty, price_list, price_current, discount_pct, discount_amt,
                                       net, extra)
          values (v_tid, v_new.line_no, v_new.kind, v_new.article, v_new.colour, v_new.item_name, v_new.size, v_model,
                  v_variant, v_new.serial_raw, v_new.brand_raw, v_new.qty, v_new.price_list, v_new.price_current,
                  v_new.discount_pct, v_new.discount_amt, v_new.net, v_new.extra);
          n_lines := n_lines + 1;
        elsif (v_old.kind, v_old.article, v_old.colour, v_old.item_name, v_old.size, v_old.qty, v_old.price_list,
               v_old.price_current, v_old.discount_pct, v_old.discount_amt, v_old.net, v_old.brand_raw, v_old.serial_raw,
               case when jsonb_typeof(v_old.extra) = 'object' then v_old.extra - 'seller' else v_old.extra end)
              is distinct from
              (v_new.kind, v_new.article, v_new.colour, v_new.item_name, v_new.size, v_new.qty, v_new.price_list,
               v_new.price_current, v_new.discount_pct, v_new.discount_amt, v_new.net, v_new.brand_raw, v_new.serial_raw,
               v_new.extra) then
          if v_old.piece_id is not null
             and (upper(btrim(v_old.serial_raw)) is distinct from upper(btrim(v_new.serial_raw))
                  or v_old.kind is distinct from v_new.kind) then
            insert into ops_review(piece_id, kind, note)
            select v_old.piece_id, 'ticket_conflict',
                   format('ticket %s line %s sold this piece but the sales export now shows serial %s (%s)',
                          v_no, v_old.line_no, coalesce(v_new.serial_raw, 'none'), v_new.kind)
             where not exists (select 1 from ops_review r
                                where r.piece_id = v_old.piece_id and r.kind = 'ticket_conflict' and r.status = 'open');
          else
            update ops_ticket_lines
               set kind = v_new.kind, article = v_new.article, colour = v_new.colour, item_name = v_new.item_name,
                   size = v_new.size, model_id = v_model, variant_id = v_variant, serial_raw = v_new.serial_raw,
                   brand_raw = v_new.brand_raw, qty = v_new.qty, price_list = v_new.price_list,
                   price_current = v_new.price_current, discount_pct = v_new.discount_pct,
                   discount_amt = v_new.discount_amt, net = v_new.net,
                   extra = case when jsonb_typeof(v_old.extra) = 'object' and v_old.extra ? 'seller'
                                then v_new.extra || jsonb_build_object('seller', v_old.extra -> 'seller')
                                else v_new.extra end
             where line_id = v_old.line_id;
            n_lines := n_lines + 1;
          end if;
        end if;
      end loop;

      insert into ops_ticket_payments(ticket_id, method, amount, raw)
      select v_tid, x.method, x.amount, x.raw
        from jsonb_to_recordset(coalesce(v_t->'payments', '[]'::jsonb)) x(method text, amount numeric, raw text);
      get diagnostics v_n = row_count;
      n_pay := n_pay + v_n;
    end if;

    -- piece rule: sale lines with a serial and no piece, on posted tickets
    if v_status = 'posted' then
      for v_line in
        select l.line_id, l.brand_raw, l.serial_raw from ops_ticket_lines l
         where l.ticket_id = v_tid and l.kind = 'sale' and l.serial_raw is not null and btrim(l.serial_raw) <> ''
           and l.piece_id is null
         order by l.line_no
      loop
        select array_agg(o.piece_id) into v_pieces
          from ops_pieces o join cat_import_runs c on c.id = o.last_seen_run
         where o.store_id = 1
           and ops_brand_key(o.brand) = ops_brand_key(v_line.brand_raw)
           and upper(btrim(o.serial)) = upper(btrim(v_line.serial_raw))
           and o.state not in ('sold', 'not_received')
           and v_sold_at >= (c.run_at at time zone 'Asia/Tashkent')::date;
        if cardinality(v_pieces) = 1 then
          update ops_ticket_lines set piece_id = v_pieces[1] where line_id = v_line.line_id;
          perform ops_apply_ticket_line(v_line.line_id, p_actor);
          if exists (select 1 from ops_pieces where piece_id = v_pieces[1] and sold_line_id = v_line.line_id) then
            n_sold := n_sold + 1;
          end if;
        elsif cardinality(v_pieces) > 1 and not (v_no = any (v_ambiguous)) then
          v_ambiguous := v_ambiguous || v_no;
        end if;
      end loop;

      if v_sold_at >= v_last_run and not (v_no = any (v_unmatched)) and exists (
           select 1 from ops_ticket_lines l
            where l.ticket_id = v_tid and l.kind = 'sale' and l.serial_raw is not null and btrim(l.serial_raw) <> ''
              and l.piece_id is null) then
        v_unmatched := v_unmatched || v_no;
      end if;
    end if;
  end loop;

  -- the client figures read the tickets: recount every client after a load (only records whose figures change are written)
  perform crm_recompute_purchases(array(select client_id from crm_clients));

  return jsonb_build_object(
    'tickets_new', n_new, 'tickets_changed', n_changed, 'tickets_same', n_same,
    'lines', n_lines, 'payments', n_pay, 'pieces_sold', n_sold,
    'sellers_unmapped', to_jsonb(v_unmapped), 'mixed_sellers', to_jsonb(v_mixed), 'changed', to_jsonb(v_changed),
    'sales_unmatched', to_jsonb(v_unmatched),
    'crm_links_cleared', n_crm, 'remapped', n_remap, 'pieces_ambiguous', to_jsonb(v_ambiguous),
    'refused_after_go_live', to_jsonb(v_refused),
    'till_matched', to_jsonb(v_till_ok), 'till_differs', to_jsonb(v_till_diff));
end $$;


--
-- Name: ops_move_state(uuid, text, text, text, text, date, text, text, text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.ops_move_state(p_piece uuid, p_state text, p_actor text, p_note text, p_client text, p_until date, p_reason text, p_ref_kind text, p_ref_id text) RETURNS void
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
declare v_from text; v_reason text;
begin
  select state into v_from from ops_pieces where piece_id = p_piece for update;
  if not found then raise exception 'piece % not found', p_piece; end if;
  if not ((v_from = 'in_stock' and p_state in ('reserved', 'booked_out', 'damaged'))
       or (v_from in ('reserved', 'booked_out', 'damaged') and p_state = 'in_stock')
       or (v_from = 'in_transit' and p_state = 'not_received' and p_ref_kind = 'review')) then
    raise exception 'state % → % is not allowed', v_from, p_state;
  end if;
  v_reason := coalesce(p_reason, case
    when p_state = 'reserved'   then 'reserved'
    when p_state = 'booked_out' then 'booked_out'
    when p_state = 'damaged'    then 'damaged'
    when v_from  = 'reserved'   then 'released'
    when v_from  = 'booked_out' then 'returned_from_loan'
    when v_from  = 'damaged'    then 'repaired' end);
  update ops_pieces
     set state          = p_state,
         state_since    = now(),
         hold_client_id = case when p_state in ('reserved', 'booked_out') then p_client end,
         hold_until     = case when p_state in ('reserved', 'booked_out') then p_until end,
         state_note     = case when p_state = 'in_stock' then null else p_note end,
         updated_at     = now()
   where piece_id = p_piece;
  insert into ops_piece_events(piece_id, from_state, to_state, reason, ref_kind, ref_id, actor, note)
  values (p_piece, v_from, p_state, v_reason, p_ref_kind, p_ref_id, p_actor, p_note);
end $$;


--
-- Name: ops_piece_events_immutable(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.ops_piece_events_immutable() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path TO 'public', 'pg_temp'
    AS $$
begin
  raise exception 'ops_piece_events is append-only';
end $$;


--
-- Name: ops_resolve_review(bigint, text, text, text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.ops_resolve_review(p_review bigint, p_resolution text, p_actor text, p_note text DEFAULT NULL::text) RETURNS void
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
declare v_piece uuid; v_kind text; v_state text;
begin
  if not ops_has_right(p_actor, 'manage_stock') then
    raise exception 'not allowed: % lacks manage stock', p_actor;
  end if;
  select r.piece_id, r.kind into v_piece, v_kind from ops_review r
   where r.review_id = p_review and r.status = 'open' for update;
  if not found then raise exception 'review % is not open', p_review; end if;
  if p_resolution is null or p_resolution <> all (
       case when v_kind in ('overdue_in_transit', 'dropped_from_incoming')
            then array['still_in_transit', 'not_delivered']
            else array['sold', 'damaged', 'booked_out', 'still_in_stock'] end) then
    raise exception 'resolution % is not allowed for %', p_resolution, v_kind;
  end if;
  select state into v_state from ops_pieces where piece_id = v_piece for update;
  if p_resolution = 'sold' then
    if v_state <> 'sold' then raise exception 'state % → sold is not allowed', v_state; end if;
  elsif p_resolution in ('damaged', 'booked_out') and v_state <> p_resolution then
    perform ops_move_state(v_piece, p_resolution, p_actor, p_note, null, null,
                           'review_resolved', 'review', p_review::text);
  elsif p_resolution = 'not_delivered' and v_state <> 'not_received' then
    perform ops_move_state(v_piece, 'not_received', p_actor, p_note, null, null,
                           'review_resolved', 'review', p_review::text);
  end if;
  update ops_review
     set status = 'resolved', resolution = p_resolution, resolved_by = p_actor,
         resolved_at = now(), note = coalesce(p_note, note)
   where review_id = p_review;
end $$;


--
-- Name: ops_sales_compare(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.ops_sales_compare() RETURNS jsonb
    LANGUAGE sql STABLE
    SET search_path TO 'public', 'pg_temp'
    AS $$
  -- One answer of counts: the size of both readings, and how many differences of each kind
  -- ops_sales_compare_detail() lists. A kind with no difference is not named. Read-only.
  select jsonb_build_object(
    'copy_lines',      (select count(*) from crm_lines_copy),
    'next_lines',      (select count(*) from crm_lines_next),
    'next_from_tickets', (select count(*) from crm_lines_next where origin = 'ticket'),
    'next_history',    (select count(*) from crm_lines_next where origin = 'history'),
    'ticket_lines_counted', (select count(*) from ops_sale_lines where counts),
    'ticket_lines_no_client', (select count(*) from ops_sale_lines where counts and not has_client),
    'tickets_of_merged_clients', (select count(distinct ticket_id) from ops_sale_lines where client_merged),
    'clients_with_lines', (select count(*) from crm_client_totals_next),
    'differences', coalesce((select jsonb_object_agg(k, n order by k)
                               from (select what || '.' || field k, count(*) n
                                       from ops_sales_compare_detail() group by 1) d), '{}'::jsonb))
$$;


--
-- Name: ops_sales_compare_detail(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.ops_sales_compare_detail() RETURNS TABLE(what text, field text, id bigint, ticket_line_id uuid, client_id text, day date, brand text)
    LANGUAGE sql STABLE
    SET search_path TO 'public', 'pg_temp'
    AS $$
  -- Where the CRM's copy of the sales (crm_lines_copy, the view the screens read until slice 5.2b step 2) and the
  -- reading from the tickets (crm_lines_next, which the screens read now through crm_lines) differ.
  -- One row per difference: what it is about (line, client, day, brand), the field, and the ids to find it.
  -- No name and no amount is returned. Read-only. The counts of these rows are ops_sales_compare().
  with o as (select * from crm_lines_copy),
       n as (select * from crm_lines_next),
       j as (select o.id, n.ticket_line_id, n.client_id, n.origin,
                    o.client_id o_client, o.sold_at o_sold, n.sold_at n_sold, o.brand o_brand, n.brand n_brand,
                    o.qty o_qty, n.qty n_qty, o.gross_uzs o_gross, n.gross_uzs n_gross,
                    o.discount_pct o_disc, n.discount_pct n_disc, o.net_uzs o_net, n.net_uzs n_net,
                    o.advisor o_adv, n.advisor n_adv, o.cat_model_id o_model, n.cat_model_id n_model
               from o join n on n.id = o.id),
       -- what the screens show beside the sale's facts: the copy's stored value against the new reading's.
       -- The new reading gives the category in the CRM's words (crm_category_word), so the two compare as they are.
       shown as (select o.id, n.ticket_line_id, n.client_id,
                        lower(btrim(o.category)) o_cat, lower(btrim(n.category)) n_cat,
                        o.cat_variant_id o_var, n.cat_variant_id n_var,
                        o.cat_name_ru o_ru, n.cat_name_ru n_ru, o.cat_name_en o_en, n.cat_name_en n_en,
                        o.cat_thumb_url o_pic, n.cat_thumb_url n_pic,
                        (select lower(btrim(m.category)) from cat_models m where m.model_id = n.cat_model_id) broad
                   from o join n on n.id = o.id),
       -- what a ticket line holds beside what the copy holds (the copy's wording is shown until it is frozen)
       side as (select n.id, n.ticket_line_id, n.client_id, n.item, n.item_ticket, n.article, n.article_ticket
                  from n where n.origin = 'ticket'),
       od as (select sold_at, count(*) lines, sum(net_uzs) net, sum(qty) qty from o group by 1),
       nd as (select sold_at, count(*) lines, sum(net_uzs) net, sum(qty) qty from n group by 1),
       ob as (select coalesce(o.brand, '') brand, count(*) lines, sum(net_uzs) net from o group by 1),
       nb as (select coalesce(n.brand, '') brand, count(*) lines, sum(net_uzs) net from n group by 1)
  -- lines the two do not share
  select 'line', 'only_in_copy', o.id, o.ticket_line_id, o.client_id, null::date, null::text
    from o where not exists (select 1 from n where n.id = o.id)
  union all
  -- (a ticket line always has a number now, so "the copy lacks it" is: no line of the copy with that number)
  select 'line', 'only_in_tickets', n.id, n.ticket_line_id, n.client_id, null, null
    from n where n.origin = 'ticket' and not exists (select 1 from o where o.id = n.id)
  union all
  select 'line', 'copy_twice', n.id, n.ticket_line_id, n.client_id, null, null
    from n where n.ticket_line_id in (select x.ticket_line_id from n x where x.ticket_line_id is not null
                                       group by 1 having count(*) > 1)
  union all
  select 'line', 'unlinked', n.id, null, n.client_id, null, null from n where n.origin = 'unlinked'
  -- the sale's facts, line by line
  union all
  select 'line', f.field, j.id, j.ticket_line_id, j.client_id, null, null
    from j cross join lateral (values
           ('client',   j.o_client is distinct from j.client_id),
           ('date',     j.o_sold   is distinct from j.n_sold),
           ('brand',    j.o_brand  is distinct from j.n_brand),
           ('qty',      j.o_qty    is distinct from j.n_qty),
           ('gross',    j.o_gross  is distinct from j.n_gross),
           ('discount', coalesce(j.o_disc, 0) <> coalesce(j.n_disc, 0)),
           ('discount_empty_or_zero', j.o_disc is distinct from j.n_disc and coalesce(j.o_disc, 0) = coalesce(j.n_disc, 0)),
           ('net',      j.o_net    is distinct from j.n_net),
           ('seller',   nullif(btrim(j.o_adv), '') is distinct from nullif(btrim(j.n_adv), '')),
           ('model',    j.o_model  is distinct from j.n_model)) f(field, differs)
   where f.differs
  -- what the screens show: category (the Catalogue's type wins, owner's decision 18 Dec 2026, so a difference
  -- here is the wording the CRM will change to), colour, the two names and the picture
  union all
  select 'line', f.field, s.id, s.ticket_line_id, s.client_id, null, null
    from shown s cross join lateral (values
           -- category_broad: the copy holds the design's broad category (watch, jewellery, accessory), as the till
           -- writes it, where the new reading shows the type (ring, necklace ...). Expected: more detail, no fault.
           ('category', s.o_cat is distinct from s.n_cat and s.o_cat is distinct from s.broad),
           ('category_broad', s.o_cat is distinct from s.n_cat and s.o_cat is not distinct from s.broad),
           ('colour',   s.o_var is distinct from s.n_var),
           ('name_ru',  nullif(btrim(s.o_ru), '') is distinct from nullif(btrim(s.n_ru), '')),
           ('name_en',  nullif(btrim(s.o_en), '') is distinct from nullif(btrim(s.n_en), '')),
           ('picture',  nullif(btrim(s.o_pic), '') is distinct from nullif(btrim(s.n_pic), ''))) f(field, differs)
   where f.differs
  -- the wording the ticket holds beside the copy's
  union all
  select 'line', f.field, s.id, s.ticket_line_id, s.client_id, null, null
    from side s cross join lateral (values
           ('item',     nullif(btrim(s.item), '') is distinct from nullif(btrim(s.item_ticket), '')),
           ('article',  upper(btrim(s.article)) is distinct from upper(btrim(s.article_ticket)))) f(field, differs)
   where f.differs
  -- the six stored figures of a client record against a fresh count
  union all
  select 'client', f.field, null, null, c.client_id, null, null
    from crm_clients c join crm_client_totals_next t on t.client_id = c.client_id
    cross join lateral (values
           ('spend',        c.lifetime_spend_uzs is distinct from t.lifetime_spend_uzs),
           ('visits',       c.purchase_occasions is distinct from t.purchase_occasions),
           ('items',        c.items_bought       is distinct from t.items_bought),
           ('first',        c.first_purchase_at  is distinct from t.first_purchase_at),
           ('last',         c.last_purchase_at   is distinct from t.last_purchase_at),
           ('sellers_seen', coalesce(c.advisors_seen, 0) <> coalesce(t.advisors_seen, 0)),
           ('sellers_seen_empty_or_zero', c.advisors_seen is distinct from t.advisors_seen
                                          and coalesce(c.advisors_seen, 0) = coalesce(t.advisors_seen, 0))) f(field, differs)
   where f.differs
  union all
  select 'client', 'stored_without_lines', null, null, c.client_id, null, null
    from crm_clients c
   where c.record_state is distinct from 'merged'
     and (coalesce(c.lifetime_spend_uzs, 0) <> 0 or coalesce(c.purchase_occasions, 0) <> 0 or coalesce(c.items_bought, 0) <> 0
          or c.first_purchase_at is not null or c.last_purchase_at is not null or coalesce(c.advisors_seen, 0) <> 0)
     and not exists (select 1 from crm_client_totals_next t where t.client_id = c.client_id)
  -- day by day and brand by brand
  union all
  select 'day', f.field, null, null, null, coalesce(od.sold_at, nd.sold_at), null
    from od full join nd using (sold_at)
    cross join lateral (values ('lines', od.lines is distinct from nd.lines), ('net', od.net is distinct from nd.net),
                               ('qty', od.qty is distinct from nd.qty)) f(field, differs)
   where f.differs
  union all
  select 'brand', f.field, null, null, null, null, nullif(brand, '')
    from ob full join nb using (brand)
    cross join lateral (values ('lines', ob.lines is distinct from nb.lines), ('net', ob.net is distinct from nb.net)) f(field, differs)
   where f.differs
$$;


--
-- Name: ops_set_state(uuid, text, text, text, text, date); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.ops_set_state(p_piece uuid, p_state text, p_actor text, p_note text DEFAULT NULL::text, p_client text DEFAULT NULL::text, p_until date DEFAULT NULL::date) RETURNS void
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
begin
  if not ops_has_right(p_actor, 'manage_stock') then
    raise exception 'not allowed: % lacks manage stock', p_actor;
  end if;
  perform ops_move_state(p_piece, p_state, p_actor, p_note, p_client, p_until, null, 'manual', null);
end $$;


--
-- Name: ops_state_by_hand(uuid); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.ops_state_by_hand(p_piece uuid) RETURNS boolean
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
  select coalesce((select e.reason = 'manual_correction'
                     from ops_piece_events e
                    where e.piece_id = p_piece
                    order by e.at desc, e.event_id desc
                    limit 1), false);
$$;


--
-- Name: ops_sync_pieces(bigint); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.ops_sync_pieces(p_run bigint) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
declare v_arrived int := 0; v_transit int := 0; v_refreshed int := 0; v_raised int := 0; v_closed int := 0; n int;
  v_ours int := 0; v_diffs int := 0; v_completed int := 0; v_by_hand int := 0;
begin
  -- this load: stock first, then incoming serials that are not in stock
  create temp table ops_sync_load on commit drop as
  select distinct on (l.brand, l.k) l.*
    from (
      select m.brand, upper(btrim(p.serial)) k, btrim(p.serial) serial, m.article, m.model_id,
             p.variant_id, p.size, null::date shipped_on, 'in_stock' src, 1 pri, p.barcode, p.price_uzs
        from cat_pieces p
        join cat_variants v on v.variant_id = p.variant_id
        join cat_models   m on m.model_id   = v.model_id
      union all
      select m.brand, upper(btrim(i.serial)), btrim(i.serial), coalesce(i.article, m.article), m.model_id,
             i.variant_id, i.size, i.shipped_on, 'in_transit', 2, null::text, null::bigint
        from cat_incoming i
        left join cat_variants v on v.variant_id = i.variant_id
        join cat_models m on m.model_id = coalesce(i.model_id, v.model_id)
       where not exists (select 1 from cat_pieces s where upper(btrim(s.serial)) = upper(btrim(i.serial)))
    ) l
   order by l.brand, l.k, l.pri;

  -- a serial corrected by hand (ops_pieces.colibri_serial): the row Colibri lists under the old serial is the piece
  -- under its serial (and its brand as we spell it). Read so before any step, so the piece is seen, nothing is created
  -- and no review is raised; for a piece since sold or not received, the sync's rules for such a serial then apply
  -- to the corrected serial. A live piece comes before a sold one; a live piece that carries the old serial as its
  -- own keeps the row; when the load lists the piece's serial too, the aliased row is dropped
  create temp table ops_sync_alias on commit drop as
  select distinct on (ops_brand_key(o.brand), upper(btrim(o.colibri_serial)))
         ops_brand_key(o.brand) bk, upper(btrim(o.colibri_serial)) ck, btrim(o.serial) serial, upper(btrim(o.serial)) k, o.brand
    from ops_pieces o
   where o.colibri_serial is not null
     and not exists (select 1 from ops_pieces x
                      where x.state not in ('sold', 'not_received') and ops_brand_key(x.brand) = ops_brand_key(o.brand)
                        and upper(btrim(x.serial)) = upper(btrim(o.colibri_serial)))
   order by ops_brand_key(o.brand), upper(btrim(o.colibri_serial)), (o.state in ('sold', 'not_received')),
            o.state_since desc nulls last, o.piece_id;
  delete from ops_sync_load l
   using ops_sync_alias a
   where a.bk = ops_brand_key(l.brand) and a.ck = l.k
     and exists (select 1 from ops_sync_load x where ops_brand_key(x.brand) = a.bk and x.k = a.k);
  update ops_sync_load l set serial = a.serial, k = a.k, brand = a.brand
    from ops_sync_alias a
   where a.bk = ops_brand_key(l.brand) and a.ck = l.k;
  drop table ops_sync_alias;

  -- a piece set In transit by hand stays there when the load lists it in stock (it arrives through "Arrived", an upload
  -- or another hand change); counted as kept_by_hand
  v_by_hand := (select count(*) from ops_pieces o join ops_sync_load l on o.brand = l.brand and upper(btrim(o.serial)) = l.k
                 where o.state = 'in_transit' and l.src = 'in_stock' and ops_state_by_hand(o.piece_id));

  -- 1. in transit, now in stock → arrived
  with moved as (
    -- a piece that was on its way had no price yet: its first price comes with its arrival
    update ops_pieces o set state = 'in_stock', state_since = now(), updated_at = now(),
                            arrived_on = coalesce(o.arrived_on, (now() at time zone 'Asia/Tashkent')::date),
                            price_uzs = coalesce(o.price_uzs, l.price_uzs)
      from ops_sync_load l
     where o.state = 'in_transit' and l.src = 'in_stock'
       and o.brand = l.brand and upper(btrim(o.serial)) = l.k
       and not ops_state_by_hand(o.piece_id)
    returning o.piece_id, o.price_uzs, (select x.price_uzs is null from ops_pieces x where x.piece_id = o.piece_id) was_unpriced)
  , pr as (
    insert into ops_piece_changes(piece_id, field, old_value, new_value, source, actor)
    select piece_id, 'price', null, price_uzs::text, 'colibri_first_load', 'catalogue load' from moved where was_unpriced and price_uzs is not null
    returning piece_id)
  insert into ops_piece_events(piece_id, from_state, to_state, reason, ref_kind, ref_id, actor)
  select piece_id, 'in_transit', 'in_stock', 'arrived', 'cat_run', p_run::text, 'catalogue load' from moved;
  get diagnostics v_arrived = row_count;

  -- 1a. a serial Colibri has in stock that no piece of ours has ever carried, of the brand, colour and size of a piece
  --     the stock upload left in transit without its serial: that piece takes the serial and arrives (the oldest
  --     first), with its first price and barcode from the load, instead of step 4 creating a second piece. A serial
  --     that comes through the in-transit list completes the piece the same way but leaves it in transit
  create temp table ops_sync_complete on commit drop as
  with l as (
    select l.serial, l.price_uzs, l.barcode, l.src, ops_brand_key(l.brand) bk, l.variant_id, nullif(btrim(l.size), '') sz,
           row_number() over (partition by ops_brand_key(l.brand), l.variant_id, nullif(btrim(l.size), '') order by (l.src <> 'in_stock'), l.k) rn
      from ops_sync_load l
     where not exists (select 1 from ops_pieces x where upper(btrim(x.serial)) = l.k and ops_brand_key(x.brand) = ops_brand_key(l.brand))
  ), w as (
    select o.piece_id, o.serial old_serial, o.price_uzs old_price, ops_brand_key(o.brand) bk, o.variant_id, nullif(btrim(o.size), '') sz,
           row_number() over (partition by ops_brand_key(o.brand), o.variant_id, nullif(btrim(o.size), '') order by o.created_at, o.piece_id) rn
      from ops_pieces o
     where o.serial_pending and o.state = 'in_transit'
  )
  select w.piece_id, w.old_serial, w.old_price, l.serial, l.price_uzs, l.barcode, l.src,
         (l.src = 'in_stock' and not ops_state_by_hand(w.piece_id)) arrives,
         (l.src = 'in_stock' and ops_state_by_hand(w.piece_id)) kept
    from w join l on l.bk = w.bk and l.variant_id = w.variant_id and l.sz is not distinct from w.sz and l.rn = w.rn;
  update ops_pieces o set serial = c.serial, serial_pending = false,
         state = case when c.arrives then 'in_stock' else o.state end,
         state_since = case when c.arrives then now() else o.state_since end,
         arrived_on = case when c.arrives then coalesce(o.arrived_on, (now() at time zone 'Asia/Tashkent')::date) else o.arrived_on end,
         price_uzs = coalesce(o.price_uzs, c.price_uzs), barcode = coalesce(o.barcode, c.barcode), updated_at = now()
    from ops_sync_complete c
   where o.piece_id = c.piece_id;
  get diagnostics v_completed = row_count;
  insert into ops_piece_changes(piece_id, field, old_value, new_value, source, actor)
  select piece_id, 'serial', old_serial, serial, 'colibri_first_load', 'catalogue load' from ops_sync_complete
  union all
  select piece_id, 'price', null, price_uzs::text, 'colibri_first_load', 'catalogue load' from ops_sync_complete
   where old_price is null and price_uzs is not null;
  insert into ops_piece_events(piece_id, from_state, to_state, reason, ref_kind, ref_id, actor)
  select piece_id, 'in_transit', 'in_stock', 'arrived', 'cat_run', p_run::text, 'catalogue load' from ops_sync_complete where arrives;
  v_arrived := v_arrived + (select count(*) from ops_sync_complete where arrives);
  v_by_hand := v_by_hand + (select count(*) from ops_sync_complete where kept);
  drop table ops_sync_complete;

  -- 2. every live piece in this load is marked as seen. Nothing we hold is rewritten: the load only fills an
  --    empty barcode and an empty shipping date. What Colibri says differently waits in ops_colibri_diffs for a person.
  update ops_pieces o
     set shipped_on = coalesce(o.shipped_on, l.shipped_on), barcode = coalesce(o.barcode, l.barcode),
         last_seen_run = p_run, last_seen_at = now()
    from ops_sync_load l
   where o.state not in ('sold', 'not_received') and o.brand = l.brand and upper(btrim(o.serial)) = l.k;
  get diagnostics v_refreshed = row_count;

  create temp table ops_sync_cmp on commit drop as
  select o.piece_id, f.field, f.ours, f.colibri, f.data
    from ops_pieces o
    join ops_sync_load l on o.brand = l.brand and upper(btrim(o.serial)) = l.k
    cross join lateral (values
      ('price',   o.price_uzs::text,                l.price_uzs::text,              null::jsonb),
      ('size',    nullif(btrim(o.size), ''),        nullif(btrim(l.size), ''),      null::jsonb),
      ('barcode', nullif(btrim(o.barcode), ''),     nullif(btrim(l.barcode), ''),   null::jsonb),
      ('design',  o.variant_id,                     l.variant_id,
                  jsonb_build_object('article', l.article, 'model_id', l.model_id, 'variant_id', l.variant_id))
    ) f(field, ours, colibri, data)
   where o.state not in ('sold', 'not_received');
  -- an open line Colibri no longer backs (it agrees with us now, or says something else) is closed
  update ops_colibri_diffs d set status = 'superseded', decided_at = now()
    from ops_sync_cmp c
   where d.piece_id = c.piece_id and d.field = c.field and d.status = 'open'
     and (c.colibri is null or c.colibri is not distinct from c.ours or d.colibri is distinct from c.colibri);
  -- an open line still standing shows our value as it is today
  update ops_colibri_diffs d set ours = c.ours
    from ops_sync_cmp c
   where d.piece_id = c.piece_id and d.field = c.field and d.status = 'open' and d.ours is distinct from c.ours;
  -- a new line, unless this Colibri value was ever turned down ("keep ours") for this piece and field
  insert into ops_colibri_diffs(piece_id, field, ours, colibri, colibri_data, raised_run)
  select c.piece_id, c.field, c.ours, c.colibri, c.data, p_run
    from ops_sync_cmp c
   where c.colibri is not null and c.colibri is distinct from c.ours
     and not exists (select 1 from ops_colibri_diffs d where d.piece_id = c.piece_id and d.field = c.field and d.status = 'open')
     and not exists (select 1 from ops_colibri_diffs d
                      where d.piece_id = c.piece_id and d.field = c.field and d.status = 'kept' and d.colibri = c.colibri);
  get diagnostics v_diffs = row_count;
  drop table ops_sync_cmp;

  -- 3. auto-close reviews that no longer apply
  update ops_review r
     set status = 'auto_closed', resolved_at = now(), resolved_by = 'catalogue load'
    from ops_pieces o
   where r.piece_id = o.piece_id and r.status = 'open'
     and o.state not in ('sold', 'not_received')
     and ((r.kind in ('missing_from_export', 'dropped_from_incoming')
           and exists (select 1 from ops_sync_load l where l.brand = o.brand and l.k = upper(btrim(o.serial))))
       or (r.kind = 'overdue_in_transit' and o.state <> 'in_transit'));
  get diagnostics v_closed = row_count;

  -- 4. new pieces (no live piece with this brand + serial)
  -- a loaded serial whose piece the Delardi sales tool sold (and no live piece holds it): not created, not re-opened
  create temp table ops_sync_ours on commit drop as
  select distinct on (l.brand, l.k) l.brand, l.k, l.serial, o.piece_id, t.ticket_no
    from ops_sync_load l
    join ops_pieces o on o.state = 'sold' and o.brand = l.brand and upper(btrim(o.serial)) = l.k
    join ops_ticket_lines tl on tl.line_id = o.sold_line_id
    join ops_tickets t on t.ticket_id = tl.ticket_id and t.source = 'delardi'
   where not exists (select 1 from ops_pieces x
                      where x.state not in ('sold', 'not_received') and x.brand = l.brand and upper(btrim(x.serial)) = l.k)
   order by l.brand, l.k, o.state_since desc nulls last;
  v_ours := (select count(*) from ops_sync_ours);
  insert into ops_review(piece_id, kind, raised_run, note)
  select u.piece_id, 'ticket_conflict', p_run, format('serial %s is in the stock load but was sold on %s', u.serial, u.ticket_no)
    from ops_sync_ours u
   where not exists (select 1 from ops_review r where r.piece_id = u.piece_id and r.kind = 'ticket_conflict' and r.status = 'open');
  get diagnostics n = row_count;
  v_raised := v_raised + n;

  -- a serial of a piece set Not received by hand (no live piece carries it) is not created again and raises no review
  v_by_hand := v_by_hand + (select count(*) from ops_sync_load l
   where not exists (select 1 from ops_pieces o
                      where o.state not in ('sold', 'not_received') and o.brand = l.brand and upper(btrim(o.serial)) = l.k)
     and not exists (select 1 from ops_sync_ours u where u.brand = l.brand and u.k = l.k)
     and exists (select 1 from ops_pieces o
                  where o.state = 'not_received' and o.brand = l.brand and upper(btrim(o.serial)) = l.k
                    and ops_state_by_hand(o.piece_id)));
  create temp table ops_sync_new on commit drop as
  select l.* from ops_sync_load l
   where not exists (select 1 from ops_pieces o
                      where o.state not in ('sold', 'not_received') and o.brand = l.brand and upper(btrim(o.serial)) = l.k)
     and not exists (select 1 from ops_sync_ours u where u.brand = l.brand and u.k = l.k)
     and not exists (select 1 from ops_pieces o
                      where o.state = 'not_received' and o.brand = l.brand and upper(btrim(o.serial)) = l.k
                        and ops_state_by_hand(o.piece_id));
  v_raised := v_raised + (select count(*) from ops_sync_new l
                           where exists (select 1 from ops_pieces o where o.state in ('sold', 'not_received')
                                            and o.brand = l.brand and upper(btrim(o.serial)) = l.k));
  with ins as (
    insert into ops_pieces(store_id, brand, serial, article, model_id, variant_id, size, state, shipped_on,
                           last_seen_run, last_seen_at, barcode, price_uzs)
    select 1, brand, serial, article, model_id, variant_id, size, src, shipped_on, p_run, now(), barcode, price_uzs from ops_sync_new
    returning piece_id, state, brand, serial, price_uzs)
  , pr as (
    -- the first price of a new piece comes from Colibri; after that only our tools change it
    insert into ops_piece_changes(piece_id, field, old_value, new_value, source, actor)
    select piece_id, 'price', null, price_uzs::text, 'colibri_first_load', 'catalogue load' from ins where price_uzs is not null
    returning piece_id)
  , ev as (
    insert into ops_piece_events(piece_id, from_state, to_state, reason, ref_kind, ref_id, actor)
    select piece_id, null, state, case when state = 'in_stock' then 'arrived' else 'initial_load' end,
           'cat_run', p_run::text, 'catalogue load' from ins
    returning piece_id)
  insert into ops_review(piece_id, kind, raised_run, note)
  select i.piece_id, 'serial_reused', p_run, 'serial was sold or not received before'
    from ins i
   where exists (select 1 from ops_pieces o where o.state in ('sold', 'not_received') and o.brand = i.brand
                                              and upper(btrim(o.serial)) = upper(btrim(i.serial)));
  v_arrived := v_arrived + (select count(*) from ops_sync_new where src = 'in_stock');
  v_transit := (select count(*) from ops_sync_new where src = 'in_transit');

  -- 5. live pieces on the floor not in this load and held by no ticket line → review (once)
  insert into ops_review(piece_id, kind, raised_run)
  select o.piece_id, 'missing_from_export', p_run
    from ops_pieces o
   where o.state in ('in_stock', 'reserved', 'booked_out', 'damaged')
     and not (o.from_upload and o.last_seen_run is null)
     and not exists (select 1 from ops_sync_load l where l.brand = o.brand and l.k = upper(btrim(o.serial)))
     and not exists (select 1 from ops_ticket_lines t where t.piece_id = o.piece_id)
     and not exists (select 1 from ops_review r
                      where r.piece_id = o.piece_id and r.kind = 'missing_from_export' and r.status = 'open');
  get diagnostics n = row_count;
  v_raised := v_raised + n;

  -- 6. in transit but gone from the incoming list without arriving → review (once)
  insert into ops_review(piece_id, kind, raised_run)
  select o.piece_id, 'dropped_from_incoming', p_run
    from ops_pieces o
   where o.state = 'in_transit'
     and not (o.from_upload and o.last_seen_run is null)
     and not exists (select 1 from ops_sync_load l where l.brand = o.brand and l.k = upper(btrim(o.serial)))
     and not exists (select 1 from ops_review r
                      where r.piece_id = o.piece_id and r.kind = 'dropped_from_incoming' and r.status = 'open');
  get diagnostics n = row_count;
  v_raised := v_raised + n;

  -- 7. in transit > 60 days after shipment (or first sighting) → review; after "still coming", 60 days after the answer
  insert into ops_review(piece_id, kind, raised_run)
  select o.piece_id, 'overdue_in_transit', p_run
    from ops_pieces o
   where o.state = 'in_transit'
     and coalesce(o.shipped_on, o.first_seen_at::date) < current_date - 60
     and not (o.from_upload and o.last_seen_run is null)
     and not exists (select 1 from ops_review r
                      where r.piece_id = o.piece_id and r.kind in ('overdue_in_transit', 'dropped_from_incoming')
                        and (r.status = 'open' or r.resolved_at > now() - interval '60 days'));
  get diagnostics n = row_count;
  v_raised := v_raised + n;

  drop table ops_sync_load;
  drop table ops_sync_new;
  drop table ops_sync_ours;
  return jsonb_build_object('arrived', v_arrived, 'in_transit', v_transit, 'refreshed', v_refreshed,
                            'review_raised', v_raised, 'review_closed', v_closed,
                            'sold_by_us_in_load', v_ours, 'differences', v_diffs)
         || case when v_completed > 0 then jsonb_build_object('serial_completed', v_completed) else '{}'::jsonb end
         || case when v_by_hand > 0 then jsonb_build_object('kept_by_hand', v_by_hand) else '{}'::jsonb end;
end $$;


--
-- Name: perf_brands(date, date, smallint); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.perf_brands(p_from date, p_to date, p_store smallint DEFAULT 1) RETURNS jsonb
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
  with per as (
    -- the day after the last month of the period that has a ticket: last year is compared over the same months,
    -- as perf_year does. A period with no ticket at all is compared whole.
    select coalesce((select least(p_to, (date_trunc('month', max(sold_at)) + interval '1 month')::date) from ops_tickets
                      where store_id = p_store and status = 'posted' and source <> 'training' and sold_at >= p_from and sold_at < p_to), p_to) cmp_to
  ), ln as (
    -- every line of a retail ticket in the period (cur) or in the same period a year before (ly)
    -- the brand is the catalogue's when the line has a model (older tickets spell some brands differently), else as sold
    select w.which, lower(btrim(coalesce(nullif(btrim(cm.brand), ''), nullif(btrim(l.brand_raw), ''), '—'))) k,
           coalesce(nullif(btrim(cm.brand), ''), nullif(btrim(l.brand_raw), ''), '—') brand, t.ticket_id,
           (case l.kind when 'refund' then -1 else 1 end) sgn, l.net, coalesce(l.price_current, l.price_list, l.net) * coalesce(l.qty, 1) gross, coalesce(l.qty, 1) qty, l.kind
      from per cross join lateral (values ('cur', p_from, p_to), ('ly', (p_from - interval '1 year')::date, (per.cmp_to - interval '1 year')::date)) w(which, f, t2)
      cross join lateral perf_tickets(w.f, w.t2, p_store) t
      join ops_ticket_lines l on l.ticket_id = t.ticket_id
      left join cat_models cm on cm.model_id = l.model_id
     where t.basis = 'retail'
  ), s as (
    select k, max(brand) filter (where which = 'cur') brand_cur, max(brand) brand_any,
           coalesce(sum(sgn * net) filter (where which = 'cur'), 0) net, coalesce(sum(sgn * gross) filter (where which = 'cur'), 0) gross,
           coalesce(sum(sgn * qty) filter (where which = 'cur'), 0) units, count(distinct ticket_id) filter (where which = 'cur' and kind = 'sale') tickets,
           coalesce(sum(sgn * net) filter (where which = 'ly'), 0) ly_net, coalesce(sum(sgn * qty) filter (where which = 'ly'), 0) ly_units
      from ln group by k
  ), st as (
    -- on hand is what has arrived; pieces still on their way are counted beside it. A piece is valued as the stock
    -- screens value it: by its own variant and serial.
    select lower(btrim(o.brand)) k, max(o.brand) brand, count(*) filter (where o.state <> 'in_transit') units,
           count(*) filter (where o.state = 'in_transit') incoming,
           sum(o.price_uzs)
             filter (where o.state <> 'in_transit') value_uzs
      from ops_pieces o where o.store_id = p_store and o.state not in ('sold', 'not_received') group by 1
  ), ar as (
    select lower(btrim(a.brand)) k, max(a.brand) brand, sum(a.units) units, sum(a.rrp_usd) rrp_usd, sum(a.sold_units) sold_units, sum(a.left_units) left_units
      from perf_arrivals a where a.month >= p_from and a.month < p_to group by 1
  ), keys as (select k from s union select k from st union select k from ar),
  -- one spelling per brand on screen: the catalogue's, where the catalogue has the brand
  cb as (select lower(btrim(brand)) k, min(btrim(brand)) brand from cat_models where btrim(coalesce(brand, '')) <> '' group by 1),
  tot as (select coalesce(sum(net), 0) net from s)
  select jsonb_build_object(
    'from', p_from, 'to', p_to, 'through', ((select cmp_to from per) - interval '1 month')::date,
    'total', jsonb_build_object('net', (select net from tot), 'units', (select coalesce(sum(units), 0) from s), 'ly_net', (select coalesce(sum(ly_net), 0) from s),
               'stock_units', (select coalesce(sum(units), 0) from st), 'stock_value', (select coalesce(sum(value_uzs), 0) from st), 'incoming_units', (select coalesce(sum(incoming), 0) from st),
               'arr_units', (select coalesce(sum(units), 0) from ar), 'arr_rrp_usd', (select coalesce(sum(rrp_usd), 0) from ar)),
    'brands', coalesce((select jsonb_agg(jsonb_build_object(
        'brand', coalesce(cb.brand, s.brand_cur, s.brand_any, st.brand, ar.brand), 'net', coalesce(s.net, 0),
        'share', case when (select net from tot) > 0 then round(coalesce(s.net, 0) / (select net from tot), 4) end,
        'discount_pct', case when s.gross > 0 then round((s.gross - s.net) / s.gross, 4) end,
        'units', coalesce(s.units, 0), 'tickets', coalesce(s.tickets, 0), 'asp', case when s.units > 0 then round(s.net / s.units) end,
        'ly_net', coalesce(s.ly_net, 0), 'ly_units', coalesce(s.ly_units, 0),
        'stock_units', coalesce(st.units, 0), 'stock_value', st.value_uzs, 'incoming_units', coalesce(st.incoming, 0),
        'arr_units', ar.units, 'arr_rrp_usd', ar.rrp_usd, 'arr_sold_units', ar.sold_units, 'arr_left_units', ar.left_units)
        order by coalesce(s.net, 0) desc, coalesce(s.ly_net, 0) desc, coalesce(st.units, 0) desc, keys.k)
      from keys left join s on s.k = keys.k left join st on st.k = keys.k left join ar on ar.k = keys.k left join cb on cb.k = keys.k), '[]'::jsonb),
    -- arrivals by year, all brands together, for the chart
    'arrival_years', coalesce((select jsonb_agg(jsonb_build_object('year', y.year, 'units', y.units, 'rrp_usd', y.rrp_usd, 'sold_units', y.sold_units, 'left_units', y.left_units) order by y.year)
        from (select extract(year from month)::int as year, sum(units) units, sum(rrp_usd) rrp_usd, sum(sold_units) sold_units, sum(left_units) left_units from perf_arrivals group by 1) y), '[]'::jsonb),
    -- arrivals month by month through the year of the period, all brands together
    'arrival_months', (select jsonb_agg(jsonb_build_object('month', g.m, 'units', coalesce(a.units, 0), 'rrp_usd', coalesce(a.rrp_usd, 0), 'sold_units', coalesce(a.sold_units, 0), 'left_units', coalesce(a.left_units, 0)) order by g.m)
        from (select (date_trunc('year', p_from) + make_interval(months => i))::date m from generate_series(0, 11) i) g
        left join (select month, sum(units) units, sum(rrp_usd) rrp_usd, sum(sold_units) sold_units, sum(left_units) left_units from perf_arrivals group by month) a on a.month = g.m),
    -- what is on hand today, by the month it arrived, where the arrival date is known
    'on_hand_by_arrival', jsonb_build_object(
      'unknown', (select count(*) from ops_pieces o left join ops_receipts r on r.receipt_id = o.receipt_id
                   where o.store_id = p_store and o.state not in ('sold', 'not_received', 'in_transit') and r.arrival_date is null),
      'years', coalesce((select jsonb_agg(jsonb_build_object('year', z.y, 'units', z.n) order by z.y)
                 from (select extract(year from r.arrival_date)::int y, count(*) n from ops_pieces o join ops_receipts r on r.receipt_id = o.receipt_id
                        where o.store_id = p_store and o.state not in ('sold', 'not_received', 'in_transit') and r.arrival_date is not null group by 1) z), '[]'::jsonb)));
$$;


--
-- Name: perf_bridge(numeric, numeric, numeric, numeric, numeric, numeric, numeric, numeric); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.perf_bridge(p_t0 numeric, p_l0 numeric, p_net0 numeric, p_lnet0 numeric, p_t1 numeric, p_l1 numeric, p_net1 numeric, p_lnet1 numeric) RETURNS jsonb
    LANGUAGE plpgsql IMMUTABLE
    SET search_path TO 'public', 'pg_temp'
    AS $$
declare ab0 numeric; al0 numeric; ab1 numeric; al1 numeric; s0 numeric; s1 numeric; v_tickets numeric; v_mix numeric; v_size numeric;
begin
  if coalesce(p_t0, 0) <= 0 or p_net0 is null then return null; end if;
  if coalesce(p_t1, 0) <= 0 then
    return jsonb_build_object('from', p_net0, 'to', coalesce(p_net1, 0), 'tickets', coalesce(p_net1, 0) - p_net0, 'mix', 0, 'size', 0);
  end if;
  s0 := p_l0 / p_t0; s1 := p_l1 / p_t1;
  ab1 := case when p_t1 - p_l1 > 0 then (p_net1 - p_lnet1) / (p_t1 - p_l1) end;
  al1 := case when p_l1 > 0 then p_lnet1 / p_l1 end;
  ab0 := case when p_t0 - p_l0 > 0 then (p_net0 - p_lnet0) / (p_t0 - p_l0) end;
  al0 := case when p_l0 > 0 then p_lnet0 / p_l0 end;
  -- a layer the reference does not have takes the actual's average (and the other way round): its size part is then zero
  ab0 := coalesce(ab0, ab1, 0); al0 := coalesce(al0, al1, ab0);
  ab1 := coalesce(ab1, ab0);    al1 := coalesce(al1, al0);
  v_tickets := (p_t1 - p_t0) * (p_net0 / p_t0);
  v_mix := p_t1 * (s1 - s0) * (al0 - ab0);
  v_size := (p_net1 - p_net0) - v_tickets - v_mix;
  return jsonb_build_object('from', p_net0, 'to', p_net1, 'tickets', round(v_tickets), 'mix', round(v_mix), 'size', (p_net1 - p_net0) - round(v_tickets) - round(v_mix));
end $$;


--
-- Name: perf_delete_manager_card(bigint, text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.perf_delete_manager_card(p_card bigint, p_actor text) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
declare v_me uuid := perf_manager_gate(p_actor); c perf_manager_cards%rowtype; v_old jsonb;
begin
  select * into c from perf_manager_cards where card_id = p_card for update;
  if not found then raise exception 'That card was not found. Open the month again.'; end if;
  v_old := perf_manager_card_stored(p_card, p_actor);
  delete from perf_manager_cards where card_id = p_card;
  insert into perf_input_log(actor, what, ref, old, new)
    values (p_actor, 'manager_card_delete', c.month::text || ' ' || coalesce((select u.name from board_users u where u.id = c.person_id), ''), v_old, null);
  return perf_managers(p_actor, c.month);
end $$;


--
-- Name: perf_earlier_sellers(smallint); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.perf_earlier_sellers(p_store smallint DEFAULT 1) RETURNS jsonb
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
  select coalesce(jsonb_agg(jsonb_build_object('seller', s.seller, 'name', s.seller) order by lower(s.seller), s.seller), '[]'::jsonb)
    from (select distinct btrim(o.seller) as seller from ops_tickets o
           where o.store_id = p_store and o.status = 'posted' and o.source <> 'training'
             and o.sold_at >= ((now() at time zone 'Asia/Tashkent')::date - interval '24 months')::date
             and nullif(btrim(o.seller), '') is not null) s
   where not exists (select 1 from jsonb_array_elements(perf_sellers()) x where x->>'seller' = s.seller);
$$;


--
-- Name: perf_fx(smallint, date); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.perf_fx(p_store smallint, p_month date) RETURNS numeric
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
  select coalesce((select m.fx from perf_months m where m.store_id = p_store and m.month = date_trunc('month', p_month)::date), 12000);
$$;


--
-- Name: perf_incentive(date, smallint); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.perf_incentive(p_month date, p_store smallint DEFAULT 1) RETURNS jsonb
    LANGUAGE plpgsql STABLE SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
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


--
-- Name: perf_load_arrivals(jsonb, text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.perf_load_arrivals(p jsonb, p_actor text) RETURNS integer
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
declare n int;
begin
  if not ops_has_right(p_actor, 'view_performance') then raise exception 'Your account cannot open Performance.'; end if;
  -- a payload without rows gives null here, and null must not pass as "fine"
  if coalesce(jsonb_typeof(p->'rows'), '') <> 'array' or jsonb_array_length(p->'rows') = 0 then raise exception 'No arrival rows were sent.'; end if;
  delete from perf_arrivals where true;
  insert into perf_arrivals(month, brand, units, rrp_usd, sold_units, left_units, source)
  -- one line per month and brand, whatever the spelling of the brand in the rows
  select ((r->>'month') || '-01')::date, max(btrim(r->>'brand')), sum(coalesce((r->>'units')::int, 0)), sum(coalesce((r->>'rrp_usd')::numeric, 0)),
         sum(coalesce((r->>'sold_units')::int, 0)), sum(coalesce((r->>'left_units')::int, 0)), p->>'source'
    from jsonb_array_elements(p->'rows') r
   where btrim(coalesce(r->>'brand', '')) <> ''
   group by ((r->>'month') || '-01')::date, lower(btrim(r->>'brand'));
  get diagnostics n = row_count;
  insert into perf_input_log(actor, what, ref, new) values (p_actor, 'arrivals', p->>'source', jsonb_build_object('rows', n));
  return n;
end $$;


--
-- Name: perf_manager_card_json(bigint, text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.perf_manager_card_json(p_card bigint, p_actor text) RETURNS jsonb
    LANGUAGE plpgsql STABLE SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
declare
  c perf_manager_cards%rowtype; l perf_manager_lines%rowtype; s smallint;
  v_to date; v_dim int; v_from date; v_until date; v_days int;
  v_net numeric := 0; v_gross numeric := 0; v_plan numeric := 0; v_plan_net numeric := 0; v_counted jsonb := '[]'::jsonb;
  v_life jsonb := '[]'::jsonb; f record; v_p numeric;
  v_lines jsonb := '[]'::jsonb; v_line jsonb; v_sub numeric := 0; v_total numeric;
  v_att numeric; v_step jsonb; v_disc numeric; v_cnt numeric; v_share numeric; v_pay numeric; v_res text; d1 date; d2 date;
begin
  perform perf_manager_gate(p_actor);
  select * into c from perf_manager_cards where card_id = p_card;
  if not found then return null; end if;
  v_to := (c.month + interval '1 month')::date;
  v_dim := v_to - c.month;
  v_from := greatest(coalesce(c.start_date, c.month), c.month);
  v_until := least(coalesce(c.end_date, v_to - 1), v_to - 1);
  v_days := greatest(v_until - v_from + 1, 0);

  -- the month's retail tickets, read once per store of the card
  if exists (select 1 from perf_manager_lines x where x.card_id = c.card_id) then
    foreach s in array c.stores loop
      select coalesce(sum(t.net), 0) as net, coalesce(sum(t.gross), 0) as gross,
             coalesce(jsonb_agg(jsonb_build_object('c', t.client_id, 'k', t.lifecycle, 'd', t.sold_at))
                        filter (where t.lifecycle in ('new', 'recaptured') and t.client_id is not null), '[]'::jsonb) as life
        into f from perf_tickets(c.month, v_to, s) t where t.basis = 'retail';
      v_net := v_net + f.net; v_gross := v_gross + f.gross; v_life := v_life || f.life;
      select m.plan_uzs into v_p from perf_months m where m.store_id = s and m.month = c.month;
      if v_p > 0 then
        v_plan := v_plan + v_p; v_plan_net := v_plan_net + f.net; v_counted := v_counted || to_jsonb(s);
      end if;
    end loop;
  end if;

  for l in select * from perf_manager_lines x where x.card_id = c.card_id order by x.pos loop
    v_share := c.bonus * l.weight_pct / 100;
    v_line := jsonb_build_object('pos', l.pos, 'kind', l.kind, 'label', l.label, 'label_ru', l.label_ru, 'weight_pct', l.weight_pct,
                'config', l.config, 'share', round(v_share));
    v_pay := 0;
    if l.kind = 'store_target' then
      v_att := case when v_plan > 0 then v_plan_net / v_plan end;
      v_step := null;
      if v_att is not null then
        select jsonb_build_object('n', st.n, 'from_pct', (st.s->>'from_pct')::numeric, 'pays_pct', (st.s->>'pays_pct')::numeric) into v_step
          from jsonb_array_elements(l.config->'steps') with ordinality st(s, n)
         where (st.s->>'from_pct')::numeric / 100 <= v_att order by (st.s->>'from_pct')::numeric desc limit 1;
      end if;
      v_res := case when v_att is null then 'no_target' when v_step is null then 'not' else 'step' end;
      if v_step is not null then v_pay := v_share * (v_step->>'pays_pct')::numeric / 100; end if;
      v_line := v_line || jsonb_build_object('actual', case when v_plan > 0 then v_plan_net else v_net end, 'target', nullif(v_plan, 0),
                  'attainment', trunc(v_att, 4), 'result', v_res, 'step', v_step, 'stores_counted', v_counted);
    elsif l.kind = 'discount' then
      v_disc := case when v_gross > 0 then round((v_gross - v_net) / v_gross, 4) * 100 end;
      v_res := case when v_disc is null then 'no_data' when v_disc <= (l.config->>'max_pct')::numeric then 'met' else 'not' end;
      if v_res = 'met' then v_pay := v_share; end if;
      v_line := v_line || jsonb_build_object('actual', v_disc, 'target', (l.config->>'max_pct')::numeric, 'attainment', null, 'result', v_res);
    elsif l.kind in ('recaptured', 'new_clients') then
      d1 := greatest(coalesce((l.config->>'from')::date, c.month), c.month);
      d2 := least(coalesce((l.config->>'to')::date, v_to - 1), v_to - 1);
      select count(distinct e->>'c') into v_cnt from jsonb_array_elements(v_life) e
       where e->>'k' = case l.kind when 'recaptured' then 'recaptured' else 'new' end and (e->>'d')::date between d1 and d2;
      v_res := case when v_cnt >= (l.config->>'target')::numeric then 'met' else 'not' end;
      if v_res = 'met' then v_pay := v_share; end if;
      v_line := v_line || jsonb_build_object('actual', v_cnt, 'target', (l.config->>'target')::numeric,
                  'attainment', round(v_cnt / (l.config->>'target')::numeric, 4), 'result', v_res, 'from', d1, 'to', d2);
    else
      v_cnt := (l.config->>'actual_manual')::numeric;
      v_res := case when v_cnt is null then 'pending' when v_cnt >= (l.config->>'target')::numeric then 'met' else 'not' end;
      if v_res = 'met' then v_pay := v_share; end if;
      v_line := v_line || jsonb_build_object('actual', v_cnt, 'target', (l.config->>'target')::numeric,
                  'attainment', case when v_cnt is not null then round(v_cnt / (l.config->>'target')::numeric, 4) end, 'result', v_res);
    end if;
    v_pay := coalesce(round(v_pay), 0);
    v_sub := v_sub + v_pay;
    v_lines := v_lines || jsonb_build_array(v_line || jsonb_build_object('payout', v_pay));
  end loop;

  v_total := round(v_sub * v_days / v_dim);
  return jsonb_build_object('card_id', c.card_id, 'person_id', c.person_id,
    'name', (select u.name from board_users u where u.id = c.person_id),
    'month', c.month, 'currency', c.currency, 'start_date', c.start_date, 'end_date', c.end_date, 'stores', to_jsonb(c.stores),
    'note', c.note, 'bonus', c.bonus, 'updated_by', c.updated_by, 'updated_at', c.updated_at,
    'placeholder', jsonb_array_length(v_lines) = 0, 'lines', v_lines, 'subtotal', v_sub,
    'proration', jsonb_build_object('from', v_from, 'to', v_until, 'days', v_days, 'days_in_month', v_dim, 'factor', round(v_days::numeric / v_dim, 4)),
    'total', v_total, 'max_total', round(c.bonus * v_days / v_dim), 'paid', c.paid, 'difference', c.paid - v_total);
end $$;


--
-- Name: perf_manager_card_stored(bigint, text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.perf_manager_card_stored(p_card bigint, p_actor text) RETURNS jsonb
    LANGUAGE plpgsql STABLE SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
declare j jsonb;
begin
  perform perf_manager_gate(p_actor);
  select jsonb_build_object('card_id', c.card_id, 'person_id', c.person_id, 'month', c.month, 'currency', c.currency,
           'start_date', c.start_date, 'end_date', c.end_date, 'stores', to_jsonb(c.stores), 'note', c.note, 'bonus', c.bonus, 'paid', c.paid,
           'lines', coalesce((select jsonb_agg(jsonb_build_object('kind', l.kind, 'label', l.label, 'label_ru', l.label_ru,
                                                'weight_pct', l.weight_pct, 'config', l.config) order by l.pos)
                                from perf_manager_lines l where l.card_id = c.card_id), '[]'::jsonb))
    into j from perf_manager_cards c where c.card_id = p_card;
  return j;
end $$;


--
-- Name: perf_manager_date(jsonb, text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.perf_manager_date(v jsonb, p_what text) RETURNS date
    LANGUAGE plpgsql IMMUTABLE
    SET search_path TO 'public', 'pg_temp'
    AS $_$
begin
  if v is null or jsonb_typeof(v) = 'null' then return null; end if;
  if jsonb_typeof(v) <> 'string' or (v #>> '{}') !~ '^\d{4}-\d{2}-\d{2}$' then raise exception '% must be a date.', p_what; end if;
  begin
    return (v #>> '{}')::date;
  exception when others then
    raise exception '% must be a date.', p_what;
  end;
end $_$;


--
-- Name: perf_manager_gate(text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.perf_manager_gate(p_actor text) RETURNS uuid
    LANGUAGE plpgsql STABLE SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
declare v_id uuid;
begin
  select u.id into v_id from board_users u
   where u.name = p_actor and u.active and u.can_view_performance and u.can_view_manager_kpis;
  if v_id is null then raise exception 'This account does not have access to the managers'' KPIs.'; end if;
  return v_id;
end $$;


--
-- Name: perf_manager_num(jsonb, text, integer, numeric); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.perf_manager_num(v jsonb, p_what text, p_decimals integer DEFAULT 0, p_max numeric DEFAULT '1000000000000'::bigint) RETURNS numeric
    LANGUAGE plpgsql IMMUTABLE
    SET search_path TO 'public', 'pg_temp'
    AS $$
declare n numeric;
begin
  if v is null or jsonb_typeof(v) = 'null' then return null; end if;
  if jsonb_typeof(v) <> 'number' then raise exception '% must be a number.', p_what; end if;
  n := (v #>> '{}')::numeric;
  if n < 0 then raise exception '% cannot be below zero.', p_what; end if;
  if n > p_max then raise exception '% is too large.', p_what; end if;
  if n <> round(n, p_decimals) then
    if p_decimals = 0 then raise exception '% must be a whole number.', p_what; end if;
    raise exception '% can have at most % decimals.', p_what, p_decimals;
  end if;
  return n;
end $$;


--
-- Name: perf_managers(text, date); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.perf_managers(p_actor text, p_month date DEFAULT NULL::date) RETURNS jsonb
    LANGUAGE plpgsql STABLE SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
declare
  v_today date := (now() at time zone 'Asia/Tashkent')::date;
  v_this  date := date_trunc('month', (now() at time zone 'Asia/Tashkent'))::date;
  v_month date := coalesce(date_trunc('month', p_month)::date, v_this);
begin
  perform perf_manager_gate(p_actor);
  return jsonb_build_object('month', v_month, 'this_month', v_this, 'month_over', v_today >= (v_month + interval '1 month')::date,
    'people', coalesce((select jsonb_agg(jsonb_build_object('person_id', u.id, 'name', u.name) order by lower(u.name), u.id)
                          from board_users u where u.active), '[]'::jsonb),
    'stores', coalesce((select jsonb_agg(jsonb_build_object('store_id', s.store_id, 'name', s.name) order by s.store_id)
                          from ops_stores s where s.active), '[]'::jsonb),
    'cards', coalesce((select jsonb_agg(perf_manager_card_json(c.card_id, p_actor) order by lower(u.name), c.card_id)
                         from perf_manager_cards c join board_users u on u.id = c.person_id where c.month = v_month), '[]'::jsonb));
end $$;


--
-- Name: perf_mark_ticket(uuid, jsonb, text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.perf_mark_ticket(p_ticket uuid, p jsonb, p_actor text) RETURNS void
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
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


--
-- Name: perf_month(date, smallint); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.perf_month(p_month date, p_store smallint DEFAULT 1) RETURNS jsonb
    LANGUAGE plpgsql STABLE SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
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


--
-- Name: perf_my(text, date, uuid, smallint); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.perf_my(p_actor text, p_month date DEFAULT NULL::date, p_as uuid DEFAULT NULL::uuid, p_store smallint DEFAULT 1) RETURNS jsonb
    LANGUAGE plpgsql STABLE SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
declare
  me board_users%rowtype;
  v_today date := (now() at time zone 'Asia/Tashkent')::date;
  v_this  date := date_trunc('month', (now() at time zone 'Asia/Tashkent'))::date;
  v_month date; v_end date;
  v_people jsonb := perf_sellers();
  v_editor boolean; v_pid uuid; v_name text; v_key text; v_mine text;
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

  -- today's name on the tickets for this person, counted only when no other active person maps to the same name
  -- (two people sharing a sales-rep name must never read each other's months)
  select e->>'seller' into v_mine from jsonb_array_elements(v_people) e where (e->>'person_id')::uuid = v_pid
     and (select count(*) from jsonb_array_elements(v_people) o where o->>'seller' = e->>'seller') = 1;
  -- the name their row of this month carries; else today's
  v_key := coalesce(
    (select s.seller from perf_seller_months s where s.store_id = p_store and s.month = v_month and s.person_id = v_pid),
    v_mine);

  -- the months to choose from: a row of a split tied to them, a row saved the old way under their name, and always
  -- the current month. Read from the split's own table only: no pass over the tickets (a month with sales and no
  -- target has nothing to show).
  select coalesce(jsonb_agg(x.m order by x.m desc), '[]'::jsonb) into v_months from (
    select s.month as m from perf_seller_months s
     where s.store_id = p_store and (s.person_id = v_pid or (s.person_id is null and s.seller = v_mine))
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
     where x->>'seller' = v_key and ((x->>'person_id')::uuid = v_pid or (x->>'person_id' is null and v_key = v_mine)) limit 1;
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


--
-- Name: perf_period(date, date, smallint); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.perf_period(p_from date, p_to date, p_store smallint DEFAULT 1) RETURNS jsonb
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
  with t as (select * from perf_tickets(p_from, p_to, p_store)),
       r as (select * from t where basis = 'retail'),
       a as (
         select coalesce(sum(net), 0) net, coalesce(sum(gross), 0) gross, count(*) filter (where has_sale) tickets, coalesce(sum(units), 0) units,
                coalesce(sum(net / perf_fx(p_store, month)), 0) net_usd,
                count(*) filter (where has_sale and units >= 2) multi,
                count(*) filter (where large) large_tickets, coalesce(sum(net) filter (where large), 0) large_net,
                count(distinct client_id) filter (where has_sale and client_id is not null) clients
           from r)
  select jsonb_build_object(
    'net', a.net, 'gross', a.gross, 'net_usd', round(a.net_usd, 2),
    'discount_pct', case when a.gross > 0 then round((a.gross - a.net) / a.gross, 4) end,
    'tickets', a.tickets, 'units', a.units,
    'upt', case when a.tickets > 0 then round(a.units::numeric / a.tickets, 2) end,
    'atv', case when a.tickets > 0 then round(a.net / a.tickets) end,
    'asp', case when a.units > 0 then round(a.net / a.units) end,
    'multi_item_share', case when a.tickets > 0 then round(a.multi::numeric / a.tickets, 4) end,
    'large', jsonb_build_object('tickets', a.large_tickets, 'net', a.large_net),
    'base', jsonb_build_object('tickets', a.tickets - a.large_tickets, 'net', a.net - a.large_net,
              'avg', case when a.tickets - a.large_tickets > 0 then round((a.net - a.large_net) / (a.tickets - a.large_tickets)) end),
    'clients', a.clients,
    'lifecycle', (select jsonb_object_agg(k, jsonb_build_object('tickets', (select count(*) from r where r.lifecycle = k),
                           'net', (select coalesce(sum(r.net), 0) from r where r.lifecycle = k)))
                    from unnest(array['new', 'returning', 'recaptured', 'no_record']) k),
    'excluded', jsonb_build_object('tickets', (select count(*) from t where basis <> 'retail'), 'net', (select coalesce(sum(net), 0) from t where basis <> 'retail')))
    from a;
$$;


--
-- Name: perf_rule_add(jsonb, text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.perf_rule_add(p jsonb, p_actor text) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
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


--
-- Name: perf_rule_remove(text, bigint, text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.perf_rule_remove(p_kind text, p_id bigint, p_actor text) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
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


--
-- Name: perf_rules(text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.perf_rules(p_actor text) RETURNS jsonb
    LANGUAGE plpgsql STABLE SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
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


--
-- Name: perf_save_manager_card(jsonb, text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.perf_save_manager_card(p jsonb, p_actor text) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $_$
declare
  v_me uuid := perf_manager_gate(p_actor);
  v_month date; v_end date; v_person uuid; u board_users%rowtype; cur perf_manager_cards%rowtype; v_has boolean;
  v_card bigint; v_given bigint; v_currency text; v_start date; v_stop date; v_stores smallint[]; v_note text; v_paid numeric; v_bonus numeric;
  ln jsonb; cfg jsonb; v_kind text; v_label text; v_label_ru text; v_clean jsonb; v_pos int := 0; v_rows jsonb := '[]'::jsonb;
  b jsonb; v_prev numeric; v_from numeric; v_pays numeric; v_top numeric; v_steps jsonb; d1 date; d2 date;
  v_num numeric; v_weight numeric; v_sum numeric := 0; v_old jsonb; v_what text;
begin
  if p is null or jsonb_typeof(p) <> 'object' then raise exception 'The card must be an object.'; end if;
  v_month := perf_manager_date(p->'month', 'The month');
  if v_month is null then raise exception 'Say which month the card is for.'; end if;
  v_month := date_trunc('month', v_month)::date;
  v_end := (v_month + interval '1 month')::date - 1;
  if coalesce(p->>'person_id', '') !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then raise exception 'Choose the person the card is for.'; end if;
  v_person := (p->>'person_id')::uuid;
  select * into u from board_users where id = v_person;
  if not found then raise exception 'That person was not found.'; end if;

  if jsonb_typeof(p->'currency') not in ('string', 'null') or jsonb_typeof(p->'note') not in ('string', 'null') then raise exception 'The currency and the note must be text.'; end if;
  -- one save at a time per person and month, so two new cards sent together do not both pass the check below
  perform pg_advisory_xact_lock(hashtextextended('perf_manager_card ' || v_person::text || ' ' || v_month::text, 0));
  select * into cur from perf_manager_cards where person_id = v_person and month = v_month for update;
  v_has := found;
  v_given := perf_manager_num(p->'card_id', 'The card reference', 0, 9000000000000000);
  if v_given is not null then
    if not v_has or cur.card_id <> v_given then raise exception 'This card has changed since the page was opened. Open the month again.'; end if;
  else
    if v_has then raise exception 'This person already has a card for this month.'; end if;
    if not u.active then raise exception 'That person is switched off.'; end if;
  end if;

  v_currency := coalesce(nullif(btrim(coalesce(p->>'currency', '')), ''), 'USD');
  if length(v_currency) > 8 then raise exception 'The currency is too long.'; end if;
  v_start := perf_manager_date(p->'start_date', 'The first day counted');
  v_stop := perf_manager_date(p->'end_date', 'The last day counted');
  if v_start < v_month or v_start > v_end or v_stop < v_month or v_stop > v_end then raise exception 'The days counted must be inside the month.'; end if;
  if v_start > v_stop then raise exception 'The first day counted cannot be after the last.'; end if;
  if p->'stores' is null or jsonb_typeof(p->'stores') = 'null' then
    v_stores := '{1}';
  else
    if jsonb_typeof(p->'stores') <> 'array' or jsonb_array_length(p->'stores') = 0 or jsonb_array_length(p->'stores') > 20 then raise exception 'Choose at least one store.'; end if;
    select array_agg(distinct perf_manager_num(e, 'A store', 0, 32000)::smallint) into v_stores from jsonb_array_elements(p->'stores') e;
    if exists (select 1 from unnest(v_stores) x where x is null or not exists (select 1 from ops_stores s where s.store_id = x)) then raise exception 'That store was not found.'; end if;
  end if;
  v_note := nullif(btrim(coalesce(p->>'note', '')), '');
  if length(v_note) > 500 then raise exception 'The note can be at most 500 characters.'; end if;
  v_bonus := perf_manager_num(p->'bonus', 'The bonus');
  v_paid := perf_manager_num(p->'paid', 'The paid amount');

  if p->'lines' is null or jsonb_typeof(p->'lines') <> 'array' then raise exception 'The lines must be a list.'; end if;
  if jsonb_array_length(p->'lines') > 8 then raise exception 'A card can have at most 8 lines.'; end if;
  for ln in select * from jsonb_array_elements(p->'lines') loop
    v_pos := v_pos + 1;
    if jsonb_typeof(ln) <> 'object' then raise exception 'Line %: it must be an object.', v_pos; end if;
    v_kind := ln->>'kind';
    if v_kind is null or v_kind not in ('store_target', 'discount', 'recaptured', 'new_clients', 'manual') then raise exception 'Line %: choose a rule.', v_pos; end if;
    v_what := 'Line ' || v_pos || ': ';
    if jsonb_typeof(ln->'label') not in ('string', 'null') or jsonb_typeof(ln->'label_ru') not in ('string', 'null') then raise exception 'Line %: the name must be text.', v_pos; end if;
    v_label := nullif(btrim(coalesce(ln->>'label', '')), '');
    v_label_ru := nullif(btrim(coalesce(ln->>'label_ru', '')), '');
    if length(v_label) > 80 or length(v_label_ru) > 80 then raise exception 'Line %: the name can be at most 80 characters.', v_pos; end if;
    v_weight := perf_manager_num(ln->'weight_pct', v_what || 'the weight', 2, 100);
    if v_weight is null or v_weight = 0 then raise exception 'Line %: give the line a weight above 0%%.', v_pos; end if;
    v_sum := v_sum + v_weight;
    cfg := ln->'config';
    if cfg is null or jsonb_typeof(cfg) <> 'object' then raise exception 'Line %: its settings are missing.', v_pos; end if;

    if v_kind = 'store_target' then
      if jsonb_typeof(cfg->'steps') is distinct from 'array' or jsonb_array_length(cfg->'steps') = 0 then raise exception 'Line %: add at least one step.', v_pos; end if;
      if jsonb_array_length(cfg->'steps') > 3 then raise exception 'Line %: at most 3 steps.', v_pos; end if;
      v_prev := null; v_top := 0; v_steps := '[]'::jsonb;
      for b in select * from jsonb_array_elements(cfg->'steps') loop
        if jsonb_typeof(b) <> 'object' then raise exception 'Line %: a step must be an object.', v_pos; end if;
        v_from := perf_manager_num(b->'from_pct', v_what || 'a step''s % of the plan', 2, 1000);
        v_pays := perf_manager_num(b->'pays_pct', v_what || 'what a step pays', 2, 100);
        if v_from is null or v_from = 0 then raise exception 'Line %: each step starts above 0%% of the plan.', v_pos; end if;
        if v_pays is null or v_pays = 0 then raise exception 'Line %: each step pays above 0%% of the line.', v_pos; end if;
        if v_prev is not null and v_from <= v_prev then raise exception 'Line %: the steps must go up, each starting higher than the one before.', v_pos; end if;
        if v_pays < v_top then raise exception 'Line %: a step cannot pay less than the step under it.', v_pos; end if;
        v_prev := v_from; v_top := v_pays;
        v_steps := v_steps || jsonb_build_array(jsonb_build_object('from_pct', v_from, 'pays_pct', v_pays));
      end loop;
      v_clean := jsonb_build_object('steps', v_steps);
    elsif v_kind = 'discount' then
      v_num := perf_manager_num(cfg->'max_pct', v_what || 'the highest discount', 2, 100);
      if v_num is null then raise exception 'Line %: say the highest discount that still pays.', v_pos; end if;
      v_clean := jsonb_build_object('max_pct', v_num);
    else
      v_num := perf_manager_num(cfg->'target', v_what || 'the target', 0, 1000000);
      if v_num is null or v_num < 1 then raise exception 'Line %: the target must be 1 or more.', v_pos; end if;
      if v_kind = 'manual' then
        if v_label is null then raise exception 'Line %: give the manual KPI a name.', v_pos; end if;
        v_clean := jsonb_build_object('target', v_num, 'actual_manual', perf_manager_num(cfg->'actual_manual', v_what || 'the result typed', 0, 1000000));
      else
        d1 := perf_manager_date(cfg->'from', v_what || 'the first day');
        d2 := perf_manager_date(cfg->'to', v_what || 'the last day');
        if d1 < v_month or d1 > v_end or d2 < v_month or d2 > v_end then raise exception 'Line %: the dates must be inside the month.', v_pos; end if;
        if d1 > d2 then raise exception 'Line %: the first day cannot be after the last.', v_pos; end if;
        v_clean := jsonb_build_object('target', v_num, 'from', d1, 'to', d2);
      end if;
    end if;
    v_rows := v_rows || jsonb_build_array(jsonb_build_object('pos', v_pos, 'kind', v_kind, 'label', v_label, 'label_ru', v_label_ru,
                                                             'weight_pct', v_weight, 'config', v_clean));
  end loop;
  if v_pos > 0 then
    if v_sum <> 100 then raise exception 'The weights must add up to 100%%. Now they add up to %.', trim_scale(v_sum) || '%'; end if;
    if v_bonus is null then raise exception 'Type the bonus: the full amount if every KPI is met.'; end if;
  end if;

  if v_has then
    v_card := cur.card_id;
    v_old := perf_manager_card_stored(v_card, p_actor);
    update perf_manager_cards set currency = v_currency, start_date = v_start, end_date = v_stop, stores = v_stores, note = v_note,
           bonus = v_bonus, paid = v_paid, updated_by = p_actor, updated_at = now() where card_id = v_card;
    delete from perf_manager_lines where card_id = v_card;
  else
    insert into perf_manager_cards(person_id, month, currency, start_date, end_date, stores, note, bonus, paid, updated_by)
      values (v_person, v_month, v_currency, v_start, v_stop, v_stores, v_note, v_bonus, v_paid, p_actor) returning card_id into v_card;
  end if;
  insert into perf_manager_lines(card_id, pos, kind, label, label_ru, weight_pct, config)
    select v_card, (r->>'pos')::smallint, r->>'kind', r->>'label', r->>'label_ru', (r->>'weight_pct')::numeric, r->'config' from jsonb_array_elements(v_rows) r;
  insert into perf_input_log(actor, what, ref, old, new)
    values (p_actor, 'manager_card', v_month::text || ' ' || u.name, v_old, perf_manager_card_stored(v_card, p_actor));
  return perf_managers(p_actor, v_month);
end $_$;


--
-- Name: perf_save_month(jsonb, text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.perf_save_month(p jsonb, p_actor text) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $_$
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
end $_$;


--
-- Name: perf_save_payout(jsonb, text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.perf_save_payout(p jsonb, p_actor text) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $_$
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
end $_$;


--
-- Name: perf_sellers(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.perf_sellers() RETURNS jsonb
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
  select coalesce(jsonb_agg(jsonb_build_object('person_id', x.id, 'name', x.name, 'label', x.label, 'seller', x.seller) order by x.label, x.name, x.id), '[]'::jsonb)
    from (select u.id, u.name, btrim(u.crm_rep_label) as label,
                 (select min(r.source_name) from crm_sales_reps r where r.active and r.label = btrim(u.crm_rep_label)) as seller
            from board_users u
           where u.active and nullif(btrim(u.crm_rep_label), '') is not null) x
   where x.seller is not null;
$$;


--
-- Name: perf_span(smallint); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.perf_span(p_store smallint DEFAULT 1) RETURNS jsonb
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
  select jsonb_build_object('first', date_trunc('month', min(sold_at))::date, 'last', date_trunc('month', max(sold_at))::date)
    from ops_tickets where store_id = p_store and status = 'posted' and source <> 'training';
$$;


--
-- Name: perf_tickets(date, date, smallint); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.perf_tickets(p_from date, p_to date, p_store smallint DEFAULT 1) RETURNS TABLE(ticket_id uuid, ticket_no text, sold_at date, month date, source text, seller text, client_id text, client_raw text, note text, basis text, basis_by text, has_sale boolean, net numeric, gross numeric, units integer, large boolean, lifecycle text, days_since integer)
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
  with t as (
    select o.ticket_id, coalesce(o.display_no, o.ticket_no) ticket_no, o.sold_at, date_trunc('month', o.sold_at)::date as month, o.source,
           coalesce(nullif(btrim(k.seller), ''),
                    (select r.seller from perf_seller_rules r where o.note ilike '%' || r.pattern || '%' order by r.rule_id limit 1),
                    o.seller) as seller,
           coalesce(nullif(btrim(k.client_id), ''), o.client_id) as client_id,
           -- a corrected client is shown under its own name, not the name the ticket came with
           case when nullif(btrim(k.client_id), '') is null then o.client_raw
                else (select coalesce(nullif(btrim(c.name_confirmed), ''), nullif(btrim(c.name_colibri), ''), nullif(btrim(c.name_marketing), ''))
                        from crm_clients c where c.client_id = btrim(k.client_id)) end as client_raw, o.note,
           coalesce(k.basis,
                    (select r.basis from perf_basis_rules r
                      where (r.kind = 'client' and r.pattern = coalesce(nullif(btrim(k.client_id), ''), o.client_id))
                         or (r.kind = 'note' and o.note ilike '%' || r.pattern || '%')
                      order by (r.kind = 'client') desc, r.rule_id limit 1),
                    'retail') as basis,
           case when k.basis is not null then 'mark' else 'rule' end as basis_by
      from ops_tickets o
      left join perf_ticket_marks k on k.ticket_id = o.ticket_id
     where o.store_id = p_store and o.status = 'posted' and o.source <> 'training'
  ), s as (
    select t.*, coalesce(l.has_sale, false) as has_sale, coalesce(l.net, 0) as net, coalesce(l.gross, 0) as gross, coalesce(l.units, 0)::int as units
      from t
      left join lateral (
        select bool_or(x.kind = 'sale') as has_sale,
               sum(case when x.kind = 'refund' then -x.net else x.net end) as net,
               sum((case when x.kind = 'refund' then -1 else 1 end) * coalesce(x.price_current, x.price_list, x.net) * coalesce(x.qty, 1)) as gross,
               sum((case when x.kind = 'refund' then -1 else 1 end) * coalesce(x.qty, 1)) as units
          from ops_ticket_lines x where x.ticket_id = t.ticket_id) l on true
  ), h as (
    -- the client's previous retail purchase on an earlier day, over all time
    select s.*, (select max(p.sold_at) from s p where p.client_id = s.client_id and p.basis = 'retail' and p.has_sale and p.sold_at < s.sold_at) as prev_at
      from s
  )
  select h.ticket_id, h.ticket_no, h.sold_at, h.month, h.source, h.seller, h.client_id, h.client_raw, h.note, h.basis, h.basis_by, h.has_sale,
         h.net, h.gross, h.units,
         h.has_sale and h.net >= 10000 * perf_fx(p_store, h.month) as large,
         case when h.basis <> 'retail' or not h.has_sale then null
              when h.client_id is null then 'no_record'
              when h.prev_at is null then 'new'
              when h.sold_at - h.prev_at <= 250 then 'returning'
              else 'recaptured' end as lifecycle,
         (h.sold_at - h.prev_at)::int as days_since
    from h
   where h.sold_at >= p_from and h.sold_at < p_to;
$$;


--
-- Name: perf_usage(integer); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.perf_usage(p_days integer DEFAULT 30) RETURNS jsonb
    LANGUAGE plpgsql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
declare
  d int := least(greatest(coalesce(p_days, 30), 7), 365);
  now_t timestamptz := now();
  today date := (now() at time zone 'Asia/Tashkent')::date;
  tool_list text[] := array['crm','catalogue','sales','stock','board','perf'];
  doc jsonb;
begin
  with
  log as (
    select u.*, (u.at at time zone 'Asia/Tashkent')::date as day from usage_logins u
     where not u.is_test and u.at >= (today - d + 1)::timestamp at time zone 'Asia/Tashkent'),
  rights as (
    select b.name, b.active, t.tool,
      case t.tool
        when 'crm' then coalesce(b.can_view_crm, false)
        when 'catalogue' then coalesce(b.can_view_catalogue, false)
        when 'sales' then coalesce(b.can_view_sales, false) or coalesce(b.can_post_sales, false)
        when 'stock' then coalesce(b.can_view_stock, false) or coalesce(b.can_manage_stock, false)
        when 'board' then coalesce(b.can_view_board, false)
        when 'perf' then coalesce(b.can_view_performance, false) end as allowed
      from board_users b cross join unnest(tool_list) as t(tool)
     where b.name not ilike 'Claude%'),
  people as (
    select name, bool_or(active) active from (
      select name, active from board_users where active and name not ilike 'Claude%'
      union all select distinct who, false from log) x
    group by name),
  per_tool as (
    select p.name, t.tool,
      coalesce((select bool_and(r.allowed and r.active) from rights r where r.name = p.name and r.tool = t.tool), false) as allowed,
      (select count(*) from log l where l.who = p.name and l.tool = t.tool) as logins,
      (select count(distinct l.day) from log l where l.who = p.name and l.tool = t.tool) as days,
      (select max(u.at) from usage_logins u where u.who = p.name and u.tool = t.tool and not u.is_test) as last_at
      from people p cross join unnest(tool_list) as t(tool)),
  person as (
    select p.name, p.active,
      (select count(*) from log l where l.who = p.name and l.day > today - 7) as logins_7,
      (select count(*) from log l where l.who = p.name) as logins_n,
      (select count(distinct l.day) from log l where l.who = p.name and l.day > today - 7) as days_7,
      (select count(distinct l.day) from log l where l.who = p.name) as days_n,
      (select max(u.at) from usage_logins u where u.who = p.name and not u.is_test) as last_at,
      (select u.tool from usage_logins u where u.who = p.name and not u.is_test order by u.at desc limit 1) as last_tool,
      (select jsonb_object_agg(pt.tool, jsonb_build_object('allowed', pt.allowed, 'logins', pt.logins, 'days', pt.days, 'last_at', pt.last_at))
         from per_tool pt where pt.name = p.name) as tools
      from people p)
  select jsonb_build_object(
    'as_of', now_t, 'today', today, 'days', d,
    'since', (select min(at) from usage_logins where not is_test),
    'tools', tool_list,
    'people', coalesce((select jsonb_agg(to_jsonb(x) order by x.active desc, x.last_at desc nulls last, x.name) from person x), '[]'),
    'by_tool', (select jsonb_agg(jsonb_build_object(
        'tool', t.tool,
        'allowed', (select count(*) from rights r where r.tool = t.tool and r.allowed and r.active),
        'users', (select count(distinct l.who) from log l where l.tool = t.tool),
        'logins_7', (select count(*) from log l where l.tool = t.tool and l.day > today - 7),
        'logins', (select count(*) from log l where l.tool = t.tool),
        'last_at', (select max(u.at) from usage_logins u where u.tool = t.tool and not u.is_test)) order by t.ord)
      from unnest(tool_list) with ordinality as t(tool, ord)),
    'daily', (select jsonb_agg(jsonb_build_object('day', g.day,
        'logins', (select count(*) from log l where l.day = g.day),
        'people', (select count(distinct l.who) from log l where l.day = g.day)) order by g.day)
      from (select gs::date as day from generate_series((today - d + 1)::timestamp, today::timestamp, interval '1 day') gs) g),
    'recent', coalesce((select jsonb_agg(jsonb_build_object('at', x.at, 'who', x.who, 'tool', x.tool) order by x.at desc)
      from (select at, who, tool from usage_logins where not is_test order by at desc limit 40) x), '[]')
  ) into doc;
  return doc;
end $$;


--
-- Name: perf_year(integer, smallint); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.perf_year(p_year integer, p_store smallint DEFAULT 1) RETURNS jsonb
    LANGUAGE plpgsql STABLE SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
declare
  v_from date := make_date(p_year, 1, 1);
  v_last date;      -- the last month of the year that has a ticket
  v_to   date;      -- the day after the period compared
  cur jsonb; ly jsonb; v_months jsonb; v_plan_td numeric; v_plan_full numeric;
begin
  select date_trunc('month', max(sold_at))::date into v_last from ops_tickets
   where store_id = p_store and status = 'posted' and source <> 'training' and sold_at >= v_from and sold_at < v_from + interval '1 year';
  v_to := coalesce((v_last + interval '1 month')::date, (v_from + interval '1 year')::date);
  cur := perf_period(v_from, v_to, p_store);
  ly  := perf_period((v_from - interval '1 year')::date, (v_to - interval '1 year')::date, p_store);
  select jsonb_agg(jsonb_build_object('month', g.m, 'in_period', g.m < v_to,
           'net', (k.p->>'net')::numeric, 'tickets', (k.p->>'tickets')::int, 'units', (k.p->>'units')::int, 'atv', (k.p->>'atv')::numeric,
           'upt', (k.p->>'upt')::numeric, 'discount_pct', (k.p->>'discount_pct')::numeric,
           'large_net', (k.p->'large'->>'net')::numeric, 'large_tickets', (k.p->'large'->>'tickets')::int, 'base_net', (k.p->'base'->>'net')::numeric,
           'ly_net', (l.p->>'net')::numeric, 'ly_tickets', (l.p->>'tickets')::int, 'ly_atv', (l.p->>'atv')::numeric,
           'plan', pm.plan_uzs, 'visits', pm.visits,
           'conversion', case when pm.visits > 0 then round((k.p->>'tickets')::numeric / pm.visits, 4) end) order by g.m)
    into v_months
    from (select (v_from + make_interval(months => i))::date m from generate_series(0, 11) i) g
    cross join lateral (select perf_period(g.m, (g.m + interval '1 month')::date, p_store) p) k
    cross join lateral (select perf_period((g.m - interval '1 year')::date, (g.m - interval '11 months')::date, p_store) p) l
    left join perf_months pm on pm.store_id = p_store and pm.month = g.m;
  select sum(plan_uzs) filter (where month < v_to), sum(plan_uzs) into v_plan_td, v_plan_full
    from perf_months where store_id = p_store and month >= v_from and month < v_from + interval '1 year';
  return jsonb_build_object(
    'year', p_year, 'store_id', p_store, 'through', (v_to - interval '1 month')::date, 'complete', v_to = (v_from + interval '1 year')::date,
    'months', v_months, 'cur', cur, 'ly', ly,
    'ly_full', perf_period((v_from - interval '1 year')::date, v_from, p_store),
    'plan', jsonb_build_object('to_date', v_plan_td, 'full', v_plan_full,
              -- attainment only over the months that have a plan, so a year with two planned months is not judged on twelve
              'net_planned_months', (select sum((m->>'net')::numeric) from jsonb_array_elements(v_months) m where (m->>'plan') is not null and (m->>'in_period')::boolean),
              'attainment', case when v_plan_td > 0 then round((select sum((m->>'net')::numeric) from jsonb_array_elements(v_months) m
                                   where (m->>'plan') is not null and (m->>'in_period')::boolean) / v_plan_td, 4) end),
    'bridge', jsonb_build_object('ly',
      perf_bridge((ly->>'tickets')::numeric, (ly->'large'->>'tickets')::numeric, (ly->>'net')::numeric, (ly->'large'->>'net')::numeric,
                  (cur->>'tickets')::numeric, (cur->'large'->>'tickets')::numeric, (cur->>'net')::numeric, (cur->'large'->>'net')::numeric)));
end $$;


--
-- Name: pos_can_add_client(text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.pos_can_add_client(p_actor text) RETURNS boolean
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
  select exists (select 1 from board_users u where u.name = p_actor and u.active and u.can_view_crm and u.can_edit_crm)
$$;


--
-- Name: pos_cancel_draft(bigint, text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.pos_cancel_draft(p_draft bigint, p_actor text) RETURNS void
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
begin
  delete from pos_drafts where draft_id = p_draft;
  if not found then raise exception 'suspended sale % not found', p_draft; end if;
  insert into pos_settings_log(actor, field, new_value)
  values (coalesce(nullif(btrim(p_actor), ''), 'unknown'), 'draft_cancelled', p_draft::text);
end $$;


--
-- Name: pos_check_colibri(uuid, jsonb); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.pos_check_colibri(p_ticket uuid, p_colibri jsonb) RETURNS boolean
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
declare v_ours text[]; v_theirs text[]; v_net numeric; v_cnet numeric; v_note text[] := '{}';
begin
  select coalesce(array_agg(s order by s), '{}') into v_ours
    from (select upper(btrim(coalesce(o.serial, l.serial_raw))) s
            from ops_ticket_lines l left join ops_pieces o on o.piece_id = l.piece_id
           where l.ticket_id = p_ticket and l.kind = 'sale') x where s is not null and s <> '';
  select coalesce(array_agg(s order by s), '{}') into v_theirs
    from (select upper(btrim(x->>'serial_raw')) s from jsonb_array_elements(coalesce(p_colibri->'lines', '[]'::jsonb)) x
           where coalesce(x->>'kind', 'sale') = 'sale') y where s is not null and s <> '';
  select coalesce(sum(case kind when 'refund' then -net else net end), 0) into v_net from ops_ticket_lines where ticket_id = p_ticket;
  select coalesce(sum(case when x->>'kind' = 'refund' then -(x->>'net')::numeric else (x->>'net')::numeric end), 0) into v_cnet
    from jsonb_array_elements(coalesce(p_colibri->'lines', '[]'::jsonb)) x;
  if v_ours <> v_theirs then
    v_note := v_note || format('pieces: till %s, Colibri %s', coalesce(nullif(array_to_string(v_ours, ', '), ''), 'none'),
                               coalesce(nullif(array_to_string(v_theirs, ', '), ''), 'none'));
  end if;
  if v_net <> v_cnet then v_note := v_note || format('total: till %s, Colibri %s', pos_fmt_uzs(v_net), pos_fmt_uzs(v_cnet)); end if;
  update ops_tickets
     set colibri_check = case when cardinality(v_note) = 0 then 'matched' else 'differs' end,
         colibri_note = nullif(array_to_string(v_note, '; '), ''), colibri_seen_at = now()
   where ticket_id = p_ticket;
  return cardinality(v_note) = 0;
end $$;


--
-- Name: pos_clear_training(text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.pos_clear_training(p_actor text) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
declare v_t int; v_d int;
begin
  delete from ops_tickets where source = 'training';
  get diagnostics v_t = row_count;
  delete from pos_drafts where mode = 'training';
  get diagnostics v_d = row_count;
  insert into pos_settings_log(actor, field, new_value)
  values (coalesce(nullif(btrim(p_actor), ''), 'unknown'), 'training_cleared',
          format('tickets %s, drafts %s', v_t, v_d));
  return jsonb_build_object('tickets', v_t, 'drafts', v_d);
end $$;


--
-- Name: pos_drafts_list(text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.pos_drafts_list(p_mode text) RETURNS jsonb
    LANGUAGE plpgsql STABLE SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
begin
  if p_mode is null or p_mode not in ('training', 'live') then raise exception 'mode must be training or live'; end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object(
             'draft_id', d.draft_id, 'created_by', d.created_by, 'created_at', d.created_at,
             'client_id', d.client_id, 'walk_in', d.walk_in, 'discount_reason', d.discount_reason,
             'seller', (select r.label from crm_sales_reps r where r.source_name = d.seller),
             'lines', coalesce((
               select jsonb_agg(jsonb_build_object(
                        'piece_id', l.piece_id, 'serial', o.serial, 'brand', o.brand, 'model_name', m.model_name,
                        'price_uzs', o.price_uzs, 'discount_pct', trim_scale(l.discount_pct),
                        'net_uzs', case when l.price_uzs is not distinct from o.price_uzs then l.net_uzs end, 'image', m.image_key,
                        'seller', (select r.label from crm_sales_reps r where r.source_name = l.seller))
                      order by l.line_no)
                 from pos_draft_lines l
                 join ops_pieces o on o.piece_id = l.piece_id
                 left join cat_models m on m.model_id = o.model_id
                where l.draft_id = d.draft_id), '[]'::jsonb))
           order by d.created_at desc, d.draft_id desc)
      from pos_drafts d where d.mode = p_mode), '[]'::jsonb);
end $$;


--
-- Name: pos_drafts_view(text, boolean); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.pos_drafts_view(p_mode text, p_with_clients boolean) RETURNS jsonb
    LANGUAGE plpgsql STABLE SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
begin
  if p_mode is null or p_mode not in ('training', 'live') then raise exception 'mode must be training or live'; end if;
  return coalesce((
    select jsonb_agg(x.doc || jsonb_build_object(
             'pieces', jsonb_array_length(x.doc->'lines'),
             'total', (select coalesce(sum(coalesce((l->>'net_uzs')::numeric,
                                                    pos_line_net((l->>'price_uzs')::numeric, (l->>'discount_pct')::numeric, null))), 0)
                         from jsonb_array_elements(x.doc->'lines') l where l->>'price_uzs' is not null))
           order by x.created_at desc, x.draft_id desc)
      from (
        select d.draft_id, d.created_at, jsonb_build_object(
                 'draft_id', d.draft_id, 'created_by', d.created_by, 'created_at', d.created_at, 'updated_at', d.updated_at,
                 'client_id', d.client_id, 'walk_in', d.walk_in, 'discount_reason', d.discount_reason,
                 'has_new_client', d.new_client is not null,
                 'client_name', case when p_with_clients and d.client_id is not null
                                     then (select q.display_name from crm_queue q where q.client_id = d.client_id) end,
                 'new_client', case when p_with_clients then d.new_client end,
                 'seller', (select r.label from crm_sales_reps r where r.source_name = d.seller),
                 'lines', coalesce((
                   select jsonb_agg(jsonb_build_object(
                            'piece_id', l.piece_id, 'serial', o.serial, 'brand', o.brand, 'model_name', m.model_name,
                            'price_uzs', o.price_uzs, 'discount_pct', trim_scale(l.discount_pct),
                            'net_uzs', case when l.price_uzs is not distinct from o.price_uzs then l.net_uzs end, 'image', m.image_key,
                            'seller', (select r.label from crm_sales_reps r where r.source_name = l.seller))
                          order by l.line_no)
                     from pos_draft_lines l
                     join ops_pieces o on o.piece_id = l.piece_id
                     left join cat_models m on m.model_id = o.model_id
                    where l.draft_id = d.draft_id), '[]'::jsonb)) doc
          from pos_drafts d where d.mode = p_mode) x), '[]'::jsonb);
end $$;


--
-- Name: pos_fmt_uzs(numeric); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.pos_fmt_uzs(p numeric) RETURNS text
    LANGUAGE sql IMMUTABLE SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $_$
  select case when p is null then '' when p < 0 then '-' else '' end
      || regexp_replace(abs(round(p))::text, '(\d)(?=(\d{3})+$)', '\1 ', 'g')
$_$;


--
-- Name: pos_key_label(text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.pos_key_label(p text) RETURNS text
    LANGUAGE sql IMMUTABLE SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
  select case when nullif(btrim(p), '') is null then null
              else upper(left(replace(btrim(p), '_', ' '), 1)) || lower(substr(replace(btrim(p), '_', ' '), 2)) end
$$;


--
-- Name: pos_key_label_ru(text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.pos_key_label_ru(p text) RETURNS text
    LANGUAGE sql IMMUTABLE SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
  select case lower(btrim(coalesce(p, '')))
    when '' then null
    when 'ring' then 'Кольцо'
    when 'watch' then 'Часы'
    when 'necklace' then 'Колье'
    when 'earrings' then 'Серьги'
    when 'bracelet' then 'Браслет'
    when 'strap' then 'Ремешок'
    when 'clasp' then 'Застёжка'
    when 'bracelet_element' then 'Элемент браслета'
    when 'cufflinks' then 'Запонки'
    when 'pendant' then 'Подвеска'
    when 'brooch' then 'Брошь'
    when 'white_gold' then 'Белое золото'
    when 'rose_gold' then 'Розовое золото'
    when 'yellow_gold' then 'Жёлтое золото'
    when 'gold' then 'Золото'
    when 'steel' then 'Сталь'
    when 'rubber' then 'Каучук'
    when 'leather' then 'Кожа'
    when 'titanium' then 'Титан'
    when 'ceramic' then 'Керамика'
    when 'silver' then 'Серебро'
    when 'aluminium' then 'Алюминий'
    when 'carbon' then 'Карбон'
    when 'platinum' then 'Платина'
    else pos_key_label(p) end
$$;


--
-- Name: pos_line_net(numeric, numeric, numeric); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.pos_line_net(p_price numeric, p_disc numeric, p_net numeric) RETURNS numeric
    LANGUAGE plpgsql IMMUTABLE
    SET search_path TO 'public', 'pg_temp'
    AS $$
declare v numeric := p_price * (1 - p_disc / 100);
begin
  if p_net is null then return round(v); end if;
  if p_net <> trunc(p_net) or p_net <= 0 or p_net > p_price or abs(p_net - v) > p_price * 0.000001 + 1 then
    raise exception 'a line total does not match its price and discount';
  end if;
  return p_net;
end $$;


--
-- Name: pos_new_client_in(jsonb); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.pos_new_client_in(p jsonb) RETURNS jsonb
    LANGUAGE plpgsql IMMUTABLE
    SET search_path TO 'public', 'pg_temp'
    AS $$
declare v jsonb := '{}'::jsonb; k text; s text;
begin
  if p is null or jsonb_typeof(p) = 'null' then return null; end if;
  if jsonb_typeof(p) <> 'object' then raise exception 'The new client''s details are not readable. Fill in the form again.'; end if;
  foreach k in array array['name', 'phone', 'gender', 'dob', 'owner', 'how_met', 'note'] loop
    s := nullif(btrim(p->>k), '');
    if s is not null then
      if length(s) > 500 then raise exception 'The new client''s % is too long.', replace(k, '_', ' '); end if;
      v := v || jsonb_build_object(k, s);
    end if;
  end loop;
  if v->>'name' is null then raise exception 'Write the client''s name.'; end if;
  if coalesce(p->>'force', '') = 'true' then v := v || '{"force": true}'::jsonb; end if;
  return v;
end $$;


--
-- Name: pos_post_sale(jsonb, text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.pos_post_sale(p jsonb, p_actor text) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $_$
declare
  v_mode     text;
  v_main     text;
  v_cno      text := nullif(btrim(p->>'colibri_no'), '');
  v_other    text;
  v_dmode    text;
  v_notice   bigint;
  v_lines    jsonb := case when jsonb_typeof(p->'lines') = 'array' then p->'lines' else '[]'::jsonb end;
  v_pays     jsonb := case when jsonb_typeof(p->'payments') = 'array' then p->'payments' else '[]'::jsonb end;
  v_client   text := nullif(btrim(p->>'client_id'), '');
  v_walk     boolean := coalesce((p->>'walk_in')::boolean, false);
  v_draft    bigint := nullif(btrim(p->>'draft_id'), '')::bigint;
  v_seller   text;
  v_label    text;
  l          jsonb;
  pay        jsonb;
  v_src      text;
  v_line_src text[] := '{}';
  v_price    numeric;
  v_disc     numeric;
  v_net      numeric;
  v_total    numeric := 0;
  v_paid     numeric := 0;
  v_cash     numeric := 0;
  v_amount   numeric;
  v_ct       text;
  pc         record;
  v_held     bigint;
  v_tid      uuid;
  v_tno      text;
  v_line     uuid;
  v_txn      bigint;
  i          int;
  d          record;
  -- wave 4.2a
  v_reason   text := nullif(btrim(p->>'discount_reason'), '');
  v_max      numeric := 0;
  v_over     text;
  -- wave 4.2b
  v_new      jsonb := pos_new_client_in(case when jsonb_typeof(p->'new_client') = 'object' then p->'new_client' end);
  v_new_id   text;
  v_msg      text;
begin
  -- shape
  if jsonb_array_length(v_lines) = 0 then raise exception 'no lines'; end if;
  if exists (select 1 from jsonb_array_elements(v_lines) e where nullif(e->>'piece_id', '') is null) then
    raise exception 'no lines: a line has no piece';
  end if;
  if (select count(distinct (e->>'piece_id')::uuid) from jsonb_array_elements(v_lines) e) <> jsonb_array_length(v_lines) then
    raise exception 'piece listed twice';
  end if;
  -- wave 4.2b: exactly one of a client on file, Walk-in, or a new client (the held form)
  if (v_client is not null)::int + v_walk::int + (v_new is not null)::int <> 1 then
    raise exception 'choose a client or walk-in';
  end if;
  if v_client is not null and not exists (select 1 from crm_clients where client_id = v_client
                                                                       and record_state not in ('merged', 'deleted')) then
    raise exception 'choose a client or walk-in: client % not found', v_client;
  end if;
  -- wave 4.2b: a new client is a CRM record: only a person with the CRM edit right may make one (as in the CRM),
  -- in live and in training alike
  if v_new is not null and not pos_can_add_client(p_actor) then
    raise exception 'Your account cannot add clients. Choose a client on file, or Walk-in.';
  end if;

  -- sellers: label → source_name, current reps only
  v_label := nullif(btrim(p->>'seller'), '');
  if v_label is null then raise exception 'choose a seller'; end if;
  select min(source_name), count(*) into v_seller, i from crm_sales_reps where label = v_label and active;
  if i <> 1 then raise exception 'choose a seller: % is not a current sales rep', v_label; end if;
  for l in select e from jsonb_array_elements(v_lines) e loop
    v_label := nullif(btrim(l->>'seller'), '');
    if v_label is null then
      v_line_src := v_line_src || v_seller;
    else
      select min(source_name), count(*) into v_src, i from crm_sales_reps where label = v_label and active;
      if i <> 1 then raise exception 'choose a seller: % is not a current sales rep', v_label; end if;
      v_line_src := v_line_src || v_src;
    end if;
  end loop;

  -- prices and discounts
  for l in select e from jsonb_array_elements(v_lines) e loop
    v_disc := coalesce((l->>'discount_pct')::numeric, 0);
    if v_disc < 0 or v_disc > 100 then raise exception 'discount must be 0 to 100'; end if;
    -- the line and CRM columns are numeric(6,4): at most 99.9999, four decimals
    if v_disc >= 100 then raise exception 'discount must be 0 to 100, and below 100 (it cannot be stored)'; end if;
    if v_disc <> round(v_disc, 4) then raise exception 'discount must be 0 to 100 with at most 4 decimals'; end if;
    v_price := (l->>'price_uzs')::numeric;
    if v_price is null or v_price <= 0 then raise exception 'price must be positive'; end if;
    if v_price <> trunc(v_price) then raise exception 'price must be positive whole so''m'; end if;
    v_total := v_total + pos_line_net(v_price, v_disc, (l->>'net_uzs')::numeric);
    v_max := greatest(v_max, v_disc);
  end loop;
  -- wave 4.2a: a discount above 10% needs a reason (one per sale); above 40% only a person with the
  -- "Manage the till" right (the administrator) may post it, in live and in training alike
  if length(v_reason) > 500 then raise exception 'The discount reason is too long: at most 500 characters.'; end if;
  if v_max > 10 and v_reason is null then
    raise exception 'A discount above 10%% needs a reason. Write why on the sale.';
  end if;
  if v_max > 40 and not ops_has_right(p_actor, 'manage_till') then
    raise exception 'Only the administrator can post a discount above 40%%. Suspend the sale, or lower the discount.';
  end if;

  -- mode (held steady against a switch while posting); the screen says which mode it shows, and a till
  -- switched since the page last heard is refused, so a post is never real while the page says training
  select mode, cash_notice_uzs, main_ticket_no into v_mode, v_notice, v_main from pos_settings where id = 1 for share;
  -- the Colibri receipt number: needed while Colibri numbers are the main ones; one posted sale per number, and
  -- never the number of a receipt the register already holds from a Colibri export
  if length(v_cno) > 40 then raise exception 'Colibri receipt number is too long'; end if;
  if v_main = 'colibri' and v_cno is null then raise exception 'Colibri receipt number is needed'; end if;
  if v_mode = 'live' and v_cno is not null then
    perform pg_advisory_xact_lock(hashtext('pos_colibri_no:' || upper(v_cno)));
    select ticket_no into v_other from ops_tickets
     where store_id = 1 and source = 'delardi' and status = 'posted' and upper(colibri_no) = upper(v_cno);
    if found then raise exception 'Colibri receipt % is already on sale %', v_cno, v_other; end if;
    if exists (select 1 from ops_tickets where store_id = 1 and source = 'colibri' and upper(ticket_no) = upper(v_cno)) then
      raise exception 'Colibri receipt % is already in the register, loaded from Colibri', v_cno;
    end if;
  end if;
  if p ? 'expect_mode' and (p->>'expect_mode') is distinct from v_mode then
    raise exception 'the till was switched to % — reload', v_mode;
  end if;

  -- pieces: locked in piece_id order, then checked
  perform 1 from ops_pieces
   where piece_id in (select (e->>'piece_id')::uuid from jsonb_array_elements(v_lines) e)
   order by piece_id for update;
  -- the suspended sale being posted: locked after the pieces (as pos_suspend does), so a cancel or a
  -- re-suspend from another device waits for this post, and a draft gone or of the other mode is refused
  if v_draft is not null then
    select mode into v_dmode from pos_drafts where draft_id = v_draft for update;
    if not found then raise exception 'suspended sale % no longer exists', v_draft; end if;
    if v_dmode <> v_mode then raise exception 'suspended sale % belongs to the other mode', v_draft; end if;
  end if;
  for pc in select o.piece_id, o.serial, o.state, o.price_uzs cur_price, (e->>'price_uzs')::numeric line_price
              from jsonb_array_elements(v_lines) e
              left join ops_pieces o on o.piece_id = (e->>'piece_id')::uuid
             order by (e->>'piece_id')::uuid loop
    if pc.piece_id is null then raise exception 'piece not found'; end if;
    if pc.state <> 'in_stock' then raise exception 'piece % is not in stock', pc.serial; end if;
    -- wave 4.2a: the price is the piece's Inventory price (ops_pieces.price_uzs, what the till's search shows), read
    -- under the lock; a typed price, or one that changed since the piece was added, is refused
    if pc.cur_price is null then raise exception 'Piece % has no price in Inventory. It cannot be sold until it has one.', pc.serial; end if;
    if pc.line_price is distinct from pc.cur_price then
      raise exception 'The price of piece % is % so''m in Inventory. Remove the piece and add it again.', pc.serial, pos_fmt_uzs(pc.cur_price);
    end if;
    select min(draft_id) into v_held from pos_draft_lines
     where mode = v_mode and piece_id = pc.piece_id and draft_id is distinct from v_draft;
    if v_held is not null then raise exception 'piece % is in suspended sale %', pc.serial, v_held; end if;
  end loop;
  -- wave 4.2b: up to five suspended sales: another one waiting no longer blocks this post (its pieces still do, above)

  -- payments
  for pay in select e from jsonb_array_elements(v_pays) e loop
    v_amount := (pay->>'amount')::numeric;
    if coalesce(pay->>'method', '') not in ('cash', 'card', 'transfer') then
      raise exception 'payment method must be cash, card or transfer';
    end if;
    if pay->>'method' = 'card' and coalesce(pay->>'card_type', '') not in ('uzcard', 'humo', 'visa') then
      raise exception 'card payment needs a card type';
    end if;
    if v_amount is null or v_amount <= 0 or v_amount <> trunc(v_amount) then
      raise exception 'payment amount must be a positive whole sum';
    end if;
    v_paid := v_paid + v_amount;
    if pay->>'method' = 'cash' then v_cash := v_cash + v_amount; end if;
  end loop;
  if v_paid <> v_total then raise exception 'payments % do not match total %', v_paid, v_total; end if;

  -- wave 4.2b: the new client, with the CRM's own function and checks, after every check of the sale and before the
  -- ticket number is drawn (a refusal leaves no gap in the till's numbers). A record already on file is refused with
  -- the till's sentence. In training the record is made and undone at once (the refusals are the same; nothing stays).
  if v_new is not null then
    begin
      v_new_id := crm_client_add(v_new, p_actor);
      if v_mode <> 'live' then raise exception using errcode = 'DLTRN', message = 'training: undo the new client'; end if;
    exception
      when sqlstate 'DLTRN' then v_new_id := null;
      when sqlstate 'P0001' then
        get stacked diagnostics v_msg = message_text;
        if v_msg like 'Already on file: %' then
          raise exception '%', regexp_replace(v_msg, '\. Open that record, or say it is a different person\.$',
                                              '. Choose that client for this sale, or say it is a different person.');
        end if;
        raise exception '%', v_msg;
    end;
    if v_mode = 'live' then v_client := v_new_id; end if;
  end if;

  -- ticket
  v_tno := case when v_mode = 'live' then 'D-' || lpad(nextval('pos_ticket_no_seq')::text, 6, '0')
                else 'T-' || lpad(nextval('pos_training_no_seq')::text, 6, '0') end;
  insert into ops_tickets(store_id, source, ticket_no, sold_at, seller, client_id, walk_in, entered_by, fiscal_ref, status,
                          colibri_no, display_no, discount_reason, client_raw)
  values (1, case when v_mode = 'live' then 'delardi' else 'training' end, v_tno,
          (now() at time zone 'Asia/Tashkent')::date, v_seller, v_client,
          v_walk or (v_new is not null and v_mode <> 'live'),   -- wave 4.2b: a training new client is a Walk-in
          p_actor,
          nullif(btrim(p->>'fiscal_ref'), ''), 'posted',
          v_cno, case when v_main = 'colibri' then v_cno end,
          case when v_max > 10 then v_reason end,   -- wave 4.2a: kept only when a line is above 10%
          case when v_new is not null and v_mode <> 'live' then v_new->>'name' end)   -- wave 4.2b: its typed name only
  returning ticket_id into v_tid;
  -- wave 4.2b: the CRM record made for this sale says so, with the ticket (how a till-made client is told apart)
  if v_new_id is not null then
    insert into crm_events (client_id, actor, action, note)
    values (v_new_id, coalesce(nullif(btrim(p_actor), ''), 'unknown'), 'created_at_till',
            'Added at the till with ticket ' || case when v_main = 'colibri' then v_cno else v_tno end || '.');
  end if;

  -- lines, in the order given
  i := 0;
  for l in select e from jsonb_array_elements(v_lines) e loop
    i := i + 1;
    v_price := (l->>'price_uzs')::numeric;
    v_disc  := coalesce((l->>'discount_pct')::numeric, 0);
    v_net   := pos_line_net(v_price, v_disc, (l->>'net_uzs')::numeric);
    select o.piece_id, o.serial, o.brand, coalesce(o.article, m.article) article, o.size, o.model_id, o.variant_id,
           v.colour_code, m.model_name, m.category,
           o.price_uzs price_list
      into pc
      from ops_pieces o
      left join cat_models m on m.model_id = o.model_id
      left join cat_variants v on v.variant_id = o.variant_id
     where o.piece_id = (l->>'piece_id')::uuid;
    insert into ops_ticket_lines(ticket_id, line_no, kind, qty, article, colour, item_name, size, model_id, variant_id,
                                 serial_raw, brand_raw, price_list, price_current, discount_pct, discount_amt, net,
                                 extra, piece_id)
    values (v_tid, i, 'sale', 1, pc.article, pc.colour_code, pc.model_name, pc.size, pc.model_id, pc.variant_id,
            pc.serial, pc.brand, pc.price_list, v_price, v_disc, v_price - v_net, v_net,
            case when v_line_src[i] is distinct from v_seller then jsonb_build_object('seller', v_line_src[i]) end,
            case when v_mode = 'live' then pc.piece_id end)
    returning line_id into v_line;

    if v_mode = 'live' then
      perform ops_apply_ticket_line(v_line, p_actor);
      if not exists (select 1 from ops_pieces where piece_id = pc.piece_id and state = 'sold' and sold_line_id = v_line) then
        raise exception 'piece % could not be marked sold', pc.serial;
      end if;
      if v_client is not null then
        -- the copy's line takes the number of its ticket line (ops_ticket_lines.purchase_no)
        insert into crm_transactions(id, client_id, sold_at, brand, category, item, qty, gross_uzs, discount_pct, net_uzs,
                                     advisor, article, cat_model_id, cat_variant_id, ticket_line_id)
        values ((select purchase_no from ops_ticket_lines where line_id = v_line), v_client, (now() at time zone 'Asia/Tashkent')::date, pc.brand, pc.category, pc.model_name, 1,
                v_price, v_disc, v_net, v_line_src[i], pc.article, pc.model_id, pc.variant_id, v_line)
        returning id into v_txn;
        -- the insert trigger links by article; the till knows the exact model and variant, so they win
        if pc.model_id is not null then
          select * into d from cat_txn_display(pc.model_id, pc.variant_id, pc.model_name);
          update crm_transactions
             set cat_model_id = pc.model_id, cat_variant_id = coalesce(pc.variant_id, d.variant_id),
                 cat_name_ru = d.name_ru, cat_name_en = d.name_en, cat_thumb_url = d.thumb_url
           where id = v_txn;
        end if;
      end if;
    end if;
  end loop;

  -- payments: a Visa card is stored as method 'visa' (as Colibri does); the card type is kept either way
  for pay in select e from jsonb_array_elements(v_pays) e loop
    v_ct := case when pay->>'method' = 'card' then pay->>'card_type' end;
    insert into ops_ticket_payments(ticket_id, method, amount, raw, card_type)
    values (v_tid, case when v_ct = 'visa' then 'visa' else pay->>'method' end, (pay->>'amount')::numeric,
            case when v_ct = 'visa' then 'visa' else pay->>'method' end, v_ct);
  end loop;

  if v_mode = 'live' and v_client is not null then
    -- a prospect (e.g. added with "+ New" at the till) becomes a client with its first purchase,
    -- as crm_import_apply does for Colibri sales (which the till replaces after go-live)
    update crm_clients set record_type = 'client' where client_id = v_client and record_type = 'prospect';
    if found then
      insert into crm_events (client_id, actor, action, note)
      values (v_client, coalesce(nullif(btrim(p_actor), ''), 'unknown'), 'became_client',
              'First purchase at the till, ticket ' || v_tno || '.');
    end if;
    perform crm_recompute_purchases(array[v_client]);
  end if;

  update ops_tickets set receipt_text = pos_receipt_text(v_tid) where ticket_id = v_tid;
  -- wave 4.2a: a live sale with a line above 10% leaves ONE notice for the administrator in Access (sec_notices,
  -- kind 'discount'): who posted, the ticket, the highest discount, the reason, and the lines above 10%.
  -- Training sales never do.
  if v_mode = 'live' and v_max > 10 then
    select string_agg(coalesce(o.serial, '?') || ' ' || trim_scale(coalesce((e.x->>'discount_pct')::numeric, 0)) || '%', ', ' order by e.n)
      into v_over
      from jsonb_array_elements(v_lines) with ordinality e(x, n)
      left join ops_pieces o on o.piece_id = (e.x->>'piece_id')::uuid
     where coalesce((e.x->>'discount_pct')::numeric, 0) > 10;
    perform sec_notice('discount',
      format('Discount above 10%% by %s on ticket %s: highest %s%%. Reason: %s. Lines: %s.',
             coalesce(nullif(btrim(p_actor), ''), 'unknown'), case when v_main = 'colibri' then v_cno else v_tno end,
             trim_scale(v_max), v_reason, v_over),
      null, coalesce(nullif(btrim(p_actor), ''), 'unknown'));
  end if;
  if v_draft is not null then
    delete from pos_drafts where draft_id = v_draft and mode = v_mode;
    insert into pos_settings_log(actor, field, new_value)
    values (coalesce(nullif(btrim(p_actor), ''), 'unknown'), 'draft_posted', v_draft || ' → ' || v_tno);
  end if;

  return jsonb_build_object('ticket_id', v_tid, 'ticket_no', v_tno, 'display_no', case when v_main = 'colibri' then v_cno else v_tno end, 'colibri_no', v_cno, 'mode', v_mode, 'total', v_total,
                            'cash_notice', v_cash > v_notice, 'new_client_id', v_new_id);   -- wave 4.2b: new_client_id
end $_$;


--
-- Name: pos_receipt_text(uuid, text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.pos_receipt_text(p_ticket uuid, p_lang text DEFAULT 'en'::text) RETURNS text
    LANGUAGE plpgsql STABLE SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
declare t ops_tickets%rowtype; v text[] := '{}'; r record; v_total numeric; ru boolean := (p_lang = 'ru');
begin
  select * into t from ops_tickets where ticket_id = p_ticket;
  if not found then raise exception 'ticket % not found', p_ticket; end if;
  if t.source = 'training' then
    v := array_append(v, case when ru then 'УЧЕБНЫЙ ЧЕК — НЕ ПРОДАЖА' else 'TRAINING — NOT A SALE' end);
  end if;
  v := array_append(v, 'DELARDI'::text);
  v := array_append(v, coalesce((select case when ru then coalesce(nullif(btrim(shop_address_ru), ''), shop_address)
                                             else shop_address end from pos_settings where id = 1), ''));
  v := array_append(v, format(case when ru then 'Чек %s · %s' else 'Ticket %s · %s' end, coalesce(t.display_no, t.ticket_no),
                              to_char(t.loaded_at at time zone 'Asia/Tashkent', 'DD.MM.YYYY HH24:MI')));
  v := array_append(v, (case when ru then 'Продавец: ' else 'Seller: ' end)
                       || coalesce((select label from crm_sales_reps where source_name = t.seller), ''));
  v := array_append(v, (case when ru then 'Клиент: ' else 'Client: ' end)
                       || case when t.client_id is null then (case when ru then 'Без карты клиента' else 'Walk-in' end)
                               else coalesce((select display_name from crm_queue where client_id = t.client_id), t.client_id) end);
  for r in select l.*, m.retail_category,
                  (select string_agg(case when ru then pos_key_label_ru(k) else pos_key_label(k) end, ', ')
                     from unnest(m.metal_keys) k) metals
             from ops_ticket_lines l left join cat_models m on m.model_id = l.model_id
            where l.ticket_id = p_ticket order by l.line_no loop
    v := array_append(v, coalesce(nullif(concat_ws(' · ', r.brand_raw, r.item_name), ''), '—'));
    v := array_append(v, concat_ws(' · ', (case when ru then 'Арт. ' else 'Ref. ' end) || coalesce(nullif(btrim(r.article), ''), '—'),
                                   case when ru then pos_key_label_ru(r.retail_category) else pos_key_label(r.retail_category) end,
                                   nullif(r.metals, ''),
                                   (case when ru then 'Размер ' else 'Size ' end) || nullif(btrim(r.size), '')));
    if nullif(btrim(r.serial_raw), '') is not null then
      v := array_append(v, (case when ru then 'С/Н ' else 'S/N ' end) || btrim(r.serial_raw));
    end if;
    v := array_append(v, format('%s −%s%% = %s', pos_fmt_uzs(r.price_current), trim_scale(coalesce(r.discount_pct, 0)),
                     pos_fmt_uzs(r.net)));
  end loop;
  select coalesce(sum(net), 0) into v_total from ops_ticket_lines where ticket_id = p_ticket;
  v := array_append(v, (case when ru then 'Итого ' else 'Total ' end) || pos_fmt_uzs(v_total));
  for r in select * from ops_ticket_payments where ticket_id = p_ticket order by payment_id loop
    v := array_append(v, (case when r.method = 'cash' then (case when ru then 'Наличные' else 'Cash' end)
                    when r.method = 'transfer' then (case when ru then 'Перевод' else 'Transfer' end)
                    when r.card_type = 'uzcard' then 'Uzcard' when r.card_type = 'humo' then 'Humo'
                    when r.card_type = 'visa' or r.method = 'visa' then 'Visa' else initcap(r.method) end
               || ' ' || pos_fmt_uzs(r.amount)));
  end loop;
  return array_to_string(v, E'\n');
end $$;


--
-- Name: pos_rep_source(text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.pos_rep_source(p_label text) RETURNS text
    LANGUAGE plpgsql STABLE SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
declare v_src text; n int;
begin
  select min(source_name), count(*) into v_src, n from crm_sales_reps where label = btrim(p_label) and active;
  if n <> 1 then raise exception 'choose a seller: % is not a current sales rep', btrim(p_label); end if;
  return v_src;
end $$;


--
-- Name: pos_search_pieces(text, text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.pos_search_pieces(p_q text, p_mode text) RETURNS jsonb
    LANGUAGE plpgsql STABLE SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
declare
  v_q    text := btrim(coalesce(p_q, ''));
  v_mode text := coalesce(p_mode, (select mode from pos_settings where id = 1));
  v_ids  uuid[];
  v_words text[];
begin
  if v_q = '' then return '[]'::jsonb; end if;
  if v_mode not in ('training', 'live') then raise exception 'mode must be training or live'; end if;

  select array_agg(piece_id) into v_ids from ops_pieces where barcode = v_q;
  if v_ids is null then
    select array_agg(piece_id) into v_ids from ops_pieces
     where upper(regexp_replace(serial, '\s', '', 'g')) = upper(regexp_replace(v_q, '\s', '', 'g'));
  end if;
  if v_ids is null then
    -- each word with \ % _ escaped, so it matches literally; every word must be found in one of the fields
    select array_agg('%' || regexp_replace(w, '([\\%_])', '\\\1', 'g') || '%') into v_words
      from regexp_split_to_table(v_q, '\s+') w where w <> '';
    select array_agg(o.piece_id) into v_ids
      from ops_pieces o
      left join cat_models m on m.model_id = o.model_id
     where not exists (select 1 from unnest(v_words) w
                        where not (coalesce(o.serial, '') ilike w escape '\'
                                   or coalesce(o.article, m.article, '') ilike w escape '\'
                                   or coalesce(o.brand, '') ilike w escape '\'
                                   or coalesce(m.collection, '') ilike w escape '\'
                                   or coalesce(m.model_name, '') ilike w escape '\'
                                   or coalesce(m.name_en, '') ilike w escape '\'
                                   or coalesce(m.name_ru, '') ilike w escape '\'));
  end if;
  if v_ids is null then return '[]'::jsonb; end if;

  return coalesce((
    select jsonb_agg(x.j order by x.sellable desc, x.brand, x.article nulls last, x.serial)
      from (select r.*, jsonb_build_object(
                     'piece_id', r.piece_id, 'serial', r.serial, 'barcode', r.barcode, 'brand', r.brand,
                     'article', r.article, 'collection', r.collection, 'model_name', r.model_name,
                     'colour', r.colour, 'size', r.size, 'metal_keys', to_jsonb(r.metal_keys),
                     'stone_keys', to_jsonb(r.stone_keys), 'price_uzs', r.price_uzs, 'state', r.state,
                     'held', case when r.held_by is not null then jsonb_build_object('draft_id', r.held_by) end,
                     'sellable', r.sellable, 'image', r.image_key) j
              from (select o.piece_id, o.serial, o.barcode, o.brand, coalesce(o.article, m.article) article,
                           m.collection, m.model_name, m.image_key, v.colour_code colour, o.size,
                           coalesce(m.metal_keys, '{}') metal_keys, coalesce(m.stone_keys, '{}') stone_keys,
                           o.price_uzs price_uzs,
                           o.state, h.draft_id held_by,
                           (o.state = 'in_stock' and h.draft_id is null) sellable
                      from ops_pieces o
                      left join cat_models m on m.model_id = o.model_id
                      left join cat_variants v on v.variant_id = o.variant_id
                      left join pos_draft_lines h on h.piece_id = o.piece_id and h.mode = v_mode
                     where o.piece_id = any(v_ids) and o.state not in ('in_transit', 'not_received')
                     order by (o.state = 'in_stock' and h.draft_id is null) desc, o.brand,
                              coalesce(o.article, m.article) nulls last, o.serial
                     limit 20) r) x), '[]'::jsonb);
end $$;


--
-- Name: pos_set_main_no(text, text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.pos_set_main_no(p_main text, p_actor text) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
declare s public.pos_settings;
begin
  if p_main is null or p_main not in ('till', 'colibri') then raise exception 'main number must be till or colibri'; end if;
  select * into s from pos_settings where id = 1 for update;
  if s.main_ticket_no <> p_main then
    insert into pos_settings_log(actor, field, old_value, new_value)
    values (coalesce(nullif(btrim(p_actor), ''), 'unknown'), 'main_ticket_no', s.main_ticket_no, p_main);
    update pos_settings set main_ticket_no = p_main, updated_at = now(), updated_by = p_actor where id = 1;
  end if;
  return jsonb_build_object('main_ticket_no', p_main);
end $$;


--
-- Name: pos_set_mode(text, text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.pos_set_mode(p_mode text, p_actor text) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
declare s public.pos_settings%rowtype;
begin
  if p_mode is null or p_mode not in ('training', 'live') then
    raise exception 'mode must be training or live';
  end if;
  select * into s from public.pos_settings where id = 1 for update;
  insert into public.pos_settings_log(actor, field, old_value, new_value)
    values (coalesce(nullif(btrim(p_actor), ''), 'unknown'), 'mode', s.mode, p_mode);
  update public.pos_settings
     set mode = p_mode,
         go_live_date = coalesce(go_live_date,
                                 case when p_mode = 'live' then (now() at time zone 'Asia/Tashkent')::date end),
         updated_at = now(), updated_by = p_actor
   where id = 1
   returning * into s;
  return jsonb_build_object('mode', s.mode, 'go_live_date', s.go_live_date);
end $$;


--
-- Name: pos_suspend(jsonb, text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.pos_suspend(p jsonb, p_actor text) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
declare
  v_mode   text;
  v_lines  jsonb := case when jsonb_typeof(p->'lines') = 'array' then p->'lines' else '[]'::jsonb end;
  v_client text := nullif(btrim(p->>'client_id'), '');
  v_walk   boolean := coalesce((p->>'walk_in')::boolean, false);
  v_draft  bigint := nullif(btrim(p->>'draft_id'), '')::bigint;
  v_seller text;
  v_srcs   text[] := '{}';
  l        jsonb;
  v_price  numeric;
  v_disc   numeric;
  pc       record;
  v_held   bigint;
  i        int;
  v_reason text := nullif(btrim(p->>'discount_reason'), '');   -- wave 4.2a
  v_new    jsonb := pos_new_client_in(case when jsonb_typeof(p->'new_client') = 'object' then p->'new_client' end);   -- wave 4.2b
  v_count  int;
  v_old    jsonb;   -- wave 4.2b: the form the resumed sale holds
begin
  -- shape
  if jsonb_array_length(v_lines) = 0 then raise exception 'no lines'; end if;
  if exists (select 1 from jsonb_array_elements(v_lines) e where nullif(e->>'piece_id', '') is null) then
    raise exception 'no lines: a line has no piece';
  end if;
  if (select count(distinct (e->>'piece_id')::uuid) from jsonb_array_elements(v_lines) e) <> jsonb_array_length(v_lines) then
    raise exception 'piece listed twice';
  end if;
  if v_client is not null and v_walk then raise exception 'choose a client or walk-in'; end if;
  -- wave 4.2b: a held new client is the sale's client: not with a client on file or Walk-in
  if v_new is not null and (v_client is not null or v_walk) then raise exception 'choose a client or walk-in'; end if;
  if v_client is not null and not exists (select 1 from crm_clients where client_id = v_client
                                                                       and record_state not in ('merged', 'deleted')) then
    raise exception 'choose a client or walk-in: client % not found', v_client;
  end if;

  -- sellers (optional while suspended)
  if nullif(btrim(p->>'seller'), '') is not null then v_seller := pos_rep_source(p->>'seller'); end if;
  for l in select e from jsonb_array_elements(v_lines) e loop
    v_srcs := v_srcs || case when nullif(btrim(l->>'seller'), '') is not null then pos_rep_source(l->>'seller') end;
  end loop;

  -- prices (optional) and discounts, as pos_post_sale checks them
  for l in select e from jsonb_array_elements(v_lines) e loop
    v_disc := coalesce((l->>'discount_pct')::numeric, 0);
    if v_disc < 0 or v_disc >= 100 then raise exception 'discount must be 0 to 100, and below 100'; end if;
    if v_disc <> round(v_disc, 4) then raise exception 'discount must be 0 to 100 with at most 4 decimals'; end if;
    v_price := (l->>'price_uzs')::numeric;
    if v_price is not null and (v_price <= 0 or v_price <> trunc(v_price)) then
      raise exception 'price must be positive whole so''m';
    end if;
    if v_price is not null and l->>'net_uzs' is not null then perform pos_line_net(v_price, v_disc, (l->>'net_uzs')::numeric); end if;
  end loop;

  if length(v_reason) > 500 then raise exception 'The discount reason is too long: at most 500 characters.'; end if;

  -- mode (held steady against a switch); as pos_post_sale, a page showing another mode is refused
  select mode into v_mode from pos_settings where id = 1 for share;
  if p ? 'expect_mode' and (p->>'expect_mode') is distinct from v_mode then
    raise exception 'the till was switched to % — reload', v_mode;
  end if;

  -- pieces: locked in piece_id order, then checked under the lock; the draft row after them,
  -- the same order as pos_post_sale (pieces, then deleting its draft), so the two cannot deadlock
  perform 1 from ops_pieces
   where piece_id in (select (e->>'piece_id')::uuid from jsonb_array_elements(v_lines) e)
   order by piece_id for update;
  if v_draft is not null then
    select new_client into v_old from pos_drafts where draft_id = v_draft and mode = v_mode for update;
    if not found then raise exception 'suspended sale % not found', v_draft; end if;
    -- wave 4.2b: no client on file, not Walk-in, no new_client key: the held form stays as stored
    if v_client is null and not v_walk and not (p ? 'new_client') then v_new := v_old; end if;
  end if;
  -- wave 4.2b: storing a new or changed form needs the CRM edit right; keeping the stored one needs none
  if v_new is not null and v_new is distinct from v_old and not pos_can_add_client(p_actor) then
    raise exception 'Your account cannot add clients. Choose a client on file, or Walk-in.';
  end if;
  for pc in select o.piece_id, o.serial, o.state, o.price_uzs cur_price, (e->>'price_uzs')::numeric line_price
              from jsonb_array_elements(v_lines) e
              left join ops_pieces o on o.piece_id = (e->>'piece_id')::uuid
             order by (e->>'piece_id')::uuid loop
    if pc.piece_id is null then raise exception 'piece not found'; end if;
    if pc.state <> 'in_stock' then raise exception 'piece % is not in stock', pc.serial; end if;
    -- wave 4.2a: a price, when given, is the piece's Inventory price (as pos_post_sale checks it)
    if pc.line_price is not null and pc.line_price is distinct from pc.cur_price then
      if pc.cur_price is null then raise exception 'Piece % has no price in Inventory. It cannot be sold until it has one.', pc.serial; end if;
      raise exception 'The price of piece % is % so''m in Inventory. Remove the piece and add it again.', pc.serial, pos_fmt_uzs(pc.cur_price);
    end if;
    select min(draft_id) into v_held from pos_draft_lines
     where mode = v_mode and piece_id = pc.piece_id and draft_id is distinct from v_draft;
    if v_held is not null then raise exception 'piece % is in suspended sale %', pc.serial, v_held; end if;
  end loop;
  -- wave 4.2b: at most five suspended sales per mode. The count is taken under a transaction advisory lock of the
  -- mode, the last lock this function takes (after the pieces and the draft row), so two devices suspending at the
  -- same moment are counted one after the other (the second sees the first's sale once it commits) and the order of
  -- locks stays the one pos_post_sale uses. Re-suspending a resumed sale (v_draft) adds none and is not counted.
  if v_draft is null then
    perform pg_advisory_xact_lock(hashtext('pos_drafts:' || v_mode));
    select count(*) into v_count from pos_drafts where mode = v_mode;
    if v_count >= 5 then
      raise exception 'Five sales are already suspended. Resume or cancel one of them first.';
    end if;
    insert into pos_drafts(mode, client_id, walk_in, seller, fiscal_ref, created_by, discount_reason, new_client)
    values (v_mode, v_client, v_walk, v_seller, nullif(btrim(p->>'fiscal_ref'), ''),
            coalesce(nullif(btrim(p_actor), ''), 'unknown'), v_reason, v_new)
    returning draft_id into v_draft;
  else
    update pos_drafts
       set client_id = v_client, walk_in = v_walk, seller = v_seller, fiscal_ref = nullif(btrim(p->>'fiscal_ref'), ''),
           discount_reason = v_reason, new_client = v_new, updated_at = now()
     where draft_id = v_draft;
    delete from pos_draft_lines where draft_id = v_draft;
  end if;

  i := 0;
  for l in select e from jsonb_array_elements(v_lines) e loop
    i := i + 1;
    insert into pos_draft_lines(draft_id, line_no, piece_id, price_uzs, discount_pct, net_uzs, seller, mode)
    values (v_draft, i, (l->>'piece_id')::uuid, (l->>'price_uzs')::bigint, coalesce((l->>'discount_pct')::numeric, 0),
            case when l->>'price_uzs' is not null and l->>'net_uzs' is not null
                 then pos_line_net((l->>'price_uzs')::numeric, coalesce((l->>'discount_pct')::numeric, 0), (l->>'net_uzs')::numeric)::bigint end,
            v_srcs[i], v_mode);
  end loop;

  return jsonb_build_object('draft_id', v_draft);
end $$;


--
-- Name: pos_ticket_by_line(uuid); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.pos_ticket_by_line(p_line uuid) RETURNS uuid
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
  select ticket_id from ops_ticket_lines where line_id = p_line
$$;


--
-- Name: pos_ticket_detail(uuid); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.pos_ticket_detail(p_ticket uuid) RETURNS jsonb
    LANGUAGE plpgsql STABLE SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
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
end $$;


--
-- Name: pos_ticket_find(jsonb, boolean); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.pos_ticket_find(p jsonb, p_match_client boolean) RETURNS jsonb
    LANGUAGE plpgsql STABLE SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
declare
  v_p      jsonb := case when jsonb_typeof(p) = 'object' then p else '{}'::jsonb end;
  v_q      text := nullif(btrim(coalesce(v_p->>'q', '')), '');
  v_like   text;
  v_from   date := nullif(btrim(v_p->>'from'), '')::date;
  v_to     date := nullif(btrim(v_p->>'to'), '')::date;
  v_seller text := nullif(btrim(v_p->>'seller'), '');
  v_source text := nullif(btrim(v_p->>'source'), '');
  v_status text := nullif(btrim(v_p->>'status'), '');
  v_train  boolean := coalesce((v_p->>'training')::boolean, false);
  v_page   int := greatest(coalesce(nullif(btrim(v_p->>'page'), '')::int, 1), 1);
  v_res    jsonb;
begin
  if v_source is not null and v_source not in ('colibri', 'delardi') then
    raise exception 'source must be colibri or delardi';
  end if;
  if v_status is not null and v_status not in ('posted', 'void') then
    raise exception 'status must be posted or void';
  end if;
  if v_from is null and v_to is null then
    v_from := (now() at time zone 'Asia/Tashkent')::date - 29;
  end if;
  -- \ % _ escaped, so the text matches literally
  if v_q is not null then v_like := '%' || regexp_replace(v_q, '([\\%_])', '\\\1', 'g') || '%'; end if;

  with f as (
    select t.ticket_id, t.ticket_no, t.colibri_no, t.display_no, t.colibri_check, t.source, t.sold_at, t.status, t.seller, t.client_id, t.walk_in, t.loaded_at,
           case when p_match_client then coalesce(cq.display_name, t.client_raw) end client_name,
           (select coalesce(sum(case l.kind when 'refund' then -l.net else l.net end), 0)
              from ops_ticket_lines l where l.ticket_id = t.ticket_id) net,
           (select count(*) from ops_ticket_lines l where l.ticket_id = t.ticket_id) n_lines,
           (select nullif(concat_ws(' ', l.brand_raw, l.item_name), '')
              from ops_ticket_lines l where l.ticket_id = t.ticket_id order by l.line_no limit 1) first_item
      from ops_tickets t
      left join crm_queue cq on cq.client_id = t.client_id
     where (case when v_train then t.source = 'training' else t.source <> 'training' end)
       and (v_from is null or t.sold_at >= v_from)
       and (v_to is null or t.sold_at <= v_to)
       and (v_seller is null or t.seller = v_seller)
       and (v_source is null or t.source = v_source)
       and (v_status is null or t.status = v_status)
       and (v_q is null
            or upper(t.ticket_no) = upper(v_q) or upper(t.colibri_no) = upper(v_q)
            or (p_match_client and (t.client_raw ilike v_like escape '\'
                                   or cq.display_name ilike v_like escape '\'))
            or exists (select 1 from ops_ticket_lines l
                        where l.ticket_id = t.ticket_id
                          and (l.serial_raw ilike v_like escape '\' or l.article ilike v_like escape '\'
                               or l.brand_raw ilike v_like escape '\')))
  )
  select jsonb_build_object(
           'count', (select count(*) from f),
           'void_count', (select count(*) from f where status = 'void'),
           'net_total', (select coalesce(sum(net), 0) from f where status = 'posted'),
           'page', v_page,
           'rows', coalesce((select jsonb_agg(jsonb_build_object(
                       'ticket_id', x.ticket_id, 'ticket_no', x.ticket_no, 'display_no', coalesce(x.display_no, x.ticket_no), 'colibri_no', x.colibri_no, 'colibri_check', x.colibri_check, 'source', x.source, 'sold_at', x.sold_at,
                       'status', x.status, 'seller', x.seller, 'client_id', x.client_id, 'client_name', x.client_name,
                       'walk_in', x.walk_in,
                       'items', x.first_item || case when x.n_lines > 1 then ' ×' || x.n_lines else '' end,
                       'lines', x.n_lines, 'net', x.net) order by x.sold_at desc, x.ticket_no desc)
                      from (select * from f order by sold_at desc, ticket_no desc
                             limit 50 offset (v_page - 1) * 50) x), '[]'::jsonb))
    into v_res;
  return v_res;
end $$;


--
-- Name: pos_ticket_list(jsonb); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.pos_ticket_list(p jsonb) RETURNS jsonb
    LANGUAGE plpgsql STABLE SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
declare
  v_p      jsonb := case when jsonb_typeof(p) = 'object' then p else '{}'::jsonb end;
  v_q      text := nullif(btrim(coalesce(v_p->>'q', '')), '');
  v_like   text;
  v_from   date := nullif(btrim(v_p->>'from'), '')::date;
  v_to     date := nullif(btrim(v_p->>'to'), '')::date;
  v_seller text := nullif(btrim(v_p->>'seller'), '');
  v_source text := nullif(btrim(v_p->>'source'), '');
  v_status text := nullif(btrim(v_p->>'status'), '');
  v_train  boolean := coalesce((v_p->>'training')::boolean, false);
  v_page   int := greatest(coalesce(nullif(btrim(v_p->>'page'), '')::int, 1), 1);
  v_res    jsonb;
begin
  if v_source is not null and v_source not in ('colibri', 'delardi') then
    raise exception 'source must be colibri or delardi';
  end if;
  if v_status is not null and v_status not in ('posted', 'void') then
    raise exception 'status must be posted or void';
  end if;
  if v_from is null and v_to is null then
    v_from := (now() at time zone 'Asia/Tashkent')::date - 29;
  end if;
  -- \ % _ escaped, so the text matches literally
  if v_q is not null then v_like := '%' || regexp_replace(v_q, '([\\%_])', '\\\1', 'g') || '%'; end if;

  with f as (
    select t.ticket_id, t.ticket_no, t.colibri_no, t.display_no, t.colibri_check, t.source, t.sold_at, t.status, t.seller, t.client_id, t.walk_in, t.loaded_at,
           coalesce(cq.display_name, t.client_raw) client_name,
           (select coalesce(sum(case l.kind when 'refund' then -l.net else l.net end), 0)
              from ops_ticket_lines l where l.ticket_id = t.ticket_id) net,
           (select count(*) from ops_ticket_lines l where l.ticket_id = t.ticket_id) n_lines,
           (select nullif(concat_ws(' ', l.brand_raw, l.item_name), '')
              from ops_ticket_lines l where l.ticket_id = t.ticket_id order by l.line_no limit 1) first_item
      from ops_tickets t
      left join crm_queue cq on cq.client_id = t.client_id
     where (case when v_train then t.source = 'training' else t.source <> 'training' end)
       and (v_from is null or t.sold_at >= v_from)
       and (v_to is null or t.sold_at <= v_to)
       and (v_seller is null or t.seller = v_seller)
       and (v_source is null or t.source = v_source)
       and (v_status is null or t.status = v_status)
       and (v_q is null
            or upper(t.ticket_no) = upper(v_q) or upper(t.colibri_no) = upper(v_q)
            or t.client_raw ilike v_like escape '\'
            or cq.display_name ilike v_like escape '\'
            or exists (select 1 from ops_ticket_lines l
                        where l.ticket_id = t.ticket_id
                          and (l.serial_raw ilike v_like escape '\' or l.article ilike v_like escape '\'
                               or l.brand_raw ilike v_like escape '\')))
  )
  select jsonb_build_object(
           'count', (select count(*) from f),
           'void_count', (select count(*) from f where status = 'void'),
           'net_total', (select coalesce(sum(net), 0) from f where status = 'posted'),
           'page', v_page,
           'rows', coalesce((select jsonb_agg(jsonb_build_object(
                       'ticket_id', x.ticket_id, 'ticket_no', x.ticket_no, 'display_no', coalesce(x.display_no, x.ticket_no), 'colibri_no', x.colibri_no, 'colibri_check', x.colibri_check, 'source', x.source, 'sold_at', x.sold_at,
                       'status', x.status, 'seller', x.seller, 'client_id', x.client_id, 'client_name', x.client_name,
                       'walk_in', x.walk_in,
                       'items', x.first_item || case when x.n_lines > 1 then ' ×' || x.n_lines else '' end,
                       'lines', x.n_lines, 'net', x.net) order by x.sold_at desc, x.ticket_no desc)
                      from (select * from f order by sold_at desc, ticket_no desc
                             limit 50 offset (v_page - 1) * 50) x), '[]'::jsonb))
    into v_res;
  return v_res;
end $$;


--
-- Name: pos_void_ticket(uuid, text, text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.pos_void_ticket(p_ticket uuid, p_reason text, p_actor text) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
declare
  t        ops_tickets%rowtype;
  v_reason text := nullif(btrim(p_reason), '');
  v_actor  text := coalesce(nullif(btrim(p_actor), ''), 'unknown');
  pc       record;
  n        int := 0;
  v_ids    text[];
begin
  select * into t from ops_tickets where ticket_id = p_ticket for update;
  if not found then raise exception 'ticket % not found', p_ticket; end if;
  if t.source not in ('delardi', 'training') then raise exception 'only sales from this tool can be voided'; end if;
  if t.status = 'void' then raise exception 'already void'; end if;
  if v_reason is null then raise exception 'give a reason'; end if;

  update ops_tickets
     set status = 'void', void_reason = v_reason, voided_by = v_actor, voided_at = now(), updated_at = now()
   where ticket_id = p_ticket;

  if t.source = 'delardi' then
    -- pieces locked in piece_id order (as posting does)
    perform 1 from ops_pieces
     where piece_id in (select piece_id from ops_ticket_lines where ticket_id = p_ticket and piece_id is not null)
     order by piece_id for update;
    for pc in select o.piece_id
                from ops_ticket_lines l
                join ops_pieces o on o.piece_id = l.piece_id and o.state = 'sold' and o.sold_line_id = l.line_id
               where l.ticket_id = p_ticket
               order by o.piece_id loop
      update ops_pieces
         set state = 'in_stock', state_since = now(), sold_line_id = null, updated_at = now()
       where piece_id = pc.piece_id;
      insert into ops_piece_events(piece_id, from_state, to_state, reason, ref_kind, ref_id, actor)
      values (pc.piece_id, 'sold', 'in_stock', 'void: ' || v_reason, 'ticket', t.ticket_no, v_actor);
      n := n + 1;
    end loop;

    with del as (
      delete from crm_transactions
       where ticket_line_id in (select line_id from ops_ticket_lines where ticket_id = p_ticket)
      returning client_id)
    select array_agg(distinct client_id) into v_ids from del;
    -- the ticket's client too: the sale leaves the new reading whether or not the copy held it
    v_ids := array_remove(coalesce(v_ids, '{}') || t.client_id, null);
    if cardinality(v_ids) > 0 then perform crm_recompute_purchases(v_ids); end if;
  end if;

  return jsonb_build_object('ticket_no', t.ticket_no, 'pieces_returned', n);
end $$;


--
-- Name: prune_board_ephemera(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.prune_board_ephemera() RETURNS void
    LANGUAGE sql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
  delete from public.editor_sessions where expires_at < now() - interval '1 day';
  delete from public.auth_attempts   where created_at  < now() - interval '7 days';
$$;


--
-- Name: reg_backfill_prices(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.reg_backfill_prices() RETURNS integer
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
declare n int;
begin
  update ops_pieces o set price_uzs = x.price_uzs
    from (select distinct on (m.brand, upper(btrim(c.serial))) m.brand, upper(btrim(c.serial)) k, c.price_uzs
            from cat_pieces c join cat_variants v on v.variant_id = c.variant_id join cat_models m on m.model_id = v.model_id
           order by m.brand, upper(btrim(c.serial)), c.id desc) x
   where o.price_uzs is null and o.brand = x.brand and upper(btrim(o.serial)) = x.k and x.price_uzs is not null;
  get diagnostics n = row_count;
  return n;
end $$;


--
-- Name: rls_auto_enable(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.rls_auto_enable() RETURNS event_trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'pg_catalog'
    AS $$
DECLARE
  cmd record;
BEGIN
  FOR cmd IN
    SELECT *
    FROM pg_event_trigger_ddl_commands()
    WHERE command_tag IN ('CREATE TABLE', 'CREATE TABLE AS', 'SELECT INTO')
      AND object_type IN ('table','partitioned table')
  LOOP
     IF cmd.schema_name IS NOT NULL AND cmd.schema_name IN ('public') AND cmd.schema_name NOT IN ('pg_catalog','information_schema') AND cmd.schema_name NOT LIKE 'pg_toast%' AND cmd.schema_name NOT LIKE 'pg_temp%' THEN
      BEGIN
        EXECUTE format('alter table if exists %s enable row level security', cmd.object_identity);
        RAISE LOG 'rls_auto_enable: enabled RLS on %', cmd.object_identity;
      EXCEPTION
        WHEN OTHERS THEN
          RAISE LOG 'rls_auto_enable: failed to enable RLS on %', cmd.object_identity;
      END;
     ELSE
        RAISE LOG 'rls_auto_enable: skip % (either system schema or not in enforced list: %.)', cmd.object_identity, cmd.schema_name;
     END IF;
  END LOOP;
END;
$$;


--
-- Name: sec_notice(text, text, text, text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.sec_notice(p_kind text, p_body text, p_ip text, p_person text) RETURNS bigint
    LANGUAGE sql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
  insert into public.sec_notices (kind, body, ip, person) values (p_kind, p_body, p_ip, p_person) returning id;
$$;


--
-- Name: ses_check(text, text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.ses_check(p_token text, p_tool text) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
declare s public.editor_sessions%rowtype; v_tool text := coalesce(tool_id(nullif(p_tool, '')), nullif(p_tool, ''));
begin
  if p_token is null or length(p_token) < 20 then
    return jsonb_build_object('ok', false, 'reason', 'unknown');
  end if;
  select * into s from public.editor_sessions where token = p_token for update;
  if not found or not s.shared then
    return jsonb_build_object('ok', false, 'reason', 'unknown');
  end if;
  if s.expires_at <= now() then
    delete from public.editor_sessions where token = p_token;
    return jsonb_build_object('ok', false, 'reason', 'expired');
  end if;
  if s.last_seen_at < now() - interval '30 minutes' then      -- strictly older: exactly 30 minutes is still fine
    delete from public.editor_sessions where token = p_token;
    return jsonb_build_object('ok', false, 'reason', 'idle');
  end if;
  if not exists (select 1 from public.board_users u where u.name = s.display_name and u.active) then
    delete from public.editor_sessions where token = p_token;
    return jsonb_build_object('ok', false, 'reason', 'unknown');
  end if;
  if s.last_seen_at is null or s.last_seen_at < now() - interval '60 seconds'
     or (v_tool is not null and s.last_tool is distinct from v_tool) then
    update public.editor_sessions
       set last_tool = coalesce(v_tool, last_tool),
           last_seen_at = case when last_seen_at is null or last_seen_at < now() - interval '60 seconds' then now() else last_seen_at end
     where token = p_token;
  end if;
  return jsonb_build_object('ok', true, 'name', s.display_name, 'expires_at', s.expires_at);
end $$;


--
-- Name: ses_device_of(text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.ses_device_of(p_marker_hash text) RETURNS bigint
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $_$
  select d.id from public.ses_devices d
   where p_marker_hash ~ '^[0-9a-fA-F]{64}$'
     and d.marker_hash = lower(p_marker_hash)
     and d.forgotten_at is null
     and d.last_used_at > now() - interval '90 days'
     and (d.created_by is null
          or exists (select 1 from public.board_users u where u.name = d.created_by and u.active));
$_$;


--
-- Name: ses_gate(text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.ses_gate(p_ip text) RETURNS jsonb
    LANGUAGE sql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
  select public.ses_gate(p_ip, null) - 'device';
$$;


--
-- Name: ses_gate(text, text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.ses_gate(p_ip text, p_device text) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
declare a text := coalesce(nullif(p_ip, ''), 'unknown');
        d bigint;
        lim int;
        tid bigint;
begin
  perform pg_advisory_xact_lock(hashtext('ses_record'));
  d := public.ses_device_of(p_device);
  if d is not null then
    if (select count(*) from public.auth_attempts
         where device_id = d and not ok and created_at > now() - interval '15 minutes') >= 5 then
      return jsonb_build_object('allowed', false, 'scope', 'device');
    end if;
    -- The shared rule, only for a device first seen in the last 24 hours (see the top of this file).
    if public.ses_young_wrong_count(d, null) >= 40 then
      return jsonb_build_object('allowed', false, 'scope', 'device');
    end if;
  else
    if a <> 'unknown'
       and (select count(*) from public.auth_attempts
             where ip = a and device_id is null and not ok and created_at > now() - interval '15 minutes') >= 5 then
      return jsonb_build_object('allowed', false, 'scope', 'address');
    end if;
    select outside_limit into lim from public.ses_settings;
    if not public.ses_is_known(a) and public.ses_outside_count(null) >= coalesce(lim, 20) then
      return jsonb_build_object('allowed', false, 'scope', 'outside');
    end if;
  end if;
  insert into public.auth_attempts (ip, ok, device_id) values (a, false, d) returning id into tid;
  return jsonb_build_object('allowed', true, 'try', tid, 'device', d is not null);
end $$;


--
-- Name: ses_is_known(text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.ses_is_known(p_ip text) RETURNS boolean
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
  select p_ip is not null and p_ip <> '' and p_ip <> 'unknown'
     and exists (select 1 from public.ses_known_addresses where ip = p_ip and last_ok_at > now() - interval '30 days');
$$;


--
-- Name: ses_outside_count(bigint); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.ses_outside_count(p_upto bigint) RETURNS bigint
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
  select count(*) from public.auth_attempts w
   where not w.ok and w.device_id is null and w.created_at > now() - interval '15 minutes'
     and (p_upto is null or w.id <= p_upto)
     and not public.ses_is_known(w.ip);
$$;


--
-- Name: ses_record(bigint, boolean); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.ses_record(p_try bigint, p_ok boolean) RETURNS void
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
begin
  perform public.ses_settle(p_try, p_ok, null, null, null);
end $$;


--
-- Name: ses_seed_known(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.ses_seed_known() RETURNS void
    LANGUAGE sql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
  insert into public.ses_known_addresses (ip, last_ok_at)
  select ip, max(created_at) from public.auth_attempts
   where ok and ip is not null and ip <> '' and ip <> 'unknown'
   group by ip
  on conflict (ip) do update set last_ok_at = greatest(public.ses_known_addresses.last_ok_at, excluded.last_ok_at);
$$;


--
-- Name: ses_settle(bigint, boolean, text, text, text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.ses_settle(p_try bigint, p_ok boolean, p_person text, p_label text, p_new_marker_hash text) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $_$
declare t public.auth_attempts%rowtype;
        lim int;
        lbl text;
        new_id bigint;
        msg text;
        creator text;
begin
  perform pg_advisory_xact_lock(hashtext('ses_record'));
  select * into t from public.auth_attempts where id = p_try;
  if not found or t.ok then return jsonb_build_object('new_device', false); end if;

  if p_ok then
    update public.auth_attempts set ok = true where id = p_try;
    if t.ip is not null and t.ip <> '' and t.ip <> 'unknown' then
      insert into public.ses_known_addresses (ip, last_ok_at) values (t.ip, now())
      on conflict (ip) do update set last_ok_at = excluded.last_ok_at;
    end if;

    -- Devices unused for 90 days go, except the device of this try and any device with a try in the last 15 minutes
    -- (its own sender is between gate and settle right now).
    delete from public.ses_devices d
     where d.last_used_at < now() - interval '90 days' and d.id is distinct from t.device_id
       and not exists (select 1 from public.auth_attempts a
                        where a.device_id = d.id and a.created_at > now() - interval '15 minutes');

    -- The device of this try may be gone since the gate: then this is a sign-in with no device.
    if t.device_id is not null and not exists (select 1 from public.ses_devices where id = t.device_id) then
      update public.auth_attempts set device_id = null where id = p_try;
      t.device_id := null;
    end if;

    if t.device_id is not null then
      update public.ses_devices set last_used_at = now() where id = t.device_id;
      if nullif(p_person, '') is not null then
        insert into public.ses_device_people (device_id, person, last_at) values (t.device_id, p_person, now())
        on conflict (device_id, person) do update set last_at = excluded.last_at;
      end if;
      return jsonb_build_object('new_device', false);
    end if;

    if p_new_marker_hash ~ '^[0-9a-fA-F]{64}$'
       and not exists (select 1 from public.ses_devices where marker_hash = lower(p_new_marker_hash)) then
      -- At most 8 live devices per creator (see above): make room first, or remember nothing.
      if nullif(p_person, '') is not null
         and (select count(*) from public.ses_devices
               where created_by = p_person and forgotten_at is null
                 and last_used_at > now() - interval '90 days') >= 8 then
        update public.ses_devices set forgotten_at = now()
         where id = (select x.id from public.ses_devices x
                      where x.created_by = p_person and x.forgotten_at is null
                        and x.last_used_at > now() - interval '90 days'
                        and not exists (select 1 from public.ses_device_people p
                                         where p.device_id = x.id and p.person <> p_person)
                      order by x.last_used_at, x.id
                      limit 1);
        if not found then return jsonb_build_object('new_device', false); end if;
      end if;
      lbl := left(btrim(coalesce(p_label, '')), 60);
      insert into public.ses_devices (marker_hash, label, created_by)
      values (lower(p_new_marker_hash), nullif(lbl, ''), nullif(p_person, ''))
      on conflict (marker_hash) do nothing returning id into new_id;
      if new_id is not null then
        if nullif(p_person, '') is not null then
          insert into public.ses_device_people (device_id, person, last_at) values (new_id, p_person, now());
        end if;
        update public.auth_attempts set device_id = new_id where id = p_try;
        perform public.sec_notice('new_device',
          'Signed in on a new device: ' || coalesce(nullif(lbl, ''), 'unnamed') || '.', t.ip, nullif(p_person, ''));
        return jsonb_build_object('new_device', true);
      end if;
    end if;
    return jsonb_build_object('new_device', false);
  end if;

  if t.device_id is not null then
    -- A try with a device is judged by its device only: no address or outside notice.
    -- The body carries the device's number (never its fingerprint), so two devices on one address each get a notice
    -- and the same device is told about once in 15 minutes.
    msg := '5 wrong passcodes on one remembered device (#' || t.device_id || '); that device is paused for 15 minutes.';
    if (select count(*) from public.auth_attempts
         where device_id = t.device_id and not ok and id <= t.id
           and created_at > now() - interval '15 minutes') >= 5
       and not exists (select 1 from public.sec_notices
                        where kind = 'signin_pause_device' and body = msg and created_at > now() - interval '15 minutes') then
      perform public.sec_notice('signin_pause_device', msg, t.ip, null);
    end if;
    -- The person's shared allowance (devices first seen in the last 24 hours only; null for an older device):
    -- 40 or more wrong tries, its own kind of notice, once per 15 minutes per person.
    creator := (select created_by from public.ses_devices where id = t.device_id);
    if public.ses_young_wrong_count(t.device_id, t.id) >= 40
       and not exists (select 1 from public.sec_notices
                        where kind = 'signin_pause_person' and person = creator
                          and created_at > now() - interval '15 minutes') then
      perform public.sec_notice('signin_pause_person',
        '40 wrong passcodes across the devices one person first signed in on in the last 24 hours; those devices are paused for 15 minutes.',
        t.ip, creator);
    end if;
    return jsonb_build_object('new_device', false);
  end if;

  if t.ip <> 'unknown' and (select count(*) from public.auth_attempts
                             where ip = t.ip and device_id is null and not ok and id <= t.id
                               and created_at > now() - interval '15 minutes') >= 5
     and not exists (select 1 from public.sec_notices
                      where kind = 'signin_pause_address' and ip = t.ip and created_at > now() - interval '15 minutes') then
    perform public.sec_notice('signin_pause_address',
      '5 wrong passcodes from one address; that address is paused for 15 minutes.', t.ip, null);
  end if;
  select outside_limit into lim from public.ses_settings;
  lim := coalesce(lim, 20);
  if not public.ses_is_known(t.ip) and public.ses_outside_count(t.id) >= lim
     and not exists (select 1 from public.sec_notices
                      where kind = 'signin_pause_outside' and created_at > now() - interval '15 minutes') then
    perform public.sec_notice('signin_pause_outside',
      lim || ' wrong passcodes from unknown addresses; sign-in from unknown addresses is paused for 15 minutes.', t.ip, null);
  end if;
  return jsonb_build_object('new_device', false);
end $_$;


--
-- Name: ses_young_wrong_count(bigint, bigint); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.ses_young_wrong_count(p_dev bigint, p_upto bigint) RETURNS bigint
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
  select (select count(*) from public.auth_attempts w join public.ses_devices x on x.id = w.device_id
           where x.created_by = d.created_by and x.first_seen_at > now() - interval '24 hours'
             and not w.ok and w.created_at > now() - interval '15 minutes'
             and (p_upto is null or w.id <= p_upto))
    from public.ses_devices d
   where d.id = p_dev and d.created_by is not null and d.first_seen_at > now() - interval '24 hours';
$$;


--
-- Name: stk_apply_pending(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.stk_apply_pending() RETURNS integer
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
declare u record; v_piece uuid; v_n int; n int := 0; v_have text; v_want text;
begin
  for u in select * from ops_upload_pending loop
    select count(*), (array_agg(o.piece_id))[1], (array_agg(o.article))[1] into v_n, v_piece, v_have from ops_pieces o
     where ops_brand_key(o.brand) = u.brand_key and upper(btrim(o.serial)) = u.serial_key;
    continue when v_n <> 1;
    -- the same rule as a direct import: never onto a piece of another reference; the row keeps waiting
    v_want := stk_cell(u.row->'colibri'->>'Артикул');
    continue when v_want is not null and v_have is not null
      and not stk_same_reference(v_piece, u.brand, v_want, u.row);
    perform stk_import_row(v_piece, u.row, u.file_name, true);
    perform stk_apply_row_price(v_piece, u.row, coalesce(u.actor, 'upload'));
    delete from ops_upload_pending where brand_key = u.brand_key and serial_key = u.serial_key;
    n := n + 1;
  end loop;
  return n;
end $$;


--
-- Name: stk_apply_row_price(uuid, jsonb, text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.stk_apply_row_price(p_piece uuid, r jsonb, p_actor text) RETURNS boolean
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
declare v_price bigint; v_old bigint; v_state text;
begin
  begin v_price := stk_row_price(r); exception when others then return false; end;   -- a waiting row with a bad price: left as it is
  if v_price is null then return false; end if;
  select o.price_uzs, o.state into v_old, v_state from ops_pieces o where o.piece_id = p_piece for update;
  if not found or v_state in ('sold', 'not_received') or v_price is not distinct from v_old then return false; end if;
  insert into ops_piece_changes(piece_id, field, old_value, new_value, source, actor) values (p_piece, 'price', v_old::text, v_price::text, 'upload', p_actor);
  update ops_pieces set price_uzs = v_price, updated_at = now() where piece_id = p_piece;
  return true;
end $$;


--
-- Name: stk_arrived_sort(uuid); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.stk_arrived_sort(p_piece uuid) RETURNS timestamp with time zone
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
  select coalesce(stk_piece_arrived(p_piece)::timestamptz, make_timestamptz(stk_piece_arrived_year(p_piece), 1, 1, 0, 0, 0));
$$;


--
-- Name: stk_base(jsonb); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.stk_base(p jsonb) RETURNS SETOF public.stk_row
    LANGUAGE plpgsql STABLE SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
declare
  v_q     text := btrim(coalesce(p->>'q', ''));
  v_words text[];
  v_brand text := nullif(btrim(coalesce(p->>'brand', '')), '');
  v_cat   text := nullif(btrim(coalesce(p->>'category', '')), '');
  v_min   numeric := nullif(btrim(coalesce(p->>'price_min', '')), '')::numeric;
  v_max   numeric := nullif(btrim(coalesce(p->>'price_max', '')), '')::numeric;
begin
  if v_q <> '' then
    -- each word with \ % _ escaped, so it matches literally; every word must match somewhere
    select array_agg('%' || regexp_replace(w, '([\\%_])', '\\\1', 'g') || '%') into v_words
      from regexp_split_to_table(v_q, '\s+') w where w <> '';
  end if;
  return query
  select x.* from (
    select o.piece_id, o.serial, o.barcode, o.brand, coalesce(o.article, m.article) article, m.collection, m.model_name,
           v.colour_code colour, o.size, m.retail_category category, o.state, o.state_since,
           o.price_uzs::numeric price_uzs
      from ops_pieces o
      left join cat_models m on m.model_id = o.model_id
      left join cat_variants v on v.variant_id = o.variant_id
     where (v_words is null or not exists (
              select 1 from unnest(v_words) w
               where not (coalesce(o.serial ilike w escape '\', false) or coalesce(o.barcode ilike w escape '\', false)
                          or coalesce(coalesce(o.article, m.article) ilike w escape '\', false)
                          or coalesce(o.brand ilike w escape '\', false) or coalesce(m.collection ilike w escape '\', false)
                          or coalesce(m.model_name ilike w escape '\', false)
                          or exists (select 1 from ops_piece_codes c where c.piece_id = o.piece_id and c.code ilike w escape '\'))))
       and (v_brand is null or o.brand = v_brand)
       and (v_cat is null or m.retail_category = v_cat)
  ) x
  where (v_min is null or x.price_uzs >= v_min) and (v_max is null or x.price_uzs <= v_max);
end $$;


--
-- Name: stk_brand_collection(text, text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.stk_brand_collection(p_bkey text, p_coll text) RETURNS text
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
declare v_c text := stk_cell(p_coll); v_fold text; v text;
begin
  if v_c is null or p_bkey is null then return v_c; end if;
  if to_regclass('pg_temp._stk_pass1_memo') is not null then
    select m.val into v from _stk_pass1_memo m where m.kind = 'collection' and m.k1 = p_bkey and m.k2 = v_c;
    if not found then
      v := stk_collection_in_catalogue(p_bkey, v_c);
      insert into _stk_pass1_memo(kind, k1, k2, val) values ('collection', p_bkey, v_c, v);
    end if;
  else
    v := stk_collection_in_catalogue(p_bkey, v_c);
  end if;
  if v is null and to_regclass('pg_temp._stk_new_designs') is not null then
    v_fold := stk_fold_word(v_c);
    select n.collection into v from _stk_new_designs n where n.brand_key = p_bkey and n.collection_fold = v_fold order by n.model_id limit 1;
  end if;
  return coalesce(v, v_c);
end $$;


--
-- Name: stk_cell(text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.stk_cell(v text) RETURNS text
    LANGUAGE sql IMMUTABLE
    SET search_path TO 'public', 'pg_temp'
    AS $$
  select case when btrim(coalesce(v, '')) = '' or upper(btrim(v)) = 'TBD' then null else btrim(v) end;
$$;


--
-- Name: stk_colibri_cost_columns(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.stk_colibri_cost_columns() RETURNS text[]
    LANGUAGE sql IMMUTABLE
    SET search_path TO 'public', 'pg_temp'
    AS $$
  select array['Цена оригинального инвойса', 'Инв. цена, долл', 'Коэф-т 1', 'Коэф-т 2', 'Цена в СФ'];
$$;


--
-- Name: stk_collection_in_catalogue(text, text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.stk_collection_in_catalogue(p_bkey text, p_coll text) RETURNS text
    LANGUAGE plpgsql STABLE SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
declare v_fold text; v text;
begin
  if p_coll is null or p_bkey is null then return null; end if;
  -- written as the Catalogue has it already (the usual case): nothing to fold
  if exists (select 1 from cat_models m where ops_brand_key(m.brand) = p_bkey and m.collection = p_coll) then return p_coll; end if;
  v_fold := stk_fold_word(p_coll);
  -- the brand's collections once each (folding is slow: a loop over the Cyrillic letters)
  select g.c into v
    from (select m.collection c, count(*) n from cat_models m where ops_brand_key(m.brand) = p_bkey and m.collection is not null group by m.collection) g
   where stk_fold_word(g.c) = v_fold order by g.n desc, g.c limit 1;
  return v;
end $$;


--
-- Name: stk_diff_decide(jsonb, text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.stk_diff_decide(p jsonb, p_actor text) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
declare d record; o ops_pieces%rowtype; v_take boolean; v_ids bigint[]; v_pieces uuid[]; v_kept int := 0; v_taken int := 0; v_skipped int := 0;
  has_ids boolean := coalesce(jsonb_typeof(p->'ids') = 'array', false); has_f boolean := coalesce(jsonb_typeof(p->'filters') = 'object', false);
begin
  if not ops_has_right(p_actor, 'manage_stock') then raise exception 'Your account cannot change stock.'; end if;
  if jsonb_typeof(p->'take') is distinct from 'boolean' or has_ids = has_f or (has_ids and jsonb_array_length(p->'ids') = 0) then
    raise exception 'Say which differences to decide.';
  end if;
  v_take := (p->>'take')::boolean;
  -- which lines, read without locking
  select coalesce(array_agg(x.diff_id), '{}'), coalesce(array_agg(distinct x.piece_id), '{}') into v_ids, v_pieces
    from ops_colibri_diffs x join ops_pieces pc on pc.piece_id = x.piece_id
   where x.status = 'open'
     and (not has_ids or x.diff_id in (select (e #>> '{}')::bigint from jsonb_array_elements(p->'ids') e))
     and (not has_f or ((nullif(btrim(p->'filters'->>'brand'), '') is null or pc.brand = btrim(p->'filters'->>'brand'))
                    and (nullif(btrim(p->'filters'->>'field'), '') is null or x.field = btrim(p->'filters'->>'field'))));
  -- the pieces first, then their lines: the order a Colibri load takes them in, so the two never wait on each other
  perform 1 from ops_pieces where piece_id = any(v_pieces) order by piece_id for update;
  for d in
    select x.* from ops_colibri_diffs x
     where x.diff_id = any(v_ids) and x.status = 'open'      -- a line a load closed while we waited is left alone
     order by x.diff_id
     for update of x
  loop
    select * into o from ops_pieces where piece_id = d.piece_id;
    if not v_take then
      update ops_colibri_diffs set status = 'kept', decided_by = p_actor, decided_at = now() where diff_id = d.diff_id;
      v_kept := v_kept + 1;
      continue;
    end if;
    -- a piece that left since the line was raised, or a colour no longer in the catalogue: nothing to change
    if o.state in ('sold', 'not_received')
       or (d.field = 'design' and not exists (select 1 from cat_variants v where v.variant_id = d.colibri_data->>'variant_id')) then
      update ops_colibri_diffs set status = 'superseded', decided_by = p_actor, decided_at = now() where diff_id = d.diff_id;
      v_skipped := v_skipped + 1;
      continue;
    end if;
    if d.field = 'price' then
      insert into ops_piece_changes(piece_id, field, old_value, new_value, source, actor) values (o.piece_id, 'price', o.price_uzs::text, d.colibri, 'colibri_review', p_actor);
      update ops_pieces set price_uzs = d.colibri::bigint, updated_at = now() where piece_id = o.piece_id;
    elsif d.field = 'size' then
      insert into ops_piece_changes(piece_id, field, old_value, new_value, source, actor) values (o.piece_id, 'size', o.size, d.colibri, 'colibri_review', p_actor);
      update ops_pieces set size = d.colibri, updated_at = now() where piece_id = o.piece_id;
    elsif d.field = 'barcode' then
      insert into ops_piece_changes(piece_id, field, old_value, new_value, source, actor) values (o.piece_id, 'barcode', o.barcode, d.colibri, 'colibri_review', p_actor);
      update ops_pieces set barcode = d.colibri, updated_at = now() where piece_id = o.piece_id;
    else
      insert into ops_piece_changes(piece_id, field, old_value, new_value, source, actor) values (o.piece_id, 'design', o.variant_id, d.colibri, 'colibri_review', p_actor);
      update ops_pieces set article = coalesce(d.colibri_data->>'article', article), model_id = d.colibri_data->>'model_id',
                            variant_id = d.colibri_data->>'variant_id', updated_at = now() where piece_id = o.piece_id;
    end if;
    update ops_colibri_diffs set status = 'taken', decided_by = p_actor, decided_at = now() where diff_id = d.diff_id;
    v_taken := v_taken + 1;
  end loop;
  return jsonb_build_object('kept', v_kept, 'taken', v_taken, 'skipped', v_skipped);
end $$;


--
-- Name: stk_diff_list(jsonb); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.stk_diff_list(p jsonb) RETURNS jsonb
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
  with open_all as (
    select d.diff_id, d.piece_id, o.brand, o.serial, o.article, d.field, d.ours, d.colibri, d.raised_at
      from ops_colibri_diffs d join ops_pieces o on o.piece_id = d.piece_id
     where d.status = 'open'),
  f as (
    select * from open_all a
     where (nullif(btrim(p->>'brand'), '') is null or a.brand = btrim(p->>'brand'))
       and (nullif(btrim(p->>'field'), '') is null or a.field = btrim(p->>'field'))),
  pg as (select greatest(coalesce(nullif(p->>'page', '')::int, 1), 1) n)
  select jsonb_build_object(
    'total', (select count(*) from f),
    'open_all', (select count(*) from open_all),
    'open_by_field', coalesce((select jsonb_object_agg(x.field, x.n) from (select field, count(*) n from open_all group by field) x), '{}'::jsonb),
    'brands', coalesce((select jsonb_agg(b order by b) from (select distinct brand b from open_all) x), '[]'::jsonb),
    'page', (select n from pg), 'per_page', 100,
    'rows', coalesce((select jsonb_agg(to_jsonb(r)) from (
               select * from f order by brand, serial, field, diff_id limit 100 offset ((select n from pg) - 1) * 100) r), '[]'::jsonb));
$$;


--
-- Name: stk_edit_options(uuid, text, text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.stk_edit_options(p_piece uuid, p_q text DEFAULT NULL::text, p_model text DEFAULT NULL::text) RETURNS jsonb
    LANGUAGE plpgsql STABLE SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
declare o ops_pieces%rowtype; v_q text := lower(btrim(coalesce(p_q, ''))); v_model text := btrim(coalesce(p_model, ''));
begin
  select * into o from ops_pieces where piece_id = p_piece;
  if not found then return jsonb_build_object('colours', '[]'::jsonb, 'designs', '[]'::jsonb, 'design_colours', '[]'::jsonb); end if;
  return jsonb_build_object(
    'colours', coalesce((select jsonb_agg(jsonb_build_object('variant_id', v.variant_id, 'colour_code', v.colour_code,
                  'colour_name_en', v.colour_name_en) order by v.sort_order, v.variant_id)
                from cat_variants v where v.model_id = o.model_id), '[]'::jsonb),
    'designs', case when length(v_q) < 2 then '[]'::jsonb else coalesce((
      select jsonb_agg(jsonb_build_object('model_id', d.model_id, 'article', d.article, 'model_name', d.model_name,
                  'collection', d.collection) order by d.article, d.model_id)
        from (select * from cat_models m where ops_brand_key(m.brand) = ops_brand_key(o.brand)
                 and (position(v_q in lower(m.article)) > 0 or position(v_q in lower(coalesce(m.model_name, ''))) > 0)
               order by m.article, m.model_id limit 20) d), '[]'::jsonb) end,
    'design_colours', case when v_model = '' then '[]'::jsonb else coalesce((
      select jsonb_agg(jsonb_build_object('variant_id', v.variant_id, 'colour_code', v.colour_code,
                  'colour_name_en', v.colour_name_en) order by v.sort_order, v.variant_id)
        from cat_variants v join cat_models m on m.model_id = v.model_id
       where v.model_id = v_model and ops_brand_key(m.brand) = ops_brand_key(o.brand)), '[]'::jsonb) end);
end $$;


--
-- Name: stk_export(jsonb); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.stk_export(p jsonb) RETURNS jsonb
    LANGUAGE plpgsql STABLE SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
declare
  v_col    text := split_part(coalesce(p->>'sort', ''), '.', 1);
  v_dir    text := case when split_part(coalesce(p->>'sort', ''), '.', 2) = 'desc' then 'desc' else 'asc' end;
  v_count  int;
begin
  if v_col not in ('serial', 'brand', 'article', 'state', 'since', 'price') then v_col := null; end if;
  select count(*) into v_count from stk_rows(p) b;
  if v_count > 5000 then
    raise exception 'too many rows to export (%); narrow the filters', v_count;
  end if;
  return coalesce((select jsonb_agg(r.j order by r.rn)
                     from (select (select case when coalesce((s.j->>'serial_pending')::boolean, false) then s.j || '{"serial":null}'::jsonb else s.j end
                                  from (select stk_row_json(b) j) s) j, row_number() over (order by
                                    case when v_dir = 'asc'  then stk_sort_text(v_col, b.serial, b.brand, b.article, null) end asc nulls last,
                                    case when v_dir = 'desc' then stk_sort_text(v_col, b.serial, b.brand, b.article, null) end desc nulls last,
                                    case when v_dir = 'asc'  then stk_sort_num(v_col, b.state, b.price_uzs, stk_arrived_sort(b.piece_id)) end asc nulls last,
                                    case when v_dir = 'desc' then stk_sort_num(v_col, b.state, b.price_uzs, stk_arrived_sort(b.piece_id)) end desc nulls last,
                                    b.brand, b.article nulls last, b.serial) rn
                             from stk_rows(p) b) r),
                  '[]'::jsonb);
end $$;


--
-- Name: stk_facet_values(jsonb, text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.stk_facet_values(p jsonb, p_col text) RETURNS jsonb
    LANGUAGE plpgsql STABLE SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
begin
  if p_col = 'brand' then
    return coalesce((select jsonb_agg(jsonb_build_object('value', t.brand, 'count', t.n) order by t.brand)
                       from (select b.brand, count(*) n from stk_rows(p, 'brand') b where b.brand is not null group by b.brand) t), '[]'::jsonb);
  elsif p_col = 'state' then
    return coalesce((select jsonb_agg(jsonb_build_object('value', t.state, 'count', t.n) order by stk_sort_num('state', t.state, null, null))
                       from (select b.state, count(*) n from stk_rows(p, 'state') b group by b.state) t), '[]'::jsonb);
  end if;
  raise exception 'That column has no checklist.';
end $$;


--
-- Name: stk_facets(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.stk_facets() RETURNS jsonb
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
  select jsonb_build_object(
    'brands', coalesce((select jsonb_agg(b order by b) from (select distinct brand b from ops_pieces) s), '[]'::jsonb),
    'categories', coalesce((select jsonb_agg(c order by c) from (
        select distinct m.retail_category c from ops_pieces o join cat_models m on m.model_id = o.model_id
         where m.retail_category is not null) s), '[]'::jsonb));
$$;


--
-- Name: stk_fill_card(text, jsonb); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.stk_fill_card(p_variant text, r jsonb) RETURNS integer
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $_$
declare
  c jsonb := coalesce(r->'colibri', '{}'::jsonb); x jsonb := coalesce(r->'extra', '{}'::jsonb);
  v_cat text; v_g text; n int; v_have text[]; v_bkey text; v_coll text; v_brand text;
  v_name_ru text; v_name_en text; v_mname text; v_metal text; v_fine text; v_weight text; v_stones text; v_carat text; v_cert text;
  v_diam text; v_mov text; v_cmat text; v_sub text;
begin
  -- the design's category and brand, and the mirrored keys its own columns already hold
  select m.category, m.brand,
         array_remove(array[case when btrim(coalesce(m.name_en, '')) <> '' then 'name_en' end,
                            case when btrim(coalesce(m.name_ru, '')) <> '' then 'name_ru' end,
                            case when btrim(coalesce(m.model_name, '')) <> '' then 'model_name' end,
                            case when btrim(coalesce(m.collection, '')) <> '' then 'collection' end,
                            case when btrim(coalesce(m.subcategory, '')) <> '' then 'subcategory' end], null)
    into v_cat, v_brand, v_have
    from cat_variants v join cat_models m on m.model_id = v.model_id where v.variant_id = p_variant;
  if v_cat is null then return 0; end if;
  -- F5: the collection, in the brand's existing spelling (looked up only when the card can take it)
  v_coll := coalesce(stk_cell(x->>'collection'), stk_cell(c->>'Наименование коллекции'));
  if v_coll is not null and not ('collection' = any(v_have)) then
    v_bkey := ops_brand_key(v_brand);
    v_coll := stk_brand_collection(v_bkey, v_coll);
  end if;
  -- gender by its first letter, case folded (Cyrillic too); anything else is skipped
  v_g := stk_fold_word(c->>'Пол');
  v_g := case when v_g like 'ж%' or v_g like 'w%' or v_g like 'f%' then 'women'
              when v_g like 'м%' or v_g like 'm%' then 'men'
              when v_g like 'у%' or v_g like 'u%' then 'unisex' end;
  -- F4: the design's own gender (what the gender filters read; the values a Catalogue load writes), only when it has none
  if v_g is not null then
    update cat_models m set gender = v_g, updated_at = now()
      from cat_variants v where v.variant_id = p_variant and m.model_id = v.model_id and m.gender is null;
  end if;
  v_name_ru := stk_cell(c->>'Наименование товара (рус)'); v_name_en := stk_cell(c->>'Наименование товара (англ)');
  v_mname := stk_cell(x->>'model_name'); v_metal := stk_cell(x->>'metal'); v_fine := stk_cell(x->>'metal_purity');
  v_weight := stk_cell(x->>'metal_weight_g'); v_stones := coalesce(stk_cell(x->>'stones'), stk_cell(c->>'Камни'));
  v_carat := stk_cell(c->>'Вес, каратность и качество камней'); v_cert := stk_cell(x->>'certificate_no');
  v_diam := stk_cell(c->>'Диаметр'); v_mov := stk_cell(c->>'Механизм'); v_cmat := stk_cell(c->>'Материал'); v_sub := stk_cell(x->>'subcategory');
  insert into cat_overlay(variant_id, key, value, value_num, source, previous, flag)
  select p_variant, s.key, s.value,
         -- a number (dot or comma decimal), optionally followed by a plain unit: its value; else none
         case when s.key in ('metal_weight_g', 'case_diameter_mm') and s.value ~* '^[0-9]+([.,][0-9]+)?\s*(г|гр|g|gr|мм|mm)?\.?$'
              then replace(substring(s.value from '^[0-9]+(?:[.,][0-9]+)?'), ',', '.')::numeric end,
         'upload', null, 'unconfirmed'
    from (values
      (1, 'name_ru', v_name_ru),
      (2, 'name_en', v_name_en),
      (3, 'model_name', v_mname),
      (4, 'collection', v_coll),
      (5, 'gender', v_g),
      (6, 'metal', v_metal),
      (7, 'fineness', v_fine),
      (8, 'metal_weight_g', v_weight),
      (9, 'stones', v_stones),
      (10, 'total_stone_carat', v_carat),
      (11, 'certificate', v_cert),
      (12, 'case_diameter_mm', v_diam),
      (13, 'movement_type', v_mov),
      (14, 'case_material', v_cmat),
      (15, 'subcategory', v_sub)) s(ord, key, value)
    join cat_expected_keys e on e.category = v_cat and e.key = s.key
   where s.value is not null
     and not (s.key = any(v_have))
     and not exists (select 1 from cat_attributes a where a.variant_id = p_variant and a.key = s.key)
     and not exists (select 1 from cat_overlay o where o.variant_id = p_variant and o.key = s.key)
   order by s.ord
  on conflict (variant_id, key) do nothing;
  get diagnostics n = row_count;
  return n;
end $_$;


--
-- Name: stk_fold_word(text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.stk_fold_word(p text) RETURNS text
    LANGUAGE plpgsql IMMUTABLE SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
declare v text := lower(stk_cell(p));
  up constant text[] := '{А,Б,В,Г,Д,Е,Ё,Ж,З,И,Й,К,Л,М,Н,О,П,Р,С,Т,У,Ф,Х,Ц,Ч,Ш,Щ,Ъ,Ы,Ь,Э,Ю,Я}'; lo constant text[] := '{а,б,в,г,д,е,ё,ж,з,и,й,к,л,м,н,о,п,р,с,т,у,ф,х,ц,ч,ш,щ,ъ,ы,ь,э,ю,я}';
begin
  if v is null then return null; end if;
  for i in 1 .. array_length(up, 1) loop v := replace(v, up[i], lo[i]); end loop;
  return regexp_replace(v, '\s+', ' ', 'g');
end $$;


--
-- Name: stk_id_safe(text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.stk_id_safe(p text) RETURNS text
    LANGUAGE sql IMMUTABLE
    SET search_path TO 'public', 'pg_temp'
    AS $$
  select nullif(regexp_replace(regexp_replace(btrim(coalesce(p, '')), '\s+', '-', 'g'), '["''\\]', '', 'g'), '')
$$;


--
-- Name: stk_import(jsonb, text, boolean); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.stk_import(p jsonb, p_actor text, p_apply boolean) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    SET jit TO 'off'
    AS $_$
declare
  r jsonb; x jsonb; v_brand text; v_serial text; v_article text; v_n int; v_piece uuid; v_have text; v_err jsonb; v_res jsonb;
  v_rows jsonb := '[]'::jsonb; n_update int := 0; n_pending int := 0; n_error int := 0; n_same int := 0; v_file text := left(coalesce(p->>'file_name', 'upload'), 200);
  v_applied boolean := false; v_from_pending int := 0; k text; v_d date;
  v_price bigint; v_old bigint; v_state text; v_pc jsonb; v_des jsonb; n_create int := 0; n_reprice int := 0;
  v_status text; v_shipment text; v_shipf text; v_size text; v_key text; v_idx int; v_groups jsonb := '{}'::jsonb; v_plan text[] := '{}'; v_i int;
  n_transit int := 0; v_nd jsonb; v_new_models text[] := '{}'; v_new_brands text[] := '{}'; v_newrow jsonb;
  n_arrived int := 0; v_arrive boolean; v_claims jsonb := '{}'::jsonb;
  v_nc jsonb; v_new_colours text[] := '{}'; v_colour_models text[] := '{}'; v_pdes jsonb[] := '{}'; v_rowdes jsonb; v_kind text; v_tmp text;
  v_ocount jsonb := '{}'::jsonb; v_ord boolean; n_order int := 0; n_off int := 0; v_order_models text[] := '{}'; v_order_new text[] := '{}'; v_piece_new text[] := '{}';
  n_fill int := 0;
  v_odes jsonb[] := '{}'; v_j int; n_ordrows int := 0;
  -- ord_5: each row's answer (made one array at the end), status and order key (found once, in the pre-pass); the
  -- colours to mark and the designs whose card the rows filled (applied once, after pass 2)
  v_rowsa jsonb[] := '{}'; v_stat text[] := '{}'; v_rkeys text[] := '{}'; v_mark_var text[] := '{}'; v_mark_price bigint[] := '{}';
  v_mark_size text[] := '{}'; v_fill_models text[] := '{}'; v_f int;
begin
  if not ops_has_right(p_actor, 'manage_stock') then raise exception 'Your account cannot change stock.'; end if;
  if jsonb_typeof(p->'rows') is distinct from 'array' or jsonb_array_length(p->'rows') = 0 then raise exception 'The file has no rows.'; end if;
  if jsonb_array_length(p->'rows') > 2000 then raise exception 'The file has more than 2 000 rows. Split it.'; end if;
  -- one apply at a time: a second waits here, then its pass 1 sees what the first created
  if p_apply then perform pg_advisory_xact_lock(hashtext('stk_import')); end if;
  -- the new designs of this call only (stk_new_design keeps them there so rows of one design agree)
  if to_regclass('pg_temp._stk_new_designs') is not null then
    delete from _stk_new_variants where true;
    delete from _stk_new_designs where true;
  end if;
  -- ord_5: what pass 1 looks up in the Catalogue (a brand's spelling, a collection's), once per call: pass 1 changes
  -- nothing there. The table exists only during pass 1 (stk_new_design and stk_brand_collection use it then).
  if to_regclass('pg_temp._stk_pass1_memo') is null then
    create temp table _stk_pass1_memo(kind text, k1 text, k2 text, val text, primary key (kind, k1, k2)) on commit drop;
  else
    delete from _stk_pass1_memo where true;
  end if;

  -- the to-order and off-order rows: at most 500 a file; each one's design and colour is found once, here (v_odes,
  -- by row), and pass 1 uses it; the colours they name: two rows naming one colour are both errors (order_repeated)
  for r in select * from jsonb_array_elements(p->'rows') loop
    v_tmp := null;
    begin v_status := stk_row_status(r);
    exception when raise_exception then v_status := null; v_tmp := '!' || sqlerrm;
    end;
    v_stat := v_stat || coalesce(v_tmp, v_status);   -- pass 1 and pass 2 read it (an error: '!' and its code)
    v_des := null; v_key := null;
    if v_status in ('to_order', 'off_order') then
      n_ordrows := n_ordrows + 1;
      if n_ordrows > 500 then raise exception 'The file has more than 500 to-order rows. Split it.'; end if;
      v_brand := stk_cell(r->'colibri'->>'Бренд'); v_article := stk_cell(r->'colibri'->>'Артикул');
      v_des := stk_row_design(v_brand, v_article, r);
      v_key := stk_order_key(v_brand, v_article, r, v_des);
    end if;
    v_odes := array_append(v_odes, v_des);
    v_rkeys := v_rkeys || v_key;
  end loop;
  -- how many rows name each colour
  select coalesce(jsonb_object_agg(g.k, g.n), '{}'::jsonb) into v_ocount
    from (select u.ok k, count(*) n from unnest(v_rkeys) u(ok) where u.ok is not null group by u.ok) g;
  v_status := null; v_key := null; v_des := null; v_brand := null; v_article := null; v_j := 0;

  -- pass 1: check every row (pass 2 applies only when none is in error); v_plan keeps each row's outcome for pass 2,
  -- v_pdes the design a row that creates a piece was found to have
  for r in select * from jsonb_array_elements(p->'rows') loop
    v_j := v_j + 1;
    x := coalesce(r->'extra', '{}'::jsonb);
    v_brand := stk_cell(r->'colibri'->>'Бренд'); v_serial := stk_cell(r->'colibri'->>'Серийный номер'); v_article := stk_cell(r->'colibri'->>'Артикул');
    v_shipment := stk_cell(x->>'shipment'); v_shipf := stk_fold_word(v_shipment); v_size := stk_cell(r->'colibri'->>'Размер');
    v_err := '[]'::jsonb; v_res := null; v_piece := null; v_status := null; v_arrive := false; v_rowdes := null;
    if v_brand is null then v_err := v_err || '[{"code":"no_brand"}]'::jsonb; end if;
    v_status := v_stat[v_j];
    if v_status like '!%' then v_err := v_err || jsonb_build_array(jsonb_build_object('code', substr(v_status, 2))); v_status := null; end if;
    v_ord := coalesce(v_status in ('to_order', 'off_order'), false);
    if v_ord then
      -- a to-order (or off-order) row is a design, not a piece: no serial, no shipment
      if v_serial is not null then v_err := v_err || '[{"code":"order_has_serial"}]'::jsonb; end if;
      if v_shipment is not null then v_err := v_err || '[{"code":"order_has_shipment"}]'::jsonb; end if;
    elsif v_serial is null then
      -- a piece in transit may come without its serial, but then it needs its shipment
      if v_status = 'in_stock' then v_err := v_err || '[{"code":"no_serial"}]'::jsonb;
      elsif v_status = 'in_transit' and v_shipment is null then v_err := v_err || '[{"code":"no_shipment"}]'::jsonb;
      end if;
    end if;
    if v_article is null then v_err := v_err || '[{"code":"no_article"}]'::jsonb; end if;
    -- without a serial the row cannot wait for Colibri: a design or colour that cannot be told is an error;
    -- a design the Catalogue does not have, or a new colour of a one-colour design, is created from the row
    -- (or the reason it cannot be is the error)
    v_des := null; v_nd := null; v_nc := null;
    if v_serial is null and v_status = 'in_transit' and v_shipment is not null and v_brand is not null and v_article is not null then
      v_des := stk_row_design(v_brand, v_article, r);
      if v_des->>'reason' = 'no_design' then
        v_nd := stk_new_design(v_brand, v_article, r, p_actor, false);
        if v_nd ? 'errors' then v_err := v_err || (v_nd->'errors'); v_nd := null; else v_des := v_nd; end if;
      elsif v_des->>'reason' = 'new_colour' then
        v_nc := stk_new_colour(v_des->>'model_id', r, false);
        if v_nc ? 'errors' then v_err := v_err || (v_nc->'errors'); v_nc := null; else v_des := v_nc; end if;
      elsif not v_des ? 'variant_id' then v_err := v_err || jsonb_build_array(jsonb_build_object('code', v_des->>'reason'));
      end if;
    end if;
    -- a to-order row finds its design and colour as a serial-less row in transit does (and creates them the same way);
    -- an off-order row only finds them: a design or colour the Catalogue does not have is order_not_found
    if v_ord and v_serial is null and v_shipment is null and v_brand is not null and v_article is not null then
      v_des := v_odes[v_j];   -- found once, before pass 1
      if v_status = 'to_order' then
        if v_des->>'reason' = 'no_design' then
          v_nd := stk_new_design(v_brand, v_article, r, p_actor, false);
          if v_nd ? 'errors' then v_err := v_err || (v_nd->'errors'); v_nd := null; else v_des := v_nd; end if;
        elsif v_des->>'reason' = 'new_colour' then
          v_nc := stk_new_colour(v_des->>'model_id', r, false);
          if v_nc ? 'errors' then v_err := v_err || (v_nc->'errors'); v_nc := null; else v_des := v_nc; end if;
        elsif not v_des ? 'variant_id' then v_err := v_err || jsonb_build_array(jsonb_build_object('code', v_des->>'reason'));
        end if;
      elsif v_des->>'reason' in ('no_design', 'new_colour')
            or (v_des->>'reason' = 'colour_unclear'
                and (v_des->>'model_id' is null
                     or (stk_cell(r->'colibri'->>'Код цвета') is not null
                         and not exists (select 1 from cat_variants cv where cv.model_id = v_des->>'model_id'
                                           and upper(btrim(cv.colour_code)) = upper(stk_cell(r->'colibri'->>'Код цвета')))))) then
        v_err := v_err || '[{"code":"order_not_found"}]'::jsonb;
      elsif not v_des ? 'variant_id' then v_err := v_err || jsonb_build_array(jsonb_build_object('code', v_des->>'reason'));
      end if;
      if coalesce((v_ocount->>v_rkeys[v_j])::int, 0) > 1 then
        v_err := v_err || '[{"code":"order_repeated"}]'::jsonb;   -- another row of the file names this colour too
      end if;
    end if;
    if stk_cell(x->>'hs_code') is not null and stk_cell(x->>'hs_code') !~ '^\d{10}$' then v_err := v_err || '[{"code":"bad_hs"}]'::jsonb; end if;
    if stk_cell(x->>'ikpu') is not null and stk_cell(x->>'ikpu') !~ '^\d{17}$' then v_err := v_err || '[{"code":"bad_ikpu"}]'::jsonb; end if;
    foreach k in array array['invoice_date', 'arrival_date', 'shipped_on'] loop
      if stk_cell(x->>k) is not null then
        begin
          if stk_cell(x->>k) !~ '^\d{4}-\d{2}-\d{2}$' then raise exception 'x'; end if;
          v_d := stk_cell(x->>k)::date;
        exception when others then v_err := v_err || jsonb_build_array(jsonb_build_object('code', 'bad_date', 'field', k));
        end;
      end if;
    end loop;
    v_price := null;
    begin v_price := stk_row_price(r);
    exception when others then v_err := v_err || '[{"code":"bad_price"}]'::jsonb;
    end;
    if v_ord then
      null;   -- no piece: the serial checks below are a piece's (a serial on this row is order_has_serial already)
    elsif v_serial is not null and (upper(v_serial) ~ '^T-\d{6}$'
         or exists (select 1 from ops_pieces t where t.temp_serial is not null and upper(btrim(t.temp_serial)) = upper(v_serial))) then
      -- a temporary number (a piece's own, or shaped like one) is not a serial: the row would find or create the wrong piece
      v_err := v_err || '[{"code":"temp_serial"}]'::jsonb;
    elsif v_brand is not null and v_serial is not null then
      if (select count(*) from jsonb_array_elements(p->'rows') y
           where ops_brand_key(stk_cell(y->'colibri'->>'Бренд')) = ops_brand_key(v_brand)
             and upper(stk_cell(y->'colibri'->>'Серийный номер')) = upper(v_serial)) > 1 then
        v_err := v_err || '[{"code":"serial_repeated"}]'::jsonb;
      end if;
      select count(*), (array_agg(o.piece_id))[1], (array_agg(o.article))[1] into v_n, v_piece, v_have from ops_pieces o
       where ops_brand_key(o.brand) = ops_brand_key(v_brand) and upper(btrim(o.serial)) = upper(v_serial);
      if v_n > 1 then v_err := v_err || '[{"code":"serial_ambiguous"}]'::jsonb; v_piece := null;
      elsif v_n = 1 and v_article is not null and v_have is not null
            and not stk_same_reference(v_piece, v_brand, v_article, r) then
        -- the serial is already on a piece of another reference: almost always a typing error in the file
        v_err := v_err || jsonb_build_array(jsonb_build_object('code', 'serial_other_reference', 'on_file', v_have));
      end if;
    end if;

    -- a row in stock with a serial we do not hold and its shipment: a piece of that shipment, brand, colour and size
    -- still in transit without its serial is this one. It takes the serial and arrives (the oldest first; one piece
    -- per row of the file); with no such piece left, the row creates a piece as before.
    if jsonb_array_length(v_err) = 0 and v_serial is not null and v_piece is null and v_status = 'in_stock' and v_shipment is not null then
      v_des := stk_row_design(v_brand, v_article, r);
      if v_des ? 'variant_id' then
        v_key := concat_ws('|', ops_brand_key(v_brand), v_shipf, v_des->>'variant_id', v_size);
        v_idx := coalesce((v_claims->>v_key)::int, 0) + 1;
        select o.piece_id into v_piece from ops_pieces o
         where o.serial_pending and o.state = 'in_transit' and stk_fold_word(o.shipment) = v_shipf and ops_brand_key(o.brand) = ops_brand_key(v_brand)
           and o.model_id = v_des->>'model_id' and o.variant_id = v_des->>'variant_id' and o.size is not distinct from v_size
         order by o.created_at, o.piece_id offset v_idx - 1 limit 1;
        if v_piece is not null then v_claims := v_claims || jsonb_build_object(v_key, v_idx); end if;
      end if;
    end if;

    if jsonb_array_length(v_err) > 0 then
      n_error := n_error + 1;
      v_plan := v_plan || 'error'::text;
      v_rowsa := v_rowsa || (jsonb_build_object('row', r->'row', 'brand', v_brand, 'serial', v_serial, 'article', v_article, 'status', 'error', 'errors', v_err));
    elsif v_status = 'to_order' then
      -- the mark on the colour: 'same' when the colour is marked with this price and these sizes already
      v_rowdes := v_des;
      if v_nd is null and v_nc is null
         and exists (select 1 from cat_variants cv where cv.variant_id = v_des->>'variant_id' and cv.to_order
                       and cv.order_price_uzs is not distinct from v_price and cv.order_sizes is not distinct from v_size) then
        n_same := n_same + 1;
        v_plan := v_plan || 'same'::text;
        v_rowsa := v_rowsa || (jsonb_build_object('row', r->'row', 'brand', v_brand, 'serial', v_serial, 'article', v_article, 'status', 'same',
                                                'model_id', v_des->>'model_id', 'variant_id', v_des->>'variant_id'));
      else
        n_order := n_order + 1;
        v_kind := case when v_nd is not null then 'order_new' when v_nc is not null then 'order_colour' else 'order' end;
        v_plan := v_plan || v_kind;
        v_newrow := jsonb_build_object('new_design', v_nd is not null) || case when v_nd is not null then jsonb_build_object('new_brand', v_nd->'new_brand') else '{}'::jsonb end
                    || case when v_nc is not null then '{"new_colour":true}'::jsonb else '{}'::jsonb end;
        if v_nd is not null then
          v_new_models := v_new_models || (v_nd->>'model_id'); v_order_new := v_order_new || (v_nd->>'model_id');
          if (v_nd->>'new_brand')::boolean then v_new_brands := v_new_brands || ops_brand_key(v_brand); end if;
        end if;
        if v_nc is not null then v_new_colours := v_new_colours || (v_nc->>'variant_id'); v_colour_models := v_colour_models || (v_nc->>'model_id'); end if;
        v_rowsa := v_rowsa || (jsonb_build_object('row', r->'row', 'brand', v_brand, 'serial', v_serial, 'article', v_article, 'status', 'order',
                                                'model_id', v_des->>'model_id', 'variant_id', v_des->>'variant_id',
                                                'order_price_uzs', v_price, 'order_sizes', v_size) || v_newrow);
      end if;
    elsif v_status = 'off_order' then
      -- the mark comes off: 'same' when the colour is not marked
      v_rowdes := v_des;
      if exists (select 1 from cat_variants cv where cv.variant_id = v_des->>'variant_id' and cv.to_order) then
        n_off := n_off + 1;
        v_plan := v_plan || 'order_off'::text;
        v_rowsa := v_rowsa || (jsonb_build_object('row', r->'row', 'brand', v_brand, 'serial', v_serial, 'article', v_article, 'status', 'order_off',
                                                'model_id', v_des->>'model_id', 'variant_id', v_des->>'variant_id'));
      else
        n_same := n_same + 1;
        v_plan := v_plan || 'same'::text;
        v_rowsa := v_rowsa || (jsonb_build_object('row', r->'row', 'brand', v_brand, 'serial', v_serial, 'article', v_article, 'status', 'same',
                                                'model_id', v_des->>'model_id', 'variant_id', v_des->>'variant_id'));
      end if;
    elsif v_serial is null then
      -- in transit without a serial (its design and colour are clear, or pass 1 made it an error). Rows of one brand,
      -- shipment, colour (the resolved variant) and size: as many as we created with a temporary number for that
      -- shipment (whatever became of them since, unless never received) are the same pieces; the rest create pieces.
      v_key := concat_ws('|', ops_brand_key(v_brand), v_shipf, v_des->>'variant_id', v_size);
      v_idx := coalesce((v_groups->>v_key)::int, 0) + 1;
      v_groups := v_groups || jsonb_build_object(v_key, v_idx);
      select count(*) into v_n from ops_pieces o
       where o.temp_serial is not null and stk_fold_word(o.shipment) = v_shipf and ops_brand_key(o.brand) = ops_brand_key(v_brand)
         and o.model_id = v_des->>'model_id' and o.variant_id = v_des->>'variant_id' and o.size is not distinct from v_size
         and o.state <> 'not_received';
      if v_idx <= v_n then
        n_same := n_same + 1;
        v_plan := v_plan || 'same'::text;
        v_rowsa := v_rowsa || (jsonb_build_object('row', r->'row', 'brand', v_brand, 'serial', v_serial, 'article', v_article, 'status', 'same',
                                                'shipment', v_shipment));
      else
        n_create := n_create + 1; n_transit := n_transit + 1;
        v_kind := case when v_nd is not null then 'new' when v_nc is not null then 'colour' else 'create' end;
        v_plan := v_plan || v_kind; v_rowdes := v_des;
        v_newrow := jsonb_build_object('new_design', v_nd is not null) || case when v_nd is not null then jsonb_build_object('new_brand', v_nd->'new_brand') else '{}'::jsonb end
                    || case when v_nc is not null then '{"new_colour":true}'::jsonb else '{}'::jsonb end;
        if v_nd is not null then
          v_new_models := v_new_models || (v_nd->>'model_id'); v_piece_new := v_piece_new || (v_nd->>'model_id');
          if (v_nd->>'new_brand')::boolean then v_new_brands := v_new_brands || ops_brand_key(v_brand); end if;
        end if;
        if v_nc is not null then v_new_colours := v_new_colours || (v_nc->>'variant_id'); v_colour_models := v_colour_models || (v_nc->>'model_id'); end if;
        v_rowsa := v_rowsa || (jsonb_build_object('row', r->'row', 'brand', v_brand, 'serial', v_serial, 'article', v_article, 'status', 'create',
                                                'model_id', v_des->>'model_id', 'variant_id', v_des->>'variant_id', 'price_uzs', v_price,
                                                'state', v_status, 'serial_pending', true, 'shipment', v_shipment) || v_newrow);
      end if;
    elsif v_piece is null then
      -- a serial we do not hold. A design we know, with its colour clear: the row creates the piece. A design the
      -- Catalogue does not have, or a new colour of a one-colour design: the row creates it too. Otherwise it waits for
      -- the piece to arrive from Colibri, as before, and says why (no category on a new design: no_design, as before;
      -- else the reason it cannot be created).
      v_des := stk_row_design(v_brand, v_article, r); v_nd := null; v_nc := null;
      if v_des->>'reason' = 'no_design' then
        v_nd := stk_new_design(v_brand, v_article, r, p_actor, false);
        if v_nd ? 'errors' then
          if v_nd->'errors'->0->>'code' <> 'design_needs_category' then v_des := jsonb_build_object('reason', v_nd->'errors'->0->>'code'); end if;
          v_nd := null;
        else v_des := v_nd;
        end if;
      elsif v_des->>'reason' = 'new_colour' then
        v_nc := stk_new_colour(v_des->>'model_id', r, false);
        if v_nc ? 'errors' then v_des := jsonb_build_object('reason', v_nc->'errors'->0->>'code'); v_nc := null; else v_des := v_nc; end if;
      end if;
      if v_des ? 'variant_id' then
        n_create := n_create + 1;
        if v_status = 'in_transit' then n_transit := n_transit + 1; end if;
        v_kind := case when v_nd is not null then 'new' when v_nc is not null then 'colour' else 'create' end;
        v_plan := v_plan || v_kind; v_rowdes := v_des;
        v_newrow := jsonb_build_object('new_design', v_nd is not null) || case when v_nd is not null then jsonb_build_object('new_brand', v_nd->'new_brand') else '{}'::jsonb end
                    || case when v_nc is not null then '{"new_colour":true}'::jsonb else '{}'::jsonb end;
        if v_nd is not null then
          v_new_models := v_new_models || (v_nd->>'model_id'); v_piece_new := v_piece_new || (v_nd->>'model_id');
          if (v_nd->>'new_brand')::boolean then v_new_brands := v_new_brands || ops_brand_key(v_brand); end if;
        end if;
        if v_nc is not null then v_new_colours := v_new_colours || (v_nc->>'variant_id'); v_colour_models := v_colour_models || (v_nc->>'model_id'); end if;
        v_rowsa := v_rowsa || (jsonb_build_object('row', r->'row', 'brand', v_brand, 'serial', v_serial, 'article', v_article, 'status', 'create',
                                                'model_id', v_des->>'model_id', 'variant_id', v_des->>'variant_id', 'price_uzs', v_price,
                                                'state', v_status, 'serial_pending', false) || v_newrow);
      else
        n_pending := n_pending + 1;
        v_plan := v_plan || 'pending'::text;
        v_rowsa := v_rowsa || (jsonb_build_object('row', r->'row', 'brand', v_brand, 'serial', v_serial, 'article', v_article, 'status', 'pending', 'reason', v_des->>'reason'));
      end if;
    else
      v_res := stk_import_row(v_piece, r, v_file, false);
      -- a retail price in the file that differs from the piece's: the piece is repriced (never one that has left stock)
      select o.price_uzs, o.state into v_old, v_state from ops_pieces o where o.piece_id = v_piece;
      v_pc := case when v_price is not null and v_state not in ('sold', 'not_received') and v_price is distinct from v_old
                   then jsonb_build_object('old', v_old, 'new', v_price) end;
      if v_pc is not null then n_reprice := n_reprice + 1; end if;
      -- a row in stock for a piece in transit: the piece arrives (a row in transit never takes a piece back to transit)
      v_arrive := v_status = 'in_stock' and v_state = 'in_transit';
      if v_arrive then n_arrived := n_arrived + 1; end if;
      if not v_arrive and v_pc is null and v_res->'changes' = '{"colibri_new":0,"colibri_changed":0,"details":0,"receipt":null,"brand_code":false,"hs_code":false,"ikpu":false}'::jsonb then
        n_same := n_same + 1;
        v_plan := v_plan || 'same'::text;
        v_rowsa := v_rowsa || (jsonb_build_object('row', r->'row', 'brand', v_brand, 'serial', v_serial, 'article', v_article, 'status', 'same', 'piece_id', v_piece, 'warnings', v_res->'warnings'));
      else
        n_update := n_update + 1;
        -- an arrival names its piece: pass 2 finds a piece without its serial by this, not by the row's serial
        v_plan := v_plan || case when v_arrive then 'arrive:' || v_piece::text else 'update' end;
        v_rowsa := v_rowsa || (jsonb_build_object('row', r->'row', 'brand', v_brand, 'serial', v_serial, 'article', v_article, 'status', 'update', 'piece_id', v_piece)
                                              || v_res || case when v_pc is not null then jsonb_build_object('price', v_pc) else '{}'::jsonb end
                                              || case when v_arrive then '{"arrives":true}'::jsonb else '{}'::jsonb end);
      end if;
    end if;
    v_pdes := array_append(v_pdes, v_rowdes);
  end loop;

  -- pass 2
  if p_apply then
    if n_error > 0 then raise exception 'The file has % row(s) with errors. Nothing was loaded: fix them and upload again.', n_error; end if;
    drop table pg_temp._stk_pass1_memo;   -- pass 2 writes the Catalogue: no more pass-1 lookups
    for r, v_i in select e.value, e.ord from jsonb_array_elements(p->'rows') with ordinality e(value, ord) loop
      x := coalesce(r->'extra', '{}'::jsonb);
      v_brand := stk_cell(r->'colibri'->>'Бренд'); v_serial := stk_cell(r->'colibri'->>'Серийный номер');
      v_status := v_stat[v_i]; v_piece := null;
      if v_plan[v_i] in ('order', 'order_new', 'order_colour') then
        -- a to-order row: the design or colour is created as pass 1 planned (once for all its rows), then the colour is
        -- marked; no piece
        v_article := stk_cell(r->'colibri'->>'Артикул');
        v_des := case v_plan[v_i] when 'order_new' then stk_new_design(v_brand, v_article, r, p_actor, true)
                                  when 'order_colour' then stk_new_colour(v_pdes[v_i]->>'model_id', r, true)
                                  else v_pdes[v_i] end;
        if not coalesce(v_des ? 'variant_id', false)
           or not exists (select 1 from cat_variants cv where cv.variant_id = v_des->>'variant_id' and cv.model_id = v_des->>'model_id') then
          raise exception 'Row %: the design the preview found cannot be told now (%). Nothing was loaded: upload again.', r->>'row', v_des;
        end if;
        -- the mark: set for all the file's colours at once after this loop (nothing in the loop reads it)
        v_mark_var := v_mark_var || (v_des->>'variant_id'); v_mark_price := v_mark_price || stk_row_price(r);
        v_mark_size := v_mark_size || stk_cell(r->'colibri'->>'Размер');
        v_order_models := v_order_models || (v_des->>'model_id');
        v_f := stk_fill_card(v_des->>'variant_id', r);   -- the row's details fill the card's empty fields
        n_fill := n_fill + v_f;
        if v_f > 0 then v_fill_models := v_fill_models || (v_des->>'model_id'); end if;
        continue;
      elsif v_plan[v_i] = 'order_off' then
        update cat_variants cv set to_order = false, order_price_uzs = null, order_sizes = null, to_order_since = null, to_order_by = null,
               updated_at = now()
         where cv.variant_id = v_pdes[v_i]->>'variant_id';
        v_order_models := v_order_models || (v_pdes[v_i]->>'model_id');
        continue;
      elsif v_status in ('to_order', 'off_order') then
        continue;   -- 'same': nothing to do
      end if;
      if v_plan[v_i] like 'arrive:%' then
        -- the piece the preview named arrives (taking the row's serial when it had none yet)
        v_piece := substr(v_plan[v_i], 8)::uuid;
        perform ops_arrive_piece(v_piece, p_actor, v_serial, v_file, 'upload');
      elsif v_serial is not null then
        select (array_agg(o.piece_id))[1] into v_piece from ops_pieces o
         where ops_brand_key(o.brand) = ops_brand_key(v_brand) and upper(btrim(o.serial)) = upper(v_serial);
      end if;
      v_price := stk_row_price(r); v_article := stk_cell(r->'colibri'->>'Артикул');
      -- the plan of pass 1: a new design or colour is created (once for all its rows) before its piece; a known one
      -- is the design pass 1 found, so a colour this file creates does not change what another row of it means
      v_des := case when v_piece is not null then null
                    when v_plan[v_i] = 'new' then stk_new_design(v_brand, v_article, r, p_actor, true)
                    when v_plan[v_i] = 'colour' then stk_new_colour(v_pdes[v_i]->>'model_id', r, true)
                    when v_plan[v_i] = 'create' then v_pdes[v_i] end;
      if v_plan[v_i] = 'create' and v_piece is null
         and not exists (select 1 from cat_variants v where v.variant_id = v_des->>'variant_id' and v.model_id = v_des->>'model_id') then
        v_des := jsonb_build_object('reason', 'design_gone', 'model_id', v_des->>'model_id');
      end if;
      if v_plan[v_i] in ('create', 'new', 'colour') and v_piece is null and not coalesce(v_des ? 'variant_id', false) then
        raise exception 'Row %: the design the preview found cannot be told now (%). Nothing was loaded: upload again.', r->>'row', v_des;
      end if;
      if v_piece is not null then
        perform stk_import_row(v_piece, r, v_file, true);
        perform stk_apply_row_price(v_piece, r, p_actor);
      elsif v_serial is null and v_plan[v_i] not in ('create', 'new', 'colour') then
        -- a piece without its serial that we already hold: nothing to do
        null;
      elsif v_plan[v_i] in ('create', 'new', 'colour') then
        if v_plan[v_i] in ('create', 'colour') then
          -- F9: the first piece ever of a design the to-order rows created (made by the upload, never loaded from
          -- Colibri, not new, no piece yet) marks it new from now, so its card gets checked
          update cat_models m set is_new = true, new_since = now(), new_by = p_actor, updated_at = now()
           where m.model_id = v_des->>'model_id' and not m.is_new and m.new_since is not null and m.import_run is null
             and not exists (select 1 from ops_pieces o where o.model_id = m.model_id);
        end if;
        v_tmp := case when v_serial is null then 'T-' || lpad(nextval('ops_temp_serial_seq')::text, 6, '0') end;
        insert into ops_pieces(store_id, brand, serial, serial_pending, temp_serial, from_upload, article, model_id, variant_id, size, state, barcode,
                               price_uzs, shipment, shipped_on)
        select 1, m.brand, coalesce(v_serial, v_tmp), v_serial is null, v_tmp, true,
               m.article, m.model_id, v_des->>'variant_id', stk_cell(r->'colibri'->>'Размер'), v_status,
               stk_cell(r->'colibri'->>'Штрих Код'), v_price, stk_cell(x->>'shipment'), stk_cell(x->>'shipped_on')::date
          from cat_models m where m.model_id = v_des->>'model_id'
        returning piece_id into v_piece;
        insert into ops_piece_events(piece_id, from_state, to_state, reason, ref_kind, ref_id, actor)
          values (v_piece, null, v_status, case when v_status = 'in_transit' then 'shipped' else 'arrived' end, 'manual', v_file, p_actor);
        if v_price is not null then
          insert into ops_piece_changes(piece_id, field, old_value, new_value, source, actor) values (v_piece, 'price', null, v_price::text, 'upload', p_actor);
        end if;
        perform stk_import_row(v_piece, r, v_file, true);
        if v_plan[v_i] in ('new', 'colour') then
          v_f := stk_fill_card(v_des->>'variant_id', r);   -- a design or colour the row created: its details fill the card
          n_fill := n_fill + v_f;
          if v_f > 0 then v_fill_models := v_fill_models || (v_des->>'model_id'); end if;
        end if;
      else
        insert into ops_upload_pending(brand_key, serial_key, brand, serial, row, file_name, actor)
          values (ops_brand_key(v_brand), upper(v_serial), v_brand, v_serial, r, v_file, p_actor)
        on conflict (brand_key, serial_key) do update set row = excluded.row, file_name = excluded.file_name, actor = excluded.actor, created_at = now(),
          brand = excluded.brand, serial = excluded.serial;
      end if;
    end loop;
    -- the to-order marks, as row by row (a colour two rows name: the later row's price and sizes)
    if cardinality(v_mark_var) > 0 then
      update cat_variants cv set to_order = true, order_price_uzs = u.p, order_sizes = u.s,
             to_order_since = case when cv.to_order then cv.to_order_since else now() end, to_order_by = p_actor, updated_at = now()
        from (select distinct on (m.v) m.v, m.p, m.s from unnest(v_mark_var, v_mark_price, v_mark_size) with ordinality m(v, p, s, o)
               order by m.v, m.o desc) u
       where cv.variant_id = u.v;
    end if;
    v_applied := true;
    v_from_pending := stk_apply_pending();
    -- a design created only by to-order rows of this file is not marked new (its new_since stays, so Catalogue loads
    -- keep it); one a piece row of the file also created stays new
    if cardinality(v_order_new) > 0 then
      update cat_models set is_new = false
       where model_id = any(v_order_new) and not (model_id = any(v_piece_new)) and is_new;
    end if;
    -- new designs and colours, and changed marks: found by search and filters at once, with their counts and their
    -- to-order prices (as at the end of cat_load)
    if cardinality(v_new_models) + cardinality(v_colour_models) + cardinality(v_order_models) > 0 or n_fill > 0 then
      perform pg_advisory_xact_lock(hashtext('cat_refresh_stock'));
      -- ord_5: the marks first, then the counts (each sets the design's rank and hidden flag from the other's columns, so
      -- the end is the same either way; in this order a new design is not hidden by the first and shown again by the
      -- second)
      perform cat_refresh_to_order(array(select distinct unnest(v_order_models || v_new_models || v_colour_models)));
      if cardinality(v_new_models) + cardinality(v_colour_models) > 0 then
        perform cat_refresh_stock(array(select distinct unnest(v_new_models || v_colour_models)));
      end if;
      -- the rebuilds drop their scratch tables "if exists": keep their notices out of the upload's answer
      k := current_setting('client_min_messages');
      perform set_config('client_min_messages', 'warning', true);
      -- the details the rows wrote reach the card (cat_attributes, and the names on the design) before the rebuilds;
      -- its scratch table lives to the end of the transaction, and its own facet rebuild is the one just below
      if n_fill > 0 then
        drop table if exists pg_temp._ov_new;
        v_tmp := coalesce(current_setting('cat.skip_v2', true), 'off');
        perform set_config('cat.skip_v2', 'on', true);
        perform cat_apply_overlay(array(select distinct unnest(v_fill_models)));   -- ord_5: the designs the rows filled
        perform set_config('cat.skip_v2', v_tmp, true);
      end if;
      -- the search text and v1 facets of the designs this apply changed (F2: not the whole catalogue)
      perform cat_rebuild_search(array(select distinct unnest(v_order_models || v_new_models || v_colour_models)));
      perform cat_rebuild_facets(array(select distinct unnest(v_order_models || v_new_models || v_colour_models)));
      perform cat_rebuild_facets_v2_safe();
      perform set_config('client_min_messages', k, true);
    end if;
  end if;

  if not p_apply then drop table pg_temp._stk_pass1_memo; end if;
  return jsonb_build_object('applied', v_applied, 'file_name', v_file, 'rows', to_jsonb(v_rowsa),
    'summary', jsonb_build_object('rows', jsonb_array_length(p->'rows'), 'update', n_update, 'same', n_same, 'pending', n_pending, 'error', n_error,
                                   'create', n_create, 'repriced', n_reprice)
                 -- only when there is one, so the summary of a file without pieces in transit is the same as before
                 || case when n_transit > 0 then jsonb_build_object('in_transit', n_transit) else '{}'::jsonb end
                 || case when n_arrived > 0 then jsonb_build_object('arrived', n_arrived) else '{}'::jsonb end
                 || case when n_order > 0 then jsonb_build_object('to_order', n_order) else '{}'::jsonb end
                 || case when n_off > 0 then jsonb_build_object('off_order', n_off) else '{}'::jsonb end
                 || case when cardinality(v_new_models) > 0
                         then jsonb_build_object('new_designs', (select count(distinct m) from unnest(v_new_models) m)) else '{}'::jsonb end
                 || case when cardinality(v_new_brands) > 0
                         then jsonb_build_object('new_brands', (select count(distinct b) from unnest(v_new_brands) b)) else '{}'::jsonb end
                 || case when cardinality(v_new_colours) > 0
                         then jsonb_build_object('new_colours', (select count(distinct c) from unnest(v_new_colours) c)) else '{}'::jsonb end,
    'waiting', (select count(*) from ops_upload_pending));
end $_$;


--
-- Name: stk_import_row(uuid, jsonb, text, boolean); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.stk_import_row(p_piece uuid, r jsonb, p_file text, p_apply boolean) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
declare
  o ops_pieces%rowtype; x jsonb := coalesce(r->'extra', '{}'::jsonb); v_old jsonb; v_in jsonb; v_new int := 0; v_chg int := 0;
  v_details jsonb; v_det_n int := 0; v_rc text; v_code boolean := false; v_hs boolean := false; v_ikpu boolean := false;
  v_warn jsonb := '[]'::jsonb; rc ops_receipts%rowtype; m cat_models%rowtype; v_key text; v_rid bigint; k text;
  v_fields jsonb; v_fill boolean := false;
begin
  select * into o from ops_pieces where piece_id = p_piece;

  select coalesce(jsonb_object_agg(e.key, e.value), '{}'::jsonb) into v_in
    from jsonb_each(coalesce(r->'colibri', '{}'::jsonb)) e
   where e.value <> 'null'::jsonb and stk_cell(e.value #>> '{}') is not null;
  select c.data into v_old from ops_piece_colibri c where c.piece_id = p_piece;
  select count(*) filter (where v_old is null or not v_old ? e.key), count(*) filter (where v_old ? e.key and v_old->e.key is distinct from e.value)
    into v_new, v_chg from jsonb_each(v_in) e;
  if p_apply and v_new + v_chg > 0 then
    insert into ops_piece_colibri(piece_id, data, source_file) values (p_piece, v_in, p_file)
    on conflict (piece_id) do update set data = ops_piece_colibri.data || excluded.data, source_file = excluded.source_file, loaded_at = now();
  end if;

  select coalesce(jsonb_object_agg(e.key, stk_cell(e.value #>> '{}')), '{}'::jsonb) into v_details
    from jsonb_each(x) e
   where e.key in ('category', 'subcategory', 'metal', 'metal_purity', 'metal_weight_g', 'stones', 'certificate_no', 'name_uz', 'store')
     and stk_cell(e.value #>> '{}') is not null;
  select data into v_old from ops_piece_extra where piece_id = p_piece;
  select count(*) into v_det_n from jsonb_each(v_details) e where v_old is null or v_old->e.key is distinct from e.value;
  if p_apply and v_det_n > 0 then
    insert into ops_piece_extra(piece_id, data, source_file) values (p_piece, v_details, p_file)
    on conflict (piece_id) do update set data = ops_piece_extra.data || excluded.data, source_file = excluded.source_file, loaded_at = now();
  end if;

  if stk_cell(x->>'brand_barcode') is not null
     and not exists (select 1 from ops_piece_codes c where c.piece_id = p_piece and c.kind = 'brand' and c.code = stk_cell(x->>'brand_barcode')) then
    v_code := true;
    if p_apply then insert into ops_piece_codes(piece_id, code, kind) values (p_piece, stk_cell(x->>'brand_barcode'), 'brand'); end if;
  end if;

  v_fields := jsonb_strip_nulls(jsonb_build_object('supplier', stk_cell(x->>'supplier'), 'contract', stk_cell(x->>'contract'),
    'invoice_no', stk_cell(x->>'invoice_no'), 'invoice_date', stk_cell(x->>'invoice_date'), 'currency', stk_cell(x->>'currency'),
    'arrival_date', stk_cell(x->>'arrival_date'), 'customs_decl', stk_cell(x->>'customs_decl')));
  if v_fields <> '{}'::jsonb then
    v_rid := o.receipt_id;
    if v_rid is null and v_fields ? 'supplier' and v_fields ? 'invoice_no' then
      v_key := lower(v_fields->>'supplier') || '|' || lower(v_fields->>'invoice_no');
      select receipt_id into v_rid from ops_receipts where invoice_key = v_key;
    end if;
    if v_rid is null then
      v_rc := 'new';
      if p_apply then
        insert into ops_receipts(supplier, contract, invoice_no, invoice_date, currency, arrival_date, customs_decl, source_file, invoice_key)
          values (v_fields->>'supplier', v_fields->>'contract', v_fields->>'invoice_no', (v_fields->>'invoice_date')::date, v_fields->>'currency',
                  (v_fields->>'arrival_date')::date, v_fields->>'customs_decl', p_file, v_key)
          returning receipt_id into v_rid;
      end if;
    else
      select * into rc from ops_receipts where receipt_id = v_rid;
      -- the piece is not on this document yet: attaching it is a change even when the document needs no edit
      if o.receipt_id is null then v_rc := 'link'; end if;
      for k in select jsonb_object_keys(v_fields) loop
        if (to_jsonb(rc)->>k) is null then v_fill := true; if v_rc is null then v_rc := 'fill'; end if;
        elsif (to_jsonb(rc)->>k) <> (v_fields->>k) then
          v_warn := v_warn || jsonb_build_array(jsonb_build_object('code', 'receipt_differs', 'field', k, 'on_file', to_jsonb(rc)->>k));
        end if;
      end loop;
      if p_apply and v_fill then
        update ops_receipts set supplier = coalesce(supplier, v_fields->>'supplier'), contract = coalesce(contract, v_fields->>'contract'),
          invoice_no = coalesce(invoice_no, v_fields->>'invoice_no'), invoice_date = coalesce(invoice_date, (v_fields->>'invoice_date')::date),
          currency = coalesce(currency, v_fields->>'currency'), arrival_date = coalesce(arrival_date, (v_fields->>'arrival_date')::date),
          customs_decl = coalesce(customs_decl, v_fields->>'customs_decl')
         where receipt_id = v_rid;
      end if;
    end if;
    if p_apply and o.receipt_id is null and v_rid is not null then update ops_pieces set receipt_id = v_rid where piece_id = p_piece; end if;
  end if;

  if o.model_id is not null then
    select * into m from cat_models where model_id = o.model_id;
    if stk_cell(x->>'hs_code') is not null then
      if m.hs_code is null then v_hs := true;
      elsif m.hs_code <> stk_cell(x->>'hs_code') then v_warn := v_warn || jsonb_build_array(jsonb_build_object('code', 'hs_differs', 'on_file', m.hs_code)); end if;
    end if;
    if stk_cell(x->>'ikpu') is not null then
      if m.ikpu is null then v_ikpu := true;
      elsif m.ikpu <> stk_cell(x->>'ikpu') then v_warn := v_warn || jsonb_build_array(jsonb_build_object('code', 'ikpu_differs', 'on_file', m.ikpu)); end if;
    end if;
    if p_apply and (v_hs or v_ikpu) then
      update cat_models set hs_code = coalesce(hs_code, stk_cell(x->>'hs_code')), ikpu = coalesce(ikpu, stk_cell(x->>'ikpu')) where model_id = o.model_id;
    end if;
  elsif stk_cell(x->>'hs_code') is not null or stk_cell(x->>'ikpu') is not null then
    v_warn := v_warn || jsonb_build_array(jsonb_build_object('code', 'no_model'));
  end if;

  return jsonb_build_object('changes', jsonb_build_object('colibri_new', v_new, 'colibri_changed', v_chg, 'details', v_det_n,
           'receipt', v_rc, 'brand_code', v_code, 'hs_code', v_hs, 'ikpu', v_ikpu), 'warnings', v_warn);
end $$;


--
-- Name: stk_load_enrichment(jsonb, text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.stk_load_enrichment(p jsonb, p_source text) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
declare
  x jsonb; v_piece uuid; v_n int; v_rc bigint; v_old jsonb; v_code text;
  n_in int := 0; n_found int := 0; n_missing int := 0; n_ambiguous int := 0;
  n_new int := 0; n_changed int := 0; n_same int := 0; n_codes int := 0; n_retired int := 0;
  n_rc_new int := 0; n_rc_upd int := 0; n_cost int := 0; n_cost_missing int := 0; n_cost_removed int := 0;
  v_missing jsonb := '[]'::jsonb;
  -- dates_complete: the payload's arrival dates are the whole truth, so a date it no longer supports is withdrawn
  v_dates_complete boolean := coalesce((p->>'dates_complete')::boolean, false);
begin
  if jsonb_typeof(p->'pieces') is distinct from 'array' then raise exception 'pieces must be a list'; end if;

  -- arrival documents, by Colibri's number; a value the payload does not know never erases one on file
  for x in select * from jsonb_array_elements(coalesce(p->'receipts', '[]'::jsonb)) loop
    continue when nullif(btrim(x->>'colibri_no'), '') is null;
    select receipt_id into v_rc from ops_receipts where colibri_no = btrim(x->>'colibri_no');
    if not found then
      insert into ops_receipts(colibri_no, supplier, contract, currency, arrival_date, source_file)
        values (btrim(x->>'colibri_no'), nullif(x->>'supplier', ''), nullif(x->>'contract', ''), nullif(x->>'currency', ''),
                nullif(x->>'arrival_date', '')::date, p_source);
      n_rc_new := n_rc_new + 1;
    else
      update ops_receipts r set supplier = coalesce(nullif(x->>'supplier', ''), r.supplier),
             contract = coalesce(nullif(x->>'contract', ''), r.contract), currency = coalesce(nullif(x->>'currency', ''), r.currency),
             arrival_date = case when v_dates_complete then nullif(x->>'arrival_date', '')::date
                                 else coalesce(nullif(x->>'arrival_date', '')::date, r.arrival_date) end
       where r.receipt_id = v_rc
         and (r.supplier, r.contract, r.currency, r.arrival_date) is distinct from
             (coalesce(nullif(x->>'supplier', ''), r.supplier), coalesce(nullif(x->>'contract', ''), r.contract),
              coalesce(nullif(x->>'currency', ''), r.currency),
              case when v_dates_complete then nullif(x->>'arrival_date', '')::date
                   else coalesce(nullif(x->>'arrival_date', '')::date, r.arrival_date) end);
      if found then n_rc_upd := n_rc_upd + 1; end if;
    end if;
  end loop;

  -- pieces: found by brand and serial; a serial that names two pieces is skipped, not guessed
  for x in select * from jsonb_array_elements(p->'pieces') loop
    n_in := n_in + 1;
    select count(*), (array_agg(o.piece_id))[1] into v_n, v_piece from ops_pieces o
     where ops_brand_key(o.brand) = ops_brand_key(x->>'brand') and upper(btrim(o.serial)) = upper(btrim(x->>'serial'));
    if v_n = 0 then
      n_missing := n_missing + 1;
      if jsonb_array_length(v_missing) < 50 then v_missing := v_missing || jsonb_build_array((x->>'brand') || ' ' || (x->>'serial')); end if;
      continue;
    elsif v_n > 1 or (select count(*) from jsonb_array_elements(p->'pieces') y
                       where ops_brand_key(y->>'brand') = ops_brand_key(x->>'brand') and upper(btrim(y->>'serial')) = upper(btrim(x->>'serial'))) > 1 then
      n_ambiguous := n_ambiguous + 1; continue;
    end if;
    n_found := n_found + 1;

    if jsonb_typeof(x->'data') = 'object' then
      select c.data into v_old from ops_piece_colibri c where c.piece_id = v_piece;
      if not found then
        insert into ops_piece_colibri(piece_id, data, source_file) values (v_piece, x->'data', p_source); n_new := n_new + 1;
      elsif v_old is distinct from v_old || (x->'data') then
        -- merged: a report that lacks a column (or leaves it blank) never erases a value already on file
        update ops_piece_colibri set data = v_old || (x->'data'), source_file = p_source, loaded_at = now() where piece_id = v_piece; n_changed := n_changed + 1;
      else n_same := n_same + 1;
      end if;
    end if;

    v_code := nullif(btrim(x->>'barcode'), '');
    if v_code is not null then
      insert into ops_piece_codes(piece_id, code, kind) values (v_piece, v_code, 'colibri') on conflict (piece_id, kind, code) do nothing;
      if found then n_codes := n_codes + 1; end if;
      update ops_piece_codes set active = true, retired_at = null where piece_id = v_piece and kind = 'colibri' and code = v_code and not active;
      update ops_piece_codes set active = false, retired_at = now() where piece_id = v_piece and kind = 'colibri' and code <> v_code and active;
      get diagnostics v_n = row_count; n_retired := n_retired + v_n;
      update ops_pieces set barcode = v_code where piece_id = v_piece and barcode is distinct from v_code;
    end if;

    if nullif(btrim(x->>'receipt_no'), '') is not null then
      update ops_pieces o set receipt_id = r.receipt_id from ops_receipts r
       where o.piece_id = v_piece and r.colibri_no = btrim(x->>'receipt_no') and o.receipt_id is distinct from r.receipt_id;
    end if;
  end loop;

  -- costs: one per piece, replaced whole
  for x in select * from jsonb_array_elements(coalesce(p->'costs', '[]'::jsonb)) loop
    select count(*), (array_agg(o.piece_id))[1] into v_n, v_piece from ops_pieces o
     where ops_brand_key(o.brand) = ops_brand_key(x->>'brand') and upper(btrim(o.serial)) = upper(btrim(x->>'serial'));
    if v_n <> 1 then n_cost_missing := n_cost_missing + 1; continue; end if;
    insert into ops_piece_costs(piece_id, invoice_price, currency, fx_rate, invoice_uzs, customs_vat_uzs, clearance_uzs, assay_uzs,
                                customs_fee_uzs, other_uzs, landed_uzs, match_quality, source_file)
      values (v_piece, (x->>'invoice_price')::numeric, nullif(x->>'currency', ''), (x->>'fx_rate')::numeric, (x->>'invoice_uzs')::numeric,
              (x->>'customs_vat_uzs')::numeric, (x->>'clearance_uzs')::numeric, (x->>'assay_uzs')::numeric,
              (x->>'customs_fee_uzs')::numeric, (x->>'other_uzs')::numeric, (x->>'landed_uzs')::numeric, x->>'match_quality', x->>'source_file')
    on conflict (piece_id) do update set invoice_price = excluded.invoice_price, currency = excluded.currency, fx_rate = excluded.fx_rate,
      invoice_uzs = excluded.invoice_uzs, customs_vat_uzs = excluded.customs_vat_uzs, clearance_uzs = excluded.clearance_uzs,
      assay_uzs = excluded.assay_uzs, customs_fee_uzs = excluded.customs_fee_uzs, other_uzs = excluded.other_uzs,
      landed_uzs = excluded.landed_uzs, match_quality = excluded.match_quality, source_file = excluded.source_file, updated_at = now();
    n_cost := n_cost + 1;
  end loop;

  -- costs_complete: the payload's costs are the whole truth for its pieces, so a cost it no longer carries is withdrawn
  if coalesce((p->>'costs_complete')::boolean, false) then
    delete from ops_piece_costs c using ops_pieces o
     where o.piece_id = c.piece_id
       and exists (select 1 from jsonb_array_elements(p->'pieces') y
                    where ops_brand_key(y->>'brand') = ops_brand_key(o.brand) and upper(btrim(y->>'serial')) = upper(btrim(o.serial)))
       and not exists (select 1 from jsonb_array_elements(coalesce(p->'costs', '[]'::jsonb)) y
                    where ops_brand_key(y->>'brand') = ops_brand_key(o.brand) and upper(btrim(y->>'serial')) = upper(btrim(o.serial)));
    get diagnostics n_cost_removed = row_count;
  end if;

  return jsonb_build_object('costs_removed', n_cost_removed, 'pieces_in', n_in, 'pieces_found', n_found, 'pieces_not_in_stock_tool', n_missing, 'pieces_ambiguous', n_ambiguous,
    'not_found_sample', v_missing, 'colibri_new', n_new, 'colibri_changed', n_changed, 'colibri_same', n_same,
    'codes_added', n_codes, 'codes_retired', n_retired, 'receipts_new', n_rc_new, 'receipts_updated', n_rc_upd,
    'costs_set', n_cost, 'costs_without_piece', n_cost_missing);
end $$;


--
-- Name: stk_new_colour(text, jsonb, boolean); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.stk_new_colour(p_model text, r jsonb, p_apply boolean) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
declare
  v_code text := upper(stk_cell(r->'colibri'->>'Код цвета'));
  v_cname text := stk_cell(r->'colibri'->>'Наименование цвета');
  v_variant text; v record;
begin
  if p_model is null or v_code is null or not exists (select 1 from cat_models where model_id = p_model) then
    return '{"errors":[{"code":"colour_unclear"}]}'::jsonb;
  end if;
  v_variant := p_model || '-' || stk_id_safe(v_code);
  select * into v from cat_variants where variant_id = v_variant;
  if found then
    -- this file's earlier row created it; any other variant with that id is not ours to attach to
    if v.model_id <> p_model or upper(btrim(coalesce(v.colour_code, ''))) <> v_code then
      return '{"errors":[{"code":"design_id_taken"}]}'::jsonb;
    end if;
  elsif p_apply then
    insert into cat_variants(variant_id, model_id, colour_code, colour_name_ru, in_stock, sources, confidence, sort_order)
      values (v_variant, p_model, v_code, v_cname, false, '{upload}', 'low',
              coalesce((select max(sort_order) from cat_variants where model_id = p_model), 0) + 1);
    update cat_models set variant_count = (select count(*) from cat_variants where model_id = p_model), updated_at = now()
     where model_id = p_model;
  end if;
  return jsonb_build_object('model_id', p_model, 'variant_id', v_variant, 'new_colour', true);
end $$;


--
-- Name: stk_new_design(text, text, jsonb, text, boolean); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.stk_new_design(p_brand text, p_article text, r jsonb, p_actor text, p_apply boolean) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
declare
  v_bkey text := ops_brand_key(p_brand);
  v_akey text := regexp_replace(upper(btrim(p_article)), '[^0-9A-ZА-Я]', '', 'g');
  v_ref text := btrim(p_article);
  v_code text := upper(stk_cell(r->'colibri'->>'Код цвета'));
  v_cname text := stk_cell(r->'colibri'->>'Наименование цвета');
  v_word text; v_retail text; v_brand text; v_new_brand boolean; v_model text; v_variant text; d record; v_mname text; v_coll text;
begin
  if p_brand is null or btrim(p_brand) = '' or p_article is null or btrim(p_article) = '' then
    return '{"errors":[{"code":"no_design"}]}'::jsonb;
  end if;
  if to_regclass('pg_temp._stk_new_designs') is null then
    create temp table _stk_new_designs(model_id text primary key, brand_key text not null, article_key text not null, article text not null,
      brand text not null, new_brand boolean not null, category text not null, retail_category text not null, model_name text, collection text,
      collection_fold text, unique (brand_key, article_key)) on commit drop;
    create temp table _stk_new_variants(variant_id text primary key, model_id text not null, colour_code text, colour_name_ru text) on commit drop;
  end if;

  select * into d from _stk_new_designs n where n.brand_key = v_bkey and n.article_key = v_akey;
  if not found then
    -- a design of this brand and reference that exists after all is not created twice
    if exists (select 1 from cat_models m where ops_brand_key(m.brand) = v_bkey
                 and regexp_replace(upper(m.article), '[^0-9A-ZА-Я]', '', 'g') = v_akey) then
      return '{"errors":[{"code":"design_exists"}]}'::jsonb;
    end if;
    v_word := stk_fold_word(r->'extra'->>'category');
    if v_word is null then return '{"errors":[{"code":"design_needs_category"}]}'::jsonb; end if;
    v_retail := case
      when v_word in ('ring', 'кольцо') then 'ring'
      when v_word in ('necklace', 'колье', 'подвеска', 'pendant') then 'necklace'
      when v_word in ('earrings', 'серьги') then 'earrings'
      when v_word in ('bracelet', 'браслет') then 'bracelet'
      when v_word in ('cufflinks', 'запонки') then 'cufflinks'
      when v_word in ('watch', 'часы') then 'watch'
      when v_word in ('strap', 'ремешок') then 'strap'
      when v_word in ('clasp', 'застёжка', 'застежка') then 'clasp' end;
    if v_retail is null then return '{"errors":[{"code":"bad_category"}]}'::jsonb; end if;

    -- the brand as the Catalogue spells it (ord_5: once per brand while stk_import's pass 1 runs); else as this file first
    -- spelled it; else as typed
    if to_regclass('pg_temp._stk_pass1_memo') is not null then
      select m.val into v_brand from _stk_pass1_memo m where m.kind = 'brand' and m.k1 = v_bkey and m.k2 = '';
      if not found then
        select m.brand into v_brand from cat_models m where ops_brand_key(m.brand) = v_bkey
         group by m.brand order by count(*) desc, m.brand limit 1;
        insert into _stk_pass1_memo(kind, k1, k2, val) values ('brand', v_bkey, '', v_brand);
      end if;
    else
      select m.brand into v_brand from cat_models m where ops_brand_key(m.brand) = v_bkey
       group by m.brand order by count(*) desc, m.brand limit 1;
    end if;
    v_new_brand := v_brand is null;
    if v_new_brand then
      select n.brand into v_brand from _stk_new_designs n where n.brand_key = v_bkey limit 1;
      v_brand := coalesce(v_brand, regexp_replace(btrim(p_brand), '\s+', ' ', 'g'));
    end if;

    -- the reference is the id, unless another design has it
    v_model := coalesce(stk_id_safe(v_ref), v_ref);
    if exists (select 1 from cat_models where model_id = v_model) or exists (select 1 from _stk_new_designs where model_id = v_model) then
      v_model := coalesce(stk_id_safe(v_ref), v_ref) || '~' || v_bkey;
      if exists (select 1 from cat_models where model_id = v_model) or exists (select 1 from _stk_new_designs where model_id = v_model) then
        return '{"errors":[{"code":"design_id_taken"}]}'::jsonb;
      end if;
    end if;
    -- the cells read before the insert (a helper inside a statement is planned again on every run of it)
    v_mname := stk_cell(r->'extra'->>'model_name'); v_coll := stk_brand_collection(v_bkey, r->'extra'->>'collection');
    insert into _stk_new_designs(model_id, brand_key, article_key, article, brand, new_brand, category, retail_category, model_name, collection,
                                 collection_fold)
      values (v_model, v_bkey, v_akey, v_ref, v_brand, v_new_brand,
              case v_retail when 'watch' then 'watch' when 'strap' then 'accessory' when 'clasp' then 'accessory' else 'jewellery' end,
              v_retail, v_mname, v_coll, stk_fold_word(v_coll))
    returning * into d;
  end if;

  v_variant := case when v_code is not null then d.model_id || '-' || stk_id_safe(v_code) else d.model_id end;
  if exists (select 1 from cat_variants where variant_id = v_variant and model_id <> d.model_id)
     or exists (select 1 from _stk_new_variants where variant_id = v_variant and model_id <> d.model_id) then
    return '{"errors":[{"code":"design_id_taken"}]}'::jsonb;
  end if;
  insert into _stk_new_variants(variant_id, model_id, colour_code, colour_name_ru) values (v_variant, d.model_id, v_code, v_cname)
    on conflict (variant_id) do nothing;

  if p_apply then
    if not exists (select 1 from cat_models where model_id = d.model_id) then
      insert into cat_models(model_id, article, brand, brand_raw, category, retail_category, collection, model_name,
                             in_stock, variant_count, is_new, new_since, new_by)
        values (d.model_id, d.article, d.brand, array[d.brand], d.category, d.retail_category, d.collection, d.model_name,
                false, 0, true, now(), p_actor);
    elsif not exists (select 1 from cat_models where model_id = d.model_id and ops_brand_key(brand) = v_bkey) then
      raise exception 'stk_new_design: design id % belongs to another brand', d.model_id;
    end if;
    if not exists (select 1 from cat_variants where variant_id = v_variant) then
      insert into cat_variants(variant_id, model_id, colour_code, colour_name_ru, in_stock, sources, confidence, sort_order)
        select v_variant, d.model_id, nv.colour_code, nv.colour_name_ru, false, '{upload}', 'low',
               coalesce((select max(sort_order) from cat_variants where model_id = d.model_id), 0) + 1
          from _stk_new_variants nv where nv.variant_id = v_variant;
      update cat_models set variant_count = (select count(*) from cat_variants where model_id = d.model_id), updated_at = now()
       where model_id = d.model_id;
    end if;
  end if;
  return jsonb_build_object('model_id', d.model_id, 'variant_id', v_variant, 'new_brand', d.new_brand);
end $$;


--
-- Name: stk_order_key(text, text, jsonb); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.stk_order_key(p_brand text, p_article text, r jsonb) RETURNS text
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
  select public.stk_order_key(p_brand, p_article, r, public.stk_row_design(p_brand, p_article, r));
$$;


--
-- Name: stk_order_key(text, text, jsonb, jsonb); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.stk_order_key(p_brand text, p_article text, r jsonb, d jsonb) RETURNS text
    LANGUAGE plpgsql STABLE SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
declare v_code text := upper(stk_cell(r->'colibri'->>'Код цвета'));
begin
  if d ? 'variant_id' then return 'V|' || (d->>'variant_id'); end if;
  if d->>'reason' = 'new_colour' then return 'C|' || (d->>'model_id') || '|' || coalesce(v_code, ''); end if;
  if d->>'reason' = 'no_design' and p_brand is not null and p_article is not null then
    return 'N|' || ops_brand_key(p_brand) || '|' || regexp_replace(upper(btrim(p_article)), '[^0-9A-ZА-Я]', '', 'g') || '|' || coalesce(v_code, '');
  end if;
  return null;
end $$;


--
-- Name: stk_piece_arrived(uuid); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.stk_piece_arrived(p_piece uuid) RETURNS date
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
  select coalesce(r.arrival_date, r.invoice_date, o.arrived_on)
    from ops_pieces o left join ops_receipts r on r.receipt_id = o.receipt_id where o.piece_id = p_piece;
$$;


--
-- Name: stk_piece_arrived_year(uuid); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.stk_piece_arrived_year(p_piece uuid) RETURNS integer
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
  select m.latest_arrival_year from ops_pieces o join cat_models m on m.model_id = o.model_id where o.piece_id = p_piece;
$$;


--
-- Name: stk_piece_cost(uuid); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.stk_piece_cost(p_piece uuid) RETURNS jsonb
    LANGUAGE plpgsql STABLE SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
declare o ops_pieces%rowtype; c ops_piece_costs%rowtype; v_shelf numeric; v_vat numeric; v_net numeric; v_margin numeric;
begin
  select * into o from ops_pieces where piece_id = p_piece;
  if not found then return null; end if;
  select * into c from ops_piece_costs where piece_id = p_piece;
  v_shelf := o.price_uzs::numeric;
  select s.shelf_vat_pct into v_vat from pos_settings s where s.id = 1;
  v_vat := coalesce(v_vat, 12);
  v_net := round(v_shelf / (1 + v_vat / 100));
  v_margin := v_net - c.landed_uzs;
  return jsonb_build_object(
    'match_quality', coalesce(c.match_quality, 'tbd'), 'source_file', c.source_file,
    'invoice_price', c.invoice_price, 'currency', c.currency, 'fx_rate', c.fx_rate, 'invoice_uzs', c.invoice_uzs,
    'customs_vat_uzs', c.customs_vat_uzs, 'clearance_uzs', c.clearance_uzs, 'assay_uzs', c.assay_uzs,
    'customs_fee_uzs', c.customs_fee_uzs, 'other_uzs', c.other_uzs, 'landed_uzs', c.landed_uzs,
    'shelf_price_uzs', v_shelf, 'vat_pct', v_vat, 'net_price_uzs', v_net,
    'margin_uzs', v_margin, 'margin_pct', case when v_net > 0 then round(v_margin / v_net * 100, 1) end);
end $$;


--
-- Name: stk_piece_detail(uuid); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.stk_piece_detail(p_piece uuid) RETURNS jsonb
    LANGUAGE plpgsql STABLE SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
declare o ops_pieces%rowtype; b stk_row; m cat_models%rowtype; v_client text;
begin
  select * into o from ops_pieces where piece_id = p_piece;
  if not found then return null; end if;
  select * into b from stk_base('{}'::jsonb) x where x.piece_id = p_piece;
  select * into m from cat_models where model_id = o.model_id;
  select q.display_name into v_client from crm_queue q where q.client_id = o.hold_client_id;
  return jsonb_build_object(
    'piece', stk_row_json(b) || jsonb_build_object('hold_client_id', o.hold_client_id, 'hold_until', o.hold_until,
               'state_note', o.state_note, 'shipped_on', o.shipped_on, 'variant_id', o.variant_id, 'model_id', o.model_id,
               'shipment', o.shipment, 'arrived_on', o.arrived_on, 'arrival_doc', stk_piece_has_arrival_doc(p_piece), 'first_seen_at', o.first_seen_at),
    'model', jsonb_build_object('metal_keys', to_jsonb(m.metal_keys), 'stone_keys', to_jsonb(m.stone_keys),
               'gender', m.gender, 'subcategory', m.subcategory),
    'client_name', v_client,
    'changes', coalesce((
      select jsonb_agg(jsonb_build_object('at', c.at, 'field', c.field, 'old_value', c.old_value, 'new_value', c.new_value,
                'source', c.source, 'actor', c.actor,
                'old_label', case c.field
                  when 'colour' then coalesce((select coalesce(nullif(btrim(cv.colour_code), ''), cv.colour_name_en) from cat_variants cv where cv.variant_id = c.old_value), c.old_value)
                  when 'design' then coalesce((select cm.article from cat_models cm where cm.model_id = c.old_value), c.old_value) end,
                'new_label', case c.field
                  when 'colour' then coalesce((select coalesce(nullif(btrim(cv.colour_code), ''), cv.colour_name_en) from cat_variants cv where cv.variant_id = c.new_value), c.new_value)
                  when 'design' then coalesce((select cm.article from cat_models cm where cm.model_id = c.new_value), c.new_value) end) order by c.at desc, c.change_id desc)
        from (select * from ops_piece_changes x where x.piece_id = p_piece order by x.at desc, x.change_id desc limit 100) c), '[]'::jsonb),
    'events', coalesce((
      select jsonb_agg(jsonb_build_object('at', e.at, 'from_state', e.from_state, 'to_state', e.to_state,
                'reason', e.reason, 'ref_kind', e.ref_kind, 'ref_id', e.ref_id, 'actor', e.actor, 'note', e.note,
                'ticket_id', t.ticket_id, 'ticket_no', coalesce(t.display_no, t.ticket_no)) order by e.at desc, e.event_id desc)
        from ops_piece_events e
        left join ops_ticket_lines l on e.ref_kind = 'ticket_line' and l.line_id::text = e.ref_id
        left join ops_tickets t on t.ticket_id = l.ticket_id
       where e.piece_id = p_piece), '[]'::jsonb),
    'reviews', coalesce((
      select jsonb_agg(jsonb_build_object('review_id', r.review_id, 'kind', r.kind, 'status', r.status,
                'raised_at', r.raised_at, 'resolution', r.resolution, 'resolved_by', r.resolved_by,
                'resolved_at', r.resolved_at, 'note', r.note) order by r.raised_at desc, r.review_id desc)
        from ops_review r where r.piece_id = p_piece), '[]'::jsonb),
    'sales', coalesce((
      select jsonb_agg(jsonb_build_object('ticket_id', t.ticket_id, 'ticket_no', coalesce(t.display_no, t.ticket_no), 'source', t.source,
                'sold_at', t.sold_at, 'kind', l.kind, 'net', l.net, 'status', t.status)
                order by t.sold_at desc, t.ticket_no desc, l.line_no)
        from ops_ticket_lines l join ops_tickets t on t.ticket_id = l.ticket_id
       where l.piece_id = p_piece), '[]'::jsonb));
end $$;


--
-- Name: stk_piece_has_arrival_doc(uuid); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.stk_piece_has_arrival_doc(p_piece uuid) RETURNS boolean
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
  select exists (select 1 from ops_pieces o join ops_receipts r on r.receipt_id = o.receipt_id
                  where o.piece_id = p_piece and (r.arrival_date is not null or r.invoice_date is not null));
$$;


--
-- Name: stk_piece_list(jsonb); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.stk_piece_list(p jsonb) RETURNS jsonb
    LANGUAGE plpgsql STABLE SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
declare
  v_page   int := greatest(coalesce(nullif(p->>'page', '')::int, 1), 1);
  v_col    text := split_part(coalesce(p->>'sort', ''), '.', 1);
  v_dir    text := case when split_part(coalesce(p->>'sort', ''), '.', 2) = 'desc' then 'desc' else 'asc' end;
  v_count  int;
  v_rows   jsonb;
  v_totals jsonb;
begin
  if v_col not in ('serial', 'brand', 'article', 'state', 'since', 'price') then v_col := null; end if;
  select count(*) into v_count from stk_rows(p) b;
  select coalesce(jsonb_agg(r.j || jsonb_build_object('thumb', coalesce(ph.path_thumb, m.image_key)) order by r.rn), '[]'::jsonb) into v_rows
    from (select stk_row_json(b) j, row_number() over (order by
                   case when v_dir = 'asc'  then stk_sort_text(v_col, b.serial, b.brand, b.article, null) end asc nulls last,
                   case when v_dir = 'desc' then stk_sort_text(v_col, b.serial, b.brand, b.article, null) end desc nulls last,
                   case when v_dir = 'asc'  then stk_sort_num(v_col, b.state, b.price_uzs, stk_arrived_sort(b.piece_id)) end asc nulls last,
                   case when v_dir = 'desc' then stk_sort_num(v_col, b.state, b.price_uzs, stk_arrived_sort(b.piece_id)) end desc nulls last,
                   b.brand, b.article nulls last, b.serial) rn
            from stk_rows(p) b
           order by rn limit 50 offset (v_page - 1) * 50) r
      left join ops_pieces o on o.piece_id = (r.j->>'piece_id')::uuid
      left join cat_models m on m.model_id = o.model_id
      left join lateral (select c.path_thumb from cat_photos c
                          where c.model_id = o.model_id and c.variant_id = o.variant_id
                          order by c.ord, c.id limit 1) ph on true;
  select coalesce(jsonb_agg(jsonb_build_object('state', t.state, 'pieces', t.pieces, 'value', t.value, 'unpriced', t.unpriced)
                            order by t.state), '[]'::jsonb) into v_totals
    from (select b.state, count(*) pieces, coalesce(sum(b.price_uzs), 0) value,
                 count(*) filter (where b.price_uzs is null) unpriced
            from stk_rows(p, 'state') b group by b.state) t;
  return jsonb_build_object('count', v_count, 'page', v_page, 'page_size', 50, 'rows', v_rows, 'totals', v_totals);
end $$;


--
-- Name: stk_piece_origin(uuid, boolean); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.stk_piece_origin(p_piece uuid, p_with_cost boolean DEFAULT false) RETURNS jsonb
    LANGUAGE plpgsql STABLE SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
declare o ops_pieces%rowtype;
begin
  select * into o from ops_pieces where piece_id = p_piece;
  if not found then return null; end if;
  return jsonb_build_object(
    'colibri', (select jsonb_build_object('data', case when p_with_cost then c.data else c.data - stk_colibri_cost_columns() end, 'source_file', c.source_file, 'loaded_at', c.loaded_at)
                  from ops_piece_colibri c where c.piece_id = p_piece),
    'receipt', (select jsonb_build_object('supplier', r.supplier, 'contract', r.contract, 'invoice_no', r.invoice_no,
                         'invoice_date', r.invoice_date, 'currency', r.currency, 'arrival_date', r.arrival_date,
                         'customs_decl', r.customs_decl, 'source_file', r.source_file)
                  from ops_receipts r where r.receipt_id = o.receipt_id),
    'codes', coalesce((select jsonb_agg(jsonb_build_object('code', c.code, 'kind', c.kind, 'active', c.active,
                         'added_at', c.added_at, 'retired_at', c.retired_at) order by c.active desc, c.kind, c.code)
                  from ops_piece_codes c where c.piece_id = p_piece), '[]'::jsonb),
    'details', (select e.data from ops_piece_extra e where e.piece_id = p_piece),
    'hs_code', (select m.hs_code from cat_models m where m.model_id = o.model_id),
    'ikpu', (select m.ikpu from cat_models m where m.model_id = o.model_id));
end $$;


--
-- Name: stk_piece_photos(uuid); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.stk_piece_photos(p_piece uuid) RETURNS jsonb
    LANGUAGE plpgsql STABLE SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
declare v_model text; v_variant text;
begin
  select x.model_id, x.variant_id into v_model, v_variant from ops_pieces x where x.piece_id = p_piece;
  if not found then raise exception 'The piece was not found.'; end if;
  if v_model is null or v_variant is null then return jsonb_build_object('photos', '[]'::jsonb, 'main_thumb', null); end if;
  return edt_photo_answer(v_model, v_variant);
end $$;


--
-- Name: stk_review_list(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.stk_review_list() RETURNS jsonb
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
  select coalesce(jsonb_agg(jsonb_build_object('review_id', r.review_id, 'kind', r.kind, 'raised_at', r.raised_at,
           'note', r.note, 'piece', jsonb_build_object('piece_id', o.piece_id, 'serial', o.serial, 'brand', o.brand,
             'article', coalesce(o.article, m.article), 'model_name', m.model_name, 'state', o.state))
           order by r.raised_at, r.review_id), '[]'::jsonb)
    from ops_review r
    join ops_pieces o on o.piece_id = r.piece_id
    left join cat_models m on m.model_id = o.model_id
   where r.status = 'open';
$$;


--
-- Name: stk_row_design(text, text, jsonb); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.stk_row_design(p_brand text, p_article text, r jsonb) RETURNS jsonb
    LANGUAGE plpgsql STABLE SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
declare v_models text[]; v_model text; v_vars text[]; v_code text := stk_cell(r->'colibri'->>'Код цвета'); v_name text := stk_cell(r->'colibri'->>'Наименование цвета');
  norm constant text := '[^0-9A-ZА-Я]'; v_alias text[]; v_bkey text; v_akey text;
begin
  if p_brand is null or p_article is null then return jsonb_build_object('reason', 'no_design'); end if;
  v_bkey := ops_brand_key(p_brand); v_akey := regexp_replace(upper(p_article), norm, '', 'g');
  -- the designs Colibri still sends, if any has this reference; else the gone ones (a gone twin of a live design is
  -- never the match, and never makes the match unclear)
  select coalesce(array_agg(distinct x.model_id) filter (where x.gone_since is null), array_agg(distinct x.model_id)) into v_models from (
    select m.model_id, m.gone_since from cat_models m
     where ops_brand_key(m.brand) = v_bkey and regexp_replace(upper(m.article), '[^0-9A-ZА-Я]', '', 'g') = v_akey
    union
    select a.model_id, m.gone_since from cat_article_alias a join cat_models m on m.model_id = a.model_id
     where ops_brand_key(m.brand) = v_bkey and regexp_replace(upper(a.article), '[^0-9A-ZА-Я]', '', 'g') = v_akey) x;
  if v_models is null then return jsonb_build_object('reason', 'no_design'); end if;
  if array_length(v_models, 1) > 1 then return jsonb_build_object('reason', 'design_unclear'); end if;
  v_model := v_models[1];
  select array_agg(variant_id) into v_vars from cat_variants where model_id = v_model;
  if v_vars is null then return jsonb_build_object('reason', 'colour_unclear'); end if;
  -- one colour with a colour code, and the row names another code: a new colour of the design (stk_new_colour)
  if array_length(v_vars, 1) = 1 and v_code is not null
     and exists (select 1 from cat_variants x where x.variant_id = v_vars[1] and nullif(btrim(x.colour_code), '') is not null
                   and upper(btrim(x.colour_code)) <> upper(btrim(v_code))) then
    return jsonb_build_object('reason', 'new_colour', 'model_id', v_model);
  end if;
  if array_length(v_vars, 1) > 1 and v_code is not null then
    select array_agg(variant_id) into v_vars from cat_variants where model_id = v_model and upper(btrim(colour_code)) = upper(v_code);
  end if;
  if coalesce(array_length(v_vars, 1), 0) <> 1 and v_name is not null then
    select array_agg(variant_id) into v_vars from cat_variants
     where model_id = v_model and lower(v_name) in (lower(btrim(colour_name_ru)), lower(btrim(colour_name_en)));
  end if;
  if coalesce(array_length(v_vars, 1), 0) <> 1 then
    -- a reference that is itself the alias of one colour
    select array_agg(distinct a.variant_id) into v_alias from cat_article_alias a
     where a.model_id = v_model and a.variant_id is not null and regexp_replace(upper(a.article), norm, '', 'g') = v_akey;
    if coalesce(array_length(v_alias, 1), 0) = 1 then v_vars := v_alias; end if;
  end if;
  if coalesce(array_length(v_vars, 1), 0) <> 1 then return jsonb_build_object('reason', 'colour_unclear', 'model_id', v_model); end if;
  return jsonb_build_object('model_id', v_model, 'variant_id', v_vars[1]);
end $$;


--
-- Name: stk_row_json(public.stk_row); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.stk_row_json(r public.stk_row) RETURNS jsonb
    LANGUAGE sql IMMUTABLE
    SET search_path TO 'public', 'pg_temp'
    AS $$
  select jsonb_build_object('piece_id', r.piece_id, 'serial', r.serial, 'barcode', r.barcode, 'brand', r.brand,
           'article', r.article, 'collection', r.collection, 'model_name', r.model_name, 'colour', r.colour,
           'size', r.size, 'category', r.category, 'state', r.state, 'state_since', r.state_since,
           'price_uzs', r.price_uzs,
           'arrived', stk_piece_arrived(r.piece_id), 'arrived_year', stk_piece_arrived_year(r.piece_id),
           'serial_pending', coalesce((select o.serial_pending from ops_pieces o where o.piece_id = r.piece_id), false));
$$;


--
-- Name: stk_row_price(jsonb); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.stk_row_price(r jsonb) RETURNS bigint
    LANGUAGE plpgsql STABLE SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
declare c text := stk_cell(r->'colibri'->>'Цена продажи, долл'); v numeric;
begin
  if c is null then return null; end if;
  v := replace(regexp_replace(c, '[\s\u00a0]', '', 'g'), ',', '.')::numeric;
  if v <= 0 then raise exception 'not a price'; end if;
  return round(v * (select usd_shelf_rate from pos_settings where id = 1))::bigint;
end $$;


--
-- Name: stk_row_status(jsonb); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.stk_row_status(r jsonb) RETURNS text
    LANGUAGE plpgsql IMMUTABLE SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
declare v text := lower(stk_cell(r->'extra'->>'status'));
  up constant text[] := '{А,Б,В,Г,Д,Е,Ё,Ж,З,И,Й,К,Л,М,Н,О,П,Р,С,Т,У,Ф,Х,Ц,Ч,Ш,Щ,Ъ,Ы,Ь,Э,Ю,Я}'; lo constant text[] := '{а,б,в,г,д,е,ё,ж,з,и,й,к,л,м,н,о,п,р,с,т,у,ф,х,ц,ч,ш,щ,ъ,ы,ь,э,ю,я}';
begin
  for i in 1 .. array_length(up, 1) loop v := replace(v, up[i], lo[i]); end loop;
  v := regexp_replace(v, '\s+', ' ', 'g');
  if v is null or v in ('в наличии', 'in stock') then return 'in_stock'; end if;
  if v in ('в пути', 'in transit') then return 'in_transit'; end if;
  if v in ('под заказ', 'to order') then return 'to_order'; end if;
  if v in ('снят с заказа', 'off order') then return 'off_order'; end if;
  raise exception 'bad_status';
end $$;


--
-- Name: stk_rows(jsonb, text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.stk_rows(p jsonb, p_skip text DEFAULT NULL::text) RETURNS SETOF public.stk_row
    LANGUAGE plpgsql STABLE SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
declare
  v_skip   text := coalesce(p_skip, '');
  v_brands text[] := case when jsonb_typeof(p->'brands') = 'array' and jsonb_array_length(p->'brands') > 0
                          then array(select jsonb_array_elements_text(p->'brands')) end;
  v_states text[] := case when jsonb_typeof(p->'states') = 'array' then array(select jsonb_array_elements_text(p->'states')) end;
begin
  return query
  select b.* from stk_base(case when v_skip = 'brand' then p - 'brand' else p end) b
   where (v_skip = 'brand' or v_brands is null or b.brand = any(v_brands))
     and (v_skip = 'state' or v_states is null or b.state = any(v_states));
end $$;


--
-- Name: stk_same_reference(uuid, text, text, jsonb); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.stk_same_reference(p_piece uuid, p_brand text, p_article text, r jsonb) RETURNS boolean
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
  select coalesce(regexp_replace(upper(o.article), '[^0-9A-ZА-Я]', '', 'g') = regexp_replace(upper(p_article), '[^0-9A-ZА-Я]', '', 'g'), false)
      or coalesce(o.model_id = stk_row_design(p_brand, p_article, r)->>'model_id', false)
    from ops_pieces o where o.piece_id = p_piece;
$$;


--
-- Name: stk_sort_num(text, text, numeric, timestamp with time zone); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.stk_sort_num(p_col text, p_state text, p_price numeric, p_since timestamp with time zone) RETURNS numeric
    LANGUAGE sql IMMUTABLE
    SET search_path TO 'public', 'pg_temp'
    AS $$
  select case p_col
    when 'state' then array_position(array['in_stock','reserved','booked_out','in_transit','in_transfer','damaged','not_received','sold'], p_state)::numeric
    when 'price' then p_price
    when 'since' then extract(epoch from p_since)::numeric end;
$$;


--
-- Name: stk_sort_text(text, text, text, text, text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.stk_sort_text(p_col text, p_serial text, p_brand text, p_article text, p_store text) RETURNS text
    LANGUAGE sql IMMUTABLE
    SET search_path TO 'public', 'pg_temp'
    AS $$
  select case p_col when 'serial' then p_serial when 'brand' then p_brand when 'article' then p_article when 'store' then p_store end;
$$;


--
-- Name: stk_train_cancel(uuid, text, text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.stk_train_cancel(p_piece uuid, p_actor text, p_note text) RETURNS void
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
declare t stk_train_pieces%rowtype;
begin
  if not ops_has_right(p_actor, 'manage_stock') then raise exception 'Your account cannot change stock.'; end if;
  select * into t from stk_train_pieces where piece_id = p_piece for update;
  if not found then raise exception 'No piece with that reference.'; end if;
  if t.state <> 'in_transfer' then raise exception 'This piece is not in transfer.'; end if;
  update stk_train_pieces set state = 'in_stock', state_since = now(), to_store_id = null, state_note = null where piece_id = p_piece;
  insert into stk_train_events(piece_id, from_state, to_state, reason, from_store_id, to_store_id, actor, note)
  values (p_piece, 'in_transfer', 'in_stock', 'transfer_cancelled', t.store_id, t.to_store_id, p_actor, nullif(btrim(coalesce(p_note, '')), ''));
end $$;


--
-- Name: stk_train_facet_values(jsonb, text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.stk_train_facet_values(p jsonb, p_col text) RETURNS jsonb
    LANGUAGE plpgsql STABLE SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
begin
  if p_col = 'brand' then
    return coalesce((select jsonb_agg(jsonb_build_object('value', t.brand, 'count', t.n) order by t.brand)
                       from (select b.brand, count(*) n from stk_train_rows(p, 'brand') b group by b.brand) t), '[]'::jsonb);
  elsif p_col = 'state' then
    return coalesce((select jsonb_agg(jsonb_build_object('value', t.state, 'count', t.n) order by stk_sort_num('state', t.state, null, null))
                       from (select b.state, count(*) n from stk_train_rows(p, 'state') b group by b.state) t), '[]'::jsonb);
  elsif p_col = 'store' then
    return coalesce((select jsonb_agg(jsonb_build_object('value', t.store_code, 'label', t.store, 'count', t.n) order by t.store_code)
                       from (select b.store_code, b.store, count(*) n from stk_train_rows(p, 'store') b group by b.store_code, b.store) t), '[]'::jsonb);
  end if;
  raise exception 'That column has no checklist.';
end $$;


--
-- Name: stk_train_facets(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.stk_train_facets() RETURNS jsonb
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
  select jsonb_build_object(
    'brands', coalesce((select jsonb_agg(b order by b) from (select distinct brand b from stk_train_pieces) s), '[]'::jsonb),
    'categories', coalesce((select jsonb_agg(c order by c) from (select distinct category c from stk_train_pieces where category is not null) s), '[]'::jsonb),
    'stores', coalesce((select jsonb_agg(jsonb_build_object('code', code, 'name', name) order by store_id) from stk_train_stores), '[]'::jsonb));
$$;


--
-- Name: stk_train_list(jsonb); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.stk_train_list(p jsonb) RETURNS jsonb
    LANGUAGE plpgsql STABLE SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
declare
  v_page   int := greatest(coalesce(nullif(p->>'page', '')::int, 1), 1);
  v_col    text := split_part(coalesce(p->>'sort', ''), '.', 1);
  v_dir    text := case when split_part(coalesce(p->>'sort', ''), '.', 2) = 'desc' then 'desc' else 'asc' end;
  v_count  int; v_rows jsonb; v_totals jsonb;
begin
  if v_col not in ('serial', 'brand', 'article', 'state', 'since', 'price', 'store') then v_col := null; end if;
  select count(*) into v_count from stk_train_rows(p) b;
  select coalesce(jsonb_agg(r.j order by r.rn), '[]'::jsonb) into v_rows
    from (select jsonb_build_object('piece_id', b.piece_id, 'serial', b.serial, 'barcode', b.barcode, 'brand', b.brand,
                   'article', b.article, 'collection', b.collection, 'model_name', b.model_name, 'colour', b.colour, 'size', b.size,
                   'category', b.category, 'state', b.state, 'state_since', b.state_since, 'price_uzs', b.price_uzs,
                   'store', b.store, 'store_code', b.store_code, 'to_store', b.to_store) j,
                 row_number() over (order by
                   case when v_dir = 'asc'  then stk_sort_text(v_col, b.serial, b.brand, b.article, b.store_code) end asc nulls last,
                   case when v_dir = 'desc' then stk_sort_text(v_col, b.serial, b.brand, b.article, b.store_code) end desc nulls last,
                   case when v_dir = 'asc'  then stk_sort_num(v_col, b.state, b.price_uzs, b.state_since) end asc nulls last,
                   case when v_dir = 'desc' then stk_sort_num(v_col, b.state, b.price_uzs, b.state_since) end desc nulls last,
                   b.brand, b.article nulls last, b.serial) rn
            from stk_train_rows(p) b
           order by rn limit 50 offset (v_page - 1) * 50) r;
  select coalesce(jsonb_agg(jsonb_build_object('state', t.state, 'pieces', t.pieces, 'value', t.value, 'unpriced', t.unpriced)
                            order by t.state), '[]'::jsonb) into v_totals
    from (select b.state, count(*) pieces, coalesce(sum(b.price_uzs), 0) value, count(*) filter (where b.price_uzs is null) unpriced
            from stk_train_rows(p, 'state') b group by b.state) t;
  return jsonb_build_object('count', v_count, 'page', v_page, 'page_size', 50, 'rows', v_rows, 'totals', v_totals);
end $$;


--
-- Name: stk_train_piece(uuid); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.stk_train_piece(p_piece uuid) RETURNS jsonb
    LANGUAGE plpgsql STABLE SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
declare t stk_train_pieces%rowtype; v_client text;
begin
  select * into t from stk_train_pieces where piece_id = p_piece;
  if not found then return null; end if;
  select q.display_name into v_client from crm_queue q where q.client_id = t.hold_client_id;
  return jsonb_build_object(
    'piece', jsonb_build_object('piece_id', t.piece_id, 'serial', t.serial, 'barcode', t.barcode, 'brand', t.brand, 'article', t.article,
               'collection', t.collection, 'model_name', t.model_name, 'colour', t.colour, 'size', t.size, 'category', t.category,
               'state', t.state, 'state_since', t.state_since, 'price_uzs', t.price_uzs,
               'hold_client_id', t.hold_client_id, 'hold_until', t.hold_until, 'state_note', t.state_note, 'first_seen_at', t.first_seen_at,
               'store', (select name from stk_train_stores where store_id = t.store_id),
               'store_code', (select code from stk_train_stores where store_id = t.store_id),
               'to_store', (select name from stk_train_stores where store_id = t.to_store_id)),
    'model', jsonb_build_object('metal_keys', to_jsonb(t.metal_keys), 'stone_keys', to_jsonb(t.stone_keys), 'gender', null, 'subcategory', null),
    'client_name', v_client,
    'events', coalesce((
      select jsonb_agg(jsonb_build_object('at', e.at, 'from_state', e.from_state, 'to_state', e.to_state, 'reason', e.reason,
                'actor', e.actor, 'note', e.note, 'from_store', fs.name, 'to_store', ts.name) order by e.at desc, e.event_id desc)
        from stk_train_events e
        left join stk_train_stores fs on fs.store_id = e.from_store_id
        left join stk_train_stores ts on ts.store_id = e.to_store_id
       where e.piece_id = p_piece), '[]'::jsonb),
    'reviews', '[]'::jsonb,
    'sales', '[]'::jsonb);
end $$;


--
-- Name: stk_train_receive(uuid, text, text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.stk_train_receive(p_piece uuid, p_actor text, p_note text) RETURNS void
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
declare t stk_train_pieces%rowtype;
begin
  if not ops_has_right(p_actor, 'manage_stock') then raise exception 'Your account cannot change stock.'; end if;
  select * into t from stk_train_pieces where piece_id = p_piece for update;
  if not found then raise exception 'No piece with that reference.'; end if;
  if t.state <> 'in_transfer' then raise exception 'This piece is not in transfer.'; end if;
  update stk_train_pieces set state = 'in_stock', state_since = now(), store_id = t.to_store_id, to_store_id = null, state_note = null
   where piece_id = p_piece;
  insert into stk_train_events(piece_id, from_state, to_state, reason, from_store_id, to_store_id, actor, note)
  values (p_piece, 'in_transfer', 'in_stock', 'transfer_received', t.store_id, t.to_store_id, p_actor, nullif(btrim(coalesce(p_note, '')), ''));
end $$;


--
-- Name: stk_train_reset(text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.stk_train_reset(p_actor text) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
begin
  if not ops_has_right(p_actor, 'manage_stock') then raise exception 'Your account cannot change stock.'; end if;
  return jsonb_build_object('pieces', stk_train_seed());
end $$;


--
-- Name: stk_train_rows(jsonb, text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.stk_train_rows(p jsonb, p_skip text DEFAULT NULL::text) RETURNS TABLE(piece_id uuid, serial text, barcode text, brand text, article text, collection text, model_name text, colour text, size text, category text, state text, state_since timestamp with time zone, price_uzs numeric, store text, store_code text, to_store text)
    LANGUAGE plpgsql STABLE SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
declare
  v_skip   text := coalesce(p_skip, '');
  v_q      text := btrim(coalesce(p->>'q', ''));
  v_words  text[];
  v_brand  text := nullif(btrim(coalesce(p->>'brand', '')), '');
  v_brands text[] := case when jsonb_typeof(p->'brands') = 'array' and jsonb_array_length(p->'brands') > 0
                          then array(select jsonb_array_elements_text(p->'brands')) end;
  v_cat    text := nullif(btrim(coalesce(p->>'category', '')), '');
  v_store  text := nullif(upper(btrim(coalesce(p->>'store', ''))), '');
  v_stores text[] := case when jsonb_typeof(p->'stores') = 'array' and jsonb_array_length(p->'stores') > 0
                          then array(select upper(x) from jsonb_array_elements_text(p->'stores') x) end;
  v_min    numeric := nullif(btrim(coalesce(p->>'price_min', '')), '')::numeric;
  v_max    numeric := nullif(btrim(coalesce(p->>'price_max', '')), '')::numeric;
  v_states text[] := case when jsonb_typeof(p->'states') = 'array' then array(select jsonb_array_elements_text(p->'states')) end;
begin
  if v_q <> '' then
    select array_agg('%' || regexp_replace(w, '([\\%_])', '\\\1', 'g') || '%') into v_words
      from regexp_split_to_table(v_q, '\s+') w where w <> '';
  end if;
  return query
  select t.piece_id, t.serial, t.barcode, t.brand, t.article, t.collection, t.model_name, t.colour, t.size, t.category, t.state, t.state_since,
         t.price_uzs::numeric, s.name, s.code, d.name
    from stk_train_pieces t
    join stk_train_stores s on s.store_id = t.store_id
    left join stk_train_stores d on d.store_id = t.to_store_id
   where (v_words is null or not exists (
            select 1 from unnest(v_words) w
             where not (t.serial ilike w escape '\' or coalesce(t.barcode ilike w escape '\', false)
                        or coalesce(t.article ilike w escape '\', false) or t.brand ilike w escape '\'
                        or coalesce(t.collection ilike w escape '\', false) or coalesce(t.model_name ilike w escape '\', false))))
     and (v_skip = 'brand' or ((v_brand is null or t.brand = v_brand) and (v_brands is null or t.brand = any(v_brands))))
     and (v_cat is null or t.category = v_cat)
     and (v_skip = 'store' or ((v_store is null or s.code = v_store) and (v_stores is null or s.code = any(v_stores))))
     and (v_min is null or t.price_uzs >= v_min) and (v_max is null or t.price_uzs <= v_max)
     and (v_skip = 'state' or v_states is null or t.state = any(v_states));
end $$;


--
-- Name: stk_train_seed(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.stk_train_seed() RETURNS integer
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
declare n int;
begin
  delete from stk_train_pieces where true;   -- Supabase refuses a DELETE without WHERE to the API roles
  insert into stk_train_pieces(piece_id, store_id, brand, serial, barcode, article, collection, model_name, colour, size, category,
                               metal_keys, stone_keys, price_uzs)
  select ('00000000-0000-4000-9000-' || lpad(v.i::text, 12, '0'))::uuid, v.store, v.brand, 'TRN-' || lpad(v.i::text, 4, '0'),
         '29000000' || lpad(v.i::text, 5, '0'), v.article, v.collection, v.model_name, v.colour, v.size, v.category,
         v.metal, v.stone, v.price
    from (values
      (1,  1, 'Training Jeweller',   'TJ-R-101', 'Aurora',   'Aurora ring',          'WG', '52', 'ring',     '{white_gold}'::text[],  '{diamond}'::text[], 18500000),
      (2,  1, 'Training Jeweller',   'TJ-R-101', 'Aurora',   'Aurora ring',          'WG', '54', 'ring',     '{white_gold}',  '{diamond}', 18500000),
      (3,  1, 'Training Jeweller',   'TJ-N-205', 'Aurora',   'Aurora necklace',      'YG', null, 'necklace', '{yellow_gold}', '{}',        42000000),
      (4,  1, 'Training Jeweller',   'TJ-E-310', 'Meridian', 'Meridian earrings',    'RG', null, 'earrings', '{rose_gold}',   '{diamond}', 27300000),
      (5,  1, 'Training Jeweller',   'TJ-B-412', 'Meridian', 'Meridian bracelet',    'WG', '17', 'bracelet', '{white_gold}',  '{sapphire}', 61000000),
      (6,  1, 'Training Watchmaker', 'TW-4001',  'Navigator', 'Navigator 40 mm',     null, '40', 'watch',    '{steel}',       '{}',        96000000),
      (7,  1, 'Training Watchmaker', 'TW-4001',  'Navigator', 'Navigator 40 mm',     null, '40', 'watch',    '{steel}',       '{}',        96000000),
      (8,  1, 'Training Watchmaker', 'TW-3602',  'Soirée',   'Soirée 36 mm',         'RG', '36', 'watch',    '{rose_gold}',   '{diamond}', 248000000),
      (9,  2, 'Training Jeweller',   'TJ-R-101', 'Aurora',   'Aurora ring',          'WG', '56', 'ring',     '{white_gold}',  '{diamond}', 18500000),
      (10, 2, 'Training Jeweller',   'TJ-N-205', 'Aurora',   'Aurora necklace',      'YG', null, 'necklace', '{yellow_gold}', '{}',        42000000),
      (11, 2, 'Training Watchmaker', 'TW-4001',  'Navigator', 'Navigator 40 mm',     null, '40', 'watch',    '{steel}',       '{}',        96000000),
      (12, 2, 'Training Watchmaker', 'TW-S-01',  'Navigator', 'Navigator strap',     null, null, 'strap',    '{}',            '{}',        3200000)
    ) as v(i, store, brand, article, collection, model_name, colour, size, category, metal, stone, price);
  get diagnostics n = row_count;
  insert into stk_train_events(piece_id, to_state, reason, to_store_id, actor)
  select piece_id, 'in_stock', 'training_set', store_id, 'system' from stk_train_pieces;
  return n;
end $$;


--
-- Name: stk_train_send(uuid, text, text, text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.stk_train_send(p_piece uuid, p_to_store text, p_actor text, p_note text) RETURNS void
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
declare t stk_train_pieces%rowtype; v_to smallint;
begin
  if not ops_has_right(p_actor, 'manage_stock') then raise exception 'Your account cannot change stock.'; end if;
  select * into t from stk_train_pieces where piece_id = p_piece for update;
  if not found then raise exception 'No piece with that reference.'; end if;
  select store_id into v_to from stk_train_stores where code = upper(btrim(coalesce(p_to_store, '')));
  if v_to is null then raise exception 'No store with that code.'; end if;
  if t.state <> 'in_stock' then raise exception 'Only a piece that is in stock can be sent to another store.'; end if;
  if v_to = t.store_id then raise exception 'The piece is already in that store.'; end if;
  update stk_train_pieces set state = 'in_transfer', state_since = now(), to_store_id = v_to, state_note = nullif(btrim(coalesce(p_note, '')), ''),
         hold_client_id = null, hold_until = null
   where piece_id = p_piece;
  insert into stk_train_events(piece_id, from_state, to_state, reason, from_store_id, to_store_id, actor, note)
  values (p_piece, 'in_stock', 'in_transfer', 'transfer_sent', t.store_id, v_to, p_actor, nullif(btrim(coalesce(p_note, '')), ''));
end $$;


--
-- Name: stk_train_set_state(uuid, text, text, text, text, date); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.stk_train_set_state(p_piece uuid, p_state text, p_actor text, p_note text DEFAULT NULL::text, p_client text DEFAULT NULL::text, p_until date DEFAULT NULL::date) RETURNS void
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
declare v_from text;
begin
  if not ops_has_right(p_actor, 'manage_stock') then raise exception 'Your account cannot change stock.'; end if;
  select state into v_from from stk_train_pieces where piece_id = p_piece for update;
  if not found then raise exception 'No piece with that reference.'; end if;
  if not ((v_from = 'in_stock' and p_state in ('reserved', 'booked_out', 'damaged'))
       or (v_from in ('reserved', 'booked_out', 'damaged') and p_state = 'in_stock')) then
    raise exception 'That change is not possible: the piece has moved meanwhile.';
  end if;
  update stk_train_pieces
     set state = p_state, state_since = now(),
         hold_client_id = case when p_state in ('reserved', 'booked_out') then p_client end,
         hold_until     = case when p_state in ('reserved', 'booked_out') then p_until end,
         state_note     = case when p_state = 'in_stock' then null else p_note end
   where piece_id = p_piece;
  insert into stk_train_events(piece_id, from_state, to_state, reason, actor, note)
  values (p_piece, v_from, p_state, case when p_state = 'reserved' then 'reserved' when p_state = 'booked_out' then 'booked_out'
            when p_state = 'damaged' then 'damaged' when v_from = 'reserved' then 'released'
            when v_from = 'booked_out' then 'returned_from_loan' else 'repaired' end, p_actor, p_note);
end $$;


--
-- Name: tool_id(text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.tool_id(p_label text) RETURNS text
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
  select t.id from public.app_tools t where t.active and (t.id = p_label or p_label = any (t.aliases)) order by (t.id = p_label) desc, t.position limit 1
$$;


--
-- Name: touch_updated_at(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.touch_updated_at() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path TO ''
    AS $$
begin
  new.updated_at = now();
  return new;
end $$;


--
-- Name: tsk_archive(text, uuid, boolean); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.tsk_archive(p_user text, p_task_id uuid, p_on boolean) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
declare me jsonb := tsk_me(p_user); v_ribbon text; v_sens boolean;
begin
  select s.ribbon, t.sensitive into v_ribbon, v_sens from tsk_tasks t join tsk_scopes s on s.scope_id = t.scope_id where t.task_id = p_task_id;
  if not found or not tsk_can_see(me, v_ribbon, v_sens) then raise exception 'That task was not found.'; end if;
  if not (me->>'manage')::boolean then raise exception 'Only a manager can archive a task.'; end if;
  update tsk_tasks set archived = coalesce(p_on, true), updated_at = now() where task_id = p_task_id;
  insert into tsk_log(task_id, action, actor) values (p_task_id, case when coalesce(p_on, true) then 'archived' else 'restored' end, p_user);
  return tsk_task_json(p_task_id, me);
end $$;


--
-- Name: tsk_archived(text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.tsk_archived(p_user text) RETURNS jsonb
    LANGUAGE plpgsql STABLE SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
declare me jsonb := tsk_me(p_user);
begin
  if not (me->>'manage')::boolean then raise exception 'Only a manager can see the archive.'; end if;
  return (
    with seen as (
      select t.task_id, t.updated_at, l.actor, l.at
        from tsk_tasks t join tsk_scopes s on s.scope_id = t.scope_id
        left join lateral (select g.actor, g.at from tsk_log g where g.task_id = t.task_id and g.action = 'archived'
                            order by g.at desc, g.log_id desc limit 1) l on true
       where t.archived and tsk_can_see(me, s.ribbon, t.sensitive))
    select jsonb_build_object(
      'tasks', coalesce((select jsonb_agg(tsk_task_json(z.task_id, me) || jsonb_build_object('archived_by', z.actor, 'archived_at', z.at)
                                          order by z.at desc nulls last, z.updated_at desc, z.task_id)
                           from (select * from seen order by at desc nulls last, updated_at desc, task_id limit 200) z), '[]'::jsonb),
      'total', (select count(*) from seen)));
end $$;


--
-- Name: tsk_can_see(jsonb, text, boolean); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.tsk_can_see(p_me jsonb, p_ribbon text, p_sensitive boolean) RETURNS boolean
    LANGUAGE sql IMMUTABLE
    SET search_path TO 'public', 'pg_temp'
    AS $$
  select coalesce((p_me->>p_ribbon)::boolean, false) and (not coalesce(p_sensitive, false) or coalesce((p_me->>'sensitive')::boolean, false))
$$;


--
-- Name: tsk_carry_over(text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.tsk_carry_over(p_actor text) RETURNS integer
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
declare r record; v_task uuid; n integer := 0;
begin
  for r in select tp.* from topics tp where not tp.archived and tp.status in ('not_started', 'in_progress', 'blocked', 'needs_decision')
             and not exists (select 1 from tsk_tasks t where t.source_topic_id = tp.id) order by tp.pillar_id, tp.sort_order, tp.created_at loop
    insert into tsk_tasks(scope_id, title, notes, owner, helper, due_on, priority, status, sensitive, source_topic_id, created_by)
    values ((10 + r.pillar_id)::smallint, left(r.title, 200), nullif(left(btrim(coalesce(r.detail, '')), 8000), ''),
            nullif(btrim(coalesce(r.owner, '')), ''), nullif(left(btrim(coalesce(r.supporting, '')), 80), ''), r.due_date,
            case when r.priority = 'high' then 'high' else 'normal' end,
            case r.status when 'not_started' then 'todo' when 'in_progress' then 'in_progress' else 'waiting' end,
            coalesce(r.sensitive, false), r.id, p_actor)
    returning task_id into v_task;
    if r.status in ('blocked', 'needs_decision') then
      insert into tsk_comments(task_id, body, author) values (v_task, 'On the Weekly Board this was "' || case r.status when 'blocked' then 'Blocked' else 'Needs decision' end || '".', p_actor);
    end if;
    if nullif(btrim(coalesce(r.next_step, '')), '') is not null then
      insert into tsk_comments(task_id, body, author) values (v_task, 'Next step: ' || left(btrim(r.next_step), 3900), p_actor);
    end if;
    insert into tsk_log(task_id, action, actor, payload) values (v_task, 'carried_over', p_actor, jsonb_build_object('topic', r.id));
    n := n + 1;
  end loop;
  return n;
end $$;


--
-- Name: tsk_client_search(text, text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.tsk_client_search(p_user text, p_q text) RETURNS jsonb
    LANGUAGE plpgsql STABLE SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
declare me jsonb := tsk_me(p_user); v_q text := btrim(coalesce(p_q, ''));
begin
  if not (me->>'crm')::boolean then raise exception 'Tagging a client needs CRM access.'; end if;
  if length(v_q) < 2 then return '[]'::jsonb; end if;
  v_q := replace(replace(replace(v_q, '\', '\\'), '%', '\%'), '_', '\_');
  return coalesce((select jsonb_agg(jsonb_build_object('client_id', z.client_id, 'name', z.display_name) order by z.display_name, z.client_id) from (
      select q.client_id, q.display_name from crm_queue q join crm_clients k on k.client_id = q.client_id
       where q.merged_into is null and k.record_state in ('open', 'confirmed', 'parked')
         and (q.display_name ilike '%' || v_q || '%' or q.client_id ilike v_q || '%')
       order by q.display_name, q.client_id limit 12) z), '[]'::jsonb);
end $$;


--
-- Name: tsk_comment(text, uuid, text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.tsk_comment(p_user text, p_task_id uuid, p_body text) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
declare me jsonb := tsk_me(p_user); v_ribbon text; v_sens boolean;
begin
  select s.ribbon, t.sensitive into v_ribbon, v_sens from tsk_tasks t join tsk_scopes s on s.scope_id = t.scope_id where t.task_id = p_task_id;
  if not found or not tsk_can_see(me, v_ribbon, v_sens) then raise exception 'That task was not found.'; end if;
  if btrim(coalesce(p_body, '')) = '' then raise exception 'Write the comment first.'; end if;
  insert into tsk_comments(task_id, body, author) values (p_task_id, left(btrim(p_body), 4000), p_user);
  update tsk_tasks set updated_at = now() where task_id = p_task_id;
  return tsk_task(p_user, p_task_id);
end $$;


--
-- Name: tsk_me(text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.tsk_me(p_user text) RETURNS jsonb
    LANGUAGE plpgsql STABLE SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
declare u board_users%rowtype;
begin
  select * into u from board_users where name = p_user and active;
  if not found or not (u.can_use_floor_tasks or u.can_use_backoffice_tasks) then
    raise exception 'This account does not have access to the task tracker.';
  end if;
  return jsonb_build_object('name', u.name, 'floor', u.can_use_floor_tasks, 'backoffice', u.can_use_backoffice_tasks,
    'manage', u.can_manage_tasks, 'sensitive', u.can_view_sensitive and u.can_use_backoffice_tasks, 'crm', u.can_view_crm,
    -- the suggestions inbox is gone; the key stays, always false, for a page that still reads it
    'inbox', false);
end $$;


--
-- Name: tsk_save(text, jsonb); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.tsk_save(p_user text, p_task jsonb) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
declare
  me jsonb := tsk_me(p_user); v_manage boolean := (me->>'manage')::boolean;
  v_id uuid := nullif(p_task->>'task_id', '')::uuid; t tsk_tasks%rowtype; v_new boolean := false;
  v_ribbon text; v_scope smallint; v_scope_ribbon text; v_owner text; v_status text; v_changed text[] := '{}';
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
    insert into tsk_tasks(scope_id, title, owner, created_by) values (v_scope, left(v_title, 200), p_user, p_user) returning * into t;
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
      if v_owner is not null and not exists (select 1 from board_users u where u.name = v_owner and u.active
             and case v_ribbon when 'floor' then u.can_use_floor_tasks else u.can_use_backoffice_tasks end) then
        raise exception 'That person does not use this part of the tracker.';
      end if;
      t.owner := v_owner; v_changed := array_append(v_changed, 'owner'::text);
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

  update tsk_tasks set scope_id = t.scope_id, title = t.title, notes = t.notes, owner = t.owner, helper = t.helper, due_on = t.due_on, priority = t.priority,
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
end $$;


--
-- Name: tsk_snapshot(text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.tsk_snapshot(p_user text) RETURNS jsonb
    LANGUAGE plpgsql STABLE SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
declare me jsonb := tsk_me(p_user);
begin
  return jsonb_build_object(
    'me', me,
    'scopes', coalesce((select jsonb_agg(jsonb_build_object('scope_id', s.scope_id, 'ribbon', s.ribbon, 'slug', s.slug, 'name_en', s.name_en, 'name_ru', s.name_ru)
                          order by s.ribbon desc, s.sort_order) from tsk_scopes s where (me->>s.ribbon)::boolean), '[]'::jsonb),
    'people', coalesce((select jsonb_agg(jsonb_build_object('name', u.name, 'floor', u.can_use_floor_tasks, 'backoffice', u.can_use_backoffice_tasks) order by u.name)
                          from board_users u where u.active and (u.can_use_floor_tasks or u.can_use_backoffice_tasks)), '[]'::jsonb),
    'tasks', coalesce((select jsonb_agg(tsk_task_json(t.task_id, me) order by t.due_on nulls last, t.created_at)
                         from tsk_tasks t join tsk_scopes s on s.scope_id = t.scope_id
                        where not t.archived and tsk_can_see(me, s.ribbon, t.sensitive)
                          and (t.status <> 'done' or t.done_at > now() - interval '60 days')), '[]'::jsonb),
    -- the suggestions inbox is gone; the key stays, always 0, for a page that still reads it
    'inbox', 0);
end $$;


--
-- Name: tsk_task(text, uuid); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.tsk_task(p_user text, p_task_id uuid) RETURNS jsonb
    LANGUAGE plpgsql STABLE SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
declare me jsonb := tsk_me(p_user); v_ribbon text; v_sens boolean;
begin
  select s.ribbon, t.sensitive into v_ribbon, v_sens from tsk_tasks t join tsk_scopes s on s.scope_id = t.scope_id where t.task_id = p_task_id;
  if not found or not tsk_can_see(me, v_ribbon, v_sens) then raise exception 'That task was not found.'; end if;
  return tsk_task_json(p_task_id, me) || jsonb_build_object(
    'comment_list', coalesce((select jsonb_agg(jsonb_build_object('comment_id', m.comment_id, 'body', m.body, 'author', m.author, 'at', m.created_at) order by m.created_at, m.comment_id)
                                from tsk_comments m where m.task_id = p_task_id), '[]'::jsonb),
    'history', coalesce((select jsonb_agg(z.j order by z.at desc) from (
                   select jsonb_build_object('action', l.action, 'actor', l.actor, 'at', l.at, 'what', l.payload) j, l.at
                     from tsk_log l where l.task_id = p_task_id order by l.at desc, l.log_id desc limit 40) z), '[]'::jsonb));
end $$;


--
-- Name: tsk_task_json(uuid, jsonb); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.tsk_task_json(p_task_id uuid, p_me jsonb) RETURNS jsonb
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
  select jsonb_build_object(
    'task_id', t.task_id, 'ribbon', s.ribbon, 'scope_id', t.scope_id, 'title', t.title, 'notes', t.notes, 'owner', t.owner, 'helper', t.helper,
    'due_on', t.due_on, 'priority', t.priority, 'status', t.status, 'sensitive', t.sensitive, 'piece_ref', t.piece_ref, 'archived', t.archived,
    'from_board', t.source_topic_id is not null, 'created_by', t.created_by, 'created_at', t.created_at, 'updated_at', t.updated_at, 'done_at', t.done_at,
    'checklist', coalesce((select jsonb_agg(jsonb_build_object('item_id', c.item_id, 'body', c.body, 'done', c.done) order by c.sort_order, c.item_id)
                             from tsk_checklist c where c.task_id = t.task_id), '[]'::jsonb),
    'clients', coalesce((select jsonb_agg(jsonb_build_object('client_id', case when (p_me->>'crm')::boolean then k.client_id end,
                                                             'name', case when (p_me->>'crm')::boolean then q.display_name end) order by k.added_at, k.client_id)
                           from tsk_task_clients k left join crm_queue q on q.client_id = k.client_id where k.task_id = t.task_id), '[]'::jsonb),
    'comments', (select count(*) from tsk_comments m where m.task_id = t.task_id))
  from tsk_tasks t join tsk_scopes s on s.scope_id = t.scope_id where t.task_id = p_task_id
$$;


--
-- Name: tsk_tick(text, bigint, boolean); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.tsk_tick(p_user text, p_item_id bigint, p_done boolean) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
declare me jsonb := tsk_me(p_user); v_task uuid; v_ribbon text; v_sens boolean; v_arch boolean;
begin
  select t.task_id, s.ribbon, t.sensitive, t.archived into v_task, v_ribbon, v_sens, v_arch
    from tsk_checklist c join tsk_tasks t on t.task_id = c.task_id join tsk_scopes s on s.scope_id = t.scope_id where c.item_id = p_item_id;
  if not found or not tsk_can_see(me, v_ribbon, v_sens) then raise exception 'That task was not found.'; end if;
  if v_arch then raise exception 'This task is archived. Restore it to change it.'; end if;
  update tsk_checklist set done = coalesce(p_done, false), done_by = case when p_done then p_user end, done_at = case when p_done then now() end where item_id = p_item_id;
  update tsk_tasks set updated_at = now() where task_id = v_task;
  return tsk_task_json(v_task, me);
end $$;


--
-- Name: usage_log_session(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.usage_log_session() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
declare t timestamptz := coalesce(new.created_at, now()); v_ip text := new.ip;
begin
  if new.shared then return new; end if;          -- tool opens are logged by hub_open()
  begin
    if v_ip is null then
      select min(a.ip) into v_ip from auth_attempts a where a.ok and a.created_at between t - interval '15 seconds' and t
      having count(*) = 1;
    end if;
    insert into usage_logins (at, who, tool, ip, is_test, source)
    values (t, new.display_name, usage_tool_of(new), v_ip, new.display_name ilike 'Claude%', 'live');
  exception when others then
    raise warning 'usage_log_session: % (session still issued)', sqlerrm;
  end;
  return new;
end $$;


--
-- Name: usage_report(integer); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.usage_report(p_days integer DEFAULT 30) RETURNS jsonb
    LANGUAGE plpgsql STABLE SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
declare
  d int := least(greatest(coalesce(p_days, 30), 7), 365);
  today date := (now() at time zone 'Asia/Tashkent')::date;
  tool_list text[] := coalesce((select array_agg(a.id order by a.position) from public.app_tools a where a.active), '{}');
  doc jsonb;
begin
  with
  log as (
    select u.*, (u.at at time zone 'Asia/Tashkent')::date as day from usage_logins u
     where not u.is_test and u.at >= (today - d + 1)::timestamp at time zone 'Asia/Tashkent'),
  rights as (
    select b.name, b.active, t.tool, coalesce((hub_tools(b.name)->>t.tool)::boolean, false) as allowed
      from board_users b cross join unnest(tool_list) as t(tool)
     where b.name not ilike 'Claude%'),
  people as (
    select name, bool_or(active) active from (
      select name, active from board_users where active and name not ilike 'Claude%'
      union all select distinct who, false from log) x
    group by name),
  per_tool as (
    select p.name, t.tool,
      coalesce((select bool_and(coalesce(r.allowed, false) and r.active) from rights r where r.name = p.name and r.tool = t.tool), false) as allowed,
      (select count(*) from log l where l.who = p.name and l.tool = t.tool) as logins,
      (select count(distinct l.day) from log l where l.who = p.name and l.tool = t.tool) as days,
      (select max(u.at) from usage_logins u where u.who = p.name and u.tool = t.tool and not u.is_test) as last_at
      from people p cross join unnest(tool_list) as t(tool)),
  person as (
    select p.name, p.active,
      (select count(*) from log l where l.who = p.name and l.day > today - 7) as logins_7,
      (select count(*) from log l where l.who = p.name) as logins_n,
      (select count(distinct l.day) from log l where l.who = p.name and l.day > today - 7) as days_7,
      (select count(distinct l.day) from log l where l.who = p.name) as days_n,
      (select max(u.at) from usage_logins u where u.who = p.name and not u.is_test) as last_at,
      (select u.tool from usage_logins u where u.who = p.name and not u.is_test order by u.at desc, u.id desc limit 1) as last_tool,
      (select jsonb_object_agg(pt.tool, jsonb_build_object('allowed', pt.allowed, 'logins', pt.logins, 'days', pt.days, 'last_at', pt.last_at))
         from per_tool pt where pt.name = p.name) as tools
      from people p)
  select jsonb_build_object(
    'as_of', now(), 'today', today, 'days', d,
    'since', (select min(at) from usage_logins where not is_test),
    'tools', to_jsonb(tool_list),
    'people', coalesce((select jsonb_agg(to_jsonb(x) order by x.active desc, x.last_at desc nulls last, x.name) from person x), '[]'),
    'daily', (select jsonb_agg(jsonb_build_object('day', g.day,
        'logins', (select count(*) from log l where l.day = g.day),
        'people', (select count(distinct l.who) from log l where l.day = g.day)) order by g.day)
      from (select gs::date as day from generate_series((today - d + 1)::timestamp, today::timestamp, interval '1 day') gs) g),
    'recent', coalesce((select jsonb_agg(jsonb_build_object('at', x.at, 'who', x.who, 'tool', x.tool) order by x.at desc, x.id desc)
      from (select id, at, who, tool from usage_logins where not is_test order by at desc, id desc limit 100) x), '[]')
  ) into doc;
  return doc;
end $$;


--
-- Name: editor_sessions; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.editor_sessions (
    token text NOT NULL,
    display_name text NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    expires_at timestamp with time zone NOT NULL,
    can_view_sensitive boolean DEFAULT false NOT NULL,
    can_view_email_suggestions boolean DEFAULT false NOT NULL,
    can_view_crm boolean DEFAULT false NOT NULL,
    can_edit_crm boolean DEFAULT false NOT NULL,
    can_view_board boolean DEFAULT false NOT NULL,
    can_view_catalogue boolean DEFAULT false NOT NULL,
    can_use_sales boolean DEFAULT false NOT NULL,
    can_use_stock boolean DEFAULT false NOT NULL,
    can_use_perf boolean DEFAULT false NOT NULL,
    can_use_tasks boolean DEFAULT false NOT NULL,
    ip text,
    can_use_access boolean DEFAULT false NOT NULL,
    shared boolean DEFAULT false NOT NULL,
    last_seen_at timestamp with time zone,
    last_tool text
);


--
-- Name: usage_tool_of(public.editor_sessions); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.usage_tool_of(s public.editor_sessions) RETURNS text
    LANGUAGE sql IMMUTABLE
    SET search_path TO 'public'
    AS $$
  select case
    when s.can_use_access then 'access'
    when s.can_use_perf then 'performance'
    when s.can_use_stock then 'inventory'
    when s.can_use_sales then 'registry'
    when s.can_use_tasks then 'tasks'
    when s.can_view_catalogue then 'catalogue'
    when s.can_view_crm then 'crm'
    when s.can_view_board then 'board'
    else 'other' end
$$;


--
-- Name: acc_log; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.acc_log (
    log_id bigint NOT NULL,
    at timestamp with time zone DEFAULT now() NOT NULL,
    actor text NOT NULL,
    person_id uuid,
    person text NOT NULL,
    action text NOT NULL,
    field text,
    old_value text,
    new_value text,
    CONSTRAINT acc_log_action_check CHECK ((action = ANY (ARRAY['add'::text, 'profile'::text, 'right'::text, 'active'::text, 'passcode'::text, 'passcode_view'::text])))
);


--
-- Name: acc_log_log_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.acc_log_log_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: acc_log_log_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.acc_log_log_id_seq OWNED BY public.acc_log.log_id;


--
-- Name: app_news; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.app_news (
    id bigint NOT NULL,
    published_at timestamp with time zone DEFAULT now() NOT NULL,
    title_en text NOT NULL,
    body_en text NOT NULL,
    title_ru text DEFAULT ''::text NOT NULL,
    body_ru text DEFAULT ''::text NOT NULL,
    tools text[] DEFAULT '{}'::text[] NOT NULL,
    CONSTRAINT app_news_body_en_check CHECK ((btrim(body_en) <> ''::text)),
    CONSTRAINT app_news_title_en_check CHECK ((btrim(title_en) <> ''::text))
);


--
-- Name: app_news_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

ALTER TABLE public.app_news ALTER COLUMN id ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME public.app_news_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);


--
-- Name: app_news_seen; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.app_news_seen (
    news_id bigint NOT NULL,
    person_id uuid NOT NULL,
    seen_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: app_tools; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.app_tools (
    id text NOT NULL,
    aliases text[] DEFAULT '{}'::text[] NOT NULL,
    "position" integer NOT NULL,
    name_en text NOT NULL,
    short_en text NOT NULL,
    name_ru text NOT NULL,
    short_ru text NOT NULL,
    desc_en text NOT NULL,
    desc_ru text NOT NULL,
    art text NOT NULL,
    open_rights text[] NOT NULL,
    no_right text NOT NULL,
    active boolean DEFAULT true NOT NULL,
    CONSTRAINT app_tools_id_check CHECK ((id ~ '^[a-z]{2,20}$'::text)),
    CONSTRAINT app_tools_no_right_check CHECK ((no_right = ANY (ARRAY['grey'::text, 'hide'::text])))
);


--
-- Name: auth_attempts; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.auth_attempts (
    id bigint NOT NULL,
    ip text NOT NULL,
    ok boolean NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    device_id bigint
);


--
-- Name: auth_attempts_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.auth_attempts_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: auth_attempts_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.auth_attempts_id_seq OWNED BY public.auth_attempts.id;


--
-- Name: board_users; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.board_users (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    name text NOT NULL,
    signin_hash text NOT NULL,
    can_view_sensitive boolean DEFAULT false NOT NULL,
    can_view_email_suggestions boolean DEFAULT false NOT NULL,
    active boolean DEFAULT true NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    can_view_board boolean DEFAULT false NOT NULL,
    can_view_crm boolean DEFAULT false NOT NULL,
    can_edit_crm boolean DEFAULT false NOT NULL,
    can_import_crm boolean DEFAULT false NOT NULL,
    crm_rep_label text,
    can_export_crm boolean DEFAULT false NOT NULL,
    can_view_catalogue boolean DEFAULT false NOT NULL,
    can_manage_catalogue boolean DEFAULT false NOT NULL,
    can_manage_stock boolean DEFAULT false NOT NULL,
    can_view_sales boolean DEFAULT false NOT NULL,
    can_post_sales boolean DEFAULT false NOT NULL,
    can_void_sales boolean DEFAULT false NOT NULL,
    can_manage_till boolean DEFAULT false NOT NULL,
    can_view_stock boolean DEFAULT false NOT NULL,
    can_view_cost boolean DEFAULT false NOT NULL,
    can_view_performance boolean DEFAULT false NOT NULL,
    can_view_all_cockpits boolean DEFAULT false NOT NULL,
    can_use_floor_tasks boolean DEFAULT false NOT NULL,
    can_use_backoffice_tasks boolean DEFAULT false NOT NULL,
    can_manage_tasks boolean DEFAULT false NOT NULL,
    role text,
    can_refund_sales boolean DEFAULT false NOT NULL,
    can_manage_access boolean DEFAULT false NOT NULL,
    can_view_logins boolean DEFAULT false NOT NULL,
    passcode_enc text,
    passcode_set_at timestamp with time zone,
    can_edit_stock boolean DEFAULT false NOT NULL,
    can_edit_performance boolean DEFAULT false NOT NULL,
    can_view_my_performance boolean DEFAULT false NOT NULL,
    can_view_manager_kpis boolean DEFAULT false NOT NULL,
    CONSTRAINT board_users_edit_perf_needs_view CHECK (((NOT can_edit_performance) OR can_view_performance)),
    CONSTRAINT board_users_manager_kpis_needs_view CHECK (((NOT can_view_manager_kpis) OR can_view_performance)),
    CONSTRAINT board_users_role_check CHECK (((role IS NULL) OR (length(role) <= 80)))
);


--
-- Name: COLUMN board_users.can_view_board; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.board_users.can_view_board IS 'Weekly Board access. Enforced once board-api checks it (not yet deployed).';


--
-- Name: COLUMN board_users.can_view_crm; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.board_users.can_view_crm IS 'CRM instrument: read access.';


--
-- Name: COLUMN board_users.can_edit_crm; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.board_users.can_edit_crm IS 'CRM instrument: write access.';


--
-- Name: COLUMN board_users.can_view_all_cockpits; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.board_users.can_view_all_cockpits IS 'CRM cockpit: may choose whose cockpit to look at. Without it a login sees only its own (crm_rep_label).';


--
-- Name: COLUMN board_users.can_use_floor_tasks; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.board_users.can_use_floor_tasks IS 'Task tracker: sees and works the shop-floor ribbon.';


--
-- Name: COLUMN board_users.can_use_backoffice_tasks; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.board_users.can_use_backoffice_tasks IS 'Task tracker: sees and works the backoffice ribbon.';


--
-- Name: COLUMN board_users.can_manage_tasks; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.board_users.can_manage_tasks IS 'Task tracker: may give a task to someone else and archive tasks.';


--
-- Name: COLUMN board_users.role; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.board_users.role IS 'Job title, a label only: rights are the can_* switches.';


--
-- Name: COLUMN board_users.can_refund_sales; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.board_users.can_refund_sales IS 'Sales: may refund a sale (the refund itself is built later).';


--
-- Name: COLUMN board_users.can_manage_access; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.board_users.can_manage_access IS 'Access tool: people, rights, passcodes.';


--
-- Name: COLUMN board_users.can_view_logins; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.board_users.can_view_logins IS 'Access tool: the login log.';


--
-- Name: COLUMN board_users.passcode_enc; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.board_users.passcode_enc IS 'The passcode as issued by the Access tool, encrypted by access-api (the key is not in the database). Null: set before the tool, cannot be shown.';


--
-- Name: COLUMN board_users.can_edit_performance; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.board_users.can_edit_performance IS 'Performance: may edit. Needs can_view_performance (a table check and the Access tool keep the two in step).';


--
-- Name: COLUMN board_users.can_view_my_performance; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.board_users.can_view_my_performance IS 'Performance: may see their own target, sales and programmes ("My performance"). Stands alone: it does not need can_view_performance.';


--
-- Name: COLUMN board_users.can_view_manager_kpis; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.board_users.can_view_manager_kpis IS 'Performance: may see and edit the managers'' scorecards. Needs can_view_performance (a table check and the Access tool keep the two in step).';


--
-- Name: cat_article_alias; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.cat_article_alias (
    article text NOT NULL,
    model_id text NOT NULL,
    variant_id text NOT NULL,
    size text,
    reason text NOT NULL,
    added_at timestamp with time zone DEFAULT now()
);


--
-- Name: cat_attributes; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.cat_attributes (
    variant_id text NOT NULL,
    key text NOT NULL,
    value text NOT NULL,
    value_num numeric,
    flag text NOT NULL,
    import_run bigint,
    CONSTRAINT cat_attributes_flag_check CHECK ((flag = ANY (ARRAY['confirmed'::text, 'colibri_only'::text, 'unconfirmed'::text, 'conflict'::text])))
);


--
-- Name: cat_expected_keys; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.cat_expected_keys (
    category text NOT NULL,
    key text NOT NULL,
    section text NOT NULL,
    crucial boolean DEFAULT false NOT NULL,
    sort_order integer DEFAULT 0 NOT NULL
);


--
-- Name: cat_facet_revision; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.cat_facet_revision (
    singleton boolean DEFAULT true NOT NULL,
    counter bigint DEFAULT 0 NOT NULL,
    rebuilt_at timestamp with time zone,
    unfiltered_facets jsonb,
    total_models bigint,
    dirty boolean DEFAULT false NOT NULL,
    CONSTRAINT cat_facet_revision_singleton_check CHECK (singleton)
);


--
-- Name: cat_filter_candidates_v2; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.cat_filter_candidates_v2 (
    candidate_id bigint NOT NULL,
    model_id text NOT NULL,
    variant_id text,
    sort_order integer,
    origin text NOT NULL,
    serial text,
    price numeric,
    size_key text,
    size_meta jsonb,
    c jsonb NOT NULL
);


--
-- Name: cat_filter_options_v2; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.cat_filter_options_v2 (
    group_key text NOT NULL,
    value jsonb NOT NULL
);


--
-- Name: cat_import_runs; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.cat_import_runs (
    id bigint NOT NULL,
    source_file text NOT NULL,
    source_built text,
    run_at timestamp with time zone DEFAULT now() NOT NULL,
    run_by text DEFAULT 'claude'::text NOT NULL,
    counts jsonb DEFAULT '{}'::jsonb NOT NULL,
    notes text
);


--
-- Name: cat_import_runs_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.cat_import_runs_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: cat_import_runs_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.cat_import_runs_id_seq OWNED BY public.cat_import_runs.id;


--
-- Name: cat_import_tokens; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.cat_import_tokens (
    token_hash text NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    expires_at timestamp with time zone DEFAULT (now() + '02:00:00'::interval) NOT NULL,
    used_at timestamp with time zone,
    note text,
    purpose text DEFAULT 'load'::text NOT NULL
);


--
-- Name: cat_incoming; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.cat_incoming (
    serial text NOT NULL,
    variant_id text NOT NULL,
    model_id text NOT NULL,
    size text,
    shipment text,
    shipped_on date,
    source text NOT NULL,
    clone_from text,
    added_at timestamp with time zone DEFAULT now(),
    article text
);


--
-- Name: TABLE cat_incoming; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON TABLE public.cat_incoming IS 'Pieces shipped by a brand but not yet in Colibri stock. A piece stops counting as in transit as soon as its serial appears in cat_pieces.';


--
-- Name: cat_links; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.cat_links (
    model_id text NOT NULL,
    linked_model_id text NOT NULL,
    kind text DEFAULT 'same_collection'::text NOT NULL,
    rank integer DEFAULT 0 NOT NULL
);


--
-- Name: ops_pieces; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.ops_pieces (
    piece_id uuid DEFAULT gen_random_uuid() NOT NULL,
    store_id smallint NOT NULL,
    brand text NOT NULL,
    serial text NOT NULL,
    article text,
    model_id text,
    variant_id text,
    size text,
    state text NOT NULL,
    state_since timestamp with time zone DEFAULT now() NOT NULL,
    hold_client_id text,
    hold_until date,
    state_note text,
    first_seen_at timestamp with time zone DEFAULT now() NOT NULL,
    last_seen_run bigint,
    last_seen_at timestamp with time zone,
    sold_line_id uuid,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    shipped_on date,
    barcode text,
    receipt_id bigint,
    price_uzs bigint,
    serial_pending boolean DEFAULT false NOT NULL,
    shipment text,
    arrived_on date,
    from_upload boolean DEFAULT false NOT NULL,
    temp_serial text,
    colibri_serial text,
    CONSTRAINT ops_pieces_state_check CHECK ((state = ANY (ARRAY['in_transit'::text, 'in_stock'::text, 'reserved'::text, 'booked_out'::text, 'damaged'::text, 'sold'::text, 'not_received'::text])))
);


--
-- Name: COLUMN ops_pieces.price_uzs; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.ops_pieces.price_uzs IS 'Retail price in UZS. Set by our tools; a Colibri load sets it only when it creates the piece.';


--
-- Name: COLUMN ops_pieces.serial_pending; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.ops_pieces.serial_pending IS 'The serial is a temporary number (T-…) given to a piece uploaded in transit without its serial.';


--
-- Name: COLUMN ops_pieces.shipment; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.ops_pieces.shipment IS 'The shipment a piece in transit travels in, as the upload file names it.';


--
-- Name: COLUMN ops_pieces.arrived_on; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.ops_pieces.arrived_on IS 'The day the piece arrived in the boutique.';


--
-- Name: COLUMN ops_pieces.from_upload; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.ops_pieces.from_upload IS 'Created by a stock upload (stk_import), not by a Colibri load.';


--
-- Name: COLUMN ops_pieces.temp_serial; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.ops_pieces.temp_serial IS 'The temporary number (T-…) the piece was created with when uploaded without its serial. Never cleared.';


--
-- Name: cat_live_incoming; Type: VIEW; Schema: public; Owner: -
--

CREATE VIEW public.cat_live_incoming WITH (security_invoker='true') AS
 SELECT o.serial,
    o.variant_id,
    o.model_id,
    o.size,
    COALESCE(o.shipped_on, i.shipped_on) AS shipped_on,
    COALESCE(NULLIF(btrim(o.shipment), ''::text), i.shipment) AS shipment
   FROM (public.ops_pieces o
     LEFT JOIN LATERAL ( SELECT c.shipment,
            c.shipped_on
           FROM public.cat_incoming c
          WHERE (upper(btrim(c.serial)) = upper(btrim(o.serial)))
          ORDER BY (c.serial COLLATE "C")
         LIMIT 1) i ON (true))
  WHERE ((o.state = 'in_transit'::text) AND (o.variant_id IS NOT NULL));


--
-- Name: cat_live_pieces; Type: VIEW; Schema: public; Owner: -
--

CREATE VIEW public.cat_live_pieces WITH (security_invoker='true') AS
 SELECT (piece_id)::text AS id,
    serial,
    variant_id,
    size,
    price_uzs,
    barcode
   FROM public.ops_pieces o
  WHERE ((state = 'in_stock'::text) AND (variant_id IS NOT NULL));


--
-- Name: cat_models; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.cat_models (
    model_id text NOT NULL,
    article text NOT NULL,
    brand text NOT NULL,
    brand_raw text[] DEFAULT '{}'::text[] NOT NULL,
    category text NOT NULL,
    retail_category text NOT NULL,
    subcategory text,
    collection text,
    model_name text,
    gender text,
    material text,
    name_en text,
    name_ru text,
    in_stock boolean DEFAULT false NOT NULL,
    qty_stock integer DEFAULT 0 NOT NULL,
    price_min_uzs bigint,
    price_max_uzs bigint,
    latest_arrival_year integer,
    arrival_years integer[] DEFAULT '{}'::integer[] NOT NULL,
    variant_count integer DEFAULT 1 NOT NULL,
    completeness integer DEFAULT 0 NOT NULL,
    missing_crucial text[] DEFAULT '{}'::text[] NOT NULL,
    has_unconfirmed boolean DEFAULT false NOT NULL,
    image_key text,
    search_text text DEFAULT ''::text NOT NULL,
    import_run bigint,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    metal_keys text[] DEFAULT '{}'::text[] NOT NULL,
    stone_keys text[] DEFAULT '{}'::text[] NOT NULL,
    movement text,
    case_mm numeric,
    qty_transit integer DEFAULT 0 NOT NULL,
    size_keys text[] DEFAULT '{}'::text[] NOT NULL,
    hs_code text,
    ikpu text,
    latest_arrival_date date,
    is_new boolean DEFAULT false NOT NULL,
    new_since timestamp with time zone,
    new_by text,
    to_order boolean DEFAULT false NOT NULL,
    order_price_min_uzs bigint,
    order_price_max_uzs bigint,
    avail_rank smallint DEFAULT 3 NOT NULL,
    list_price_min_uzs bigint,
    list_price_max_uzs bigint,
    hidden boolean DEFAULT false NOT NULL,
    gone_since timestamp with time zone,
    CONSTRAINT cat_models_category_check CHECK ((category = ANY (ARRAY['watch'::text, 'jewellery'::text, 'accessory'::text]))),
    CONSTRAINT cat_models_gender_check CHECK ((gender = ANY (ARRAY['women'::text, 'men'::text, 'unisex'::text])))
);


--
-- Name: COLUMN cat_models.is_new; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.cat_models.is_new IS 'Created by a stock upload: shown as "New — details incomplete" until someone with the catalogue right clears it.';


--
-- Name: COLUMN cat_models.new_since; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.cat_models.new_since IS 'When the stock upload created the design.';


--
-- Name: COLUMN cat_models.new_by; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.cat_models.new_by IS 'Who uploaded the file that created the design.';


--
-- Name: COLUMN cat_models.to_order; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.cat_models.to_order IS 'Some colour of the design is marked to order (cat_refresh_to_order).';


--
-- Name: COLUMN cat_models.avail_rank; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.cat_models.avail_rank IS '0 in stock, 1 in transit, 2 to order, 3 otherwise (cat_avail_rank).';


--
-- Name: COLUMN cat_models.list_price_min_uzs; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.cat_models.list_price_min_uzs IS 'Price the design is listed by: order_price_min_uzs when avail_rank = 2, else price_min_uzs (trigger cat_models_list_price).';


--
-- Name: COLUMN cat_models.list_price_max_uzs; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.cat_models.list_price_max_uzs IS 'Price the design is listed by: order_price_max_uzs when avail_rank = 2, else price_max_uzs (trigger cat_models_list_price).';


--
-- Name: COLUMN cat_models.hidden; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.cat_models.hidden IS 'Not shown in the Catalogue: made by to-order rows, off order, never a piece, not from Colibri (cat_refresh_hidden).';


--
-- Name: COLUMN cat_models.gone_since; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.cat_models.gone_since IS 'When a Catalogue load first found that Colibri no longer sends this design; null while Colibri sends it. A gone design is hidden, not deleted, and comes back when Colibri sends it again.';


--
-- Name: cat_overlay; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.cat_overlay (
    variant_id text NOT NULL,
    key text NOT NULL,
    value text NOT NULL,
    value_num numeric,
    source text NOT NULL,
    previous text,
    added_at timestamp with time zone DEFAULT now(),
    flag text DEFAULT 'confirmed'::text NOT NULL,
    CONSTRAINT cat_overlay_flag_check CHECK ((flag = ANY (ARRAY['confirmed'::text, 'unconfirmed'::text])))
);


--
-- Name: TABLE cat_overlay; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON TABLE public.cat_overlay IS 'Values from brand catalogues (brand wins). Re-applied after every cat_load so a stock reload never loses them.';


--
-- Name: cat_photos; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.cat_photos (
    id bigint NOT NULL,
    model_id text NOT NULL,
    variant_id text,
    ord integer DEFAULT 1 NOT NULL,
    path_full text NOT NULL,
    path_thumb text NOT NULL,
    width integer,
    height integer,
    bytes_full integer,
    bytes_thumb integer,
    source text DEFAULT 'website'::text NOT NULL,
    source_file text NOT NULL,
    source_slug text,
    added_at timestamp with time zone DEFAULT now() NOT NULL,
    added_by text
);


--
-- Name: cat_photos_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.cat_photos_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: cat_photos_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.cat_photos_id_seq OWNED BY public.cat_photos.id;


--
-- Name: cat_photos_removed; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.cat_photos_removed (
    model_id text NOT NULL,
    source_file text NOT NULL,
    removed_at timestamp with time zone DEFAULT now() NOT NULL,
    removed_by text
);


--
-- Name: cat_piece_sizes; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.cat_piece_sizes (
    source_kind text NOT NULL,
    source_id text NOT NULL,
    variant_id text NOT NULL,
    serial text,
    raw_size text,
    size_key text,
    size_meta jsonb,
    CONSTRAINT cat_piece_sizes_source_kind_check CHECK ((source_kind = ANY (ARRAY['boutique'::text, 'transit'::text])))
);


--
-- Name: cat_pieces; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.cat_pieces (
    id bigint NOT NULL,
    serial text NOT NULL,
    variant_id text NOT NULL,
    size text,
    price_uzs bigint,
    import_run bigint,
    barcode text
);


--
-- Name: cat_pieces_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.cat_pieces_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: cat_pieces_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.cat_pieces_id_seq OWNED BY public.cat_pieces.id;


--
-- Name: cat_reports; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.cat_reports (
    id bigint NOT NULL,
    model_id text NOT NULL,
    variant_id text,
    field_key text,
    message text NOT NULL,
    reported_by text NOT NULL,
    status text DEFAULT 'open'::text NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    closed_by text,
    closed_at timestamp with time zone,
    CONSTRAINT cat_reports_message_check CHECK (((length(message) >= 1) AND (length(message) <= 1000))),
    CONSTRAINT cat_reports_status_check CHECK ((status = ANY (ARRAY['open'::text, 'fixed'::text, 'rejected'::text])))
);


--
-- Name: cat_reports_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.cat_reports_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: cat_reports_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.cat_reports_id_seq OWNED BY public.cat_reports.id;


--
-- Name: cat_size_coded_brands; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.cat_size_coded_brands (
    brand text NOT NULL
);


--
-- Name: cat_size_options; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.cat_size_options (
    size_key text NOT NULL,
    size_meta jsonb NOT NULL
);


--
-- Name: cat_text_ru; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.cat_text_ru (
    en text NOT NULL,
    ru text NOT NULL,
    source text DEFAULT 'claude'::text NOT NULL,
    added_at timestamp with time zone DEFAULT now()
);


--
-- Name: TABLE cat_text_ru; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON TABLE public.cat_text_ru IS 'Russian for attribute values written in English (keyed by the exact English text, so it survives every catalogue reload). The model page shows ru when the page is in Russian.';


--
-- Name: cat_variant_facets; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.cat_variant_facets (
    variant_id text NOT NULL,
    materials text[] DEFAULT '{}'::text[] NOT NULL,
    stone_types text[] DEFAULT '{}'::text[] NOT NULL,
    stone_presence text NOT NULL,
    case_mm numeric,
    movement text,
    spec_size_key text,
    spec_size_meta jsonb,
    CONSTRAINT cat_variant_facets_stone_presence_check CHECK ((stone_presence = ANY (ARRAY['with_stones'::text, 'without_stones'::text, 'unspecified'::text])))
);


--
-- Name: cat_variants; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.cat_variants (
    variant_id text NOT NULL,
    model_id text NOT NULL,
    colour_code text,
    colour_name_en text,
    colour_name_ru text,
    material text,
    in_stock boolean DEFAULT false NOT NULL,
    qty_stock integer DEFAULT 0 NOT NULL,
    qty_in integer DEFAULT 0 NOT NULL,
    qty_sold integer DEFAULT 0 NOT NULL,
    price_uzs bigint,
    arrival_years integer[] DEFAULT '{}'::integer[] NOT NULL,
    description_ru text,
    description_en text,
    found_online boolean DEFAULT false NOT NULL,
    confidence text,
    sources text[] DEFAULT '{}'::text[] NOT NULL,
    conflicts text,
    notes text,
    sort_order integer DEFAULT 0 NOT NULL,
    import_run bigint,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    qty_transit integer DEFAULT 0 NOT NULL,
    to_order boolean DEFAULT false NOT NULL,
    order_price_uzs bigint,
    order_sizes text,
    to_order_since timestamp with time zone,
    to_order_by text,
    CONSTRAINT cat_variants_confidence_check CHECK ((confidence = ANY (ARRAY['high'::text, 'medium'::text, 'low'::text])))
);


--
-- Name: COLUMN cat_variants.to_order; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.cat_variants.to_order IS 'Marked orderable by a stock upload row "Под заказ"; no piece behind it.';


--
-- Name: COLUMN cat_variants.order_price_uzs; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.cat_variants.order_price_uzs IS 'The to-order row''s retail price in soums; null = price on request.';


--
-- Name: COLUMN cat_variants.order_sizes; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.cat_variants.order_sizes IS 'The to-order row''s Размер cell (free text): sizes to order.';


--
-- Name: crm_client_dld_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.crm_client_dld_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: crm_client_now; Type: VIEW; Schema: public; Owner: -
--

CREATE VIEW public.crm_client_now WITH (security_invoker='true') AS
 SELECT c.client_id,
    c.client_id AS client_now
   FROM public.crm_clients c
  WHERE (COALESCE(c.merged_into, ''::text) = ''::text)
UNION ALL
 SELECT c.client_id,
    c.merged_into AS client_now
   FROM (public.crm_clients c
     LEFT JOIN public.crm_clients c2 ON ((c2.client_id = c.merged_into)))
  WHERE ((COALESCE(c.merged_into, ''::text) <> ''::text) AND (COALESCE(c2.merged_into, ''::text) = ''::text))
UNION ALL
 SELECT c.client_id,
    c2.merged_into AS client_now
   FROM (public.crm_clients c
     JOIN public.crm_clients c2 ON ((c2.client_id = c.merged_into)))
  WHERE ((COALESCE(c.merged_into, ''::text) <> ''::text) AND (COALESCE(c2.merged_into, ''::text) <> ''::text));


--
-- Name: crm_client_prs_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.crm_client_prs_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: crm_transactions; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.crm_transactions (
    id bigint NOT NULL,
    client_id text NOT NULL,
    sold_at date NOT NULL,
    brand text,
    category text,
    item text,
    qty integer,
    gross_uzs numeric(14,0),
    discount_pct numeric(6,4),
    net_uzs numeric(14,0),
    advisor text,
    article text,
    import_batch bigint,
    cat_model_id text,
    cat_variant_id text,
    cat_name_ru text,
    cat_name_en text,
    cat_thumb_url text,
    ticket_line_id uuid
);


--
-- Name: crm_transactions_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.crm_transactions_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: crm_transactions_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.crm_transactions_id_seq OWNED BY public.crm_transactions.id;


--
-- Name: ops_ticket_lines; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.ops_ticket_lines (
    line_id uuid DEFAULT gen_random_uuid() NOT NULL,
    ticket_id uuid NOT NULL,
    line_no integer NOT NULL,
    kind text DEFAULT 'sale'::text NOT NULL,
    article text,
    item_name text,
    size text,
    model_id text,
    variant_id text,
    piece_id uuid,
    serial_raw text,
    qty integer DEFAULT 1 NOT NULL,
    price_list numeric(14,0),
    price_current numeric(14,0),
    discount_pct numeric(6,4),
    discount_amt numeric(14,0),
    net numeric(14,0),
    brand_raw text,
    colour text,
    extra jsonb,
    purchase_no bigint DEFAULT nextval('public.crm_transactions_id_seq'::regclass) NOT NULL,
    CONSTRAINT ops_ticket_lines_kind_check CHECK ((kind = ANY (ARRAY['sale'::text, 'refund'::text])))
);


--
-- Name: COLUMN ops_ticket_lines.purchase_no; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.ops_ticket_lines.purchase_no IS 'The number the CRM knows this purchase by. From the sequence of the old copy (crm_transactions), so the numbers of old lines are kept.';


--
-- Name: ops_tickets; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.ops_tickets (
    ticket_id uuid DEFAULT gen_random_uuid() NOT NULL,
    store_id smallint NOT NULL,
    source text NOT NULL,
    ticket_no text NOT NULL,
    sold_at date NOT NULL,
    seller text,
    seller_raw text,
    client_id text,
    card_no text,
    entered_by text,
    note text,
    fiscal_ref text,
    status text DEFAULT 'posted'::text NOT NULL,
    source_file text,
    loaded_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    client_raw text,
    receipt_text text,
    walk_in boolean DEFAULT false NOT NULL,
    void_reason text,
    voided_by text,
    voided_at timestamp with time zone,
    colibri_no text,
    display_no text,
    colibri_check text,
    colibri_note text,
    colibri_seen_at timestamp with time zone,
    discount_reason text,
    CONSTRAINT ops_tickets_colibri_check_check CHECK ((colibri_check = ANY (ARRAY['matched'::text, 'differs'::text]))),
    CONSTRAINT ops_tickets_source_check CHECK ((source = ANY (ARRAY['colibri'::text, 'delardi'::text, 'training'::text]))),
    CONSTRAINT ops_tickets_status_check CHECK ((status = ANY (ARRAY['posted'::text, 'void'::text])))
);


--
-- Name: COLUMN ops_tickets.discount_reason; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.ops_tickets.discount_reason IS 'Till sale: why a line was discounted above 10% (typed once per sale). Shown in the till''s ticket view, never on the receipt.';


--
-- Name: crm_sale_facts; Type: VIEW; Schema: public; Owner: -
--

CREATE VIEW public.crm_sale_facts WITH (security_invoker='true') AS
 SELECT l.purchase_no AS id,
    cm.client_now AS client_id,
    k.sold_at,
    COALESCE(
        CASE
            WHEN ((COALESCE(btrim(m.brand), ''::text) = ''::text) OR (lower(btrim(m.brand)) = 'unassigned'::text)) THEN NULL::text
            WHEN (m.brand = COALESCE(t.brand, l.brand_raw)) THEN m.brand
            ELSE public.crm_brand_canon(m.brand)
        END, t.brand, l.brand_raw) AS brand,
    public.crm_category_word(m.retail_category, t.category, m.category) AS category,
        CASE
            WHEN (t.id IS NOT NULL) THEN t.item
            ELSE l.item_name
        END AS item,
        CASE
            WHEN (l.kind = 'refund'::text) THEN (- l.qty)
            ELSE l.qty
        END AS qty,
    (
        CASE
            WHEN (l.kind = 'refund'::text) THEN (- l.price_current)
            ELSE l.price_current
        END)::numeric(14,0) AS gross_uzs,
    l.discount_pct,
    (
        CASE
            WHEN (l.kind = 'refund'::text) THEN (- l.net)
            ELSE l.net
        END)::numeric(14,0) AS net_uzs,
    COALESCE(NULLIF(btrim((l.extra ->> 'seller'::text)), ''::text), k.seller) AS advisor,
        CASE
            WHEN (t.id IS NOT NULL) THEN t.article
            ELSE l.article
        END AS article,
    t.import_batch,
    COALESCE(l.model_id, t.cat_model_id) AS cat_model_id,
    l.line_id AS ticket_line_id,
        CASE
            WHEN (t.id IS NOT NULL) THEN t.brand
            ELSE l.brand_raw
        END AS brand_stored,
    k.ticket_id,
    k.ticket_no,
    'ticket'::text AS origin,
    k.client_id AS client_on_ticket,
    m.retail_category AS category_catalogue,
    l.item_name AS item_ticket,
    l.article AS article_ticket,
    l.variant_id AS variant_ticket,
    COALESCE(l.variant_id,
        CASE
            WHEN (t.cat_model_id = COALESCE(l.model_id, t.cat_model_id)) THEN t.cat_variant_id
            ELSE NULL::text
        END) AS variant_known
   FROM ((((public.crm_client_now cm
     JOIN public.ops_tickets k ON ((k.client_id = cm.client_id)))
     JOIN public.ops_ticket_lines l ON ((l.ticket_id = k.ticket_id)))
     LEFT JOIN public.crm_transactions t ON ((t.ticket_line_id = l.line_id)))
     LEFT JOIN public.cat_models m ON ((m.model_id = COALESCE(l.model_id, t.cat_model_id))))
  WHERE ((k.status = 'posted'::text) AND (k.source <> 'training'::text))
UNION ALL
 SELECT t.id,
    cm.client_now AS client_id,
    t.sold_at,
    COALESCE(
        CASE
            WHEN ((COALESCE(btrim(m.brand), ''::text) = ''::text) OR (lower(btrim(m.brand)) = 'unassigned'::text)) THEN NULL::text
            WHEN (m.brand = t.brand) THEN t.brand
            ELSE public.crm_brand_canon(m.brand)
        END, t.brand) AS brand,
    public.crm_category_word(m.retail_category, t.category, m.category) AS category,
    t.item,
    t.qty,
    t.gross_uzs,
    t.discount_pct,
    t.net_uzs,
    t.advisor,
    t.article,
    t.import_batch,
    t.cat_model_id,
    t.ticket_line_id,
    t.brand AS brand_stored,
    NULL::uuid AS ticket_id,
    NULL::text AS ticket_no,
        CASE
            WHEN (t.sold_at < '2023-01-01'::date) THEN 'history'::text
            ELSE 'unlinked'::text
        END AS origin,
    NULL::text AS client_on_ticket,
    m.retail_category AS category_catalogue,
    NULL::text AS item_ticket,
    NULL::text AS article_ticket,
    NULL::text AS variant_ticket,
    t.cat_variant_id AS variant_known
   FROM ((public.crm_client_now cm
     JOIN public.crm_transactions t ON ((t.client_id = cm.client_id)))
     LEFT JOIN public.cat_models m ON ((m.model_id = t.cat_model_id)))
  WHERE (t.ticket_line_id IS NULL)
UNION ALL
 SELECT t.id,
    NULL::text AS client_id,
    t.sold_at,
    COALESCE(
        CASE
            WHEN ((COALESCE(btrim(m.brand), ''::text) = ''::text) OR (lower(btrim(m.brand)) = 'unassigned'::text)) THEN NULL::text
            WHEN (m.brand = t.brand) THEN t.brand
            ELSE public.crm_brand_canon(m.brand)
        END, t.brand) AS brand,
    public.crm_category_word(m.retail_category, t.category, m.category) AS category,
    t.item,
    t.qty,
    t.gross_uzs,
    t.discount_pct,
    t.net_uzs,
    t.advisor,
    t.article,
    t.import_batch,
    t.cat_model_id,
    t.ticket_line_id,
    t.brand AS brand_stored,
    NULL::uuid AS ticket_id,
    NULL::text AS ticket_no,
        CASE
            WHEN (t.sold_at < '2023-01-01'::date) THEN 'history'::text
            ELSE 'unlinked'::text
        END AS origin,
    NULL::text AS client_on_ticket,
    m.retail_category AS category_catalogue,
    NULL::text AS item_ticket,
    NULL::text AS article_ticket,
    NULL::text AS variant_ticket,
    t.cat_variant_id AS variant_known
   FROM (public.crm_transactions t
     LEFT JOIN public.cat_models m ON ((m.model_id = t.cat_model_id)))
  WHERE ((t.ticket_line_id IS NULL) AND (t.client_id IS NULL));


--
-- Name: crm_client_totals_next; Type: VIEW; Schema: public; Owner: -
--

CREATE VIEW public.crm_client_totals_next WITH (security_invoker='true') AS
 SELECT client_id,
    sum(net_uzs) AS lifetime_spend_uzs,
    (NULLIF(count(DISTINCT sold_at), 0))::integer AS purchase_occasions,
    (sum(qty))::integer AS items_bought,
    min(sold_at) AS first_purchase_at,
    max(sold_at) AS last_purchase_at,
    (NULLIF(count(DISTINCT advisor), 0))::integer AS advisors_seen,
    (count(*))::integer AS lines,
    (count(*) FILTER (WHERE (origin <> 'ticket'::text)))::integer AS history_lines,
    sum(net_uzs) FILTER (WHERE (origin <> 'ticket'::text)) AS history_net_uzs
   FROM public.crm_sale_facts n
  GROUP BY client_id;


--
-- Name: crm_contacts; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.crm_contacts (
    id bigint NOT NULL,
    client_id text NOT NULL,
    contacted_on date NOT NULL,
    by_name text NOT NULL,
    channel text NOT NULL,
    note text,
    created_by text NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT crm_contacts_channel_check CHECK ((channel = ANY (ARRAY['visit'::text, 'call'::text, 'telegram'::text, 'whatsapp'::text, 'email'::text, 'other'::text])))
);


--
-- Name: crm_contacts_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.crm_contacts_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: crm_contacts_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.crm_contacts_id_seq OWNED BY public.crm_contacts.id;


--
-- Name: crm_events; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.crm_events (
    id bigint NOT NULL,
    client_id text,
    at timestamp with time zone DEFAULT now() NOT NULL,
    actor text NOT NULL,
    action text NOT NULL,
    field text,
    old_value text,
    new_value text,
    note text
);


--
-- Name: crm_events_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.crm_events_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: crm_events_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.crm_events_id_seq OWNED BY public.crm_events.id;


--
-- Name: crm_export_log; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.crm_export_log (
    id bigint NOT NULL,
    at timestamp with time zone DEFAULT now() NOT NULL,
    actor text NOT NULL,
    kind text NOT NULL,
    filters jsonb DEFAULT '{}'::jsonb NOT NULL,
    rows_out integer NOT NULL,
    with_phones boolean NOT NULL
);


--
-- Name: crm_export_log_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.crm_export_log_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: crm_export_log_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.crm_export_log_id_seq OWNED BY public.crm_export_log.id;


--
-- Name: crm_health_snapshots; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.crm_health_snapshots (
    day date NOT NULL,
    taken_at timestamp with time zone DEFAULT now() NOT NULL,
    records integer,
    decision integer,
    confirm integer,
    done integer,
    set_aside integer,
    deleted integer,
    merged integer,
    fields jsonb
);


--
-- Name: crm_import_batches; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.crm_import_batches (
    id bigint NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    created_by text NOT NULL,
    status text DEFAULT 'staged'::text NOT NULL,
    period_from date,
    period_to date,
    report_date date,
    files jsonb DEFAULT '[]'::jsonb NOT NULL,
    summary jsonb,
    decided_at timestamp with time zone,
    decided_by text,
    undone_at timestamp with time zone,
    undone_by text,
    note text,
    CONSTRAINT crm_import_batches_status_check CHECK ((status = ANY (ARRAY['staged'::text, 'applied'::text, 'discarded'::text, 'undone'::text])))
);


--
-- Name: crm_import_batches_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.crm_import_batches_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: crm_import_batches_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.crm_import_batches_id_seq OWNED BY public.crm_import_batches.id;


--
-- Name: crm_import_buyers; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.crm_import_buyers (
    batch_id bigint NOT NULL,
    row_no integer NOT NULL,
    surname text,
    first_name text,
    patronymic text,
    phone_raw text,
    phone_norm text,
    items integer,
    amount numeric,
    name_key text
);


--
-- Name: crm_import_cards; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.crm_import_cards (
    batch_id bigint NOT NULL,
    row_no integer NOT NULL,
    surname text,
    first_name text,
    patronymic text,
    phone_raw text,
    phone_norm text,
    dob date,
    gender text,
    reg_discount numeric,
    super_discount numeric,
    accumulated numeric,
    name_key text,
    client_id text,
    match text
);


--
-- Name: crm_import_changes; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.crm_import_changes (
    id bigint NOT NULL,
    batch_id bigint NOT NULL,
    client_id text,
    kind text NOT NULL,
    field text,
    old_value text,
    new_value text,
    tx_id bigint,
    at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: crm_import_changes_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.crm_import_changes_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: crm_import_changes_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.crm_import_changes_id_seq OWNED BY public.crm_import_changes.id;


--
-- Name: crm_import_lines; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.crm_import_lines (
    batch_id bigint NOT NULL,
    row_no integer NOT NULL,
    sold_at date NOT NULL,
    name_raw text,
    name_key text,
    card_no text,
    reg_discount numeric,
    item text,
    article text,
    colour text,
    size text,
    qty integer,
    gross numeric,
    discount_pct numeric,
    net numeric,
    note text,
    phone_norm text,
    advisor text,
    brand text,
    category text,
    client_id text,
    match text,
    candidates text[],
    new_key text,
    dup_tx_id bigint,
    decision text,
    advisor_raw text,
    fill_brand text,
    fill_advisor text
);


--
-- Name: crm_import_sales; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.crm_import_sales (
    batch_id bigint NOT NULL,
    row_no integer NOT NULL,
    sold_at date,
    item text,
    article text,
    qty integer,
    size text,
    seller text,
    gross numeric,
    net numeric,
    discount_pct numeric,
    note text,
    brand_raw text,
    used boolean DEFAULT false NOT NULL
);


--
-- Name: crm_import_tokens; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.crm_import_tokens (
    token_hash text NOT NULL,
    purpose text DEFAULT 'crm_load'::text NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    expires_at timestamp with time zone DEFAULT (now() + '02:00:00'::interval) NOT NULL,
    used_at timestamp with time zone,
    note text
);


--
-- Name: TABLE crm_import_tokens; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON TABLE public.crm_import_tokens IS 'One-time keys for the crm-import edge function. Only the digest is stored; keys expire in two hours and are claimed on first use.';


--
-- Name: crm_important_dates; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.crm_important_dates (
    id bigint NOT NULL,
    client_id text NOT NULL,
    kind text NOT NULL,
    label text,
    month integer NOT NULL,
    day integer NOT NULL,
    year integer,
    created_by text NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT crm_important_dates_day_check CHECK (((day >= 1) AND (day <= 31))),
    CONSTRAINT crm_important_dates_kind_check CHECK ((kind = ANY (ARRAY['anniversary'::text, 'partner_birthday'::text, 'child_birthday'::text, 'other'::text]))),
    CONSTRAINT crm_important_dates_month_check CHECK (((month >= 1) AND (month <= 12))),
    CONSTRAINT crm_important_dates_year_check CHECK (((year >= 1900) AND (year <= 2100)))
);


--
-- Name: crm_important_dates_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.crm_important_dates_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: crm_important_dates_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.crm_important_dates_id_seq OWNED BY public.crm_important_dates.id;


--
-- Name: crm_lines_next; Type: VIEW; Schema: public; Owner: -
--

CREATE VIEW public.crm_lines_next WITH (security_invoker='true') AS
 SELECT f.id,
    f.client_id,
    f.sold_at,
    f.brand,
    f.category,
    f.item,
    f.qty,
    f.gross_uzs,
    f.discount_pct,
    f.net_uzs,
    f.advisor,
    f.article,
    f.import_batch,
    f.cat_model_id,
    d.variant_id AS cat_variant_id,
    d.name_ru AS cat_name_ru,
    d.name_en AS cat_name_en,
    d.thumb_url AS cat_thumb_url,
    f.ticket_line_id,
    f.brand_stored,
    f.ticket_id,
    f.ticket_no,
    f.origin,
    f.client_on_ticket,
    f.category_catalogue,
    f.item_ticket,
    f.article_ticket,
    f.variant_ticket
   FROM ((public.crm_sale_facts f
     LEFT JOIN LATERAL ( SELECT COALESCE(f.variant_known, ( SELECT x.variant_id
                   FROM public.cat_match_article(f.article) x(model_id, variant_id)
                  WHERE ((f.cat_model_id IS NOT NULL) AND (x.model_id = f.cat_model_id)))) AS v) a ON (true))
     LEFT JOIN LATERAL public.cat_txn_display(f.cat_model_id, a.v, f.item) d(variant_id, name_ru, name_en, thumb_url) ON (true));


--
-- Name: crm_lines; Type: VIEW; Schema: public; Owner: -
--

CREATE VIEW public.crm_lines WITH (security_invoker='true') AS
 SELECT id,
    client_id,
    sold_at,
    brand,
    category,
    item,
    qty,
    gross_uzs,
    discount_pct,
    net_uzs,
    advisor,
    article,
    import_batch,
    cat_model_id,
    cat_variant_id,
    cat_name_ru,
    cat_name_en,
    cat_thumb_url,
    ticket_line_id,
    brand_stored,
    ticket_id,
    ticket_no
   FROM public.crm_lines_next;


--
-- Name: crm_lines_copy; Type: VIEW; Schema: public; Owner: -
--

CREATE VIEW public.crm_lines_copy WITH (security_invoker='true') AS
 SELECT t.id,
    t.client_id,
    t.sold_at,
    COALESCE(
        CASE
            WHEN ((COALESCE(btrim(m.brand), ''::text) = ''::text) OR (lower(btrim(m.brand)) = 'unassigned'::text)) THEN NULL::text
            WHEN (m.brand = t.brand) THEN t.brand
            ELSE public.crm_brand_canon(m.brand)
        END, t.brand) AS brand,
    t.category,
    t.item,
    t.qty,
    t.gross_uzs,
    t.discount_pct,
    t.net_uzs,
    t.advisor,
    t.article,
    t.import_batch,
    t.cat_model_id,
    t.cat_variant_id,
    t.cat_name_ru,
    t.cat_name_en,
    t.cat_thumb_url,
    t.ticket_line_id,
    t.brand AS brand_stored,
    tl.ticket_id,
    tk.ticket_no
   FROM (((public.crm_transactions t
     LEFT JOIN public.cat_models m ON ((m.model_id = t.cat_model_id)))
     LEFT JOIN public.ops_ticket_lines tl ON ((tl.line_id = t.ticket_line_id)))
     LEFT JOIN public.ops_tickets tk ON ((tk.ticket_id = tl.ticket_id)));


--
-- Name: crm_merge_log; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.crm_merge_log (
    id bigint NOT NULL,
    at timestamp with time zone DEFAULT now() NOT NULL,
    actor text NOT NULL,
    survivor_id text NOT NULL,
    duplicate_id text NOT NULL,
    survivor_before jsonb NOT NULL,
    duplicate_before jsonb NOT NULL,
    moved_tx bigint[] DEFAULT '{}'::bigint[] NOT NULL
);


--
-- Name: TABLE crm_merge_log; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON TABLE public.crm_merge_log IS 'Archive of every merge: the full before-state of the survivor and the duplicate as jsonb, plus the purchase lines moved. Deliberately holds no foreign keys to crm_clients so an entry survives the removal of the record it describes.';


--
-- Name: crm_merge_log_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.crm_merge_log_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: crm_merge_log_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.crm_merge_log_id_seq OWNED BY public.crm_merge_log.id;


--
-- Name: crm_missed_demand; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.crm_missed_demand (
    id bigint NOT NULL,
    telegram_id text NOT NULL,
    client_id text,
    asked_at timestamp with time zone NOT NULL,
    kind text NOT NULL,
    brand text,
    excerpt text,
    late boolean DEFAULT false NOT NULL,
    answered boolean,
    first_reply_minutes numeric,
    basis text DEFAULT 'client words'::text NOT NULL,
    status text DEFAULT 'open'::text NOT NULL,
    status_by text,
    status_at timestamp with time zone,
    source text NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT crm_missed_demand_kind_check CHECK ((kind = ANY (ARRAY['not_carried'::text, 'not_in_stock'::text, 'awaiting'::text, 'order_request'::text, 'late_reply'::text]))),
    CONSTRAINT crm_missed_demand_status_check CHECK ((status = ANY (ARRAY['open'::text, 'followed_up'::text, 'closed'::text])))
);


--
-- Name: crm_missed_demand_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.crm_missed_demand_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: crm_missed_demand_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.crm_missed_demand_id_seq OWNED BY public.crm_missed_demand.id;


--
-- Name: crm_owner_cleanup_20261112; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.crm_owner_cleanup_20261112 (
    client_id text NOT NULL,
    client_owner text,
    assigned_owner text,
    saved_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: crm_personal; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.crm_personal (
    client_id text NOT NULL,
    ring_sizes numeric[] DEFAULT '{}'::numeric[] NOT NULL,
    wrist_cm numeric,
    necklace_cm integer,
    sizes_note text,
    sizes_by text,
    sizes_at timestamp with time zone,
    metals text[] DEFAULT '{}'::text[] NOT NULL,
    stones text[] DEFAULT '{}'::text[] NOT NULL,
    styles text[] DEFAULT '{}'::text[] NOT NULL,
    fav_brands text,
    dislikes text,
    prefs_note text,
    prefs_by text,
    prefs_at timestamp with time zone,
    address text,
    address_by text,
    address_at timestamp with time zone,
    about text,
    about_by text,
    about_at timestamp with time zone
);


--
-- Name: crm_sales_reps; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.crm_sales_reps (
    id integer NOT NULL,
    source_name text NOT NULL,
    label text NOT NULL,
    active boolean DEFAULT true NOT NULL
);


--
-- Name: crm_queue; Type: VIEW; Schema: public; Owner: -
--

CREATE VIEW public.crm_queue WITH (security_invoker='true') AS
 SELECT v.client_id,
    v.record_type,
    v.record_state,
    v.in_colibri,
    v.in_marketing,
    v.abc_class,
    v.rfm_segment,
    v.lifecycle_status,
    v.client_owner,
    v.lifetime_spend_uzs,
    v.last_purchase_at,
    v.conflict_fields,
    v.gap_fields,
    v.settled_fields,
    v.queue_class,
    v.reviewed_by,
    v.reviewed_at,
    v.review_notes,
    v.updated_at,
    v.related_party,
    v.historic_owner,
    v.review_status,
    v.display_name,
    v.name_search,
    v.do_not_contact,
    v.merged_into,
    v.state_reason,
    v.first_purchase_at,
    v.purchase_occasions,
    v.brands_bought,
    v.birth_month,
    v.in_telegram,
    v.last_contact_on,
    v.last_contact_by,
    v.last_contact_channel,
    v.review_rank,
    v.lifecycle_rank,
    v.owner_label,
    v.added_by_hand,
    v.how_met,
    (EXTRACT(day FROM COALESCE(k.dob_confirmed, k.dob_colibri, k.dob_marketing)))::integer AS birth_day_any,
    (EXTRACT(month FROM COALESCE(k.dob_confirmed, k.dob_colibri, k.dob_marketing)))::integer AS birth_month_any,
    (k.dob_confirmed IS NOT NULL) AS birth_confirmed
   FROM (( SELECT q.client_id,
            q.record_type,
            q.record_state,
            q.in_colibri,
            q.in_marketing,
            q.abc_class,
            q.rfm_segment,
            q.lifecycle_status,
            q.client_owner,
            q.lifetime_spend_uzs,
            q.last_purchase_at,
            q.conflict_fields,
            q.gap_fields,
            q.settled_fields,
            q.queue_class,
            q.reviewed_by,
            q.reviewed_at,
            q.review_notes,
            q.updated_at,
            q.related_party,
            q.historic_owner,
            q.review_status,
            q.display_name,
            q.name_search,
            q.do_not_contact,
            q.merged_into,
            q.state_reason,
            q.first_purchase_at,
            q.purchase_occasions,
            q.brands_bought,
            q.birth_month,
            q.in_telegram,
            q.last_contact_on,
            q.last_contact_by,
            q.last_contact_channel,
            q.review_rank,
            q.lifecycle_rank,
            q.owner_label,
            c.added_by_hand,
            c.how_met
           FROM (( SELECT c_1.client_id,
                    c_1.record_type,
                    c_1.record_state,
                    c_1.in_colibri,
                    c_1.in_marketing,
                    c_1.abc_class,
                    c_1.rfm_segment,
                    c_1.lifecycle_status,
                    COALESCE(c_1.assigned_owner, c_1.client_owner) AS client_owner,
                    c_1.lifetime_spend_uzs,
                    c_1.last_purchase_at,
                    n.conflict_fields,
                    n.gap_fields,
                    n.settled_fields,
                        CASE
                            WHEN (n.conflict_fields > 0) THEN 'conflict'::text
                            WHEN (n.gap_fields > 0) THEN 'gap'::text
                            ELSE 'clean'::text
                        END AS queue_class,
                    c_1.reviewed_by,
                    c_1.reviewed_at,
                    c_1.review_notes,
                    c_1.updated_at,
                    c_1.related_party,
                    c_1.client_owner AS historic_owner,
                    s.rs AS review_status,
                    COALESCE(public.crm_blank(c_1.name_confirmed), public.crm_blank(c_1.name_colibri), public.crm_blank(c_1.name_marketing), public.crm_blank(c_1.name_telegram)) AS display_name,
                    translate(lower(concat_ws(' '::text, c_1.name_confirmed, c_1.name_colibri, c_1.name_marketing, c_1.name_telegram)), 'ё'::text, 'е'::text) AS name_search,
                    c_1.do_not_contact,
                    c_1.merged_into,
                    c_1.state_reason,
                    c_1.first_purchase_at,
                    c_1.purchase_occasions,
                    ( SELECT (count(DISTINCT t.brand))::integer AS count
                           FROM public.crm_sale_facts t
                          WHERE ((t.client_id = c_1.client_id) AND (t.brand IS NOT NULL) AND (t.brand <> 'Unassigned'::text))) AS brands_bought,
                    (EXTRACT(month FROM c_1.dob_confirmed))::integer AS birth_month,
                    c_1.in_telegram,
                    lc.contacted_on AS last_contact_on,
                    lc.by_name AS last_contact_by,
                    lc.channel AS last_contact_channel,
                        CASE s.rs
                            WHEN 'decision'::text THEN 1
                            WHEN 'confirm'::text THEN 2
                            WHEN 'set_aside'::text THEN 3
                            WHEN 'lead'::text THEN 4
                            WHEN 'clean'::text THEN 5
                            WHEN 'checked'::text THEN 6
                            WHEN 'merged'::text THEN 7
                            WHEN 'deleted'::text THEN 8
                            ELSE 9
                        END AS review_rank,
                        CASE c_1.lifecycle_status
                            WHEN 'Active'::text THEN 1
                            WHEN 'At risk'::text THEN 2
                            WHEN 'Lapsed'::text THEN 3
                            WHEN 'Dormant'::text THEN 4
                            ELSE 5
                        END AS lifecycle_rank,
                    ( SELECT r.label
                           FROM public.crm_sales_reps r
                          WHERE (r.source_name = COALESCE(c_1.assigned_owner, c_1.client_owner))
                         LIMIT 1) AS owner_label
                   FROM (((public.crm_clients c_1
                     CROSS JOIN LATERAL ( SELECT (count(*) FILTER (WHERE ((v_1.f)::text = 'conflict'::text)))::integer AS conflict_fields,
                            (count(*) FILTER (WHERE ((v_1.f)::text = 'gap'::text)))::integer AS gap_fields,
                            (count(*) FILTER (WHERE ((v_1.f)::text = ANY (ARRAY['agreed'::text, 'client'::text, 'delardi'::text, 'manual'::text, 'rule'::text]))))::integer AS settled_fields
                           FROM ( VALUES (c_1.name_flag), (c_1.phone_flag), (c_1.gender_flag), (c_1.dob_flag)) v_1(f)) n)
                     CROSS JOIN LATERAL ( SELECT
                                CASE c_1.record_state
                                    WHEN 'merged'::text THEN 'merged'::text
                                    WHEN 'deleted'::text THEN 'deleted'::text
                                    WHEN 'to_delete'::text THEN 'deleted'::text
                                    WHEN 'parked'::text THEN 'set_aside'::text
                                    WHEN 'confirmed'::text THEN 'checked'::text
                                    ELSE
                                    CASE
WHEN ((c_1.record_type = 'prospect'::text) AND c_1.in_telegram AND (NOT c_1.in_colibri) AND (NOT c_1.in_marketing)) THEN 'lead'::text
WHEN (n.conflict_fields > 0) THEN 'decision'::text
WHEN (n.gap_fields > 0) THEN 'confirm'::text
ELSE 'clean'::text
                                    END
                                END AS rs) s)
                     LEFT JOIN LATERAL ( SELECT x.contacted_on,
                            x.by_name,
                            x.channel
                           FROM public.crm_contacts x
                          WHERE (x.client_id = c_1.client_id)
                          ORDER BY x.contacted_on DESC, x.id DESC
                         LIMIT 1) lc ON (true))) q
             JOIN public.crm_clients c ON ((c.client_id = q.client_id)))) v
     JOIN public.crm_clients k ON ((k.client_id = v.client_id)));


--
-- Name: crm_recompute_runs; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.crm_recompute_runs (
    id bigint NOT NULL,
    ran_at timestamp with time zone DEFAULT now() NOT NULL,
    as_of date NOT NULL,
    trigger text NOT NULL,
    clients integer NOT NULL,
    abc_changed integer DEFAULT 0 NOT NULL,
    lifecycle_changed integer DEFAULT 0 NOT NULL,
    segment_changed integer DEFAULT 0 NOT NULL
);


--
-- Name: crm_recompute_runs_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.crm_recompute_runs_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: crm_recompute_runs_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.crm_recompute_runs_id_seq OWNED BY public.crm_recompute_runs.id;


--
-- Name: crm_rep_aliases; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.crm_rep_aliases (
    alias text NOT NULL,
    source_name text NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    note text
);


--
-- Name: crm_sales_reps_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.crm_sales_reps_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: crm_sales_reps_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.crm_sales_reps_id_seq OWNED BY public.crm_sales_reps.id;


--
-- Name: crm_telegram_chats; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.crm_telegram_chats (
    id bigint NOT NULL,
    telegram_id text NOT NULL,
    client_id text,
    link_status text NOT NULL,
    match_basis text,
    suggested_ids text[] DEFAULT '{}'::text[] NOT NULL,
    display_name text,
    phone text,
    language text,
    segment text,
    dormant boolean,
    do_not_contact boolean,
    first_contact date,
    last_contact date,
    last_client_message date,
    messages_total integer,
    messages_from_client integer,
    messages_from_boutique integer,
    inquiries integer,
    replies_over_24h integer,
    never_answered integer,
    broadcasts_received integer,
    interest_brands text[] DEFAULT '{}'::text[] NOT NULL,
    purchase_signal boolean DEFAULT false NOT NULL,
    pos_revenue_uzs numeric,
    pos_items integer,
    last_pos_purchase date,
    pos_brands text[] DEFAULT '{}'::text[] NOT NULL,
    max_discount_pct numeric,
    flags text[] DEFAULT '{}'::text[] NOT NULL,
    last_client_excerpt text,
    as_of date NOT NULL,
    source text NOT NULL,
    loaded_at timestamp with time zone DEFAULT now() NOT NULL,
    decided_by text,
    decided_at timestamp with time zone,
    CONSTRAINT crm_telegram_chats_link_status_check CHECK ((link_status = ANY (ARRAY['phone'::text, 'suggested'::text, 'confirmed'::text, 'rejected'::text, 'lead'::text, 'none'::text])))
);


--
-- Name: crm_telegram_chats_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.crm_telegram_chats_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: crm_telegram_chats_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.crm_telegram_chats_id_seq OWNED BY public.crm_telegram_chats.id;


--
-- Name: crm_value_mappings; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.crm_value_mappings (
    id integer NOT NULL,
    field text NOT NULL,
    raw_value text NOT NULL,
    db_value text,
    extra text
);


--
-- Name: crm_value_mappings_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.crm_value_mappings_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: crm_value_mappings_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.crm_value_mappings_id_seq OWNED BY public.crm_value_mappings.id;


--
-- Name: email_cache; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.email_cache (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    mailbox text DEFAULT 'INBOX'::text NOT NULL,
    email_uid integer NOT NULL,
    from_addr text,
    to_addr text,
    subject text,
    sent_at timestamp with time zone,
    body_text text,
    fetched_at timestamp with time zone DEFAULT now() NOT NULL,
    reviewed boolean DEFAULT false NOT NULL,
    suggestion_id uuid,
    review_note text
);


--
-- Name: ops_colibri_diffs; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.ops_colibri_diffs (
    diff_id bigint NOT NULL,
    piece_id uuid NOT NULL,
    field text NOT NULL,
    ours text,
    colibri text,
    colibri_data jsonb,
    raised_run bigint,
    raised_at timestamp with time zone DEFAULT now() NOT NULL,
    status text DEFAULT 'open'::text NOT NULL,
    decided_by text,
    decided_at timestamp with time zone,
    CONSTRAINT ops_colibri_diffs_field_check CHECK ((field = ANY (ARRAY['price'::text, 'size'::text, 'barcode'::text, 'design'::text]))),
    CONSTRAINT ops_colibri_diffs_status_check CHECK ((status = ANY (ARRAY['open'::text, 'kept'::text, 'taken'::text, 'superseded'::text])))
);


--
-- Name: ops_colibri_diffs_diff_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.ops_colibri_diffs_diff_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: ops_colibri_diffs_diff_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.ops_colibri_diffs_diff_id_seq OWNED BY public.ops_colibri_diffs.diff_id;


--
-- Name: ops_link_runs; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.ops_link_runs (
    run_id bigint NOT NULL,
    run_at timestamp with time zone DEFAULT now() NOT NULL,
    actor text NOT NULL,
    result jsonb NOT NULL
);


--
-- Name: ops_link_runs_run_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

ALTER TABLE public.ops_link_runs ALTER COLUMN run_id ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME public.ops_link_runs_run_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);


--
-- Name: ops_piece_changes; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.ops_piece_changes (
    change_id bigint NOT NULL,
    piece_id uuid NOT NULL,
    field text NOT NULL,
    old_value text,
    new_value text,
    source text NOT NULL,
    actor text NOT NULL,
    at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT ops_piece_changes_source_check CHECK ((source = ANY (ARRAY['colibri_first_load'::text, 'upload'::text, 'colibri_review'::text, 'manual'::text])))
);


--
-- Name: ops_piece_changes_change_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.ops_piece_changes_change_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: ops_piece_changes_change_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.ops_piece_changes_change_id_seq OWNED BY public.ops_piece_changes.change_id;


--
-- Name: ops_piece_codes; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.ops_piece_codes (
    code_id bigint NOT NULL,
    piece_id uuid NOT NULL,
    code text NOT NULL,
    kind text NOT NULL,
    active boolean DEFAULT true NOT NULL,
    added_at timestamp with time zone DEFAULT now() NOT NULL,
    retired_at timestamp with time zone,
    CONSTRAINT ops_piece_codes_code_check CHECK ((btrim(code) <> ''::text)),
    CONSTRAINT ops_piece_codes_kind_check CHECK ((kind = ANY (ARRAY['colibri'::text, 'era'::text, 'brand'::text, 'delardi'::text])))
);


--
-- Name: ops_piece_codes_code_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

ALTER TABLE public.ops_piece_codes ALTER COLUMN code_id ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME public.ops_piece_codes_code_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);


--
-- Name: ops_piece_colibri; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.ops_piece_colibri (
    piece_id uuid NOT NULL,
    data jsonb NOT NULL,
    source_file text,
    loaded_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT ops_piece_colibri_data_object CHECK ((jsonb_typeof(data) = 'object'::text))
);


--
-- Name: ops_piece_costs; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.ops_piece_costs (
    piece_id uuid NOT NULL,
    invoice_price numeric,
    currency text,
    fx_rate numeric,
    invoice_uzs numeric,
    customs_vat_uzs numeric,
    clearance_uzs numeric,
    assay_uzs numeric,
    customs_fee_uzs numeric,
    other_uzs numeric,
    landed_uzs numeric,
    match_quality text NOT NULL,
    source_file text,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT ops_piece_costs_match_quality_check CHECK ((match_quality = ANY (ARRAY['exact'::text, 'estimated'::text])))
);


--
-- Name: ops_piece_events; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.ops_piece_events (
    event_id bigint NOT NULL,
    piece_id uuid NOT NULL,
    at timestamp with time zone DEFAULT now() NOT NULL,
    from_state text,
    to_state text NOT NULL,
    reason text NOT NULL,
    ref_kind text,
    ref_id text,
    actor text NOT NULL,
    note text,
    CONSTRAINT ops_piece_events_reason_check CHECK (((reason = ANY (ARRAY['initial_load'::text, 'arrived'::text, 'sold'::text, 'refunded'::text, 'reserved'::text, 'released'::text, 'booked_out'::text, 'returned_from_loan'::text, 'damaged'::text, 'repaired'::text, 'review_resolved'::text, 'serial_reused'::text, 'shipped'::text, 'manual_correction'::text])) OR (reason ~~ 'void: %'::text))),
    CONSTRAINT ops_piece_events_ref_kind_check CHECK ((ref_kind = ANY (ARRAY['cat_run'::text, 'ticket_line'::text, 'review'::text, 'manual'::text, 'ticket'::text])))
);


--
-- Name: ops_piece_events_event_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

ALTER TABLE public.ops_piece_events ALTER COLUMN event_id ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME public.ops_piece_events_event_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);


--
-- Name: ops_piece_extra; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.ops_piece_extra (
    piece_id uuid NOT NULL,
    data jsonb NOT NULL,
    source_file text,
    loaded_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT ops_piece_extra_data_check CHECK ((jsonb_typeof(data) = 'object'::text))
);


--
-- Name: ops_receipts; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.ops_receipts (
    receipt_id bigint NOT NULL,
    supplier text,
    contract text,
    invoice_no text,
    invoice_date date,
    currency text,
    arrival_date date,
    customs_decl text,
    source_file text,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    colibri_no text,
    invoice_key text
);


--
-- Name: ops_receipts_receipt_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

ALTER TABLE public.ops_receipts ALTER COLUMN receipt_id ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME public.ops_receipts_receipt_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);


--
-- Name: ops_review; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.ops_review (
    review_id bigint NOT NULL,
    piece_id uuid NOT NULL,
    kind text NOT NULL,
    raised_at timestamp with time zone DEFAULT now() NOT NULL,
    raised_run bigint,
    status text DEFAULT 'open'::text NOT NULL,
    resolution text,
    resolved_by text,
    resolved_at timestamp with time zone,
    note text,
    CONSTRAINT ops_review_kind_check CHECK ((kind = ANY (ARRAY['missing_from_export'::text, 'serial_reused'::text, 'ticket_conflict'::text, 'overdue_in_transit'::text, 'dropped_from_incoming'::text]))),
    CONSTRAINT ops_review_resolution_check CHECK ((resolution = ANY (ARRAY['sold'::text, 'damaged'::text, 'booked_out'::text, 'still_in_stock'::text, 'still_in_transit'::text, 'not_delivered'::text, 'status_by_hand'::text]))),
    CONSTRAINT ops_review_status_check CHECK ((status = ANY (ARRAY['open'::text, 'resolved'::text, 'auto_closed'::text])))
);


--
-- Name: ops_review_review_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

ALTER TABLE public.ops_review ALTER COLUMN review_id ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME public.ops_review_review_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);


--
-- Name: ops_sale_lines; Type: VIEW; Schema: public; Owner: -
--

CREATE VIEW public.ops_sale_lines WITH (security_invoker='true') AS
 SELECT l.line_id,
    l.ticket_id,
    l.line_no,
    k.store_id,
    k.source,
    k.status,
    k.ticket_no,
    k.display_no,
    k.sold_at AS sold_on,
    l.kind,
        CASE
            WHEN (l.kind = 'refund'::text) THEN (- l.qty)
            ELSE l.qty
        END AS qty,
    l.price_list,
    (
        CASE
            WHEN (l.kind = 'refund'::text) THEN (- l.price_current)
            ELSE l.price_current
        END)::numeric(14,0) AS gross_uzs,
    l.discount_pct,
    (
        CASE
            WHEN (l.kind = 'refund'::text) THEN (- l.discount_amt)
            ELSE l.discount_amt
        END)::numeric(14,0) AS discount_amt,
    (
        CASE
            WHEN (l.kind = 'refund'::text) THEN (- l.net)
            ELSE l.net
        END)::numeric(14,0) AS net_uzs,
    COALESCE(NULLIF(btrim((l.extra ->> 'seller'::text)), ''::text), k.seller) AS seller,
    k.seller AS ticket_seller,
    k.client_id,
    COALESCE(NULLIF(c2.merged_into, ''::text), NULLIF(c.merged_into, ''::text), k.client_id) AS client_now,
    l.model_id,
    l.variant_id,
    l.piece_id,
    l.serial_raw AS serial,
    l.article,
    l.colour,
    l.item_name,
    l.size,
    l.brand_raw,
    ((k.status = 'posted'::text) AND (k.source <> 'training'::text)) AS counts,
    (k.client_id IS NOT NULL) AS has_client,
    (NULLIF(c.merged_into, ''::text) IS NOT NULL) AS client_merged,
    l.purchase_no
   FROM (((public.ops_ticket_lines l
     JOIN public.ops_tickets k ON ((k.ticket_id = l.ticket_id)))
     LEFT JOIN public.crm_clients c ON ((c.client_id = k.client_id)))
     LEFT JOIN public.crm_clients c2 ON ((c2.client_id = NULLIF(c.merged_into, ''::text))));


--
-- Name: ops_stores; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.ops_stores (
    store_id smallint NOT NULL,
    code text NOT NULL,
    name text NOT NULL,
    address text,
    active boolean DEFAULT true NOT NULL,
    opened_on date
);


--
-- Name: ops_temp_serial_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.ops_temp_serial_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: ops_ticket_payments; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.ops_ticket_payments (
    payment_id bigint NOT NULL,
    ticket_id uuid NOT NULL,
    method text NOT NULL,
    amount numeric(14,0) NOT NULL,
    raw text,
    card_type text,
    CONSTRAINT ops_ticket_payments_card_type_check CHECK (((card_type IS NULL) OR (card_type = ANY (ARRAY['uzcard'::text, 'humo'::text, 'visa'::text])))),
    CONSTRAINT ops_ticket_payments_method_check CHECK ((method = ANY (ARRAY['cash'::text, 'card'::text, 'visa'::text, 'qr'::text, 'transfer'::text, 'other'::text])))
);


--
-- Name: ops_ticket_monthly; Type: VIEW; Schema: public; Owner: -
--

CREATE VIEW public.ops_ticket_monthly WITH (security_invoker='true') AS
 SELECT (date_trunc('month'::text, (t.sold_at)::timestamp with time zone))::date AS month,
    count(*) AS tickets,
    (COALESCE(sum(l.sale_lines), (0)::numeric))::bigint AS sale_lines,
    (COALESCE(sum(l.refund_lines), (0)::numeric))::bigint AS refund_lines,
    COALESCE(sum(l.net), (0)::numeric) AS net,
    COALESCE(sum(p.card), (0)::numeric) AS card,
    COALESCE(sum(p.visa), (0)::numeric) AS visa,
    ((COALESCE(sum(l.net), (0)::numeric) - COALESCE(sum(p.card), (0)::numeric)) - COALESCE(sum(p.visa), (0)::numeric)) AS unrecorded
   FROM ((public.ops_tickets t
     LEFT JOIN ( SELECT ops_ticket_lines.ticket_id,
            count(*) FILTER (WHERE (ops_ticket_lines.kind = 'sale'::text)) AS sale_lines,
            count(*) FILTER (WHERE (ops_ticket_lines.kind = 'refund'::text)) AS refund_lines,
            sum(
                CASE ops_ticket_lines.kind
                    WHEN 'refund'::text THEN (- ops_ticket_lines.net)
                    ELSE ops_ticket_lines.net
                END) AS net
           FROM public.ops_ticket_lines
          GROUP BY ops_ticket_lines.ticket_id) l USING (ticket_id))
     LEFT JOIN ( SELECT ops_ticket_payments.ticket_id,
            sum(ops_ticket_payments.amount) FILTER (WHERE (ops_ticket_payments.method = 'card'::text)) AS card,
            sum(ops_ticket_payments.amount) FILTER (WHERE (ops_ticket_payments.method = 'visa'::text)) AS visa
           FROM public.ops_ticket_payments
          GROUP BY ops_ticket_payments.ticket_id) p USING (ticket_id))
  WHERE ((t.source <> 'training'::text) AND (t.status = 'posted'::text))
  GROUP BY ((date_trunc('month'::text, (t.sold_at)::timestamp with time zone))::date);


--
-- Name: ops_ticket_payments_payment_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

ALTER TABLE public.ops_ticket_payments ALTER COLUMN payment_id ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME public.ops_ticket_payments_payment_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);


--
-- Name: ops_upload_pending; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.ops_upload_pending (
    brand_key text NOT NULL,
    serial_key text NOT NULL,
    brand text NOT NULL,
    serial text NOT NULL,
    "row" jsonb NOT NULL,
    file_name text,
    actor text,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: perf_arrivals; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.perf_arrivals (
    month date NOT NULL,
    brand text NOT NULL,
    units integer DEFAULT 0 NOT NULL,
    rrp_usd numeric(16,2) DEFAULT 0 NOT NULL,
    sold_units integer DEFAULT 0 NOT NULL,
    left_units integer DEFAULT 0 NOT NULL,
    source text,
    loaded_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT perf_arrivals_brand_check CHECK ((btrim(brand) <> ''::text)),
    CONSTRAINT perf_arrivals_month_check CHECK ((EXTRACT(day FROM month) = (1)::numeric))
);


--
-- Name: perf_basis_rules; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.perf_basis_rules (
    rule_id bigint NOT NULL,
    kind text NOT NULL,
    pattern text NOT NULL,
    basis text NOT NULL,
    note text,
    added_by text,
    added_at timestamp with time zone,
    CONSTRAINT perf_basis_rules_basis_check CHECK ((basis = ANY (ARRAY['founder'::text, 'trade'::text, 'staff'::text, 'cost_transfer'::text, 'other'::text]))),
    CONSTRAINT perf_basis_rules_kind_check CHECK ((kind = ANY (ARRAY['client'::text, 'note'::text]))),
    CONSTRAINT perf_basis_rules_pattern_check CHECK ((btrim(pattern) <> ''::text))
);


--
-- Name: perf_basis_rules_rule_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

ALTER TABLE public.perf_basis_rules ALTER COLUMN rule_id ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME public.perf_basis_rules_rule_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);


--
-- Name: perf_input_log; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.perf_input_log (
    log_id bigint NOT NULL,
    at timestamp with time zone DEFAULT now() NOT NULL,
    actor text NOT NULL,
    what text NOT NULL,
    ref text,
    old jsonb,
    new jsonb
);


--
-- Name: perf_input_log_log_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

ALTER TABLE public.perf_input_log ALTER COLUMN log_id ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME public.perf_input_log_log_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);


--
-- Name: perf_manager_cards; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.perf_manager_cards (
    card_id bigint NOT NULL,
    person_id uuid NOT NULL,
    month date NOT NULL,
    currency text DEFAULT 'USD'::text NOT NULL,
    start_date date,
    end_date date,
    stores smallint[] DEFAULT '{1}'::smallint[] NOT NULL,
    note text,
    paid numeric(16,0),
    updated_by text NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    bonus numeric(16,0),
    CONSTRAINT perf_manager_cards_bonus_check CHECK ((bonus >= (0)::numeric)),
    CONSTRAINT perf_manager_cards_check CHECK (((start_date IS NULL) OR ((start_date >= month) AND (start_date < (month + '1 mon'::interval))))),
    CONSTRAINT perf_manager_cards_check1 CHECK (((end_date IS NULL) OR ((end_date >= month) AND (end_date < (month + '1 mon'::interval))))),
    CONSTRAINT perf_manager_cards_check2 CHECK (((start_date IS NULL) OR (end_date IS NULL) OR (start_date <= end_date))),
    CONSTRAINT perf_manager_cards_currency_check CHECK (((btrim(currency) <> ''::text) AND (length(currency) <= 8))),
    CONSTRAINT perf_manager_cards_month_check CHECK ((EXTRACT(day FROM month) = (1)::numeric)),
    CONSTRAINT perf_manager_cards_paid_check CHECK ((paid >= (0)::numeric)),
    CONSTRAINT perf_manager_cards_stores_check CHECK ((cardinality(stores) >= 1))
);


--
-- Name: TABLE perf_manager_cards; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON TABLE public.perf_manager_cards IS 'Performance: one scorecard per manager and month. Read and written only through perf_managers, perf_save_manager_card and perf_delete_manager_card (right: can_view_manager_kpis).';


--
-- Name: COLUMN perf_manager_cards.bonus; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.perf_manager_cards.bonus IS 'The full amount the card pays when every line is met, in the card''s currency. Required when the card has lines.';


--
-- Name: perf_manager_cards_card_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

ALTER TABLE public.perf_manager_cards ALTER COLUMN card_id ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME public.perf_manager_cards_card_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);


--
-- Name: perf_manager_lines; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.perf_manager_lines (
    card_id bigint NOT NULL,
    pos smallint NOT NULL,
    kind text NOT NULL,
    label text,
    label_ru text,
    config jsonb NOT NULL,
    weight_pct numeric(5,2) NOT NULL,
    CONSTRAINT perf_manager_lines_config_check CHECK ((jsonb_typeof(config) = 'object'::text)),
    CONSTRAINT perf_manager_lines_kind_check CHECK ((kind = ANY (ARRAY['store_target'::text, 'discount'::text, 'recaptured'::text, 'new_clients'::text, 'manual'::text]))),
    CONSTRAINT perf_manager_lines_pos_check CHECK ((pos >= 1)),
    CONSTRAINT perf_manager_lines_weight_pct_check CHECK (((weight_pct > (0)::numeric) AND (weight_pct <= (100)::numeric)))
);


--
-- Name: TABLE perf_manager_lines; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON TABLE public.perf_manager_lines IS 'Performance: the lines of a manager''s scorecard. kind store_target | discount | recaptured | new_clients | manual; config as described in 20261222_perf_w4_1e_manager_rules.sql.';


--
-- Name: COLUMN perf_manager_lines.weight_pct; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.perf_manager_lines.weight_pct IS 'The share of the card''s bonus this line carries, in %. A card''s lines add up to 100.';


--
-- Name: perf_months; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.perf_months (
    store_id smallint NOT NULL,
    month date NOT NULL,
    plan_uzs numeric(16,0),
    plan_tickets integer,
    plan_large_tickets integer,
    plan_large_uzs numeric(16,0),
    visits integer,
    visits_appointment integer,
    fx numeric(12,2),
    note text,
    updated_by text NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT perf_months_fx_check CHECK ((fx > (0)::numeric)),
    CONSTRAINT perf_months_month_check CHECK ((EXTRACT(day FROM month) = (1)::numeric)),
    CONSTRAINT perf_months_plan_large_tickets_check CHECK ((plan_large_tickets >= 0)),
    CONSTRAINT perf_months_plan_large_uzs_check CHECK ((plan_large_uzs >= (0)::numeric)),
    CONSTRAINT perf_months_plan_tickets_check CHECK ((plan_tickets >= 0)),
    CONSTRAINT perf_months_plan_uzs_check CHECK ((plan_uzs >= (0)::numeric)),
    CONSTRAINT perf_months_visits_appointment_check CHECK ((visits_appointment >= 0)),
    CONSTRAINT perf_months_visits_check CHECK ((visits >= 0))
);


--
-- Name: perf_schemes; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.perf_schemes (
    scheme_id bigint NOT NULL,
    valid_from date NOT NULL,
    name text NOT NULL,
    rules jsonb NOT NULL,
    CONSTRAINT perf_schemes_rules_check CHECK ((jsonb_typeof(rules) = 'object'::text)),
    CONSTRAINT perf_schemes_valid_from_check CHECK ((EXTRACT(day FROM valid_from) = (1)::numeric))
);


--
-- Name: perf_schemes_scheme_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

ALTER TABLE public.perf_schemes ALTER COLUMN scheme_id ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME public.perf_schemes_scheme_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);


--
-- Name: perf_seller_months; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.perf_seller_months (
    store_id smallint NOT NULL,
    month date NOT NULL,
    seller text NOT NULL,
    plan_uzs numeric(16,0),
    commission boolean DEFAULT true NOT NULL,
    programme_counts jsonb DEFAULT '{}'::jsonb NOT NULL,
    paid_uzs numeric(16,0),
    share_pct numeric(5,2),
    eligible boolean DEFAULT true NOT NULL,
    person_id uuid,
    pos smallint,
    CONSTRAINT perf_seller_months_month_check CHECK ((EXTRACT(day FROM month) = (1)::numeric)),
    CONSTRAINT perf_seller_months_paid_uzs_check CHECK ((paid_uzs >= (0)::numeric)),
    CONSTRAINT perf_seller_months_plan_uzs_check CHECK ((plan_uzs >= (0)::numeric)),
    CONSTRAINT perf_seller_months_programme_counts_check CHECK ((jsonb_typeof(programme_counts) = 'object'::text)),
    CONSTRAINT perf_seller_months_seller_check CHECK ((btrim(seller) <> ''::text)),
    CONSTRAINT perf_seller_months_share_check CHECK (((share_pct > (0)::numeric) AND (share_pct <= (100)::numeric)))
);


--
-- Name: COLUMN perf_seller_months.share_pct; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.perf_seller_months.share_pct IS 'Share of the store plan, %. Null on a row saved before the target split (typed plan).';


--
-- Name: COLUMN perf_seller_months.eligible; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.perf_seller_months.eligible IS 'Eligible for the motivation programmes this month. False: the programmes pay nothing.';


--
-- Name: COLUMN perf_seller_months.person_id; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.perf_seller_months.person_id IS 'The person (board_users). Null on a row saved before the target split.';


--
-- Name: COLUMN perf_seller_months.pos; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.perf_seller_months.pos IS 'Place in the split as sent; the last row takes the rounding.';


--
-- Name: perf_seller_rules; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.perf_seller_rules (
    rule_id bigint NOT NULL,
    pattern text NOT NULL,
    seller text NOT NULL,
    added_by text,
    added_at timestamp with time zone,
    CONSTRAINT perf_seller_rules_pattern_check CHECK ((btrim(pattern) <> ''::text)),
    CONSTRAINT perf_seller_rules_seller_check CHECK ((btrim(seller) <> ''::text))
);


--
-- Name: perf_seller_rules_rule_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

ALTER TABLE public.perf_seller_rules ALTER COLUMN rule_id ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME public.perf_seller_rules_rule_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);


--
-- Name: perf_ticket_marks; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.perf_ticket_marks (
    ticket_id uuid NOT NULL,
    basis text,
    seller text,
    client_id text,
    note text,
    updated_by text NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT perf_ticket_marks_basis_check CHECK ((basis = ANY (ARRAY['retail'::text, 'founder'::text, 'trade'::text, 'staff'::text, 'cost_transfer'::text, 'other'::text])))
);


--
-- Name: pillars; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.pillars (
    id smallint NOT NULL,
    slug text NOT NULL,
    name text NOT NULL,
    sort_order smallint NOT NULL,
    accent text NOT NULL
);


--
-- Name: pos_draft_lines; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.pos_draft_lines (
    draft_id bigint NOT NULL,
    line_no integer NOT NULL,
    piece_id uuid NOT NULL,
    price_uzs bigint,
    discount_pct numeric(6,4) DEFAULT 0 NOT NULL,
    seller text,
    mode text NOT NULL,
    net_uzs bigint
);


--
-- Name: pos_drafts; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.pos_drafts (
    draft_id bigint NOT NULL,
    mode text NOT NULL,
    client_id text,
    walk_in boolean DEFAULT false NOT NULL,
    seller text,
    fiscal_ref text,
    created_by text NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone,
    discount_reason text,
    new_client jsonb,
    CONSTRAINT pos_drafts_mode_check CHECK ((mode = ANY (ARRAY['training'::text, 'live'::text])))
);


--
-- Name: COLUMN pos_drafts.discount_reason; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.pos_drafts.discount_reason IS 'Suspended sale: the discount reason typed so far (see ops_tickets.discount_reason).';


--
-- Name: COLUMN pos_drafts.new_client; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.pos_drafts.new_client IS 'Suspended sale: the till''s "+ New client" form held until the sale is posted (name, phone, gender, dob, owner, how_met, note, force). The CRM record is made only by pos_post_sale.';


--
-- Name: pos_drafts_draft_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

ALTER TABLE public.pos_drafts ALTER COLUMN draft_id ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME public.pos_drafts_draft_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);


--
-- Name: pos_settings; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.pos_settings (
    id smallint DEFAULT 1 NOT NULL,
    mode text DEFAULT 'training'::text NOT NULL,
    go_live_date date,
    vat_pct numeric(5,2) DEFAULT 0 NOT NULL,
    cash_notice_uzs bigint DEFAULT 170000000 NOT NULL,
    shop_address text DEFAULT ''::text NOT NULL,
    updated_at timestamp with time zone,
    updated_by text,
    shop_address_ru text,
    shelf_vat_pct numeric(5,2) DEFAULT 12 NOT NULL,
    usd_shelf_rate numeric(12,2) DEFAULT 12500 NOT NULL,
    main_ticket_no text DEFAULT 'till'::text NOT NULL,
    CONSTRAINT pos_settings_id_check CHECK ((id = 1)),
    CONSTRAINT pos_settings_main_ticket_no_check CHECK ((main_ticket_no = ANY (ARRAY['till'::text, 'colibri'::text]))),
    CONSTRAINT pos_settings_mode_check CHECK ((mode = ANY (ARRAY['training'::text, 'live'::text]))),
    CONSTRAINT pos_settings_usd_shelf_rate_check CHECK ((usd_shelf_rate > (0)::numeric))
);


--
-- Name: COLUMN pos_settings.usd_shelf_rate; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.pos_settings.usd_shelf_rate IS 'UZS per dollar for turning a selling price in dollars into the shelf price. 12 500 is the rate Colibri uses.';


--
-- Name: pos_settings_log; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.pos_settings_log (
    id bigint NOT NULL,
    at timestamp with time zone DEFAULT now() NOT NULL,
    actor text NOT NULL,
    field text NOT NULL,
    old_value text,
    new_value text
);


--
-- Name: pos_settings_log_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

ALTER TABLE public.pos_settings_log ALTER COLUMN id ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME public.pos_settings_log_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);


--
-- Name: pos_ticket_no_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.pos_ticket_no_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: pos_training_no_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.pos_training_no_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: scoreboard; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.scoreboard (
    id smallint NOT NULL,
    metric text NOT NULL,
    current_val text,
    direction text,
    note text,
    sort_order smallint NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: sec_notices; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.sec_notices (
    id bigint NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    kind text NOT NULL,
    body text NOT NULL,
    ip text,
    person text,
    read_at timestamp with time zone
);


--
-- Name: sec_notices_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

ALTER TABLE public.sec_notices ALTER COLUMN id ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME public.sec_notices_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);


--
-- Name: ses_device_people; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.ses_device_people (
    device_id bigint NOT NULL,
    person text NOT NULL,
    last_at timestamp with time zone NOT NULL
);


--
-- Name: ses_devices; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.ses_devices (
    id bigint NOT NULL,
    marker_hash text NOT NULL,
    label text,
    created_by text,
    name text,
    first_seen_at timestamp with time zone DEFAULT now() NOT NULL,
    last_used_at timestamp with time zone DEFAULT now() NOT NULL,
    forgotten_at timestamp with time zone
);


--
-- Name: ses_devices_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

ALTER TABLE public.ses_devices ALTER COLUMN id ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME public.ses_devices_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);


--
-- Name: ses_known_addresses; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.ses_known_addresses (
    ip text NOT NULL,
    last_ok_at timestamp with time zone NOT NULL
);


--
-- Name: ses_settings; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.ses_settings (
    one boolean DEFAULT true NOT NULL,
    outside_limit integer DEFAULT 20 NOT NULL,
    CONSTRAINT ses_settings_one_check CHECK (one),
    CONSTRAINT ses_settings_outside_limit_check CHECK ((outside_limit > 0))
);


--
-- Name: stk_train_events; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.stk_train_events (
    event_id bigint NOT NULL,
    piece_id uuid NOT NULL,
    at timestamp with time zone DEFAULT now() NOT NULL,
    from_state text,
    to_state text NOT NULL,
    reason text NOT NULL,
    from_store_id smallint,
    to_store_id smallint,
    actor text NOT NULL,
    note text
);


--
-- Name: stk_train_events_event_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

ALTER TABLE public.stk_train_events ALTER COLUMN event_id ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME public.stk_train_events_event_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);


--
-- Name: stk_train_pieces; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.stk_train_pieces (
    piece_id uuid NOT NULL,
    store_id smallint NOT NULL,
    to_store_id smallint,
    brand text NOT NULL,
    serial text NOT NULL,
    barcode text,
    article text,
    collection text,
    model_name text,
    colour text,
    size text,
    category text,
    metal_keys text[] DEFAULT '{}'::text[] NOT NULL,
    stone_keys text[] DEFAULT '{}'::text[] NOT NULL,
    price_uzs numeric(14,0),
    state text DEFAULT 'in_stock'::text NOT NULL,
    state_since timestamp with time zone DEFAULT now() NOT NULL,
    hold_client_id text,
    hold_until date,
    state_note text,
    first_seen_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT stk_train_pieces_check CHECK (((state = 'in_transfer'::text) = (to_store_id IS NOT NULL))),
    CONSTRAINT stk_train_pieces_check1 CHECK (((to_store_id IS NULL) OR (to_store_id <> store_id))),
    CONSTRAINT stk_train_pieces_state_check CHECK ((state = ANY (ARRAY['in_stock'::text, 'reserved'::text, 'booked_out'::text, 'damaged'::text, 'in_transfer'::text])))
);


--
-- Name: stk_train_stores; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.stk_train_stores (
    store_id smallint NOT NULL,
    code text NOT NULL,
    name text NOT NULL
);


--
-- Name: suggestions; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.suggestions (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    kind text NOT NULL,
    target_topic_id uuid,
    pillar_id smallint,
    title text,
    note text NOT NULL,
    owner text,
    status text,
    next_step text,
    source_meeting text NOT NULL,
    source_date date,
    evidence text,
    state text DEFAULT 'pending'::text NOT NULL,
    decided_by text,
    decided_at timestamp with time zone,
    sort_order integer DEFAULT 0 NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    supporting text,
    channel text DEFAULT 'zoom'::text NOT NULL,
    CONSTRAINT suggestions_channel_check CHECK ((channel = ANY (ARRAY['zoom'::text, 'email'::text]))),
    CONSTRAINT suggestions_kind_check CHECK ((kind = ANY (ARRAY['new'::text, 'update'::text]))),
    CONSTRAINT suggestions_state_check CHECK ((state = ANY (ARRAY['pending'::text, 'accepted'::text, 'dismissed'::text]))),
    CONSTRAINT suggestions_status_check CHECK ((status = ANY (ARRAY['not_started'::text, 'in_progress'::text, 'blocked'::text, 'needs_decision'::text, 'decided'::text, 'done'::text, 'parked'::text]))),
    CONSTRAINT target_or_pillar CHECK ((((kind = 'update'::text) AND (target_topic_id IS NOT NULL)) OR ((kind = 'new'::text) AND (pillar_id IS NOT NULL) AND (title IS NOT NULL))))
);


--
-- Name: topic_updates; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.topic_updates (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    topic_id uuid NOT NULL,
    week_start date NOT NULL,
    note text NOT NULL,
    status_at text,
    author text NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    event_date date,
    entered_at timestamp with time zone
);


--
-- Name: COLUMN topic_updates.event_date; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.topic_updates.event_date IS 'Date the described event actually happened (from the source line or the original entry date). Use this for chronological ordering of a topic''s weekly record.';


--
-- Name: COLUMN topic_updates.entered_at; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.topic_updates.entered_at IS 'Original created_at value: when the row was actually written to the board. Preserved when created_at was normalised to event chronology on 2026-09-29.';


--
-- Name: topics; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.topics (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    pillar_id smallint NOT NULL,
    title text NOT NULL,
    detail text,
    owner text,
    status text DEFAULT 'not_started'::text NOT NULL,
    priority text DEFAULT 'medium'::text NOT NULL,
    next_step text,
    due_date date,
    first_raised_week date,
    last_discussed_week date,
    sort_order integer DEFAULT 0 NOT NULL,
    archived boolean DEFAULT false NOT NULL,
    created_by text,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    supporting text,
    sensitive boolean DEFAULT false NOT NULL,
    status_week date,
    CONSTRAINT topics_priority_check CHECK ((priority = ANY (ARRAY['high'::text, 'medium'::text, 'low'::text]))),
    CONSTRAINT topics_status_check CHECK ((status = ANY (ARRAY['not_started'::text, 'in_progress'::text, 'blocked'::text, 'needs_decision'::text, 'decided'::text, 'done'::text, 'parked'::text])))
);


--
-- Name: tsk_checklist; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.tsk_checklist (
    item_id bigint NOT NULL,
    task_id uuid NOT NULL,
    body text NOT NULL,
    done boolean DEFAULT false NOT NULL,
    sort_order integer DEFAULT 0 NOT NULL,
    done_by text,
    done_at timestamp with time zone,
    CONSTRAINT tsk_checklist_body_check CHECK (((btrim(body) <> ''::text) AND (length(body) <= 300)))
);


--
-- Name: tsk_checklist_item_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

ALTER TABLE public.tsk_checklist ALTER COLUMN item_id ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME public.tsk_checklist_item_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);


--
-- Name: tsk_comments; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.tsk_comments (
    comment_id bigint NOT NULL,
    task_id uuid NOT NULL,
    body text NOT NULL,
    author text NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT tsk_comments_body_check CHECK (((btrim(body) <> ''::text) AND (length(body) <= 4000)))
);


--
-- Name: tsk_comments_comment_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

ALTER TABLE public.tsk_comments ALTER COLUMN comment_id ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME public.tsk_comments_comment_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);


--
-- Name: tsk_log; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.tsk_log (
    log_id bigint NOT NULL,
    task_id uuid,
    action text NOT NULL,
    actor text NOT NULL,
    payload jsonb,
    at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: tsk_log_log_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

ALTER TABLE public.tsk_log ALTER COLUMN log_id ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME public.tsk_log_log_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);


--
-- Name: tsk_scopes; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.tsk_scopes (
    scope_id smallint NOT NULL,
    ribbon text NOT NULL,
    slug text NOT NULL,
    name_en text NOT NULL,
    name_ru text NOT NULL,
    sort_order smallint NOT NULL,
    CONSTRAINT tsk_scopes_ribbon_check CHECK ((ribbon = ANY (ARRAY['floor'::text, 'backoffice'::text])))
);


--
-- Name: tsk_task_clients; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.tsk_task_clients (
    task_id uuid NOT NULL,
    client_id text NOT NULL,
    added_by text NOT NULL,
    added_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: tsk_tasks; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.tsk_tasks (
    task_id uuid DEFAULT gen_random_uuid() NOT NULL,
    scope_id smallint NOT NULL,
    store_id smallint DEFAULT 1 NOT NULL,
    title text NOT NULL,
    notes text,
    owner text,
    helper text,
    due_on date,
    priority text DEFAULT 'normal'::text NOT NULL,
    status text DEFAULT 'todo'::text NOT NULL,
    sensitive boolean DEFAULT false NOT NULL,
    piece_ref text,
    source_topic_id uuid,
    archived boolean DEFAULT false NOT NULL,
    created_by text NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    done_at timestamp with time zone,
    CONSTRAINT tsk_tasks_notes_check CHECK (((notes IS NULL) OR (length(notes) <= 8000))),
    CONSTRAINT tsk_tasks_piece_ref_check CHECK (((piece_ref IS NULL) OR (length(piece_ref) <= 80))),
    CONSTRAINT tsk_tasks_priority_check CHECK ((priority = ANY (ARRAY['normal'::text, 'high'::text]))),
    CONSTRAINT tsk_tasks_status_check CHECK ((status = ANY (ARRAY['todo'::text, 'in_progress'::text, 'waiting'::text, 'done'::text]))),
    CONSTRAINT tsk_tasks_title_check CHECK (((btrim(title) <> ''::text) AND (length(title) <= 200)))
);


--
-- Name: usage_logins; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.usage_logins (
    id bigint NOT NULL,
    at timestamp with time zone NOT NULL,
    who text NOT NULL,
    tool text NOT NULL,
    ip text,
    is_test boolean DEFAULT false NOT NULL,
    source text DEFAULT 'live'::text NOT NULL
);


--
-- Name: usage_logins_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.usage_logins_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: usage_logins_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.usage_logins_id_seq OWNED BY public.usage_logins.id;


--
-- Name: weeks; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.weeks (
    week_start date NOT NULL,
    label text,
    zoom_url text,
    note text,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    minutes_md text,
    finalized_by text,
    finalized_at timestamp with time zone
);


--
-- Name: write_log; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.write_log (
    id bigint NOT NULL,
    action text NOT NULL,
    actor text,
    target_id uuid,
    payload jsonb,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: write_log_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.write_log_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: write_log_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.write_log_id_seq OWNED BY public.write_log.id;


--
-- Name: acc_log log_id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.acc_log ALTER COLUMN log_id SET DEFAULT nextval('public.acc_log_log_id_seq'::regclass);


--
-- Name: auth_attempts id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.auth_attempts ALTER COLUMN id SET DEFAULT nextval('public.auth_attempts_id_seq'::regclass);


--
-- Name: cat_import_runs id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.cat_import_runs ALTER COLUMN id SET DEFAULT nextval('public.cat_import_runs_id_seq'::regclass);


--
-- Name: cat_photos id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.cat_photos ALTER COLUMN id SET DEFAULT nextval('public.cat_photos_id_seq'::regclass);


--
-- Name: cat_pieces id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.cat_pieces ALTER COLUMN id SET DEFAULT nextval('public.cat_pieces_id_seq'::regclass);


--
-- Name: cat_reports id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.cat_reports ALTER COLUMN id SET DEFAULT nextval('public.cat_reports_id_seq'::regclass);


--
-- Name: crm_contacts id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.crm_contacts ALTER COLUMN id SET DEFAULT nextval('public.crm_contacts_id_seq'::regclass);


--
-- Name: crm_events id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.crm_events ALTER COLUMN id SET DEFAULT nextval('public.crm_events_id_seq'::regclass);


--
-- Name: crm_export_log id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.crm_export_log ALTER COLUMN id SET DEFAULT nextval('public.crm_export_log_id_seq'::regclass);


--
-- Name: crm_import_batches id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.crm_import_batches ALTER COLUMN id SET DEFAULT nextval('public.crm_import_batches_id_seq'::regclass);


--
-- Name: crm_import_changes id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.crm_import_changes ALTER COLUMN id SET DEFAULT nextval('public.crm_import_changes_id_seq'::regclass);


--
-- Name: crm_important_dates id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.crm_important_dates ALTER COLUMN id SET DEFAULT nextval('public.crm_important_dates_id_seq'::regclass);


--
-- Name: crm_merge_log id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.crm_merge_log ALTER COLUMN id SET DEFAULT nextval('public.crm_merge_log_id_seq'::regclass);


--
-- Name: crm_missed_demand id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.crm_missed_demand ALTER COLUMN id SET DEFAULT nextval('public.crm_missed_demand_id_seq'::regclass);


--
-- Name: crm_recompute_runs id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.crm_recompute_runs ALTER COLUMN id SET DEFAULT nextval('public.crm_recompute_runs_id_seq'::regclass);


--
-- Name: crm_sales_reps id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.crm_sales_reps ALTER COLUMN id SET DEFAULT nextval('public.crm_sales_reps_id_seq'::regclass);


--
-- Name: crm_telegram_chats id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.crm_telegram_chats ALTER COLUMN id SET DEFAULT nextval('public.crm_telegram_chats_id_seq'::regclass);


--
-- Name: crm_transactions id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.crm_transactions ALTER COLUMN id SET DEFAULT nextval('public.crm_transactions_id_seq'::regclass);


--
-- Name: crm_value_mappings id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.crm_value_mappings ALTER COLUMN id SET DEFAULT nextval('public.crm_value_mappings_id_seq'::regclass);


--
-- Name: ops_colibri_diffs diff_id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.ops_colibri_diffs ALTER COLUMN diff_id SET DEFAULT nextval('public.ops_colibri_diffs_diff_id_seq'::regclass);


--
-- Name: ops_piece_changes change_id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.ops_piece_changes ALTER COLUMN change_id SET DEFAULT nextval('public.ops_piece_changes_change_id_seq'::regclass);


--
-- Name: usage_logins id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.usage_logins ALTER COLUMN id SET DEFAULT nextval('public.usage_logins_id_seq'::regclass);


--
-- Name: write_log id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.write_log ALTER COLUMN id SET DEFAULT nextval('public.write_log_id_seq'::regclass);


--
-- Name: acc_log acc_log_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.acc_log
    ADD CONSTRAINT acc_log_pkey PRIMARY KEY (log_id);


--
-- Name: app_news app_news_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.app_news
    ADD CONSTRAINT app_news_pkey PRIMARY KEY (id);


--
-- Name: app_news_seen app_news_seen_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.app_news_seen
    ADD CONSTRAINT app_news_seen_pkey PRIMARY KEY (news_id, person_id);


--
-- Name: app_tools app_tools_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.app_tools
    ADD CONSTRAINT app_tools_pkey PRIMARY KEY (id);


--
-- Name: app_tools app_tools_position_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.app_tools
    ADD CONSTRAINT app_tools_position_key UNIQUE ("position");


--
-- Name: auth_attempts auth_attempts_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.auth_attempts
    ADD CONSTRAINT auth_attempts_pkey PRIMARY KEY (id);


--
-- Name: board_users board_users_name_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.board_users
    ADD CONSTRAINT board_users_name_key UNIQUE (name);


--
-- Name: board_users board_users_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.board_users
    ADD CONSTRAINT board_users_pkey PRIMARY KEY (id);


--
-- Name: board_users board_users_signin_hash_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.board_users
    ADD CONSTRAINT board_users_signin_hash_key UNIQUE (signin_hash);


--
-- Name: cat_article_alias cat_article_alias_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.cat_article_alias
    ADD CONSTRAINT cat_article_alias_pkey PRIMARY KEY (article);


--
-- Name: cat_attributes cat_attributes_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.cat_attributes
    ADD CONSTRAINT cat_attributes_pkey PRIMARY KEY (variant_id, key);


--
-- Name: cat_expected_keys cat_expected_keys_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.cat_expected_keys
    ADD CONSTRAINT cat_expected_keys_pkey PRIMARY KEY (category, key);


--
-- Name: cat_facet_revision cat_facet_revision_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.cat_facet_revision
    ADD CONSTRAINT cat_facet_revision_pkey PRIMARY KEY (singleton);


--
-- Name: cat_filter_candidates_v2 cat_filter_candidates_v2_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.cat_filter_candidates_v2
    ADD CONSTRAINT cat_filter_candidates_v2_pkey PRIMARY KEY (candidate_id);


--
-- Name: cat_filter_options_v2 cat_filter_options_v2_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.cat_filter_options_v2
    ADD CONSTRAINT cat_filter_options_v2_pkey PRIMARY KEY (group_key, value);


--
-- Name: cat_import_runs cat_import_runs_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.cat_import_runs
    ADD CONSTRAINT cat_import_runs_pkey PRIMARY KEY (id);


--
-- Name: cat_import_tokens cat_import_tokens_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.cat_import_tokens
    ADD CONSTRAINT cat_import_tokens_pkey PRIMARY KEY (token_hash);


--
-- Name: cat_incoming cat_incoming_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.cat_incoming
    ADD CONSTRAINT cat_incoming_pkey PRIMARY KEY (serial);


--
-- Name: cat_links cat_links_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.cat_links
    ADD CONSTRAINT cat_links_pkey PRIMARY KEY (model_id, linked_model_id);


--
-- Name: cat_models cat_models_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.cat_models
    ADD CONSTRAINT cat_models_pkey PRIMARY KEY (model_id);


--
-- Name: cat_overlay cat_overlay_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.cat_overlay
    ADD CONSTRAINT cat_overlay_pkey PRIMARY KEY (variant_id, key);


--
-- Name: cat_photos cat_photos_model_id_source_file_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.cat_photos
    ADD CONSTRAINT cat_photos_model_id_source_file_key UNIQUE (model_id, source_file);


--
-- Name: cat_photos cat_photos_path_full_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.cat_photos
    ADD CONSTRAINT cat_photos_path_full_key UNIQUE (path_full);


--
-- Name: cat_photos cat_photos_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.cat_photos
    ADD CONSTRAINT cat_photos_pkey PRIMARY KEY (id);


--
-- Name: cat_photos_removed cat_photos_removed_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.cat_photos_removed
    ADD CONSTRAINT cat_photos_removed_pkey PRIMARY KEY (model_id, source_file);


--
-- Name: cat_piece_sizes cat_piece_sizes_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.cat_piece_sizes
    ADD CONSTRAINT cat_piece_sizes_pkey PRIMARY KEY (source_kind, source_id);


--
-- Name: cat_pieces cat_pieces_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.cat_pieces
    ADD CONSTRAINT cat_pieces_pkey PRIMARY KEY (id);


--
-- Name: cat_reports cat_reports_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.cat_reports
    ADD CONSTRAINT cat_reports_pkey PRIMARY KEY (id);


--
-- Name: cat_size_coded_brands cat_size_coded_brands_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.cat_size_coded_brands
    ADD CONSTRAINT cat_size_coded_brands_pkey PRIMARY KEY (brand);


--
-- Name: cat_size_options cat_size_options_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.cat_size_options
    ADD CONSTRAINT cat_size_options_pkey PRIMARY KEY (size_key);


--
-- Name: cat_text_ru cat_text_ru_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.cat_text_ru
    ADD CONSTRAINT cat_text_ru_pkey PRIMARY KEY (en);


--
-- Name: cat_variant_facets cat_variant_facets_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.cat_variant_facets
    ADD CONSTRAINT cat_variant_facets_pkey PRIMARY KEY (variant_id);


--
-- Name: cat_variants cat_variants_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.cat_variants
    ADD CONSTRAINT cat_variants_pkey PRIMARY KEY (variant_id);


--
-- Name: crm_clients crm_clients_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.crm_clients
    ADD CONSTRAINT crm_clients_pkey PRIMARY KEY (client_id);


--
-- Name: crm_contacts crm_contacts_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.crm_contacts
    ADD CONSTRAINT crm_contacts_pkey PRIMARY KEY (id);


--
-- Name: crm_events crm_events_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.crm_events
    ADD CONSTRAINT crm_events_pkey PRIMARY KEY (id);


--
-- Name: crm_export_log crm_export_log_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.crm_export_log
    ADD CONSTRAINT crm_export_log_pkey PRIMARY KEY (id);


--
-- Name: crm_health_snapshots crm_health_snapshots_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.crm_health_snapshots
    ADD CONSTRAINT crm_health_snapshots_pkey PRIMARY KEY (day);


--
-- Name: crm_import_batches crm_import_batches_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.crm_import_batches
    ADD CONSTRAINT crm_import_batches_pkey PRIMARY KEY (id);


--
-- Name: crm_import_buyers crm_import_buyers_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.crm_import_buyers
    ADD CONSTRAINT crm_import_buyers_pkey PRIMARY KEY (batch_id, row_no);


--
-- Name: crm_import_cards crm_import_cards_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.crm_import_cards
    ADD CONSTRAINT crm_import_cards_pkey PRIMARY KEY (batch_id, row_no);


--
-- Name: crm_import_changes crm_import_changes_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.crm_import_changes
    ADD CONSTRAINT crm_import_changes_pkey PRIMARY KEY (id);


--
-- Name: crm_import_lines crm_import_lines_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.crm_import_lines
    ADD CONSTRAINT crm_import_lines_pkey PRIMARY KEY (batch_id, row_no);


--
-- Name: crm_import_sales crm_import_sales_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.crm_import_sales
    ADD CONSTRAINT crm_import_sales_pkey PRIMARY KEY (batch_id, row_no);


--
-- Name: crm_import_tokens crm_import_tokens_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.crm_import_tokens
    ADD CONSTRAINT crm_import_tokens_pkey PRIMARY KEY (token_hash);


--
-- Name: crm_important_dates crm_important_dates_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.crm_important_dates
    ADD CONSTRAINT crm_important_dates_pkey PRIMARY KEY (id);


--
-- Name: crm_merge_log crm_merge_log_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.crm_merge_log
    ADD CONSTRAINT crm_merge_log_pkey PRIMARY KEY (id);


--
-- Name: crm_missed_demand crm_missed_demand_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.crm_missed_demand
    ADD CONSTRAINT crm_missed_demand_pkey PRIMARY KEY (id);


--
-- Name: crm_missed_demand crm_missed_demand_telegram_id_asked_at_kind_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.crm_missed_demand
    ADD CONSTRAINT crm_missed_demand_telegram_id_asked_at_kind_key UNIQUE (telegram_id, asked_at, kind);


--
-- Name: crm_owner_cleanup_20261112 crm_owner_cleanup_20261112_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.crm_owner_cleanup_20261112
    ADD CONSTRAINT crm_owner_cleanup_20261112_pkey PRIMARY KEY (client_id);


--
-- Name: crm_personal crm_personal_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.crm_personal
    ADD CONSTRAINT crm_personal_pkey PRIMARY KEY (client_id);


--
-- Name: crm_recompute_runs crm_recompute_runs_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.crm_recompute_runs
    ADD CONSTRAINT crm_recompute_runs_pkey PRIMARY KEY (id);


--
-- Name: crm_rep_aliases crm_rep_aliases_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.crm_rep_aliases
    ADD CONSTRAINT crm_rep_aliases_pkey PRIMARY KEY (alias);


--
-- Name: crm_sales_reps crm_sales_reps_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.crm_sales_reps
    ADD CONSTRAINT crm_sales_reps_pkey PRIMARY KEY (id);


--
-- Name: crm_sales_reps crm_sales_reps_source_name_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.crm_sales_reps
    ADD CONSTRAINT crm_sales_reps_source_name_key UNIQUE (source_name);


--
-- Name: crm_telegram_chats crm_telegram_chats_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.crm_telegram_chats
    ADD CONSTRAINT crm_telegram_chats_pkey PRIMARY KEY (id);


--
-- Name: crm_telegram_chats crm_telegram_chats_telegram_id_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.crm_telegram_chats
    ADD CONSTRAINT crm_telegram_chats_telegram_id_key UNIQUE (telegram_id);


--
-- Name: crm_transactions crm_transactions_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.crm_transactions
    ADD CONSTRAINT crm_transactions_pkey PRIMARY KEY (id);


--
-- Name: crm_value_mappings crm_value_mappings_field_raw_value_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.crm_value_mappings
    ADD CONSTRAINT crm_value_mappings_field_raw_value_key UNIQUE (field, raw_value);


--
-- Name: crm_value_mappings crm_value_mappings_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.crm_value_mappings
    ADD CONSTRAINT crm_value_mappings_pkey PRIMARY KEY (id);


--
-- Name: editor_sessions editor_sessions_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.editor_sessions
    ADD CONSTRAINT editor_sessions_pkey PRIMARY KEY (token);


--
-- Name: email_cache email_cache_mailbox_email_uid_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.email_cache
    ADD CONSTRAINT email_cache_mailbox_email_uid_key UNIQUE (mailbox, email_uid);


--
-- Name: email_cache email_cache_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.email_cache
    ADD CONSTRAINT email_cache_pkey PRIMARY KEY (id);


--
-- Name: ops_colibri_diffs ops_colibri_diffs_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.ops_colibri_diffs
    ADD CONSTRAINT ops_colibri_diffs_pkey PRIMARY KEY (diff_id);


--
-- Name: ops_link_runs ops_link_runs_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.ops_link_runs
    ADD CONSTRAINT ops_link_runs_pkey PRIMARY KEY (run_id);


--
-- Name: ops_piece_changes ops_piece_changes_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.ops_piece_changes
    ADD CONSTRAINT ops_piece_changes_pkey PRIMARY KEY (change_id);


--
-- Name: ops_piece_codes ops_piece_codes_piece_id_kind_code_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.ops_piece_codes
    ADD CONSTRAINT ops_piece_codes_piece_id_kind_code_key UNIQUE (piece_id, kind, code);


--
-- Name: ops_piece_codes ops_piece_codes_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.ops_piece_codes
    ADD CONSTRAINT ops_piece_codes_pkey PRIMARY KEY (code_id);


--
-- Name: ops_piece_colibri ops_piece_colibri_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.ops_piece_colibri
    ADD CONSTRAINT ops_piece_colibri_pkey PRIMARY KEY (piece_id);


--
-- Name: ops_piece_costs ops_piece_costs_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.ops_piece_costs
    ADD CONSTRAINT ops_piece_costs_pkey PRIMARY KEY (piece_id);


--
-- Name: ops_piece_events ops_piece_events_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.ops_piece_events
    ADD CONSTRAINT ops_piece_events_pkey PRIMARY KEY (event_id);


--
-- Name: ops_piece_extra ops_piece_extra_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.ops_piece_extra
    ADD CONSTRAINT ops_piece_extra_pkey PRIMARY KEY (piece_id);


--
-- Name: ops_pieces ops_pieces_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.ops_pieces
    ADD CONSTRAINT ops_pieces_pkey PRIMARY KEY (piece_id);


--
-- Name: ops_receipts ops_receipts_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.ops_receipts
    ADD CONSTRAINT ops_receipts_pkey PRIMARY KEY (receipt_id);


--
-- Name: ops_review ops_review_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.ops_review
    ADD CONSTRAINT ops_review_pkey PRIMARY KEY (review_id);


--
-- Name: ops_stores ops_stores_code_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.ops_stores
    ADD CONSTRAINT ops_stores_code_key UNIQUE (code);


--
-- Name: ops_stores ops_stores_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.ops_stores
    ADD CONSTRAINT ops_stores_pkey PRIMARY KEY (store_id);


--
-- Name: ops_ticket_lines ops_ticket_lines_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.ops_ticket_lines
    ADD CONSTRAINT ops_ticket_lines_pkey PRIMARY KEY (line_id);


--
-- Name: ops_ticket_lines ops_ticket_lines_ticket_id_line_no_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.ops_ticket_lines
    ADD CONSTRAINT ops_ticket_lines_ticket_id_line_no_key UNIQUE (ticket_id, line_no);


--
-- Name: ops_ticket_payments ops_ticket_payments_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.ops_ticket_payments
    ADD CONSTRAINT ops_ticket_payments_pkey PRIMARY KEY (payment_id);


--
-- Name: ops_tickets ops_tickets_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.ops_tickets
    ADD CONSTRAINT ops_tickets_pkey PRIMARY KEY (ticket_id);


--
-- Name: ops_tickets ops_tickets_store_id_source_ticket_no_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.ops_tickets
    ADD CONSTRAINT ops_tickets_store_id_source_ticket_no_key UNIQUE (store_id, source, ticket_no);


--
-- Name: ops_upload_pending ops_upload_pending_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.ops_upload_pending
    ADD CONSTRAINT ops_upload_pending_pkey PRIMARY KEY (brand_key, serial_key);


--
-- Name: perf_arrivals perf_arrivals_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.perf_arrivals
    ADD CONSTRAINT perf_arrivals_pkey PRIMARY KEY (month, brand);


--
-- Name: perf_basis_rules perf_basis_rules_kind_pattern_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.perf_basis_rules
    ADD CONSTRAINT perf_basis_rules_kind_pattern_key UNIQUE (kind, pattern);


--
-- Name: perf_basis_rules perf_basis_rules_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.perf_basis_rules
    ADD CONSTRAINT perf_basis_rules_pkey PRIMARY KEY (rule_id);


--
-- Name: perf_input_log perf_input_log_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.perf_input_log
    ADD CONSTRAINT perf_input_log_pkey PRIMARY KEY (log_id);


--
-- Name: perf_manager_cards perf_manager_cards_person_id_month_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.perf_manager_cards
    ADD CONSTRAINT perf_manager_cards_person_id_month_key UNIQUE (person_id, month);


--
-- Name: perf_manager_cards perf_manager_cards_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.perf_manager_cards
    ADD CONSTRAINT perf_manager_cards_pkey PRIMARY KEY (card_id);


--
-- Name: perf_manager_lines perf_manager_lines_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.perf_manager_lines
    ADD CONSTRAINT perf_manager_lines_pkey PRIMARY KEY (card_id, pos);


--
-- Name: perf_months perf_months_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.perf_months
    ADD CONSTRAINT perf_months_pkey PRIMARY KEY (store_id, month);


--
-- Name: perf_schemes perf_schemes_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.perf_schemes
    ADD CONSTRAINT perf_schemes_pkey PRIMARY KEY (scheme_id);


--
-- Name: perf_schemes perf_schemes_valid_from_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.perf_schemes
    ADD CONSTRAINT perf_schemes_valid_from_key UNIQUE (valid_from);


--
-- Name: perf_seller_months perf_seller_months_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.perf_seller_months
    ADD CONSTRAINT perf_seller_months_pkey PRIMARY KEY (store_id, month, seller);


--
-- Name: perf_seller_rules perf_seller_rules_pattern_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.perf_seller_rules
    ADD CONSTRAINT perf_seller_rules_pattern_key UNIQUE (pattern);


--
-- Name: perf_seller_rules perf_seller_rules_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.perf_seller_rules
    ADD CONSTRAINT perf_seller_rules_pkey PRIMARY KEY (rule_id);


--
-- Name: perf_ticket_marks perf_ticket_marks_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.perf_ticket_marks
    ADD CONSTRAINT perf_ticket_marks_pkey PRIMARY KEY (ticket_id);


--
-- Name: pillars pillars_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.pillars
    ADD CONSTRAINT pillars_pkey PRIMARY KEY (id);


--
-- Name: pillars pillars_slug_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.pillars
    ADD CONSTRAINT pillars_slug_key UNIQUE (slug);


--
-- Name: pos_draft_lines pos_draft_lines_mode_piece_id_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.pos_draft_lines
    ADD CONSTRAINT pos_draft_lines_mode_piece_id_key UNIQUE (mode, piece_id);


--
-- Name: pos_draft_lines pos_draft_lines_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.pos_draft_lines
    ADD CONSTRAINT pos_draft_lines_pkey PRIMARY KEY (draft_id, line_no);


--
-- Name: pos_drafts pos_drafts_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.pos_drafts
    ADD CONSTRAINT pos_drafts_pkey PRIMARY KEY (draft_id);


--
-- Name: pos_settings_log pos_settings_log_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.pos_settings_log
    ADD CONSTRAINT pos_settings_log_pkey PRIMARY KEY (id);


--
-- Name: pos_settings pos_settings_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.pos_settings
    ADD CONSTRAINT pos_settings_pkey PRIMARY KEY (id);


--
-- Name: scoreboard scoreboard_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.scoreboard
    ADD CONSTRAINT scoreboard_pkey PRIMARY KEY (id);


--
-- Name: sec_notices sec_notices_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.sec_notices
    ADD CONSTRAINT sec_notices_pkey PRIMARY KEY (id);


--
-- Name: ses_device_people ses_device_people_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.ses_device_people
    ADD CONSTRAINT ses_device_people_pkey PRIMARY KEY (device_id, person);


--
-- Name: ses_devices ses_devices_marker_hash_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.ses_devices
    ADD CONSTRAINT ses_devices_marker_hash_key UNIQUE (marker_hash);


--
-- Name: ses_devices ses_devices_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.ses_devices
    ADD CONSTRAINT ses_devices_pkey PRIMARY KEY (id);


--
-- Name: ses_known_addresses ses_known_addresses_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.ses_known_addresses
    ADD CONSTRAINT ses_known_addresses_pkey PRIMARY KEY (ip);


--
-- Name: ses_settings ses_settings_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.ses_settings
    ADD CONSTRAINT ses_settings_pkey PRIMARY KEY (one);


--
-- Name: stk_train_events stk_train_events_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.stk_train_events
    ADD CONSTRAINT stk_train_events_pkey PRIMARY KEY (event_id);


--
-- Name: stk_train_pieces stk_train_pieces_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.stk_train_pieces
    ADD CONSTRAINT stk_train_pieces_pkey PRIMARY KEY (piece_id);


--
-- Name: stk_train_pieces stk_train_pieces_serial_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.stk_train_pieces
    ADD CONSTRAINT stk_train_pieces_serial_key UNIQUE (serial);


--
-- Name: stk_train_stores stk_train_stores_code_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.stk_train_stores
    ADD CONSTRAINT stk_train_stores_code_key UNIQUE (code);


--
-- Name: stk_train_stores stk_train_stores_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.stk_train_stores
    ADD CONSTRAINT stk_train_stores_pkey PRIMARY KEY (store_id);


--
-- Name: suggestions suggestions_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.suggestions
    ADD CONSTRAINT suggestions_pkey PRIMARY KEY (id);


--
-- Name: topic_updates topic_updates_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.topic_updates
    ADD CONSTRAINT topic_updates_pkey PRIMARY KEY (id);


--
-- Name: topics topics_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.topics
    ADD CONSTRAINT topics_pkey PRIMARY KEY (id);


--
-- Name: tsk_checklist tsk_checklist_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.tsk_checklist
    ADD CONSTRAINT tsk_checklist_pkey PRIMARY KEY (item_id);


--
-- Name: tsk_comments tsk_comments_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.tsk_comments
    ADD CONSTRAINT tsk_comments_pkey PRIMARY KEY (comment_id);


--
-- Name: tsk_log tsk_log_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.tsk_log
    ADD CONSTRAINT tsk_log_pkey PRIMARY KEY (log_id);


--
-- Name: tsk_scopes tsk_scopes_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.tsk_scopes
    ADD CONSTRAINT tsk_scopes_pkey PRIMARY KEY (scope_id);


--
-- Name: tsk_scopes tsk_scopes_ribbon_slug_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.tsk_scopes
    ADD CONSTRAINT tsk_scopes_ribbon_slug_key UNIQUE (ribbon, slug);


--
-- Name: tsk_task_clients tsk_task_clients_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.tsk_task_clients
    ADD CONSTRAINT tsk_task_clients_pkey PRIMARY KEY (task_id, client_id);


--
-- Name: tsk_tasks tsk_tasks_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.tsk_tasks
    ADD CONSTRAINT tsk_tasks_pkey PRIMARY KEY (task_id);


--
-- Name: tsk_tasks tsk_tasks_source_topic_id_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.tsk_tasks
    ADD CONSTRAINT tsk_tasks_source_topic_id_key UNIQUE (source_topic_id);


--
-- Name: usage_logins usage_logins_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.usage_logins
    ADD CONSTRAINT usage_logins_pkey PRIMARY KEY (id);


--
-- Name: weeks weeks_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.weeks
    ADD CONSTRAINT weeks_pkey PRIMARY KEY (week_start);


--
-- Name: write_log write_log_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.write_log
    ADD CONSTRAINT write_log_pkey PRIMARY KEY (id);


--
-- Name: acc_log_at; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX acc_log_at ON public.acc_log USING btree (at DESC);


--
-- Name: acc_log_person; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX acc_log_person ON public.acc_log USING btree (person_id, at DESC);


--
-- Name: app_news_seen_person; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX app_news_seen_person ON public.app_news_seen USING btree (person_id);


--
-- Name: auth_attempts_device_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX auth_attempts_device_idx ON public.auth_attempts USING btree (device_id, created_at) WHERE (device_id IS NOT NULL);


--
-- Name: auth_attempts_ip_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX auth_attempts_ip_idx ON public.auth_attempts USING btree (ip, created_at DESC);


--
-- Name: auth_attempts_outside_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX auth_attempts_outside_idx ON public.auth_attempts USING btree (created_at) WHERE ((NOT ok) AND (device_id IS NULL));


--
-- Name: cat_article_alias_key; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX cat_article_alias_key ON public.cat_article_alias USING btree (regexp_replace(upper(article), '[^0-9A-ZА-Я]'::text, ''::text, 'g'::text));


--
-- Name: cat_article_alias_upper; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX cat_article_alias_upper ON public.cat_article_alias USING btree (upper(article));


--
-- Name: cat_filter_candidates_model_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX cat_filter_candidates_model_idx ON public.cat_filter_candidates_v2 USING btree (model_id);


--
-- Name: cat_filter_candidates_serial_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX cat_filter_candidates_serial_idx ON public.cat_filter_candidates_v2 USING btree (lower(serial));


--
-- Name: cat_filter_candidates_variant_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX cat_filter_candidates_variant_idx ON public.cat_filter_candidates_v2 USING btree (variant_id);


--
-- Name: cat_models_brand; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX cat_models_brand ON public.cat_models USING btree (brand);


--
-- Name: cat_models_cat; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX cat_models_cat ON public.cat_models USING btree (category, retail_category);


--
-- Name: cat_models_coll; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX cat_models_coll ON public.cat_models USING btree (collection);


--
-- Name: cat_models_design_key; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX cat_models_design_key ON public.cat_models USING btree (public.ops_brand_key(brand), regexp_replace(upper(article), '[^0-9A-ZА-Я]'::text, ''::text, 'g'::text));


--
-- Name: cat_models_metal; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX cat_models_metal ON public.cat_models USING gin (metal_keys);


--
-- Name: cat_models_search; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX cat_models_search ON public.cat_models USING gin (search_text extensions.gin_trgm_ops);


--
-- Name: cat_models_sort; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX cat_models_sort ON public.cat_models USING btree (in_stock DESC, latest_arrival_year DESC NULLS LAST);


--
-- Name: cat_models_stone; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX cat_models_stone ON public.cat_models USING gin (stone_keys);


--
-- Name: cat_photos_model; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX cat_photos_model ON public.cat_photos USING btree (model_id, variant_id, ord);


--
-- Name: cat_piece_sizes_key_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX cat_piece_sizes_key_idx ON public.cat_piece_sizes USING btree (size_key);


--
-- Name: cat_piece_sizes_variant_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX cat_piece_sizes_variant_idx ON public.cat_piece_sizes USING btree (variant_id);


--
-- Name: cat_pieces_serial; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX cat_pieces_serial ON public.cat_pieces USING btree (serial);


--
-- Name: cat_pieces_variant; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX cat_pieces_variant ON public.cat_pieces USING btree (variant_id);


--
-- Name: cat_variant_facets_case_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX cat_variant_facets_case_idx ON public.cat_variant_facets USING btree (case_mm);


--
-- Name: cat_variant_facets_materials_gin; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX cat_variant_facets_materials_gin ON public.cat_variant_facets USING gin (materials);


--
-- Name: cat_variant_facets_movement_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX cat_variant_facets_movement_idx ON public.cat_variant_facets USING btree (movement);


--
-- Name: cat_variant_facets_stones_gin; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX cat_variant_facets_stones_gin ON public.cat_variant_facets USING gin (stone_types);


--
-- Name: cat_variants_article_key; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX cat_variants_article_key ON public.cat_variants USING btree (upper(regexp_replace(variant_id, '[\s\-]+'::text, ''::text, 'g'::text)));


--
-- Name: cat_variants_model; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX cat_variants_model ON public.cat_variants USING btree (model_id);


--
-- Name: crm_clients_flags_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX crm_clients_flags_idx ON public.crm_clients USING btree (name_flag, phone_flag, gender_flag, dob_flag);


--
-- Name: crm_clients_merged_into; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX crm_clients_merged_into ON public.crm_clients USING btree (merged_into);


--
-- Name: crm_clients_state_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX crm_clients_state_idx ON public.crm_clients USING btree (record_state);


--
-- Name: crm_clients_telegram_id_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX crm_clients_telegram_id_idx ON public.crm_clients USING btree (telegram_id);


--
-- Name: crm_contacts_client_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX crm_contacts_client_idx ON public.crm_contacts USING btree (client_id, contacted_on DESC, id DESC);


--
-- Name: crm_events_client_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX crm_events_client_idx ON public.crm_events USING btree (client_id, at DESC);


--
-- Name: crm_export_log_at_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX crm_export_log_at_idx ON public.crm_export_log USING btree (at DESC);


--
-- Name: crm_import_lines_key; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX crm_import_lines_key ON public.crm_import_lines USING btree (batch_id, name_key);


--
-- Name: crm_important_dates_client_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX crm_important_dates_client_idx ON public.crm_important_dates USING btree (client_id);


--
-- Name: crm_missed_demand_client_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX crm_missed_demand_client_idx ON public.crm_missed_demand USING btree (client_id);


--
-- Name: crm_telegram_chats_client_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX crm_telegram_chats_client_idx ON public.crm_telegram_chats USING btree (client_id);


--
-- Name: crm_transactions_article_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX crm_transactions_article_idx ON public.crm_transactions USING btree (article);


--
-- Name: crm_transactions_brand_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX crm_transactions_brand_idx ON public.crm_transactions USING btree (brand);


--
-- Name: crm_transactions_brand_lower; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX crm_transactions_brand_lower ON public.crm_transactions USING btree (lower(brand));


--
-- Name: crm_transactions_category_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX crm_transactions_category_idx ON public.crm_transactions USING btree (category);


--
-- Name: crm_transactions_client_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX crm_transactions_client_idx ON public.crm_transactions USING btree (client_id);


--
-- Name: crm_transactions_date_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX crm_transactions_date_idx ON public.crm_transactions USING btree (sold_at DESC);


--
-- Name: crm_transactions_ticket_line; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX crm_transactions_ticket_line ON public.crm_transactions USING btree (ticket_line_id) WHERE (ticket_line_id IS NOT NULL);


--
-- Name: crm_tx_client_date_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX crm_tx_client_date_idx ON public.crm_transactions USING btree (client_id, sold_at DESC);


--
-- Name: ops_colibri_diffs_open; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX ops_colibri_diffs_open ON public.ops_colibri_diffs USING btree (piece_id, field) WHERE (status = 'open'::text);


--
-- Name: ops_colibri_diffs_piece; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ops_colibri_diffs_piece ON public.ops_colibri_diffs USING btree (piece_id, field, diff_id DESC);


--
-- Name: ops_piece_changes_piece; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ops_piece_changes_piece ON public.ops_piece_changes USING btree (piece_id, at DESC);


--
-- Name: ops_piece_codes_code_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ops_piece_codes_code_idx ON public.ops_piece_codes USING btree (upper(code));


--
-- Name: ops_piece_events_piece; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ops_piece_events_piece ON public.ops_piece_events USING btree (piece_id, at);


--
-- Name: ops_pieces_live_serial; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX ops_pieces_live_serial ON public.ops_pieces USING btree (brand, upper(btrim(serial))) WHERE (state <> ALL (ARRAY['sold'::text, 'not_received'::text]));


--
-- Name: ops_pieces_receipt_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ops_pieces_receipt_idx ON public.ops_pieces USING btree (receipt_id);


--
-- Name: ops_pieces_serial_key; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ops_pieces_serial_key ON public.ops_pieces USING btree (upper(btrim(serial)));


--
-- Name: ops_pieces_temp_serial; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ops_pieces_temp_serial ON public.ops_pieces USING btree (upper(btrim(temp_serial))) WHERE (temp_serial IS NOT NULL);


--
-- Name: ops_pieces_variant; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ops_pieces_variant ON public.ops_pieces USING btree (variant_id);


--
-- Name: ops_receipts_colibri_no_key; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX ops_receipts_colibri_no_key ON public.ops_receipts USING btree (colibri_no) WHERE (colibri_no IS NOT NULL);


--
-- Name: ops_receipts_invoice_key; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX ops_receipts_invoice_key ON public.ops_receipts USING btree (invoice_key) WHERE (invoice_key IS NOT NULL);


--
-- Name: ops_review_open; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX ops_review_open ON public.ops_review USING btree (piece_id, kind) WHERE (status = 'open'::text);


--
-- Name: ops_ticket_lines_brand_lower; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ops_ticket_lines_brand_lower ON public.ops_ticket_lines USING btree (lower(brand_raw));


--
-- Name: ops_ticket_lines_piece; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ops_ticket_lines_piece ON public.ops_ticket_lines USING btree (piece_id);


--
-- Name: ops_ticket_lines_purchase_no_key; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX ops_ticket_lines_purchase_no_key ON public.ops_ticket_lines USING btree (purchase_no);


--
-- Name: ops_ticket_lines_serial; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ops_ticket_lines_serial ON public.ops_ticket_lines USING btree (upper(btrim(serial_raw)));


--
-- Name: ops_tickets_client; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ops_tickets_client ON public.ops_tickets USING btree (client_id) WHERE (client_id IS NOT NULL);


--
-- Name: ops_tickets_colibri_no_key; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX ops_tickets_colibri_no_key ON public.ops_tickets USING btree (store_id, upper(colibri_no)) WHERE ((source = 'delardi'::text) AND (status = 'posted'::text) AND (colibri_no IS NOT NULL));


--
-- Name: perf_manager_cards_month; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX perf_manager_cards_month ON public.perf_manager_cards USING btree (month);


--
-- Name: perf_seller_months_person_key; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX perf_seller_months_person_key ON public.perf_seller_months USING btree (store_id, month, person_id) WHERE (person_id IS NOT NULL);


--
-- Name: sec_notices_kind_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX sec_notices_kind_idx ON public.sec_notices USING btree (kind, created_at);


--
-- Name: sec_notices_unread_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX sec_notices_unread_idx ON public.sec_notices USING btree (id) WHERE (read_at IS NULL);


--
-- Name: stk_train_events_piece; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX stk_train_events_piece ON public.stk_train_events USING btree (piece_id);


--
-- Name: suggestions_state_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX suggestions_state_idx ON public.suggestions USING btree (state, sort_order);


--
-- Name: topic_updates_topic_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX topic_updates_topic_idx ON public.topic_updates USING btree (topic_id, created_at DESC);


--
-- Name: topic_updates_week_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX topic_updates_week_idx ON public.topic_updates USING btree (week_start);


--
-- Name: topics_pillar_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX topics_pillar_idx ON public.topics USING btree (pillar_id) WHERE (archived = false);


--
-- Name: topics_status_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX topics_status_idx ON public.topics USING btree (status) WHERE (archived = false);


--
-- Name: tsk_checklist_task; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX tsk_checklist_task ON public.tsk_checklist USING btree (task_id);


--
-- Name: tsk_comments_task; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX tsk_comments_task ON public.tsk_comments USING btree (task_id);


--
-- Name: tsk_log_task; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX tsk_log_task ON public.tsk_log USING btree (task_id);


--
-- Name: tsk_task_clients_client; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX tsk_task_clients_client ON public.tsk_task_clients USING btree (client_id);


--
-- Name: tsk_tasks_open; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX tsk_tasks_open ON public.tsk_tasks USING btree (scope_id) WHERE (NOT archived);


--
-- Name: usage_logins_at; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX usage_logins_at ON public.usage_logins USING btree (at DESC);


--
-- Name: usage_logins_who; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX usage_logins_who ON public.usage_logins USING btree (who, at DESC);


--
-- Name: app_news app_news_check; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER app_news_check BEFORE INSERT OR UPDATE ON public.app_news FOR EACH ROW EXECUTE FUNCTION public.app_news_check();


--
-- Name: app_tools app_tools_check; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER app_tools_check BEFORE INSERT OR UPDATE ON public.app_tools FOR EACH ROW EXECUTE FUNCTION public.app_tools_check();


--
-- Name: board_users board_users_keep_last_admin; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER board_users_keep_last_admin AFTER DELETE OR UPDATE ON public.board_users FOR EACH ROW EXECUTE FUNCTION public.acc_keep_last_admin();


--
-- Name: cat_import_runs cat_import_runs_arrival; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER cat_import_runs_arrival AFTER UPDATE ON public.cat_import_runs FOR EACH STATEMENT EXECUTE FUNCTION public.cat_refresh_arrival_dates_trg();


--
-- Name: cat_models cat_models_is_new_default; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER cat_models_is_new_default BEFORE INSERT ON public.cat_models FOR EACH ROW EXECUTE FUNCTION public.cat_models_is_new_default();


--
-- Name: cat_models cat_models_list_price; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER cat_models_list_price BEFORE INSERT OR UPDATE OF price_min_uzs, price_max_uzs, order_price_min_uzs, order_price_max_uzs, avail_rank, list_price_min_uzs, list_price_max_uzs ON public.cat_models FOR EACH ROW EXECUTE FUNCTION public.cat_models_list_price();


--
-- Name: cat_photos cat_photos_relink; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER cat_photos_relink AFTER INSERT OR UPDATE ON public.cat_photos FOR EACH ROW EXECUTE FUNCTION public.cat_photos_relink();


--
-- Name: cat_variants cat_variants_to_order_default; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER cat_variants_to_order_default BEFORE INSERT ON public.cat_variants FOR EACH ROW EXECUTE FUNCTION public.cat_variants_to_order_default();


--
-- Name: crm_clients crm_clients_touch; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER crm_clients_touch BEFORE UPDATE ON public.crm_clients FOR EACH ROW EXECUTE FUNCTION public.crm_touch_updated_at();


--
-- Name: crm_transactions crm_transactions_cat_link; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER crm_transactions_cat_link BEFORE INSERT OR UPDATE OF article, item ON public.crm_transactions FOR EACH ROW EXECUTE FUNCTION public.crm_transactions_cat_link();


--
-- Name: ops_piece_events ops_piece_events_immutable; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER ops_piece_events_immutable BEFORE DELETE OR UPDATE ON public.ops_piece_events FOR EACH ROW EXECUTE FUNCTION public.ops_piece_events_immutable();


--
-- Name: ops_pieces ops_pieces_arrival; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER ops_pieces_arrival AFTER INSERT OR DELETE OR UPDATE OF receipt_id, state, model_id ON public.ops_pieces FOR EACH STATEMENT EXECUTE FUNCTION public.cat_refresh_arrival_dates_trg();


--
-- Name: ops_pieces ops_pieces_cat_stock_del; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER ops_pieces_cat_stock_del AFTER DELETE ON public.ops_pieces REFERENCING OLD TABLE AS old_rows FOR EACH STATEMENT EXECUTE FUNCTION public.cat_stock_changed_trg();


--
-- Name: ops_pieces ops_pieces_cat_stock_ins; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER ops_pieces_cat_stock_ins AFTER INSERT ON public.ops_pieces REFERENCING NEW TABLE AS new_rows FOR EACH STATEMENT EXECUTE FUNCTION public.cat_stock_changed_trg();


--
-- Name: ops_pieces ops_pieces_cat_stock_upd; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER ops_pieces_cat_stock_upd AFTER UPDATE ON public.ops_pieces REFERENCING OLD TABLE AS old_rows NEW TABLE AS new_rows FOR EACH STATEMENT EXECUTE FUNCTION public.cat_stock_changed_trg();


--
-- Name: ops_receipts ops_receipts_arrival; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER ops_receipts_arrival AFTER INSERT OR UPDATE ON public.ops_receipts FOR EACH STATEMENT EXECUTE FUNCTION public.cat_refresh_arrival_dates_trg();


--
-- Name: topics topics_touch; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER topics_touch BEFORE UPDATE ON public.topics FOR EACH ROW EXECUTE FUNCTION public.touch_updated_at();


--
-- Name: editor_sessions usage_log_session; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER usage_log_session AFTER INSERT ON public.editor_sessions FOR EACH ROW EXECUTE FUNCTION public.usage_log_session();


--
-- Name: acc_log acc_log_person_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.acc_log
    ADD CONSTRAINT acc_log_person_id_fkey FOREIGN KEY (person_id) REFERENCES public.board_users(id);


--
-- Name: app_news_seen app_news_seen_news_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.app_news_seen
    ADD CONSTRAINT app_news_seen_news_id_fkey FOREIGN KEY (news_id) REFERENCES public.app_news(id) ON DELETE CASCADE;


--
-- Name: app_news_seen app_news_seen_person_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.app_news_seen
    ADD CONSTRAINT app_news_seen_person_id_fkey FOREIGN KEY (person_id) REFERENCES public.board_users(id) ON DELETE CASCADE;


--
-- Name: cat_attributes cat_attributes_import_run_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.cat_attributes
    ADD CONSTRAINT cat_attributes_import_run_fkey FOREIGN KEY (import_run) REFERENCES public.cat_import_runs(id);


--
-- Name: cat_attributes cat_attributes_variant_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.cat_attributes
    ADD CONSTRAINT cat_attributes_variant_id_fkey FOREIGN KEY (variant_id) REFERENCES public.cat_variants(variant_id) ON DELETE CASCADE;


--
-- Name: cat_filter_candidates_v2 cat_filter_candidates_v2_model_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.cat_filter_candidates_v2
    ADD CONSTRAINT cat_filter_candidates_v2_model_id_fkey FOREIGN KEY (model_id) REFERENCES public.cat_models(model_id) ON DELETE CASCADE;


--
-- Name: cat_filter_candidates_v2 cat_filter_candidates_v2_variant_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.cat_filter_candidates_v2
    ADD CONSTRAINT cat_filter_candidates_v2_variant_id_fkey FOREIGN KEY (variant_id) REFERENCES public.cat_variants(variant_id) ON DELETE CASCADE;


--
-- Name: cat_links cat_links_linked_model_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.cat_links
    ADD CONSTRAINT cat_links_linked_model_id_fkey FOREIGN KEY (linked_model_id) REFERENCES public.cat_models(model_id) ON DELETE CASCADE;


--
-- Name: cat_links cat_links_model_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.cat_links
    ADD CONSTRAINT cat_links_model_id_fkey FOREIGN KEY (model_id) REFERENCES public.cat_models(model_id) ON DELETE CASCADE;


--
-- Name: cat_models cat_models_import_run_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.cat_models
    ADD CONSTRAINT cat_models_import_run_fkey FOREIGN KEY (import_run) REFERENCES public.cat_import_runs(id);


--
-- Name: cat_photos cat_photos_model_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.cat_photos
    ADD CONSTRAINT cat_photos_model_id_fkey FOREIGN KEY (model_id) REFERENCES public.cat_models(model_id) ON DELETE CASCADE;


--
-- Name: cat_piece_sizes cat_piece_sizes_variant_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.cat_piece_sizes
    ADD CONSTRAINT cat_piece_sizes_variant_id_fkey FOREIGN KEY (variant_id) REFERENCES public.cat_variants(variant_id) ON DELETE CASCADE;


--
-- Name: cat_pieces cat_pieces_import_run_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.cat_pieces
    ADD CONSTRAINT cat_pieces_import_run_fkey FOREIGN KEY (import_run) REFERENCES public.cat_import_runs(id);


--
-- Name: cat_pieces cat_pieces_variant_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.cat_pieces
    ADD CONSTRAINT cat_pieces_variant_id_fkey FOREIGN KEY (variant_id) REFERENCES public.cat_variants(variant_id) ON DELETE CASCADE;


--
-- Name: cat_reports cat_reports_model_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.cat_reports
    ADD CONSTRAINT cat_reports_model_id_fkey FOREIGN KEY (model_id) REFERENCES public.cat_models(model_id) ON DELETE CASCADE;


--
-- Name: cat_reports cat_reports_variant_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.cat_reports
    ADD CONSTRAINT cat_reports_variant_id_fkey FOREIGN KEY (variant_id) REFERENCES public.cat_variants(variant_id) ON DELETE SET NULL;


--
-- Name: cat_variant_facets cat_variant_facets_variant_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.cat_variant_facets
    ADD CONSTRAINT cat_variant_facets_variant_id_fkey FOREIGN KEY (variant_id) REFERENCES public.cat_variants(variant_id) ON DELETE CASCADE;


--
-- Name: cat_variants cat_variants_import_run_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.cat_variants
    ADD CONSTRAINT cat_variants_import_run_fkey FOREIGN KEY (import_run) REFERENCES public.cat_import_runs(id);


--
-- Name: cat_variants cat_variants_model_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.cat_variants
    ADD CONSTRAINT cat_variants_model_id_fkey FOREIGN KEY (model_id) REFERENCES public.cat_models(model_id) ON DELETE CASCADE;


--
-- Name: crm_clients crm_clients_merged_into_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.crm_clients
    ADD CONSTRAINT crm_clients_merged_into_fkey FOREIGN KEY (merged_into) REFERENCES public.crm_clients(client_id);


--
-- Name: crm_contacts crm_contacts_client_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.crm_contacts
    ADD CONSTRAINT crm_contacts_client_id_fkey FOREIGN KEY (client_id) REFERENCES public.crm_clients(client_id);


--
-- Name: crm_import_buyers crm_import_buyers_batch_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.crm_import_buyers
    ADD CONSTRAINT crm_import_buyers_batch_id_fkey FOREIGN KEY (batch_id) REFERENCES public.crm_import_batches(id) ON DELETE CASCADE;


--
-- Name: crm_import_cards crm_import_cards_batch_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.crm_import_cards
    ADD CONSTRAINT crm_import_cards_batch_id_fkey FOREIGN KEY (batch_id) REFERENCES public.crm_import_batches(id) ON DELETE CASCADE;


--
-- Name: crm_import_changes crm_import_changes_batch_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.crm_import_changes
    ADD CONSTRAINT crm_import_changes_batch_id_fkey FOREIGN KEY (batch_id) REFERENCES public.crm_import_batches(id) ON DELETE CASCADE;


--
-- Name: crm_import_lines crm_import_lines_batch_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.crm_import_lines
    ADD CONSTRAINT crm_import_lines_batch_id_fkey FOREIGN KEY (batch_id) REFERENCES public.crm_import_batches(id) ON DELETE CASCADE;


--
-- Name: crm_import_sales crm_import_sales_batch_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.crm_import_sales
    ADD CONSTRAINT crm_import_sales_batch_id_fkey FOREIGN KEY (batch_id) REFERENCES public.crm_import_batches(id) ON DELETE CASCADE;


--
-- Name: crm_important_dates crm_important_dates_client_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.crm_important_dates
    ADD CONSTRAINT crm_important_dates_client_id_fkey FOREIGN KEY (client_id) REFERENCES public.crm_clients(client_id);


--
-- Name: crm_missed_demand crm_missed_demand_client_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.crm_missed_demand
    ADD CONSTRAINT crm_missed_demand_client_id_fkey FOREIGN KEY (client_id) REFERENCES public.crm_clients(client_id);


--
-- Name: crm_personal crm_personal_client_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.crm_personal
    ADD CONSTRAINT crm_personal_client_id_fkey FOREIGN KEY (client_id) REFERENCES public.crm_clients(client_id);


--
-- Name: crm_telegram_chats crm_telegram_chats_client_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.crm_telegram_chats
    ADD CONSTRAINT crm_telegram_chats_client_id_fkey FOREIGN KEY (client_id) REFERENCES public.crm_clients(client_id);


--
-- Name: crm_transactions crm_transactions_client_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.crm_transactions
    ADD CONSTRAINT crm_transactions_client_id_fkey FOREIGN KEY (client_id) REFERENCES public.crm_clients(client_id) ON DELETE RESTRICT;


--
-- Name: crm_transactions crm_transactions_ticket_line_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.crm_transactions
    ADD CONSTRAINT crm_transactions_ticket_line_id_fkey FOREIGN KEY (ticket_line_id) REFERENCES public.ops_ticket_lines(line_id) ON DELETE SET NULL;


--
-- Name: email_cache email_cache_suggestion_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.email_cache
    ADD CONSTRAINT email_cache_suggestion_id_fkey FOREIGN KEY (suggestion_id) REFERENCES public.suggestions(id) ON DELETE SET NULL;


--
-- Name: ops_colibri_diffs ops_colibri_diffs_piece_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.ops_colibri_diffs
    ADD CONSTRAINT ops_colibri_diffs_piece_id_fkey FOREIGN KEY (piece_id) REFERENCES public.ops_pieces(piece_id) ON DELETE CASCADE;


--
-- Name: ops_piece_changes ops_piece_changes_piece_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.ops_piece_changes
    ADD CONSTRAINT ops_piece_changes_piece_id_fkey FOREIGN KEY (piece_id) REFERENCES public.ops_pieces(piece_id) ON DELETE CASCADE;


--
-- Name: ops_piece_codes ops_piece_codes_piece_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.ops_piece_codes
    ADD CONSTRAINT ops_piece_codes_piece_id_fkey FOREIGN KEY (piece_id) REFERENCES public.ops_pieces(piece_id) ON DELETE CASCADE;


--
-- Name: ops_piece_colibri ops_piece_colibri_piece_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.ops_piece_colibri
    ADD CONSTRAINT ops_piece_colibri_piece_id_fkey FOREIGN KEY (piece_id) REFERENCES public.ops_pieces(piece_id) ON DELETE CASCADE;


--
-- Name: ops_piece_costs ops_piece_costs_piece_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.ops_piece_costs
    ADD CONSTRAINT ops_piece_costs_piece_id_fkey FOREIGN KEY (piece_id) REFERENCES public.ops_pieces(piece_id) ON DELETE CASCADE;


--
-- Name: ops_piece_events ops_piece_events_piece_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.ops_piece_events
    ADD CONSTRAINT ops_piece_events_piece_id_fkey FOREIGN KEY (piece_id) REFERENCES public.ops_pieces(piece_id);


--
-- Name: ops_piece_extra ops_piece_extra_piece_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.ops_piece_extra
    ADD CONSTRAINT ops_piece_extra_piece_id_fkey FOREIGN KEY (piece_id) REFERENCES public.ops_pieces(piece_id) ON DELETE CASCADE;


--
-- Name: ops_pieces ops_pieces_hold_client_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.ops_pieces
    ADD CONSTRAINT ops_pieces_hold_client_id_fkey FOREIGN KEY (hold_client_id) REFERENCES public.crm_clients(client_id);


--
-- Name: ops_pieces ops_pieces_receipt_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.ops_pieces
    ADD CONSTRAINT ops_pieces_receipt_id_fkey FOREIGN KEY (receipt_id) REFERENCES public.ops_receipts(receipt_id);


--
-- Name: ops_pieces ops_pieces_sold_line_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.ops_pieces
    ADD CONSTRAINT ops_pieces_sold_line_fkey FOREIGN KEY (sold_line_id) REFERENCES public.ops_ticket_lines(line_id);


--
-- Name: ops_pieces ops_pieces_store_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.ops_pieces
    ADD CONSTRAINT ops_pieces_store_id_fkey FOREIGN KEY (store_id) REFERENCES public.ops_stores(store_id);


--
-- Name: ops_review ops_review_piece_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.ops_review
    ADD CONSTRAINT ops_review_piece_id_fkey FOREIGN KEY (piece_id) REFERENCES public.ops_pieces(piece_id);


--
-- Name: ops_ticket_lines ops_ticket_lines_piece_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.ops_ticket_lines
    ADD CONSTRAINT ops_ticket_lines_piece_id_fkey FOREIGN KEY (piece_id) REFERENCES public.ops_pieces(piece_id);


--
-- Name: ops_ticket_lines ops_ticket_lines_ticket_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.ops_ticket_lines
    ADD CONSTRAINT ops_ticket_lines_ticket_id_fkey FOREIGN KEY (ticket_id) REFERENCES public.ops_tickets(ticket_id) ON DELETE CASCADE;


--
-- Name: ops_ticket_payments ops_ticket_payments_ticket_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.ops_ticket_payments
    ADD CONSTRAINT ops_ticket_payments_ticket_id_fkey FOREIGN KEY (ticket_id) REFERENCES public.ops_tickets(ticket_id) ON DELETE CASCADE;


--
-- Name: ops_tickets ops_tickets_client_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.ops_tickets
    ADD CONSTRAINT ops_tickets_client_id_fkey FOREIGN KEY (client_id) REFERENCES public.crm_clients(client_id);


--
-- Name: ops_tickets ops_tickets_store_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.ops_tickets
    ADD CONSTRAINT ops_tickets_store_id_fkey FOREIGN KEY (store_id) REFERENCES public.ops_stores(store_id);


--
-- Name: perf_manager_cards perf_manager_cards_person_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.perf_manager_cards
    ADD CONSTRAINT perf_manager_cards_person_id_fkey FOREIGN KEY (person_id) REFERENCES public.board_users(id);


--
-- Name: perf_manager_lines perf_manager_lines_card_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.perf_manager_lines
    ADD CONSTRAINT perf_manager_lines_card_id_fkey FOREIGN KEY (card_id) REFERENCES public.perf_manager_cards(card_id) ON DELETE CASCADE;


--
-- Name: perf_months perf_months_store_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.perf_months
    ADD CONSTRAINT perf_months_store_id_fkey FOREIGN KEY (store_id) REFERENCES public.ops_stores(store_id);


--
-- Name: perf_seller_months perf_seller_months_person_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.perf_seller_months
    ADD CONSTRAINT perf_seller_months_person_fkey FOREIGN KEY (person_id) REFERENCES public.board_users(id) ON DELETE SET NULL;


--
-- Name: perf_seller_months perf_seller_months_store_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.perf_seller_months
    ADD CONSTRAINT perf_seller_months_store_id_fkey FOREIGN KEY (store_id) REFERENCES public.ops_stores(store_id);


--
-- Name: perf_ticket_marks perf_ticket_marks_ticket_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.perf_ticket_marks
    ADD CONSTRAINT perf_ticket_marks_ticket_id_fkey FOREIGN KEY (ticket_id) REFERENCES public.ops_tickets(ticket_id) ON DELETE CASCADE;


--
-- Name: pos_draft_lines pos_draft_lines_draft_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.pos_draft_lines
    ADD CONSTRAINT pos_draft_lines_draft_id_fkey FOREIGN KEY (draft_id) REFERENCES public.pos_drafts(draft_id) ON DELETE CASCADE;


--
-- Name: pos_draft_lines pos_draft_lines_piece_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.pos_draft_lines
    ADD CONSTRAINT pos_draft_lines_piece_id_fkey FOREIGN KEY (piece_id) REFERENCES public.ops_pieces(piece_id);


--
-- Name: pos_drafts pos_drafts_client_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.pos_drafts
    ADD CONSTRAINT pos_drafts_client_id_fkey FOREIGN KEY (client_id) REFERENCES public.crm_clients(client_id);


--
-- Name: ses_device_people ses_device_people_device_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.ses_device_people
    ADD CONSTRAINT ses_device_people_device_id_fkey FOREIGN KEY (device_id) REFERENCES public.ses_devices(id) ON DELETE CASCADE;


--
-- Name: stk_train_events stk_train_events_from_store_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.stk_train_events
    ADD CONSTRAINT stk_train_events_from_store_id_fkey FOREIGN KEY (from_store_id) REFERENCES public.stk_train_stores(store_id);


--
-- Name: stk_train_events stk_train_events_piece_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.stk_train_events
    ADD CONSTRAINT stk_train_events_piece_id_fkey FOREIGN KEY (piece_id) REFERENCES public.stk_train_pieces(piece_id) ON DELETE CASCADE;


--
-- Name: stk_train_events stk_train_events_to_store_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.stk_train_events
    ADD CONSTRAINT stk_train_events_to_store_id_fkey FOREIGN KEY (to_store_id) REFERENCES public.stk_train_stores(store_id);


--
-- Name: stk_train_pieces stk_train_pieces_store_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.stk_train_pieces
    ADD CONSTRAINT stk_train_pieces_store_id_fkey FOREIGN KEY (store_id) REFERENCES public.stk_train_stores(store_id);


--
-- Name: stk_train_pieces stk_train_pieces_to_store_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.stk_train_pieces
    ADD CONSTRAINT stk_train_pieces_to_store_id_fkey FOREIGN KEY (to_store_id) REFERENCES public.stk_train_stores(store_id);


--
-- Name: suggestions suggestions_pillar_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.suggestions
    ADD CONSTRAINT suggestions_pillar_id_fkey FOREIGN KEY (pillar_id) REFERENCES public.pillars(id);


--
-- Name: suggestions suggestions_target_topic_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.suggestions
    ADD CONSTRAINT suggestions_target_topic_id_fkey FOREIGN KEY (target_topic_id) REFERENCES public.topics(id) ON DELETE CASCADE;


--
-- Name: topic_updates topic_updates_topic_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.topic_updates
    ADD CONSTRAINT topic_updates_topic_id_fkey FOREIGN KEY (topic_id) REFERENCES public.topics(id) ON DELETE CASCADE;


--
-- Name: topic_updates topic_updates_week_start_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.topic_updates
    ADD CONSTRAINT topic_updates_week_start_fkey FOREIGN KEY (week_start) REFERENCES public.weeks(week_start);


--
-- Name: topics topics_pillar_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.topics
    ADD CONSTRAINT topics_pillar_id_fkey FOREIGN KEY (pillar_id) REFERENCES public.pillars(id);


--
-- Name: tsk_checklist tsk_checklist_task_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.tsk_checklist
    ADD CONSTRAINT tsk_checklist_task_id_fkey FOREIGN KEY (task_id) REFERENCES public.tsk_tasks(task_id) ON DELETE CASCADE;


--
-- Name: tsk_comments tsk_comments_task_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.tsk_comments
    ADD CONSTRAINT tsk_comments_task_id_fkey FOREIGN KEY (task_id) REFERENCES public.tsk_tasks(task_id) ON DELETE CASCADE;


--
-- Name: tsk_task_clients tsk_task_clients_client_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.tsk_task_clients
    ADD CONSTRAINT tsk_task_clients_client_id_fkey FOREIGN KEY (client_id) REFERENCES public.crm_clients(client_id);


--
-- Name: tsk_task_clients tsk_task_clients_task_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.tsk_task_clients
    ADD CONSTRAINT tsk_task_clients_task_id_fkey FOREIGN KEY (task_id) REFERENCES public.tsk_tasks(task_id) ON DELETE CASCADE;


--
-- Name: tsk_tasks tsk_tasks_scope_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.tsk_tasks
    ADD CONSTRAINT tsk_tasks_scope_id_fkey FOREIGN KEY (scope_id) REFERENCES public.tsk_scopes(scope_id);


--
-- Name: tsk_tasks tsk_tasks_store_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.tsk_tasks
    ADD CONSTRAINT tsk_tasks_store_id_fkey FOREIGN KEY (store_id) REFERENCES public.ops_stores(store_id);


--
-- Name: acc_log; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.acc_log ENABLE ROW LEVEL SECURITY;

--
-- Name: app_news; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.app_news ENABLE ROW LEVEL SECURITY;

--
-- Name: app_news_seen; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.app_news_seen ENABLE ROW LEVEL SECURITY;

--
-- Name: app_tools; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.app_tools ENABLE ROW LEVEL SECURITY;

--
-- Name: auth_attempts; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.auth_attempts ENABLE ROW LEVEL SECURITY;

--
-- Name: board_users; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.board_users ENABLE ROW LEVEL SECURITY;

--
-- Name: cat_article_alias; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.cat_article_alias ENABLE ROW LEVEL SECURITY;

--
-- Name: cat_attributes; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.cat_attributes ENABLE ROW LEVEL SECURITY;

--
-- Name: cat_expected_keys; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.cat_expected_keys ENABLE ROW LEVEL SECURITY;

--
-- Name: cat_facet_revision; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.cat_facet_revision ENABLE ROW LEVEL SECURITY;

--
-- Name: cat_filter_candidates_v2; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.cat_filter_candidates_v2 ENABLE ROW LEVEL SECURITY;

--
-- Name: cat_filter_options_v2; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.cat_filter_options_v2 ENABLE ROW LEVEL SECURITY;

--
-- Name: cat_import_runs; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.cat_import_runs ENABLE ROW LEVEL SECURITY;

--
-- Name: cat_import_tokens; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.cat_import_tokens ENABLE ROW LEVEL SECURITY;

--
-- Name: cat_incoming; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.cat_incoming ENABLE ROW LEVEL SECURITY;

--
-- Name: cat_links; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.cat_links ENABLE ROW LEVEL SECURITY;

--
-- Name: cat_models; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.cat_models ENABLE ROW LEVEL SECURITY;

--
-- Name: cat_overlay; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.cat_overlay ENABLE ROW LEVEL SECURITY;

--
-- Name: cat_photos; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.cat_photos ENABLE ROW LEVEL SECURITY;

--
-- Name: cat_photos_removed; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.cat_photos_removed ENABLE ROW LEVEL SECURITY;

--
-- Name: cat_piece_sizes; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.cat_piece_sizes ENABLE ROW LEVEL SECURITY;

--
-- Name: cat_pieces; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.cat_pieces ENABLE ROW LEVEL SECURITY;

--
-- Name: cat_reports; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.cat_reports ENABLE ROW LEVEL SECURITY;

--
-- Name: cat_size_coded_brands; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.cat_size_coded_brands ENABLE ROW LEVEL SECURITY;

--
-- Name: cat_size_options; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.cat_size_options ENABLE ROW LEVEL SECURITY;

--
-- Name: cat_text_ru; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.cat_text_ru ENABLE ROW LEVEL SECURITY;

--
-- Name: cat_variant_facets; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.cat_variant_facets ENABLE ROW LEVEL SECURITY;

--
-- Name: cat_variants; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.cat_variants ENABLE ROW LEVEL SECURITY;

--
-- Name: crm_clients; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.crm_clients ENABLE ROW LEVEL SECURITY;

--
-- Name: crm_contacts; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.crm_contacts ENABLE ROW LEVEL SECURITY;

--
-- Name: crm_events; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.crm_events ENABLE ROW LEVEL SECURITY;

--
-- Name: crm_export_log; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.crm_export_log ENABLE ROW LEVEL SECURITY;

--
-- Name: crm_health_snapshots; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.crm_health_snapshots ENABLE ROW LEVEL SECURITY;

--
-- Name: crm_import_batches; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.crm_import_batches ENABLE ROW LEVEL SECURITY;

--
-- Name: crm_import_buyers; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.crm_import_buyers ENABLE ROW LEVEL SECURITY;

--
-- Name: crm_import_cards; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.crm_import_cards ENABLE ROW LEVEL SECURITY;

--
-- Name: crm_import_changes; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.crm_import_changes ENABLE ROW LEVEL SECURITY;

--
-- Name: crm_import_lines; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.crm_import_lines ENABLE ROW LEVEL SECURITY;

--
-- Name: crm_import_sales; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.crm_import_sales ENABLE ROW LEVEL SECURITY;

--
-- Name: crm_import_tokens; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.crm_import_tokens ENABLE ROW LEVEL SECURITY;

--
-- Name: crm_important_dates; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.crm_important_dates ENABLE ROW LEVEL SECURITY;

--
-- Name: crm_merge_log; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.crm_merge_log ENABLE ROW LEVEL SECURITY;

--
-- Name: crm_missed_demand; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.crm_missed_demand ENABLE ROW LEVEL SECURITY;

--
-- Name: crm_owner_cleanup_20261112; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.crm_owner_cleanup_20261112 ENABLE ROW LEVEL SECURITY;

--
-- Name: crm_personal; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.crm_personal ENABLE ROW LEVEL SECURITY;

--
-- Name: crm_recompute_runs; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.crm_recompute_runs ENABLE ROW LEVEL SECURITY;

--
-- Name: crm_rep_aliases; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.crm_rep_aliases ENABLE ROW LEVEL SECURITY;

--
-- Name: crm_sales_reps; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.crm_sales_reps ENABLE ROW LEVEL SECURITY;

--
-- Name: crm_telegram_chats; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.crm_telegram_chats ENABLE ROW LEVEL SECURITY;

--
-- Name: crm_transactions; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.crm_transactions ENABLE ROW LEVEL SECURITY;

--
-- Name: crm_value_mappings; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.crm_value_mappings ENABLE ROW LEVEL SECURITY;

--
-- Name: editor_sessions; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.editor_sessions ENABLE ROW LEVEL SECURITY;

--
-- Name: email_cache; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.email_cache ENABLE ROW LEVEL SECURITY;

--
-- Name: ops_colibri_diffs; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.ops_colibri_diffs ENABLE ROW LEVEL SECURITY;

--
-- Name: ops_link_runs; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.ops_link_runs ENABLE ROW LEVEL SECURITY;

--
-- Name: ops_piece_changes; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.ops_piece_changes ENABLE ROW LEVEL SECURITY;

--
-- Name: ops_piece_codes; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.ops_piece_codes ENABLE ROW LEVEL SECURITY;

--
-- Name: ops_piece_colibri; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.ops_piece_colibri ENABLE ROW LEVEL SECURITY;

--
-- Name: ops_piece_costs; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.ops_piece_costs ENABLE ROW LEVEL SECURITY;

--
-- Name: ops_piece_events; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.ops_piece_events ENABLE ROW LEVEL SECURITY;

--
-- Name: ops_piece_extra; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.ops_piece_extra ENABLE ROW LEVEL SECURITY;

--
-- Name: ops_pieces; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.ops_pieces ENABLE ROW LEVEL SECURITY;

--
-- Name: ops_receipts; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.ops_receipts ENABLE ROW LEVEL SECURITY;

--
-- Name: ops_review; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.ops_review ENABLE ROW LEVEL SECURITY;

--
-- Name: ops_stores; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.ops_stores ENABLE ROW LEVEL SECURITY;

--
-- Name: ops_ticket_lines; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.ops_ticket_lines ENABLE ROW LEVEL SECURITY;

--
-- Name: ops_ticket_payments; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.ops_ticket_payments ENABLE ROW LEVEL SECURITY;

--
-- Name: ops_tickets; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.ops_tickets ENABLE ROW LEVEL SECURITY;

--
-- Name: ops_upload_pending; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.ops_upload_pending ENABLE ROW LEVEL SECURITY;

--
-- Name: perf_arrivals; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.perf_arrivals ENABLE ROW LEVEL SECURITY;

--
-- Name: perf_basis_rules; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.perf_basis_rules ENABLE ROW LEVEL SECURITY;

--
-- Name: perf_input_log; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.perf_input_log ENABLE ROW LEVEL SECURITY;

--
-- Name: perf_manager_cards; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.perf_manager_cards ENABLE ROW LEVEL SECURITY;

--
-- Name: perf_manager_lines; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.perf_manager_lines ENABLE ROW LEVEL SECURITY;

--
-- Name: perf_months; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.perf_months ENABLE ROW LEVEL SECURITY;

--
-- Name: perf_schemes; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.perf_schemes ENABLE ROW LEVEL SECURITY;

--
-- Name: perf_seller_months; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.perf_seller_months ENABLE ROW LEVEL SECURITY;

--
-- Name: perf_seller_rules; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.perf_seller_rules ENABLE ROW LEVEL SECURITY;

--
-- Name: perf_ticket_marks; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.perf_ticket_marks ENABLE ROW LEVEL SECURITY;

--
-- Name: pillars; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.pillars ENABLE ROW LEVEL SECURITY;

--
-- Name: pos_draft_lines; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.pos_draft_lines ENABLE ROW LEVEL SECURITY;

--
-- Name: pos_drafts; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.pos_drafts ENABLE ROW LEVEL SECURITY;

--
-- Name: pos_settings; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.pos_settings ENABLE ROW LEVEL SECURITY;

--
-- Name: pos_settings_log; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.pos_settings_log ENABLE ROW LEVEL SECURITY;

--
-- Name: scoreboard; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.scoreboard ENABLE ROW LEVEL SECURITY;

--
-- Name: sec_notices; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.sec_notices ENABLE ROW LEVEL SECURITY;

--
-- Name: ses_device_people; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.ses_device_people ENABLE ROW LEVEL SECURITY;

--
-- Name: ses_devices; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.ses_devices ENABLE ROW LEVEL SECURITY;

--
-- Name: ses_known_addresses; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.ses_known_addresses ENABLE ROW LEVEL SECURITY;

--
-- Name: ses_settings; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.ses_settings ENABLE ROW LEVEL SECURITY;

--
-- Name: stk_train_events; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.stk_train_events ENABLE ROW LEVEL SECURITY;

--
-- Name: stk_train_pieces; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.stk_train_pieces ENABLE ROW LEVEL SECURITY;

--
-- Name: stk_train_stores; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.stk_train_stores ENABLE ROW LEVEL SECURITY;

--
-- Name: suggestions; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.suggestions ENABLE ROW LEVEL SECURITY;

--
-- Name: topic_updates; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.topic_updates ENABLE ROW LEVEL SECURITY;

--
-- Name: topics; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.topics ENABLE ROW LEVEL SECURITY;

--
-- Name: tsk_checklist; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.tsk_checklist ENABLE ROW LEVEL SECURITY;

--
-- Name: tsk_comments; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.tsk_comments ENABLE ROW LEVEL SECURITY;

--
-- Name: tsk_log; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.tsk_log ENABLE ROW LEVEL SECURITY;

--
-- Name: tsk_scopes; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.tsk_scopes ENABLE ROW LEVEL SECURITY;

--
-- Name: tsk_task_clients; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.tsk_task_clients ENABLE ROW LEVEL SECURITY;

--
-- Name: tsk_tasks; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.tsk_tasks ENABLE ROW LEVEL SECURITY;

--
-- Name: usage_logins; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.usage_logins ENABLE ROW LEVEL SECURITY;

--
-- Name: weeks; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.weeks ENABLE ROW LEVEL SECURITY;

--
-- Name: write_log; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.write_log ENABLE ROW LEVEL SECURITY;

--
-- Name: FUNCTION acc_keep_last_admin(); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.acc_keep_last_admin() FROM PUBLIC;
GRANT ALL ON FUNCTION public.acc_keep_last_admin() TO service_role;


--
-- Name: FUNCTION acc_logins(p_actor text, p_days integer); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.acc_logins(p_actor text, p_days integer) FROM PUBLIC;
GRANT ALL ON FUNCTION public.acc_logins(p_actor text, p_days integer) TO service_role;


--
-- Name: FUNCTION acc_me(p_actor text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.acc_me(p_actor text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.acc_me(p_actor text) TO service_role;


--
-- Name: FUNCTION acc_passcode(p_actor text, p_person uuid); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.acc_passcode(p_actor text, p_person uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION public.acc_passcode(p_actor text, p_person uuid) TO service_role;


--
-- Name: FUNCTION acc_person_json(p_person uuid); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.acc_person_json(p_person uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION public.acc_person_json(p_person uuid) TO service_role;


--
-- Name: FUNCTION acc_right_keys(); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.acc_right_keys() FROM PUBLIC;
GRANT ALL ON FUNCTION public.acc_right_keys() TO service_role;


--
-- Name: FUNCTION acc_save_person(p_actor text, p_person jsonb, p_hash text, p_enc text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.acc_save_person(p_actor text, p_person jsonb, p_hash text, p_enc text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.acc_save_person(p_actor text, p_person jsonb, p_hash text, p_enc text) TO service_role;


--
-- Name: FUNCTION acc_set_passcode(p_actor text, p_person uuid, p_hash text, p_enc text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.acc_set_passcode(p_actor text, p_person uuid, p_hash text, p_enc text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.acc_set_passcode(p_actor text, p_person uuid, p_hash text, p_enc text) TO service_role;


--
-- Name: FUNCTION acc_set_right(p_actor text, p_person uuid, p_right text, p_on boolean); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.acc_set_right(p_actor text, p_person uuid, p_right text, p_on boolean) FROM PUBLIC;
GRANT ALL ON FUNCTION public.acc_set_right(p_actor text, p_person uuid, p_right text, p_on boolean) TO service_role;


--
-- Name: FUNCTION acc_snapshot(p_actor text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.acc_snapshot(p_actor text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.acc_snapshot(p_actor text) TO service_role;


--
-- Name: FUNCTION acc_switch_off(p_actor text, p_person uuid, p_take uuid); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.acc_switch_off(p_actor text, p_person uuid, p_take uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION public.acc_switch_off(p_actor text, p_person uuid, p_take uuid) TO service_role;


--
-- Name: FUNCTION acc_tasks_of(p_actor text, p_person uuid, p_take uuid); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.acc_tasks_of(p_actor text, p_person uuid, p_take uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION public.acc_tasks_of(p_actor text, p_person uuid, p_take uuid) TO service_role;


--
-- Name: FUNCTION app_news_check(); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.app_news_check() FROM PUBLIC;
GRANT ALL ON FUNCTION public.app_news_check() TO service_role;


--
-- Name: FUNCTION app_tools_check(); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.app_tools_check() FROM PUBLIC;
GRANT ALL ON FUNCTION public.app_tools_check() TO service_role;


--
-- Name: FUNCTION cat_apply_incoming(); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.cat_apply_incoming() FROM PUBLIC;
GRANT ALL ON FUNCTION public.cat_apply_incoming() TO service_role;


--
-- Name: FUNCTION cat_apply_overlay(); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.cat_apply_overlay() FROM PUBLIC;
GRANT ALL ON FUNCTION public.cat_apply_overlay() TO service_role;


--
-- Name: FUNCTION cat_apply_overlay(p_models text[]); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.cat_apply_overlay(p_models text[]) FROM PUBLIC;
GRANT ALL ON FUNCTION public.cat_apply_overlay(p_models text[]) TO service_role;


--
-- Name: FUNCTION cat_avail_rank(p_in_stock boolean, p_qty_transit integer, p_to_order boolean); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.cat_avail_rank(p_in_stock boolean, p_qty_transit integer, p_to_order boolean) FROM PUBLIC;
GRANT ALL ON FUNCTION public.cat_avail_rank(p_in_stock boolean, p_qty_transit integer, p_to_order boolean) TO service_role;


--
-- Name: FUNCTION cat_clear_new(p_model text, p_actor text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.cat_clear_new(p_model text, p_actor text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.cat_clear_new(p_model text, p_actor text) TO service_role;


--
-- Name: FUNCTION cat_filter_match_v2(c jsonb, f jsonb, skip text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.cat_filter_match_v2(c jsonb, f jsonb, skip text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.cat_filter_match_v2(c jsonb, f jsonb, skip text) TO service_role;


--
-- Name: FUNCTION cat_filter_v2(p_request jsonb); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.cat_filter_v2(p_request jsonb) FROM PUBLIC;
GRANT ALL ON FUNCTION public.cat_filter_v2(p_request jsonb) TO service_role;


--
-- Name: FUNCTION cat_link_transactions(); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.cat_link_transactions() FROM PUBLIC;
GRANT ALL ON FUNCTION public.cat_link_transactions() TO service_role;


--
-- Name: FUNCTION cat_load(p jsonb, p_source text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.cat_load(p jsonb, p_source text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.cat_load(p jsonb, p_source text) TO service_role;


--
-- Name: FUNCTION cat_match_article(a text, OUT model_id text, OUT variant_id text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.cat_match_article(a text, OUT model_id text, OUT variant_id text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.cat_match_article(a text, OUT model_id text, OUT variant_id text) TO service_role;


--
-- Name: FUNCTION cat_merge_sizes(); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.cat_merge_sizes() FROM PUBLIC;
GRANT ALL ON FUNCTION public.cat_merge_sizes() TO service_role;


--
-- Name: FUNCTION cat_model_buyers(p_model text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.cat_model_buyers(p_model text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.cat_model_buyers(p_model text) TO service_role;


--
-- Name: FUNCTION cat_models_is_new_default(); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.cat_models_is_new_default() FROM PUBLIC;
GRANT ALL ON FUNCTION public.cat_models_is_new_default() TO service_role;


--
-- Name: FUNCTION cat_models_list_price(); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.cat_models_list_price() FROM PUBLIC;
GRANT ALL ON FUNCTION public.cat_models_list_price() TO service_role;


--
-- Name: FUNCTION cat_photo_add(p_piece uuid, p jsonb, p_actor text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.cat_photo_add(p_piece uuid, p jsonb, p_actor text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.cat_photo_add(p_piece uuid, p jsonb, p_actor text) TO service_role;


--
-- Name: FUNCTION cat_photo_batch(p jsonb, p_commit boolean); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.cat_photo_batch(p jsonb, p_commit boolean) FROM PUBLIC;
GRANT ALL ON FUNCTION public.cat_photo_batch(p jsonb, p_commit boolean) TO service_role;


--
-- Name: FUNCTION cat_photo_main(p_piece uuid, p_photo bigint, p_actor text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.cat_photo_main(p_piece uuid, p_photo bigint, p_actor text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.cat_photo_main(p_piece uuid, p_photo bigint, p_actor text) TO service_role;


--
-- Name: FUNCTION cat_photo_remove(p_piece uuid, p_photo bigint, p_actor text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.cat_photo_remove(p_piece uuid, p_photo bigint, p_actor text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.cat_photo_remove(p_piece uuid, p_photo bigint, p_actor text) TO service_role;


--
-- Name: FUNCTION cat_photos_relink(); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.cat_photos_relink() FROM PUBLIC;
GRANT ALL ON FUNCTION public.cat_photos_relink() TO service_role;


--
-- Name: FUNCTION cat_rebuild_facets(); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.cat_rebuild_facets() FROM PUBLIC;
GRANT ALL ON FUNCTION public.cat_rebuild_facets() TO service_role;


--
-- Name: FUNCTION cat_rebuild_facets(p_models text[]); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.cat_rebuild_facets(p_models text[]) FROM PUBLIC;
GRANT ALL ON FUNCTION public.cat_rebuild_facets(p_models text[]) TO service_role;


--
-- Name: FUNCTION cat_rebuild_facets_v2(); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.cat_rebuild_facets_v2() FROM PUBLIC;
GRANT ALL ON FUNCTION public.cat_rebuild_facets_v2() TO service_role;


--
-- Name: FUNCTION cat_rebuild_facets_v2_safe(); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.cat_rebuild_facets_v2_safe() FROM PUBLIC;
GRANT ALL ON FUNCTION public.cat_rebuild_facets_v2_safe() TO service_role;


--
-- Name: FUNCTION cat_rebuild_search(); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.cat_rebuild_search() FROM PUBLIC;
GRANT ALL ON FUNCTION public.cat_rebuild_search() TO service_role;


--
-- Name: FUNCTION cat_rebuild_search(p_models text[]); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.cat_rebuild_search(p_models text[]) FROM PUBLIC;
GRANT ALL ON FUNCTION public.cat_rebuild_search(p_models text[]) TO service_role;


--
-- Name: FUNCTION cat_reference(); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.cat_reference() FROM PUBLIC;
GRANT ALL ON FUNCTION public.cat_reference() TO service_role;


--
-- Name: FUNCTION cat_refresh_arrival_dates(); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.cat_refresh_arrival_dates() FROM PUBLIC;
GRANT ALL ON FUNCTION public.cat_refresh_arrival_dates() TO service_role;


--
-- Name: FUNCTION cat_refresh_arrival_dates_trg(); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.cat_refresh_arrival_dates_trg() FROM PUBLIC;
GRANT ALL ON FUNCTION public.cat_refresh_arrival_dates_trg() TO service_role;


--
-- Name: FUNCTION cat_refresh_hidden(p_models text[]); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.cat_refresh_hidden(p_models text[]) FROM PUBLIC;
GRANT ALL ON FUNCTION public.cat_refresh_hidden(p_models text[]) TO service_role;


--
-- Name: FUNCTION cat_refresh_if_dirty(); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.cat_refresh_if_dirty() FROM PUBLIC;
GRANT ALL ON FUNCTION public.cat_refresh_if_dirty() TO service_role;


--
-- Name: FUNCTION cat_refresh_stock(p_models text[]); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.cat_refresh_stock(p_models text[]) FROM PUBLIC;
GRANT ALL ON FUNCTION public.cat_refresh_stock(p_models text[]) TO service_role;


--
-- Name: FUNCTION cat_refresh_to_order(p_models text[]); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.cat_refresh_to_order(p_models text[]) FROM PUBLIC;
GRANT ALL ON FUNCTION public.cat_refresh_to_order(p_models text[]) TO service_role;


--
-- Name: FUNCTION cat_ru_for(vals text[]); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.cat_ru_for(vals text[]) FROM PUBLIC;
GRANT ALL ON FUNCTION public.cat_ru_for(vals text[]) TO service_role;


--
-- Name: FUNCTION cat_size_from_ref(a text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.cat_size_from_ref(a text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.cat_size_from_ref(a text) TO service_role;


--
-- Name: FUNCTION cat_stock_changed_trg(); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.cat_stock_changed_trg() FROM PUBLIC;
GRANT ALL ON FUNCTION public.cat_stock_changed_trg() TO service_role;


--
-- Name: FUNCTION cat_txn_display(p_model text, p_variant text, p_item text, OUT variant_id text, OUT name_ru text, OUT name_en text, OUT thumb_url text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.cat_txn_display(p_model text, p_variant text, p_item text, OUT variant_id text, OUT name_ru text, OUT name_en text, OUT thumb_url text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.cat_txn_display(p_model text, p_variant text, p_item text, OUT variant_id text, OUT name_ru text, OUT name_en text, OUT thumb_url text) TO service_role;


--
-- Name: FUNCTION cat_variants_to_order_default(); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.cat_variants_to_order_default() FROM PUBLIC;
GRANT ALL ON FUNCTION public.cat_variants_to_order_default() TO service_role;


--
-- Name: FUNCTION crm_accept_single_source(p_id text, p_actor text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.crm_accept_single_source(p_id text, p_actor text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.crm_accept_single_source(p_id text, p_actor text) TO service_role;


--
-- Name: FUNCTION crm_add_note(p_id text, p_note text, p_actor text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.crm_add_note(p_id text, p_note text, p_actor text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.crm_add_note(p_id text, p_note text, p_actor text) TO service_role;


--
-- Name: FUNCTION crm_apply_survivorship(p_actor text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.crm_apply_survivorship(p_actor text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.crm_apply_survivorship(p_actor text) TO service_role;


--
-- Name: FUNCTION crm_assign_owner(p_id text, p_owner text, p_reason text, p_actor text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.crm_assign_owner(p_id text, p_owner text, p_reason text, p_actor text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.crm_assign_owner(p_id text, p_owner text, p_reason text, p_actor text) TO service_role;


--
-- Name: FUNCTION crm_attention_ids(p_key text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.crm_attention_ids(p_key text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.crm_attention_ids(p_key text) TO service_role;


--
-- Name: FUNCTION crm_birthday_ids(p_days integer); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.crm_birthday_ids(p_days integer) FROM PUBLIC;
GRANT ALL ON FUNCTION public.crm_birthday_ids(p_days integer) TO service_role;


--
-- Name: FUNCTION crm_blank(t text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.crm_blank(t text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.crm_blank(t text) TO service_role;


--
-- Name: FUNCTION crm_brand_canon(p text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.crm_brand_canon(p text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.crm_brand_canon(p text) TO service_role;


--
-- Name: FUNCTION crm_category_word(p_type text, p_crm text, p_broad text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.crm_category_word(p_type text, p_crm text, p_broad text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.crm_category_word(p_type text, p_crm text, p_broad text) TO service_role;


--
-- Name: FUNCTION crm_clear_duplicate(p_id text, p_other text, p_actor text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.crm_clear_duplicate(p_id text, p_other text, p_actor text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.crm_clear_duplicate(p_id text, p_other text, p_actor text) TO service_role;


--
-- Name: FUNCTION crm_client_add(p jsonb, p_actor text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.crm_client_add(p jsonb, p_actor text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.crm_client_add(p jsonb, p_actor text) TO service_role;


--
-- Name: FUNCTION crm_cockpit(p_rep text, p_today date, p_days integer); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.crm_cockpit(p_rep text, p_today date, p_days integer) FROM PUBLIC;
GRANT ALL ON FUNCTION public.crm_cockpit(p_rep text, p_today date, p_days integer) TO service_role;


--
-- Name: FUNCTION crm_contact_add(p_id text, p_on date, p_by text, p_channel text, p_note text, p_actor text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.crm_contact_add(p_id text, p_on date, p_by text, p_channel text, p_note text, p_actor text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.crm_contact_add(p_id text, p_on date, p_by text, p_channel text, p_note text, p_actor text) TO service_role;


--
-- Name: FUNCTION crm_contact_remove(p_id text, p_contact bigint, p_actor text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.crm_contact_remove(p_id text, p_contact bigint, p_actor text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.crm_contact_remove(p_id text, p_contact bigint, p_actor text) TO service_role;


--
-- Name: FUNCTION crm_contains(haystack text, needle text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.crm_contains(haystack text, needle text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.crm_contains(haystack text, needle text) TO service_role;


--
-- Name: FUNCTION crm_date_add(p_id text, p_kind text, p_label text, p_month integer, p_day integer, p_year integer, p_actor text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.crm_date_add(p_id text, p_kind text, p_label text, p_month integer, p_day integer, p_year integer, p_actor text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.crm_date_add(p_id text, p_kind text, p_label text, p_month integer, p_day integer, p_year integer, p_actor text) TO service_role;


--
-- Name: FUNCTION crm_date_remove(p_id text, p_date bigint, p_actor text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.crm_date_remove(p_id text, p_date bigint, p_actor text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.crm_date_remove(p_id text, p_date bigint, p_actor text) TO service_role;


--
-- Name: FUNCTION crm_export_record(p_actor text, p_kind text, p_filters jsonb, p_rows integer, p_phones boolean); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.crm_export_record(p_actor text, p_kind text, p_filters jsonb, p_rows integer, p_phones boolean) FROM PUBLIC;
GRANT ALL ON FUNCTION public.crm_export_record(p_actor text, p_kind text, p_filters jsonb, p_rows integer, p_phones boolean) TO service_role;


--
-- Name: FUNCTION crm_export_rows(p_ids text[], p_phones boolean); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.crm_export_rows(p_ids text[], p_phones boolean) FROM PUBLIC;
GRANT ALL ON FUNCTION public.crm_export_rows(p_ids text[], p_phones boolean) TO service_role;


--
-- Name: FUNCTION crm_fail(p_message text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.crm_fail(p_message text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.crm_fail(p_message text) TO service_role;


--
-- Name: FUNCTION crm_guess_brand(p_item text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.crm_guess_brand(p_item text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.crm_guess_brand(p_item text) TO service_role;


--
-- Name: FUNCTION crm_guess_category(p_item text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.crm_guess_category(p_item text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.crm_guess_category(p_item text) TO service_role;


--
-- Name: FUNCTION crm_health(); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.crm_health() FROM PUBLIC;
GRANT ALL ON FUNCTION public.crm_health() TO service_role;


--
-- Name: FUNCTION crm_health_snapshot(); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.crm_health_snapshot() FROM PUBLIC;
GRANT ALL ON FUNCTION public.crm_health_snapshot() TO service_role;


--
-- Name: FUNCTION crm_import_apply(p_batch bigint, p_actor text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.crm_import_apply(p_batch bigint, p_actor text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.crm_import_apply(p_batch bigint, p_actor text) TO service_role;


--
-- Name: FUNCTION crm_import_card_changes(p_batch bigint); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.crm_import_card_changes(p_batch bigint) FROM PUBLIC;
GRANT ALL ON FUNCTION public.crm_import_card_changes(p_batch bigint) TO service_role;


--
-- Name: FUNCTION crm_import_decide(p_batch bigint, p_name_key text, p_decision text, p_actor text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.crm_import_decide(p_batch bigint, p_name_key text, p_decision text, p_actor text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.crm_import_decide(p_batch bigint, p_name_key text, p_decision text, p_actor text) TO service_role;


--
-- Name: FUNCTION crm_import_detail(p_batch bigint); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.crm_import_detail(p_batch bigint) FROM PUBLIC;
GRANT ALL ON FUNCTION public.crm_import_detail(p_batch bigint) TO service_role;


--
-- Name: FUNCTION crm_import_discard(p_batch bigint, p_actor text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.crm_import_discard(p_batch bigint, p_actor text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.crm_import_discard(p_batch bigint, p_actor text) TO service_role;


--
-- Name: FUNCTION crm_import_list(); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.crm_import_list() FROM PUBLIC;
GRANT ALL ON FUNCTION public.crm_import_list() TO service_role;


--
-- Name: FUNCTION crm_import_prepare(p_batch bigint); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.crm_import_prepare(p_batch bigint) FROM PUBLIC;
GRANT ALL ON FUNCTION public.crm_import_prepare(p_batch bigint) TO service_role;


--
-- Name: FUNCTION crm_import_stage(p_doc jsonb, p_actor text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.crm_import_stage(p_doc jsonb, p_actor text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.crm_import_stage(p_doc jsonb, p_actor text) TO service_role;


--
-- Name: FUNCTION crm_import_summary(p_batch bigint); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.crm_import_summary(p_batch bigint) FROM PUBLIC;
GRANT ALL ON FUNCTION public.crm_import_summary(p_batch bigint) TO service_role;


--
-- Name: FUNCTION crm_import_undo(p_batch bigint, p_actor text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.crm_import_undo(p_batch bigint, p_actor text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.crm_import_undo(p_batch bigint, p_actor text) TO service_role;


--
-- Name: FUNCTION crm_insights(p_include_related boolean); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.crm_insights(p_include_related boolean) FROM PUBLIC;
GRANT ALL ON FUNCTION public.crm_insights(p_include_related boolean) TO service_role;


--
-- Name: FUNCTION crm_merge(p_keep text, p_drop text, p_reason text, p_actor text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.crm_merge(p_keep text, p_drop text, p_reason text, p_actor text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.crm_merge(p_keep text, p_drop text, p_reason text, p_actor text) TO service_role;


--
-- Name: FUNCTION crm_missed_ids(p_kind text, p_brand text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.crm_missed_ids(p_kind text, p_brand text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.crm_missed_ids(p_kind text, p_brand text) TO service_role;


--
-- Name: FUNCTION crm_missed_load(p jsonb, p_source text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.crm_missed_load(p jsonb, p_source text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.crm_missed_load(p jsonb, p_source text) TO service_role;


--
-- Name: FUNCTION crm_missed_set(p_id text, p_missed bigint, p_status text, p_actor text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.crm_missed_set(p_id text, p_missed bigint, p_status text, p_actor text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.crm_missed_set(p_id text, p_missed bigint, p_status text, p_actor text) TO service_role;


--
-- Name: FUNCTION crm_name_agrees(colibri text, marketing text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.crm_name_agrees(colibri text, marketing text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.crm_name_agrees(colibri text, marketing text) TO service_role;


--
-- Name: FUNCTION crm_name_key(p text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.crm_name_key(p text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.crm_name_key(p text) TO service_role;


--
-- Name: FUNCTION crm_next_birthday(p_dob date, p_asof date); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.crm_next_birthday(p_dob date, p_asof date) FROM PUBLIC;
GRANT ALL ON FUNCTION public.crm_next_birthday(p_dob date, p_asof date) TO service_role;


--
-- Name: FUNCTION crm_next_client_id(p_prefix text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.crm_next_client_id(p_prefix text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.crm_next_client_id(p_prefix text) TO service_role;


--
-- Name: TABLE crm_clients; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.crm_clients TO service_role;


--
-- Name: FUNCTION crm_open_record(p_id text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.crm_open_record(p_id text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.crm_open_record(p_id text) TO service_role;


--
-- Name: FUNCTION crm_owner_cleanup_apply(); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.crm_owner_cleanup_apply() FROM PUBLIC;
GRANT ALL ON FUNCTION public.crm_owner_cleanup_apply() TO service_role;


--
-- Name: FUNCTION crm_owner_cleanup_undo(); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.crm_owner_cleanup_undo() FROM PUBLIC;
GRANT ALL ON FUNCTION public.crm_owner_cleanup_undo() TO service_role;


--
-- Name: FUNCTION crm_phone_ids(p_digits text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.crm_phone_ids(p_digits text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.crm_phone_ids(p_digits text) TO service_role;


--
-- Name: FUNCTION crm_phone_norm(p text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.crm_phone_norm(p text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.crm_phone_norm(p text) TO service_role;


--
-- Name: FUNCTION crm_phones_of(p_colibri text, p_marketing text, p_confirmed text, p_match text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.crm_phones_of(p_colibri text, p_marketing text, p_confirmed text, p_match text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.crm_phones_of(p_colibri text, p_marketing text, p_confirmed text, p_match text) TO service_role;


--
-- Name: FUNCTION crm_plausible_dob(p_dob date, p_asof date); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.crm_plausible_dob(p_dob date, p_asof date) FROM PUBLIC;
GRANT ALL ON FUNCTION public.crm_plausible_dob(p_dob date, p_asof date) TO service_role;


--
-- Name: FUNCTION crm_recompute_flags(p_id text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.crm_recompute_flags(p_id text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.crm_recompute_flags(p_id text) TO service_role;


--
-- Name: FUNCTION crm_recompute_purchases(p_ids text[]); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.crm_recompute_purchases(p_ids text[]) FROM PUBLIC;
GRANT ALL ON FUNCTION public.crm_recompute_purchases(p_ids text[]) TO service_role;


--
-- Name: FUNCTION crm_recompute_segments(p_trigger text, p_note text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.crm_recompute_segments(p_trigger text, p_note text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.crm_recompute_segments(p_trigger text, p_note text) TO service_role;


--
-- Name: FUNCTION crm_rep_source(p text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.crm_rep_source(p text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.crm_rep_source(p text) TO service_role;


--
-- Name: FUNCTION crm_reset_field(p_id text, p_field text, p_actor text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.crm_reset_field(p_id text, p_field text, p_actor text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.crm_reset_field(p_id text, p_field text, p_actor text) TO service_role;


--
-- Name: FUNCTION crm_resolve_field(p_id text, p_field text, p_source text, p_value text, p_basis text, p_actor text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.crm_resolve_field(p_id text, p_field text, p_source text, p_value text, p_basis text, p_actor text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.crm_resolve_field(p_id text, p_field text, p_source text, p_value text, p_basis text, p_actor text) TO service_role;


--
-- Name: FUNCTION crm_set_contact(p_id text, p_do_not_contact boolean, p_contact_note text, p_referred_by text, p_actor text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.crm_set_contact(p_id text, p_do_not_contact boolean, p_contact_note text, p_referred_by text, p_actor text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.crm_set_contact(p_id text, p_do_not_contact boolean, p_contact_note text, p_referred_by text, p_actor text) TO service_role;


--
-- Name: FUNCTION crm_set_personal(p_id text, p_group text, p jsonb, p_actor text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.crm_set_personal(p_id text, p_group text, p jsonb, p_actor text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.crm_set_personal(p_id text, p_group text, p jsonb, p_actor text) TO service_role;


--
-- Name: FUNCTION crm_set_state(p_id text, p_state text, p_reason text, p_actor text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.crm_set_state(p_id text, p_state text, p_reason text, p_actor text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.crm_set_state(p_id text, p_state text, p_reason text, p_actor text) TO service_role;


--
-- Name: FUNCTION crm_telegram_link(p_id text, p_chat bigint, p_actor text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.crm_telegram_link(p_id text, p_chat bigint, p_actor text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.crm_telegram_link(p_id text, p_chat bigint, p_actor text) TO service_role;


--
-- Name: FUNCTION crm_telegram_load(p jsonb, p_actor text, p_source text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.crm_telegram_load(p jsonb, p_actor text, p_source text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.crm_telegram_load(p jsonb, p_actor text, p_source text) TO service_role;


--
-- Name: FUNCTION crm_telegram_reject(p_id text, p_chat bigint, p_actor text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.crm_telegram_reject(p_id text, p_chat bigint, p_actor text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.crm_telegram_reject(p_id text, p_chat bigint, p_actor text) TO service_role;


--
-- Name: FUNCTION crm_telegram_summary(); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.crm_telegram_summary() FROM PUBLIC;
GRANT ALL ON FUNCTION public.crm_telegram_summary() TO service_role;


--
-- Name: FUNCTION crm_touch_updated_at(); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.crm_touch_updated_at() FROM PUBLIC;
GRANT ALL ON FUNCTION public.crm_touch_updated_at() TO service_role;


--
-- Name: FUNCTION crm_transactions_cat_link(); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.crm_transactions_cat_link() FROM PUBLIC;
GRANT ALL ON FUNCTION public.crm_transactions_cat_link() TO service_role;


--
-- Name: FUNCTION dev_forget(p_actor text, p_id bigint); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.dev_forget(p_actor text, p_id bigint) FROM PUBLIC;
GRANT ALL ON FUNCTION public.dev_forget(p_actor text, p_id bigint) TO service_role;


--
-- Name: FUNCTION dev_list(p_actor text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.dev_list(p_actor text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.dev_list(p_actor text) TO service_role;


--
-- Name: FUNCTION dev_rename(p_actor text, p_id bigint, p_name text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.dev_rename(p_actor text, p_id bigint, p_name text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.dev_rename(p_actor text, p_id bigint, p_name text) TO service_role;


--
-- Name: FUNCTION edt_parse_date(p jsonb); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.edt_parse_date(p jsonb) FROM PUBLIC;
GRANT ALL ON FUNCTION public.edt_parse_date(p jsonb) TO service_role;


--
-- Name: FUNCTION edt_photo_answer(p_model text, p_variant text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.edt_photo_answer(p_model text, p_variant text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.edt_photo_answer(p_model text, p_variant text) TO service_role;


--
-- Name: FUNCTION edt_photo_crm_refresh(p_model text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.edt_photo_crm_refresh(p_model text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.edt_photo_crm_refresh(p_model text) TO service_role;


--
-- Name: FUNCTION edt_photo_guard(p_piece uuid, p_actor text, OUT o_model text, OUT o_variant text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.edt_photo_guard(p_piece uuid, p_actor text, OUT o_model text, OUT o_variant text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.edt_photo_guard(p_piece uuid, p_actor text, OUT o_model text, OUT o_variant text) TO service_role;


--
-- Name: FUNCTION edt_photo_image_key(p_model text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.edt_photo_image_key(p_model text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.edt_photo_image_key(p_model text) TO service_role;


--
-- Name: FUNCTION edt_photo_list(p_model text, p_variant text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.edt_photo_list(p_model text, p_variant text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.edt_photo_list(p_model text, p_variant text) TO service_role;


--
-- Name: FUNCTION edt_photo_renumber(p_model text, p_variant text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.edt_photo_renumber(p_model text, p_variant text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.edt_photo_renumber(p_model text, p_variant text) TO service_role;


--
-- Name: FUNCTION hub_open(p_name text, p_tool text, p_ip text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.hub_open(p_name text, p_tool text, p_ip text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.hub_open(p_name text, p_tool text, p_ip text) TO service_role;


--
-- Name: FUNCTION hub_registry(); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.hub_registry() FROM PUBLIC;
GRANT ALL ON FUNCTION public.hub_registry() TO service_role;


--
-- Name: FUNCTION hub_tools(p_name text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.hub_tools(p_name text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.hub_tools(p_name text) TO service_role;


--
-- Name: FUNCTION lock_open_objects(); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.lock_open_objects() FROM PUBLIC;
GRANT ALL ON FUNCTION public.lock_open_objects() TO service_role;


--
-- Name: FUNCTION news_recent(p_name text, p_limit integer); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.news_recent(p_name text, p_limit integer) FROM PUBLIC;
GRANT ALL ON FUNCTION public.news_recent(p_name text, p_limit integer) TO service_role;


--
-- Name: FUNCTION news_seen(p_name text, p_ids bigint[]); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.news_seen(p_name text, p_ids bigint[]) FROM PUBLIC;
GRANT ALL ON FUNCTION public.news_seen(p_name text, p_ids bigint[]) TO service_role;


--
-- Name: FUNCTION news_unseen(p_name text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.news_unseen(p_name text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.news_unseen(p_name text) TO service_role;


--
-- Name: FUNCTION ntc_list(p_actor text, p_kind text, p_limit integer); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.ntc_list(p_actor text, p_kind text, p_limit integer) FROM PUBLIC;
GRANT ALL ON FUNCTION public.ntc_list(p_actor text, p_kind text, p_limit integer) TO service_role;


--
-- Name: FUNCTION ntc_read(p_actor text, p_ids bigint[]); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.ntc_read(p_actor text, p_ids bigint[]) FROM PUBLIC;
GRANT ALL ON FUNCTION public.ntc_read(p_actor text, p_ids bigint[]) TO service_role;


--
-- Name: FUNCTION ntc_unread(p_name text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.ntc_unread(p_name text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.ntc_unread(p_name text) TO service_role;


--
-- Name: FUNCTION ops_apply_ticket_line(p_line uuid, p_actor text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.ops_apply_ticket_line(p_line uuid, p_actor text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.ops_apply_ticket_line(p_line uuid, p_actor text) TO service_role;


--
-- Name: FUNCTION ops_arrive(p_piece uuid, p_actor text, p_serial text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.ops_arrive(p_piece uuid, p_actor text, p_serial text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.ops_arrive(p_piece uuid, p_actor text, p_serial text) TO service_role;


--
-- Name: FUNCTION ops_arrive_piece(p_piece uuid, p_actor text, p_serial text, p_ref_id text, p_source text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.ops_arrive_piece(p_piece uuid, p_actor text, p_serial text, p_ref_id text, p_source text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.ops_arrive_piece(p_piece uuid, p_actor text, p_serial text, p_ref_id text, p_source text) TO service_role;


--
-- Name: FUNCTION ops_brand_key(p text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.ops_brand_key(p text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.ops_brand_key(p text) TO service_role;


--
-- Name: FUNCTION ops_edit_piece(p_piece uuid, p jsonb, p_actor text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.ops_edit_piece(p_piece uuid, p jsonb, p_actor text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.ops_edit_piece(p_piece uuid, p jsonb, p_actor text) TO service_role;


--
-- Name: FUNCTION ops_edit_state(p_piece uuid, p_state text, p_actor text, p_note text, p_client text, p_until date); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.ops_edit_state(p_piece uuid, p_state text, p_actor text, p_note text, p_client text, p_until date) FROM PUBLIC;
GRANT ALL ON FUNCTION public.ops_edit_state(p_piece uuid, p_state text, p_actor text, p_note text, p_client text, p_until date) TO service_role;


--
-- Name: FUNCTION ops_has_right(p_actor text, p_right text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.ops_has_right(p_actor text, p_right text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.ops_has_right(p_actor text, p_right text) TO service_role;


--
-- Name: FUNCTION ops_initial_fill(p_actor text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.ops_initial_fill(p_actor text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.ops_initial_fill(p_actor text) TO service_role;


--
-- Name: FUNCTION ops_link_crm_tickets(p_actor text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.ops_link_crm_tickets(p_actor text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.ops_link_crm_tickets(p_actor text) TO service_role;


--
-- Name: FUNCTION ops_load_tickets(p jsonb, p_actor text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.ops_load_tickets(p jsonb, p_actor text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.ops_load_tickets(p jsonb, p_actor text) TO service_role;


--
-- Name: FUNCTION ops_move_state(p_piece uuid, p_state text, p_actor text, p_note text, p_client text, p_until date, p_reason text, p_ref_kind text, p_ref_id text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.ops_move_state(p_piece uuid, p_state text, p_actor text, p_note text, p_client text, p_until date, p_reason text, p_ref_kind text, p_ref_id text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.ops_move_state(p_piece uuid, p_state text, p_actor text, p_note text, p_client text, p_until date, p_reason text, p_ref_kind text, p_ref_id text) TO service_role;


--
-- Name: FUNCTION ops_piece_events_immutable(); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.ops_piece_events_immutable() FROM PUBLIC;
GRANT ALL ON FUNCTION public.ops_piece_events_immutable() TO service_role;


--
-- Name: FUNCTION ops_resolve_review(p_review bigint, p_resolution text, p_actor text, p_note text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.ops_resolve_review(p_review bigint, p_resolution text, p_actor text, p_note text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.ops_resolve_review(p_review bigint, p_resolution text, p_actor text, p_note text) TO service_role;


--
-- Name: FUNCTION ops_sales_compare(); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.ops_sales_compare() FROM PUBLIC;
GRANT ALL ON FUNCTION public.ops_sales_compare() TO service_role;


--
-- Name: FUNCTION ops_sales_compare_detail(); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.ops_sales_compare_detail() FROM PUBLIC;
GRANT ALL ON FUNCTION public.ops_sales_compare_detail() TO service_role;


--
-- Name: FUNCTION ops_set_state(p_piece uuid, p_state text, p_actor text, p_note text, p_client text, p_until date); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.ops_set_state(p_piece uuid, p_state text, p_actor text, p_note text, p_client text, p_until date) FROM PUBLIC;
GRANT ALL ON FUNCTION public.ops_set_state(p_piece uuid, p_state text, p_actor text, p_note text, p_client text, p_until date) TO service_role;


--
-- Name: FUNCTION ops_state_by_hand(p_piece uuid); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.ops_state_by_hand(p_piece uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION public.ops_state_by_hand(p_piece uuid) TO service_role;


--
-- Name: FUNCTION ops_sync_pieces(p_run bigint); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.ops_sync_pieces(p_run bigint) FROM PUBLIC;
GRANT ALL ON FUNCTION public.ops_sync_pieces(p_run bigint) TO service_role;


--
-- Name: FUNCTION perf_brands(p_from date, p_to date, p_store smallint); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.perf_brands(p_from date, p_to date, p_store smallint) FROM PUBLIC;
GRANT ALL ON FUNCTION public.perf_brands(p_from date, p_to date, p_store smallint) TO service_role;


--
-- Name: FUNCTION perf_bridge(p_t0 numeric, p_l0 numeric, p_net0 numeric, p_lnet0 numeric, p_t1 numeric, p_l1 numeric, p_net1 numeric, p_lnet1 numeric); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.perf_bridge(p_t0 numeric, p_l0 numeric, p_net0 numeric, p_lnet0 numeric, p_t1 numeric, p_l1 numeric, p_net1 numeric, p_lnet1 numeric) FROM PUBLIC;
GRANT ALL ON FUNCTION public.perf_bridge(p_t0 numeric, p_l0 numeric, p_net0 numeric, p_lnet0 numeric, p_t1 numeric, p_l1 numeric, p_net1 numeric, p_lnet1 numeric) TO service_role;


--
-- Name: FUNCTION perf_delete_manager_card(p_card bigint, p_actor text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.perf_delete_manager_card(p_card bigint, p_actor text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.perf_delete_manager_card(p_card bigint, p_actor text) TO service_role;


--
-- Name: FUNCTION perf_earlier_sellers(p_store smallint); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.perf_earlier_sellers(p_store smallint) FROM PUBLIC;
GRANT ALL ON FUNCTION public.perf_earlier_sellers(p_store smallint) TO service_role;


--
-- Name: FUNCTION perf_fx(p_store smallint, p_month date); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.perf_fx(p_store smallint, p_month date) FROM PUBLIC;
GRANT ALL ON FUNCTION public.perf_fx(p_store smallint, p_month date) TO service_role;


--
-- Name: FUNCTION perf_incentive(p_month date, p_store smallint); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.perf_incentive(p_month date, p_store smallint) FROM PUBLIC;
GRANT ALL ON FUNCTION public.perf_incentive(p_month date, p_store smallint) TO service_role;


--
-- Name: FUNCTION perf_load_arrivals(p jsonb, p_actor text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.perf_load_arrivals(p jsonb, p_actor text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.perf_load_arrivals(p jsonb, p_actor text) TO service_role;


--
-- Name: FUNCTION perf_manager_card_json(p_card bigint, p_actor text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.perf_manager_card_json(p_card bigint, p_actor text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.perf_manager_card_json(p_card bigint, p_actor text) TO service_role;


--
-- Name: FUNCTION perf_manager_card_stored(p_card bigint, p_actor text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.perf_manager_card_stored(p_card bigint, p_actor text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.perf_manager_card_stored(p_card bigint, p_actor text) TO service_role;


--
-- Name: FUNCTION perf_manager_date(v jsonb, p_what text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.perf_manager_date(v jsonb, p_what text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.perf_manager_date(v jsonb, p_what text) TO service_role;


--
-- Name: FUNCTION perf_manager_gate(p_actor text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.perf_manager_gate(p_actor text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.perf_manager_gate(p_actor text) TO service_role;


--
-- Name: FUNCTION perf_manager_num(v jsonb, p_what text, p_decimals integer, p_max numeric); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.perf_manager_num(v jsonb, p_what text, p_decimals integer, p_max numeric) FROM PUBLIC;
GRANT ALL ON FUNCTION public.perf_manager_num(v jsonb, p_what text, p_decimals integer, p_max numeric) TO service_role;


--
-- Name: FUNCTION perf_managers(p_actor text, p_month date); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.perf_managers(p_actor text, p_month date) FROM PUBLIC;
GRANT ALL ON FUNCTION public.perf_managers(p_actor text, p_month date) TO service_role;


--
-- Name: FUNCTION perf_mark_ticket(p_ticket uuid, p jsonb, p_actor text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.perf_mark_ticket(p_ticket uuid, p jsonb, p_actor text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.perf_mark_ticket(p_ticket uuid, p jsonb, p_actor text) TO service_role;


--
-- Name: FUNCTION perf_month(p_month date, p_store smallint); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.perf_month(p_month date, p_store smallint) FROM PUBLIC;
GRANT ALL ON FUNCTION public.perf_month(p_month date, p_store smallint) TO service_role;


--
-- Name: FUNCTION perf_my(p_actor text, p_month date, p_as uuid, p_store smallint); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.perf_my(p_actor text, p_month date, p_as uuid, p_store smallint) FROM PUBLIC;
GRANT ALL ON FUNCTION public.perf_my(p_actor text, p_month date, p_as uuid, p_store smallint) TO service_role;


--
-- Name: FUNCTION perf_period(p_from date, p_to date, p_store smallint); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.perf_period(p_from date, p_to date, p_store smallint) FROM PUBLIC;
GRANT ALL ON FUNCTION public.perf_period(p_from date, p_to date, p_store smallint) TO service_role;


--
-- Name: FUNCTION perf_rule_add(p jsonb, p_actor text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.perf_rule_add(p jsonb, p_actor text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.perf_rule_add(p jsonb, p_actor text) TO service_role;


--
-- Name: FUNCTION perf_rule_remove(p_kind text, p_id bigint, p_actor text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.perf_rule_remove(p_kind text, p_id bigint, p_actor text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.perf_rule_remove(p_kind text, p_id bigint, p_actor text) TO service_role;


--
-- Name: FUNCTION perf_rules(p_actor text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.perf_rules(p_actor text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.perf_rules(p_actor text) TO service_role;


--
-- Name: FUNCTION perf_save_manager_card(p jsonb, p_actor text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.perf_save_manager_card(p jsonb, p_actor text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.perf_save_manager_card(p jsonb, p_actor text) TO service_role;


--
-- Name: FUNCTION perf_save_month(p jsonb, p_actor text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.perf_save_month(p jsonb, p_actor text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.perf_save_month(p jsonb, p_actor text) TO service_role;


--
-- Name: FUNCTION perf_save_payout(p jsonb, p_actor text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.perf_save_payout(p jsonb, p_actor text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.perf_save_payout(p jsonb, p_actor text) TO service_role;


--
-- Name: FUNCTION perf_sellers(); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.perf_sellers() FROM PUBLIC;
GRANT ALL ON FUNCTION public.perf_sellers() TO service_role;


--
-- Name: FUNCTION perf_span(p_store smallint); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.perf_span(p_store smallint) FROM PUBLIC;
GRANT ALL ON FUNCTION public.perf_span(p_store smallint) TO service_role;


--
-- Name: FUNCTION perf_tickets(p_from date, p_to date, p_store smallint); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.perf_tickets(p_from date, p_to date, p_store smallint) FROM PUBLIC;
GRANT ALL ON FUNCTION public.perf_tickets(p_from date, p_to date, p_store smallint) TO service_role;


--
-- Name: FUNCTION perf_usage(p_days integer); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.perf_usage(p_days integer) FROM PUBLIC;
GRANT ALL ON FUNCTION public.perf_usage(p_days integer) TO service_role;


--
-- Name: FUNCTION perf_year(p_year integer, p_store smallint); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.perf_year(p_year integer, p_store smallint) FROM PUBLIC;
GRANT ALL ON FUNCTION public.perf_year(p_year integer, p_store smallint) TO service_role;


--
-- Name: FUNCTION pos_can_add_client(p_actor text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.pos_can_add_client(p_actor text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.pos_can_add_client(p_actor text) TO service_role;


--
-- Name: FUNCTION pos_cancel_draft(p_draft bigint, p_actor text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.pos_cancel_draft(p_draft bigint, p_actor text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.pos_cancel_draft(p_draft bigint, p_actor text) TO service_role;


--
-- Name: FUNCTION pos_check_colibri(p_ticket uuid, p_colibri jsonb); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.pos_check_colibri(p_ticket uuid, p_colibri jsonb) FROM PUBLIC;
GRANT ALL ON FUNCTION public.pos_check_colibri(p_ticket uuid, p_colibri jsonb) TO service_role;


--
-- Name: FUNCTION pos_clear_training(p_actor text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.pos_clear_training(p_actor text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.pos_clear_training(p_actor text) TO service_role;


--
-- Name: FUNCTION pos_drafts_list(p_mode text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.pos_drafts_list(p_mode text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.pos_drafts_list(p_mode text) TO service_role;


--
-- Name: FUNCTION pos_drafts_view(p_mode text, p_with_clients boolean); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.pos_drafts_view(p_mode text, p_with_clients boolean) FROM PUBLIC;
GRANT ALL ON FUNCTION public.pos_drafts_view(p_mode text, p_with_clients boolean) TO service_role;


--
-- Name: FUNCTION pos_fmt_uzs(p numeric); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.pos_fmt_uzs(p numeric) FROM PUBLIC;
GRANT ALL ON FUNCTION public.pos_fmt_uzs(p numeric) TO service_role;


--
-- Name: FUNCTION pos_key_label(p text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.pos_key_label(p text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.pos_key_label(p text) TO service_role;


--
-- Name: FUNCTION pos_key_label_ru(p text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.pos_key_label_ru(p text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.pos_key_label_ru(p text) TO service_role;


--
-- Name: FUNCTION pos_line_net(p_price numeric, p_disc numeric, p_net numeric); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.pos_line_net(p_price numeric, p_disc numeric, p_net numeric) FROM PUBLIC;
GRANT ALL ON FUNCTION public.pos_line_net(p_price numeric, p_disc numeric, p_net numeric) TO service_role;


--
-- Name: FUNCTION pos_new_client_in(p jsonb); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.pos_new_client_in(p jsonb) FROM PUBLIC;
GRANT ALL ON FUNCTION public.pos_new_client_in(p jsonb) TO service_role;


--
-- Name: FUNCTION pos_post_sale(p jsonb, p_actor text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.pos_post_sale(p jsonb, p_actor text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.pos_post_sale(p jsonb, p_actor text) TO service_role;


--
-- Name: FUNCTION pos_receipt_text(p_ticket uuid, p_lang text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.pos_receipt_text(p_ticket uuid, p_lang text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.pos_receipt_text(p_ticket uuid, p_lang text) TO service_role;


--
-- Name: FUNCTION pos_rep_source(p_label text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.pos_rep_source(p_label text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.pos_rep_source(p_label text) TO service_role;


--
-- Name: FUNCTION pos_search_pieces(p_q text, p_mode text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.pos_search_pieces(p_q text, p_mode text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.pos_search_pieces(p_q text, p_mode text) TO service_role;


--
-- Name: FUNCTION pos_set_main_no(p_main text, p_actor text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.pos_set_main_no(p_main text, p_actor text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.pos_set_main_no(p_main text, p_actor text) TO service_role;


--
-- Name: FUNCTION pos_set_mode(p_mode text, p_actor text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.pos_set_mode(p_mode text, p_actor text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.pos_set_mode(p_mode text, p_actor text) TO service_role;


--
-- Name: FUNCTION pos_suspend(p jsonb, p_actor text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.pos_suspend(p jsonb, p_actor text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.pos_suspend(p jsonb, p_actor text) TO service_role;


--
-- Name: FUNCTION pos_ticket_by_line(p_line uuid); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.pos_ticket_by_line(p_line uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION public.pos_ticket_by_line(p_line uuid) TO service_role;


--
-- Name: FUNCTION pos_ticket_detail(p_ticket uuid); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.pos_ticket_detail(p_ticket uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION public.pos_ticket_detail(p_ticket uuid) TO service_role;


--
-- Name: FUNCTION pos_ticket_find(p jsonb, p_match_client boolean); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.pos_ticket_find(p jsonb, p_match_client boolean) FROM PUBLIC;
GRANT ALL ON FUNCTION public.pos_ticket_find(p jsonb, p_match_client boolean) TO service_role;


--
-- Name: FUNCTION pos_ticket_list(p jsonb); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.pos_ticket_list(p jsonb) FROM PUBLIC;
GRANT ALL ON FUNCTION public.pos_ticket_list(p jsonb) TO service_role;


--
-- Name: FUNCTION pos_void_ticket(p_ticket uuid, p_reason text, p_actor text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.pos_void_ticket(p_ticket uuid, p_reason text, p_actor text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.pos_void_ticket(p_ticket uuid, p_reason text, p_actor text) TO service_role;


--
-- Name: FUNCTION prune_board_ephemera(); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.prune_board_ephemera() FROM PUBLIC;
GRANT ALL ON FUNCTION public.prune_board_ephemera() TO service_role;


--
-- Name: FUNCTION reg_backfill_prices(); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.reg_backfill_prices() FROM PUBLIC;
GRANT ALL ON FUNCTION public.reg_backfill_prices() TO service_role;


--
-- Name: FUNCTION rls_auto_enable(); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.rls_auto_enable() FROM PUBLIC;
GRANT ALL ON FUNCTION public.rls_auto_enable() TO service_role;


--
-- Name: FUNCTION sec_notice(p_kind text, p_body text, p_ip text, p_person text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.sec_notice(p_kind text, p_body text, p_ip text, p_person text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.sec_notice(p_kind text, p_body text, p_ip text, p_person text) TO service_role;


--
-- Name: FUNCTION ses_check(p_token text, p_tool text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.ses_check(p_token text, p_tool text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.ses_check(p_token text, p_tool text) TO service_role;


--
-- Name: FUNCTION ses_device_of(p_marker_hash text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.ses_device_of(p_marker_hash text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.ses_device_of(p_marker_hash text) TO service_role;


--
-- Name: FUNCTION ses_gate(p_ip text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.ses_gate(p_ip text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.ses_gate(p_ip text) TO service_role;


--
-- Name: FUNCTION ses_gate(p_ip text, p_device text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.ses_gate(p_ip text, p_device text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.ses_gate(p_ip text, p_device text) TO service_role;


--
-- Name: FUNCTION ses_is_known(p_ip text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.ses_is_known(p_ip text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.ses_is_known(p_ip text) TO service_role;


--
-- Name: FUNCTION ses_outside_count(p_upto bigint); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.ses_outside_count(p_upto bigint) FROM PUBLIC;
GRANT ALL ON FUNCTION public.ses_outside_count(p_upto bigint) TO service_role;


--
-- Name: FUNCTION ses_record(p_try bigint, p_ok boolean); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.ses_record(p_try bigint, p_ok boolean) FROM PUBLIC;
GRANT ALL ON FUNCTION public.ses_record(p_try bigint, p_ok boolean) TO service_role;


--
-- Name: FUNCTION ses_seed_known(); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.ses_seed_known() FROM PUBLIC;
GRANT ALL ON FUNCTION public.ses_seed_known() TO service_role;


--
-- Name: FUNCTION ses_settle(p_try bigint, p_ok boolean, p_person text, p_label text, p_new_marker_hash text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.ses_settle(p_try bigint, p_ok boolean, p_person text, p_label text, p_new_marker_hash text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.ses_settle(p_try bigint, p_ok boolean, p_person text, p_label text, p_new_marker_hash text) TO service_role;


--
-- Name: FUNCTION ses_young_wrong_count(p_dev bigint, p_upto bigint); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.ses_young_wrong_count(p_dev bigint, p_upto bigint) FROM PUBLIC;
GRANT ALL ON FUNCTION public.ses_young_wrong_count(p_dev bigint, p_upto bigint) TO service_role;


--
-- Name: FUNCTION stk_apply_pending(); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.stk_apply_pending() FROM PUBLIC;
GRANT ALL ON FUNCTION public.stk_apply_pending() TO service_role;


--
-- Name: FUNCTION stk_apply_row_price(p_piece uuid, r jsonb, p_actor text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.stk_apply_row_price(p_piece uuid, r jsonb, p_actor text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.stk_apply_row_price(p_piece uuid, r jsonb, p_actor text) TO service_role;


--
-- Name: FUNCTION stk_arrived_sort(p_piece uuid); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.stk_arrived_sort(p_piece uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION public.stk_arrived_sort(p_piece uuid) TO service_role;


--
-- Name: FUNCTION stk_base(p jsonb); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.stk_base(p jsonb) FROM PUBLIC;
GRANT ALL ON FUNCTION public.stk_base(p jsonb) TO service_role;


--
-- Name: FUNCTION stk_brand_collection(p_bkey text, p_coll text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.stk_brand_collection(p_bkey text, p_coll text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.stk_brand_collection(p_bkey text, p_coll text) TO service_role;


--
-- Name: FUNCTION stk_cell(v text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.stk_cell(v text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.stk_cell(v text) TO service_role;


--
-- Name: FUNCTION stk_colibri_cost_columns(); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.stk_colibri_cost_columns() FROM PUBLIC;
GRANT ALL ON FUNCTION public.stk_colibri_cost_columns() TO service_role;


--
-- Name: FUNCTION stk_collection_in_catalogue(p_bkey text, p_coll text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.stk_collection_in_catalogue(p_bkey text, p_coll text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.stk_collection_in_catalogue(p_bkey text, p_coll text) TO service_role;


--
-- Name: FUNCTION stk_diff_decide(p jsonb, p_actor text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.stk_diff_decide(p jsonb, p_actor text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.stk_diff_decide(p jsonb, p_actor text) TO service_role;


--
-- Name: FUNCTION stk_diff_list(p jsonb); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.stk_diff_list(p jsonb) FROM PUBLIC;
GRANT ALL ON FUNCTION public.stk_diff_list(p jsonb) TO service_role;


--
-- Name: FUNCTION stk_edit_options(p_piece uuid, p_q text, p_model text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.stk_edit_options(p_piece uuid, p_q text, p_model text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.stk_edit_options(p_piece uuid, p_q text, p_model text) TO service_role;


--
-- Name: FUNCTION stk_export(p jsonb); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.stk_export(p jsonb) FROM PUBLIC;
GRANT ALL ON FUNCTION public.stk_export(p jsonb) TO service_role;


--
-- Name: FUNCTION stk_facet_values(p jsonb, p_col text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.stk_facet_values(p jsonb, p_col text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.stk_facet_values(p jsonb, p_col text) TO service_role;


--
-- Name: FUNCTION stk_facets(); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.stk_facets() FROM PUBLIC;
GRANT ALL ON FUNCTION public.stk_facets() TO service_role;


--
-- Name: FUNCTION stk_fill_card(p_variant text, r jsonb); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.stk_fill_card(p_variant text, r jsonb) FROM PUBLIC;
GRANT ALL ON FUNCTION public.stk_fill_card(p_variant text, r jsonb) TO service_role;


--
-- Name: FUNCTION stk_fold_word(p text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.stk_fold_word(p text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.stk_fold_word(p text) TO service_role;


--
-- Name: FUNCTION stk_id_safe(p text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.stk_id_safe(p text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.stk_id_safe(p text) TO service_role;


--
-- Name: FUNCTION stk_import(p jsonb, p_actor text, p_apply boolean); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.stk_import(p jsonb, p_actor text, p_apply boolean) FROM PUBLIC;
GRANT ALL ON FUNCTION public.stk_import(p jsonb, p_actor text, p_apply boolean) TO service_role;


--
-- Name: FUNCTION stk_import_row(p_piece uuid, r jsonb, p_file text, p_apply boolean); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.stk_import_row(p_piece uuid, r jsonb, p_file text, p_apply boolean) FROM PUBLIC;
GRANT ALL ON FUNCTION public.stk_import_row(p_piece uuid, r jsonb, p_file text, p_apply boolean) TO service_role;


--
-- Name: FUNCTION stk_load_enrichment(p jsonb, p_source text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.stk_load_enrichment(p jsonb, p_source text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.stk_load_enrichment(p jsonb, p_source text) TO service_role;


--
-- Name: FUNCTION stk_new_colour(p_model text, r jsonb, p_apply boolean); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.stk_new_colour(p_model text, r jsonb, p_apply boolean) FROM PUBLIC;
GRANT ALL ON FUNCTION public.stk_new_colour(p_model text, r jsonb, p_apply boolean) TO service_role;


--
-- Name: FUNCTION stk_new_design(p_brand text, p_article text, r jsonb, p_actor text, p_apply boolean); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.stk_new_design(p_brand text, p_article text, r jsonb, p_actor text, p_apply boolean) FROM PUBLIC;
GRANT ALL ON FUNCTION public.stk_new_design(p_brand text, p_article text, r jsonb, p_actor text, p_apply boolean) TO service_role;


--
-- Name: FUNCTION stk_order_key(p_brand text, p_article text, r jsonb); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.stk_order_key(p_brand text, p_article text, r jsonb) FROM PUBLIC;
GRANT ALL ON FUNCTION public.stk_order_key(p_brand text, p_article text, r jsonb) TO service_role;


--
-- Name: FUNCTION stk_order_key(p_brand text, p_article text, r jsonb, d jsonb); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.stk_order_key(p_brand text, p_article text, r jsonb, d jsonb) FROM PUBLIC;
GRANT ALL ON FUNCTION public.stk_order_key(p_brand text, p_article text, r jsonb, d jsonb) TO service_role;


--
-- Name: FUNCTION stk_piece_arrived(p_piece uuid); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.stk_piece_arrived(p_piece uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION public.stk_piece_arrived(p_piece uuid) TO service_role;


--
-- Name: FUNCTION stk_piece_arrived_year(p_piece uuid); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.stk_piece_arrived_year(p_piece uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION public.stk_piece_arrived_year(p_piece uuid) TO service_role;


--
-- Name: FUNCTION stk_piece_cost(p_piece uuid); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.stk_piece_cost(p_piece uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION public.stk_piece_cost(p_piece uuid) TO service_role;


--
-- Name: FUNCTION stk_piece_detail(p_piece uuid); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.stk_piece_detail(p_piece uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION public.stk_piece_detail(p_piece uuid) TO service_role;


--
-- Name: FUNCTION stk_piece_has_arrival_doc(p_piece uuid); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.stk_piece_has_arrival_doc(p_piece uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION public.stk_piece_has_arrival_doc(p_piece uuid) TO service_role;


--
-- Name: FUNCTION stk_piece_list(p jsonb); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.stk_piece_list(p jsonb) FROM PUBLIC;
GRANT ALL ON FUNCTION public.stk_piece_list(p jsonb) TO service_role;


--
-- Name: FUNCTION stk_piece_origin(p_piece uuid, p_with_cost boolean); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.stk_piece_origin(p_piece uuid, p_with_cost boolean) FROM PUBLIC;
GRANT ALL ON FUNCTION public.stk_piece_origin(p_piece uuid, p_with_cost boolean) TO service_role;


--
-- Name: FUNCTION stk_piece_photos(p_piece uuid); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.stk_piece_photos(p_piece uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION public.stk_piece_photos(p_piece uuid) TO service_role;


--
-- Name: FUNCTION stk_review_list(); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.stk_review_list() FROM PUBLIC;
GRANT ALL ON FUNCTION public.stk_review_list() TO service_role;


--
-- Name: FUNCTION stk_row_design(p_brand text, p_article text, r jsonb); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.stk_row_design(p_brand text, p_article text, r jsonb) FROM PUBLIC;
GRANT ALL ON FUNCTION public.stk_row_design(p_brand text, p_article text, r jsonb) TO service_role;


--
-- Name: FUNCTION stk_row_json(r public.stk_row); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.stk_row_json(r public.stk_row) FROM PUBLIC;
GRANT ALL ON FUNCTION public.stk_row_json(r public.stk_row) TO service_role;


--
-- Name: FUNCTION stk_row_price(r jsonb); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.stk_row_price(r jsonb) FROM PUBLIC;
GRANT ALL ON FUNCTION public.stk_row_price(r jsonb) TO service_role;


--
-- Name: FUNCTION stk_row_status(r jsonb); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.stk_row_status(r jsonb) FROM PUBLIC;
GRANT ALL ON FUNCTION public.stk_row_status(r jsonb) TO service_role;


--
-- Name: FUNCTION stk_rows(p jsonb, p_skip text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.stk_rows(p jsonb, p_skip text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.stk_rows(p jsonb, p_skip text) TO service_role;


--
-- Name: FUNCTION stk_same_reference(p_piece uuid, p_brand text, p_article text, r jsonb); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.stk_same_reference(p_piece uuid, p_brand text, p_article text, r jsonb) FROM PUBLIC;
GRANT ALL ON FUNCTION public.stk_same_reference(p_piece uuid, p_brand text, p_article text, r jsonb) TO service_role;


--
-- Name: FUNCTION stk_sort_num(p_col text, p_state text, p_price numeric, p_since timestamp with time zone); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.stk_sort_num(p_col text, p_state text, p_price numeric, p_since timestamp with time zone) FROM PUBLIC;
GRANT ALL ON FUNCTION public.stk_sort_num(p_col text, p_state text, p_price numeric, p_since timestamp with time zone) TO service_role;


--
-- Name: FUNCTION stk_sort_text(p_col text, p_serial text, p_brand text, p_article text, p_store text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.stk_sort_text(p_col text, p_serial text, p_brand text, p_article text, p_store text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.stk_sort_text(p_col text, p_serial text, p_brand text, p_article text, p_store text) TO service_role;


--
-- Name: FUNCTION stk_train_cancel(p_piece uuid, p_actor text, p_note text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.stk_train_cancel(p_piece uuid, p_actor text, p_note text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.stk_train_cancel(p_piece uuid, p_actor text, p_note text) TO service_role;


--
-- Name: FUNCTION stk_train_facet_values(p jsonb, p_col text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.stk_train_facet_values(p jsonb, p_col text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.stk_train_facet_values(p jsonb, p_col text) TO service_role;


--
-- Name: FUNCTION stk_train_facets(); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.stk_train_facets() FROM PUBLIC;
GRANT ALL ON FUNCTION public.stk_train_facets() TO service_role;


--
-- Name: FUNCTION stk_train_list(p jsonb); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.stk_train_list(p jsonb) FROM PUBLIC;
GRANT ALL ON FUNCTION public.stk_train_list(p jsonb) TO service_role;


--
-- Name: FUNCTION stk_train_piece(p_piece uuid); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.stk_train_piece(p_piece uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION public.stk_train_piece(p_piece uuid) TO service_role;


--
-- Name: FUNCTION stk_train_receive(p_piece uuid, p_actor text, p_note text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.stk_train_receive(p_piece uuid, p_actor text, p_note text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.stk_train_receive(p_piece uuid, p_actor text, p_note text) TO service_role;


--
-- Name: FUNCTION stk_train_reset(p_actor text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.stk_train_reset(p_actor text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.stk_train_reset(p_actor text) TO service_role;


--
-- Name: FUNCTION stk_train_rows(p jsonb, p_skip text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.stk_train_rows(p jsonb, p_skip text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.stk_train_rows(p jsonb, p_skip text) TO service_role;


--
-- Name: FUNCTION stk_train_seed(); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.stk_train_seed() FROM PUBLIC;
GRANT ALL ON FUNCTION public.stk_train_seed() TO service_role;


--
-- Name: FUNCTION stk_train_send(p_piece uuid, p_to_store text, p_actor text, p_note text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.stk_train_send(p_piece uuid, p_to_store text, p_actor text, p_note text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.stk_train_send(p_piece uuid, p_to_store text, p_actor text, p_note text) TO service_role;


--
-- Name: FUNCTION stk_train_set_state(p_piece uuid, p_state text, p_actor text, p_note text, p_client text, p_until date); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.stk_train_set_state(p_piece uuid, p_state text, p_actor text, p_note text, p_client text, p_until date) FROM PUBLIC;
GRANT ALL ON FUNCTION public.stk_train_set_state(p_piece uuid, p_state text, p_actor text, p_note text, p_client text, p_until date) TO service_role;


--
-- Name: FUNCTION tool_id(p_label text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.tool_id(p_label text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.tool_id(p_label text) TO service_role;


--
-- Name: FUNCTION touch_updated_at(); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.touch_updated_at() FROM PUBLIC;
GRANT ALL ON FUNCTION public.touch_updated_at() TO service_role;


--
-- Name: FUNCTION tsk_archive(p_user text, p_task_id uuid, p_on boolean); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.tsk_archive(p_user text, p_task_id uuid, p_on boolean) FROM PUBLIC;
GRANT ALL ON FUNCTION public.tsk_archive(p_user text, p_task_id uuid, p_on boolean) TO service_role;


--
-- Name: FUNCTION tsk_archived(p_user text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.tsk_archived(p_user text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.tsk_archived(p_user text) TO service_role;


--
-- Name: FUNCTION tsk_can_see(p_me jsonb, p_ribbon text, p_sensitive boolean); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.tsk_can_see(p_me jsonb, p_ribbon text, p_sensitive boolean) FROM PUBLIC;
GRANT ALL ON FUNCTION public.tsk_can_see(p_me jsonb, p_ribbon text, p_sensitive boolean) TO service_role;


--
-- Name: FUNCTION tsk_carry_over(p_actor text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.tsk_carry_over(p_actor text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.tsk_carry_over(p_actor text) TO service_role;


--
-- Name: FUNCTION tsk_client_search(p_user text, p_q text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.tsk_client_search(p_user text, p_q text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.tsk_client_search(p_user text, p_q text) TO service_role;


--
-- Name: FUNCTION tsk_comment(p_user text, p_task_id uuid, p_body text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.tsk_comment(p_user text, p_task_id uuid, p_body text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.tsk_comment(p_user text, p_task_id uuid, p_body text) TO service_role;


--
-- Name: FUNCTION tsk_me(p_user text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.tsk_me(p_user text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.tsk_me(p_user text) TO service_role;


--
-- Name: FUNCTION tsk_save(p_user text, p_task jsonb); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.tsk_save(p_user text, p_task jsonb) FROM PUBLIC;
GRANT ALL ON FUNCTION public.tsk_save(p_user text, p_task jsonb) TO service_role;


--
-- Name: FUNCTION tsk_snapshot(p_user text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.tsk_snapshot(p_user text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.tsk_snapshot(p_user text) TO service_role;


--
-- Name: FUNCTION tsk_task(p_user text, p_task_id uuid); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.tsk_task(p_user text, p_task_id uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION public.tsk_task(p_user text, p_task_id uuid) TO service_role;


--
-- Name: FUNCTION tsk_task_json(p_task_id uuid, p_me jsonb); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.tsk_task_json(p_task_id uuid, p_me jsonb) FROM PUBLIC;
GRANT ALL ON FUNCTION public.tsk_task_json(p_task_id uuid, p_me jsonb) TO service_role;


--
-- Name: FUNCTION tsk_tick(p_user text, p_item_id bigint, p_done boolean); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.tsk_tick(p_user text, p_item_id bigint, p_done boolean) FROM PUBLIC;
GRANT ALL ON FUNCTION public.tsk_tick(p_user text, p_item_id bigint, p_done boolean) TO service_role;


--
-- Name: FUNCTION usage_log_session(); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.usage_log_session() FROM PUBLIC;
GRANT ALL ON FUNCTION public.usage_log_session() TO service_role;


--
-- Name: FUNCTION usage_report(p_days integer); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.usage_report(p_days integer) FROM PUBLIC;
GRANT ALL ON FUNCTION public.usage_report(p_days integer) TO service_role;


--
-- Name: TABLE editor_sessions; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.editor_sessions TO service_role;


--
-- Name: FUNCTION usage_tool_of(s public.editor_sessions); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.usage_tool_of(s public.editor_sessions) FROM PUBLIC;
GRANT ALL ON FUNCTION public.usage_tool_of(s public.editor_sessions) TO service_role;


--
-- Name: TABLE acc_log; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.acc_log TO service_role;


--
-- Name: SEQUENCE acc_log_log_id_seq; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON SEQUENCE public.acc_log_log_id_seq TO service_role;


--
-- Name: TABLE app_news; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.app_news TO service_role;


--
-- Name: SEQUENCE app_news_id_seq; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON SEQUENCE public.app_news_id_seq TO service_role;


--
-- Name: TABLE app_news_seen; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.app_news_seen TO service_role;


--
-- Name: TABLE app_tools; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.app_tools TO service_role;


--
-- Name: TABLE auth_attempts; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.auth_attempts TO service_role;


--
-- Name: SEQUENCE auth_attempts_id_seq; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON SEQUENCE public.auth_attempts_id_seq TO service_role;


--
-- Name: TABLE board_users; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.board_users TO service_role;


--
-- Name: TABLE cat_article_alias; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.cat_article_alias TO service_role;


--
-- Name: TABLE cat_attributes; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.cat_attributes TO service_role;


--
-- Name: TABLE cat_expected_keys; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.cat_expected_keys TO service_role;


--
-- Name: TABLE cat_facet_revision; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.cat_facet_revision TO service_role;


--
-- Name: TABLE cat_filter_candidates_v2; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.cat_filter_candidates_v2 TO service_role;


--
-- Name: TABLE cat_filter_options_v2; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.cat_filter_options_v2 TO service_role;


--
-- Name: TABLE cat_import_runs; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.cat_import_runs TO service_role;


--
-- Name: SEQUENCE cat_import_runs_id_seq; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON SEQUENCE public.cat_import_runs_id_seq TO service_role;


--
-- Name: TABLE cat_import_tokens; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.cat_import_tokens TO service_role;


--
-- Name: TABLE cat_incoming; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.cat_incoming TO service_role;


--
-- Name: TABLE cat_links; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.cat_links TO service_role;


--
-- Name: TABLE ops_pieces; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.ops_pieces TO service_role;


--
-- Name: TABLE cat_live_incoming; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.cat_live_incoming TO service_role;


--
-- Name: TABLE cat_live_pieces; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.cat_live_pieces TO service_role;


--
-- Name: TABLE cat_models; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.cat_models TO service_role;


--
-- Name: TABLE cat_overlay; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.cat_overlay TO service_role;


--
-- Name: TABLE cat_photos; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.cat_photos TO service_role;


--
-- Name: SEQUENCE cat_photos_id_seq; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON SEQUENCE public.cat_photos_id_seq TO service_role;


--
-- Name: TABLE cat_photos_removed; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.cat_photos_removed TO service_role;


--
-- Name: TABLE cat_piece_sizes; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.cat_piece_sizes TO service_role;


--
-- Name: TABLE cat_pieces; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.cat_pieces TO service_role;


--
-- Name: SEQUENCE cat_pieces_id_seq; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON SEQUENCE public.cat_pieces_id_seq TO service_role;


--
-- Name: TABLE cat_reports; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.cat_reports TO service_role;


--
-- Name: SEQUENCE cat_reports_id_seq; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON SEQUENCE public.cat_reports_id_seq TO service_role;


--
-- Name: TABLE cat_size_coded_brands; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.cat_size_coded_brands TO service_role;


--
-- Name: TABLE cat_size_options; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.cat_size_options TO service_role;


--
-- Name: TABLE cat_text_ru; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.cat_text_ru TO service_role;


--
-- Name: TABLE cat_variant_facets; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.cat_variant_facets TO service_role;


--
-- Name: TABLE cat_variants; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.cat_variants TO service_role;


--
-- Name: SEQUENCE crm_client_dld_seq; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON SEQUENCE public.crm_client_dld_seq TO service_role;


--
-- Name: TABLE crm_client_now; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.crm_client_now TO service_role;


--
-- Name: SEQUENCE crm_client_prs_seq; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON SEQUENCE public.crm_client_prs_seq TO service_role;


--
-- Name: TABLE crm_transactions; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.crm_transactions TO service_role;


--
-- Name: SEQUENCE crm_transactions_id_seq; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON SEQUENCE public.crm_transactions_id_seq TO service_role;


--
-- Name: TABLE ops_ticket_lines; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.ops_ticket_lines TO service_role;


--
-- Name: TABLE ops_tickets; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.ops_tickets TO service_role;


--
-- Name: TABLE crm_sale_facts; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.crm_sale_facts TO service_role;


--
-- Name: TABLE crm_client_totals_next; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.crm_client_totals_next TO service_role;


--
-- Name: TABLE crm_contacts; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.crm_contacts TO service_role;


--
-- Name: SEQUENCE crm_contacts_id_seq; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON SEQUENCE public.crm_contacts_id_seq TO service_role;


--
-- Name: TABLE crm_events; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.crm_events TO service_role;


--
-- Name: SEQUENCE crm_events_id_seq; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON SEQUENCE public.crm_events_id_seq TO service_role;


--
-- Name: TABLE crm_export_log; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.crm_export_log TO service_role;


--
-- Name: SEQUENCE crm_export_log_id_seq; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON SEQUENCE public.crm_export_log_id_seq TO service_role;


--
-- Name: TABLE crm_health_snapshots; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.crm_health_snapshots TO service_role;


--
-- Name: TABLE crm_import_batches; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.crm_import_batches TO service_role;


--
-- Name: SEQUENCE crm_import_batches_id_seq; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON SEQUENCE public.crm_import_batches_id_seq TO service_role;


--
-- Name: TABLE crm_import_buyers; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.crm_import_buyers TO service_role;


--
-- Name: TABLE crm_import_cards; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.crm_import_cards TO service_role;


--
-- Name: TABLE crm_import_changes; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.crm_import_changes TO service_role;


--
-- Name: SEQUENCE crm_import_changes_id_seq; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON SEQUENCE public.crm_import_changes_id_seq TO service_role;


--
-- Name: TABLE crm_import_lines; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.crm_import_lines TO service_role;


--
-- Name: TABLE crm_import_sales; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.crm_import_sales TO service_role;


--
-- Name: TABLE crm_import_tokens; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.crm_import_tokens TO service_role;


--
-- Name: TABLE crm_important_dates; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.crm_important_dates TO service_role;


--
-- Name: SEQUENCE crm_important_dates_id_seq; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON SEQUENCE public.crm_important_dates_id_seq TO service_role;


--
-- Name: TABLE crm_lines_next; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.crm_lines_next TO service_role;


--
-- Name: TABLE crm_lines; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.crm_lines TO service_role;


--
-- Name: TABLE crm_lines_copy; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.crm_lines_copy TO service_role;


--
-- Name: TABLE crm_merge_log; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.crm_merge_log TO service_role;


--
-- Name: SEQUENCE crm_merge_log_id_seq; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON SEQUENCE public.crm_merge_log_id_seq TO service_role;


--
-- Name: TABLE crm_missed_demand; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.crm_missed_demand TO service_role;


--
-- Name: SEQUENCE crm_missed_demand_id_seq; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON SEQUENCE public.crm_missed_demand_id_seq TO service_role;


--
-- Name: TABLE crm_owner_cleanup_20261112; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.crm_owner_cleanup_20261112 TO service_role;


--
-- Name: TABLE crm_personal; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.crm_personal TO service_role;


--
-- Name: TABLE crm_sales_reps; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.crm_sales_reps TO service_role;


--
-- Name: TABLE crm_queue; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.crm_queue TO service_role;


--
-- Name: TABLE crm_recompute_runs; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.crm_recompute_runs TO service_role;


--
-- Name: SEQUENCE crm_recompute_runs_id_seq; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON SEQUENCE public.crm_recompute_runs_id_seq TO service_role;


--
-- Name: TABLE crm_rep_aliases; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.crm_rep_aliases TO service_role;


--
-- Name: SEQUENCE crm_sales_reps_id_seq; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON SEQUENCE public.crm_sales_reps_id_seq TO service_role;


--
-- Name: TABLE crm_telegram_chats; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.crm_telegram_chats TO service_role;


--
-- Name: SEQUENCE crm_telegram_chats_id_seq; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON SEQUENCE public.crm_telegram_chats_id_seq TO service_role;


--
-- Name: TABLE crm_value_mappings; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.crm_value_mappings TO service_role;


--
-- Name: SEQUENCE crm_value_mappings_id_seq; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON SEQUENCE public.crm_value_mappings_id_seq TO service_role;


--
-- Name: TABLE email_cache; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.email_cache TO service_role;


--
-- Name: TABLE ops_colibri_diffs; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.ops_colibri_diffs TO service_role;


--
-- Name: SEQUENCE ops_colibri_diffs_diff_id_seq; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON SEQUENCE public.ops_colibri_diffs_diff_id_seq TO service_role;


--
-- Name: TABLE ops_link_runs; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.ops_link_runs TO service_role;


--
-- Name: SEQUENCE ops_link_runs_run_id_seq; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON SEQUENCE public.ops_link_runs_run_id_seq TO service_role;


--
-- Name: TABLE ops_piece_changes; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.ops_piece_changes TO service_role;


--
-- Name: SEQUENCE ops_piece_changes_change_id_seq; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON SEQUENCE public.ops_piece_changes_change_id_seq TO service_role;


--
-- Name: TABLE ops_piece_codes; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.ops_piece_codes TO service_role;


--
-- Name: SEQUENCE ops_piece_codes_code_id_seq; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON SEQUENCE public.ops_piece_codes_code_id_seq TO service_role;


--
-- Name: TABLE ops_piece_colibri; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.ops_piece_colibri TO service_role;


--
-- Name: TABLE ops_piece_costs; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.ops_piece_costs TO service_role;


--
-- Name: TABLE ops_piece_events; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.ops_piece_events TO service_role;


--
-- Name: SEQUENCE ops_piece_events_event_id_seq; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON SEQUENCE public.ops_piece_events_event_id_seq TO service_role;


--
-- Name: TABLE ops_piece_extra; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.ops_piece_extra TO service_role;


--
-- Name: TABLE ops_receipts; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.ops_receipts TO service_role;


--
-- Name: SEQUENCE ops_receipts_receipt_id_seq; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON SEQUENCE public.ops_receipts_receipt_id_seq TO service_role;


--
-- Name: TABLE ops_review; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.ops_review TO service_role;


--
-- Name: SEQUENCE ops_review_review_id_seq; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON SEQUENCE public.ops_review_review_id_seq TO service_role;


--
-- Name: TABLE ops_sale_lines; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.ops_sale_lines TO service_role;


--
-- Name: TABLE ops_stores; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.ops_stores TO service_role;


--
-- Name: SEQUENCE ops_temp_serial_seq; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON SEQUENCE public.ops_temp_serial_seq TO service_role;


--
-- Name: TABLE ops_ticket_payments; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.ops_ticket_payments TO service_role;


--
-- Name: TABLE ops_ticket_monthly; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.ops_ticket_monthly TO service_role;


--
-- Name: SEQUENCE ops_ticket_payments_payment_id_seq; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON SEQUENCE public.ops_ticket_payments_payment_id_seq TO service_role;


--
-- Name: TABLE ops_upload_pending; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.ops_upload_pending TO service_role;


--
-- Name: TABLE perf_arrivals; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.perf_arrivals TO service_role;


--
-- Name: TABLE perf_basis_rules; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.perf_basis_rules TO service_role;


--
-- Name: SEQUENCE perf_basis_rules_rule_id_seq; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON SEQUENCE public.perf_basis_rules_rule_id_seq TO service_role;


--
-- Name: TABLE perf_input_log; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.perf_input_log TO service_role;


--
-- Name: SEQUENCE perf_input_log_log_id_seq; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON SEQUENCE public.perf_input_log_log_id_seq TO service_role;


--
-- Name: TABLE perf_manager_cards; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.perf_manager_cards TO service_role;


--
-- Name: SEQUENCE perf_manager_cards_card_id_seq; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON SEQUENCE public.perf_manager_cards_card_id_seq TO service_role;


--
-- Name: TABLE perf_manager_lines; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.perf_manager_lines TO service_role;


--
-- Name: TABLE perf_months; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.perf_months TO service_role;


--
-- Name: TABLE perf_schemes; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.perf_schemes TO service_role;


--
-- Name: SEQUENCE perf_schemes_scheme_id_seq; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON SEQUENCE public.perf_schemes_scheme_id_seq TO service_role;


--
-- Name: TABLE perf_seller_months; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.perf_seller_months TO service_role;


--
-- Name: TABLE perf_seller_rules; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.perf_seller_rules TO service_role;


--
-- Name: SEQUENCE perf_seller_rules_rule_id_seq; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON SEQUENCE public.perf_seller_rules_rule_id_seq TO service_role;


--
-- Name: TABLE perf_ticket_marks; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.perf_ticket_marks TO service_role;


--
-- Name: TABLE pillars; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.pillars TO service_role;


--
-- Name: TABLE pos_draft_lines; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.pos_draft_lines TO service_role;


--
-- Name: TABLE pos_drafts; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.pos_drafts TO service_role;


--
-- Name: SEQUENCE pos_drafts_draft_id_seq; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON SEQUENCE public.pos_drafts_draft_id_seq TO service_role;


--
-- Name: TABLE pos_settings; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.pos_settings TO service_role;


--
-- Name: TABLE pos_settings_log; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.pos_settings_log TO service_role;


--
-- Name: SEQUENCE pos_settings_log_id_seq; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON SEQUENCE public.pos_settings_log_id_seq TO service_role;


--
-- Name: SEQUENCE pos_ticket_no_seq; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON SEQUENCE public.pos_ticket_no_seq TO service_role;


--
-- Name: SEQUENCE pos_training_no_seq; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON SEQUENCE public.pos_training_no_seq TO service_role;


--
-- Name: TABLE scoreboard; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.scoreboard TO service_role;


--
-- Name: TABLE sec_notices; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.sec_notices TO service_role;


--
-- Name: SEQUENCE sec_notices_id_seq; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON SEQUENCE public.sec_notices_id_seq TO service_role;


--
-- Name: TABLE ses_device_people; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.ses_device_people TO service_role;


--
-- Name: TABLE ses_devices; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.ses_devices TO service_role;


--
-- Name: SEQUENCE ses_devices_id_seq; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON SEQUENCE public.ses_devices_id_seq TO service_role;


--
-- Name: TABLE ses_known_addresses; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.ses_known_addresses TO service_role;


--
-- Name: TABLE ses_settings; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.ses_settings TO service_role;


--
-- Name: TABLE stk_train_events; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.stk_train_events TO service_role;


--
-- Name: SEQUENCE stk_train_events_event_id_seq; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON SEQUENCE public.stk_train_events_event_id_seq TO service_role;


--
-- Name: TABLE stk_train_pieces; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.stk_train_pieces TO service_role;


--
-- Name: TABLE stk_train_stores; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.stk_train_stores TO service_role;


--
-- Name: TABLE suggestions; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.suggestions TO service_role;


--
-- Name: TABLE topic_updates; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.topic_updates TO service_role;


--
-- Name: TABLE topics; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.topics TO service_role;


--
-- Name: TABLE tsk_checklist; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.tsk_checklist TO service_role;


--
-- Name: SEQUENCE tsk_checklist_item_id_seq; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON SEQUENCE public.tsk_checklist_item_id_seq TO service_role;


--
-- Name: TABLE tsk_comments; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.tsk_comments TO service_role;


--
-- Name: SEQUENCE tsk_comments_comment_id_seq; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON SEQUENCE public.tsk_comments_comment_id_seq TO service_role;


--
-- Name: TABLE tsk_log; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.tsk_log TO service_role;


--
-- Name: SEQUENCE tsk_log_log_id_seq; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON SEQUENCE public.tsk_log_log_id_seq TO service_role;


--
-- Name: TABLE tsk_scopes; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.tsk_scopes TO service_role;


--
-- Name: TABLE tsk_task_clients; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.tsk_task_clients TO service_role;


--
-- Name: TABLE tsk_tasks; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.tsk_tasks TO service_role;


--
-- Name: TABLE usage_logins; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.usage_logins TO service_role;


--
-- Name: SEQUENCE usage_logins_id_seq; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON SEQUENCE public.usage_logins_id_seq TO service_role;


--
-- Name: TABLE weeks; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.weeks TO service_role;


--
-- Name: TABLE write_log; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.write_log TO service_role;


--
-- Name: SEQUENCE write_log_id_seq; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON SEQUENCE public.write_log_id_seq TO service_role;


--
-- Name: DEFAULT PRIVILEGES FOR SEQUENCES; Type: DEFAULT ACL; Schema: public; Owner: -
--

ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public GRANT ALL ON SEQUENCES TO service_role;


--
-- Name: DEFAULT PRIVILEGES FOR FUNCTIONS; Type: DEFAULT ACL; Schema: public; Owner: -
--

ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public GRANT ALL ON FUNCTIONS TO service_role;


--
-- Name: DEFAULT PRIVILEGES FOR TABLES; Type: DEFAULT ACL; Schema: public; Owner: -
--

ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public GRANT ALL ON TABLES TO service_role;


--
-- Name: DEFAULT PRIVILEGES FOR FUNCTIONS; Type: DEFAULT ACL; Schema: -; Owner: -
--

ALTER DEFAULT PRIVILEGES FOR ROLE postgres REVOKE ALL ON FUNCTIONS FROM PUBLIC;


--
-- PostgreSQL database dump complete
--



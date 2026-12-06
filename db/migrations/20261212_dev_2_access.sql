-- Access tool: the list of remembered devices, the security notices, and the "Edit Performance" right.
-- Every function the tool calls starts with acc_me(p_actor), so only an active person who may manage access gets in;
-- the one exception is ntc_unread, which the home service asks for everyone and which answers 0 for all but managers.
-- Nothing here ever returns a device fingerprint (marker_hash).

-- ---------------------------------------------------------------- the right to edit Performance
-- The first-time grant: an active person who manages access and already sees Performance may also edit it. View is
-- never granted here, so the pair "edit without view" is never stored. Called once, when the column is first added.
create or replace function public.acc_backfill_edit_performance() returns int
language plpgsql security definer set search_path = public, pg_temp as $$
declare n int;
begin
  update board_users set can_edit_performance = true where active and can_manage_access and can_view_performance;
  get diagnostics n = row_count;
  return n;
end $$;
revoke execute on function public.acc_backfill_edit_performance() from public, anon, authenticated;

-- Only when the column is first added: running this file again must not give back a right that was switched off later.
do $do$
begin
  if not exists (select 1 from information_schema.columns
                  where table_schema = 'public' and table_name = 'board_users' and column_name = 'can_edit_performance') then
    alter table public.board_users add column can_edit_performance boolean not null default false;
    perform public.acc_backfill_edit_performance();
  end if;
  -- No path (a direct update, rights copied from another person) may store edit without view.
  if not exists (select 1 from pg_constraint where conname = 'board_users_edit_perf_needs_view' and conrelid = 'public.board_users'::regclass) then
    alter table public.board_users add constraint board_users_edit_perf_needs_view
      check (not can_edit_performance or can_view_performance);
  end if;
end $do$;
comment on column public.board_users.can_edit_performance is 'Performance: may edit. Needs can_view_performance (a table check and the Access tool keep the two in step).';

-- The switches the tool manages, in the order the matrix shows them. "Refund a sale" is gone from the list (the refund
-- is not built; the column and its values stay); "Edit Performance" follows "View Performance".
create or replace function public.acc_right_keys() returns text[]
language sql immutable set search_path = public, pg_temp as $$
  select array[
    'can_view_crm', 'can_edit_crm', 'can_view_all_cockpits', 'can_export_crm', 'can_import_crm',
    'can_view_catalogue', 'can_manage_catalogue',
    'can_view_sales', 'can_post_sales', 'can_void_sales', 'can_manage_till',
    'can_view_stock', 'can_manage_stock', 'can_edit_stock', 'can_view_cost',
    'can_view_performance', 'can_edit_performance',
    'can_use_floor_tasks', 'can_use_backoffice_tasks', 'can_manage_tasks', 'can_view_sensitive', 'can_view_email_suggestions',
    'can_manage_access', 'can_view_logins', 'can_view_board']
$$;
revoke execute on function public.acc_right_keys() from public, anon, authenticated;

-- Whole body, replacing the one from acc_1 as patched by fol_2. Carried over unchanged:
--   * the caller must be an active manager (acc_me);
--   * only a listed right may be switched ("That is not a right this tool manages.");
--   * an unknown person is refused ("That person was not found.");
--   * nobody removes their own can_manage_access;
--   * "Edit stock records" cannot be switched on without "Manage stock", and switching "Manage stock" off switches it off;
--   * a change is written to acc_log only when the value really changes (cascades are logged too);
--   * the answer is the person as acc_person_json shows them.
-- Added: "Edit Performance" needs "View Performance" and goes off with it; "Refund a sale" is refused.
create or replace function public.acc_set_right(p_actor text, p_person uuid, p_right text, p_on boolean) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare me jsonb := acc_me(p_actor); u board_users%rowtype; was boolean; v_on boolean := coalesce(p_on, false);
begin
  if p_right = 'can_refund_sales' then raise exception 'That right is not in use.'; end if;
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
  if p_right = 'can_edit_performance' and v_on and not u.can_view_performance then
    raise exception 'Give the right to see Performance first.';
  end if;
  -- "Edit Performance" needs "View Performance": switching the latter off switches the former off first (the table check
  -- forbids the pair for even a moment), logged too
  if p_right = 'can_view_performance' and not v_on and u.can_edit_performance then
    update board_users set can_edit_performance = false where id = p_person;
    insert into acc_log(actor, person_id, person, action, field, old_value, new_value) values (p_actor, u.id, u.name, 'right', 'can_edit_performance', 'true', 'false');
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

-- Whole body, as before: it lists whatever acc_right_keys() holds, so it now shows can_edit_performance (for the list and
-- for each person) and no longer can_refund_sales. Carried over: me, rights, people (active first), history (last 200).
create or replace function public.acc_snapshot(p_actor text) returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare me jsonb := acc_me(p_actor);
begin
  return jsonb_build_object('me', me, 'rights', to_jsonb(acc_right_keys()),
    'people', coalesce((select jsonb_agg(acc_person_json(u.id) order by u.active desc, u.created_at, u.name) from board_users u), '[]'),
    'history', coalesce((select jsonb_agg(to_jsonb(h) order by h.at desc, h.log_id desc) from (
        select log_id, at, actor, person_id, person, action, field, old_value, new_value from acc_log order by at desc, log_id desc limit 200) h), '[]'));
end $$;
revoke execute on function public.acc_snapshot(text) from public, anon, authenticated;

-- ---------------------------------------------------------------- devices
-- The devices that are actually remembered, by the same rule as ses_device_of: not forgotten, used in the last 90 days,
-- created by nobody in particular or by a person who is still active. Newest use first.
-- people: the names that signed in on it, latest first; created_by: the person who first signed in on it. No fingerprint.
create or replace function public.dev_list(p_actor text) returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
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
revoke execute on function public.dev_list(text) from public, anon, authenticated;

-- A name for a device: any run of white space (tabs and line breaks too) becomes one space, trimmed, at most 40
-- characters, trimmed again after the cut; empty or null clears it. A name never carries a line break into a notice.
create or replace function public.dev_rename(p_actor text, p_id bigint, p_name text) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare me jsonb := acc_me(p_actor);
begin
  update ses_devices set name = nullif(btrim(left(btrim(regexp_replace(coalesce(p_name, ''), '\s+', ' ', 'g')), 40)), '')
   where id = p_id and forgotten_at is null and last_used_at > now() - interval '90 days'
     and (created_by is null or exists (select 1 from board_users u where u.name = created_by and u.active));
  if not found then raise exception 'That device is not on the list.'; end if;
end $$;
revoke execute on function public.dev_rename(text, bigint, text) from public, anon, authenticated;

-- Forget a device: it is treated as no device from now on (ses_device_of), and a notice says who did it.
create or replace function public.dev_forget(p_actor text, p_id bigint) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare me jsonb := acc_me(p_actor); v_what text;
begin
  update ses_devices set forgotten_at = now()
   where id = p_id and forgotten_at is null and last_used_at > now() - interval '90 days'
     and (created_by is null or exists (select 1 from board_users u where u.name = created_by and u.active))
   returning coalesce(name, label, 'unnamed') into v_what;
  if not found then raise exception 'That device is not on the list.'; end if;
  perform sec_notice('device_forgotten', 'Device forgotten: ' || v_what || '.', null, me->>'name');
end $$;
revoke execute on function public.dev_forget(text, bigint) from public, anon, authenticated;

-- ---------------------------------------------------------------- notices
-- The home service asks ntc_unread for every signed-in person on every page load, so it must stay cheap: a small
-- partial index holds only the unread rows.
create index if not exists sec_notices_unread_idx on public.sec_notices (id) where read_at is null;

-- Newest first. unread is the count of all unread notices, whatever the kind filter. p_limit is cut to 1..200 (null: 50).
create or replace function public.ntc_list(p_actor text, p_kind text default null, p_limit int default 50) returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare me jsonb := acc_me(p_actor); lim int := least(greatest(coalesce(p_limit, 50), 1), 200);
begin
  return jsonb_build_object(
    'unread', (select count(*) from sec_notices where read_at is null),
    'rows', coalesce((select jsonb_agg(jsonb_build_object('id', x.id, 'created_at', x.created_at, 'kind', x.kind, 'body', x.body,
                        'ip', x.ip, 'person', x.person, 'read', x.read_at is not null) order by x.created_at desc, x.id desc)
                      from (select * from sec_notices where p_kind is null or kind = p_kind
                             order by created_at desc, id desc limit lim) x), '[]'::jsonb));
end $$;
revoke execute on function public.ntc_list(text, text, int) from public, anon, authenticated;

-- Marks those notices read (null: every unread one) → how many changed.
create or replace function public.ntc_read(p_actor text, p_ids bigint[]) returns int
language plpgsql security definer set search_path = public, pg_temp as $$
declare me jsonb := acc_me(p_actor); n int;
begin
  update sec_notices set read_at = now() where read_at is null and (p_ids is null or id = any (p_ids));
  get diagnostics n = row_count;
  return n;
end $$;
revoke execute on function public.ntc_read(text, bigint[]) from public, anon, authenticated;

-- Unread count for the home page: the number for an active person who may manage access, 0 for anyone else (unknown,
-- null, switched off). Never raises.
create or replace function public.ntc_unread(p_name text) returns int
language sql stable security definer set search_path = public, pg_temp as $$
  select case when exists (select 1 from board_users u where u.name = p_name and u.active and u.can_manage_access)
              then (select count(*)::int from sec_notices where read_at is null) else 0 end;
$$;
revoke execute on function public.ntc_unread(text) from public, anon, authenticated;

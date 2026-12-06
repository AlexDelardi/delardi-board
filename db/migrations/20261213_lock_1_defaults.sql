-- Wait at most 5 seconds for a lock (applied as one transaction): if it fails on a lock, nothing is changed; run it again.
set local lock_timeout = '5s';

-- The lock: the outside roles (anon, authenticated, and PUBLIC, which every role belongs to) start with nothing.
-- Every tool reaches the database through the service role from its own edge function, so no table, sequence or
-- function in public needs to be open to them. Until now each new object was opened by default (Supabase's default
-- privileges) and every migration had to close it again by hand; this file makes "closed" the default, closes what is
-- still open today, and stops with an error (nothing changed) if anything this role owns is still open at the end.
--
-- What it changes, and only this:
--   1. lock_open_objects(): one read-only list of what is open to the outside roles (functions, tables/views,
--      sequences in public, and default-privilege rows anywhere). The check in db/README.md, the test and the end of
--      this file all use it, so they cannot disagree about what "open" means.
--   2. The default privileges of the role running this file (only that role: another role's defaults are its own):
--      nothing on new tables, sequences or functions for anon or authenticated, in schema public and globally; and no
--      execute on new functions for PUBLIC. The PUBLIC one must be the global form ("for role X", no schema):
--      Postgres's built-in default gives execute on every new function to PUBLIC, and a schema-level default can only
--      add to that, never take it away.
--   3. Existing functions, tables, views and sequences in public that are still open to the outside roles: closed.
--   4. The end check: anything owned by this role still open, or a default of this role still granting to the outside
--      roles, is an error and the whole file rolls back. Objects owned by another role that this role may not change
--      are named in a warning instead (their owner must close them).
-- Nothing is revoked from service_role or postgres. Safe to run twice: revoking what is not there changes nothing.

-- 1. What is open to anon, authenticated or PUBLIC. kind: function | relation | sequence | default.
create or replace function public.lock_open_objects()
returns table (kind text, name text, owner text)
language sql stable security invoker set search_path = public
as $$
  with outsider(oid) as (
    select 0::oid union all select r.oid from pg_roles r where r.rolname in ('anon', 'authenticated')
  )
  select 'function', p.oid::regprocedure::text, pg_get_userbyid(p.proowner)::text
    from pg_proc p
   where p.pronamespace = 'public'::regnamespace
     and (has_function_privilege('anon', p.oid, 'execute')
       or has_function_privilege('authenticated', p.oid, 'execute')
       or exists (select 1 from aclexplode(coalesce(p.proacl, acldefault('f', p.proowner))) a
                   where a.grantee in (select oid from outsider)))
  union all
  select case when c.relkind = 'S' then 'sequence' else 'relation' end, c.oid::regclass::text, pg_get_userbyid(c.relowner)::text
    from pg_class c
   where c.relnamespace = 'public'::regnamespace and c.relkind in ('r', 'p', 'v', 'm', 'f', 'S')
     and (exists (select 1 from aclexplode(c.relacl) a where a.grantee in (select oid from outsider))
       or (c.relkind = 'S' and (has_sequence_privilege('anon', c.oid, 'usage,select,update')
                             or has_sequence_privilege('authenticated', c.oid, 'usage,select,update')))
       or (c.relkind <> 'S' and (has_table_privilege('anon', c.oid, 'select,insert,update,delete,truncate,references,trigger')
                              or has_table_privilege('authenticated', c.oid, 'select,insert,update,delete,truncate,references,trigger')
                              or has_any_column_privilege('anon', c.oid, 'select,insert,update,references')
                              or has_any_column_privilege('authenticated', c.oid, 'select,insert,update,references'))))
  union all
  select 'default',
         format('%s on %s%s', pg_get_userbyid(d.defaclrole),
                case d.defaclobjtype when 'r' then 'tables' when 'S' then 'sequences' when 'f' then 'functions'
                                     when 'T' then 'types' when 'n' then 'schemas' else d.defaclobjtype::text end,
                case when d.defaclnamespace = 0 then '' else ' in schema ' || d.defaclnamespace::regnamespace::text end),
         pg_get_userbyid(d.defaclrole)::text
    from pg_default_acl d
   where d.defaclobjtype in ('r', 'S', 'f')
     and exists (select 1 from aclexplode(d.defaclacl) a where a.grantee in (select oid from outsider))
$$;

do $$
declare
  v_kind text;
  v_name text;
  v_owner text;
  v_left text;
begin
  if (select count(*) from pg_roles where rolname in ('anon', 'authenticated')) < 2 then
    raise notice 'lock_1: no anon/authenticated roles in this database, nothing to close';
    return;
  end if;
  revoke execute on function public.lock_open_objects() from public, anon, authenticated;
  if exists (select 1 from pg_roles where rolname = 'service_role') then
    grant execute on function public.lock_open_objects() to service_role;
  end if;

  -- 2. This role's defaults.
  foreach v_kind in array array['tables', 'sequences', 'functions'] loop
    execute format('alter default privileges for role %I in schema public revoke all on %s from public, anon, authenticated', current_user, v_kind);
    execute format('alter default privileges for role %I revoke all on %s from anon, authenticated', current_user, v_kind);
  end loop;
  execute format('alter default privileges for role %I revoke all on functions from public', current_user);

  -- 3. What is open today, one object at a time, so an object this role may not change is named and skipped
  -- instead of stopping the rest (the end check below decides whether that is acceptable).
  for v_kind, v_name in select o.kind, o.name from public.lock_open_objects() o where o.kind <> 'default' order by o.kind, o.name loop
    begin
      execute format('revoke all on %s %s from public, anon, authenticated',
                     case v_kind when 'relation' then 'table' else v_kind end, v_name);
    exception when insufficient_privilege then
      raise warning 'lock_1: % % left open (%)', v_kind, v_name, sqlerrm;
    end;
  end loop;

  -- 4. The end check. Ours still open: stop, and nothing is changed.
  select string_agg(format('%s %s', o.kind, o.name), ', ' order by o.kind, o.name) into v_left
    from (select * from public.lock_open_objects() o where o.owner = current_user order by o.kind, o.name limit 20) o;
  if v_left is null and not exists (select 1 from pg_default_acl d
                                     where d.defaclrole = current_user::regrole and d.defaclnamespace = 0 and d.defaclobjtype = 'f') then
    v_left := format('default %s on functions (built-in: PUBLIC may run new functions)', current_user);
  end if;
  if v_left is not null then
    raise exception 'lock_1: still open to anon/authenticated/PUBLIC, owned by %: % (up to 20 shown; nothing was changed)', current_user, v_left;
  end if;
  -- Others' still open: name them; their owner must close them.
  for v_owner, v_left in
    select o.owner, string_agg(format('%s %s', o.kind, o.name), ', ' order by o.kind, o.name)
      from public.lock_open_objects() o where o.owner <> current_user group by o.owner order by o.owner
  loop
    raise warning 'lock_1: still open to anon/authenticated/PUBLIC, owned by % (to be closed by that owner): %', v_owner, v_left;
  end loop;
end $$;

-- Wait at most 5 seconds for a lock (applied as one transaction): if it fails on a lock, nothing is changed; run it again.
set local lock_timeout = '5s';

-- The lock: the outside roles (anon, authenticated, and PUBLIC, which every role belongs to) start with nothing in
-- schema public. Every tool reaches the database through the service role from its own edge function, so no table,
-- sequence or function in public needs to be open to them. Until now each new object was opened by default
-- (Supabase's default privileges) and every migration had to close it again by hand; this file makes "closed" the
-- default, closes what is still open today, and stops with an error (nothing changed) if anything of ours is still
-- open at the end.
--
-- What it changes, and only this:
--   1. lock_open_objects(): one read-only list of what is open to the outside roles: functions, tables/views and
--      sequences in public, and default-privilege rows in any schema. Its column scope says where a row belongs:
--      'public' (an object in public, or a default for schema public), 'global' (a default for every schema), or
--      the name of another schema. The check in db/README.md, the test and the end of this file all use it, so they
--      cannot disagree about what "open" means.
--      It is security INVOKER on purpose, an exception to the house rule (security definer): it only reads the
--      catalogs, which every role may read, and the privilege functions it calls name the role they ask about, so
--      the answer does not depend on who calls it.
--   2. The default privileges of the role running this file, for schema public and global only (another role's
--      defaults, and this role's defaults for other schemas such as Supabase's storage, are left as they are):
--      nothing on new tables, sequences or functions for anon or authenticated; and no execute on new functions for
--      PUBLIC. The PUBLIC one must be the global form ("for role X", no schema): Postgres's built-in default gives
--      execute on every new function to PUBLIC, and a schema-level default can only add to that, never take it away.
--      A default that grants tables or sequences to PUBLIC is not something Supabase sets; it is not removed here,
--      the end check stops on it so a person looks at it.
--   3. Existing functions, tables, views and sequences in public that are still open to the outside roles: closed.
--   4. The end check: an object in public owned by this role that is still open, or a default of this role for
--      schema public or global that still grants to the outside roles, is an error and the whole file rolls back.
--      Everything else still open (objects of other roles, defaults of other roles, this role's defaults for other
--      schemas) is named in a warning, one per owner. It also stops, and rolls back, if the service role lacks any
--      right it needs on an object this role owns in public (a right that came only through PUBLIC would otherwise be
--      lost without a word by the revokes in 3).
-- Nothing is revoked from service_role or postgres. Safe to run twice: revoking what is not there changes nothing.

-- 1. What is open to anon, authenticated or PUBLIC. kind: function | relation | sequence | default.
-- The empty search_path makes every name come out schema-qualified and quoted where needed.
create or replace function public.lock_open_objects()
returns table (kind text, name text, owner text, scope text)
language sql stable security invoker set search_path = ''
as $$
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
-- Closed to PUBLIC whatever roles this database has.
revoke execute on function public.lock_open_objects() from public;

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
  revoke execute on function public.lock_open_objects() from anon, authenticated;
  if exists (select 1 from pg_roles where rolname = 'service_role') then
    grant execute on function public.lock_open_objects() to service_role;
  end if;

  -- 2. This role's defaults, for schema public and global.
  foreach v_kind in array array['tables', 'sequences', 'functions'] loop
    execute format('alter default privileges for role %I in schema public revoke all on %s from anon, authenticated', current_user, v_kind);
    execute format('alter default privileges for role %I revoke all on %s from anon, authenticated', current_user, v_kind);
  end loop;
  execute format('alter default privileges for role %I in schema public revoke all on functions from public', current_user);
  execute format('alter default privileges for role %I revoke all on functions from public', current_user);

  -- 3. What is open today, one object at a time (names are schema-qualified), so an object this role may not change
  -- is named and skipped instead of stopping the rest; the end check below decides whether that is acceptable.
  for v_kind, v_name in
    select o.kind, o.name from public.lock_open_objects() o where o.kind <> 'default' order by o.kind, o.name
  loop
    begin
      execute format('revoke all on %s %s from public, anon, authenticated',
                     case v_kind when 'relation' then 'table' when 'function' then 'routine' else 'sequence' end, v_name);
    exception when insufficient_privilege then
      raise warning 'lock_1: % % left open (%)', v_kind, v_name, sqlerrm;
    end;
  end loop;

  -- 4. The end check. Ours (in public, or a default of ours for public or global) still open: stop, nothing changed.
  select string_agg(format('%s %s', o.kind, o.name), ', ' order by o.kind, o.name) into v_left
    from (select * from public.lock_open_objects() o
           where o.owner = current_user and o.scope in ('public', 'global')
           order by o.kind, o.name limit 20) o;
  if v_left is null and not exists (select 1 from pg_default_acl d
                                     where d.defaclrole = current_user::regrole and d.defaclnamespace = 0 and d.defaclobjtype = 'f') then
    v_left := format('default %s on functions (built-in: PUBLIC may run new functions)', current_user);
  end if;
  if v_left is not null then
    raise exception 'lock_1: still open to anon/authenticated/PUBLIC, owned by %: % (up to 20 shown; nothing was changed)', current_user, v_left;
  end if;
  -- The service role must keep every right it needs on what this role owns in public. If a right reached it only
  -- through PUBLIC, the revokes above took it away without a word: stop, nothing changed. Each right is checked on
  -- its own: tables all four, views select, sequences usage/select/update, functions execute. Names are written
  -- schema-qualified, as lock_open_objects() writes them.
  if exists (select 1 from pg_roles where rolname = 'service_role') then
    select string_agg(x.what, ', ' order by x.what) into v_left
      from (select n.what from (
              select format('relation public.%s %s', quote_ident(c.relname), p) as what
                from pg_class c, unnest(case when c.relkind in ('r', 'p') then array['select', 'insert', 'update', 'delete']
                                             else array['select'] end) p
               where c.relnamespace = 'public'::regnamespace and c.relkind in ('r', 'p', 'v', 'm')
                 and c.relowner = current_user::regrole and not has_table_privilege('service_role', c.oid, p)
              union all
              select format('sequence public.%s %s', quote_ident(c.relname), p)
                from pg_class c, unnest(array['usage', 'select', 'update']) p
               where c.relnamespace = 'public'::regnamespace and c.relkind = 'S'
                 and c.relowner = current_user::regrole and not has_sequence_privilege('service_role', c.oid, p)
              union all
              select format('function public.%s(%s) execute', quote_ident(pr.proname), pg_get_function_identity_arguments(pr.oid))
                from pg_proc pr
               where pr.pronamespace = 'public'::regnamespace
                 and pr.proowner = current_user::regrole and not has_function_privilege('service_role', pr.oid, 'execute')
            ) n order by n.what limit 20) x;
    if v_left is not null then
      raise exception 'lock_1: the service role would lose rights on objects owned by %: % (up to 20 shown; nothing was changed)', current_user, v_left;
    end if;
  end if;
  -- Everything else still open: name it, one warning per owner.
  for v_owner, v_left in
    select o.owner, string_agg(format('%s %s', o.kind, o.name), ', ' order by o.kind, o.name)
      from public.lock_open_objects() o
     where not (o.owner = current_user and o.scope in ('public', 'global'))
     group by o.owner order by o.owner
  loop
    raise warning 'lock_1: still open to anon/authenticated/PUBLIC, owned by % (left as it is): %', v_owner, v_left;
  end loop;
end $$;

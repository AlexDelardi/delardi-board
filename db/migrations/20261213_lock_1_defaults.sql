-- Wait at most 5 seconds for a lock (applied as one transaction): if it fails on a lock, nothing is changed; run it again.
set local lock_timeout = '5s';

-- The lock: the outside roles (anon, authenticated) start with nothing. Every tool reaches the database through the
-- service role from its own edge function, so no table, sequence or function in public needs to be open to them.
-- Until now each new object was opened by default (Supabase's default privileges) and every migration had to close
-- it again by hand; this file makes "closed" the default, and closes what is still open today.
--
-- What it changes, and only this:
--   1. Default privileges of the role running the migrations (and of supabase_admin, only where this role is allowed
--      to change them, which on Supabase it is not): nothing on new tables, sequences or functions for anon or
--      authenticated, both in schema public and globally; and no execute on new functions for PUBLIC.
--      The PUBLIC one must be the global form ("for role X", no schema): Postgres's built-in default gives execute on
--      every new function to PUBLIC, and a schema-level default can only add to that, never take it away.
--   2. The sequences in public: nothing for anon or authenticated (today they can still read and advance them).
--   3. The tables in public: nothing for anon or authenticated (today they still hold truncate, references, trigger
--      and maintain, though no read or write).
-- Nothing is revoked from service_role or postgres; their default rows keep what they grant today.
-- Safe to run twice: revoking what is not there changes nothing.

do $$
declare
  v_owner text;
  v_kind text;
  v_obj regclass;
  v_left text;
begin
  if (select count(*) from pg_roles where rolname in ('anon', 'authenticated')) < 2 then
    raise notice 'lock_1: no anon/authenticated roles in this database, nothing to close';
    return;
  end if;

  -- 1. Defaults, for each role whose defaults we may change (our own, or a role we are a member of).
  foreach v_owner in array array[current_user::text, 'supabase_admin'] loop
    continue when not exists (select 1 from pg_roles where rolname = v_owner);
    if not pg_has_role(current_user, v_owner, 'member') then
      raise notice 'lock_1: defaults of % left as they are (% may not change them)', v_owner, current_user;
      continue;
    end if;
    begin
      foreach v_kind in array array['tables', 'sequences', 'functions'] loop
        execute format('alter default privileges for role %I in schema public revoke all on %s from anon, authenticated', v_owner, v_kind);
        execute format('alter default privileges for role %I revoke all on %s from anon, authenticated', v_owner, v_kind);
      end loop;
      execute format('alter default privileges for role %I in schema public revoke all on functions from public', v_owner);
      execute format('alter default privileges for role %I revoke all on functions from public', v_owner);
    exception when insufficient_privilege then
      raise notice 'lock_1: defaults of % left as they are (%)', v_owner, sqlerrm;
    end;
  end loop;

  -- 2 and 3. Sequences, tables and views that exist today and still grant anything to anon or authenticated (the
  -- sequences' read and advance; the tables' leftover truncate, references, trigger, maintain). One object at a time,
  -- so an object this role may not change (one made by another role, such as a table made in the dashboard) is named
  -- and skipped instead of stopping the rest.
  for v_obj, v_kind in
    select c.oid::regclass, case when c.relkind = 'S' then 'sequence' else 'table' end
      from pg_class c
     where c.relnamespace = 'public'::regnamespace and c.relkind in ('S', 'r', 'p', 'v', 'm', 'f')
       and exists (select 1 from aclexplode(c.relacl) a
                    where a.grantee in (select oid from pg_roles where rolname in ('anon', 'authenticated')))
     order by 1
  loop
    begin
      execute format('revoke all on %s %s from anon, authenticated', v_kind, v_obj);
    exception when insufficient_privilege then
      raise warning 'lock_1: % % left open (%)', v_kind, v_obj, sqlerrm;
    end;
  end loop;

  -- Say plainly if anything is still open after this (for example where this role holds no grant option).
  select string_agg(c.oid::regclass::text, ', ' order by 1) into v_left
    from pg_class c
   where c.relnamespace = 'public'::regnamespace and c.relkind in ('S', 'r', 'p', 'v', 'm', 'f')
     and exists (select 1 from aclexplode(c.relacl) a
                  where a.grantee in (select oid from pg_roles where rolname in ('anon', 'authenticated')));
  if v_left is not null then
    raise warning 'lock_1: still open to anon/authenticated, to be closed by their owner: %', v_left;
  end if;
end $$;

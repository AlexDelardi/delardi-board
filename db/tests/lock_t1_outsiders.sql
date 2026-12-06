-- The lock: the outside roles (anon, authenticated) can run, read and use nothing in public, and anything the
-- migration role creates from now on starts closed to them while the service role keeps its access.
-- Invented fixtures only (Zz names). Rolled back.
begin;

-- Supabase keeps its buckets in storage.buckets; a plain local Postgres has no such table. Stand in for it here
-- (production has exactly one public bucket, catalogue-photos), so the same check runs in both places.
do $$
begin
  if to_regclass('storage.buckets') is null then
    create schema if not exists storage;
    create table storage.buckets (id text primary key, name text not null, public boolean not null default false);
    insert into storage.buckets values ('catalogue-photos', 'catalogue-photos', true), ('zz-private', 'zz-private', false);
  end if;
end $$;

-- The check, word for word as in db/README.md ("The lock"). Expected: 0, 0, 0, 0, 0, 1.
create temp view lock_check as
select
  (select count(*) from pg_proc p
    where p.pronamespace = 'public'::regnamespace
      and (has_function_privilege('anon', p.oid, 'execute')
        or has_function_privilege('authenticated', p.oid, 'execute'))) as functions_open,
  (select count(*) from pg_class c
    where c.relnamespace = 'public'::regnamespace and c.relkind in ('r', 'p', 'v', 'm', 'f')
      and (has_table_privilege('anon', c.oid, 'select,insert,update,delete,truncate,references,trigger')
        or has_table_privilege('authenticated', c.oid, 'select,insert,update,delete,truncate,references,trigger')
        or has_any_column_privilege('anon', c.oid, 'select,insert,update,references')
        or has_any_column_privilege('authenticated', c.oid, 'select,insert,update,references')
        or exists (select 1 from aclexplode(c.relacl) a
                    where a.grantee = 0 or a.grantee in (select oid from pg_roles where rolname in ('anon', 'authenticated'))))) as relations_open,
  (select count(*) from pg_class c
    where c.relnamespace = 'public'::regnamespace and c.relkind = 'S'
      and (has_sequence_privilege('anon', c.oid, 'usage,select,update')
        or has_sequence_privilege('authenticated', c.oid, 'usage,select,update'))) as sequences_open,
  (select count(*) from pg_class c
    where c.relnamespace = 'public'::regnamespace and c.relkind in ('r', 'p') and not c.relrowsecurity) as tables_without_rls,
  (select count(*) from pg_policy p join pg_class c on c.oid = p.polrelid
    where c.relnamespace = 'public'::regnamespace) as policies,
  (select count(*) from storage.buckets b where b.public) as public_buckets;

do $$
declare r record; s regclass;
begin
  -- (a) the database as it stands: nothing open, one public bucket.
  select * into r from lock_check;
  assert r.functions_open = 0, format('(a) functions open to outsiders: %s', r.functions_open);
  assert r.relations_open = 0, format('(a) tables/views open to outsiders: %s', r.relations_open);
  assert r.sequences_open = 0, format('(a) sequences open to outsiders: %s', r.sequences_open);
  assert r.tables_without_rls = 0, format('(a) tables without row security: %s', r.tables_without_rls);
  assert r.policies = 0, format('(a) policies: %s', r.policies);
  assert r.public_buckets = 1, format('(a) public buckets: %s', r.public_buckets);
  assert (select array_agg(id) from storage.buckets where public) = array['catalogue-photos'], '(a) the public bucket is catalogue-photos';

  -- (b) every existing sequence, one by one, is closed to both outside roles.
  for s in select c.oid::regclass from pg_class c where c.relnamespace = 'public'::regnamespace and c.relkind = 'S' loop
    assert not has_sequence_privilege('anon', s, 'usage,select,update'), format('(b) %s open to anon', s);
    assert not has_sequence_privilege('authenticated', s, 'usage,select,update'), format('(b) %s open to signed-in', s);
  end loop;
end $$;

-- (c) objects created now, by the migration role, with no grant or revoke of their own.
create function public.zz_lock_fn() returns int language sql as 'select 1';
create table public.zz_lock_table (id bigint generated always as identity primary key, note text);
alter table public.zz_lock_table enable row level security;
create sequence public.zz_lock_seq;

do $$
declare r record;
begin
  assert not has_function_privilege('anon', 'public.zz_lock_fn()', 'execute'), '(c) new function runs for anon';
  assert not has_function_privilege('authenticated', 'public.zz_lock_fn()', 'execute'), '(c) new function runs for signed-in';
  assert has_function_privilege('service_role', 'public.zz_lock_fn()', 'execute'), '(c) new function closed to the service role';
  assert not exists (select 1 from pg_proc p, aclexplode(p.proacl) a where p.oid = 'public.zz_lock_fn()'::regprocedure and a.grantee = 0),
    '(c) new function granted to PUBLIC';

  assert not has_table_privilege('anon', 'public.zz_lock_table', 'select,insert,update,delete,truncate,references,trigger'), '(c) new table open to anon';
  assert not has_table_privilege('authenticated', 'public.zz_lock_table', 'select,insert,update,delete,truncate,references,trigger'), '(c) new table open to signed-in';
  assert has_table_privilege('service_role', 'public.zz_lock_table', 'select,insert,update,delete'), '(c) new table closed to the service role';

  assert not has_sequence_privilege('anon', 'public.zz_lock_seq', 'usage,select,update'), '(c) new sequence open to anon';
  assert not has_sequence_privilege('authenticated', 'public.zz_lock_seq', 'usage,select,update'), '(c) new sequence open to signed-in';
  assert has_sequence_privilege('service_role', 'public.zz_lock_seq', 'usage,select,update'), '(c) new sequence closed to the service role';
  -- the table's own identity sequence too
  assert not has_sequence_privilege('anon', pg_get_serial_sequence('public.zz_lock_table', 'id'), 'usage'), '(c) identity sequence open to anon';

  -- and the check still reads all zeros with the new objects in place.
  select * into r from lock_check;
  assert (r.functions_open, r.relations_open, r.sequences_open, r.tables_without_rls, r.policies) = (0, 0, 0, 0, 0),
    format('(c) check after new objects: %s', r);
end $$;

-- (d) the defaults of the migration role grant nothing to the outside roles or to PUBLIC, anywhere.
do $$
begin
  assert not exists (select 1 from pg_default_acl d, aclexplode(d.defaclacl) a
                      where d.defaclrole = current_user::regrole
                        and a.grantee in (0, 'anon'::regrole, 'authenticated'::regrole)),
    '(d) a default of the migration role still grants to anon, signed-in or PUBLIC';
  -- the built-in default (functions run for PUBLIC) is overridden by a global row
  assert exists (select 1 from pg_default_acl d
                  where d.defaclrole = current_user::regrole and d.defaclnamespace = 0 and d.defaclobjtype = 'f'),
    '(d) no global function default for the migration role';
end $$;

-- (e) what the check catches if another role's defaults still open new objects (as supabase_admin's do in production
-- for tables made in the dashboard): give that role production-like defaults here, create as it, and see the counts move.
do $$
begin
  if exists (select 1 from pg_roles where rolname = 'supabase_admin') and pg_has_role(current_user, 'supabase_admin', 'member') then
    alter default privileges for role supabase_admin in schema public grant all on tables to anon, authenticated;
    alter default privileges for role supabase_admin in schema public grant all on sequences to anon, authenticated;
    alter default privileges for role supabase_admin in schema public grant all on functions to anon, authenticated;
    set local role supabase_admin;
    create table public.zz_lock_dashboard (id bigint generated always as identity primary key);
    alter table public.zz_lock_dashboard enable row level security;
    create function public.zz_lock_dashboard_fn() returns int language sql as 'select 2';
    reset role;
    assert (select (functions_open, relations_open, sequences_open) = (1, 1, 1) from lock_check),
      format('(e) the check did not catch objects opened by another role''s defaults: %s', (select l from lock_check l));
  else
    raise notice '(e) skipped: supabase_admin is not here or cannot be acted as';
  end if;
end $$;
select ' ok' as result;
rollback;

-- The lock: the outside roles (anon, authenticated, PUBLIC) can run, read and use nothing in public; anything the
-- migration role creates from now on starts closed to them; the service role keeps every right it has; and the
-- migration stops with an error if something its role owns is still open, but only warns about others' objects.
-- Invented fixtures only (Zz names). Rolled back.

-- (0) a default of the migration role for another schema (Supabase's storage area has such rows, open to the outside
-- roles) is outside the rule: the migration must finish, leave it, and name it in a warning. Warnings cannot be read
-- from SQL, so this runs the migration in a second session, in its own transaction that is rolled back, and keeps
-- what it printed. It runs before this test's transaction starts, so the two sessions never wait on each other.
-- (Its transaction first gives service_role back what follow-up 5.5 closed to it on purpose: fixtures/quarantine_reopen.sql.)
\set other_schema_run `(echo "begin;"; cat db/tests/fixtures/quarantine_reopen.sql; echo "create schema zz_lock_scratch;"; echo "alter default privileges in schema zz_lock_scratch grant select on tables to anon, authenticated;"; cat db/migrations/archive/20261213_lock_1_defaults.sql; echo "select 'zz-lock-finished';"; echo "select count(*) || ' scratch rows' from pg_default_acl where defaclnamespace = 'zz_lock_scratch'::regnamespace;"; echo "rollback;") | psql -X -q -h :HOST -p :PORT -U :USER -d :DBNAME -v ON_ERROR_STOP=1 -At 2>&1 | tr '\n' ' '`
begin;
select set_config('zz.other_schema_run', :'other_schema_run', true);
do $$
declare v text := current_setting('zz.other_schema_run');
begin
  assert v not like '%ERROR%', format('(0) the migration stopped on a default for another schema: %s', v);
  assert v like '%zz-lock-finished%', format('(0) the migration did not finish: %s', v);
  assert v like '%WARNING:  lock_1: still open to anon/authenticated/PUBLIC, owned by postgres (left as it is): default postgres on tables in schema zz_lock_scratch%',
    format('(0) the other-schema default is not named in the warning: %s', v);
  assert v like '%1 scratch rows%', format('(0) the other-schema default was changed: %s', v);
end $$;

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
  (select count(*) from public.lock_open_objects() o where o.kind = 'function') as functions_open,
  (select count(*) from public.lock_open_objects() o where o.kind = 'relation') as relations_open,
  (select count(*) from public.lock_open_objects() o where o.kind = 'sequence') as sequences_open,
  (select count(*) from pg_class c
    where c.relnamespace = 'public'::regnamespace and c.relkind in ('r', 'p') and not c.relrowsecurity) as tables_without_rls,
  (select count(*) from pg_policy p join pg_class c on c.oid = p.polrelid
    where c.relnamespace = 'public'::regnamespace) as policies,
  (select count(*) from storage.buckets b where b.public) as public_buckets;

do $$
declare r record; s regclass; f regprocedure; p text;
  v_closed regprocedure[] := array['public.crm_import_prepare(bigint)', 'public.crm_import_apply(bigint,text)', 'public.crm_import_undo(bigint,text)',
    'public.crm_import_summary(bigint)', 'public.crm_import_detail(bigint)', 'public.crm_import_decide(bigint,text,text,text)',
    'public.ops_load_tickets(jsonb,text)', 'public.ops_link_crm_tickets(text)', 'public.ops_sales_compare()', 'public.ops_sales_compare_detail()'];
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

  -- (b) every existing sequence is closed to both outside roles, privilege by privilege; and the service role holds
  -- every right it needs on every table, sequence and function, each right checked on its own. Except what follow-up
  -- 5.5 closed to it on purpose, named here one by one and checked to be closed: the frozen purchase history is
  -- read-only, and the quarantined Colibri loaders, the comparison and its view cannot be run or read.
  assert has_table_privilege('service_role', 'public.crm_purchase_history', 'select'), '(b) service role cannot read the purchase history';
  foreach p in array array['insert', 'update', 'delete', 'truncate'] loop
    assert not has_table_privilege('service_role', 'public.crm_purchase_history', p), format('(b) the frozen purchase history: service role holds %s', p);
  end loop;
  assert not has_table_privilege('service_role', 'public.crm_lines_copy', 'select'), '(b) quarantined view crm_lines_copy: open to the service role';
  foreach f in array v_closed loop
    assert not has_function_privilege('service_role', f, 'execute'), format('(b) quarantined %s: the service role can run it', f);
  end loop;
  for s in select c.oid::regclass from pg_class c where c.relnamespace = 'public'::regnamespace and c.relkind = 'S' loop
    foreach p in array array['usage', 'select', 'update'] loop
      assert not has_sequence_privilege('anon', s, p), format('(b) %s: %s open to anon', s, p);
      assert not has_sequence_privilege('authenticated', s, p), format('(b) %s: %s open to signed-in', s, p);
      assert has_sequence_privilege('service_role', s, p), format('(b) %s: service role lacks %s', s, p);
    end loop;
  end loop;
  for s in select c.oid::regclass from pg_class c where c.relnamespace = 'public'::regnamespace and c.relkind in ('r', 'p')
                                                    and c.oid <> 'public.crm_purchase_history'::regclass loop
    foreach p in array array['select', 'insert', 'update', 'delete'] loop
      assert has_table_privilege('service_role', s, p), format('(b) %s: service role lacks %s', s, p);
    end loop;
  end loop;
  for s in select c.oid::regclass from pg_class c where c.relnamespace = 'public'::regnamespace and c.relkind = 'v'
                                                    and c.oid <> 'public.crm_lines_copy'::regclass loop
    assert has_table_privilege('service_role', s, 'select'), format('(b) view %s: service role lacks select', s);
  end loop;
  for f in select pr.oid::regprocedure from pg_proc pr where pr.pronamespace = 'public'::regnamespace and pr.oid <> all (v_closed::oid[]) loop
    assert has_function_privilege('service_role', f, 'execute'), format('(b) %s: service role cannot run it', f);
  end loop;
end $$;

-- The lock migration of 13 Dec, run again below, stops when service_role lacks a right on anything in public. What
-- follow-up 5.5 closed on purpose (checked in (b) above) is given back for the rest of this test, inside its
-- transaction, which is rolled back.
\ir fixtures/quarantine_reopen.sql

-- (c) the migration runs again cleanly on a closed database (safe twice, and its end check passes).
\ir ../migrations/archive/20261213_lock_1_defaults.sql

-- (d) objects created now, by the migration role, with no grant or revoke of their own.
create function public.zz_lock_fn() returns int language sql as 'select 1';
create table public.zz_lock_table (id bigint generated always as identity primary key, note text);
alter table public.zz_lock_table enable row level security;
create sequence public.zz_lock_seq;

do $$
declare r record; p text; v_role text; v_idseq text := pg_get_serial_sequence('public.zz_lock_table', 'id');
begin
  foreach v_role in array array['anon', 'authenticated'] loop
    assert not has_function_privilege(v_role, 'public.zz_lock_fn()', 'execute'), format('(d) new function runs for %s', v_role);
    foreach p in array array['select', 'insert', 'update', 'delete', 'truncate', 'references', 'trigger'] loop
      assert not has_table_privilege(v_role, 'public.zz_lock_table', p), format('(d) new table: %s open to %s', p, v_role);
    end loop;
    -- MAINTAIN exists from Postgres 17 (production); the local database is 16.
    if current_setting('server_version_num')::int >= 170000 then
      assert not has_table_privilege(v_role, 'public.zz_lock_table', 'maintain'), format('(d) new table: maintain open to %s', v_role);
    end if;
    foreach p in array array['usage', 'select', 'update'] loop
      assert not has_sequence_privilege(v_role, 'public.zz_lock_seq', p), format('(d) new sequence: %s open to %s', p, v_role);
      assert not has_sequence_privilege(v_role, v_idseq, p), format('(d) identity sequence: %s open to %s', p, v_role);
    end loop;
  end loop;
  assert not exists (select 1 from pg_proc pr, aclexplode(pr.proacl) a where pr.oid = 'public.zz_lock_fn()'::regprocedure and a.grantee = 0),
    '(d) new function granted to PUBLIC';

  assert has_function_privilege('service_role', 'public.zz_lock_fn()', 'execute'), '(d) service role cannot run the new function';
  foreach p in array array['select', 'insert', 'update', 'delete'] loop
    assert has_table_privilege('service_role', 'public.zz_lock_table', p), format('(d) service role lacks %s on the new table', p);
  end loop;
  foreach p in array array['usage', 'select', 'update'] loop
    assert has_sequence_privilege('service_role', 'public.zz_lock_seq', p), format('(d) service role lacks %s on the new sequence', p);
    assert has_sequence_privilege('service_role', v_idseq, p), format('(d) service role lacks %s on the identity sequence', p);
  end loop;

  -- and the check still reads all zeros with the new objects in place.
  select * into r from lock_check;
  assert (r.functions_open, r.relations_open, r.sequences_open, r.tables_without_rls, r.policies) = (0, 0, 0, 0, 0),
    format('(d) check after new objects: %s', r);

  -- (e) the migration role's defaults grant nothing to the outside roles, anywhere, and the built-in default
  -- (new functions run for PUBLIC) is overridden by a global row; another role's defaults are left alone.
  assert not exists (select 1 from public.lock_open_objects() o where o.kind = 'default' and o.owner = current_user),
    '(e) a default of the migration role still grants to anon, signed-in or PUBLIC';
  assert exists (select 1 from pg_default_acl d
                  where d.defaclrole = current_user::regrole and d.defaclnamespace = 0 and d.defaclobjtype = 'f'),
    '(e) no global function default for the migration role';
  assert not exists (select 1 from pg_default_acl d where d.defaclrole = 'supabase_admin'::regrole),
    '(e) the migration changed supabase_admin''s defaults';
end $$;

-- (f) the raise path: something the migration role owns stays open after the revokes (here: anon reaches a table
-- through a role it belongs to, which revoking from anon cannot undo). The file must stop with an error naming it.
savepoint before_raise;
create role zz_lock_reader nologin;
grant zz_lock_reader to anon;
create table public.zz_lock_member (id int);
alter table public.zz_lock_member enable row level security;
grant select on public.zz_lock_member to zz_lock_reader;
\set ON_ERROR_STOP 0
\set LAST_ERROR_MESSAGE ''
\ir ../migrations/archive/20261213_lock_1_defaults.sql
\set ON_ERROR_STOP 1
rollback to savepoint before_raise;
select set_config('zz.err1', :'LAST_ERROR_MESSAGE', true);

-- (f2) the raise path for defaults: a global default of the migration role still grants tables to PUBLIC (the
-- migration removes what Supabase sets, not this), so the file must stop on it.
savepoint before_raise2;
alter default privileges grant select on tables to public;
\set ON_ERROR_STOP 0
\set LAST_ERROR_MESSAGE ''
\ir ../migrations/archive/20261213_lock_1_defaults.sql
\set ON_ERROR_STOP 1
rollback to savepoint before_raise2;
select set_config('zz.err2', :'LAST_ERROR_MESSAGE', true);

-- (f3) the same for a default of the migration role for schema public (sequences to PUBLIC).
savepoint before_raise3;
alter default privileges in schema public grant usage on sequences to public;
\set ON_ERROR_STOP 0
\set LAST_ERROR_MESSAGE ''
\ir ../migrations/archive/20261213_lock_1_defaults.sql
\set ON_ERROR_STOP 1
rollback to savepoint before_raise3;
select set_config('zz.err3', :'LAST_ERROR_MESSAGE', true);

-- (f4) the raise path for the service role: a sequence and a function of the migration role that the service role
-- reaches ONLY through PUBLIC (its own grant removed, PUBLIC granted). Revoking from PUBLIC would take the service
-- role's access away silently, so the file must stop and name each lost right. This case sets up its own grants and
-- does not rely on the explicit service-role grants of db/dev/snapshot_fixup.sql.
savepoint before_raise4;
create sequence public.zz_lock_pubseq;
revoke all on sequence public.zz_lock_pubseq from service_role;
grant usage, select, update on sequence public.zz_lock_pubseq to public;
create function public.zz_lock_pubfn() returns int language sql as 'select 4';
revoke execute on function public.zz_lock_pubfn() from service_role;
grant execute on function public.zz_lock_pubfn() to public;
do $$
begin
  -- the fixture really reaches the service role only through PUBLIC
  assert has_sequence_privilege('service_role', 'public.zz_lock_pubseq', 'usage'), '(f4) fixture: service role lacks usage before the run';
  assert has_function_privilege('service_role', 'public.zz_lock_pubfn()', 'execute'), '(f4) fixture: service role cannot run it before the run';
  assert not exists (select 1 from pg_class c, aclexplode(c.relacl) a
                      where c.oid = 'public.zz_lock_pubseq'::regclass and a.grantee = 'service_role'::regrole),
    '(f4) fixture: the sequence still has an explicit service-role grant';
  assert not exists (select 1 from pg_proc p, aclexplode(p.proacl) a
                      where p.oid = 'public.zz_lock_pubfn()'::regprocedure and a.grantee = 'service_role'::regrole),
    '(f4) fixture: the function still has an explicit service-role grant';
end $$;
\set ON_ERROR_STOP 0
\set LAST_ERROR_MESSAGE ''
\ir ../migrations/archive/20261213_lock_1_defaults.sql
\set ON_ERROR_STOP 1
rollback to savepoint before_raise4;
select set_config('zz.err4', :'LAST_ERROR_MESSAGE', true);

do $$
declare v text;
begin
  assert current_setting('zz.err4') like 'lock_1: the service role would lose rights on objects owned by postgres: %',
    format('(f4) migration did not stop when the service role would lose rights: %L', current_setting('zz.err4'));
  foreach v in array array['function public.zz_lock_pubfn() execute', 'sequence public.zz_lock_pubseq usage',
                           'sequence public.zz_lock_pubseq select', 'sequence public.zz_lock_pubseq update'] loop
    assert position(v in current_setting('zz.err4')) > 0, format('(f4) %s not named: %L', v, current_setting('zz.err4'));
  end loop;
  assert to_regclass('public.zz_lock_pubseq') is null, '(f4) the failed run left its fixture behind';
end $$;

do $$
begin
  assert current_setting('zz.err1') like 'lock_1: still open to anon/authenticated/PUBLIC, owned by postgres: relation public.zz_lock_member%',
    format('(f) migration did not stop on an owned open table: %L', current_setting('zz.err1'));
  assert current_setting('zz.err2') like 'lock_1: still open to anon/authenticated/PUBLIC, owned by postgres: default postgres on tables (%',
    format('(f2) migration did not stop on an owned global default: %L', current_setting('zz.err2'));
  assert current_setting('zz.err3') like 'lock_1: still open to anon/authenticated/PUBLIC, owned by postgres: default postgres on sequences in schema public (%',
    format('(f3) migration did not stop on an owned default for public: %L', current_setting('zz.err3'));
  assert to_regclass('public.zz_lock_member') is null, '(f) the failed run left its fixture behind';
end $$;

-- (g) the warning path: run as a migration role that may not change another role's object. That object stays open
-- (and is named in a warning), the file finishes, and the role's own defaults are closed.
create role zz_lock_other_owner nologin;
create role zz_lock_mig nologin;
grant create, usage on schema public to zz_lock_other_owner;
grant postgres to zz_lock_mig;   -- stands in for production's postgres, which owns everything in public
set role zz_lock_other_owner;
create table public.zz_lock_foreign (id int);
alter table public.zz_lock_foreign enable row level security;
grant select on public.zz_lock_foreign to anon;
reset role;
set role zz_lock_mig;
\ir ../migrations/archive/20261213_lock_1_defaults.sql
reset role;
do $$
begin
  assert has_table_privilege('anon', 'public.zz_lock_foreign', 'select'), '(g) another owner''s table was expected to stay open';
  assert exists (select 1 from public.lock_open_objects() o where o.name = 'public.zz_lock_foreign' and o.owner = 'zz_lock_other_owner'),
    '(g) the open table is not listed under its owner';
  assert exists (select 1 from pg_default_acl d
                  where d.defaclrole = 'zz_lock_mig'::regrole and d.defaclnamespace = 0 and d.defaclobjtype = 'f'),
    '(g) the migration role''s own function default was not closed';
end $$;
drop table public.zz_lock_foreign;

-- (h) what the check catches if another role's defaults still open new objects (as supabase_admin's do in production):
-- give that role production-like defaults here, create as it, and see the counts move.
do $$
begin
  alter default privileges for role supabase_admin in schema public grant all on tables to anon, authenticated;
  alter default privileges for role supabase_admin in schema public grant all on sequences to anon, authenticated;
  alter default privileges for role supabase_admin in schema public grant all on functions to anon, authenticated;
  set local role supabase_admin;
  create table public.zz_lock_dashboard (id bigint generated always as identity primary key);
  alter table public.zz_lock_dashboard enable row level security;
  create function public.zz_lock_dashboard_fn() returns int language sql as 'select 2';
  reset role;
  assert (select (functions_open, relations_open, sequences_open) = (1, 1, 1) from lock_check),
    format('(h) the check did not catch objects opened by another role''s defaults: %s', (select l from lock_check l));
end $$;
select ' ok' as result;
rollback;

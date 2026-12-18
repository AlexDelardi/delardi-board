-- The long form of drift.sql: one row per object in schema public (kind, name, fingerprint) instead of one row in
-- all. Read-only; paste it as it is into the Supabase SQL Editor, or run it on the local test database:
--   psql -h /tmp/delardi-pg -p 5544 -U postgres -d postgres -X -At -f db/checks/drift_detail.sql > local.txt
-- Save both outputs and compare them (diff): a row on one side only, or with another fingerprint, is the object
-- that differs. The kinds and what each fingerprint covers are described at the top of drift.sql.
-- >>> shared part: the same text, line for line, in drift.sql and drift_detail.sql (qa/drift.sh checks it)
with
-- every relation of schema public that is a table, a partitioned table, a view or a stored view
rel as (
  select c.oid, c.relname::text as name, c.relkind, c.relrowsecurity, c.relforcerowsecurity
    from pg_catalog.pg_class c
   where c.relnamespace = 'public'::regnamespace and c.relkind in ('r', 'p', 'v', 'm')),
seq as (
  select c.oid, c.relname::text as name
    from pg_catalog.pg_class c
   where c.relnamespace = 'public'::regnamespace and c.relkind = 'S'),
fn as (
  select p.oid, p.oid::regprocedure::text as sig, p.prosrc, p.prosecdef, p.provolatile, p.proconfig,
         p.prolang, p.proowner, p.proacl
    from pg_catalog.pg_proc p
   where p.pronamespace = 'public'::regnamespace),
-- the three roles the tools and the outside world come in as
who as (
  select r.rolname::text as role, r.oid
    from pg_catalog.pg_roles r
   where r.rolname in ('anon', 'authenticated', 'service_role')),
-- one line per object: its kind, its name, and everything about it that must not differ, as one text
raw as (
  -- a table or view: kind, row security, then every column in order with type, "not null", default
  select 'relations' as kind, r.name,
         r.relkind::text || ' rls=' || r.relrowsecurity::text || ' forced=' || r.relforcerowsecurity::text || E'\n'
         || coalesce((
              select string_agg(
                       a.attname::text || ' ' || pg_catalog.format_type(a.atttypid, a.atttypmod)
                       || case when a.attnotnull then ' not null' else '' end
                       || case when a.attidentity <> '' then ' identity=' || a.attidentity::text else '' end
                       || case when a.attgenerated <> '' then ' generated=' || a.attgenerated::text else '' end
                       || coalesce(' default ' || pg_catalog.pg_get_expr(d.adbin, d.adrelid), ''),
                       E'\n' order by a.attnum)
                from pg_catalog.pg_attribute a
                left join pg_catalog.pg_attrdef d on d.adrelid = a.attrelid and d.adnum = a.attnum
               where a.attrelid = r.oid and a.attnum > 0 and not a.attisdropped), '') as body
    from rel r
  union all
  -- constraints (primary key, unique, foreign key, check, exclusion). Kind 'n' ("not null" kept as a constraint)
  -- exists only from PostgreSQL 18 and is already covered by the columns above, so it is left out.
  select 'constraints', r.name || '.' || c.conname::text, pg_catalog.pg_get_constraintdef(c.oid)
    from pg_catalog.pg_constraint c join rel r on r.oid = c.conrelid
   where c.contype <> 'n'
  union all
  select 'indexes', ic.relname::text, pg_catalog.pg_get_indexdef(i.indexrelid)
    from pg_catalog.pg_index i
    join rel r on r.oid = i.indrelid
    join pg_catalog.pg_class ic on ic.oid = i.indexrelid
  union all
  select 'triggers', r.name || '.' || t.tgname::text, 'enabled=' || t.tgenabled::text || ' ' || pg_catalog.pg_get_triggerdef(t.oid)
    from pg_catalog.pg_trigger t join rel r on r.oid = t.tgrelid
   where not t.tgisinternal
  union all
  -- the view's query, with every run of spaces and line breaks made one space
  select 'views', r.name, regexp_replace(pg_catalog.pg_get_viewdef(r.oid), '\s+', ' ', 'g')
    from rel r where r.relkind in ('v', 'm')
  union all
  select 'sequences', s.name, ''
    from seq s
  union all
  select 'policies', r.name || '.' || p.polname::text,
         p.polcmd::text || ' permissive=' || p.polpermissive::text
         || ' to=' || coalesce((select string_agg(case when x.o = 0 then 'PUBLIC' else pg_catalog.pg_get_userbyid(x.o)::text end, ','
                                                  order by (case when x.o = 0 then 'PUBLIC' else pg_catalog.pg_get_userbyid(x.o)::text end) collate "C")
                                  from unnest(p.polroles) as x(o)), '')
         || ' using=' || coalesce(pg_catalog.pg_get_expr(p.polqual, p.polrelid), '')
         || ' check=' || coalesce(pg_catalog.pg_get_expr(p.polwithcheck, p.polrelid), '')
    from pg_catalog.pg_policy p join rel r on r.oid = p.polrelid
  union all
  -- the function's own text, as stored (line ends of the Windows kind removed, nothing else touched)
  select 'function_text', f.sig, md5(replace(f.prosrc, E'\r', ''))
    from fn f
  union all
  select 'function_settings', f.sig,
         'definer=' || f.prosecdef::text || ' volatile=' || f.provolatile::text
         || ' config=' || coalesce(array_to_string(f.proconfig, ';'), '')
         || ' language=' || l.lanname::text
         || ' returns=' || coalesce(pg_catalog.pg_get_function_result(f.oid), '')
         || ' owner=' || pg_catalog.pg_get_userbyid(f.proowner)::text
    from fn f join pg_catalog.pg_language l on l.oid = f.prolang
  union all
  -- who may run the function: each of the three roles (whichever way the right reaches it), and PUBLIC (everyone)
  select 'function_rights', f.sig,
         coalesce((select string_agg(w.role, ',' order by w.role collate "C")
                     from who w where pg_catalog.has_function_privilege(w.oid, f.oid, 'execute')), '')
         || case when exists (select 1 from aclexplode(coalesce(f.proacl, acldefault('f', f.proowner))) a
                               where a.grantee = 0 and a.privilege_type = 'EXECUTE')
                 then ' +PUBLIC' else '' end
    from fn f
  union all
  -- per table or view and per role: s(elect) i(nsert) u(pdate) d(elete), a dash where the role may not
  select 'table_rights', r.name,
         (select string_agg(w.role || ':'
                   || case when pg_catalog.has_table_privilege(w.oid, r.oid, 'select') then 's' else '-' end
                   || case when pg_catalog.has_table_privilege(w.oid, r.oid, 'insert') then 'i' else '-' end
                   || case when pg_catalog.has_table_privilege(w.oid, r.oid, 'update') then 'u' else '-' end
                   || case when pg_catalog.has_table_privilege(w.oid, r.oid, 'delete') then 'd' else '-' end,
                   ' ' order by w.role collate "C")
            from who w)
    from rel r
  union all
  -- per sequence and per role: u(sage) s(elect, read the value) w(rite: update, set the value)
  select 'sequence_rights', s.name,
         (select string_agg(w.role || ':'
                   || case when pg_catalog.has_sequence_privilege(w.oid, s.oid, 'usage') then 'u' else '-' end
                   || case when pg_catalog.has_sequence_privilege(w.oid, s.oid, 'select') then 's' else '-' end
                   || case when pg_catalog.has_sequence_privilege(w.oid, s.oid, 'update') then 'w' else '-' end,
                   ' ' order by w.role collate "C")
            from who w)
    from seq s),
-- The same object is written "public.x" or "x", "extensions.gin_trgm_ops" or "gin_trgm_ops", depending on the
-- search path of whoever asks (the SQL Editor's differs from psql's). Both prefixes are removed everywhere, so the
-- answer does not depend on it. Then each object gets its 8-character fingerprint.
item as (
  select kind,
         regexp_replace(name, '\m(public|extensions)\.', '', 'g') as name,
         left(md5(regexp_replace(coalesce(body, ''), '\m(public|extensions)\.', '', 'g')), 8) as fp
    from raw)
-- <<< shared part
select kind, name, fp as fingerprint
  from item
 order by kind collate "C", name collate "C";

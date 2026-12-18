-- Optional, the third form of drift.sql: the full text behind the fingerprints, for the four small kinds only:
-- views, defaults, schema_rights and types. Read-only; takes no settings; ONE row with ONE cell (for the same reason
-- as drift_detail.sql: the SQL Editor cuts an answer at 100 rows, never a cell). Each object is a line
-- "== kind | name" followed by its text.
-- Use it when one of those four columns differs between production and the repository and the fingerprint alone
-- does not say why. The usual harmless cause is that PostgreSQL 16 and 17 print the same view with different
-- brackets or casts: seen side by side, that is told from a real difference at a glance.
--   psql -h /tmp/delardi-pg -p 5544 -U postgres -d postgres -X -At -f db/checks/drift_body.sql > local_body.txt
-- >>> shared part: the same text, line for line, in drift.sql, drift_detail.sql and drift_body.sql (qa/drift.sh checks it)
with
-- every relation of schema public that is a table, a partitioned table, a view or a stored view
rel as (
  select c.oid, c.relname::text as name, c.relkind, c.relrowsecurity, c.relforcerowsecurity, c.reloptions, c.relowner
    from pg_catalog.pg_class c
   where c.relnamespace = 'public'::regnamespace and c.relkind in ('r', 'p', 'v', 'm')),
seq as (
  select c.oid, c.relname::text as name
    from pg_catalog.pg_class c
   where c.relnamespace = 'public'::regnamespace and c.relkind = 'S'),
fn as (
  select p.oid, p.oid::regprocedure::text as sig, p.prosrc, p.prosecdef, p.provolatile, p.proconfig,
         p.prolang, p.proowner, p.proacl, p.proisstrict, p.proparallel, p.prokind
    from pg_catalog.pg_proc p
   where p.pronamespace = 'public'::regnamespace),
-- the three roles the tools and the outside world come in as
who as (
  select r.rolname::text as role, r.oid
    from pg_catalog.pg_roles r
   where r.rolname in ('anon', 'authenticated', 'service_role')),
-- one line per object: its kind, its name, and everything about it that must not differ, as one text
raw as (
  -- a table or view: kind, row security, owner, storage options (sorted), then every column in order with type,
  -- "not null", default
  select 'relations' as kind, r.name,
         r.relkind::text || ' rls=' || r.relrowsecurity::text || ' forced=' || r.relforcerowsecurity::text
         || ' owner=' || pg_catalog.pg_get_userbyid(r.relowner)::text
         || ' options=' || coalesce((select string_agg(o.opt, ',' order by o.opt collate "C")
                                       from unnest(r.reloptions) as o(opt)), '') || E'\n'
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
  -- the view's query, exactly as the database prints it
  select 'views', r.name, pg_catalog.pg_get_viewdef(r.oid)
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
  -- everything about the function that is not its text. "args" is the full list as written: names, defaults and
  -- the OUT ones (the signature in the name has the IN types only). kind: f function, p procedure, a aggregate,
  -- w window. parallel: u unsafe, r restricted, s safe.
  select 'function_settings', f.sig,
         'kind=' || f.prokind::text || ' definer=' || f.prosecdef::text || ' volatile=' || f.provolatile::text
         || ' strict=' || f.proisstrict::text || ' parallel=' || f.proparallel::text
         || ' config=' || coalesce(array_to_string(f.proconfig, ';'), '')
         || ' language=' || l.lanname::text
         || ' args=(' || coalesce(pg_catalog.pg_get_function_arguments(f.oid), '') || ')'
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
  -- per table or view and per role, what the role may really do, whichever way the right reaches it:
  -- s(elect) i(nsert) u(pdate) d(elete) t(runcate) r(eferences: point a foreign key at it) g (trigger: add one).
  -- A small letter is the whole table; a capital S, I, U or R is "some columns only" (a right given on single
  -- columns); a dash is "may not".
  select 'table_rights', r.name,
         (select string_agg(w.role || ':'
                   || case when pg_catalog.has_table_privilege(w.oid, r.oid, 'select') then 's'
                           when pg_catalog.has_any_column_privilege(w.oid, r.oid, 'select') then 'S' else '-' end
                   || case when pg_catalog.has_table_privilege(w.oid, r.oid, 'insert') then 'i'
                           when pg_catalog.has_any_column_privilege(w.oid, r.oid, 'insert') then 'I' else '-' end
                   || case when pg_catalog.has_table_privilege(w.oid, r.oid, 'update') then 'u'
                           when pg_catalog.has_any_column_privilege(w.oid, r.oid, 'update') then 'U' else '-' end
                   || case when pg_catalog.has_table_privilege(w.oid, r.oid, 'delete') then 'd' else '-' end
                   || case when pg_catalog.has_table_privilege(w.oid, r.oid, 'truncate') then 't' else '-' end
                   || case when pg_catalog.has_table_privilege(w.oid, r.oid, 'references') then 'r'
                           when pg_catalog.has_any_column_privilege(w.oid, r.oid, 'references') then 'R' else '-' end
                   || case when pg_catalog.has_table_privilege(w.oid, r.oid, 'trigger') then 'g' else '-' end,
                   ' ' order by w.role collate "C")
            from who w)
         -- a right given on single columns: which column, which role, which right (nothing is added when there is none)
         || coalesce((select ' columns: ' || string_agg(a.attname::text || '/' || w2.role || '/'
                                || case when pg_catalog.has_column_privilege(w2.oid, r.oid, a.attnum, 'select') then 's' else '-' end
                                || case when pg_catalog.has_column_privilege(w2.oid, r.oid, a.attnum, 'insert') then 'i' else '-' end
                                || case when pg_catalog.has_column_privilege(w2.oid, r.oid, a.attnum, 'update') then 'u' else '-' end
                                || case when pg_catalog.has_column_privilege(w2.oid, r.oid, a.attnum, 'references') then 'r' else '-' end,
                                ' ' order by (a.attname::text || '/' || w2.role) collate "C")
                        from pg_catalog.pg_attribute a cross join who w2
                       where a.attrelid = r.oid and a.attnum > 0 and not a.attisdropped
                         and (   (pg_catalog.has_column_privilege(w2.oid, r.oid, a.attnum, 'select') and not pg_catalog.has_table_privilege(w2.oid, r.oid, 'select'))
                              or (pg_catalog.has_column_privilege(w2.oid, r.oid, a.attnum, 'insert') and not pg_catalog.has_table_privilege(w2.oid, r.oid, 'insert'))
                              or (pg_catalog.has_column_privilege(w2.oid, r.oid, a.attnum, 'update') and not pg_catalog.has_table_privilege(w2.oid, r.oid, 'update'))
                              or (pg_catalog.has_column_privilege(w2.oid, r.oid, a.attnum, 'references') and not pg_catalog.has_table_privilege(w2.oid, r.oid, 'references')))), '')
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
    from seq s
  union all
  -- the schema itself, per role: u(se what is in it) c(reate new things in it)
  select 'schema_rights', 'public',
         (select string_agg(w.role || ':'
                   || case when pg_catalog.has_schema_privilege(w.oid, 'public'::regnamespace, 'usage') then 'u' else '-' end
                   || case when pg_catalog.has_schema_privilege(w.oid, 'public'::regnamespace, 'create') then 'c' else '-' end,
                   ' ' order by w.role collate "C")
            from who w)
  union all
  -- What a NEW table, sequence, function or type gets on the day the role postgres creates it (the migrations run
  -- as postgres): the default rights for schema public, and the ones for every schema ("global"). One line per
  -- stored default; the body is every "who=RIGHT" it holds, sorted. A * after the right: may pass it on.
  -- Left out on purpose, so that the local database and production can give the same text:
  --   * other roles' defaults (supabase_admin's exist only on Supabase, and nothing here is created as that role);
  --   * what postgres gives to itself: an owner holds every right on what it creates, with or without that entry;
  --   * MAINTAIN, a table right that exists only from PostgreSQL 17.
  -- "global functions" with an empty body is the lock: without that row everyone (PUBLIC) could run a new function.
  select 'defaults',
         case when d.defaclnamespace = 0 then 'global' else 'public' end || ' '
         || case d.defaclobjtype when 'r' then 'tables' when 'S' then 'sequences' when 'f' then 'functions'
                                 when 'T' then 'types' when 'n' then 'schemas' else d.defaclobjtype::text end,
         coalesce((select string_agg(x.line, ',' order by x.line collate "C")
                     from (select case when a.grantee = 0 then 'PUBLIC' else pg_catalog.pg_get_userbyid(a.grantee)::text end
                                  || '=' || a.privilege_type || case when a.is_grantable then '*' else '' end as line
                             from aclexplode(d.defaclacl) a
                            where a.grantee <> d.defaclrole and a.privilege_type <> 'MAINTAIN') x), '')
    from pg_catalog.pg_default_acl d
   where d.defaclrole = (select r.oid from pg_catalog.pg_roles r where r.rolname = 'postgres')
     and (d.defaclnamespace = 0 or d.defaclnamespace = 'public'::regnamespace)
  union all
  -- types made by hand in schema public (a table's or view's own row type is not one of them):
  -- a domain (its base type, "not null", default and checks), a composite type (its fields in order),
  -- an enum (its labels in order)
  select 'types', t.typname::text,
         case t.typtype
           when 'd' then 'domain ' || pg_catalog.format_type(t.typbasetype, t.typtypmod)
                || case when t.typnotnull then ' not null' else '' end
                || coalesce(' default ' || t.typdefault, '')
                || coalesce((select string_agg(E'\n' || c.conname::text || ' ' || pg_catalog.pg_get_constraintdef(c.oid), ''
                                               order by c.conname::text collate "C")
                               from pg_catalog.pg_constraint c where c.contypid = t.oid), '')
           when 'c' then 'composite' || coalesce((
                  select string_agg(E'\n' || a.attname::text || ' ' || pg_catalog.format_type(a.atttypid, a.atttypmod), ''
                                    order by a.attnum)
                    from pg_catalog.pg_attribute a
                   where a.attrelid = t.typrelid and a.attnum > 0 and not a.attisdropped), '')
           else 'enum' || coalesce((select string_agg(E'\n' || e.enumlabel::text, '' order by e.enumsortorder)
                                      from pg_catalog.pg_enum e where e.enumtypid = t.oid), '')
         end
    from pg_catalog.pg_type t
   where t.typnamespace = 'public'::regnamespace
     and (t.typtype in ('d', 'e')
          or (t.typtype = 'c' and exists (select 1 from pg_catalog.pg_class c where c.oid = t.typrelid and c.relkind = 'c')))),
-- The same object is written "public.x" or "x", "extensions.gin_trgm_ops" or "gin_trgm_ops", depending on the
-- search path of whoever asks (the SQL Editor's differs from psql's). Both prefixes are removed everywhere, so the
-- answer does not depend on it. The text is read byte by byte (collate "C"), so "start of a word" means the same in
-- every database, whatever language it was created with. Then each object gets its 8-character fingerprint.
item as (
  select n.kind, n.name, n.body, left(md5(n.body), 8) as fp
    from (select kind,
                 regexp_replace(name collate "C", '\m(public|extensions)\.', '', 'g') as name,
                 regexp_replace(coalesce(body, '') collate "C", '\m(public|extensions)\.', '', 'g') as body
            from raw) n)
-- <<< shared part
select coalesce(string_agg('== ' || kind || ' | ' || name || E'\n' || body, E'\n'
                           order by kind collate "C", name collate "C"), '') as body
  from item
 where kind in ('views', 'defaults', 'schema_rights', 'types');

-- public.lock_open_objects()
-- Generated from the database by db/dev/export_functions.sh. Change the function here, then make the migration
-- with db/dev/make_paste.sh — see db/functions/README.md
CREATE OR REPLACE FUNCTION public.lock_open_objects()
 RETURNS TABLE(kind text, name text, owner text, scope text)
 LANGUAGE sql
 STABLE
 SET search_path TO ''
AS $function$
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
$function$;
revoke execute on function public.lock_open_objects() from public, anon, authenticated;
grant execute on function public.lock_open_objects() to service_role;

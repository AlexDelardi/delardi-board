-- public.crm_health_snapshot()
-- Generated from the database by db/dev/export_functions.sh. Change the function here, then make the migration
-- with db/dev/make_paste.sh — see db/functions/README.md
CREATE OR REPLACE FUNCTION public.crm_health_snapshot()
 RETURNS void
 LANGUAGE sql
 SET search_path TO 'public', 'pg_temp'
AS $function$
  insert into crm_health_snapshots (day, taken_at, records, decision, confirm, done, set_aside, deleted, merged, fields)
  select (now() at time zone 'Asia/Tashkent')::date, now(),
         (h->'status'->>'records')::int, (h->'status'->>'decision')::int, (h->'status'->>'confirm')::int,
         (h->'status'->>'done')::int, (h->'status'->>'set_aside')::int, (h->'status'->>'deleted')::int,
         (h->'status'->>'merged')::int, h->'fields'
  from (select crm_health() h) x
  on conflict (day) do update set taken_at = excluded.taken_at, records = excluded.records, decision = excluded.decision,
    confirm = excluded.confirm, done = excluded.done, set_aside = excluded.set_aside, deleted = excluded.deleted,
    merged = excluded.merged, fields = excluded.fields
$function$;
revoke execute on function public.crm_health_snapshot() from public, anon, authenticated;
grant execute on function public.crm_health_snapshot() to service_role;

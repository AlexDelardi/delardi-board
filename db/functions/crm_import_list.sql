-- public.crm_import_list()
-- Generated from the database by db/dev/export_functions.sh. Change the function here, then make the migration
-- with db/dev/make_paste.sh — see db/functions/README.md
CREATE OR REPLACE FUNCTION public.crm_import_list()
 RETURNS jsonb
 LANGUAGE sql
 STABLE
 SET search_path TO 'public', 'pg_temp'
AS $function$
  select coalesce(jsonb_agg(jsonb_build_object(
    'id', b.id, 'status', b.status, 'created_at', b.created_at, 'created_by', b.created_by,
    'period_from', b.period_from, 'period_to', b.period_to, 'report_date', b.report_date,
    'decided_at', b.decided_at, 'decided_by', b.decided_by, 'undone_at', b.undone_at, 'undone_by', b.undone_by,
    'files', (select coalesce(jsonb_agg(jsonb_build_object('kind', x->>'kind', 'name', x->>'name')), '[]'::jsonb)
              from jsonb_array_elements(b.files) x where x ? 'kind'),
    'summary', b.summary,
    'latest_applied', b.status = 'applied' and b.id = (select max(id) from crm_import_batches where status = 'applied'))
    order by b.id desc), '[]'::jsonb)
  from crm_import_batches b
$function$;
revoke execute on function public.crm_import_list() from public, anon, authenticated;
grant execute on function public.crm_import_list() to service_role;

-- public.ops_sales_compare()
-- Generated from the database by db/dev/export_functions.sh. Change the function here, then make the migration
-- with db/dev/make_paste.sh — see db/functions/README.md
CREATE OR REPLACE FUNCTION public.ops_sales_compare()
 RETURNS jsonb
 LANGUAGE sql
 STABLE
 SET search_path TO 'public', 'pg_temp'
AS $function$
  -- One answer of counts: the size of both readings, and how many differences of each kind
  -- ops_sales_compare_detail() lists. A kind with no difference is not named. Read-only.
  select jsonb_build_object(
    'copy_lines',      (select count(*) from crm_lines_copy),
    'next_lines',      (select count(*) from crm_lines_next),
    'next_from_tickets', (select count(*) from crm_lines_next where origin = 'ticket'),
    'next_history',    (select count(*) from crm_lines_next where origin = 'history'),
    'ticket_lines_counted', (select count(*) from ops_sale_lines where counts),
    'ticket_lines_no_client', (select count(*) from ops_sale_lines where counts and not has_client),
    'tickets_of_merged_clients', (select count(distinct ticket_id) from ops_sale_lines where client_merged),
    'clients_with_lines', (select count(*) from crm_client_totals_next),
    'differences', coalesce((select jsonb_object_agg(k, n order by k)
                               from (select what || '.' || field k, count(*) n
                                       from ops_sales_compare_detail() group by 1) d), '{}'::jsonb))
$function$;
revoke execute on function public.ops_sales_compare() from public, anon, authenticated;
grant execute on function public.ops_sales_compare() to service_role;

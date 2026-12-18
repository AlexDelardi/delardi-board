-- public.perf_span(p_store smallint)
-- Generated from the database by db/dev/export_functions.sh. Change the function here, then make the migration
-- with db/dev/make_paste.sh — see db/functions/README.md
CREATE OR REPLACE FUNCTION public.perf_span(p_store smallint DEFAULT 1)
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
  select jsonb_build_object('first', date_trunc('month', min(sold_at))::date, 'last', date_trunc('month', max(sold_at))::date)
    from ops_tickets where store_id = p_store and status = 'posted' and source <> 'training';
$function$;
revoke execute on function public.perf_span(smallint) from public, anon, authenticated;
grant execute on function public.perf_span(smallint) to service_role;

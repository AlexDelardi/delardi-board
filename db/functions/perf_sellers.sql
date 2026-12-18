-- public.perf_sellers()
-- Generated from the database by db/dev/export_functions.sh. Change the function here, then make the migration
-- with db/dev/make_paste.sh — see db/functions/README.md
CREATE OR REPLACE FUNCTION public.perf_sellers()
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
  select coalesce(jsonb_agg(jsonb_build_object('person_id', x.id, 'name', x.name, 'label', x.label, 'seller', x.seller) order by x.label, x.name, x.id), '[]'::jsonb)
    from (select u.id, u.name, btrim(u.crm_rep_label) as label,
                 (select min(r.source_name) from crm_sales_reps r where r.active and r.label = btrim(u.crm_rep_label)) as seller
            from board_users u
           where u.active and nullif(btrim(u.crm_rep_label), '') is not null) x
   where x.seller is not null;
$function$;
revoke execute on function public.perf_sellers() from public, anon, authenticated;
grant execute on function public.perf_sellers() to service_role;

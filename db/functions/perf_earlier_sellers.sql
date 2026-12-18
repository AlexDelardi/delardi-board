-- public.perf_earlier_sellers(p_store smallint)
-- Generated from the database by db/dev/export_functions.sh. Change the function here, then make the migration
-- with db/dev/make_paste.sh — see db/functions/README.md
CREATE OR REPLACE FUNCTION public.perf_earlier_sellers(p_store smallint DEFAULT 1)
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
  select coalesce(jsonb_agg(jsonb_build_object('seller', s.seller, 'name', s.seller) order by lower(s.seller), s.seller), '[]'::jsonb)
    from (select distinct btrim(o.seller) as seller from ops_tickets o
           where o.store_id = p_store and o.status = 'posted' and o.source <> 'training'
             and o.sold_at >= ((now() at time zone 'Asia/Tashkent')::date - interval '24 months')::date
             and nullif(btrim(o.seller), '') is not null) s
   where not exists (select 1 from jsonb_array_elements(perf_sellers()) x where x->>'seller' = s.seller);
$function$;
revoke execute on function public.perf_earlier_sellers(smallint) from public, anon, authenticated;
grant execute on function public.perf_earlier_sellers(smallint) to service_role;

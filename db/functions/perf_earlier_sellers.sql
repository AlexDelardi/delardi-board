-- public.perf_earlier_sellers(p_store smallint)
-- Generated from the database by db/dev/export_functions.sh. Change the function here, then make the migration
-- with db/dev/make_paste.sh — see db/functions/README.md
CREATE OR REPLACE FUNCTION public.perf_earlier_sellers(p_store smallint DEFAULT 1)
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
  -- The former sellers (wave 5, slice 5.3b): people with the Sells tick who are switched off, and whose link is on a
  -- posted ticket of the store of the last 24 months. Once each, by label.
  select coalesce(jsonb_agg(jsonb_build_object('seller', s.label, 'name', s.label) order by lower(s.label), s.label), '[]'::jsonb)
    from acc_sellers s
   where not s.active
     and exists (select 1 from ops_tickets o
                  where o.seller_id = s.person_id and o.store_id = p_store and o.status = 'posted' and o.source <> 'training'
                    and o.sold_at >= ((now() at time zone 'Asia/Tashkent')::date - interval '24 months')::date);
$function$;
revoke execute on function public.perf_earlier_sellers(smallint) from public, anon, authenticated;
grant execute on function public.perf_earlier_sellers(smallint) to service_role;

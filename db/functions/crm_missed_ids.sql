-- public.crm_missed_ids(p_kind text, p_brand text)
-- Generated from the database by db/dev/export_functions.sh. Change the function here, then make the migration
-- with db/dev/make_paste.sh — see db/functions/README.md
CREATE OR REPLACE FUNCTION public.crm_missed_ids(p_kind text, p_brand text)
 RETURNS text[]
 LANGUAGE sql
 STABLE
 SET search_path TO 'public', 'pg_temp'
AS $function$
  select coalesce(array_agg(distinct m.client_id order by m.client_id), '{}')
  from crm_missed_demand m join crm_clients c using (client_id)
  where m.status = 'open' and c.record_state not in ('merged','deleted','to_delete')
    and (p_kind is null or m.kind = p_kind) and (p_brand is null or m.brand = p_brand)
$function$;
revoke execute on function public.crm_missed_ids(text, text) from public, anon, authenticated;
grant execute on function public.crm_missed_ids(text, text) to service_role;

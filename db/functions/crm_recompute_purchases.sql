-- public.crm_recompute_purchases(p_ids text[])
-- Generated from the database by db/dev/export_functions.sh. Change the function here, then make the migration
-- with db/dev/make_paste.sh — see db/functions/README.md
CREATE OR REPLACE FUNCTION public.crm_recompute_purchases(p_ids text[])
 RETURNS void
 LANGUAGE sql
 SET search_path TO 'public', 'pg_temp'
AS $function$
  update crm_clients c set
    lifetime_spend_uzs = a.net, purchase_occasions = a.occ, items_bought = a.items,
    first_purchase_at = a.f, last_purchase_at = a.l, advisors_seen = a.adv
  from (select x.id,
               sum(t.net_uzs) net, nullif(count(distinct t.sold_at), 0)::int occ, sum(t.qty)::int items,
               min(t.sold_at) f, max(t.sold_at) l, nullif(count(distinct t.advisor), 0)::int adv
        from unnest(p_ids) x(id) left join crm_transactions t on t.client_id = x.id
        group by x.id) a
  where c.client_id = a.id
$function$;
revoke execute on function public.crm_recompute_purchases(text[]) from public, anon, authenticated;
grant execute on function public.crm_recompute_purchases(text[]) to service_role;

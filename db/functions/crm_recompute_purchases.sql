-- public.crm_recompute_purchases(p_ids text[])
-- Generated from the database by db/dev/export_functions.sh. Change the function here, then make the migration
-- with db/dev/make_paste.sh — see db/functions/README.md
CREATE OR REPLACE FUNCTION public.crm_recompute_purchases(p_ids text[])
 RETURNS void
 LANGUAGE sql
 SET search_path TO 'public', 'pg_temp'
AS $function$
  -- The six purchase figures a client record stores, counted from the sales as the screens read them
  -- (crm_client_totals_next, from crm_sale_facts: the tickets, and the lines of history that have no ticket). One
  -- definition: this function stores what that view counts. A client with no line gets six empty figures.
  -- A record named here that was merged brings its survivor along (its sales read under the survivor). Only a
  -- record whose figures change is written.
  update crm_clients c set
    lifetime_spend_uzs = a.lifetime_spend_uzs, purchase_occasions = a.purchase_occasions, items_bought = a.items_bought,
    first_purchase_at = a.first_purchase_at, last_purchase_at = a.last_purchase_at, advisors_seen = a.advisors_seen
  from (select x.id, t.lifetime_spend_uzs, t.purchase_occasions, t.items_bought, t.first_purchase_at, t.last_purchase_at, t.advisors_seen
        from (select u.id from unnest(p_ids) u(id)
              union
              select n.client_now from unnest(p_ids) u(id) join crm_client_now n on n.client_id = u.id) x
        left join lateral (select * from crm_client_totals_next n where n.client_id = x.id) t on true) a
  where c.client_id = a.id
    and (c.lifetime_spend_uzs, c.purchase_occasions, c.items_bought, c.first_purchase_at, c.last_purchase_at, c.advisors_seen)
        is distinct from
        (a.lifetime_spend_uzs, a.purchase_occasions, a.items_bought, a.first_purchase_at, a.last_purchase_at, a.advisors_seen)
$function$;
revoke execute on function public.crm_recompute_purchases(text[]) from public, anon, authenticated;
grant execute on function public.crm_recompute_purchases(text[]) to service_role;

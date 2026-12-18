-- public.ops_sales_compare_detail()
-- Generated from the database by db/dev/export_functions.sh. Change the function here, then make the migration
-- with db/dev/make_paste.sh — see db/functions/README.md
CREATE OR REPLACE FUNCTION public.ops_sales_compare_detail()
 RETURNS TABLE(what text, field text, id bigint, ticket_line_id uuid, client_id text, day date, brand text)
 LANGUAGE sql
 STABLE
 SET search_path TO 'public', 'pg_temp'
AS $function$
  -- Where the CRM's copy of the sales (crm_lines) and the reading from the tickets (crm_lines_next) differ.
  -- One row per difference: what it is about (line, client, day, brand), the field, and the ids to find it.
  -- No name and no amount is returned. Read-only. The counts of these rows are ops_sales_compare().
  with o as (select * from crm_lines),
       n as (select * from crm_lines_next),
       j as (select o.id, n.ticket_line_id, n.client_id, n.origin,
                    o.client_id o_client, o.sold_at o_sold, n.sold_at n_sold, o.brand o_brand, n.brand n_brand,
                    o.qty o_qty, n.qty n_qty, o.gross_uzs o_gross, n.gross_uzs n_gross,
                    o.discount_pct o_disc, n.discount_pct n_disc, o.net_uzs o_net, n.net_uzs n_net,
                    o.advisor o_adv, n.advisor n_adv, o.cat_model_id o_model, n.cat_model_id n_model
               from o join n on n.id = o.id),
       -- the CRM's own categories in the Catalogue's words, to compare the two
       side as (select n.id, n.ticket_line_id, n.client_id, n.origin, n.cat_model_id,
                       case lower(btrim(n.category)) when 'necklace / pendant' then 'necklace'
                            else lower(btrim(n.category)) end cat_kept,
                       lower(btrim(n.category_catalogue)) cat_cat,
                       (select lower(btrim(m.category)) from cat_models m where m.model_id = n.cat_model_id) cat_broad,
                       n.item, n.item_ticket, n.article, n.article_ticket, n.cat_variant_id, n.variant_ticket
                  from n),
       od as (select sold_at, count(*) lines, sum(net_uzs) net, sum(qty) qty from o group by 1),
       nd as (select sold_at, count(*) lines, sum(net_uzs) net, sum(qty) qty from n group by 1),
       ob as (select coalesce(o.brand, '') brand, count(*) lines, sum(net_uzs) net from o group by 1),
       nb as (select coalesce(n.brand, '') brand, count(*) lines, sum(net_uzs) net from n group by 1)
  -- lines the two do not share
  select 'line', 'only_in_copy', o.id, o.ticket_line_id, o.client_id, null::date, null::text
    from o where not exists (select 1 from n where n.id = o.id)
  union all
  select 'line', 'only_in_tickets', null, n.ticket_line_id, n.client_id, null, null from n where n.id is null
  union all
  select 'line', 'copy_twice', n.id, n.ticket_line_id, n.client_id, null, null
    from n where n.ticket_line_id in (select x.ticket_line_id from n x where x.ticket_line_id is not null
                                       group by 1 having count(*) > 1)
  union all
  select 'line', 'unlinked', n.id, null, n.client_id, null, null from n where n.origin = 'unlinked'
  -- the sale's facts, line by line
  union all
  select 'line', f.field, j.id, j.ticket_line_id, j.client_id, null, null
    from j cross join lateral (values
           ('client',   j.o_client is distinct from j.client_id),
           ('date',     j.o_sold   is distinct from j.n_sold),
           ('brand',    j.o_brand  is distinct from j.n_brand),
           ('qty',      j.o_qty    is distinct from j.n_qty),
           ('gross',    j.o_gross  is distinct from j.n_gross),
           ('discount', coalesce(j.o_disc, 0) <> coalesce(j.n_disc, 0)),
           ('discount_empty_or_zero', j.o_disc is distinct from j.n_disc and coalesce(j.o_disc, 0) = coalesce(j.n_disc, 0)),
           ('net',      j.o_net    is distinct from j.n_net),
           ('seller',   nullif(btrim(j.o_adv), '') is distinct from nullif(btrim(j.n_adv), '')),
           ('model',    j.o_model  is distinct from j.n_model)) f(field, differs)
   where f.differs
  -- what only the copy holds, beside the ticket's or the Catalogue's value
  union all
  select 'line', f.field, s.id, s.ticket_line_id, s.client_id, null, null
    from side s cross join lateral (values
           -- category_broad: the copy holds the design's broad category (watch, jewellery, accessory), as the till
           -- writes it, where the Catalogue also knows the type (ring, necklace ...). Not a disagreement: less detail.
           ('category', s.id is not null and s.cat_model_id is not null and s.cat_kept is distinct from s.cat_cat
                        and s.cat_kept is distinct from s.cat_broad),
           ('category_broad', s.id is not null and s.cat_model_id is not null and s.cat_kept is distinct from s.cat_cat
                        and s.cat_kept is not distinct from s.cat_broad),
           ('item',     s.origin = 'ticket' and nullif(btrim(s.item), '') is distinct from nullif(btrim(s.item_ticket), '')),
           ('article',  s.origin = 'ticket' and upper(btrim(s.article)) is distinct from upper(btrim(s.article_ticket))),
           ('colour',   s.origin = 'ticket' and s.id is not null and s.variant_ticket is not null
                        and s.cat_variant_id is distinct from s.variant_ticket),
           ('colour_kept_only', s.origin = 'ticket' and s.variant_ticket is null and s.cat_variant_id is not null)) f(field, differs)
   where f.differs
  -- the six stored figures of a client record against a fresh count
  union all
  select 'client', f.field, null, null, c.client_id, null, null
    from crm_clients c join crm_client_totals_next t on t.client_id = c.client_id
    cross join lateral (values
           ('spend',        c.lifetime_spend_uzs is distinct from t.lifetime_spend_uzs),
           ('visits',       c.purchase_occasions is distinct from t.purchase_occasions),
           ('items',        c.items_bought       is distinct from t.items_bought),
           ('first',        c.first_purchase_at  is distinct from t.first_purchase_at),
           ('last',         c.last_purchase_at   is distinct from t.last_purchase_at),
           ('sellers_seen', coalesce(c.advisors_seen, 0) <> coalesce(t.advisors_seen, 0)),
           ('sellers_seen_empty_or_zero', c.advisors_seen is distinct from t.advisors_seen
                                          and coalesce(c.advisors_seen, 0) = coalesce(t.advisors_seen, 0))) f(field, differs)
   where f.differs
  union all
  select 'client', 'stored_without_lines', null, null, c.client_id, null, null
    from crm_clients c
   where c.record_state is distinct from 'merged'
     and (coalesce(c.lifetime_spend_uzs, 0) <> 0 or coalesce(c.purchase_occasions, 0) <> 0 or coalesce(c.items_bought, 0) <> 0
          or c.first_purchase_at is not null or c.last_purchase_at is not null or coalesce(c.advisors_seen, 0) <> 0)
     and not exists (select 1 from crm_client_totals_next t where t.client_id = c.client_id)
  -- day by day and brand by brand
  union all
  select 'day', f.field, null, null, null, coalesce(od.sold_at, nd.sold_at), null
    from od full join nd using (sold_at)
    cross join lateral (values ('lines', od.lines is distinct from nd.lines), ('net', od.net is distinct from nd.net),
                               ('qty', od.qty is distinct from nd.qty)) f(field, differs)
   where f.differs
  union all
  select 'brand', f.field, null, null, null, null, nullif(brand, '')
    from ob full join nb using (brand)
    cross join lateral (values ('lines', ob.lines is distinct from nb.lines), ('net', ob.net is distinct from nb.net)) f(field, differs)
   where f.differs
$function$;
revoke execute on function public.ops_sales_compare_detail() from public, anon, authenticated;
grant execute on function public.ops_sales_compare_detail() to service_role;

-- public.crm_insights(p_include_related boolean)
-- Generated from the database by db/dev/export_functions.sh. Change the function here, then make the migration
-- with db/dev/make_paste.sh — see db/functions/README.md
CREATE OR REPLACE FUNCTION public.crm_insights(p_include_related boolean DEFAULT false)
 RETURNS jsonb
 LANGUAGE sql
 STABLE
 SET search_path TO 'public', 'pg_temp'
AS $function$
with
asof as (select (now() at time zone 'Asia/Tashkent')::date as d),
-- wave 5.3b: the owner as crm_queue reads it from the person link (owner_label; owner_kind named, store or left)
live as (
  select c.*, coalesce(c.assigned_owner, c.client_owner) as owner_src, q.owner_label as q_owner_label, q.owner_kind as q_owner_kind
  from crm_clients c join crm_queue q on q.client_id = c.client_id
  where c.record_state not in ('merged','deleted','to_delete')
    and (p_include_related or not c.related_party)
),
bd as (
  select l.client_id, l.record_type,
         coalesce(crm_blank(l.name_confirmed), crm_blank(l.name_colibri), crm_blank(l.name_marketing)) as display_name,
         coalesce(l.dob_confirmed, l.dob_colibri, l.dob_marketing) as bd_date,
         (l.dob_confirmed is not null) as bd_confirmed,
         crm_next_birthday(coalesce(l.dob_confirmed, l.dob_colibri, l.dob_marketing), (select d from asof)) as next_bd,
         l.abc_class, l.lifecycle_status, l.rfm_segment, l.lifetime_spend_uzs as spend,
         case when l.owner_src is null then null else coalesce(l.q_owner_label, 'Unassigned') end as owner_label
  from live l
  where coalesce(l.dob_confirmed, l.dob_colibri, l.dob_marketing) is not null and not coalesce(l.do_not_contact, false)
),
cl as (
  select l.client_id, l.abc_class, l.lifecycle_status, l.rfm_segment, l.related_party,
         l.lifetime_spend_uzs as spend, l.purchase_occasions as occ,
         l.first_purchase_at, l.last_purchase_at, l.do_not_contact,
         extract(year from l.first_purchase_at)::int as first_year,
         case when l.owner_src is null then null else coalesce(l.q_owner_label, 'Unassigned') end as owner_label,
         case l.q_owner_kind when 'store' then 'shared' else l.q_owner_kind end as owner_kind,
         l.client_id in (select client_id from bd where next_bd - (select d from asof) between 0 and 30) as bday30
  from live l
  where l.record_type = 'client' and coalesce(l.purchase_occasions, 0) > 0
),
tx as (
  select t.client_id, t.sold_at, extract(year from t.sold_at)::int as y,
         coalesce(nullif(t.brand, ''), 'Unassigned') as brand,
         coalesce(nullif(t.category, ''), 'Unassigned') as category,
         t.qty, t.net_uzs, cl.first_year
  -- wave 3.4: the brand as crm_lines gives it (the Catalogue's for a matched line)
  from crm_sale_facts t join cl on cl.client_id = t.client_id
),
per_client_brands as (
  select client_id, count(distinct brand) filter (where brand <> 'Unassigned') as nb
  from tx group by client_id
)
select jsonb_build_object(
  'as_of', (select d from asof),
  'basis', case when p_include_related then 'all' else 'retail' end,
  'last_recalculated', (select jsonb_build_object('ran_at', ran_at, 'as_of', as_of, 'trigger', trigger)
                        from crm_recompute_runs order by ran_at desc limit 1),
  'headline', (select jsonb_build_object(
      'clients', count(*),
      'spend', coalesce(sum(spend), 0),
      'active', count(*) filter (where lifecycle_status = 'Active'),
      'active_spend', coalesce(sum(spend) filter (where lifecycle_status = 'Active'), 0),
      'repeat', count(*) filter (where occ > 1),
      'priority', count(*) filter (where rfm_segment in ('Cannot lose','At risk - high value')),
      'priority_spend', coalesce(sum(spend) filter (where rfm_segment in ('Cannot lose','At risk - high value')), 0),
      'birthdays_30', (select count(*) from bd where next_bd - (select d from asof) between 0 and 30)
    ) from cl),
  'related', (select jsonb_build_object('clients', count(*), 'spend', coalesce(sum(lifetime_spend_uzs), 0))
              from crm_clients where related_party and record_type = 'client'
                and record_state not in ('merged','deleted','to_delete')),
  'grid', (select coalesce(jsonb_agg(jsonb_build_object('abc', abc_class, 'lifecycle', lifecycle_status,
              'clients', n, 'spend', s) order by abc_class, lifecycle_status), '[]')
           from (select abc_class, lifecycle_status, count(*) n, sum(spend) s from cl group by 1, 2) g),
  'segments', (select coalesce(jsonb_agg(jsonb_build_object('segment', rfm_segment, 'clients', n, 'spend', s,
              'named', named, 'shared', shared, 'left', lft, 'active', act) order by s desc), '[]')
           from (select rfm_segment, count(*) n, sum(spend) s,
                        count(*) filter (where owner_kind = 'named') named,
                        count(*) filter (where owner_kind = 'shared') shared,
                        count(*) filter (where owner_kind = 'left') lft,
                        count(*) filter (where lifecycle_status = 'Active') act
                 from cl group by 1) g),
  'owners', (select coalesce(jsonb_agg(jsonb_build_object('owner', owner, 'kind', kind, 'clients', n, 'spend', s,
              'a_class', a, 'active', act, 'at_risk', ar, 'lapsed', lp, 'dormant', dm, 'priority', pr,
              'birthdays_30', b30) order by case kind when 'named' then 0 when 'shared' then 1 else 2 end, owner), '[]')
           from (select case when owner_kind = 'left' then 'Owner has left' else owner_label end owner,
                        owner_kind kind, count(*) n, sum(spend) s,
                        count(*) filter (where abc_class = 'A') a,
                        count(*) filter (where lifecycle_status = 'Active') act,
                        count(*) filter (where lifecycle_status = 'At risk') ar,
                        count(*) filter (where lifecycle_status = 'Lapsed') lp,
                        count(*) filter (where lifecycle_status = 'Dormant') dm,
                        count(*) filter (where rfm_segment in ('Cannot lose','At risk - high value')) pr,
                        count(*) filter (where bday30) b30
                 from cl group by 1, 2) g),
  'years', (select coalesce(jsonb_agg(jsonb_build_object('year', y, 'revenue', rev, 'lines', lines, 'pieces', pcs,
              'buyers', buyers, 'new_clients', coalesce(nc.n, 0), 'new_revenue', new_rev,
              'returning_buyers', ret, 'returning_revenue', ret_rev) order by y), '[]')
           from (select y, sum(net_uzs) rev, count(*) lines, sum(qty) pcs, count(distinct client_id) buyers,
                        coalesce(sum(net_uzs) filter (where first_year = y), 0) new_rev,
                        count(distinct client_id) filter (where first_year < y) ret,
                        coalesce(sum(net_uzs) filter (where first_year < y), 0) ret_rev
                 from tx group by y) yy
           left join (select first_year, count(*) n from cl group by 1) nc on nc.first_year = yy.y),
  'frequency', (select coalesce(jsonb_agg(jsonb_build_object('bucket', b, 'clients', n, 'spend', s) order by o), '[]')
           from (select case when occ = 1 then '1' when occ = 2 then '2' when occ <= 4 then '3-4' else '5+' end b,
                        min(least(occ, 5)) o, count(*) n, sum(spend) s from cl group by 1) f),
  'brands', (select coalesce(jsonb_agg(jsonb_build_object('brand', brand, 'revenue', rev, 'lines', lines,
              'clients', n) order by rev desc), '[]')
           from (select brand, sum(net_uzs) rev, count(*) lines, count(distinct client_id) n from tx group by 1) b),
  'brand_years', (select coalesce(jsonb_agg(jsonb_build_object('brand', brand, 'year', y, 'revenue', rev)
              order by brand, y), '[]')
           from (select brand, y, sum(net_uzs) rev from tx group by 1, 2) b),
  'categories', (select coalesce(jsonb_agg(jsonb_build_object('category', category, 'revenue', rev, 'lines', lines,
              'clients', n) order by rev desc), '[]')
           from (select category, sum(net_uzs) rev, count(*) lines, count(distinct client_id) n from tx group by 1) c),
  'multi_brand', (select coalesce(jsonb_agg(jsonb_build_object('bucket', b, 'clients', n, 'spend', s) order by b), '[]')
           from (select case when coalesce(p.nb, 0) >= 3 then '3+' else coalesce(p.nb, 0)::text end b,
                        count(*) n, sum(cl.spend) s
                 from cl left join per_client_brands p using (client_id) group by 1) m),
  'brand_pairs', (select coalesce(jsonb_agg(jsonb_build_object('a', a, 'b', b, 'clients', n) order by n desc, a, b), '[]')
           from (select a, b, n from (
                   select x.brand a, y.brand b, count(distinct x.client_id) n
                   from (select distinct client_id, brand from tx where brand <> 'Unassigned') x
                   join (select distinct client_id, brand from tx where brand <> 'Unassigned') y
                     on x.client_id = y.client_id and x.brand < y.brand
                   group by 1, 2) p order by n desc, a, b limit 8) q),
  'birthdays', jsonb_build_object(
      'on_file', (select count(*) from bd),
      'confirmed', (select count(*) from bd where bd_confirmed),
      'to_confirm', (select count(*) from bd where not bd_confirmed),
      'missing', (select count(*) from live where coalesce(dob_confirmed, dob_colibri, dob_marketing) is null),
      'do_not_contact', (select count(*) from live where coalesce(dob_confirmed, dob_colibri, dob_marketing) is not null and coalesce(do_not_contact, false)),
      'by_month', (select jsonb_agg(jsonb_build_object('month', m, 'clients', coalesce(n, 0), 'spend', coalesce(s, 0), 'to_confirm', coalesce(tc, 0)) order by m)
                   from generate_series(1, 12) m
                   left join (select extract(month from bd_date)::int mm, count(*) n, sum(spend) s,
                                     count(*) filter (where not bd_confirmed) tc
                              from bd group by 1) x on x.mm = m),
      'upcoming', (select coalesce(jsonb_agg(jsonb_build_object(
                     'client_id', client_id, 'display_name', display_name, 'record_type', record_type,
                     'date', to_char(next_bd, 'YYYY-MM-DD'), 'days', next_bd - (select d from asof),
                     'owner', owner_label, 'abc', abc_class, 'lifecycle', lifecycle_status,
                     'segment', rfm_segment, 'spend', spend, 'confirmed', bd_confirmed)
                   order by next_bd, spend desc nulls last), '[]')
                   from bd where next_bd - (select d from asof) between 0 and 30)
  )
)
$function$;
revoke execute on function public.crm_insights(boolean) from public, anon, authenticated;
grant execute on function public.crm_insights(boolean) to service_role;

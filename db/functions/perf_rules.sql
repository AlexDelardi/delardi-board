-- public.perf_rules(p_actor text)
-- Generated from the database by db/dev/export_functions.sh. Change the function here, then make the migration
-- with db/dev/make_paste.sh — see db/functions/README.md
CREATE OR REPLACE FUNCTION public.perf_rules(p_actor text)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare
  v_since date := ((now() at time zone 'Asia/Tashkent')::date - interval '12 months')::date;
  v_people jsonb;
begin
  if not ops_has_right(p_actor, 'view_performance') then raise exception 'Your account cannot open Performance.'; end if;
  v_people := perf_sellers();
  return (
    with w as (
      select o.ticket_id, o.note, o.store_id, date_trunc('month', o.sold_at)::date as month, o.sold_at >= v_since as recent,
             k.basis as k_basis, nullif(btrim(k.seller), '') as k_seller,
             coalesce(nullif(btrim(k.client_id), ''), o.client_id) as client_id
        from ops_tickets o left join perf_ticket_marks k on k.ticket_id = o.ticket_id
       where o.status = 'posted' and o.source <> 'training'
    ), paid as (
      select distinct s.store_id, s.month from perf_seller_months s where s.paid_uzs is not null
    ), bw as (
      select w.store_id, w.month, w.recent,
             (select r.rule_id from perf_basis_rules r
               where (r.kind = 'client' and r.pattern = w.client_id) or (r.kind = 'note' and w.note ilike '%' || r.pattern || '%')
               order by (r.kind = 'client') desc, r.rule_id limit 1) as rule_id
        from w where w.k_basis is null
    ), bc as (
      select x.rule_id, count(*) filter (where x.recent) n, count(*) n_all,
             count(distinct (x.store_id, x.month)) filter (where pd.month is not null) n_paid
        from bw x left join paid pd on pd.store_id = x.store_id and pd.month = x.month
       where x.rule_id is not null group by x.rule_id
    ), sw as (
      select w.store_id, w.month, w.recent,
             (select r.rule_id from perf_seller_rules r where w.note ilike '%' || r.pattern || '%' order by r.rule_id limit 1) as rule_id
        from w where w.k_seller is null
    ), sc as (
      select x.rule_id, count(*) filter (where x.recent) n, count(*) n_all,
             count(distinct (x.store_id, x.month)) filter (where pd.month is not null) n_paid
        from sw x left join paid pd on pd.store_id = x.store_id and pd.month = x.month
       where x.rule_id is not null group by x.rule_id
    )
    select jsonb_build_object(
      'since', v_since,
      'can_edit', exists (select 1 from board_users u where u.name = p_actor and u.active and u.can_edit_performance),
      'people', v_people,
      'marks', (select count(*) from perf_ticket_marks),
      'marks_recent', (select count(*) from perf_ticket_marks k join ops_tickets o on o.ticket_id = k.ticket_id where o.sold_at >= v_since),
      'basis', coalesce((select jsonb_agg(jsonb_build_object('id', r.rule_id, 'kind', r.kind, 'pattern', r.pattern, 'basis', r.basis, 'note', r.note,
                   'client_name', case when r.kind = 'client' then
                       (select coalesce(nullif(btrim(c.name_confirmed), ''), nullif(btrim(c.name_colibri), ''), nullif(btrim(c.name_marketing), ''))
                          from crm_clients c where c.client_id = r.pattern) end,
                   'added_by', r.added_by, 'added_at', r.added_at, 'tickets', coalesce(bc.n, 0), 'tickets_all', coalesce(bc.n_all, 0),
                   'paid_months', coalesce(bc.n_paid, 0)) order by (r.kind = 'client') desc, r.rule_id)
                 from perf_basis_rules r left join bc on bc.rule_id = r.rule_id), '[]'::jsonb),
      'seller', coalesce((select jsonb_agg(jsonb_build_object('id', r.rule_id, 'pattern', r.pattern, 'seller', r.seller,
                   -- wave 5, slice 5.3b: the rule's person (perf_seller_rules.person_id) by label; on the list while they sell
                   -- and are switched on
                   'seller_name', coalesce(acc_seller_label(r.person_id), r.seller),
                   'on_list', r.person_id is not null and exists (select 1 from jsonb_array_elements(v_people) x where (x->>'person_id')::uuid = r.person_id),
                   'added_by', r.added_by, 'added_at', r.added_at, 'tickets', coalesce(sc.n, 0), 'tickets_all', coalesce(sc.n_all, 0),
                   'paid_months', coalesce(sc.n_paid, 0)) order by r.rule_id)
                 from perf_seller_rules r left join sc on sc.rule_id = r.rule_id), '[]'::jsonb)));
end $function$;
revoke execute on function public.perf_rules(text) from public, anon, authenticated;
grant execute on function public.perf_rules(text) to service_role;

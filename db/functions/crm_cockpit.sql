-- public.crm_cockpit(p_rep text, p_today date, p_days integer)
-- Generated from the database by db/dev/export_functions.sh. Change the function here, then make the migration
-- with db/dev/make_paste.sh — see db/functions/README.md
CREATE OR REPLACE FUNCTION public.crm_cockpit(p_rep text, p_today date DEFAULT CURRENT_DATE, p_days integer DEFAULT 230)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare
  v_key text := lower(btrim(coalesce(p_rep, ''))); v_store boolean := false; v_person uuid; v_label text;
  v_days int := greatest(coalesce(p_days, 230), 1); v jsonb;
begin
  -- Whose clients (wave 5, slice 5.3b): the store's (its label 'Shared (store)', or 'Unassigned'), or a seller's, by
  -- label (a former seller's too), else by any spelling acc_person_of reads for a person who sells. The clients are
  -- the ones crm_queue gives that owner (owner_id; the store: owner_kind 'store').
  if v_key in ('unassigned', 'shared (store)') then
    v_store := true; v_label := 'Shared (store)';
  else
    select s.person_id, s.label into v_person, v_label from acc_sellers s
     where lower(btrim(s.label)) = v_key order by s.active desc, s.person_id limit 1;
    if v_person is null and v_key <> '' then
      select s.person_id, s.label into v_person, v_label from acc_sellers s where s.person_id = acc_person_of(p_rep, 'seller');
    end if;
    if v_person is null then raise exception 'No sales rep with that name.'; end if;
  end if;
  with mine as (
    select q.client_id, q.display_name, q.record_type, q.lifetime_spend_uzs, q.last_purchase_at, q.last_contact_on, q.last_contact_channel,
           q.do_not_contact, q.related_party, q.lifecycle_status, q.abc_class, q.birth_day_any, q.birth_month_any, q.birth_confirmed,
           extract(year from coalesce(k.dob_confirmed, k.dob_colibri, k.dob_marketing))::int birth_year
      from crm_queue q join crm_clients k on k.client_id = q.client_id
     where (case when v_store then q.owner_kind = 'store' else q.owner_id = v_person end) and q.merged_into is null and k.record_state in ('open', 'confirmed', 'parked')   -- live records only
  ), raw_dates as (
    select m.client_id, m.display_name, 'birthday'::text kind, null::text label, m.birth_month_any mm, m.birth_day_any dd,
           case when m.birth_confirmed then m.birth_year end yy, m.birth_confirmed confirmed, m.do_not_contact
      from mine m where m.birth_month_any is not null and m.birth_day_any is not null
    union all
    select m.client_id, m.display_name, i.kind, i.label, i.month, i.day, i.year, true, m.do_not_contact
      from crm_important_dates i join mine m on m.client_id = i.client_id
  ), dates as (
    select r.*, o.occ, (o.occ - p_today) in_days
      from raw_dates r cross join lateral (
        select (make_date(extract(year from p_today)::int + g, r.mm, 1) + (r.dd - 1)) occ from generate_series(-1, 1) g
         where (make_date(extract(year from p_today)::int + g, r.mm, 1) + (r.dd - 1)) between p_today - 7 and p_today + 30
         order by 1 limit 1) o
  ), due as (
    select m.*, case when m.last_contact_on is null then 'never' else 'overdue' end reason, (p_today - m.last_contact_on) days_since
      from mine m
     where not m.do_not_contact and not m.related_party and (m.last_contact_on is null or p_today - m.last_contact_on >= v_days)
  ), buys as (
    select t.client_id, t.sold_at, sum(coalesce(t.qty, 1)) items, sum(coalesce(t.net_uzs, 0)) net,
           row_number() over (partition by t.client_id order by t.sold_at desc) rn
      from crm_sale_facts t join mine m on m.client_id = t.client_id   -- the sales as the screens read them (the tickets and the history)
     where t.sold_at between p_today - 75 and p_today - 2 group by t.client_id, t.sold_at
  ), follow as (
    select b.client_id, m.display_name, b.sold_at, (p_today - b.sold_at) days_since, b.items, b.net,
           case when p_today - b.sold_at >= 60 then 'two_months' when p_today - b.sold_at >= 14 then 'two_weeks' else 'two_days' end stage
      from buys b join mine m on m.client_id = b.client_id
     where b.rn = 1 and not m.do_not_contact and not m.related_party and (m.last_contact_on is null or m.last_contact_on < b.sold_at or (m.last_contact_on = b.sold_at and m.last_contact_channel = 'visit'))
  ), missed as (
    select d.id, d.client_id, m.display_name, d.asked_at, d.kind, d.brand, d.excerpt, m.do_not_contact   -- the request stays, and says so (wave 6, slice 6.7)
      from crm_missed_demand d join mine m on m.client_id = d.client_id where d.status = 'open'
  ), held as (   -- reserved for these clients, the day today or gone by (26 Dec 2026); nothing is released by itself
    select o.piece_id, o.hold_client_id client_id, m.display_name, o.hold_until, o.brand, o.serial, o.size, o.article, o.model_id, o.variant_id, x.name_en, x.name_ru
      from ops_pieces o join mine m on m.client_id = o.hold_client_id
      left join lateral cat_txn_display(o.model_id, o.variant_id, null) x on true
     where o.state = 'reserved' and o.hold_until <= p_today
  )
  select jsonb_build_object(
    'rep', v_label, 'as_of', p_today, 'days', v_days,
    'summary', jsonb_build_object(
      'clients', (select count(*) from mine), 'spend', (select coalesce(sum(lifetime_spend_uzs), 0) from mine),
      'contacted_30d', (select count(*) from mine where last_contact_on >= p_today - 30),
      'never_contacted', (select count(*) from due where reason = 'never'), 'overdue', (select count(*) from due where reason = 'overdue'),
      'dates_next_30', (select count(*) from dates where in_days >= 0), 'follow_ups', (select count(*) from follow), 'missed_open', (select count(*) from missed),
      'reservations', (select count(*) from held)),
    'dates', coalesce((select jsonb_agg(jsonb_build_object('client_id', client_id, 'name', display_name, 'kind', kind, 'label', label, 'on', occ, 'in_days', in_days,
                 'confirmed', confirmed, 'years', case when yy is not null and extract(year from occ)::int > yy then extract(year from occ)::int - yy end,
                 'do_not_contact', do_not_contact) order by in_days, display_name, kind) from dates), '[]'::jsonb),
    'to_contact_total', (select count(*) from due),
    'to_contact', coalesce((select jsonb_agg(z.j order by z.ord) from (
        select jsonb_build_object('client_id', client_id, 'name', display_name, 'reason', reason, 'days_since', days_since, 'last_contact_on', last_contact_on,
                 'last_purchase_at', last_purchase_at, 'spend', lifetime_spend_uzs, 'lifecycle', lifecycle_status, 'abc', abc_class, 'record_type', record_type) j,
               row_number() over (order by lifetime_spend_uzs desc nulls last, last_purchase_at desc nulls last, client_id) ord
          from due order by ord limit 60) z), '[]'::jsonb),
    'follow_ups', coalesce((select jsonb_agg(jsonb_build_object('client_id', client_id, 'name', display_name, 'sold_at', sold_at, 'days_since', days_since,
                 'stage', stage, 'items', items, 'net', net) order by days_since, display_name) from follow), '[]'::jsonb),
    'missed', coalesce((select jsonb_agg(jsonb_build_object('id', id, 'client_id', client_id, 'name', display_name, 'asked_at', asked_at, 'kind', kind,
                 'brand', brand, 'excerpt', excerpt, 'do_not_contact', do_not_contact) order by asked_at desc) from missed), '[]'::jsonb),
    'reservations', coalesce((select jsonb_agg(jsonb_build_object('piece_id', piece_id, 'client_id', client_id, 'name', display_name, 'until', hold_until,
                 'in_days', hold_until - p_today, 'brand', brand, 'serial', serial, 'size', size, 'article', article, 'cat_model_id', model_id, 'cat_variant_id', variant_id,
                 'cat_name_en', name_en, 'cat_name_ru', name_ru) order by hold_until, display_name, serial) from held), '[]'::jsonb))
    into v;
  return v;
end $function$;
revoke execute on function public.crm_cockpit(text, date, integer) from public, anon, authenticated;
grant execute on function public.crm_cockpit(text, date, integer) to service_role;

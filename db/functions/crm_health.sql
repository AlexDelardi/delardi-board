-- public.crm_health()
-- Generated from the database by db/dev/export_functions.sh. Change the function here, then make the migration
-- with db/dev/make_paste.sh — see db/functions/README.md
CREATE OR REPLACE FUNCTION public.crm_health()
 RETURNS jsonb
 LANGUAGE sql
 STABLE
 SET search_path TO 'public', 'pg_temp'
AS $function$
  -- wave 3.4: only the columns read here, so the queue's per-client brand count (brands_bought) is not computed
  with q as (select q.review_status, q.reviewed_at, c.name_flag, c.phone_flag, c.gender_flag, c.dob_flag
             from crm_queue q join crm_clients c using (client_id)),
  live as (select * from q where review_status not in ('merged','deleted','lead')),
  f as (
    select 'name' field, name_flag flag from live union all
    select 'phone', phone_flag from live union all
    select 'gender', gender_flag from live union all
    select 'dob', dob_flag from live
  ),
  keys(k, ord) as (values ('duplicates',1),('changed_after_check',2),('new_from_refresh',3),('shared_active',4),
                          ('no_phone',5),('no_dob',6),('initials_only',7),('brand_unassigned',8),('telegram_to_confirm',9)),
  raw as (
    select 'contact_channel' f, channel_raw v from crm_clients union all
    select 'purchase_for', purchase_for_raw from crm_clients union all
    select 'awareness_source', awareness_source_raw from crm_clients union all
    select 'online_interest', online_interest_raw from crm_clients union all
    select 'brand_preference', brand_preference_raw from crm_clients
  )
  select jsonb_build_object(
    'as_of', (now() at time zone 'Asia/Tashkent')::date,
    'status', (select jsonb_build_object(
        'records', count(*) filter (where review_status not in ('merged','deleted','lead')),
        'decision', count(*) filter (where review_status = 'decision'),
        'confirm', count(*) filter (where review_status = 'confirm'),
        'clean', count(*) filter (where review_status = 'clean'),
        'checked', count(*) filter (where review_status = 'checked'),
        'set_aside', count(*) filter (where review_status = 'set_aside'),
        'done', count(*) filter (where review_status in ('clean','checked')),
        'deleted', count(*) filter (where review_status = 'deleted'),
        'merged', count(*) filter (where review_status = 'merged'),
        'leads', count(*) filter (where review_status = 'lead'),
        'reviewed', count(*) filter (where reviewed_at is not null and review_status not in ('merged','deleted','lead')))
      from q),
    'fields', (select jsonb_object_agg(field, j) from (
        select field, jsonb_build_object(
          'settled', count(*) filter (where flag in ('agreed','client','delardi','manual','rule')),
          'conflict', count(*) filter (where flag = 'conflict'),
          'gap', count(*) filter (where flag = 'gap'),
          'none', count(*) filter (where flag = 'none' or flag is null)) j
        from f group by field) x),
    'trend', (select coalesce(jsonb_agg(jsonb_build_object('day', day, 'records', records, 'decision', decision,
                'confirm', confirm, 'done', done, 'set_aside', set_aside) order by day), '[]'::jsonb)
              from crm_health_snapshots where day >= (now() at time zone 'Asia/Tashkent')::date - 180),
    'activity', (select coalesce(jsonb_agg(jsonb_build_object('day', d, 'records', n) order by d), '[]'::jsonb) from (
        select (at at time zone 'Asia/Tashkent')::date d, count(distinct client_id) n from crm_events
        where at >= now() - interval '60 days'
          and action in ('field_resolved','field_reset','single_source_accepted','state_changed','merged_from',
                         'duplicate_cleared','note','do_not_contact_set','contact_note_set','referred_by_set',
                         'telegram_linked','telegram_rejected','missed_demand_set')
          and actor <> 'system'
        group by 1) a),
    'attention', (select jsonb_agg(jsonb_build_object('key', k, 'count', cardinality(ids),
                     'spend', (select coalesce(sum(lifetime_spend_uzs), 0) from crm_clients where client_id = any(ids))) order by ord)
                  from (select k, ord, crm_attention_ids(k) ids from keys) a),
    'lines', (select jsonb_build_object(
        'total', count(*), 'no_brand', count(*) filter (where brand = 'Unassigned'),
        'no_brand_spend', coalesce(sum(net_uzs) filter (where brand = 'Unassigned'), 0),
        'no_category', count(*) filter (where category is null or category = 'Unassigned'),
        'no_seller', count(*) filter (where advisor is null)) from crm_sale_facts),   -- wave 5.2b-2: the sales as the screens read them; wave 3.4: the brand as the CRM shows it
    'unmapped', (select count(distinct (f, v)) from raw
                 where v is not null and not exists (select 1 from crm_value_mappings m where m.field = raw.f and m.raw_value = raw.v)),
    'refresh', jsonb_build_object(
        'staged', (select jsonb_build_object('id', id, 'created_at', created_at, 'period_from', period_from, 'period_to', period_to,
                     'to_decide', summary->'to_decide')
                   from crm_import_batches where status = 'staged' order by id desc limit 1),
        'last', (select jsonb_build_object('id', id, 'decided_at', decided_at, 'period_from', period_from, 'period_to', period_to,
                   'report_date', report_date, 'applied', summary->'applied')
                 from crm_import_batches where status = 'applied' order by id desc limit 1))
  )
$function$;
revoke execute on function public.crm_health() from public, anon, authenticated;
grant execute on function public.crm_health() to service_role;

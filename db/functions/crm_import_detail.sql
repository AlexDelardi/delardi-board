-- public.crm_import_detail(p_batch bigint)
-- Generated from the database by db/dev/export_functions.sh. Change the function here, then make the migration
-- with db/dev/make_paste.sh — see db/functions/README.md
CREATE OR REPLACE FUNCTION public.crm_import_detail(p_batch bigint)
 RETURNS jsonb
 LANGUAGE sql
 STABLE
 SET search_path TO 'public', 'pg_temp'
AS $function$
  with b as (select * from crm_import_batches where id = p_batch),
  l as (select l.*, r.label seller_label from crm_import_lines l left join crm_sales_reps r on r.source_name = l.advisor
        where l.batch_id = p_batch),
  fresh as (select * from l where dup_tx_id is null),
  q as (select client_id, display_name, record_type, lifetime_spend_uzs, last_purchase_at, client_owner, review_status from crm_queue),
  ql as (select q.*, r.label owner_label from q left join crm_sales_reps r on r.source_name = q.client_owner),
  ch as (select * from crm_import_card_changes(p_batch) where (select status from b) = 'staged')
  select jsonb_build_object(
    'batch', (select jsonb_build_object('id', id, 'status', status, 'created_at', created_at, 'created_by', created_by,
                'period_from', period_from, 'period_to', period_to, 'report_date', report_date,
                'decided_at', decided_at, 'decided_by', decided_by, 'undone_at', undone_at, 'undone_by', undone_by,
                'files', (select coalesce(jsonb_agg(jsonb_build_object('kind', x->>'kind', 'name', x->>'name')), '[]'::jsonb)
                          from jsonb_array_elements(files) x where x ? 'kind'),
                'summary', summary) from b),
    'new_clients', (select coalesce(jsonb_agg(j order by j->>'first', j->>'name'), '[]'::jsonb) from (
        select jsonb_build_object('key', fl.new_key, 'name', min(btrim(fl.name_raw)), 'lines', count(*), 'spend', sum(fl.net),
          'first', min(fl.sold_at), 'last', max(fl.sold_at), 'decided', bool_or(fl.decision = 'new'),
          'seller', (array_agg(coalesce(fl.seller_label, case when fl.advisor_raw is not null then '+' end) order by fl.net desc nulls last))[1],
          'card', (select jsonb_build_object('gender', case upper(btrim(k.gender)) when 'М' then 'M' when 'M' then 'M' when 'Ж' then 'F' when 'F' then 'F' end,
                          'dob', crm_plausible_dob(k.dob, coalesce((select report_date from b), (select period_to from b))) is not null,
                          'phone', k.phone_norm is not null)
                   from crm_import_cards k where k.batch_id = p_batch and k.match = 'new_client'
                     and (k.phone_norm = min(fl.phone_norm) or k.name_key = fl.new_key
                          or crm_name_key(concat_ws(' ', k.surname, k.first_name)) = fl.new_key)
                   order by (k.phone_norm = min(fl.phone_norm)) desc nulls last, k.row_no limit 1)) j
        from fresh fl where fl.match = 'new' and coalesce(fl.decision, '') <> 'skip' group by fl.new_key) x),
    'to_decide', (select coalesce(jsonb_agg(j order by j->>'name'), '[]'::jsonb) from (
        select jsonb_build_object('name_key', fl.name_key, 'name', min(btrim(fl.name_raw)), 'lines', count(*), 'spend', sum(fl.net),
          'first', min(fl.sold_at), 'last', max(fl.sold_at), 'decision', min(fl.decision),
          'candidates', (select coalesce(jsonb_agg(jsonb_build_object('client_id', ql.client_id, 'name', ql.display_name,
                            'record_type', ql.record_type, 'spend', ql.lifetime_spend_uzs, 'last', ql.last_purchase_at,
                            'owner', coalesce(ql.owner_label, 'Unassigned'),
                            'by', case when crm_name_key(c.name_colibri) = fl.name_key then 'name' else 'phone' end)
                            order by ql.client_id), '[]'::jsonb)
                         from ql join crm_clients c using (client_id)
                         where ql.client_id in (select unnest(f2.candidates) from fresh f2 where f2.name_key = fl.name_key))) j
        from fresh fl where fl.candidates is not null group by fl.name_key) x),
    'by_phone', (select coalesce(jsonb_agg(j), '[]'::jsonb) from (
        select jsonb_build_object('client_id', fl.client_id, 'name', min(ql.display_name), 'export_name', min(btrim(fl.name_raw)),
          'lines', count(*), 'spend', sum(fl.net)) j
        from fresh fl join ql using (client_id) where fl.match = 'phone' group by fl.client_id) x),
    'added', (select coalesce(jsonb_agg(j order by (j->>'spend')::numeric desc), '[]'::jsonb) from (
        select jsonb_build_object('client_id', fl.client_id, 'name', min(ql.display_name), 'lines', count(*), 'spend', sum(fl.net),
          'last', max(fl.sold_at), 'record_type', min(ql.record_type)) j
        from fresh fl join ql using (client_id)
        where fl.match in ('name','phone','decided') and coalesce(fl.decision, '') <> 'skip' group by fl.client_id) x),
    'changes', (select coalesce(jsonb_agg(jsonb_build_object('client_id', ch.client_id, 'name', ql.display_name, 'field', ch.field,
                   'old', case when ch.field = 'phone' then null else ch.old_value end,
                   'new', case when ch.field = 'phone' then null else ch.new_value end) order by ch.field, ch.client_id), '[]'::jsonb)
                from ch left join ql using (client_id)),
    'fills', (select jsonb_build_object(
        'brand', (select coalesce(jsonb_object_agg(fill_brand, n), '{}'::jsonb) from (
                    select fill_brand, count(*) n from l where fill_brand is not null group by 1) y),
        'seller', (select count(*) from l where fill_advisor is not null))),
    'no_brand', (select coalesce(jsonb_agg(jsonb_build_object('sold_at', sold_at, 'item', left(item, 90), 'net', net,
                   'name', coalesce((select display_name from q where q.client_id = fl.client_id), btrim(name_raw)))
                   order by sold_at), '[]'::jsonb)
                 from fresh fl where brand = 'Unassigned' and coalesce(decision, '') <> 'skip'),
    'missing', (select coalesce(jsonb_agg(jsonb_build_object('client_id', t.client_id, 'name', q.display_name, 'sold_at', t.sold_at,
                   'item', left(t.item, 90), 'brand', t.brand, 'net', t.net_uzs) order by t.sold_at desc), '[]'::jsonb)
                from crm_transactions t join q using (client_id), b
                where b.status = 'staged'
                  and t.sold_at between coalesce(b.period_from, b.period_to) and b.period_to
                  and not exists (select 1 from l where l.dup_tx_id = t.id)),
    'done', case when (select status from b) in ('applied','undone') then jsonb_build_object(
        'created', (select coalesce(jsonb_agg(jsonb_build_object('client_id', x.client_id, 'name', q.display_name)
                      order by x.client_id), '[]'::jsonb)
                    from crm_import_changes x left join q using (client_id) where x.batch_id = p_batch and x.kind = 'client_created'),
        'added', (select coalesce(jsonb_agg(j order by (j->>'spend')::numeric desc), '[]'::jsonb) from (
                    select jsonb_build_object('client_id', x.client_id, 'name', min(q.display_name), 'lines', count(*),
                      'spend', coalesce(sum(t.net_uzs), 0)) j
                    from crm_import_changes x left join crm_transactions t on t.id = x.tx_id left join q on q.client_id = x.client_id
                    where x.batch_id = p_batch and x.kind = 'tx_added' group by x.client_id) y),
        'fields', (select coalesce(jsonb_agg(jsonb_build_object('client_id', x.client_id, 'name', q.display_name, 'field', x.field,
                      'old', case when x.field like 'phone%' then null else x.old_value end,
                      'new', case when x.field like 'phone%' then null else x.new_value end) order by x.id), '[]'::jsonb)
                   from crm_import_changes x left join q using (client_id) where x.batch_id = p_batch and x.kind = 'field_changed'),
        'line_fields', (select count(*) from crm_import_changes where batch_id = p_batch and kind = 'tx_field'),
        'reps_created', (select count(*) from crm_import_changes where batch_id = p_batch and kind = 'rep_created'))
      end
  )
$function$;
revoke execute on function public.crm_import_detail(bigint) from public, anon, authenticated;
grant execute on function public.crm_import_detail(bigint) to service_role;

-- public.crm_import_summary(p_batch bigint)
-- Generated from the database by db/dev/export_functions.sh. Change the function here, then make the migration
-- with db/dev/make_paste.sh — see db/functions/README.md
CREATE OR REPLACE FUNCTION public.crm_import_summary(p_batch bigint)
 RETURNS jsonb
 LANGUAGE sql
 STABLE
 SET search_path TO 'public', 'pg_temp'
AS $function$
  with b as (select * from crm_import_batches where id = p_batch),
  l as (select * from crm_import_lines where batch_id = p_batch),
  fresh as (select * from l where dup_tx_id is null and coalesce(decision, '') <> 'skip'),
  missing as (
    select t.* from crm_transactions t, b
    where t.sold_at between coalesce(b.period_from, b.period_to) and b.period_to
      and not exists (select 1 from l where l.dup_tx_id = t.id)
      and t.import_batch is distinct from p_batch
  ),
  ch as (select * from crm_import_card_changes(p_batch))
  select jsonb_build_object(
    'period_from', (select period_from from b), 'period_to', (select period_to from b),
    'report_date', (select report_date from b),
    'lines', (select count(*) from l),
    'known_lines', (select count(*) from l where dup_tx_id is not null),
    'added', jsonb_build_object(
      'lines', (select count(*) from fresh where client_id is not null and match <> 'new'),
      'spend', (select coalesce(sum(net), 0) from fresh where client_id is not null and match <> 'new'),
      'clients', (select count(distinct client_id) from fresh where client_id is not null and match <> 'new')),
    'new_clients', jsonb_build_object(
      'clients', (select count(distinct new_key) from fresh where match = 'new'),
      'lines', (select count(*) from fresh where match = 'new'),
      'spend', (select coalesce(sum(net), 0) from fresh where match = 'new')),
    'to_decide', jsonb_build_object(
      'lines', (select count(*) from fresh where match = 'ambiguous'),
      'names', (select count(distinct name_key) from fresh where match = 'ambiguous')),
    'skipped', (select count(*) from l where decision = 'skip' and dup_tx_id is null),
    'by_phone', (select count(distinct client_id) from fresh where match = 'phone'),
    'no_brand', (select count(*) from fresh where brand = 'Unassigned'),
    'no_seller', (select count(*) from fresh where advisor is null),
    'missing_from_export', jsonb_build_object('lines', (select count(*) from missing),
                                              'spend', (select coalesce(sum(net_uzs), 0) from missing)),
    'cards', jsonb_build_object(
      'total', (select count(*) from crm_import_cards where batch_id = p_batch),
      'matched', (select count(*) from crm_import_cards where batch_id = p_batch and match in ('phone','name')),
      'new_client', (select count(*) from crm_import_cards where batch_id = p_batch and match = 'new_client'),
      'unmatched', (select count(*) from crm_import_cards where batch_id = p_batch and match = 'none'),
      'ambiguous', (select count(*) from crm_import_cards where batch_id = p_batch and match = 'ambiguous')),
    'changes', (select coalesce(jsonb_object_agg(field, n), '{}'::jsonb) from (select field, count(*) n from ch group by field) x),
    'fills', jsonb_build_object(
      'brand', (select count(*) from l where fill_brand is not null),
      'seller', (select count(*) from l where fill_advisor is not null)),
    'unknown_sellers', (select count(distinct advisor_raw) from l where advisor is null and advisor_raw is not null),
    'sales_rows', (select count(*) from crm_import_sales where batch_id = p_batch),
    'sales_used', (select count(*) from crm_import_sales where batch_id = p_batch and used)
  )
$function$;
revoke execute on function public.crm_import_summary(bigint) from public, anon, authenticated;
grant execute on function public.crm_import_summary(bigint) to service_role;

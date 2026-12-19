-- public.crm_attention_ids(p_key text)
-- Generated from the database by db/dev/export_functions.sh. Change the function here, then make the migration
-- with db/dev/make_paste.sh — see db/functions/README.md
CREATE OR REPLACE FUNCTION public.crm_attention_ids(p_key text)
 RETURNS text[]
 LANGUAGE sql
 STABLE
 SET search_path TO 'public', 'pg_temp'
AS $function$
  -- wave 3.4: only the columns read here, so the queue's per-client brand count (brands_bought) is not computed
  with q as (select client_id, review_status, record_type, related_party, lifecycle_status, client_owner, display_name
             from crm_queue where review_status not in ('merged','deleted')),
  reps as (select source_name from crm_sales_reps where active),
  dup as (
    select e.client_id, m[1] other
    from crm_events e, regexp_matches(coalesce(e.note, ''), '\m((?:DLD|PRS)-\d{3,4})\M', 'g') m
    where e.action = 'duplicate_suspect' and m[1] <> e.client_id
  ), dup_open as (
    select d.client_id, d.other from dup d
    where not exists (select 1 from crm_events x where x.action = 'duplicate_cleared'
                        and ((x.client_id = d.client_id and x.new_value = d.other) or (x.client_id = d.other and x.new_value = d.client_id)))
      and exists (select 1 from q where q.client_id = d.client_id)
      and exists (select 1 from q where q.client_id = d.other)
  ), resolved as (
    select client_id, field, max(at) at from crm_events where action = 'field_resolved' group by 1, 2
  ), last_applied as (
    select max(id) id from crm_import_batches where status = 'applied'
  )
  select coalesce(array_agg(distinct id order by id), '{}') from (
    select client_id id from dup_open where p_key = 'duplicates'
    union all select other from dup_open where p_key = 'duplicates'
    union all
    select e.client_id from crm_events e join resolved r on r.client_id = e.client_id and r.field = e.field and e.at > r.at
    where p_key = 'changed_after_check' and e.action = 'colibri_changed'
      and exists (select 1 from q where q.client_id = e.client_id)
    union all
    select q.client_id from q join crm_clients c using (client_id), last_applied la
    where p_key = 'new_from_refresh' and c.created_by_batch = la.id and q.review_status in ('decision','confirm')
    union all
    select q.client_id from q
    where p_key = 'shared_active' and q.record_type = 'client' and not q.related_party
      and q.lifecycle_status in ('Active','At risk')
      and (q.client_owner is null or q.client_owner = 'Unassigned' or q.client_owner not in (select source_name from reps))
    union all
    select q.client_id from q join crm_clients c using (client_id)
    where p_key = 'no_phone' and q.record_type = 'client' and c.phone_flag = 'none' and crm_blank(c.phone_telegram) is null
    union all
    select q.client_id from q join crm_clients c using (client_id)
    where p_key = 'no_dob' and q.record_type = 'client' and c.dob_flag = 'none'
    union all
    select q.client_id from q
    where p_key = 'initials_only' and q.review_status <> 'lead' and coalesce(q.display_name, '') !~ '[[:alpha:]]{3,}'
    union all
    select distinct t.client_id from crm_sale_facts t join q using (client_id)   -- wave 3.4: the brand as the CRM shows it
    where p_key = 'brand_unassigned' and t.brand = 'Unassigned'
    union all
    select s.id from crm_telegram_chats ch, unnest(ch.suggested_ids) s(id)
    where p_key = 'telegram_to_confirm' and ch.link_status = 'suggested' and exists (select 1 from q where q.client_id = s.id)
  ) x
$function$;
revoke execute on function public.crm_attention_ids(text) from public, anon, authenticated;
grant execute on function public.crm_attention_ids(text) to service_role;

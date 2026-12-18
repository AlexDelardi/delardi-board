-- public.crm_telegram_summary()
-- Generated from the database by db/dev/export_functions.sh. Change the function here, then make the migration
-- with db/dev/make_paste.sh — see db/functions/README.md
CREATE OR REPLACE FUNCTION public.crm_telegram_summary()
 RETURNS jsonb
 LANGUAGE sql
 STABLE
 SET search_path TO 'public', 'pg_temp'
AS $function$
  with ch as (select * from crm_telegram_chats),
  md as (select * from crm_missed_demand),
  today as (select (now() at time zone 'Asia/Tashkent')::date d),
  lead as (
    select c.*, (select d from today) - c.last_client_message as age
    from ch c join crm_queue q on q.client_id = c.client_id
    where c.link_status = 'lead' and q.review_status = 'lead')
  select jsonb_build_object(
    'as_of', (select max(as_of) from ch),
    'chats', (select count(*) from ch),
    'linked', (select count(*) from ch where link_status in ('phone','confirmed')),
    'to_confirm', (select count(*) from ch where link_status = 'suggested'),
    'leads', (select jsonb_build_object(
        'total', count(*),
        'hot', count(*) filter (where not purchase_signal and age <= 30),
        'warm', count(*) filter (where not purchase_signal and age between 31 and 180),
        'cold', count(*) filter (where not purchase_signal and (age > 180 or age is null)),
        'buyers', count(*) filter (where purchase_signal),
        'with_phone', count(*) filter (where phone is not null)) from lead),
    'missed', (select jsonb_build_object(
        'total', count(*), 'open', count(*) filter (where status = 'open'),
        'clients', count(distinct telegram_id),
        'in_file', count(distinct client_id),
        'first', min(asked_at)::date, 'last', max(asked_at)::date) from md),
    'by_kind', (select coalesce(jsonb_agg(jsonb_build_object('kind', kind, 'requests', n, 'clients', k, 'in_file', f, 'open', o) order by n desc), '[]'::jsonb)
        from (select kind, count(*) n, count(distinct telegram_id) k, count(distinct client_id) f, count(*) filter (where status = 'open') o
              from md group by kind) x),
    'not_carried', (select coalesce(jsonb_agg(jsonb_build_object('brand', brand, 'requests', n, 'clients', k, 'in_file', f) order by n desc, brand), '[]'::jsonb)
        from (select brand, count(*) n, count(distinct telegram_id) k, count(distinct client_id) f from md where kind = 'not_carried' group by brand) x),
    'brands_asked', (select coalesce(jsonb_agg(jsonb_build_object('brand', brand, 'requests', n) order by n desc, brand), '[]'::jsonb)
        from (select brand, count(*) n from md where kind <> 'not_carried' and brand is not null group by brand) x),
    'by_year', (select coalesce(jsonb_agg(jsonb_build_object('year', y, 'requests', n, 'late', l) order by y), '[]'::jsonb)
        from (select extract(year from asked_at)::int y, count(*) filter (where kind <> 'late_reply') n, count(*) filter (where kind = 'late_reply') l
              from md group by 1) x)
  )
$function$;
revoke execute on function public.crm_telegram_summary() from public, anon, authenticated;
grant execute on function public.crm_telegram_summary() to service_role;

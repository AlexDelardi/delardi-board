-- public.crm_export_rows(p_ids text[], p_phones boolean)
-- Generated from the database by db/dev/export_functions.sh. Change the function here, then make the migration
-- with db/dev/make_paste.sh — see db/functions/README.md
CREATE OR REPLACE FUNCTION public.crm_export_rows(p_ids text[], p_phones boolean DEFAULT true)
 RETURNS TABLE(sort_ord integer, client_id text, display_name text, phone_main text, phones_other text[], birth_day integer, birth_month integer, birth_year integer, birth_confirmed boolean, client_owner text, record_type text, review_status text, abc_class text, rfm_segment text, lifecycle_status text, lifetime_spend_uzs numeric, purchase_occasions integer, first_purchase_at date, last_purchase_at date, last_contact_on date, last_contact_by text, last_contact_channel text, do_not_contact boolean, in_telegram boolean, added_by_hand boolean, how_met text, related_party boolean)
 LANGUAGE sql
 STABLE
 SET search_path TO 'public', 'pg_temp'
AS $function$
  with src as (
    select q.*, c.dob_confirmed, c.dob_colibri, c.dob_marketing,
           c.phone_confirmed, c.phone_colibri, c.phone_marketing, c.phone_telegram
    from crm_queue q join crm_clients c using (client_id)
    where q.client_id = any(p_ids)
      and coalesce(q.review_status, '') not in ('merged', 'deleted')
  ),
  listed as (
    select s.client_id, t.n, t.ord
    from src s,
    lateral unnest(
      array[coalesce(s.phone_confirmed, '')]
      || string_to_array(coalesce(s.phone_colibri, ''), ';')
      || array[coalesce(s.phone_marketing, ''), coalesce(s.phone_telegram, '')]
    ) with ordinality as t(n, ord)
  ),
  cleaned as (
    select client_id, btrim(n) as n, regexp_replace(n, '\D', '', 'g') as d, ord
    from listed where length(regexp_replace(n, '\D', '', 'g')) >= 7
  ),
  uniq as (
    select distinct on (client_id, d) client_id, n, ord from cleaned order by client_id, d, ord
  ),
  ranked as (
    select client_id, n, ord, row_number() over (partition by client_id order by ord) as rn from uniq
  ),
  phones as (
    select client_id,
           max(n) filter (where rn = 1) as phone_main,
           array_remove(array_agg(n order by ord) filter (where rn > 1), null) as phones_other
    from ranked group by client_id
  ),
  bd as (
    select client_id, coalesce(dob_confirmed, dob_colibri, dob_marketing) as d,
           (dob_confirmed is not null) as conf
    from src
  )
  select
    array_position(p_ids, s.client_id)::int,
    s.client_id, s.display_name,
    case when p_phones then p.phone_main end,
    case when p_phones then coalesce(p.phones_other, '{}') end,
    extract(day from bd.d)::int, extract(month from bd.d)::int,
    case when bd.d is null then null else extract(year from bd.d)::int end,
    bd.conf,
    -- the owner's label (wave 5, slice 5.3b: crm_queue reads it from the person link); 'Unassigned' for a name that is
    -- no seller, as the service labelled it before
    case when s.client_owner is not null then coalesce(s.owner_label, 'Unassigned') end, s.record_type, s.review_status,
    s.abc_class, s.rfm_segment, s.lifecycle_status,
    s.lifetime_spend_uzs, s.purchase_occasions,
    s.first_purchase_at, s.last_purchase_at,
    s.last_contact_on, s.last_contact_by, s.last_contact_channel,
    coalesce(s.do_not_contact, false), coalesce(s.in_telegram, false),
    coalesce(s.added_by_hand, false), s.how_met, coalesce(s.related_party, false)
  from src s
  left join phones p using (client_id)
  left join bd using (client_id)
  order by 1
$function$;
revoke execute on function public.crm_export_rows(text[], boolean) from public, anon, authenticated;
grant execute on function public.crm_export_rows(text[], boolean) to service_role;

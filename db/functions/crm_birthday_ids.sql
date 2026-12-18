-- public.crm_birthday_ids(p_days integer)
-- Generated from the database by db/dev/export_functions.sh. Change the function here, then make the migration
-- with db/dev/make_paste.sh — see db/functions/README.md
CREATE OR REPLACE FUNCTION public.crm_birthday_ids(p_days integer)
 RETURNS text[]
 LANGUAGE sql
 STABLE
 SET search_path TO 'public', 'pg_temp'
AS $function$
  with t as (select (now() at time zone 'Asia/Tashkent')::date as d),
  c as (
    select q.client_id, coalesce(cl.dob_confirmed, cl.dob_colibri, cl.dob_marketing) as dob,
           extract(year from age(t.d, coalesce(cl.dob_confirmed, cl.dob_colibri, cl.dob_marketing)))::int as y, t.d
    from crm_queue q join crm_clients cl using (client_id), t
    where coalesce(cl.dob_confirmed, cl.dob_colibri, cl.dob_marketing) is not null
      and q.review_status not in ('merged','deleted')
  ), n as (
    select client_id, d,
           case when (dob + make_interval(years => y))::date = d then d
                else (dob + make_interval(years => y + 1))::date end as next_bd
    from c
  )
  select coalesce(array_agg(client_id order by next_bd, client_id), '{}')
  from n where next_bd - d between 0 and greatest(0, least(p_days, 366))
$function$;
revoke execute on function public.crm_birthday_ids(integer) from public, anon, authenticated;
grant execute on function public.crm_birthday_ids(integer) to service_role;

-- public.crm_apply_survivorship(p_actor text)
-- Generated from the database by db/dev/export_functions.sh. Change the function here, then make the migration
-- with db/dev/make_paste.sh — see db/functions/README.md
CREATE OR REPLACE FUNCTION public.crm_apply_survivorship(p_actor text DEFAULT 'system'::text)
 RETURNS TABLE(fld text, n_agreed integer, n_gap integer, n_conflict integer, n_empty integer)
 LANGUAGE plpgsql
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare v_rows int;
begin
  update public.crm_clients c set
    name_flag = s.f,
    name_confirmed = case when s.f = 'agreed' then public.crm_blank(c.name_colibri) end
  from (
    select client_id,
           case
             when public.crm_blank(name_colibri) is null
              and public.crm_blank(name_marketing) is null then 'none'
             when public.crm_blank(name_marketing) is null then 'gap'
             when public.crm_blank(name_colibri)   is null then 'gap'
             when public.crm_name_agrees(name_colibri, name_marketing) then 'agreed'
             else 'conflict'
           end as f
    from public.crm_clients
  ) s
  where s.client_id = c.client_id
    and c.name_flag in ('none','agreed','gap','conflict');

  update public.crm_clients c set
    phone_flag = s.f,
    phone_confirmed = case when s.f = 'agreed' then public.crm_blank(c.phone_marketing) end
  from (
    select client_id,
           case
             when public.crm_blank(phone_colibri) is null
              and public.crm_blank(phone_marketing) is null then 'none'
             when public.crm_blank(phone_marketing) is null then 'gap'
             when public.crm_blank(phone_colibri)   is null then 'gap'
             when public.crm_contains(phone_colibri, phone_marketing) then 'agreed'
             else 'conflict'
           end as f
    from public.crm_clients
  ) s
  where s.client_id = c.client_id
    and c.phone_flag in ('none','agreed','gap','conflict');

  update public.crm_clients c set
    gender_flag = s.f,
    gender_confirmed = case when s.f = 'agreed' then public.crm_blank(c.gender_colibri) end
  from (
    select client_id,
           case
             when public.crm_blank(gender_colibri) is null
              and public.crm_blank(gender_marketing) is null then 'none'
             when public.crm_blank(gender_marketing) is null then 'gap'
             when public.crm_blank(gender_colibri)   is null then 'gap'
             when gender_colibri = gender_marketing then 'agreed'
             else 'conflict'
           end as f
    from public.crm_clients
  ) s
  where s.client_id = c.client_id
    and c.gender_flag in ('none','agreed','gap','conflict');

  update public.crm_clients c set
    dob_flag = s.f,
    dob_confirmed = case when s.f = 'agreed' then c.dob_colibri end
  from (
    select client_id,
           case
             when dob_colibri is null and dob_marketing is null then 'none'
             when dob_marketing is null then 'gap'
             when dob_colibri   is null then 'gap'
             when dob_colibri = dob_marketing then 'agreed'
             else 'conflict'
           end as f
    from public.crm_clients
  ) s
  where s.client_id = c.client_id
    and c.dob_flag in ('none','agreed','gap','conflict');

  select count(*) into v_rows from public.crm_clients;
  insert into public.crm_events (client_id, actor, action, note)
  values (null, p_actor, 'survivorship_pass', v_rows || ' records evaluated');

  return query
  select x.nm,
         count(*) filter (where x.f='agreed')::int,
         count(*) filter (where x.f='gap')::int,
         count(*) filter (where x.f='conflict')::int,
         count(*) filter (where x.f='none')::int
  from public.crm_clients c
  cross join lateral (values
      ('name',c.name_flag),('phone',c.phone_flag),
      ('gender',c.gender_flag),('dob',c.dob_flag)
  ) as x(nm,f)
  group by x.nm order by x.nm;
end $function$;
revoke execute on function public.crm_apply_survivorship(text) from public, anon, authenticated;
grant execute on function public.crm_apply_survivorship(text) to service_role;

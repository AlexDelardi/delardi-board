-- public.crm_recompute_flags(p_id text)
-- Generated from the database by db/dev/export_functions.sh. Change the function here, then make the migration
-- with db/dev/make_paste.sh — see db/functions/README.md
CREATE OR REPLACE FUNCTION public.crm_recompute_flags(p_id text)
 RETURNS void
 LANGUAGE plpgsql
 SET search_path TO 'public', 'pg_temp'
AS $function$
begin
  update crm_clients c set
    name_flag = f2.f,
    name_confirmed = case when f2.f = 'agreed' then crm_blank(c.name_colibri) end
  from (select case
      when crm_blank(name_colibri) is null and crm_blank(name_marketing) is null then 'none'
      when crm_blank(name_marketing) is null or crm_blank(name_colibri) is null then 'gap'
      when crm_name_agrees(name_colibri, name_marketing) then 'agreed' else 'conflict' end as f
    from crm_clients where client_id = p_id) f2
  where c.client_id = p_id and c.name_flag in ('none','agreed','gap','conflict');

  update crm_clients c set
    phone_flag = f2.f,
    phone_confirmed = case when f2.f = 'agreed' then crm_blank(c.phone_marketing) end
  from (select case
      when crm_blank(phone_colibri) is null and crm_blank(phone_marketing) is null then 'none'
      when crm_blank(phone_marketing) is null or crm_blank(phone_colibri) is null then 'gap'
      when crm_contains(phone_colibri, phone_marketing) then 'agreed' else 'conflict' end as f
    from crm_clients where client_id = p_id) f2
  where c.client_id = p_id and c.phone_flag in ('none','agreed','gap','conflict');

  update crm_clients c set
    gender_flag = f2.f,
    gender_confirmed = case when f2.f = 'agreed' then crm_blank(c.gender_colibri) end
  from (select case
      when crm_blank(gender_colibri) is null and crm_blank(gender_marketing) is null then 'none'
      when crm_blank(gender_marketing) is null or crm_blank(gender_colibri) is null then 'gap'
      when gender_colibri = gender_marketing then 'agreed' else 'conflict' end as f
    from crm_clients where client_id = p_id) f2
  where c.client_id = p_id and c.gender_flag in ('none','agreed','gap','conflict');

  update crm_clients c set
    dob_flag = f2.f,
    dob_confirmed = case when f2.f = 'agreed' then c.dob_colibri end
  from (select case
      when dob_colibri is null and dob_marketing is null then 'none'
      when dob_marketing is null or dob_colibri is null then 'gap'
      when dob_colibri = dob_marketing then 'agreed' else 'conflict' end as f
    from crm_clients where client_id = p_id) f2
  where c.client_id = p_id and c.dob_flag in ('none','agreed','gap','conflict');
end $function$;
revoke execute on function public.crm_recompute_flags(text) from public, anon, authenticated;
grant execute on function public.crm_recompute_flags(text) to service_role;

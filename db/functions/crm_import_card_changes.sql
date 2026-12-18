-- public.crm_import_card_changes(p_batch bigint)
-- Generated from the database by db/dev/export_functions.sh. Change the function here, then make the migration
-- with db/dev/make_paste.sh — see db/functions/README.md
CREATE OR REPLACE FUNCTION public.crm_import_card_changes(p_batch bigint)
 RETURNS TABLE(client_id text, field text, old_value text, new_value text)
 LANGUAGE sql
 STABLE
 SET search_path TO 'public', 'pg_temp'
AS $function$
  with b as (select coalesce(report_date, (now() at time zone 'Asia/Tashkent')::date) asof from crm_import_batches where id = p_batch),
  k as (
    select k.client_id as cid, count(*) n,
           array_agg(distinct k.phone_norm) filter (where k.phone_norm is not null) phones,
           array_agg(distinct crm_plausible_dob(k.dob, b.asof)) filter (where crm_plausible_dob(k.dob, b.asof) is not null) dobs,
           count(*) filter (where crm_plausible_dob(k.dob, b.asof) is not null) n_dob,
           array_agg(distinct case upper(btrim(k.gender)) when 'М' then 'M' when 'M' then 'M' when 'Ж' then 'F' when 'F' then 'F' end)
             filter (where upper(btrim(k.gender)) in ('М','M','Ж','F')) genders,
           count(*) filter (where upper(btrim(k.gender)) in ('М','M','Ж','F')) n_gender,
           array_agg(distinct btrim(k.patronymic)) filter (where nullif(btrim(k.patronymic), '') is not null) patrs,
           count(*) filter (where nullif(btrim(k.patronymic), '') is not null) n_patr
    from crm_import_cards k, b
    where k.batch_id = p_batch and k.match in ('phone','name') and k.client_id is not null
    group by k.client_id
  ), c as (
    select c.client_id as id, c.phone_colibri, c.dob_colibri, c.gender_colibri, c.patronymic,
           crm_phones_of(c.phone_colibri, null, null, null) old_phones,
           k.n, k.phones, k.dobs, k.n_dob, k.genders, k.n_gender, k.patrs, k.n_patr
    from crm_clients c join k on k.cid = c.client_id
  )
  select id, 'phone', phone_colibri,
         array_to_string(array(select p from unnest(old_phones) p where p = any(phones)) ||
                         array(select p from unnest(phones) p where not p = any(old_phones)), '; ')
  from c where phones is not null and not (phones <@ old_phones and old_phones <@ phones)
  union all
  select id, 'dob', dob_colibri::text, dobs[1]::text
  from c where n_dob = n and cardinality(dobs) = 1 and dob_colibri is distinct from dobs[1]
  union all
  select id, 'gender', gender_colibri, genders[1]
  from c where n_gender = n and cardinality(genders) = 1 and gender_colibri is distinct from genders[1]
  union all
  select id, 'patronymic', patronymic, patrs[1]
  from c where n_patr = n and cardinality(patrs) = 1 and nullif(btrim(patronymic), '') is null
  union all
  select l.client_id, 'name', cc.name_colibri, min(btrim(l.name_raw))
  from crm_import_lines l join crm_clients cc on cc.client_id = l.client_id
  where l.batch_id = p_batch and l.match = 'phone' and l.dup_tx_id is null
    and crm_name_key(cc.name_colibri) is distinct from l.name_key
  group by l.client_id, cc.name_colibri
$function$;
revoke execute on function public.crm_import_card_changes(bigint) from public, anon, authenticated;
grant execute on function public.crm_import_card_changes(bigint) to service_role;

-- public.crm_import_prepare(p_batch bigint)
-- Generated from the database by db/dev/export_functions.sh. Change the function here, then make the migration
-- with db/dev/make_paste.sh — see db/functions/README.md
CREATE OR REPLACE FUNCTION public.crm_import_prepare(p_batch bigint)
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare b crm_import_batches%rowtype; v_summary jsonb;
begin
  select * into b from crm_import_batches where id = p_batch for update;
  if not found then perform crm_fail('No such refresh.'); end if;
  if b.status <> 'staged' then perform crm_fail('This refresh has already been decided.'); end if;

  update crm_import_lines set phone_norm = null, advisor = null, advisor_raw = null, brand = null, category = null,
    client_id = null, match = null, candidates = null, new_key = null, dup_tx_id = null, fill_brand = null, fill_advisor = null
  where batch_id = p_batch;
  update crm_import_sales set used = false where batch_id = p_batch;
  update crm_import_cards set client_id = null, match = null where batch_id = p_batch;

  update crm_import_lines l set phone_norm = x.phone
  from (select name_key, min(phone_norm) phone from crm_import_buyers
        where batch_id = p_batch and phone_norm is not null
        group by name_key having count(distinct phone_norm) = 1) x
  where l.batch_id = p_batch and l.name_key = x.name_key;

  with recs as (
    select c.client_id, coalesce(case when c.record_state = 'merged' then c.merged_into end, c.client_id) as target,
           c.record_state, crm_name_key(c.name_colibri) as nk,
           crm_phones_of(c.phone_colibri, c.phone_marketing, c.phone_confirmed, c.match_phone) as phones
    from crm_clients c
  ), keyphones as (
    select name_key, array_agg(distinct phone_norm) phones from crm_import_buyers
    where batch_id = p_batch and phone_norm is not null group by name_key
  ), keys as (
    select distinct l.name_key from crm_import_lines l where l.batch_id = p_batch
  ), cand as (
    select k.name_key,
      array(select distinct r.target from recs r where r.nk = k.name_key and r.record_state not in ('deleted','to_delete')) as by_name,
      array(select distinct r.target from recs r, keyphones kp
            where kp.name_key = k.name_key and r.record_state not in ('deleted','to_delete') and r.phones && kp.phones) as by_phone,
      exists (select 1 from recs r where r.nk = k.name_key and r.record_state in ('deleted','to_delete')) as hits_deleted
    from keys k
  )
  update crm_import_lines l set
    client_id = case
      when cardinality(c.by_name) = 1 and (cardinality(c.by_phone) = 0 or c.by_phone = c.by_name) then c.by_name[1]
      when cardinality(c.by_name) = 0 and cardinality(c.by_phone) = 1 then c.by_phone[1] end,
    match = case
      when cardinality(c.by_name) = 1 and (cardinality(c.by_phone) = 0 or c.by_phone = c.by_name) then 'name'
      when cardinality(c.by_name) = 0 and cardinality(c.by_phone) = 1 then 'phone'
      when cardinality(c.by_name) = 0 and cardinality(c.by_phone) = 0 and not c.hits_deleted then 'new'
      else 'ambiguous' end,
    candidates = case when not (cardinality(c.by_name) = 1 and (cardinality(c.by_phone) = 0 or c.by_phone = c.by_name))
                       and not (cardinality(c.by_name) = 0 and cardinality(c.by_phone) <= 1)
                      then array(select distinct x from unnest(c.by_name || c.by_phone) x) end
  from cand c
  where l.batch_id = p_batch and l.name_key = c.name_key;
  update crm_import_lines set candidates = '{}' where batch_id = p_batch and match = 'ambiguous' and candidates is null;
  update crm_import_lines set client_id = case when decision in ('new','skip') then null else decision end,
         match = case when decision = 'new' then 'new' when decision = 'skip' then 'ambiguous' else 'decided' end
  where batch_id = p_batch and match = 'ambiguous' and decision is not null;
  update crm_import_lines set new_key = coalesce(name_key, 'row' || row_no) where batch_id = p_batch and match = 'new';

  with l as (
    select row_no, coalesce(client_id, x.cand) as cid, sold_at, qty, net, gross, coalesce(btrim(article), '') art
    from crm_import_lines il
    left join lateral unnest(case when il.match = 'ambiguous' then il.candidates end) as x(cand) on true
    where il.batch_id = p_batch and (il.client_id is not null or il.match = 'ambiguous')
  ), ln as (
    select *, row_number() over (partition by cid, sold_at, qty, net, gross, art order by row_no) rn from l
  ), t as (
    select id, client_id cid, sold_at, qty, net_uzs net, gross_uzs gross, coalesce(btrim(article), '') art,
           row_number() over (partition by client_id, sold_at, qty, net_uzs, gross_uzs, coalesce(btrim(article), '') order by id) rn
    from crm_transactions
  ), m as (
    select distinct on (ln.row_no) ln.row_no, ln.cid, t.id
    from ln join t using (cid, sold_at, qty, net, gross, art, rn)
    order by ln.row_no, t.id
  )
  update crm_import_lines il set dup_tx_id = m.id,
    client_id = coalesce(il.client_id, m.cid),
    match = case when il.match = 'ambiguous' then 'decided' else il.match end
  from m where il.batch_id = p_batch and il.row_no = m.row_no;

  with s as (
    select row_no, sold_at, regexp_replace(btrim(article), '\s+[A-Z]{2}$', '') art, qty, seller, brand_raw,
           row_number() over (partition by sold_at, regexp_replace(btrim(article), '\s+[A-Z]{2}$', ''), qty order by row_no) rn
    from crm_import_sales where batch_id = p_batch
  ), l as (
    select row_no, sold_at, btrim(article) art, qty,
           row_number() over (partition by sold_at, btrim(article), qty order by row_no) rn
    from crm_import_lines where batch_id = p_batch
  ), m as (
    select l.row_no, s.row_no srow, s.seller, s.brand_raw from l join s using (sold_at, art, qty, rn)
  ), u as (
    update crm_import_sales s set used = true from m where s.batch_id = p_batch and s.row_no = m.srow returning s.row_no
  )
  update crm_import_lines il set advisor_raw = nullif(m.seller, ''), advisor = crm_rep_source(nullif(m.seller, '')),
         brand = crm_brand_canon(nullif(m.brand_raw, ''))
  from m where il.batch_id = p_batch and il.row_no = m.row_no;

  update crm_import_lines il set
    fill_brand = case when t.brand = 'Unassigned' and il.brand is not null then il.brand end,
    fill_advisor = case when t.advisor is null then il.advisor end
  from crm_transactions t
  where il.batch_id = p_batch and il.dup_tx_id = t.id;

  update crm_import_lines il set
    brand = coalesce(
      (select t.brand from crm_transactions t where btrim(t.article) = btrim(il.article) and t.brand <> 'Unassigned'
       group by t.brand order by count(*) desc limit 1),
      il.brand, crm_guess_brand(il.item), 'Unassigned'),
    category = coalesce(
      (select t.category from crm_transactions t where btrim(t.article) = btrim(il.article) and t.category <> 'Unassigned'
       group by t.category order by count(*) desc limit 1),
      crm_guess_category(il.item))
  where il.batch_id = p_batch and il.dup_tx_id is null;

  with recs as (
    select c.client_id, crm_name_key(c.name_colibri) nk,
           crm_phones_of(c.phone_colibri, null, null, null) phones
    from crm_clients c where c.record_state not in ('merged','deleted','to_delete')
  ), ph as (
    select k.row_no, array(select distinct r.client_id from recs r where k.phone_norm = any(r.phones)) ids
    from crm_import_cards k where k.batch_id = p_batch
  ), nm as (
    select k.row_no, array(select distinct r.client_id from recs r
                           where r.nk in (k.name_key, crm_name_key(concat_ws(' ', k.surname, k.first_name)))) ids
    from crm_import_cards k where k.batch_id = p_batch
  )
  update crm_import_cards k set
    client_id = case when cardinality(ph.ids) = 1 then ph.ids[1]
                     when cardinality(ph.ids) > 1 and cardinality(array(select unnest(ph.ids) intersect select unnest(nm.ids))) = 1
                       then (array(select unnest(ph.ids) intersect select unnest(nm.ids)))[1]
                     when cardinality(ph.ids) = 0 and cardinality(nm.ids) = 1 then nm.ids[1] end,
    match = case when cardinality(ph.ids) = 1 then 'phone'
                 when cardinality(ph.ids) > 1 and cardinality(array(select unnest(ph.ids) intersect select unnest(nm.ids))) = 1 then 'phone'
                 when cardinality(ph.ids) = 0 and cardinality(nm.ids) = 1 then 'name'
                 when cardinality(ph.ids) + cardinality(nm.ids) = 0 then 'none' else 'ambiguous' end
  from ph join nm using (row_no)
  where k.batch_id = p_batch and k.row_no = ph.row_no;
  update crm_import_cards k set match = 'new_client'
  where k.batch_id = p_batch and k.match = 'none'
    and exists (select 1 from crm_import_lines l where l.batch_id = p_batch and l.match = 'new'
                and (l.phone_norm = k.phone_norm or l.name_key in (k.name_key, crm_name_key(concat_ws(' ', k.surname, k.first_name)))));

  v_summary := crm_import_summary(p_batch);
  update crm_import_batches set summary = v_summary where id = p_batch;
  return v_summary;
end $function$;
revoke execute on function public.crm_import_prepare(bigint) from public, anon, authenticated;
grant execute on function public.crm_import_prepare(bigint) to service_role;

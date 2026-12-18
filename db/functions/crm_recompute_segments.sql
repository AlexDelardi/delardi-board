-- public.crm_recompute_segments(p_trigger text, p_note text)
-- Generated from the database by db/dev/export_functions.sh. Change the function here, then make the migration
-- with db/dev/make_paste.sh — see db/functions/README.md
CREATE OR REPLACE FUNCTION public.crm_recompute_segments(p_trigger text DEFAULT 'daily'::text, p_note text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare
  v_asof date := (now() at time zone 'Asia/Tashkent')::date;
  v_note text := coalesce(p_note, case p_trigger
      when 'daily' then 'Daily recalculation.'
      when 'merge' then 'Recalculated after a merge.'
      when 'state' then 'Recalculated after a record was deleted or restored.'
      else 'Recalculated.' end);
  v_clients int; v_abc int := 0; v_life int := 0; v_seg int := 0;
begin
  perform set_config('crm.system_recompute', 'on', true);

  select count(*) into v_clients from crm_clients
  where record_type = 'client' and record_state not in ('merged','deleted','to_delete')
    and coalesce(purchase_occasions, 0) > 0;

  with base as (
    select client_id, related_party, last_purchase_at, purchase_occasions as occ,
           lifetime_spend_uzs as n, abc_class, rfm_segment, lifecycle_status
    from crm_clients
    where record_type = 'client' and record_state not in ('merged','deleted','to_delete')
      and coalesce(purchase_occasions, 0) > 0
  ), pop as (
    select n from base where not related_party
  ), tot as (
    select nullif(sum(n), 0) as s, nullif(count(*), 0) as c from pop
  ), calc as (
    select b.*, (v_asof - b.last_purchase_at) as days,
      (select sum(p.n) from pop p where p.n >= b.n) / t.s as cum,
      (select count(*) from pop p where p.n <= b.n)::numeric / t.c as mpct
    from base b cross join tot t
  ), scored as (
    select *,
      case when days <= 180 then 5 when days <= 365 then 4 when days <= 730 then 3
           when days <= 1095 then 2 else 1 end as r,
      least(greatest(occ, 1), 5) as f,
      case when mpct >= 0.8 then 5 when mpct >= 0.6 then 4 when mpct >= 0.4 then 3
           when mpct >= 0.2 then 2 else 1 end as m,
      case when related_party then abc_class
           when cum <= 0.80 then 'A' when cum <= 0.95 then 'B' else 'C' end as abc_new,
      case when days <= 365 then 'Active' when days <= 730 then 'At risk'
           when days <= 1095 then 'Lapsed' else 'Dormant' end as life_new
    from calc
  ), seg as (
    select *, case
      when r >= 4 and f >= 4 then 'Champion'
      when r >= 4 and f >= 2 then 'Loyal'
      when r >= 4 and m >= 4 then 'New high-value'
      when r >= 4 then 'New client'
      when r = 3 and f >= 3 then 'Needs attention'
      when r = 3 and m >= 4 then 'At risk - high value'
      when r = 3 then 'At risk'
      when r <= 2 and m >= 4 then 'Cannot lose'
      when r = 2 then 'Hibernating'
      else 'Lost' end as seg_new
    from scored
  ), chg as (
    select client_id, abc_class as o_abc, abc_new, lifecycle_status as o_life, life_new,
           rfm_segment as o_seg, seg_new
    from seg
    where abc_class is distinct from abc_new or lifecycle_status is distinct from life_new
       or rfm_segment is distinct from seg_new
  ), upd as (
    update crm_clients c set abc_class = chg.abc_new, lifecycle_status = chg.life_new, rfm_segment = chg.seg_new
    from chg where c.client_id = chg.client_id
    returning c.client_id
  ), ev as (
    insert into crm_events (client_id, actor, action, field, old_value, new_value, note)
    select chg.client_id, 'system', 'class_changed', x.f, x.o, x.nv, v_note
    from chg cross join lateral (values
      ('abc_class', chg.o_abc, chg.abc_new),
      ('lifecycle_status', chg.o_life, chg.life_new),
      ('rfm_segment', chg.o_seg, chg.seg_new)) as x(f, o, nv)
    where x.o is distinct from x.nv
    returning field
  )
  select count(*) filter (where field = 'abc_class'),
         count(*) filter (where field = 'lifecycle_status'),
         count(*) filter (where field = 'rfm_segment')
    into v_abc, v_life, v_seg
  from ev;

  insert into crm_recompute_runs (as_of, trigger, clients, abc_changed, lifecycle_changed, segment_changed)
  values (v_asof, p_trigger, v_clients, v_abc, v_life, v_seg);

  perform set_config('crm.system_recompute', 'off', true);
  return jsonb_build_object('as_of', v_asof, 'clients', v_clients,
    'abc_changed', v_abc, 'lifecycle_changed', v_life, 'segment_changed', v_seg);
end $function$;
revoke execute on function public.crm_recompute_segments(text, text) from public, anon, authenticated;
grant execute on function public.crm_recompute_segments(text, text) to service_role;

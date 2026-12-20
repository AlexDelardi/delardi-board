-- public.perf_save_payout(p jsonb, p_actor text)
-- Generated from the database by db/dev/export_functions.sh. Change the function here, then make the migration
-- with db/dev/make_paste.sh — see db/functions/README.md
CREATE OR REPLACE FUNCTION public.perf_save_payout(p jsonb, p_actor text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare
  v_store smallint := coalesce((p->>'store_id')::smallint, 1);
  v_month date := date_trunc('month', (p->>'month')::date)::date;
  v_seller text := btrim(coalesce(p->>'seller', ''));
  cur perf_seller_months%rowtype; v_counts jsonb; v_paid numeric; v_pid uuid;
begin
  if not ops_has_right(p_actor, 'view_performance') then raise exception 'Your account cannot open Performance.'; end if;
  if not exists (select 1 from board_users u where u.name = p_actor and u.active and u.can_edit_performance) then
    raise exception 'This account cannot edit Performance.';
  end if;
  if v_month is null then raise exception 'Say which month.'; end if;
  -- wave 5, slice 5.3b: the row of the person the name sent reads as (a label, or a spelling an older page sends);
  -- a row with no person by its stored name; a row whose person is shown by that label
  v_pid := acc_person_of(v_seller, 'seller');
  if v_pid is not null then
    select * into cur from perf_seller_months s where s.store_id = v_store and s.month = v_month and s.person_id = v_pid for update;
  end if;
  if cur.seller is null then
    select * into cur from perf_seller_months s where s.store_id = v_store and s.month = v_month and s.seller = v_seller and s.person_id is null for update;
  end if;
  -- the label the page shows for a row's person, when the name no longer reads as them (a sales rep name of a person
  -- who has lost the Sells tick): that row, if exactly one row of the month carries it
  if cur.seller is null and v_seller <> '' then
    if (select count(*) from perf_seller_months s where s.store_id = v_store and s.month = v_month and s.person_id is not null
           and lower(btrim(acc_seller_label(s.person_id))) = lower(v_seller)) = 1 then
      select * into cur from perf_seller_months s where s.store_id = v_store and s.month = v_month and s.person_id is not null
         and lower(btrim(acc_seller_label(s.person_id))) = lower(v_seller) for update;
    end if;
  end if;
  if cur.seller is null then raise exception 'That person is not in this month''s target split. Add them on the Inputs screen first.'; end if;
  v_counts := cur.programme_counts; v_paid := cur.paid_uzs;
  if p ? 'programme_counts' then
    if jsonb_typeof(p->'programme_counts') not in ('object', 'null') then raise exception 'The programme counts were not understood.'; end if;
    v_counts := coalesce((select jsonb_object_agg(e.key, (e.value #>> '{}')::int)
                            from jsonb_each(case when jsonb_typeof(p->'programme_counts') = 'object' then p->'programme_counts' else '{}'::jsonb end) e
                           where e.value <> 'null'::jsonb and (e.value #>> '{}') ~ '^\d{1,4}$'), '{}'::jsonb);
  end if;
  if p ? 'paid_uzs' then
    v_paid := (p->>'paid_uzs')::numeric;
    if v_paid < 0 then raise exception 'A figure cannot be below zero.'; end if;
  end if;
  if v_counts is distinct from cur.programme_counts or v_paid is distinct from cur.paid_uzs then
    update perf_seller_months s set programme_counts = v_counts, paid_uzs = v_paid
     where s.store_id = v_store and s.month = v_month and s.seller = cur.seller;
    insert into perf_input_log(actor, what, ref, old, new)
    values (p_actor, 'payout', v_month::text || ' ' || cur.seller,
            jsonb_build_object('programme_counts', cur.programme_counts, 'paid_uzs', cur.paid_uzs),
            jsonb_build_object('programme_counts', v_counts, 'paid_uzs', v_paid));
  end if;
  return perf_month(v_month, v_store);
end $function$;
revoke execute on function public.perf_save_payout(jsonb, text) from public, anon, authenticated;
grant execute on function public.perf_save_payout(jsonb, text) to service_role;

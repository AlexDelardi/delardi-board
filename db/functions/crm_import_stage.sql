-- public.crm_import_stage(p_doc jsonb, p_actor text)
-- Generated from the database by db/dev/export_functions.sh. Change the function here, then make the migration
-- with db/dev/make_paste.sh — see db/functions/README.md
CREATE OR REPLACE FUNCTION public.crm_import_stage(p_doc jsonb, p_actor text)
 RETURNS bigint
 LANGUAGE plpgsql
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare v_batch bigint; v_period text := p_doc->'meta'->>'period';
  v_to date := coalesce(p_doc->'meta'->>'period_to', p_doc->'meta'->>'lines_to')::date;
  v_rep date := (p_doc->'meta'->>'report_date')::date;
begin
  if exists (select 1 from crm_import_batches where status = 'staged') then
    perform crm_fail('Another refresh is waiting for a decision. Apply or discard it first.');
  end if;
  insert into crm_import_batches (created_by, period_from, period_to, report_date, files)
  values (p_actor,
          coalesce(p_doc->'meta'->>'period_from', p_doc->'meta'->>'lines_from')::date,
          least(v_to, coalesce(v_rep - 1, v_to)),
          v_rep,
          coalesce(p_doc->'files', '[]'::jsonb) || jsonb_build_array(jsonb_build_object('period', v_period, 'counts', p_doc->'meta'->'counts')))
  returning id into v_batch;

  insert into crm_import_buyers (batch_id, row_no, surname, first_name, patronymic, phone_raw, phone_norm, items, amount, name_key)
  select v_batch, (r->>0)::int, r->>1, r->>2, r->>3, r->>4, crm_phone_norm(r->>4),
         (r->>5)::numeric::int, (r->>6)::numeric,
         crm_name_key(concat_ws(' ', r->>1, r->>2, r->>3))
  from jsonb_array_elements(coalesce(p_doc->'buyers', '[]'::jsonb)) r;

  insert into crm_import_lines (batch_id, row_no, sold_at, name_raw, name_key, card_no, reg_discount, item, article,
                                colour, size, qty, gross, discount_pct, net, note)
  select v_batch, (r->>0)::int, (r->>1)::date, r->>2, crm_name_key(r->>2), r->>3, (r->>4)::numeric, r->>5, btrim(r->>6),
         r->>7, r->>8, (r->>9)::numeric::int, (r->>10)::numeric, (r->>11)::numeric, (r->>12)::numeric, r->>13
  from jsonb_array_elements(coalesce(p_doc->'lines', '[]'::jsonb)) r;

  insert into crm_import_sales (batch_id, row_no, sold_at, item, article, qty, size, seller, gross, net, discount_pct, note, brand_raw)
  select v_batch, (r->>0)::int, (r->>1)::date, r->>2, btrim(r->>3), (r->>4)::numeric::int, r->>5, btrim(r->>6),
         (r->>7)::numeric, (r->>8)::numeric, (r->>9)::numeric, r->>10, btrim(r->>11)
  from jsonb_array_elements(coalesce(p_doc->'sales', '[]'::jsonb)) r;

  insert into crm_import_cards (batch_id, row_no, surname, first_name, patronymic, phone_raw, phone_norm, dob, gender,
                                reg_discount, super_discount, accumulated, name_key)
  select v_batch, (r->>0)::int, r->>1, r->>2, r->>3, r->>4, crm_phone_norm(r->>4), (r->>5)::date, r->>6,
         (r->>7)::numeric, (r->>8)::numeric, (r->>9)::numeric,
         crm_name_key(concat_ws(' ', r->>1, r->>2, r->>3))
  from jsonb_array_elements(coalesce(p_doc->'cards', '[]'::jsonb)) r;

  return v_batch;
end $function$;
revoke execute on function public.crm_import_stage(jsonb, text) from public, anon, authenticated;
grant execute on function public.crm_import_stage(jsonb, text) to service_role;

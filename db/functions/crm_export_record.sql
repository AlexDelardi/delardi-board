-- public.crm_export_record(p_actor text, p_kind text, p_filters jsonb, p_rows integer, p_phones boolean)
-- Generated from the database by db/dev/export_functions.sh. Change the function here, then make the migration
-- with db/dev/make_paste.sh — see db/functions/README.md
CREATE OR REPLACE FUNCTION public.crm_export_record(p_actor text, p_kind text, p_filters jsonb, p_rows integer, p_phones boolean)
 RETURNS bigint
 LANGUAGE plpgsql
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare
  v_id bigint;
  v_actor text := coalesce(nullif(btrim(p_actor), ''), 'unknown');
  v_kind text := case when p_kind = 'birthdays' then 'birthdays' else 'list' end;
  v_rows integer := greatest(coalesce(p_rows, 0), 0);
  v_phones boolean := coalesce(p_phones, false);
begin
  insert into crm_export_log (actor, kind, filters, rows_out, with_phones)
  values (v_actor, v_kind, coalesce(p_filters, '{}'::jsonb), v_rows, v_phones)
  returning id into v_id;
  -- wave 3.4: a notice for the administrator in Access. Who, which list, how many rows, with or without phone
  -- numbers; never a client's name, number or phone, and not the filters (a search can hold a name or a phone).
  perform sec_notice('crm_export',
    format('CRM export by %s: %s, %s %s, %s.', v_actor,
           case v_kind when 'birthdays' then 'birthday list' else 'client list' end,
           v_rows, case when v_rows = 1 then 'row' else 'rows' end,
           case when v_phones then 'with phone numbers' else 'without phone numbers' end),
    null, v_actor, jsonb_build_object('who', v_actor, 'list', v_kind, 'rows', v_rows, 'phones', v_phones));
  return v_id;
end
$function$;
revoke execute on function public.crm_export_record(text, text, jsonb, integer, boolean) from public, anon, authenticated;
grant execute on function public.crm_export_record(text, text, jsonb, integer, boolean) to service_role;

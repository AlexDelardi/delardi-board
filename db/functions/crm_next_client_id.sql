-- public.crm_next_client_id(p_prefix text)
-- Generated from the database by db/dev/export_functions.sh. Change the function here, then make the migration
-- with db/dev/make_paste.sh — see db/functions/README.md
CREATE OR REPLACE FUNCTION public.crm_next_client_id(p_prefix text)
 RETURNS text
 LANGUAGE plpgsql
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare v_n bigint; v_w int; v_id text;
begin
  if p_prefix is null or p_prefix not in ('DLD', 'PRS') then
    raise exception using errcode = 'P0001', message = 'Unknown client number prefix.';
  end if;
  v_w := case p_prefix when 'DLD' then 4 else 3 end;
  loop
    v_n := nextval(case p_prefix when 'DLD' then 'public.crm_client_dld_seq' else 'public.crm_client_prs_seq' end::regclass);
    v_id := p_prefix || '-' || case when length(v_n::text) >= v_w then v_n::text else lpad(v_n::text, v_w, '0') end;
    exit when not exists (select 1 from crm_clients c
                           where c.client_id ~ ('^' || p_prefix || '-\d+$') and substring(c.client_id from 5)::bigint = v_n);
  end loop;
  return v_id;
end $function$;
revoke execute on function public.crm_next_client_id(text) from public, anon, authenticated;
grant execute on function public.crm_next_client_id(text) to service_role;

-- public.pos_rep_source(p_label text)
-- Generated from the database by db/dev/export_functions.sh. Change the function here, then make the migration
-- with db/dev/make_paste.sh — see db/functions/README.md
CREATE OR REPLACE FUNCTION public.pos_rep_source(p_label text)
 RETURNS text
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare v_src text; n int;
begin
  select min(source_name), count(*) into v_src, n from crm_sales_reps where label = btrim(p_label) and active;
  if n <> 1 then raise exception 'choose a seller: % is not a current sales rep', btrim(p_label); end if;
  return v_src;
end $function$;
revoke execute on function public.pos_rep_source(text) from public, anon, authenticated;
grant execute on function public.pos_rep_source(text) to service_role;

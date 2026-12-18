-- public.perf_manager_gate(p_actor text)
-- Generated from the database by db/dev/export_functions.sh. Change the function here, then make the migration
-- with db/dev/make_paste.sh — see db/functions/README.md
CREATE OR REPLACE FUNCTION public.perf_manager_gate(p_actor text)
 RETURNS uuid
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare v_id uuid;
begin
  select u.id into v_id from board_users u
   where u.name = p_actor and u.active and u.can_view_performance and u.can_view_manager_kpis;
  if v_id is null then raise exception 'This account does not have access to the managers'' KPIs.'; end if;
  return v_id;
end $function$;
revoke execute on function public.perf_manager_gate(text) from public, anon, authenticated;
grant execute on function public.perf_manager_gate(text) to service_role;

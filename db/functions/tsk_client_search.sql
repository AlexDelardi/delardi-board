-- public.tsk_client_search(p_user text, p_q text)
-- Generated from the database by db/dev/export_functions.sh. Change the function here, then make the migration
-- with db/dev/make_paste.sh — see db/functions/README.md
CREATE OR REPLACE FUNCTION public.tsk_client_search(p_user text, p_q text)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare me jsonb := tsk_me(p_user); v_q text := btrim(coalesce(p_q, ''));
begin
  if not (me->>'crm')::boolean then raise exception 'Tagging a client needs CRM access.'; end if;
  if length(v_q) < 2 then return '[]'::jsonb; end if;
  v_q := replace(replace(replace(v_q, '\', '\\'), '%', '\%'), '_', '\_');
  return coalesce((select jsonb_agg(jsonb_build_object('client_id', z.client_id, 'name', z.display_name) order by z.display_name, z.client_id) from (
      select q.client_id, q.display_name from crm_queue q join crm_clients k on k.client_id = q.client_id
       where q.merged_into is null and k.record_state in ('open', 'confirmed', 'parked')
         and (q.display_name ilike '%' || v_q || '%' or q.client_id ilike v_q || '%')
       order by q.display_name, q.client_id limit 12) z), '[]'::jsonb);
end $function$;
revoke execute on function public.tsk_client_search(text, text) from public, anon, authenticated;
grant execute on function public.tsk_client_search(text, text) to service_role;

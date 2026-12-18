-- public.crm_assign_owner(p_id text, p_owner text, p_reason text, p_actor text)
-- Generated from the database by db/dev/export_functions.sh. Change the function here, then make the migration
-- with db/dev/make_paste.sh — see db/functions/README.md
CREATE OR REPLACE FUNCTION public.crm_assign_owner(p_id text, p_owner text, p_reason text, p_actor text)
 RETURNS void
 LANGUAGE plpgsql
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare r crm_clients%rowtype; v_old text; v_old_label text; v_new_label text; v_reason text := crm_blank(p_reason);
begin
  r := crm_open_record(p_id);
  select label into v_new_label from crm_sales_reps where source_name = p_owner and active;
  if v_new_label is null then perform crm_fail('Choose a current sales rep or the shared list.'); end if;
  v_old := coalesce(r.assigned_owner, r.client_owner);
  if v_old = p_owner then perform crm_fail('That is already the owner.'); end if;
  if v_reason is not null and char_length(v_reason) > 300 then perform crm_fail('Keep the reason under 300 characters.'); end if;
  select label into v_old_label from crm_sales_reps where source_name = v_old;
  update crm_clients set assigned_owner = p_owner, assigned_by = p_actor, assigned_at = now(),
    assignment_reason = 'manual' || coalesce(': ' || v_reason, '')
  where client_id = p_id;
  insert into crm_events (client_id, actor, action, field, old_value, new_value, note)
  values (p_id, p_actor, 'owner_assigned', 'owner', coalesce(v_old_label, case when v_old is null then null else 'Former owner' end),
          v_new_label, coalesce(v_reason, 'Reassigned by hand.'));
end $function$;
revoke execute on function public.crm_assign_owner(text, text, text, text) from public, anon, authenticated;
grant execute on function public.crm_assign_owner(text, text, text, text) to service_role;

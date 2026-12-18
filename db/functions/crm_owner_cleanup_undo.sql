-- public.crm_owner_cleanup_undo()
-- Generated from the database by db/dev/export_functions.sh. Change the function here, then make the migration
-- with db/dev/make_paste.sh — see db/functions/README.md
CREATE OR REPLACE FUNCTION public.crm_owner_cleanup_undo()
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare v_changed integer;
begin
  update crm_clients c
     set client_owner = s.client_owner, assigned_owner = s.assigned_owner
    from crm_owner_cleanup_20261112 s
   where c.client_id = s.client_id
     and (c.client_owner, c.assigned_owner) is distinct from (s.client_owner, s.assigned_owner);
  get diagnostics v_changed = row_count;
  return v_changed;
end $function$;
revoke execute on function public.crm_owner_cleanup_undo() from public, anon, authenticated;
grant execute on function public.crm_owner_cleanup_undo() to service_role;

-- public.crm_owner_cleanup_apply()
-- Generated from the database by db/dev/export_functions.sh. Change the function here, then make the migration
-- with db/dev/make_paste.sh — see db/functions/README.md
CREATE OR REPLACE FUNCTION public.crm_owner_cleanup_apply()
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare v_changed integer;
begin
  insert into crm_owner_cleanup_20261112(client_id, client_owner, assigned_owner)
  select client_id, client_owner, assigned_owner
    from crm_clients
   where client_owner is null or btrim(client_owner) = ''
      or assigned_owner is null or btrim(assigned_owner) = ''
  on conflict (client_id) do nothing;

  update crm_clients set
    client_owner   = case when client_owner is null or btrim(client_owner) = '' then 'Unassigned' else client_owner end,
    assigned_owner = case when assigned_owner is not null and btrim(assigned_owner) <> '' then assigned_owner
                          when btrim(coalesce(client_owner, '')) not in ('', 'Unassigned') then client_owner
                          else 'Unassigned' end
   where client_owner is null or btrim(client_owner) = ''
      or assigned_owner is null or btrim(assigned_owner) = '';
  get diagnostics v_changed = row_count;
  return v_changed;
end $function$;
revoke execute on function public.crm_owner_cleanup_apply() from public, anon, authenticated;
grant execute on function public.crm_owner_cleanup_apply() to service_role;

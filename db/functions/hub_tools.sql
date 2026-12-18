-- public.hub_tools(p_name text)
-- Generated from the database by db/dev/export_functions.sh. Change the function here, then make the migration
-- with db/dev/make_paste.sh — see db/functions/README.md
CREATE OR REPLACE FUNCTION public.hub_tools(p_name text)
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
  select coalesce((select jsonb_object_agg(k, x.ok)
                     from public.app_tools t
                    cross join lateral (select exists (select 1 from unnest(t.open_rights) r
                                                        where coalesce((to_jsonb(b) ->> r)::boolean, false)) as ok) x
                    cross join lateral unnest(array[t.id]) k
                    where t.active), '{}'::jsonb)
    || jsonb_build_object(
         'crm_edit', b.can_view_crm and b.can_edit_crm,
         'catalogue_manage', b.can_view_catalogue and b.can_manage_catalogue)
  from public.board_users b where b.name = p_name and b.active
$function$;
revoke execute on function public.hub_tools(text) from public, anon, authenticated;
grant execute on function public.hub_tools(text) to service_role;

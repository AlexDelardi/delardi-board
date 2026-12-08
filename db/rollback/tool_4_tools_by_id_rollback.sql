-- Rollback of 20261216_tool_4_tools_by_id: hub_tools answers each tool under its id and under every alias again, as in
-- 20261214_tool_1_registry.sql. One transaction. Run it before tool_3_news_recent_rollback.sql when going back further.
begin;
set local lock_timeout = '5s';

create or replace function public.hub_tools(p_name text) returns jsonb
language sql stable security definer set search_path = public, pg_temp as $$
  select coalesce((select jsonb_object_agg(k, x.ok)
                     from public.app_tools t
                    cross join lateral (select exists (select 1 from unnest(t.open_rights) r
                                                        where coalesce((to_jsonb(b) ->> r)::boolean, false)) as ok) x
                    cross join lateral unnest(array[t.id] || t.aliases) k
                    where t.active), '{}'::jsonb)
    || jsonb_build_object(
         'crm_edit', b.can_view_crm and b.can_edit_crm,
         'catalogue_manage', b.can_view_catalogue and b.can_manage_catalogue)
  from public.board_users b where b.name = p_name and b.active
$$;
revoke execute on function public.hub_tools(text) from public, anon, authenticated;

commit;

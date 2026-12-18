-- The sign-in answer names each tool once, by its id. Needs 20261214_tool_1_registry.sql.
set local lock_timeout = '5s';

-- hub_tools() answered each tool under its id and under every alias (sales, stock, perf) since the tools were renamed.
-- Every reader now asks by id (the pages read the id first, then the aliases, for sessions stored before the rename), so
-- the aliases leave the answer. They stay in app_tools and hub_registry(), and an old label is still accepted wherever a
-- tool is named (tool_id, hub_open, ses_check). Rights, the two extras and the null for an unknown or switched-off person
-- are as before. Rollback: rollback/tool_4_tools_by_id_rollback.sql.

-- Which tools a person may open: one boolean per active tool, under its id, true when any of the tool's rights is on for
-- the person. A person who is switched off, or unknown, gets null.
create or replace function public.hub_tools(p_name text) returns jsonb
language sql stable security definer set search_path = public, pg_temp as $$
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
$$;
revoke execute on function public.hub_tools(text) from public, anon, authenticated;

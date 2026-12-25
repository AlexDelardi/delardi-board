-- public.tsk_snapshot(p_user text)
-- Generated from the database by db/dev/export_functions.sh. Change the function here, then make the migration
-- with db/dev/make_paste.sh — see db/functions/README.md
CREATE OR REPLACE FUNCTION public.tsk_snapshot(p_user text)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare me jsonb := tsk_me(p_user);
begin
  return jsonb_build_object(
    'me', me,
    'scopes', coalesce((select jsonb_agg(jsonb_build_object('scope_id', s.scope_id, 'ribbon', s.ribbon, 'slug', s.slug, 'name_en', s.name_en, 'name_ru', s.name_ru)
                          order by s.ribbon desc, s.sort_order) from tsk_scopes s where (me->>s.ribbon)::boolean), '[]'::jsonb),
    -- who may see sensitive tasks (the rule of tsk_me) is told only to a person who may see them too (wave 6, slice 6.6)
    'people', coalesce((select jsonb_agg(jsonb_build_object('name', u.name, 'floor', u.can_use_floor_tasks, 'backoffice', u.can_use_backoffice_tasks)
                                         || case when (me->>'sensitive')::boolean then jsonb_build_object('sensitive', u.can_view_sensitive and u.can_use_backoffice_tasks) else '{}'::jsonb end order by u.name)
                          from board_users u where u.active and (u.can_use_floor_tasks or u.can_use_backoffice_tasks)), '[]'::jsonb),
    'tasks', coalesce((select jsonb_agg(tsk_task_json(t.task_id, me) order by t.due_on nulls last, t.created_at)
                         from tsk_tasks t join tsk_scopes s on s.scope_id = t.scope_id
                        where not t.archived and tsk_can_see(me, s.ribbon, t.sensitive)
                          and (t.status <> 'done' or t.done_at > now() - interval '60 days')), '[]'::jsonb),
    -- the suggestions inbox is gone; the key stays, always 0, for a page that still reads it
    'inbox', 0);
end $function$;
revoke execute on function public.tsk_snapshot(text) from public, anon, authenticated;
grant execute on function public.tsk_snapshot(text) to service_role;

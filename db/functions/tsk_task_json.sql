-- public.tsk_task_json(p_task_id uuid, p_me jsonb)
-- Generated from the database by db/dev/export_functions.sh. Change the function here, then make the migration
-- with db/dev/make_paste.sh — see db/functions/README.md
CREATE OR REPLACE FUNCTION public.tsk_task_json(p_task_id uuid, p_me jsonb)
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
  select jsonb_build_object(
    'task_id', t.task_id, 'ribbon', s.ribbon, 'scope_id', t.scope_id, 'title', t.title, 'notes', t.notes, 'owner', t.owner, 'helper', t.helper,
    'due_on', t.due_on, 'priority', t.priority, 'status', t.status, 'sensitive', t.sensitive, 'piece_ref', t.piece_ref, 'archived', t.archived,
    'from_board', t.source_topic_id is not null, 'created_by', t.created_by, 'created_at', t.created_at, 'updated_at', t.updated_at, 'done_at', t.done_at,
    'checklist', coalesce((select jsonb_agg(jsonb_build_object('item_id', c.item_id, 'body', c.body, 'done', c.done) order by c.sort_order, c.item_id)
                             from tsk_checklist c where c.task_id = t.task_id), '[]'::jsonb),
    'clients', coalesce((select jsonb_agg(jsonb_build_object('client_id', case when (p_me->>'crm')::boolean then k.client_id end,
                                                             'name', case when (p_me->>'crm')::boolean then q.display_name end) order by k.added_at, k.client_id)
                           from tsk_task_clients k left join crm_queue q on q.client_id = k.client_id where k.task_id = t.task_id), '[]'::jsonb),
    'comments', (select count(*) from tsk_comments m where m.task_id = t.task_id))
  from tsk_tasks t join tsk_scopes s on s.scope_id = t.scope_id where t.task_id = p_task_id
$function$;
revoke execute on function public.tsk_task_json(uuid, jsonb) from public, anon, authenticated;
grant execute on function public.tsk_task_json(uuid, jsonb) to service_role;

-- public.crm_import_undo(p_batch bigint, p_actor text)
-- Generated from the database by db/dev/export_functions.sh. Change the function here, then make the migration
-- with db/dev/make_paste.sh — see db/functions/README.md
CREATE OR REPLACE FUNCTION public.crm_import_undo(p_batch bigint, p_actor text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare b crm_import_batches%rowtype; v_ids text[]; v_worked int; v_kept int := 0; r record;
  v_patch jsonb; v_n int; v_set text; v_redo text[] := '{}';
begin
  select * into b from crm_import_batches where id = p_batch for update;
  if not found or b.status <> 'applied' then perform crm_fail('Only an applied refresh can be undone.'); end if;
  if exists (select 1 from crm_import_batches where status = 'applied' and id > p_batch) then
    perform crm_fail('A later refresh has been applied. Undo that one first.');
  end if;
  select count(*) into v_worked from crm_events e join crm_clients c on c.client_id = e.client_id
  where c.created_by_batch = p_batch
    and e.action not in ('created_by_import','purchases_imported','colibri_changed','class_changed');
  if v_worked > 0 then
    perform crm_fail('Clients this refresh created have been worked on since. Undoing it would lose that work.');
  end if;
  if exists (select 1 from crm_clients where record_state = 'merged'
             and (created_by_batch = p_batch or merged_into in (select client_id from crm_clients where created_by_batch = p_batch))) then
    perform crm_fail('A client this refresh created has been merged since. Undo the merge first.');
  end if;

  select coalesce(array_agg(distinct client_id), '{}') into v_ids
  from crm_import_changes where batch_id = p_batch and client_id is not null;

  delete from crm_transactions where import_batch = p_batch;

  -- Values the refresh changed go back, unless someone has changed them since.
  for r in select * from crm_import_changes where batch_id = p_batch and kind = 'tx_field' loop
    execute format('update crm_transactions set %I = $1 where id = $2 and %I is not distinct from $3', r.field, r.field)
      using r.old_value, r.tx_id, r.new_value;
  end loop;
  -- Each record the refresh touched goes back to how it stood before, field by
  -- field, unless someone has changed that field since.
  for r in select x.client_id, x.old_value::jsonb b, x.new_value::jsonb a, to_jsonb(c) - 'updated_at' cur
           from crm_import_changes x join crm_clients c on c.client_id = x.client_id
           where x.batch_id = p_batch and x.kind = 'client_row' loop
    select coalesce(jsonb_object_agg(k, r.b->k), '{}'::jsonb),
           count(*) filter (where r.cur->k is distinct from r.a->k)
      into v_patch, v_n
    from jsonb_object_keys(r.b) k
    where r.b->k is distinct from r.a->k;
    select coalesce(jsonb_object_agg(k, v), '{}'::jsonb) into v_patch
    from jsonb_each(v_patch) e(k, v) where r.cur->k is not distinct from r.a->k;
    v_kept := v_kept + v_n;
    if v_n > 0 then v_redo := v_redo || r.client_id; end if;
    if v_patch <> '{}'::jsonb then
      select string_agg(format('%I = p.%I', k, k), ', ') into v_set from jsonb_object_keys(v_patch) k;
      execute format('update crm_clients c set %s from jsonb_populate_record(null::crm_clients, $1) p where c.client_id = $2', v_set)
        using v_patch, r.client_id;
    end if;
  end loop;

  delete from crm_events where client_id in (select client_id from crm_clients where created_by_batch = p_batch);
  delete from crm_clients where created_by_batch = p_batch;
  delete from crm_sales_reps s using crm_import_changes c
  where c.batch_id = p_batch and c.kind = 'rep_created' and s.label = c.new_value
    and not exists (select 1 from crm_transactions t where t.advisor = s.source_name);

  select coalesce(array_agg(x), '{}') into v_ids from unnest(v_ids) x where exists (select 1 from crm_clients where client_id = x);
  perform crm_recompute_purchases(v_ids);
  -- Flags are re-derived only where someone changed a value since the refresh.
  perform crm_recompute_flags(x) from unnest(v_redo) x;
  insert into crm_events (client_id, actor, action, note)
  select x, p_actor, 'import_undone', 'Colibri refresh #' || p_batch || ' undone.' from unnest(v_ids) x;
  perform crm_recompute_segments('import');
  update crm_import_batches set status = 'undone', undone_at = now(), undone_by = p_actor,
    summary = summary || jsonb_build_object('undo', jsonb_build_object('values_kept', v_kept))
  where id = p_batch;
  return (select summary from crm_import_batches where id = p_batch);
end $function$;
revoke execute on function public.crm_import_undo(bigint, text) from public, anon, authenticated;
grant execute on function public.crm_import_undo(bigint, text) to service_role;

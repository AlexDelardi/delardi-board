-- public.cat_fold_decide(p_model text, p_with text, p_answer text, p_actor text)
-- Generated from the database by db/dev/export_functions.sh. Change the function here, then make the migration
-- with db/dev/make_paste.sh — see db/functions/README.md
CREATE OR REPLACE FUNCTION public.cat_fold_decide(p_model text, p_with text, p_answer text, p_actor text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
-- A person's answer about one reference. join: it goes on the card p_with is on (and both cards become one, when it
-- has one of its own). apart: it stands alone. undo: the last answer about it is taken back.
declare v_ids text[]; v_since text[]; v_was jsonb; v_a cat_fold_members; v_b cat_fold_members; v_fold bigint; v_log cat_fold_log; r jsonb; k jsonb; x text; v_now timestamptz := clock_timestamp();
begin
  if not ops_has_right(p_actor, 'manage_stock') then raise exception 'Your account cannot change stock.'; end if;
  if p_answer is null or p_answer not in ('join', 'apart', 'undo') then raise exception 'Choose an answer.'; end if;
  perform pg_advisory_xact_lock(hashtext('cat_fold'));

  if p_answer = 'undo' then
    select * into v_log from cat_fold_log l where l.model_id = p_model and l.answer <> 'undo'
       and not exists (select 1 from cat_fold_log u where u.answer = 'undo' and (u.was->>'undoes')::bigint = l.id) order by l.id desc limit 1;
    if not found then raise exception 'There is nothing to undo.'; end if;
    if not exists (select 1 from cat_models m where m.model_id = p_model) then raise exception 'That model is not in the catalogue.'; end if;
    select array_agg(e->>'model_id') into v_ids from jsonb_array_elements(v_log.was->'rows') e;
    -- a later answer about any of the same references stands on this one
    if exists (select 1 from cat_fold_log l where l.id > v_log.id and l.answer <> 'undo'
                 and exists (select 1 from jsonb_array_elements(l.was->'rows') e where e->>'model_id' = any(v_ids))
                 and not exists (select 1 from cat_fold_log u where u.answer = 'undo' and (u.was->>'undoes')::bigint = l.id)) then
      raise exception 'A later answer depends on this one. Undo that first.';
    end if;
    -- what the rule put on their cards since came for the card as it was then: it is judged again below
    select array_agg(f.model_id order by f.model_id) into v_since from cat_fold_members f
     where f.model_id <> all(v_ids) and f.decided_by is null and f.fold_id is not null
       and (f.fold_id in (select x.fold_id from cat_fold_members x where x.model_id = any(v_ids))
            or f.fold_id in (select (e->>'fold_id')::bigint from jsonb_array_elements(v_log.was->'folds') e));
    update cat_fold_members f set fold_id = null, state = 'alone', decided_at = now() where f.model_id = any(v_since);
    -- the folds of before that are gone get a new number
    for r in select e from jsonb_array_elements(v_log.was->'folds') e loop
      if exists (select 1 from cat_folds d where d.fold_id = (r->>'fold_id')::bigint) then continue; end if;
      insert into cat_folds(brand_key, retail_category, design_no) values (r->>'brand_key', r->>'retail_category', r->>'design_no') returning fold_id into v_fold;
      select jsonb_agg(case when e->'fold_id' = r->'fold_id' then e || jsonb_build_object('fold_id', v_fold) else e end) into v_was
        from jsonb_array_elements(v_log.was->'rows') e;
      v_log.was := jsonb_set(v_log.was, '{rows}', v_was);
    end loop;
    update cat_fold_members f set brand_key = o.brand_key, rule_key = o.rule_key, read_as = o.read_as, fold_id = o.fold_id, state = o.state, suggested = o.suggested, reasons = o.reasons, decided_by = o.decided_by, decided_at = o.decided_at
      from jsonb_populate_recordset(null::cat_fold_members, v_log.was->'rows') o where f.model_id = o.model_id;
    insert into cat_fold_log(actor, model_id, answer, was) values (p_actor, p_model, 'undo', jsonb_build_object('undoes', v_log.id));
    perform cat_fold_tidy();
    -- one that was corrected in between is not what it was: it is judged anew as well
    foreach x in array v_ids loop perform cat_fold_fresh(x); end loop;
    for x in select u from unnest(v_since || v_ids) u where u = any(v_since) or not exists (select 1 from cat_fold_members f where f.model_id = u) order by u loop
      perform cat_fold_assign(x);
    end loop;
    return (select to_jsonb(f) from cat_fold_members f where f.model_id = p_model);
  end if;

  -- a reference the rule never read gets its row first
  foreach x in array array_remove(array[p_model, case when p_answer = 'join' then p_with end], null) loop
    r := cat_fold_row(x);
    if r is null then raise exception 'That model is not in the catalogue.'; end if;
    perform cat_fold_fresh(x);
    k := cat_fold_suggest(r);
    insert into cat_fold_members(model_id, brand_key, rule_key, read_as, state) values (x, ops_brand_key(r->>'brand'), k->>'key', r->>'read_as', 'alone') on conflict (model_id) do nothing;
  end loop;
  select * into v_a from cat_fold_members where model_id = p_model;
  if p_answer = 'join' then
    if p_with is null or p_with = p_model then raise exception 'Choose the design it belongs to.'; end if;
    select * into v_b from cat_fold_members where model_id = p_with;
    if v_a.brand_key <> v_b.brand_key
       or (select count(distinct m.retail_category) from cat_models m where m.model_id in (p_model, p_with)) <> 1 then
      raise exception 'Only pieces of one brand and one type can share a card.';
    end if;
  end if;

  -- everything the answer can touch, as it is now
  select array_agg(f.model_id) into v_ids from cat_fold_members f
   where f.model_id = p_model or (p_answer = 'join' and f.model_id = p_with) or f.fold_id = v_a.fold_id or f.fold_id = v_b.fold_id;
  insert into cat_fold_log(actor, model_id, answer, was) values (p_actor, p_model, p_answer, jsonb_build_object(
    'rows', (select jsonb_agg(to_jsonb(f)) from cat_fold_members f where f.model_id = any(v_ids)),
    'folds', coalesce((select jsonb_agg(to_jsonb(d)) from cat_folds d where d.fold_id in (v_a.fold_id, v_b.fold_id)), '[]'::jsonb)));

  if p_answer = 'apart' then
    update cat_fold_members set fold_id = null, state = 'apart', suggested = '{}', reasons = '{}', decided_by = p_actor, decided_at = v_now where model_id = p_model;
    -- a card that people had made of two designs, and that nobody's answer holds together any more, is the rule's again
    if not exists (select 1 from cat_fold_members f where f.fold_id = v_a.fold_id and f.decided_by is not null)
       and (select count(distinct f.rule_key) from cat_fold_members f where f.fold_id = v_a.fold_id) > 1 then
      select array_agg(f.model_id order by f.model_id) into v_since from cat_fold_members f where f.fold_id = v_a.fold_id;
      update cat_fold_members f set fold_id = null, state = 'alone' where f.model_id = any(v_since);
      perform cat_fold_tidy();
      foreach x in array v_since loop perform cat_fold_assign(x); end loop;
    end if;
  else
    v_fold := coalesce(v_b.fold_id, v_a.fold_id);
    if v_fold is null then
      insert into cat_folds(brand_key, retail_category, design_no)
        select v_b.brand_key, m.retail_category, coalesce(k->>'design_no', m.article) from cat_models m where m.model_id = p_with returning fold_id into v_fold;
    end if;
    update cat_fold_members set fold_id = v_fold, state = 'joined', suggested = '{}', reasons = '{}', decided_at = v_now,
           decided_by = case when model_id in (p_model, p_with) then p_actor else decided_by end
     where model_id in (p_model, p_with) or fold_id = v_a.fold_id;
  end if;
  perform cat_fold_tidy();
  return (select to_jsonb(f) from cat_fold_members f where f.model_id = p_model);
end $function$;
revoke execute on function public.cat_fold_decide(text, text, text, text) from public, anon, authenticated;
grant execute on function public.cat_fold_decide(text, text, text, text) to service_role;

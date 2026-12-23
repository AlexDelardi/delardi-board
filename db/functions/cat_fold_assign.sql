-- public.cat_fold_assign(p_model text)
-- Generated from the database by db/dev/export_functions.sh. Change the function here, then make the migration
-- with db/dev/make_paste.sh — see db/functions/README.md
CREATE OR REPLACE FUNCTION public.cat_fold_assign(p_model text)
 RETURNS text
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
-- Records what the rule says about one reference and answers its state; null when the rule has nothing to say.
-- A person's answer, and a reference that is on a card already, stay as they are.
declare r jsonb; s jsonb; v_state text; v_fold bigint; v_asked boolean; f record;
begin
  perform pg_advisory_xact_lock(hashtext('cat_fold'));
  perform cat_fold_fresh(p_model);
  select * into f from cat_fold_members where model_id = p_model;
  if found and (f.decided_by is not null or f.state = 'joined') then return f.state; end if;
  r := cat_fold_row(p_model);
  if r is null then return null; end if;
  s := cat_fold_suggest(r);
  if not s ? 'key' then
    delete from cat_fold_members where model_id = p_model;
    return null;
  end if;
  -- it stood here first: the question is about the other one, or a person has answered it already, or the other one is sold out
  if f.state = 'alone' and f.reasons = '{}' and (s->'reasons' ?| array['asked_before', 'in_question'] or s->>'result' = 'check' and (s->>'waiting')::boolean) then return 'alone'; end if;
  v_state := case s->>'result' when 'joins' then 'joined' when 'check' then 'check' else 'alone' end;
  -- nobody is asked about a reference that cannot be sold: it stands alone and keeps its reasons, until it can be
  if v_state = 'check' then
    select m.in_stock or m.to_order or coalesce(m.qty_transit, 0) + coalesce(m.qty_damaged, 0) + coalesce(m.qty_reserved, 0) + coalesce(m.qty_booked_out, 0) > 0
      into v_asked from cat_models m where m.model_id = p_model;
    if not v_asked then v_state := 'alone'; end if;
  end if;
  if v_state = 'joined' then
    v_fold := (s->>'fold_id')::bigint;
    if v_fold is null then
      insert into cat_folds(brand_key, retail_category, design_no)
        values (ops_brand_key(r->>'brand'), r->>'retail_category', s->>'design_no') returning fold_id into v_fold;
    end if;
    update cat_fold_members x set fold_id = v_fold, state = 'joined', suggested = '{}', reasons = '{}', decided_at = now()
     where x.model_id in (select jsonb_array_elements_text(s->'with')) and x.fold_id is null;
  end if;
  insert into cat_fold_members(model_id, brand_key, rule_key, read_as, fold_id, state, suggested, reasons)
    values (p_model, ops_brand_key(r->>'brand'), s->>'key', r->>'read_as', v_fold, v_state,
            case when s->>'result' = 'check' then array(select jsonb_array_elements_text(s->'with')) else '{}' end,
            case when s->>'result' = 'check' then array(select jsonb_array_elements_text(s->'reasons')) else '{}' end)
  on conflict (model_id) do update set brand_key = excluded.brand_key, rule_key = excluded.rule_key, read_as = excluded.read_as, fold_id = excluded.fold_id, state = excluded.state,
    suggested = excluded.suggested, reasons = excluded.reasons, decided_at = now();
  return v_state;
end $function$;
revoke execute on function public.cat_fold_assign(text) from public, anon, authenticated;
grant execute on function public.cat_fold_assign(text) to service_role;

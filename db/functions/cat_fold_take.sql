-- public.cat_fold_take(p_models text[], p_seconds numeric)
-- Generated from the database by db/dev/export_functions.sh. Change the function here, then make the migration
-- with db/dev/make_paste.sh — see db/functions/README.md
CREATE OR REPLACE FUNCTION public.cat_fold_take(p_models text[], p_seconds numeric DEFAULT 20)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
-- The rule over the references a file brought: each finds its card, what can be sold first. Answers how each stands at
-- the end, so two new references of one file name each other: {model_id: {result: joins, check or new, with, reasons}}.
-- A reference no rule reads (a watch, a brand without a rule) is not in the answer.
-- Not done in p_seconds: it stops with an exception, which both callers catch (nothing of it stays).
declare x text; v_end timestamptz := clock_timestamp() + make_interval(secs => p_seconds);
begin
  for x in select m.model_id from cat_models m where m.model_id = any(p_models)
            order by (m.in_stock or m.to_order or coalesce(m.qty_transit, 0) > 0) desc, m.model_id loop
    if clock_timestamp() > v_end then raise exception 'cat_fold_take: not done in % s', p_seconds; end if;
    perform cat_fold_assign(x);
  end loop;
  return (select coalesce(jsonb_object_agg(f.model_id, jsonb_build_object(
             'result', case f.state when 'joined' then 'joins' when 'check' then 'check' else 'new' end,
             'with', case f.state when 'joined' then (select coalesce(jsonb_agg(o.model_id order by m.in_stock desc, o.model_id), '[]'::jsonb)
                                                       from cat_fold_members o join cat_models m using (model_id) where o.fold_id = f.fold_id and o.model_id <> f.model_id)
                          when 'check' then to_jsonb(f.suggested) else '[]'::jsonb end,
             'reasons', case f.state when 'check' then to_jsonb(f.reasons) else '[]'::jsonb end)), '{}'::jsonb)
            from cat_fold_members f where f.model_id = any(p_models));
end $function$;
revoke execute on function public.cat_fold_take(text[], numeric) from public, anon, authenticated;
grant execute on function public.cat_fold_take(text[], numeric) to service_role;

-- public.stk_fold_rows(p_rows jsonb[], p_take jsonb, p_before jsonb)
-- Generated from the database by db/dev/export_functions.sh. Change the function here, then make the migration
-- with db/dev/make_paste.sh — see db/functions/README.md
CREATE OR REPLACE FUNCTION public.stk_fold_rows(p_rows jsonb[], p_take jsonb, p_before jsonb)
 RETURNS jsonb[]
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
  -- The upload's answer rows with what cat_fold_take said (p_take): `design` on a row of a new design, and on a row of a
  -- known one that found a card or became a question by this file (p_before: each one's state before it).
  -- The names in `with` come from the Catalogue, or, for another new design of the file, from its own row.
  select coalesce(array_agg(case when d.t is not null and ((r.r->>'new_design')::boolean or d.t->>'result' <> 'new' and d.was is distinct from d.t->>'result')
             then r.r || jsonb_build_object('design', d.t || jsonb_build_object('with', (
                    select coalesce(jsonb_agg(jsonb_build_object('model_id', w.id, 'article', coalesce(m.article, (select q->>'article' from unnest(p_rows) q where q->>'model_id' = w.id limit 1)),
                                                                 'model_name', m.model_name) order by w.o), '[]'::jsonb)
                      from jsonb_array_elements_text(d.t->'with') with ordinality w(id, o) left join cat_models m on m.model_id = w.id)))
             else r.r end order by r.o), '{}')
    from unnest(p_rows) with ordinality r(r, o)
    cross join lateral (select case when r.r->>'status' in ('create', 'order') then p_take->(r.r->>'model_id') end t,
                               case p_before->>(r.r->>'model_id') when 'joined' then 'joins' when 'check' then 'check' else 'new' end was) d
$function$;
revoke execute on function public.stk_fold_rows(jsonb[], jsonb, jsonb) from public, anon, authenticated;
grant execute on function public.stk_fold_rows(jsonb[], jsonb, jsonb) to service_role;

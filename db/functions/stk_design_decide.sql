-- public.stk_design_decide(p_model text, p_with text, p_answer text, p_log bigint, p_actor text)
-- Generated from the database by db/dev/export_functions.sh. Change the function here, then make the migration
-- with db/dev/make_paste.sh — see db/functions/README.md
CREATE OR REPLACE FUNCTION public.stk_design_decide(p_model text, p_with text, p_answer text, p_log bigint, p_actor text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
-- An answer from Inventory's Review: only to a question that is still open, with a card it offered; an undo only of the
-- answer the page showed (p_log), while it is the last one about that reference.
declare v cat_fold_members;
begin
  if not ops_has_right(p_actor, 'manage_stock') then raise exception 'Your account cannot change stock.'; end if;
  -- an open Catalogue page asks its list again. First, as a load has this row before it takes the lock below
  update cat_facet_revision set counter = counter + 1 where singleton;
  perform pg_advisory_xact_lock(hashtext('cat_fold'));
  if p_answer = 'undo' then
    if p_log is distinct from (select max(l.id) from cat_fold_log l where l.model_id = p_model and l.answer <> 'undo'
         and not exists (select 1 from cat_fold_log u where u.answer = 'undo' and (u.was->>'undoes')::bigint = l.id)) then
      raise exception 'That answer was changed meanwhile.';
    end if;
  elsif p_answer in ('join', 'apart') then
    select * into v from cat_fold_members f where f.model_id = p_model;
    if not found or v.state <> 'check' or v.decided_by is not null then raise exception 'This question is closed already.'; end if;
    if p_answer = 'join' and not coalesce(p_with = any(v.suggested), false) then raise exception 'This question has changed. Look at it again.'; end if;
  end if;
  perform cat_fold_decide(p_model, p_with, p_answer, p_actor);
  if p_answer = 'join' then   -- which card was chosen, for the list of the latest answers
    update cat_fold_log set was = was || jsonb_build_object('with', p_with) where id = (select max(l.id) from cat_fold_log l where l.model_id = p_model and l.answer = 'join');
  end if;
end $function$;
revoke execute on function public.stk_design_decide(text, text, text, bigint, text) from public, anon, authenticated;
grant execute on function public.stk_design_decide(text, text, text, bigint, text) to service_role;

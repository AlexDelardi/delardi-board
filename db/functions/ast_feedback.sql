-- public.ast_feedback(p_id bigint, p_actor text, p_helpful boolean, p_text text)
-- Generated from the database by db/dev/export_functions.sh. Change the function here, then make the migration
-- with db/dev/make_paste.sh — see db/functions/README.md
CREATE OR REPLACE FUNCTION public.ast_feedback(p_id bigint, p_actor text, p_helpful boolean, p_text text)
 RETURNS boolean
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
begin
  -- one's own answer only: false for another person's and for a line that is not there
  update ast_log set helpful = p_helpful, feedback = nullif(btrim(p_text), '') where id = p_id and actor = p_actor;
  return found;
end $function$;
revoke execute on function public.ast_feedback(bigint, text, boolean, text) from public, anon, authenticated;
grant execute on function public.ast_feedback(bigint, text, boolean, text) to service_role;

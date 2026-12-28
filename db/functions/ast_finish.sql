-- public.ast_finish(p_id bigint, p jsonb)
-- Generated from the database by db/dev/export_functions.sh. Change the function here, then make the migration
-- with db/dev/make_paste.sh — see db/functions/README.md
CREATE OR REPLACE FUNCTION public.ast_finish(p_id bigint, p jsonb)
 RETURNS void
 LANGUAGE sql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
  -- what came of an accepted question; a key that is not there (no answer came) leaves its column empty
  update ast_log set
    answer = p->>'answer',
    status = p->>'status',
    card_ids = array(select jsonb_array_elements_text(case when jsonb_typeof(p->'card_ids') = 'array' then p->'card_ids' else '[]'::jsonb end)),
    found_ids = array(select jsonb_array_elements_text(case when jsonb_typeof(p->'found_ids') = 'array' then p->'found_ids' else '[]'::jsonb end)),
    lookups = p->'lookups',
    usd = coalesce((p->>'usd')::numeric, 0),
    ms = (p->>'ms')::int
  where id = p_id;
$function$;
revoke execute on function public.ast_finish(bigint, jsonb) from public, anon, authenticated;
grant execute on function public.ast_finish(bigint, jsonb) to service_role;

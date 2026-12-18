-- public.pos_cancel_draft(p_draft bigint, p_actor text)
-- Generated from the database by db/dev/export_functions.sh. Change the function here, then make the migration
-- with db/dev/make_paste.sh — see db/functions/README.md
CREATE OR REPLACE FUNCTION public.pos_cancel_draft(p_draft bigint, p_actor text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
begin
  delete from pos_drafts where draft_id = p_draft;
  if not found then raise exception 'suspended sale % not found', p_draft; end if;
  insert into pos_settings_log(actor, field, new_value)
  values (coalesce(nullif(btrim(p_actor), ''), 'unknown'), 'draft_cancelled', p_draft::text);
end $function$;
revoke execute on function public.pos_cancel_draft(bigint, text) from public, anon, authenticated;
grant execute on function public.pos_cancel_draft(bigint, text) to service_role;

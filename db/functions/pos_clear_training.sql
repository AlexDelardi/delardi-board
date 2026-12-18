-- public.pos_clear_training(p_actor text)
-- Generated from the database by db/dev/export_functions.sh. Change the function here, then make the migration
-- with db/dev/make_paste.sh — see db/functions/README.md
CREATE OR REPLACE FUNCTION public.pos_clear_training(p_actor text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare v_t int; v_d int;
begin
  delete from ops_tickets where source = 'training';
  get diagnostics v_t = row_count;
  delete from pos_drafts where mode = 'training';
  get diagnostics v_d = row_count;
  insert into pos_settings_log(actor, field, new_value)
  values (coalesce(nullif(btrim(p_actor), ''), 'unknown'), 'training_cleared',
          format('tickets %s, drafts %s', v_t, v_d));
  return jsonb_build_object('tickets', v_t, 'drafts', v_d);
end $function$;
revoke execute on function public.pos_clear_training(text) from public, anon, authenticated;
grant execute on function public.pos_clear_training(text) to service_role;

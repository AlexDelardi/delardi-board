-- public.pos_set_main_no(p_main text, p_actor text)
-- Generated from the database by db/dev/export_functions.sh. Change the function here, then make the migration
-- with db/dev/make_paste.sh — see db/functions/README.md
CREATE OR REPLACE FUNCTION public.pos_set_main_no(p_main text, p_actor text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare s public.pos_settings;
begin
  if p_main is null or p_main not in ('till', 'colibri') then raise exception 'main number must be till or colibri'; end if;
  select * into s from pos_settings where id = 1 for update;
  if s.main_ticket_no <> p_main then
    insert into pos_settings_log(actor, field, old_value, new_value)
    values (coalesce(nullif(btrim(p_actor), ''), 'unknown'), 'main_ticket_no', s.main_ticket_no, p_main);
    update pos_settings set main_ticket_no = p_main, updated_at = now(), updated_by = p_actor where id = 1;
  end if;
  return jsonb_build_object('main_ticket_no', p_main);
end $function$;
revoke execute on function public.pos_set_main_no(text, text) from public, anon, authenticated;
grant execute on function public.pos_set_main_no(text, text) to service_role;

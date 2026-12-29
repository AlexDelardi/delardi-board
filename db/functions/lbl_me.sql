-- public.lbl_me(p_actor text)
-- Generated from the database by db/dev/export_functions.sh. Change the function here, then make the migration
-- with db/dev/make_paste.sh — see db/functions/README.md
CREATE OR REPLACE FUNCTION public.lbl_me(p_actor text)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare u board_users%rowtype;
begin
  -- who may use Labels: an active person with the right "Print tags". Every function of the tool asks this first
  select * into u from board_users where name = p_actor and active;
  if not found or not u.can_print_tags then
    raise exception 'This account does not have access to Labels.';
  end if;
  return jsonb_build_object('name', u.name);
end $function$;
revoke execute on function public.lbl_me(text) from public, anon, authenticated;
grant execute on function public.lbl_me(text) to service_role;

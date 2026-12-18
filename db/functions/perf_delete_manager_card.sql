-- public.perf_delete_manager_card(p_card bigint, p_actor text)
-- Generated from the database by db/dev/export_functions.sh. Change the function here, then make the migration
-- with db/dev/make_paste.sh — see db/functions/README.md
CREATE OR REPLACE FUNCTION public.perf_delete_manager_card(p_card bigint, p_actor text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare v_me uuid := perf_manager_gate(p_actor); c perf_manager_cards%rowtype; v_old jsonb;
begin
  select * into c from perf_manager_cards where card_id = p_card for update;
  if not found then raise exception 'That card was not found. Open the month again.'; end if;
  v_old := perf_manager_card_stored(p_card, p_actor);
  delete from perf_manager_cards where card_id = p_card;
  insert into perf_input_log(actor, what, ref, old, new)
    values (p_actor, 'manager_card_delete', c.month::text || ' ' || coalesce((select u.name from board_users u where u.id = c.person_id), ''), v_old, null);
  return perf_managers(p_actor, c.month);
end $function$;
revoke execute on function public.perf_delete_manager_card(bigint, text) from public, anon, authenticated;
grant execute on function public.perf_delete_manager_card(bigint, text) to service_role;

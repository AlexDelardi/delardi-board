-- public.pos_rep_source(p_label text)
-- Generated from the database by db/dev/export_functions.sh. Change the function here, then make the migration
-- with db/dev/make_paste.sh — see db/functions/README.md
CREATE OR REPLACE FUNCTION public.pos_rep_source(p_label text)
 RETURNS text
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
-- The name stored for a seller picked at the till (kept for callers from before wave 5, slice 5.3b; the till itself
-- calls acc_seller_pick): the picked seller's name, 'Unassigned' for the store, else the till's refusal.
declare v uuid;
begin
  v := acc_seller_pick(p_label, format('choose a seller: %s is not a current sales rep', btrim(p_label)));
  return coalesce((select u.name from board_users u where u.id = v), 'Unassigned');
end $function$;
revoke execute on function public.pos_rep_source(text) from public, anon, authenticated;
grant execute on function public.pos_rep_source(text) to service_role;

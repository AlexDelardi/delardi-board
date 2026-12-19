-- public.acc_seller_label(p_person uuid)
-- Generated from the database by db/dev/export_functions.sh. Change the function here, then make the migration
-- with db/dev/make_paste.sh — see db/functions/README.md
CREATE OR REPLACE FUNCTION public.acc_seller_label(p_person uuid)
 RETURNS text
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
  -- The name a person is shown by in the sales lists (wave 5, slice 5.3b): their sales rep name (crm_rep_label), else
  -- their name. No one (null) for no person: the store as a whole, or an empty link. The same as acc_sellers.label.
  select coalesce(nullif(btrim(u.crm_rep_label), ''), u.name) from board_users u where u.id = p_person
$function$;
revoke execute on function public.acc_seller_label(uuid) from public, anon, authenticated;
grant execute on function public.acc_seller_label(uuid) to service_role;

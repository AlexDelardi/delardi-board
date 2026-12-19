-- public.pos_seller_label(p_person uuid, p_name text)
-- Generated from the database by db/dev/export_functions.sh. Change the function here, then make the migration
-- with db/dev/make_paste.sh — see db/functions/README.md
CREATE OR REPLACE FUNCTION public.pos_seller_label(p_person uuid, p_name text)
 RETURNS text
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
  -- The seller the till shows for a stored seller (wave 5, slice 5.3b): the label of the linked person
  -- (acc_seller_label); for no link, 'Shared (store)' when the stored name is the store's ('Unassigned', or the label
  -- itself), else nothing (null: no seller, or a name that is no seller), as the old list's lookup answered.
  select coalesce(acc_seller_label(p_person),
                  case when p_person is null and lower(btrim(p_name)) in ('unassigned', 'shared (store)') then 'Shared (store)' end)
$function$;
revoke execute on function public.pos_seller_label(uuid, text) from public, anon, authenticated;
grant execute on function public.pos_seller_label(uuid, text) to service_role;

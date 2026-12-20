-- public.acc_seller_pick(p_who text, p_msg text)
-- Generated from the database by db/dev/export_functions.sh. Change the function here, then make the migration
-- with db/dev/make_paste.sh — see db/functions/README.md
CREATE OR REPLACE FUNCTION public.acc_seller_pick(p_who text, p_msg text)
 RETURNS uuid
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
-- The seller a writer picked (wave 5, slice 5.3b), as the link to store beside the name. p_who is what the page or
-- service sent: a label as the pick lists show it, or a Colibri spelling (a seller's source name, an old spelling),
-- compared without case and outer spaces, so that old and new services are both understood.
--   * the store ('Unassigned', 'Shared (store)', the store's label in the seller list, or an old spelling of the
--     store): no one (null). The store has no person;
--   * else the person acc_person_of(p_who, 'seller') reads, who must be switched on and sell;
--   * else, and for an empty p_who, the refusal p_msg (the writer's own sentence; the page shows it).
declare
  k text := lower(btrim(coalesce(p_who, '')));
  v uuid;
begin
  if k <> '' and (k in ('unassigned', 'shared (store)')
                  or exists (select 1 from crm_sales_reps r where lower(btrim(r.source_name)) = 'unassigned' and lower(btrim(r.label)) = k)
                  or exists (select 1 from crm_rep_aliases a where lower(btrim(a.source_name)) = 'unassigned' and lower(btrim(a.alias)) = k)) then
    return null;
  end if;
  if k <> '' then
    v := acc_person_of(p_who, 'seller');
  end if;
  if v is null or not exists (select 1 from board_users u where u.id = v and u.active and u.sells) then
    raise exception '%', coalesce(nullif(btrim(p_msg), ''), 'Choose a seller from the list.');
  end if;
  return v;
end $function$;
revoke execute on function public.acc_seller_pick(text, text) from public, anon, authenticated;
grant execute on function public.acc_seller_pick(text, text) to service_role;

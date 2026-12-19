-- public.acc_seller_list_write()
-- Generated from the database by db/dev/export_functions.sh. Change the function here, then make the migration
-- with db/dev/make_paste.sh — see db/functions/README.md
CREATE OR REPLACE FUNCTION public.acc_seller_list_write()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
-- The old seller list as a view (wave 5, slice 5.3b5): crm_sales_reps shows the stored rows (crm_rep_names) with the
-- label and "active" of the linked person; an INSTEAD OF INSERT, UPDATE or DELETE trigger on the view sends each write
-- to crm_rep_names, so the Colibri import (crm_import_apply adds a new seller, crm_import_undo takes it away) and
-- older writers keep working. On an update, the label and "active" are stored only when the statement changes them
-- (a linked row shows the person's, which are not copied into the stored row); the source name, the link and the id
-- are stored as written. The row given back (RETURNING) is the view's row after the write.
declare
  r crm_rep_names%rowtype;
begin
  if tg_op = 'INSERT' then
    insert into crm_rep_names(id, source_name, label, active, person_id)
    values (coalesce(new.id, nextval('crm_sales_reps_id_seq'::regclass)), new.source_name, new.label, coalesce(new.active, true), new.person_id)
    returning * into r;
  elsif tg_op = 'UPDATE' then
    update crm_rep_names n
       set id = new.id,
           source_name = new.source_name,
           label = case when new.label is distinct from old.label then new.label else n.label end,
           active = case when new.active is distinct from old.active then new.active else n.active end,
           person_id = new.person_id
     where n.id = old.id
    returning * into r;
    if not found then return null; end if;
  else
    delete from crm_rep_names n where n.id = old.id returning * into r;
    if not found then return null; end if;
    return old;
  end if;
  select v.* into new from crm_sales_reps v where v.id = r.id;
  return new;
end $function$;
revoke execute on function public.acc_seller_list_write() from public, anon, authenticated;
grant execute on function public.acc_seller_list_write() to service_role;

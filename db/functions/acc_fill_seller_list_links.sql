-- public.acc_fill_seller_list_links()
-- Generated from the database by db/dev/export_functions.sh. Change the function here, then make the migration
-- with db/dev/make_paste.sh — see db/functions/README.md
CREATE OR REPLACE FUNCTION public.acc_fill_seller_list_links()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
-- Keeps the seller list's person links current (wave 5, slice 5.3a). One function for four triggers:
--   * crm_sales_reps, before an insert or an update of source_name or label: the row's person is the person whose
--     seller label is its label (acc_rep_person), unless the same statement sets person_id itself;
--   * crm_sales_reps, after an update that changed person_id: every old spelling of that seller takes the new person;
--   * crm_rep_aliases, before an insert or an update of source_name: the old spelling's person is its seller's
--     person, unless the same statement sets person_id itself;
--   * board_users, after an insert, a delete, or an update of crm_rep_label or active: the seller list rows whose
--     label is the old or the new label are worked out again (a switched-on person comes before a switched-off one).
-- No "last changed" date is written (these tables have none, and board_users is not written).
declare
  v_labels text[];
begin
  if tg_table_name = 'crm_sales_reps' and tg_when = 'BEFORE' then
    if tg_op = 'INSERT' and new.person_id is not null then return new; end if;
    if tg_op = 'UPDATE' and new.person_id is distinct from old.person_id then return new; end if;
    new.person_id := acc_rep_person(new.source_name, new.label);
    return new;
  elsif tg_table_name = 'crm_sales_reps' then
    update crm_rep_aliases a set person_id = new.person_id
     where a.source_name = new.source_name and a.person_id is distinct from new.person_id;
    return null;
  elsif tg_table_name = 'crm_rep_aliases' then
    if tg_op = 'INSERT' and new.person_id is not null then return new; end if;
    if tg_op = 'UPDATE' and new.person_id is distinct from old.person_id then return new; end if;
    new.person_id := (select r.person_id from crm_sales_reps r where r.source_name = new.source_name);
    return new;
  elsif tg_table_name = 'board_users' then
    if tg_op <> 'DELETE' then v_labels := array[lower(btrim(new.crm_rep_label))]; else v_labels := '{}'; end if;
    if tg_op <> 'INSERT' then
      if tg_op = 'UPDATE' and lower(btrim(new.crm_rep_label)) is not distinct from lower(btrim(old.crm_rep_label))
         and new.active is not distinct from old.active then
        return null;
      end if;
      v_labels := v_labels || lower(btrim(old.crm_rep_label));
    end if;
    update crm_sales_reps r set person_id = acc_rep_person(r.source_name, r.label)
     where lower(btrim(r.label)) = any (v_labels)
       and r.person_id is distinct from acc_rep_person(r.source_name, r.label);
    return null;
  end if;
  raise exception 'acc_fill_seller_list_links: not made for %', tg_table_name;
end $function$;
revoke execute on function public.acc_fill_seller_list_links() from public, anon, authenticated;
grant execute on function public.acc_fill_seller_list_links() to service_role;

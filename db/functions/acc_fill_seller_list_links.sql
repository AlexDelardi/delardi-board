-- public.acc_fill_seller_list_links()
-- Generated from the database by db/dev/export_functions.sh. Change the function here, then make the migration
-- with db/dev/make_paste.sh — see db/functions/README.md
CREATE OR REPLACE FUNCTION public.acc_fill_seller_list_links()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
-- Keeps the seller list's person links filled (wave 5: slice 5.3a; since 5.3b5 on crm_rep_names, the stored rows behind
-- the view crm_sales_reps, and a link once set is kept: the link is the truth). One function for four triggers:
--   * crm_rep_names, before an insert or an update of source_name or label: a row with no person takes the person whose
--     seller label is its label (acc_rep_person); a link the statement sets, or one the row already has, stays;
--   * crm_rep_names, after an update that changed person_id: every old spelling of that seller takes the new person;
--   * crm_rep_aliases, before an insert or an update of source_name: the old spelling's person is its seller's
--     person, unless the same statement sets person_id itself;
--   * board_users, after an insert, a delete, or an update of crm_rep_label or active: the seller list rows with no
--     person whose label is the new label are linked (a switched-on person comes before a switched-off one). A link
--     is never cleared or moved here: a sales rep name changed in Access renames the seller (the view shows the
--     person's label), and the row keeps its person. A deleted person's links are emptied by the foreign key.
-- No "last changed" date is written (these tables have none, and board_users is not written).
declare
  v_labels text[];
begin
  if tg_table_name = 'crm_rep_names' and tg_when = 'BEFORE' then
    if tg_op = 'INSERT' then
      if new.person_id is not null then return new; end if;   -- set by the statement
    elsif new.person_id is distinct from old.person_id or old.person_id is not null then
      return new;                                              -- set (or cleared) by the statement, or already linked
    end if;
    new.person_id := acc_rep_person(new.source_name, new.label);
    return new;
  elsif tg_table_name = 'crm_rep_names' then
    update crm_rep_aliases a set person_id = new.person_id
     where a.source_name = new.source_name and a.person_id is distinct from new.person_id;
    return null;
  elsif tg_table_name = 'crm_rep_aliases' then
    if tg_op = 'INSERT' and new.person_id is not null then return new; end if;
    if tg_op = 'UPDATE' and new.person_id is distinct from old.person_id then return new; end if;
    new.person_id := (select r.person_id from crm_rep_names r where r.source_name = new.source_name);
    return new;
  elsif tg_table_name = 'board_users' then
    if tg_op = 'DELETE' then return null; end if;
    if tg_op = 'UPDATE' and lower(btrim(new.crm_rep_label)) is not distinct from lower(btrim(old.crm_rep_label))
       and new.active is not distinct from old.active then
      return null;
    end if;
    v_labels := array[lower(btrim(new.crm_rep_label))];
    update crm_rep_names r set person_id = acc_rep_person(r.source_name, r.label)
     where r.person_id is null and lower(btrim(r.label)) = any (v_labels)
       and acc_rep_person(r.source_name, r.label) is not null;
    return null;
  end if;
  raise exception 'acc_fill_seller_list_links: not made for %', tg_table_name;
end $function$;
revoke execute on function public.acc_fill_seller_list_links() from public, anon, authenticated;
grant execute on function public.acc_fill_seller_list_links() to service_role;

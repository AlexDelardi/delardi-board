-- Wait at most 5 seconds for a lock (applied as one transaction): if it fails on a lock, nothing is changed; run it again.
set local lock_timeout = '5s';

-- The Board is retired: its service, page and right are gone from the repository. Its tables and the column
-- board_users.can_view_board stay as they are (nobody's value changes); only the Access tool stops listing the right,
-- and refuses to switch it, in the same words as for the refund right.
-- One more change, so that no new person quietly holds a right nobody can see or switch: the column's default for new
-- rows becomes false (it was true). Existing values are not touched.
alter table public.board_users alter column can_view_board set default false;

-- Whole bodies, copied from 20261212_dev_2_access.sql; the only changes are named below.

-- The switches the tool manages, in the order the matrix shows them. Change: "can_view_board" is no longer in the list.
create or replace function public.acc_right_keys() returns text[]
language sql immutable set search_path = public, pg_temp as $$
  select array[
    'can_view_crm', 'can_edit_crm', 'can_view_all_cockpits', 'can_export_crm', 'can_import_crm',
    'can_view_catalogue', 'can_manage_catalogue',
    'can_view_sales', 'can_post_sales', 'can_void_sales', 'can_manage_till',
    'can_view_stock', 'can_manage_stock', 'can_edit_stock', 'can_view_cost',
    'can_view_performance', 'can_edit_performance',
    'can_use_floor_tasks', 'can_use_backoffice_tasks', 'can_manage_tasks', 'can_view_sensitive', 'can_view_email_suggestions',
    'can_manage_access', 'can_view_logins']
$$;
revoke execute on function public.acc_right_keys() from public, anon, authenticated;

-- Change: the Board's right is refused like the refund right ("That right is not in use."), before the list is checked,
-- so a person who still holds it is neither changed nor logged. Everything else is as in dev_2.
create or replace function public.acc_set_right(p_actor text, p_person uuid, p_right text, p_on boolean) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare me jsonb := acc_me(p_actor); u board_users%rowtype; was boolean; v_on boolean := coalesce(p_on, false);
begin
  if p_right in ('can_refund_sales', 'can_view_board') then raise exception 'That right is not in use.'; end if;
  if p_right is null or not (p_right = any (acc_right_keys())) then raise exception 'That is not a right this tool manages.'; end if;
  select * into u from board_users where id = p_person for update;
  if not found then raise exception 'That person was not found.'; end if;
  if p_right = 'can_manage_access' and not v_on and u.id = (me->>'person_id')::uuid then
    raise exception 'You cannot remove your own access to this tool. Ask for it to be done for you.';
  end if;
  was := coalesce((to_jsonb(u)->>p_right)::boolean, false);
  if p_right = 'can_edit_stock' and v_on and not u.can_manage_stock then
    raise exception '"Edit stock records" needs "Manage stock".';
  end if;
  if p_right = 'can_edit_performance' and v_on and not u.can_view_performance then
    raise exception 'Give the right to see Performance first.';
  end if;
  -- "Edit Performance" needs "View Performance": switching the latter off switches the former off first (the table check
  -- forbids the pair for even a moment), logged too
  if p_right = 'can_view_performance' and not v_on and u.can_edit_performance then
    update board_users set can_edit_performance = false where id = p_person;
    insert into acc_log(actor, person_id, person, action, field, old_value, new_value) values (p_actor, u.id, u.name, 'right', 'can_edit_performance', 'true', 'false');
  end if;
  if was is distinct from v_on then
    execute format('update board_users set %I = $1 where id = $2', p_right) using v_on, p_person;   -- p_right is one of acc_right_keys()
    insert into acc_log(actor, person_id, person, action, field, old_value, new_value) values (p_actor, u.id, u.name, 'right', p_right, was::text, v_on::text);
  end if;
  -- "Edit stock records" needs "Manage stock": switching the latter off switches the former off, logged too
  if p_right = 'can_manage_stock' and not v_on and u.can_edit_stock then
    update board_users set can_edit_stock = false where id = p_person;
    insert into acc_log(actor, person_id, person, action, field, old_value, new_value) values (p_actor, u.id, u.name, 'right', 'can_edit_stock', 'true', 'false');
  end if;
  return acc_person_json(p_person);
end $$;
revoke execute on function public.acc_set_right(text, uuid, text, boolean) from public, anon, authenticated;

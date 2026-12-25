-- public.ops_has_right(p_actor text, p_right text)
-- Generated from the database by db/dev/export_functions.sh. Change the function here, then make the migration
-- with db/dev/make_paste.sh — see db/functions/README.md
CREATE OR REPLACE FUNCTION public.ops_has_right(p_actor text, p_right text)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
  select coalesce((
    select case p_right when 'manage_stock' then u.can_manage_stock
                        when 'edit_stock' then u.can_manage_stock and u.can_edit_stock
                         when 'view_stock' then u.can_view_stock
                        when 'view_cost' then u.can_view_cost
                        when 'view_performance' then u.can_view_performance
                        when 'manage_catalogue' then u.can_view_catalogue and u.can_manage_catalogue
                        -- Reserved and Marketing, set in the Catalogue: a right of its own, or "Manage stock"
                        when 'reserve_pieces' then u.can_view_catalogue and (u.can_reserve_pieces or u.can_manage_stock)
                        when 'manage_till' then u.can_manage_till   -- wave 4.2a: "Manage the till" (above 40% discount)
                        else false end
      from board_users u
     where u.name = p_actor and u.active
     limit 1), false);
$function$;
revoke execute on function public.ops_has_right(text, text) from public, anon, authenticated;
grant execute on function public.ops_has_right(text, text) to service_role;

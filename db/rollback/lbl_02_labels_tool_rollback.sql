-- Rollback of 20270128_lbl_02_labels_tool: the five functions lbl_me, lbl_rows, lbl_start, lbl_list and lbl_record go, and
-- so do the record of prints (lbl_prints), the tool's entry "labels" (Access is the seventh tool again), the right
-- "Print tags" with whoever held it, and its place in the list of rights Access manages (acc_right_keys gets its text
-- of before back, byte for byte). The pieces and their tag codes are not touched: that is part 1, and it stays.
-- FIRST take the Labels page and its service (labels-api) away, or leave them: without the functions the service
-- answers with an error, and without the entry no menu and no home page leads to the page.
-- THE RECORD OF PRINTS IS DELETED with its table: save it first when it is wanted. Applying the step again starts an
-- empty record, so every piece reads "No tag yet" though its tag hangs on it, and gives the right to nobody.
-- Sign-ins written down under "labels" stay in the log as they are. The Access page needs no change: it shows only the
-- rights the database names.
-- A lock not free within 5 seconds stops it with nothing changed: run it again. Safe to run twice.
begin;
set local lock_timeout = '5s';

drop function if exists public.lbl_record(text, uuid, text, jsonb);
drop function if exists public.lbl_list(text, jsonb);
drop function if exists public.lbl_start(text);
drop function if exists public.lbl_rows();
drop function if exists public.lbl_me(text);
-- its sequence, its index and its link to the pieces go with it
drop table if exists public.lbl_prints;

delete from public.app_tools where id = 'labels';
update public.app_tools set "position" = 7 where id = 'access' and "position" = 8;

CREATE OR REPLACE FUNCTION public.acc_right_keys()
 RETURNS text[]
 LANGUAGE sql
 IMMUTABLE
 SET search_path TO 'public', 'pg_temp'
AS $function$
  select array[
    'can_view_crm', 'can_edit_crm', 'can_view_all_cockpits', 'can_export_crm', 'can_import_crm',
    'can_view_catalogue', 'can_manage_catalogue', 'can_reserve_pieces', 'can_ask_assistant',
    'can_view_sales', 'can_post_sales', 'can_void_sales', 'can_manage_till',
    'can_view_stock', 'can_manage_stock', 'can_edit_stock', 'can_view_cost',
    'can_view_performance', 'can_edit_performance', 'can_view_manager_kpis', 'can_view_my_performance',
    'can_use_floor_tasks', 'can_use_backoffice_tasks', 'can_manage_tasks', 'can_view_sensitive', 'can_view_email_suggestions',
    'can_manage_access', 'can_view_logins']
$function$;
revoke execute on function public.acc_right_keys() from public, anon, authenticated;
grant execute on function public.acc_right_keys() to service_role;

alter table public.board_users drop column if exists can_print_tags;
commit;
notify pgrst, 'reload schema';

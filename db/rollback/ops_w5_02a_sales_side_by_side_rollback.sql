-- Rollback of 20261226_ops_w5_02a_sales_side_by_side: the five objects the migration made are dropped, the two
-- functions first, then the three views, each before what it reads. One transaction. Nothing else changes: no
-- data, no table, no other view or function, no right. Nothing reads these objects (no page, no service, no other
-- function), so nobody sees a difference and no service or page goes back with it. Safe to run twice. Then
-- notify pgrst, 'reload schema';
begin;
set local lock_timeout = '5s';

drop function if exists public.ops_sales_compare();
drop function if exists public.ops_sales_compare_detail();
drop view if exists public.crm_client_totals_next;
drop view if exists public.crm_lines_next;
drop view if exists public.ops_sale_lines;

commit;

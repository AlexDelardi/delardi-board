-- Sales side by side (slice 5.2a): where the CRM's copy of the sales (crm_lines) and the reading from the tickets
-- (crm_lines_next) differ. Read-only: it changes nothing and may be run on production at any time (as the owner in
-- the Supabase SQL Editor; the functions are open to the owner and service_role only). One row, one cell: the size
-- of both readings and
-- the number of differences of each kind; a kind with no difference is not named. No name and no amount is returned.
select public.ops_sales_compare();

-- The lines and clients behind a count: ids and the field, no name, no amount. Grouped, to see the kinds first:
-- select what, field, count(*) from public.ops_sales_compare_detail() group by 1, 2 order by 1, 2;
-- One kind (here: lines whose net differs), the first hundred:
-- select * from public.ops_sales_compare_detail() where what = 'line' and field = 'net' order by id limit 100;

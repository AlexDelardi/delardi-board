-- Sales side by side (slices 5.2a and 5.2b step 1): where the CRM's copy of the sales (crm_lines) and the reading
-- from the tickets and the Catalogue (crm_lines_next) differ. Read-only: it changes nothing and may be run on
-- production at any time (as the owner in the Supabase SQL Editor; the functions are open to the owner and
-- service_role only). One row, one cell: the size of both readings and the number of differences of each kind; a
-- kind with no difference is not named. No name and no amount is returned.
select public.ops_sales_compare();

-- The kinds, each "what.field":
--   line.only_in_copy, line.only_in_tickets, line.copy_twice, line.unlinked     lines the two do not share
--   line.client, .date, .brand, .qty, .gross, .discount, .discount_empty_or_zero, .net, .seller, .model
--                                                                               the sale's facts
--   line.category, .colour, .name_ru, .name_en, .picture     what the screens show beside them: the copy's stored
--       value against the Catalogue's, read now. The Catalogue's type wins for the category, so line.category is
--       the wording the CRM will change to.
--   line.category_broad     expected, no fault: the copy holds the design's broad category (jewellery, watch), as
--       the till writes it, where the new reading shows the type (ring, necklace). (5.2a's 'colour_kept_only' is
--       gone: it is line.colour now.)
--   line.item, .article                                      the copy's wording against the ticket line's
--   client.spend, .visits, .items, .first, .last, .sellers_seen, .sellers_seen_empty_or_zero, .stored_without_lines
--   day.lines, .net, .qty; brand.lines, .net
-- A line is named by its purchase number (id): the number of the ticket line (ops_ticket_lines.purchase_no), which
-- its line of the copy shares.

-- The lines and clients behind a count: ids and the field, no name, no amount. Grouped, to see the kinds first:
-- select what, field, count(*) from public.ops_sales_compare_detail() group by 1, 2 order by 1, 2;
-- One kind (here: lines whose net differs), the first hundred:
-- select * from public.ops_sales_compare_detail() where what = 'line' and field = 'net' order by id limit 100;

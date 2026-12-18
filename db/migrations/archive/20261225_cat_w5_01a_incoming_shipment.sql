-- Catalogue, wave 5, slice 1, part A (5.1a): a piece in transit shows the shipment written in Inventory.
-- Like every migration here, this file has no "begin" and "commit" of its own. In the Supabase SQL Editor run the
-- paste db/dev/make_paste.sh makes of it (one transaction, then  notify pgrst, 'reload schema';  which is only a
-- precaution here: the view keeps its columns).
set local lock_timeout = '5s';

-- What this changes: one view, cat_live_incoming, the list of pieces in transit the Catalogue reads for a design's
-- "in transit" lines (serial, size, shipment, date shipped).
--   * Before: the pieces came from the Inventory register (ops_pieces: state in_transit, with a variant), but the
--     shipment came only from the older list cat_incoming, found by serial. A piece whose shipment is written in
--     the register and nowhere else (every piece uploaded through Inventory) showed no shipment in the Catalogue.
--   * After: the register comes first and the older list is the fallback.
--       shipment    the register's (ops_pieces.shipment, spaces around it removed) when it is not empty; otherwise
--                   the older list's, as before
--       shipped_on  the register's (ops_pieces.shipped_on) when it is set; otherwise the date of the same row of
--                   the older list
--     The row of the older list is found as before, by the serial with capitals and outer spaces ignored. When two
--     rows there differ only in that, the one whose serial sorts first byte by byte is taken, always the same one
--     (before, it was whichever the database met first).
-- What people see: nothing new today. The Catalogue page shows "N in transit", the sizes and the date shipped; it
-- does not print the shipment. The service's answer now carries the shipment for every piece that has one in
-- Inventory, so whatever reads it later (labels, the website) gets one truth. The only visible change possible: a
-- "Shipped dd.mm" date for a piece whose date is in the older list only. A piece that had its shipment from the
-- older list keeps it.
-- What does not change: no data, no table, no function, no right. The view keeps its six columns, their order and
-- types, its option security_invoker, its owner and its rights (service_role only; closed to anon and
-- authenticated), so the functions that read it (the filters and counts) and the catalogue service work unchanged:
-- no service is deployed and no page changes for this. The same pieces are listed, one row each, as before.
-- Safe to run twice: "create or replace" with the same text changes nothing.
-- Undo: db/rollback/cat_w5_01a_incoming_shipment_rollback.sql puts the old text back.

create or replace view public.cat_live_incoming with (security_invoker = true) as
select o.serial,
       o.variant_id,
       o.model_id,
       o.size,
       coalesce(o.shipped_on, i.shipped_on) as shipped_on,
       coalesce(nullif(btrim(o.shipment), ''), i.shipment) as shipment
  from public.ops_pieces o
  left join lateral (
         select c.shipment, c.shipped_on
           from public.cat_incoming c
          where upper(btrim(c.serial)) = upper(btrim(o.serial))
          order by c.serial collate "C"
          limit 1) i on true
 where o.state = 'in_transit' and o.variant_id is not null;

-- The end check: the view is still read with the caller's rights and still closed to the outside roles. If not,
-- the transaction stops here and nothing is changed.
do $$
begin
  if not exists (select 1 from pg_class c where c.oid = 'public.cat_live_incoming'::regclass
                    and c.reloptions @> array['security_invoker=true']) then
    raise exception 'cat_live_incoming lost its option security_invoker';
  end if;
  if has_table_privilege('anon', 'public.cat_live_incoming', 'select')
     or has_table_privilege('authenticated', 'public.cat_live_incoming', 'select')
     or not has_table_privilege('service_role', 'public.cat_live_incoming', 'select') then
    raise exception 'cat_live_incoming: the rights are not as they were (service_role only)';
  end if;
end $$;

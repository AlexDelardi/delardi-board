-- Rollback of 20261225_cat_w5_01a_incoming_shipment: the view cat_live_incoming gets its text of before back, as
-- db/schema.sql held it: the shipment of a piece in transit comes only from the older list cat_incoming, and the
-- date shipped only from the register. One transaction. No data, no function and no right changes; the view keeps
-- its columns, its option security_invoker, its owner and its rights. The Catalogue then shows no shipment again
-- for a piece whose shipment is written only in Inventory. No service and no page goes back with it. Then
-- notify pgrst, 'reload schema';
begin;
set local lock_timeout = '5s';

create or replace view public.cat_live_incoming with (security_invoker = true) as
 SELECT serial,
    variant_id,
    model_id,
    size,
    shipped_on,
    ( SELECT i.shipment
           FROM public.cat_incoming i
          WHERE (upper(btrim(i.serial)) = upper(btrim(o.serial)))
         LIMIT 1) AS shipment
   FROM public.ops_pieces o
  WHERE ((state = 'in_transit'::text) AND (variant_id IS NOT NULL));

commit;

-- Catalogue: a design we hold but do not offer is not "Sold out" (backlog item 19).
set local lock_timeout = '5s';

-- A piece that is damaged, reserved or booked out is in the house but not offered, so the Catalogue counted it as
-- nothing and called its design "Sold out", the same as a design that is gone. From now on each colour and each design
-- carries three more counts beside the stock and the transit, one per reason. They are never part of the stock.
--
--   * cat_variants, cat_models: qty_damaged, qty_reserved, qty_booked_out. cat_refresh_stock() keeps them, from the
--     trigger that already runs on every change of a piece (and at the end of a Catalogue load).
--   * cat_models_is_new_default(), cat_variants_to_order_default() (before insert): a Catalogue load's rows name every
--     column, so a column its payload does not know would arrive empty; the three start at 0.
--   * cat_apply_incoming(): a design copied from a template for a shipment does not copy the template's held counts.
--   * cat_rebuild_facets_v2(): a new availability, "held": a design with nothing in the boutique, on its way or to
--     order that has a held piece; it sits on the colours that hold the piece. "out" (Sold out) is now a design with
--     no held piece either.
--   * cat_filter_v2(): "held" can be asked for like the others; it is offered among the options only when the caller
--     says held_reasons = true (or has chosen it). The service and the page of before never say so and see the five
--     options they know, so they keep working between this step and theirs.
-- Not changed: what is offered, the prices, the sizes, the order of the lists (avail_rank), who sees a hidden design.
--
-- Locks. The register first and for itself (reads go on), then the catalogue writers' lock, then the two catalogue
-- tables in one go, designs before colours: the order in which the till search and the Inventory list read them, so a read
-- that has begun finishes first and cannot deadlock with this step either. A piece being saved at that moment finishes first and cannot deadlock with
-- this step. The two new-column locks stop readers of the Catalogue until the commit, so nothing slow runs here: the
-- columns are added without rewriting a row, and only the few colours and designs that hold such a piece are written
-- (no other column of them, so updated_at stays). The filter tags are NOT rebuilt inside the step, which would keep
-- readers out for seconds: the caches are marked as due, and the next read of a Catalogue list rebuilds them once, as
-- after any change of a piece. When a lock is not free within 5 seconds the step stops, nothing changed: run it again.
--
-- Safe to run twice: the second run writes no row. Rights as before (functions: service_role only; the tables' rights
-- cover the new columns). Rollback: rollback/cat_held_01_counts_rollback.sql
lock table public.ops_pieces in exclusive mode;
do $$ begin perform pg_advisory_xact_lock(hashtext('cat_refresh_stock')); end $$;
lock table public.cat_models, public.cat_variants in access exclusive mode;

alter table public.cat_variants
  add column if not exists qty_damaged integer not null default 0,
  add column if not exists qty_reserved integer not null default 0,
  add column if not exists qty_booked_out integer not null default 0;
alter table public.cat_models
  add column if not exists qty_damaged integer not null default 0,
  add column if not exists qty_reserved integer not null default 0,
  add column if not exists qty_booked_out integer not null default 0;
comment on column public.cat_variants.qty_damaged is 'Pieces of this colour marked damaged. Held: here, not offered, never part of qty_stock. Kept by cat_refresh_stock.';
comment on column public.cat_variants.qty_reserved is 'Pieces of this colour that are reserved. Held: not offered, never part of qty_stock. Kept by cat_refresh_stock.';
comment on column public.cat_variants.qty_booked_out is 'Pieces of this colour that are booked out (on approval or loan). Held: not offered, never part of qty_stock. Kept by cat_refresh_stock.';
comment on column public.cat_models.qty_damaged is 'The sum of its colours'' qty_damaged. For staff only: catalogue-api sends it only when asked for the reasons.';
comment on column public.cat_models.qty_reserved is 'The sum of its colours'' qty_reserved. For staff only: catalogue-api sends it only when asked for the reasons.';
comment on column public.cat_models.qty_booked_out is 'The sum of its colours'' qty_booked_out. For staff only: catalogue-api sends it only when asked for the reasons.';

-- include: db/functions/cat_models_is_new_default.sql
-- include: db/functions/cat_variants_to_order_default.sql
-- include: db/functions/cat_refresh_stock.sql
-- include: db/functions/cat_apply_incoming.sql
-- include: db/functions/cat_rebuild_facets_v2.sql
-- include: db/functions/cat_filter_v2.sql

-- The counts of today, the same ones cat_refresh_stock() would write, on the rows that differ and in these columns only.
do $$
declare n_v int; n_m int;
begin
  update public.cat_variants v set qty_damaged = c.hd, qty_reserved = c.hr, qty_booked_out = c.hb
    from (select t.variant_id,
                 (count(*) filter (where o.state = 'damaged'))::int hd,
                 (count(*) filter (where o.state = 'reserved'))::int hr,
                 (count(*) filter (where o.state = 'booked_out'))::int hb
            from public.cat_variants t left join public.ops_pieces o on o.variant_id = t.variant_id
           group by t.variant_id) c
   where v.variant_id = c.variant_id
     and (v.qty_damaged, v.qty_reserved, v.qty_booked_out) is distinct from (c.hd, c.hr, c.hb);
  get diagnostics n_v = row_count;
  update public.cat_models m set qty_damaged = x.hd, qty_reserved = x.hr, qty_booked_out = x.hb
    from (select m2.model_id, coalesce(sum(v.qty_damaged), 0)::int hd, coalesce(sum(v.qty_reserved), 0)::int hr, coalesce(sum(v.qty_booked_out), 0)::int hb
            from public.cat_models m2 left join public.cat_variants v on v.model_id = m2.model_id
           group by m2.model_id) x
   where m.model_id = x.model_id
     and (m.qty_damaged, m.qty_reserved, m.qty_booked_out) is distinct from (x.hd, x.hr, x.hb);
  get diagnostics n_m = row_count;
  -- the filter tags are due: the next read of a Catalogue list rebuilds them (cat_refresh_if_dirty)
  if n_v + n_m > 0 then update public.cat_facet_revision set dirty = true where singleton and not dirty; end if;
end $$;

-- The step checks itself; on any doubt it stops and changes nothing.
do $$
declare f regprocedure; n int;
begin
  foreach f in array array['public.cat_models_is_new_default()', 'public.cat_variants_to_order_default()', 'public.cat_refresh_stock(text[])',
                           'public.cat_apply_incoming()', 'public.cat_rebuild_facets_v2()', 'public.cat_filter_v2(jsonb)']::regprocedure[] loop
    if not has_function_privilege('service_role', f, 'execute') then raise exception '%: service_role cannot run it', f; end if;
  end loop;
  select count(*) into n from public.lock_open_objects() o where o.kind <> 'default';   -- the platform's own default rights are not ours
  if n > 0 then raise exception '% object(s) open to the outside roles', n; end if;
end $$;

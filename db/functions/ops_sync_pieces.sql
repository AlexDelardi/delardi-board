-- public.ops_sync_pieces(p_run bigint)
-- Generated from the database by db/dev/export_functions.sh. Change the function here, then make the migration
-- with db/dev/make_paste.sh — see db/functions/README.md
CREATE OR REPLACE FUNCTION public.ops_sync_pieces(p_run bigint)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare v_arrived int := 0; v_transit int := 0; v_refreshed int := 0; v_raised int := 0; v_closed int := 0; n int;
  v_ours int := 0; v_diffs int := 0; v_completed int := 0; v_by_hand int := 0;
begin
  -- this load: stock first, then incoming serials that are not in stock
  create temp table ops_sync_load on commit drop as
  select distinct on (l.brand, l.k) l.*
    from (
      select m.brand, upper(btrim(p.serial)) k, btrim(p.serial) serial, m.article, m.model_id,
             p.variant_id, p.size, null::date shipped_on, 'in_stock' src, 1 pri, p.barcode, p.price_uzs
        from cat_pieces p
        join cat_variants v on v.variant_id = p.variant_id
        join cat_models   m on m.model_id   = v.model_id
      union all
      select m.brand, upper(btrim(i.serial)), btrim(i.serial), coalesce(i.article, m.article), m.model_id,
             i.variant_id, i.size, i.shipped_on, 'in_transit', 2, null::text, null::bigint
        from cat_incoming i
        left join cat_variants v on v.variant_id = i.variant_id
        join cat_models m on m.model_id = coalesce(i.model_id, v.model_id)
       where not exists (select 1 from cat_pieces s where upper(btrim(s.serial)) = upper(btrim(i.serial)))
    ) l
   order by l.brand, l.k, l.pri;

  -- a serial corrected by hand (ops_pieces.colibri_serial): the row Colibri lists under the old serial is the piece
  -- under its serial (and its brand as we spell it). Read so before any step, so the piece is seen, nothing is created
  -- and no review is raised; for a piece since sold or not received, the sync's rules for such a serial then apply
  -- to the corrected serial. A live piece comes before a sold one; a live piece that carries the old serial as its
  -- own keeps the row; when the load lists the piece's serial too, the aliased row is dropped
  create temp table ops_sync_alias on commit drop as
  select distinct on (ops_brand_key(o.brand), upper(btrim(o.colibri_serial)))
         ops_brand_key(o.brand) bk, upper(btrim(o.colibri_serial)) ck, btrim(o.serial) serial, upper(btrim(o.serial)) k, o.brand
    from ops_pieces o
   where o.colibri_serial is not null
     and not exists (select 1 from ops_pieces x
                      where x.state not in ('sold', 'not_received') and ops_brand_key(x.brand) = ops_brand_key(o.brand)
                        and upper(btrim(x.serial)) = upper(btrim(o.colibri_serial)))
   order by ops_brand_key(o.brand), upper(btrim(o.colibri_serial)), (o.state in ('sold', 'not_received')),
            o.state_since desc nulls last, o.piece_id;
  delete from ops_sync_load l
   using ops_sync_alias a
   where a.bk = ops_brand_key(l.brand) and a.ck = l.k
     and exists (select 1 from ops_sync_load x where ops_brand_key(x.brand) = a.bk and x.k = a.k);
  update ops_sync_load l set serial = a.serial, k = a.k, brand = a.brand
    from ops_sync_alias a
   where a.bk = ops_brand_key(l.brand) and a.ck = l.k;
  drop table ops_sync_alias;

  -- a piece set In transit by hand stays there when the load lists it in stock (it arrives through "Arrived", an upload
  -- or another hand change); counted as kept_by_hand
  v_by_hand := (select count(*) from ops_pieces o join ops_sync_load l on o.brand = l.brand and upper(btrim(o.serial)) = l.k
                 where o.state = 'in_transit' and l.src = 'in_stock' and ops_state_by_hand(o.piece_id));

  -- 1. in transit, now in stock → arrived
  with moved as (
    -- a piece that was on its way had no price yet: its first price comes with its arrival
    update ops_pieces o set state = 'in_stock', state_since = now(), updated_at = now(),
                            arrived_on = coalesce(o.arrived_on, (now() at time zone 'Asia/Tashkent')::date),
                            price_uzs = coalesce(o.price_uzs, l.price_uzs)
      from ops_sync_load l
     where o.state = 'in_transit' and l.src = 'in_stock'
       and o.brand = l.brand and upper(btrim(o.serial)) = l.k
       and not ops_state_by_hand(o.piece_id)
    returning o.piece_id, o.price_uzs, (select x.price_uzs is null from ops_pieces x where x.piece_id = o.piece_id) was_unpriced)
  , pr as (
    insert into ops_piece_changes(piece_id, field, old_value, new_value, source, actor)
    select piece_id, 'price', null, price_uzs::text, 'colibri_first_load', 'catalogue load' from moved where was_unpriced and price_uzs is not null
    returning piece_id)
  insert into ops_piece_events(piece_id, from_state, to_state, reason, ref_kind, ref_id, actor)
  select piece_id, 'in_transit', 'in_stock', 'arrived', 'cat_run', p_run::text, 'catalogue load' from moved;
  get diagnostics v_arrived = row_count;

  -- 1a. a serial Colibri has in stock that no piece of ours has ever carried, of the brand, colour and size of a piece
  --     the stock upload left in transit without its serial: that piece takes the serial and arrives (the oldest
  --     first), with its first price and barcode from the load, instead of step 4 creating a second piece. A serial
  --     that comes through the in-transit list completes the piece the same way but leaves it in transit
  create temp table ops_sync_complete on commit drop as
  with l as (
    select l.serial, l.price_uzs, l.barcode, l.src, ops_brand_key(l.brand) bk, l.variant_id, nullif(btrim(l.size), '') sz,
           row_number() over (partition by ops_brand_key(l.brand), l.variant_id, nullif(btrim(l.size), '') order by (l.src <> 'in_stock'), l.k) rn
      from ops_sync_load l
     where not exists (select 1 from ops_pieces x where upper(btrim(x.serial)) = l.k and ops_brand_key(x.brand) = ops_brand_key(l.brand))
  ), w as (
    select o.piece_id, o.serial old_serial, o.price_uzs old_price, ops_brand_key(o.brand) bk, o.variant_id, nullif(btrim(o.size), '') sz,
           row_number() over (partition by ops_brand_key(o.brand), o.variant_id, nullif(btrim(o.size), '') order by o.created_at, o.piece_id) rn
      from ops_pieces o
     where o.serial_pending and o.state = 'in_transit'
  )
  select w.piece_id, w.old_serial, w.old_price, l.serial, l.price_uzs, l.barcode, l.src,
         (l.src = 'in_stock' and not ops_state_by_hand(w.piece_id)) arrives,
         (l.src = 'in_stock' and ops_state_by_hand(w.piece_id)) kept
    from w join l on l.bk = w.bk and l.variant_id = w.variant_id and l.sz is not distinct from w.sz and l.rn = w.rn;
  update ops_pieces o set serial = c.serial, serial_pending = false,
         state = case when c.arrives then 'in_stock' else o.state end,
         state_since = case when c.arrives then now() else o.state_since end,
         arrived_on = case when c.arrives then coalesce(o.arrived_on, (now() at time zone 'Asia/Tashkent')::date) else o.arrived_on end,
         price_uzs = coalesce(o.price_uzs, c.price_uzs), barcode = coalesce(o.barcode, c.barcode), updated_at = now()
    from ops_sync_complete c
   where o.piece_id = c.piece_id;
  get diagnostics v_completed = row_count;
  insert into ops_piece_changes(piece_id, field, old_value, new_value, source, actor)
  select piece_id, 'serial', old_serial, serial, 'colibri_first_load', 'catalogue load' from ops_sync_complete
  union all
  select piece_id, 'price', null, price_uzs::text, 'colibri_first_load', 'catalogue load' from ops_sync_complete
   where old_price is null and price_uzs is not null;
  insert into ops_piece_events(piece_id, from_state, to_state, reason, ref_kind, ref_id, actor)
  select piece_id, 'in_transit', 'in_stock', 'arrived', 'cat_run', p_run::text, 'catalogue load' from ops_sync_complete where arrives;
  v_arrived := v_arrived + (select count(*) from ops_sync_complete where arrives);
  v_by_hand := v_by_hand + (select count(*) from ops_sync_complete where kept);
  drop table ops_sync_complete;

  -- 2. every live piece in this load is marked as seen. Nothing we hold is rewritten: the load only fills an
  --    empty barcode and an empty shipping date. What Colibri says differently waits in ops_colibri_diffs for a person.
  update ops_pieces o
     set shipped_on = coalesce(o.shipped_on, l.shipped_on), barcode = coalesce(o.barcode, l.barcode),
         last_seen_run = p_run, last_seen_at = now()
    from ops_sync_load l
   where o.state not in ('sold', 'not_received') and o.brand = l.brand and upper(btrim(o.serial)) = l.k;
  get diagnostics v_refreshed = row_count;

  create temp table ops_sync_cmp on commit drop as
  select o.piece_id, f.field, f.ours, f.colibri, f.data
    from ops_pieces o
    join ops_sync_load l on o.brand = l.brand and upper(btrim(o.serial)) = l.k
    cross join lateral (values
      ('price',   o.price_uzs::text,                l.price_uzs::text,              null::jsonb),
      ('size',    nullif(btrim(o.size), ''),        nullif(btrim(l.size), ''),      null::jsonb),
      ('barcode', nullif(btrim(o.barcode), ''),     nullif(btrim(l.barcode), ''),   null::jsonb),
      ('design',  o.variant_id,                     l.variant_id,
                  jsonb_build_object('article', l.article, 'model_id', l.model_id, 'variant_id', l.variant_id))
    ) f(field, ours, colibri, data)
   where o.state not in ('sold', 'not_received');
  -- an open line Colibri no longer backs (it agrees with us now, or says something else) is closed
  update ops_colibri_diffs d set status = 'superseded', decided_at = now()
    from ops_sync_cmp c
   where d.piece_id = c.piece_id and d.field = c.field and d.status = 'open'
     and (c.colibri is null or c.colibri is not distinct from c.ours or d.colibri is distinct from c.colibri);
  -- an open line still standing shows our value as it is today
  update ops_colibri_diffs d set ours = c.ours
    from ops_sync_cmp c
   where d.piece_id = c.piece_id and d.field = c.field and d.status = 'open' and d.ours is distinct from c.ours;
  -- a new line, unless this Colibri value was ever turned down ("keep ours") for this piece and field
  insert into ops_colibri_diffs(piece_id, field, ours, colibri, colibri_data, raised_run)
  select c.piece_id, c.field, c.ours, c.colibri, c.data, p_run
    from ops_sync_cmp c
   where c.colibri is not null and c.colibri is distinct from c.ours
     and not exists (select 1 from ops_colibri_diffs d where d.piece_id = c.piece_id and d.field = c.field and d.status = 'open')
     and not exists (select 1 from ops_colibri_diffs d
                      where d.piece_id = c.piece_id and d.field = c.field and d.status = 'kept' and d.colibri = c.colibri);
  get diagnostics v_diffs = row_count;
  drop table ops_sync_cmp;

  -- 3. auto-close reviews that no longer apply
  update ops_review r
     set status = 'auto_closed', resolved_at = now(), resolved_by = 'catalogue load'
    from ops_pieces o
   where r.piece_id = o.piece_id and r.status = 'open'
     and o.state not in ('sold', 'not_received')
     and ((r.kind in ('missing_from_export', 'dropped_from_incoming')
           and exists (select 1 from ops_sync_load l where l.brand = o.brand and l.k = upper(btrim(o.serial))))
       or (r.kind = 'overdue_in_transit' and o.state <> 'in_transit'));
  get diagnostics v_closed = row_count;

  -- 4. new pieces (no live piece with this brand + serial)
  -- a loaded serial whose piece the Delardi sales tool sold (and no live piece holds it): not created, not re-opened
  create temp table ops_sync_ours on commit drop as
  select distinct on (l.brand, l.k) l.brand, l.k, l.serial, o.piece_id, t.ticket_no
    from ops_sync_load l
    join ops_pieces o on o.state = 'sold' and o.brand = l.brand and upper(btrim(o.serial)) = l.k
    join ops_ticket_lines tl on tl.line_id = o.sold_line_id
    join ops_tickets t on t.ticket_id = tl.ticket_id and t.source = 'delardi'
   where not exists (select 1 from ops_pieces x
                      where x.state not in ('sold', 'not_received') and x.brand = l.brand and upper(btrim(x.serial)) = l.k)
   order by l.brand, l.k, o.state_since desc nulls last;
  v_ours := (select count(*) from ops_sync_ours);
  insert into ops_review(piece_id, kind, raised_run, note)
  select u.piece_id, 'ticket_conflict', p_run, format('serial %s is in the stock load but was sold on %s', u.serial, u.ticket_no)
    from ops_sync_ours u
   where not exists (select 1 from ops_review r where r.piece_id = u.piece_id and r.kind = 'ticket_conflict' and r.status = 'open');
  get diagnostics n = row_count;
  v_raised := v_raised + n;

  -- a serial of a piece set Not received by hand (no live piece carries it) is not created again and raises no review
  v_by_hand := v_by_hand + (select count(*) from ops_sync_load l
   where not exists (select 1 from ops_pieces o
                      where o.state not in ('sold', 'not_received') and o.brand = l.brand and upper(btrim(o.serial)) = l.k)
     and not exists (select 1 from ops_sync_ours u where u.brand = l.brand and u.k = l.k)
     and exists (select 1 from ops_pieces o
                  where o.state = 'not_received' and o.brand = l.brand and upper(btrim(o.serial)) = l.k
                    and ops_state_by_hand(o.piece_id)));
  create temp table ops_sync_new on commit drop as
  select l.* from ops_sync_load l
   where not exists (select 1 from ops_pieces o
                      where o.state not in ('sold', 'not_received') and o.brand = l.brand and upper(btrim(o.serial)) = l.k)
     and not exists (select 1 from ops_sync_ours u where u.brand = l.brand and u.k = l.k)
     and not exists (select 1 from ops_pieces o
                      where o.state = 'not_received' and o.brand = l.brand and upper(btrim(o.serial)) = l.k
                        and ops_state_by_hand(o.piece_id));
  v_raised := v_raised + (select count(*) from ops_sync_new l
                           where exists (select 1 from ops_pieces o where o.state in ('sold', 'not_received')
                                            and o.brand = l.brand and upper(btrim(o.serial)) = l.k));
  with ins as (
    insert into ops_pieces(store_id, brand, serial, article, model_id, variant_id, size, state, shipped_on,
                           last_seen_run, last_seen_at, barcode, price_uzs)
    select 1, brand, serial, article, model_id, variant_id, size, src, shipped_on, p_run, now(), barcode, price_uzs from ops_sync_new
    returning piece_id, state, brand, serial, price_uzs)
  , pr as (
    -- the first price of a new piece comes from Colibri; after that only our tools change it
    insert into ops_piece_changes(piece_id, field, old_value, new_value, source, actor)
    select piece_id, 'price', null, price_uzs::text, 'colibri_first_load', 'catalogue load' from ins where price_uzs is not null
    returning piece_id)
  , ev as (
    insert into ops_piece_events(piece_id, from_state, to_state, reason, ref_kind, ref_id, actor)
    select piece_id, null, state, case when state = 'in_stock' then 'arrived' else 'initial_load' end,
           'cat_run', p_run::text, 'catalogue load' from ins
    returning piece_id)
  insert into ops_review(piece_id, kind, raised_run, note)
  select i.piece_id, 'serial_reused', p_run, 'serial was sold or not received before'
    from ins i
   where exists (select 1 from ops_pieces o where o.state in ('sold', 'not_received') and o.brand = i.brand
                                              and upper(btrim(o.serial)) = upper(btrim(i.serial)));
  v_arrived := v_arrived + (select count(*) from ops_sync_new where src = 'in_stock');
  v_transit := (select count(*) from ops_sync_new where src = 'in_transit');

  -- 5. live pieces on the floor not in this load and held by no ticket line → review (once)
  insert into ops_review(piece_id, kind, raised_run)
  select o.piece_id, 'missing_from_export', p_run
    from ops_pieces o
   where o.state in ('in_stock', 'reserved', 'booked_out', 'damaged')
     and not (o.from_upload and o.last_seen_run is null)
     and not exists (select 1 from ops_sync_load l where l.brand = o.brand and l.k = upper(btrim(o.serial)))
     and not exists (select 1 from ops_ticket_lines t where t.piece_id = o.piece_id)
     and not exists (select 1 from ops_review r
                      where r.piece_id = o.piece_id and r.kind = 'missing_from_export' and r.status = 'open');
  get diagnostics n = row_count;
  v_raised := v_raised + n;

  -- 6. in transit but gone from the incoming list without arriving → review (once)
  insert into ops_review(piece_id, kind, raised_run)
  select o.piece_id, 'dropped_from_incoming', p_run
    from ops_pieces o
   where o.state = 'in_transit'
     and not (o.from_upload and o.last_seen_run is null)
     and not exists (select 1 from ops_sync_load l where l.brand = o.brand and l.k = upper(btrim(o.serial)))
     and not exists (select 1 from ops_review r
                      where r.piece_id = o.piece_id and r.kind = 'dropped_from_incoming' and r.status = 'open');
  get diagnostics n = row_count;
  v_raised := v_raised + n;

  -- 7. in transit > 60 days after shipment (or first sighting) → review; after "still coming", 60 days after the answer
  insert into ops_review(piece_id, kind, raised_run)
  select o.piece_id, 'overdue_in_transit', p_run
    from ops_pieces o
   where o.state = 'in_transit'
     and coalesce(o.shipped_on, o.first_seen_at::date) < current_date - 60
     and not (o.from_upload and o.last_seen_run is null)
     and not exists (select 1 from ops_review r
                      where r.piece_id = o.piece_id and r.kind in ('overdue_in_transit', 'dropped_from_incoming')
                        and (r.status = 'open' or r.resolved_at > now() - interval '60 days'));
  get diagnostics n = row_count;
  v_raised := v_raised + n;

  drop table ops_sync_load;
  drop table ops_sync_new;
  drop table ops_sync_ours;
  return jsonb_build_object('arrived', v_arrived, 'in_transit', v_transit, 'refreshed', v_refreshed,
                            'review_raised', v_raised, 'review_closed', v_closed,
                            'sold_by_us_in_load', v_ours, 'differences', v_diffs)
         || case when v_completed > 0 then jsonb_build_object('serial_completed', v_completed) else '{}'::jsonb end
         || case when v_by_hand > 0 then jsonb_build_object('kept_by_hand', v_by_hand) else '{}'::jsonb end;
end $function$;
revoke execute on function public.ops_sync_pieces(bigint) from public, anon, authenticated;
grant execute on function public.ops_sync_pieces(bigint) to service_role;

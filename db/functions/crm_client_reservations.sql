-- public.crm_client_reservations(p_id text)
-- Generated from the database by db/dev/export_functions.sh. Change the function here, then make the migration
-- with db/dev/make_paste.sh — see db/functions/README.md
CREATE OR REPLACE FUNCTION public.crm_client_reservations(p_id text)
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
  -- The pieces reserved for a client: now, and before with how each reservation ended (26 Dec 2026). Set in the Catalogue
  -- or in Inventory, it is one register. A record merged into this one counts as this one (crm_client_now).
  -- A reservation is an unbroken run of a piece's history in which it stands reserved for this client; another day or
  -- note does not end it, another client does. Before 26 Dec 2026 the history did not say for whom.
  with ids as (select n.client_id from crm_client_now n where n.client_now = p_id),
  ev as (
    select e.event_id, e.piece_id, e.at, e.actor, e.to_state, coalesce(e.to_state = 'reserved' and e.client_id in (select client_id from ids), false) mine
      from ops_piece_events e
     where e.piece_id in (select x.piece_id from ops_piece_events x where x.client_id in (select client_id from ids))
       -- a line of the history that leaves the reservation as it is
       and not (e.to_state = 'reserved' and e.from_state = 'reserved' and e.reason <> 'reservation_changed')
  ), marked as (
    select ev.*, count(*) filter (where not mine) over w breaks,
           lead(to_state) over w next_state, lead(at) over w next_at
      from ev window w as (partition by piece_id order by event_id)
  ), runs as (
    select piece_id, breaks, min(event_id) first_id, min(at) since, (array_agg(actor order by event_id))[1] actor,
           (array_agg(next_state order by event_id desc))[1] ended_state, (array_agg(next_at order by event_id desc))[1] ended_at,
           row_number() over (partition by piece_id order by breaks desc) latest
      from marked where mine group by piece_id, breaks
  ), sale as (   -- sold to this client in the end, also when it was put back in stock first: the till sells what is in stock
    select o.piece_id, t.ticket_id, coalesce(t.display_no, t.ticket_no) ticket_no, t.sold_at
      from ops_pieces o join ops_ticket_lines l on l.line_id = o.sold_line_id join ops_tickets t on t.ticket_id = l.ticket_id
     where o.state = 'sold' and t.status = 'posted' and t.client_id in (select client_id from ids)
  ), piece as (
    select o.*, jsonb_build_object('piece_id', o.piece_id, 'brand', o.brand, 'article', o.article, 'item', coalesce(m.model_name, m.collection),
             'category', m.retail_category, 'serial', o.serial, 'size', o.size, 'cat_model_id', o.model_id, 'cat_variant_id', o.variant_id,
             'cat_name_en', d.name_en, 'cat_name_ru', d.name_ru, 'cat_thumb_url', d.thumb_url) j
      from ops_pieces o left join cat_models m on m.model_id = o.model_id
      left join lateral cat_txn_display(o.model_id, o.variant_id, null) d on true
     where o.piece_id in (select piece_id from runs) or (o.state = 'reserved' and o.hold_client_id in (select client_id from ids))
  )
  select jsonb_build_object(
    'now', coalesce((select jsonb_agg(p.j || jsonb_build_object('until', p.hold_until, 'note', p.state_note, 'price_uzs', p.price_uzs,
               'since', coalesce(r.since, p.state_since), 'by', r.actor) order by p.hold_until nulls last, r.since, p.serial)
        from piece p left join runs r on r.piece_id = p.piece_id and r.latest = 1 and r.ended_state is null
       where p.state = 'reserved' and p.hold_client_id in (select client_id from ids)), '[]'::jsonb),
    'before', coalesce((select jsonb_agg(z.j order by z.ended_at desc, z.first_id desc) from (
        select r.ended_at, r.first_id, p.j || jsonb_build_object('since', r.since, 'by', r.actor, 'to', r.ended_at,
                 'ended', case when s.piece_id is not null then 'bought' when r.ended_state = 'sold' then 'sold' when r.ended_state = 'in_stock' then 'released'
                               when r.ended_state = 'reserved' then 'changed' else 'other' end,
                 'sold_at', s.sold_at, 'ticket_id', s.ticket_id, 'ticket_no', s.ticket_no) j
          from runs r join piece p on p.piece_id = r.piece_id left join sale s on s.piece_id = r.piece_id and r.latest = 1
         where r.ended_state is not null order by r.ended_at desc, r.first_id desc limit 200) z), '[]'::jsonb));
$function$;
revoke execute on function public.crm_client_reservations(text) from public, anon, authenticated;
grant execute on function public.crm_client_reservations(text) to service_role;

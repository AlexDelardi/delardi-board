-- Catalogue and CRM: a piece reserved for a client of the CRM (the owner, 26 Dec 2026).
--   1. ops_piece_events.client_id: for whom a piece was reserved or lent, kept in its history. Nothing is filled in for
--      before: the history did not say (no piece was reserved on that day).
--   2. "Change": a reserved piece gets another day, client or note without going back in stock (reason
--      reservation_changed), by the same function and right as Reserve (cat_set_piece_state).
--   3. crm_client_reservations: the pieces reserved for a client now, and before with how each ended, for the client's page.
--   4. Two records merged: a piece held for the duplicate is held for the one that is kept. A client with a piece reserved
--      cannot be deleted. The Cockpit's "reservations": a rep's clients' reservations whose day is today or gone by.
-- The pages and the services from before work with it. Safe to run twice.
-- Undo: db/rollback/cat_reserve_01_client_rollback.sql. Test: db/tests/cat_t13_reserve_client.sql.
set local lock_timeout = '5s';

alter table public.ops_piece_events add column if not exists client_id text;
do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'ops_piece_events_client_id_fkey' and conrelid = 'public.ops_piece_events'::regclass) then
    alter table public.ops_piece_events add constraint ops_piece_events_client_id_fkey foreign key (client_id) references public.crm_clients(client_id);
  end if;
end $$;
create index if not exists ops_piece_events_client on public.ops_piece_events (client_id) where client_id is not null;
comment on column public.ops_piece_events.client_id is 'For whom the piece was reserved or lent with this change. The client it named then: a record merged since is read under the one that was kept (crm_client_now).';

alter table public.ops_piece_events drop constraint if exists ops_piece_events_reason_check;
alter table public.ops_piece_events add constraint ops_piece_events_reason_check check (reason = any (array['initial_load', 'arrived', 'sold', 'refunded',
  'reserved', 'released', 'booked_out', 'returned_from_loan', 'damaged', 'repaired', 'review_resolved', 'serial_reused', 'shipped', 'manual_correction',
  'reservation_changed']) or reason like 'void: %');

-- include: db/functions/ops_move_state.sql
-- include: db/functions/ops_edit_state.sql
-- include: db/functions/cat_set_piece_state.sql
-- include: db/functions/crm_client_reservations.sql
-- include: db/functions/crm_merge.sql
-- include: db/functions/crm_set_state.sql
-- include: db/functions/crm_cockpit.sql

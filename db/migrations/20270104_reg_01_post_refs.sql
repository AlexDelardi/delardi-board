-- Cash Registry, wave 6, slice 6.4, part C: one reference per posting attempt.
-- The till sends a one-time number with each press of Post. When the answer is lost, it asks the database about that
-- number and hears "posted", "not posted" or "still running"; the same number can never make a second ticket.
-- New objects only: nothing that exists changes (pos_post_sale and ops_tickets stay as they are, so no reader of a
-- ticket can show the new data), and nobody uses them until sales-api is deployed.
-- Run it when nobody is selling: the links to ops_tickets and board_users hold those two tables against writing for a
-- moment. A lock that is not free within 5 seconds stops it with nothing changed: run it again. Safe to run twice.
-- Undo: db/rollback/reg_01_post_refs_rollback.sql (keeps the table, and says why). Test: db/tests/pos_t11_post_refs.sql.
-- Like every migration here, this file has no "begin" and "commit" of its own (db/dev/make_paste.sh makes the paste).
set local lock_timeout = '5s';

-- No name of a client, no phone and no text of the sale is kept: digest is a fingerprint, answer holds references, the
-- mode and the total.
create table if not exists public.pos_post_refs (
  post_ref   uuid primary key,                                                      -- made by the till at Post
  state      text not null check (state in ('posted', 'closed')),
  actor      text not null,                                                         -- who posted, or who closed it by asking
  actor_id   uuid references public.board_users(id) on delete set null,             -- the person of that name (trigger)
  digest     text,                                                                  -- sha256 of the sale as received; empty when closed (by a refusal or a check)
  ticket_id  uuid references public.ops_tickets(ticket_id) on delete set null,      -- empty again when test sales are cleared
  answer     jsonb,                                                                 -- what the till was answered: references, mode, total
  created_at timestamptz not null default now(),
  constraint pos_post_refs_closed_empty check (state <> 'closed' or (ticket_id is null and answer is null)),
  constraint pos_post_refs_posted_full check (state <> 'posted' or (answer is not null and digest is not null))
);
comment on table public.pos_post_refs is 'One row per posting attempt of the till that reached the database (pos_post_once) or was asked about (pos_post_check): posted, or closed as not posted. NEVER delete a row and never drop this table: a posted sale whose row is gone would be answered "not posted", and could be sold a second time. Kept for good; a few rows a day. Written by those two functions only. Wave 6, slice 6.4.';
comment on column public.pos_post_refs.state is 'posted: the ticket exists. closed: this attempt was not posted and never will be (the sale was refused, or someone asked before it was posted).';
comment on column public.pos_post_refs.digest is 'sha256 of the whole sale as the service sent it, without the reference. The same reference with another sale is refused.';

-- one ticket, one reference; also the index the link to ops_tickets needs when test sales are cleared
create unique index if not exists pos_post_refs_ticket_id_key on public.pos_post_refs (ticket_id) where ticket_id is not null;
create index if not exists pos_post_refs_actor_id_idx on public.pos_post_refs (actor_id) where actor_id is not null;

-- the link to the person beside the name, as in the other "who did it" logs (slice 5.3c)
drop trigger if exists pos_post_refs_actor_links on public.pos_post_refs;
create trigger pos_post_refs_actor_links before insert or update of actor on public.pos_post_refs
  for each row execute function public.acc_fill_actor_links('actor', 'actor_id');

-- closed to everyone but the services, as pos_drafts is: row security on with no policy, no right for the outside roles
alter table public.pos_post_refs enable row level security;
revoke all on table public.pos_post_refs from public, anon, authenticated;
grant all on table public.pos_post_refs to service_role;

-- include: db/functions/pos_post_once.sql
-- include: db/functions/pos_post_check.sql

-- End check: the step stops, changing nothing, when something of it is open to the outside roles.
do $$
declare n bigint;
begin
  select count(*) into n from public.lock_open_objects() o where o.kind <> 'default';
  if n > 0 then raise exception '% object(s) open to the outside roles', n; end if;
end $$;

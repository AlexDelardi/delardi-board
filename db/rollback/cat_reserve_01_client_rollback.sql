-- Rollback of 20270122_cat_reserve_01_client: the six functions get their texts of before back, byte for byte, and
-- crm_client_reservations goes. A piece reserved now stays reserved, with its client, its day and its note.
--
-- FIRST put the crm-api and the catalogue-api of before back: the new crm-api calls the function, the new Catalogue page
-- offers "Change", which the database then refuses.
-- Nothing of the history is lost: the column client_id goes only when no line holds a client, and the reason
-- reservation_changed leaves the list for new lines only, when a line has it.
-- A lock not free within 5 seconds stops it with nothing changed: run it again. Safe to run twice. Then notify pgrst,
-- 'reload schema';
begin;
set local lock_timeout = '5s';

CREATE OR REPLACE FUNCTION public.ops_move_state(p_piece uuid, p_state text, p_actor text, p_note text, p_client text, p_until date, p_reason text, p_ref_kind text, p_ref_id text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare v_from text; v_reason text;
begin
  select state into v_from from ops_pieces where piece_id = p_piece for update;
  if not found then raise exception 'piece % not found', p_piece; end if;
  if not ((v_from = 'in_stock' and p_state in ('reserved', 'booked_out', 'damaged'))
       or (v_from in ('reserved', 'booked_out', 'damaged') and p_state = 'in_stock')
       or (v_from = 'in_transit' and p_state = 'not_received' and p_ref_kind = 'review')) then
    raise exception 'state % → % is not allowed', v_from, p_state;
  end if;
  v_reason := coalesce(p_reason, case
    when p_state = 'reserved'   then 'reserved'
    when p_state = 'booked_out' then 'booked_out'
    when p_state = 'damaged'    then 'damaged'
    when v_from  = 'reserved'   then 'released'
    when v_from  = 'booked_out' then 'returned_from_loan'
    when v_from  = 'damaged'    then 'repaired' end);
  update ops_pieces
     set state          = p_state,
         state_since    = now(),
         hold_client_id = case when p_state in ('reserved', 'booked_out') then p_client end,
         hold_until     = case when p_state in ('reserved', 'booked_out') then p_until end,
         state_note     = case when p_state = 'in_stock' then null else p_note end,
         updated_at     = now()
   where piece_id = p_piece;
  insert into ops_piece_events(piece_id, from_state, to_state, reason, ref_kind, ref_id, actor, note)
  values (p_piece, v_from, p_state, v_reason, p_ref_kind, p_ref_id, p_actor, p_note);
end $function$;
revoke execute on function public.ops_move_state(uuid, text, text, text, text, date, text, text, text) from public, anon, authenticated;
grant execute on function public.ops_move_state(uuid, text, text, text, text, date, text, text, text) to service_role;

CREATE OR REPLACE FUNCTION public.ops_edit_state(p_piece uuid, p_state text, p_actor text, p_note text, p_client text DEFAULT NULL::text, p_until date DEFAULT NULL::date)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare o record; v_note text := nullif(btrim(coalesce(p_note, '')), ''); v_hold boolean;
begin
  if not ops_has_right(p_actor, 'edit_stock') then raise exception 'Your account cannot edit stock records.'; end if;
  select * into o from ops_pieces where piece_id = p_piece for update;
  if not found then raise exception 'The piece was not found.'; end if;
  if p_state is null or p_state not in ('in_transit', 'in_stock', 'reserved', 'booked_out', 'damaged', 'not_received', 'sold') then
    raise exception 'Unknown status.';
  end if;
  if p_state = 'sold' then raise exception 'A sale is made at the till.'; end if;
  if o.state = 'sold' then raise exception 'A sold piece changes only through its ticket.'; end if;
  if o.state = p_state then raise exception 'The piece already has this status.'; end if;
  if v_note is null then raise exception 'Write why the status is changed.'; end if;
  -- a piece without its serial stays in transit or becomes not received: reserved, booked out and damaged all lead
  -- back to "in stock" through the ordinary buttons, which do not ask for a serial
  if o.serial_pending and p_state not in ('in_transit', 'not_received') then raise exception 'serial needed'; end if;

  v_hold := p_state in ('reserved', 'booked_out');
  begin
    update ops_pieces set state = p_state, state_since = now(),
           state_note = case when p_state = 'in_stock' then null else v_note end,
           hold_client_id = case when v_hold then nullif(btrim(coalesce(p_client, '')), '') end,
           hold_until = case when v_hold then p_until end,
           arrived_on = case when p_state = 'in_stock' and o.state in ('in_transit', 'not_received') and o.arrived_on is null
                             and not stk_piece_has_arrival_doc(p_piece)
                             then (now() at time zone 'Asia/Tashkent')::date else o.arrived_on end,
           updated_at = now()
     where piece_id = p_piece;
  exception when unique_violation then
    -- a Not received piece back to a live status while another live piece of the brand carries its serial
    raise exception 'Another piece already carries this serial.';
  end;
  insert into ops_piece_events(piece_id, from_state, to_state, reason, ref_kind, actor, note)
    values (p_piece, o.state, p_state, 'manual_correction', 'manual', p_actor, v_note);
  -- the status was set by a person: the questions about where the piece is are answered (serial reviews stay open)
  update ops_review set status = 'resolved', resolution = 'status_by_hand', resolved_by = p_actor, resolved_at = now(), note = v_note
   where piece_id = p_piece and status = 'open'
     and kind in ('missing_from_export', 'dropped_from_incoming', 'overdue_in_transit');
end $function$;
revoke execute on function public.ops_edit_state(uuid, text, text, text, text, date) from public, anon, authenticated;
grant execute on function public.ops_edit_state(uuid, text, text, text, text, date) to service_role;

CREATE OR REPLACE FUNCTION public.cat_set_piece_state(p_piece uuid, p_from text, p_state text, p_actor text, p_note text DEFAULT NULL::text, p_client text DEFAULT NULL::text, p_until date DEFAULT NULL::date, p_since timestamp with time zone DEFAULT NULL::timestamp with time zone)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare
  v_state text; v_since timestamptz; v_note text := nullif(btrim(coalesce(p_note, '')), ''); v_client text := nullif(upper(btrim(coalesce(p_client, ''))), '');
begin
  -- Reserved and Marketing ("booked_out"), set and taken off in the Catalogue. Damaged, a status by hand and everything
  -- else stay with Inventory. What is written, and the history, is ops_move_state's, as for Inventory's own buttons.
  if not ops_has_right(p_actor, 'reserve_pieces') then raise exception 'Your account cannot reserve or lend pieces.'; end if;
  if not coalesce((p_from = 'in_stock' and p_state in ('reserved', 'booked_out')) or (p_from in ('reserved', 'booked_out') and p_state = 'in_stock'), false) then
    raise exception 'That change is not made in the Catalogue.';
  end if;
  select state, state_since into v_state, v_since from ops_pieces where piece_id = p_piece for update;
  if not found then raise exception 'The piece was not found.'; end if;
  -- the page says what it saw, and since when it stood: somebody else may have reserved, sold or returned the piece since,
  -- or released it and reserved it for another client
  if v_state <> p_from or v_since is distinct from p_since then raise exception 'The piece has changed meanwhile. Look again.'; end if;
  if p_state = 'booked_out' and v_note is null then raise exception 'Write who has it and why.'; end if;
  if length(v_note) > 500 then raise exception 'The note can be at most 500 characters.'; end if;
  if p_state <> 'in_stock' and p_until < (now() at time zone 'Asia/Tashkent')::date then raise exception 'The date is in the past.'; end if;
  if p_state <> 'reserved' then v_client := null; end if;
  if v_client is not null and not exists (select 1 from crm_clients where client_id = v_client) then raise exception 'No client with that reference.'; end if;
  perform ops_move_state(p_piece, p_state, p_actor, v_note, v_client, case when p_state <> 'in_stock' then p_until end, null, 'manual', null);
end $function$;
revoke execute on function public.cat_set_piece_state(uuid, text, text, text, text, text, date, timestamp with time zone) from public, anon, authenticated;
grant execute on function public.cat_set_piece_state(uuid, text, text, text, text, text, date, timestamp with time zone) to service_role;

CREATE OR REPLACE FUNCTION public.crm_merge(p_keep text, p_drop text, p_reason text, p_actor text)
 RETURNS void
 LANGUAGE plpgsql
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare k crm_clients%rowtype; d crm_clients%rowtype; v_reason text := crm_blank(p_reason); v_tx bigint[];
begin
  if p_keep = p_drop then perform crm_fail('Choose two different records.'); end if;
  if p_keep < p_drop then k := crm_open_record(p_keep); d := crm_open_record(p_drop);
  else d := crm_open_record(p_drop); k := crm_open_record(p_keep); end if;
  if v_reason is not null and char_length(v_reason) > 300 then perform crm_fail('Keep the reason under 300 characters.'); end if;

  -- follow-up 5.5: a merge rewrites no purchase line. The duplicate's purchases read under the survivor from the
  -- moment the duplicate points at it (crm_client_now follows merged_into; the tickets and the frozen purchase
  -- history keep the client they name). The log keeps the numbers of the purchases that change hands: every
  -- line that reads under the duplicate now (ops_ticket_lines.purchase_no, or the id of a line of history).
  select coalesce(array_agg(f.id order by f.id), '{}') into v_tx from crm_sale_facts f where f.client_id = p_drop;
  insert into crm_merge_log (actor, survivor_id, duplicate_id, survivor_before, duplicate_before, moved_tx)
  values (p_actor, p_keep, p_drop, to_jsonb(k), to_jsonb(d), v_tx);

  update crm_telegram_chats set client_id = p_keep where client_id = p_drop;
  update crm_telegram_chats set suggested_ids = array_remove(suggested_ids, p_drop)
                                               || case when p_keep = any(suggested_ids) then '{}'::text[] else array[p_keep] end
    where p_drop = any(suggested_ids);
  update crm_missed_demand set client_id = p_keep where client_id = p_drop;
  update crm_contacts set client_id = p_keep where client_id = p_drop;
  update crm_important_dates set client_id = p_keep where client_id = p_drop;
  if exists (select 1 from crm_personal where client_id = p_drop) then
    insert into crm_personal (client_id) values (p_keep) on conflict do nothing;
    update crm_personal kp set
      ring_sizes  = case when cardinality(kp.ring_sizes) > 0 then kp.ring_sizes else dp.ring_sizes end,
      wrist_cm    = coalesce(kp.wrist_cm, dp.wrist_cm),
      necklace_cm = coalesce(kp.necklace_cm, dp.necklace_cm),
      sizes_note  = coalesce(kp.sizes_note, dp.sizes_note),
      sizes_by    = coalesce(kp.sizes_by, dp.sizes_by), sizes_at = coalesce(kp.sizes_at, dp.sizes_at),
      metals      = case when cardinality(kp.metals) > 0 then kp.metals else dp.metals end,
      stones      = case when cardinality(kp.stones) > 0 then kp.stones else dp.stones end,
      styles      = case when cardinality(kp.styles) > 0 then kp.styles else dp.styles end,
      fav_brands  = coalesce(kp.fav_brands, dp.fav_brands),
      dislikes    = coalesce(kp.dislikes, dp.dislikes),
      prefs_note  = coalesce(kp.prefs_note, dp.prefs_note),
      prefs_by    = coalesce(kp.prefs_by, dp.prefs_by), prefs_at = coalesce(kp.prefs_at, dp.prefs_at),
      address     = coalesce(kp.address, dp.address),
      address_by  = coalesce(kp.address_by, dp.address_by), address_at = coalesce(kp.address_at, dp.address_at),
      about       = coalesce(kp.about, dp.about),
      about_by    = coalesce(kp.about_by, dp.about_by), about_at = coalesce(kp.about_at, dp.about_at)
    from crm_personal dp where kp.client_id = p_keep and dp.client_id = p_drop;
  end if;

  update crm_clients set
    name_colibri     = coalesce(crm_blank(k.name_colibri), d.name_colibri),
    name_marketing   = coalesce(crm_blank(k.name_marketing), d.name_marketing),
    phone_colibri    = coalesce(crm_blank(k.phone_colibri), d.phone_colibri),
    phone_marketing  = coalesce(crm_blank(k.phone_marketing), d.phone_marketing),
    gender_colibri   = coalesce(crm_blank(k.gender_colibri), d.gender_colibri),
    gender_marketing = coalesce(crm_blank(k.gender_marketing), d.gender_marketing),
    dob_colibri      = coalesce(k.dob_colibri, d.dob_colibri),
    dob_marketing    = coalesce(k.dob_marketing, d.dob_marketing),
    patronymic       = coalesce(crm_blank(k.patronymic), d.patronymic),
    email            = coalesce(crm_blank(k.email), d.email),
    channel_raw      = coalesce(crm_blank(k.channel_raw), d.channel_raw),
    marketing_consent = coalesce(k.marketing_consent, d.marketing_consent),
    purchase_for_raw = coalesce(crm_blank(k.purchase_for_raw), d.purchase_for_raw),
    awareness_source_raw = coalesce(crm_blank(k.awareness_source_raw), d.awareness_source_raw),
    online_interest_raw  = coalesce(crm_blank(k.online_interest_raw), d.online_interest_raw),
    brand_preference_raw = coalesce(crm_blank(k.brand_preference_raw), d.brand_preference_raw),
    form_submitted_at = coalesce(k.form_submitted_at, d.form_submitted_at),
    in_colibri   = k.in_colibri or d.in_colibri,
    in_marketing = k.in_marketing or d.in_marketing,
    in_telegram  = k.in_telegram or d.in_telegram,
    telegram_id    = coalesce(crm_blank(k.telegram_id), d.telegram_id),
    name_telegram  = coalesce(crm_blank(k.name_telegram), d.name_telegram),
    phone_telegram = coalesce(crm_blank(k.phone_telegram), d.phone_telegram),
    match_phone    = coalesce(crm_blank(k.match_phone), d.match_phone),
    record_type  = case when 'client' in (k.record_type, d.record_type) then 'client' else 'prospect' end,
    related_party  = k.related_party or d.related_party,
    do_not_contact = k.do_not_contact or d.do_not_contact,
    contact_note   = coalesce(k.contact_note, d.contact_note),
    referred_by    = coalesce(k.referred_by, d.referred_by),
    client_owner   = case when coalesce(k.assigned_owner, k.client_owner) is null then d.client_owner else k.client_owner end,
    assigned_owner = case when coalesce(k.assigned_owner, k.client_owner) is null then d.assigned_owner else k.assigned_owner end,
    -- the person links go with the names (wave 5, slice 5.3b)
    client_owner_id   = case when coalesce(k.assigned_owner, k.client_owner) is null then d.client_owner_id else k.client_owner_id end,
    assigned_owner_id = case when coalesce(k.assigned_owner, k.client_owner) is null then d.assigned_owner_id else k.assigned_owner_id end,
    lifecycle_status = case when d.last_purchase_at > coalesce(k.last_purchase_at, date '1900-01-01') then d.lifecycle_status else coalesce(k.lifecycle_status, d.lifecycle_status) end,
    rfm_segment      = case when d.last_purchase_at > coalesce(k.last_purchase_at, date '1900-01-01') then d.rfm_segment else coalesce(k.rfm_segment, d.rfm_segment) end,
    abc_class        = least(k.abc_class, d.abc_class)
  where client_id = p_keep;

  update crm_clients set
    name_flag   = case when name_flag   = 'rule' then 'none' else name_flag end,
    phone_flag  = case when phone_flag  = 'rule' then 'none' else phone_flag end,
    gender_flag = case when gender_flag = 'rule' then 'none' else gender_flag end,
    dob_flag    = case when dob_flag    = 'rule' then 'none' else dob_flag end
  where client_id = p_keep;
  perform crm_recompute_flags(p_keep);

  -- records merged into the one merged now follow it to the survivor, so a merge chain never grows (the sales of
  -- a merged record read under the record it points at; crm_client_now follows two steps)
  update crm_clients set merged_into = p_keep where merged_into = p_drop;
  update crm_clients set record_state = 'merged', merged_into = p_keep,
    state_reason = v_reason, state_by = p_actor, state_at = now()
  where client_id = p_drop;
  -- The purchase figures, once the merged record points at its survivor: from then on its tickets read under the
  -- survivor (crm_lines follows merged_into), so the survivor's six figures hold both records' purchases and the
  -- merged record's are empty. Before the classes are counted again below.
  perform crm_recompute_purchases(array[p_keep, p_drop]);

  insert into crm_events (client_id, actor, action, new_value, note) values
    (p_drop, p_actor, 'merged_into', p_keep, coalesce(v_reason, 'Same person as ' || p_keep || '.')),
    (p_keep, p_actor, 'merged_from', p_drop, coalesce(v_reason, 'Same person as ' || p_drop || '.') ||
       ' ' || cardinality(v_tx) || ' purchase line(s) moved here.');
  perform crm_recompute_segments('merge');
end $function$;
revoke execute on function public.crm_merge(text, text, text, text) from public, anon, authenticated;
grant execute on function public.crm_merge(text, text, text, text) to service_role;

CREATE OR REPLACE FUNCTION public.crm_set_state(p_id text, p_state text, p_reason text, p_actor text)
 RETURNS void
 LANGUAGE plpgsql
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare r crm_clients%rowtype; v_reason text := crm_blank(p_reason); v_conflicts int;
begin
  select * into r from crm_clients where client_id = p_id for update;
  if not found then perform crm_fail('No record with that reference.'); end if;
  if r.record_state = 'merged' then perform crm_fail('This record was merged into another one and cannot be changed.'); end if;
  if p_state not in ('open','confirmed','parked','deleted') then perform crm_fail('Unknown record state.'); end if;
  if p_state = r.record_state then perform crm_fail('The record is already in that state.'); end if;
  -- wave 3.4: a record with purchases is never deleted (the purchases would vanish from the totals with it); merge it
  -- into the right record or set it aside instead. The purchases are the ones the screens read (crm_lines: the
  -- tickets, and the lines of history). The row lock above and the foreign key of a ticket's client (and of a line
  -- of history) keep a purchase from arriving between this check and the update.
  if p_state = 'deleted' and exists (select 1 from crm_sale_facts t where t.client_id = p_id) then
    perform crm_fail('This client has purchases, so the record cannot be deleted. Merge it into the right record, or set it aside.');
  end if;
  if r.record_state in ('deleted','to_delete') and p_state <> 'open' then
    perform crm_fail('This record is deleted. Restore it before changing it.');
  end if;
  if p_state in ('parked','deleted') and (v_reason is null or char_length(v_reason) < 3) then
    perform crm_fail('Give a short reason.');
  end if;
  if v_reason is not null and char_length(v_reason) > 300 then perform crm_fail('Keep the reason under 300 characters.'); end if;
  if p_state = 'confirmed' then
    select count(*) into v_conflicts from (values (r.name_flag),(r.phone_flag),(r.gender_flag),(r.dob_flag)) v(f) where f = 'conflict';
    if v_conflicts > 0 then perform crm_fail('Settle every field where the sources differ before marking the record checked.'); end if;
  end if;

  update crm_clients set
    record_state = p_state,
    state_reason = case when p_state in ('parked','deleted') then v_reason end,
    state_by = p_actor, state_at = now(),
    reviewed_by = case when p_state = 'confirmed' then p_actor end,
    reviewed_at = case when p_state = 'confirmed' then now() end
  where client_id = p_id;

  insert into crm_events (client_id, actor, action, field, old_value, new_value, note)
  values (p_id, p_actor, 'state_changed', 'record_state', r.record_state, p_state, v_reason);
  if r.record_type = 'client' and (p_state = 'deleted' or r.record_state in ('deleted','to_delete')) then
    perform crm_recompute_segments('state');
  end if;
end $function$;
revoke execute on function public.crm_set_state(text, text, text, text) from public, anon, authenticated;
grant execute on function public.crm_set_state(text, text, text, text) to service_role;

CREATE OR REPLACE FUNCTION public.crm_cockpit(p_rep text, p_today date DEFAULT CURRENT_DATE, p_days integer DEFAULT 230)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare
  v_key text := lower(btrim(coalesce(p_rep, ''))); v_store boolean := false; v_person uuid; v_label text;
  v_days int := greatest(coalesce(p_days, 230), 1); v jsonb;
begin
  -- Whose clients (wave 5, slice 5.3b): the store's (its label 'Shared (store)', or 'Unassigned'), or a seller's, by
  -- label (a former seller's too), else by any spelling acc_person_of reads for a person who sells. The clients are
  -- the ones crm_queue gives that owner (owner_id; the store: owner_kind 'store').
  if v_key in ('unassigned', 'shared (store)') then
    v_store := true; v_label := 'Shared (store)';
  else
    select s.person_id, s.label into v_person, v_label from acc_sellers s
     where lower(btrim(s.label)) = v_key order by s.active desc, s.person_id limit 1;
    if v_person is null and v_key <> '' then
      select s.person_id, s.label into v_person, v_label from acc_sellers s where s.person_id = acc_person_of(p_rep, 'seller');
    end if;
    if v_person is null then raise exception 'No sales rep with that name.'; end if;
  end if;
  with mine as (
    select q.client_id, q.display_name, q.record_type, q.lifetime_spend_uzs, q.last_purchase_at, q.last_contact_on, q.last_contact_channel,
           q.do_not_contact, q.related_party, q.lifecycle_status, q.abc_class, q.birth_day_any, q.birth_month_any, q.birth_confirmed,
           extract(year from coalesce(k.dob_confirmed, k.dob_colibri, k.dob_marketing))::int birth_year
      from crm_queue q join crm_clients k on k.client_id = q.client_id
     where (case when v_store then q.owner_kind = 'store' else q.owner_id = v_person end) and q.merged_into is null and k.record_state in ('open', 'confirmed', 'parked')   -- live records only
  ), raw_dates as (
    select m.client_id, m.display_name, 'birthday'::text kind, null::text label, m.birth_month_any mm, m.birth_day_any dd,
           case when m.birth_confirmed then m.birth_year end yy, m.birth_confirmed confirmed, m.do_not_contact
      from mine m where m.birth_month_any is not null and m.birth_day_any is not null
    union all
    select m.client_id, m.display_name, i.kind, i.label, i.month, i.day, i.year, true, m.do_not_contact
      from crm_important_dates i join mine m on m.client_id = i.client_id
  ), dates as (
    select r.*, o.occ, (o.occ - p_today) in_days
      from raw_dates r cross join lateral (
        select (make_date(extract(year from p_today)::int + g, r.mm, 1) + (r.dd - 1)) occ from generate_series(-1, 1) g
         where (make_date(extract(year from p_today)::int + g, r.mm, 1) + (r.dd - 1)) between p_today - 7 and p_today + 30
         order by 1 limit 1) o
  ), due as (
    select m.*, case when m.last_contact_on is null then 'never' else 'overdue' end reason, (p_today - m.last_contact_on) days_since
      from mine m
     where not m.do_not_contact and not m.related_party and (m.last_contact_on is null or p_today - m.last_contact_on >= v_days)
  ), buys as (
    select t.client_id, t.sold_at, sum(coalesce(t.qty, 1)) items, sum(coalesce(t.net_uzs, 0)) net,
           row_number() over (partition by t.client_id order by t.sold_at desc) rn
      from crm_sale_facts t join mine m on m.client_id = t.client_id   -- the sales as the screens read them (the tickets and the history)
     where t.sold_at between p_today - 75 and p_today - 2 group by t.client_id, t.sold_at
  ), follow as (
    select b.client_id, m.display_name, b.sold_at, (p_today - b.sold_at) days_since, b.items, b.net,
           case when p_today - b.sold_at >= 60 then 'two_months' when p_today - b.sold_at >= 14 then 'two_weeks' else 'two_days' end stage
      from buys b join mine m on m.client_id = b.client_id
     where b.rn = 1 and not m.do_not_contact and not m.related_party and (m.last_contact_on is null or m.last_contact_on < b.sold_at or (m.last_contact_on = b.sold_at and m.last_contact_channel = 'visit'))
  ), missed as (
    select d.id, d.client_id, m.display_name, d.asked_at, d.kind, d.brand, d.excerpt, m.do_not_contact   -- the request stays, and says so (wave 6, slice 6.7)
      from crm_missed_demand d join mine m on m.client_id = d.client_id where d.status = 'open'
  )
  select jsonb_build_object(
    'rep', v_label, 'as_of', p_today, 'days', v_days,
    'summary', jsonb_build_object(
      'clients', (select count(*) from mine), 'spend', (select coalesce(sum(lifetime_spend_uzs), 0) from mine),
      'contacted_30d', (select count(*) from mine where last_contact_on >= p_today - 30),
      'never_contacted', (select count(*) from due where reason = 'never'), 'overdue', (select count(*) from due where reason = 'overdue'),
      'dates_next_30', (select count(*) from dates where in_days >= 0), 'follow_ups', (select count(*) from follow), 'missed_open', (select count(*) from missed)),
    'dates', coalesce((select jsonb_agg(jsonb_build_object('client_id', client_id, 'name', display_name, 'kind', kind, 'label', label, 'on', occ, 'in_days', in_days,
                 'confirmed', confirmed, 'years', case when yy is not null and extract(year from occ)::int > yy then extract(year from occ)::int - yy end,
                 'do_not_contact', do_not_contact) order by in_days, display_name, kind) from dates), '[]'::jsonb),
    'to_contact_total', (select count(*) from due),
    'to_contact', coalesce((select jsonb_agg(z.j order by z.ord) from (
        select jsonb_build_object('client_id', client_id, 'name', display_name, 'reason', reason, 'days_since', days_since, 'last_contact_on', last_contact_on,
                 'last_purchase_at', last_purchase_at, 'spend', lifetime_spend_uzs, 'lifecycle', lifecycle_status, 'abc', abc_class, 'record_type', record_type) j,
               row_number() over (order by lifetime_spend_uzs desc nulls last, last_purchase_at desc nulls last, client_id) ord
          from due order by ord limit 60) z), '[]'::jsonb),
    'follow_ups', coalesce((select jsonb_agg(jsonb_build_object('client_id', client_id, 'name', display_name, 'sold_at', sold_at, 'days_since', days_since,
                 'stage', stage, 'items', items, 'net', net) order by days_since, display_name) from follow), '[]'::jsonb),
    'missed', coalesce((select jsonb_agg(jsonb_build_object('id', id, 'client_id', client_id, 'name', display_name, 'asked_at', asked_at, 'kind', kind,
                 'brand', brand, 'excerpt', excerpt, 'do_not_contact', do_not_contact) order by asked_at desc) from missed), '[]'::jsonb))
    into v;
  return v;
end $function$;
revoke execute on function public.crm_cockpit(text, date, integer) from public, anon, authenticated;
grant execute on function public.crm_cockpit(text, date, integer) to service_role;

drop function if exists public.crm_client_reservations(text);

alter table public.ops_piece_events drop constraint if exists ops_piece_events_reason_check;
alter table public.ops_piece_events add constraint ops_piece_events_reason_check check (reason = any (array['initial_load', 'arrived', 'sold', 'refunded',
  'reserved', 'released', 'booked_out', 'returned_from_loan', 'damaged', 'repaired', 'review_resolved', 'serial_reused', 'shipped', 'manual_correction'])
  or reason like 'void: %') not valid;
do $$
declare v_kept boolean := false;
begin
  if not exists (select 1 from ops_piece_events where reason = 'reservation_changed') then
    alter table public.ops_piece_events validate constraint ops_piece_events_reason_check;
  end if;
  if exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'ops_piece_events' and column_name = 'client_id') then
    execute 'select exists (select 1 from public.ops_piece_events where client_id is not null)' into v_kept;
    if not v_kept then alter table public.ops_piece_events drop column client_id; end if;
  end if;
end $$;
commit;

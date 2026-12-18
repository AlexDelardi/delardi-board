-- CRM, wave 3, slice 4 (tasks 3.4-3 and 3.4-2): a client with purchases cannot be deleted, client numbers come from
-- two sequences, every export leaves a notice in Access, and a purchase line matched to the Catalogue shows and counts
-- the Catalogue's brand (the view crm_lines, which also gives each line its Cash Registry ticket). Needs 20261209_ses_1_session_check.sql (sec_notice) and
-- 20261115_pos_2_feeds.sql (crm_import_apply as it is now).
-- Like every migration here, this file has no "begin" and "commit" of its own. In the Supabase SQL Editor run it in
-- one go as:  begin;  <this whole file>  commit;  then  notify pgrst, 'reload schema';  (a function and a view are new).
-- Without the "begin", "set local" does nothing and a failure half-way would leave the first statements applied.
set local lock_timeout = '5s';

-- Until now:
--   * crm_set_state() soft-deleted any record, with its purchases. A deleted record leaves the totals, the lists and
--     the insights, so its purchases went with it.
--   * crm_client_add() and crm_telegram_load() numbered a new prospect "highest PRS + 1" (the Telegram load cut a
--     number from PRS-1000 on to three digits), and crm_import_apply() numbered a new Colibri client "highest DLD + 1".
--     Two at the same moment could get the same number (the second then failed on the key).
--   * crm_export_record() logged each export in crm_export_log, and nobody was told.
--
-- What this changes:
--   * crm_set_state(): 'deleted' is refused for a record with any purchase line (crm_transactions), with
--     "This client has purchases, so the record cannot be deleted. Merge it into the right record, or set it aside."
--     (SQLSTATE P0001, which crm-api passes to the page as a 409 with that sentence). Merge, set aside, checked,
--     restore and deleting a record without purchases are as before. crm_set_state is the only function that sets
--     record_state = 'deleted' (merge sets 'merged'; a refresh undo deletes outright the records it made, which the
--     purchase lines' foreign key refuses while one still holds a purchase from elsewhere).
--   * the sequences crm_client_dld_seq and crm_client_prs_seq, set here from the highest number on file, and
--     crm_next_client_id(prefix), which draws the next free number. crm_client_add(), crm_telegram_load() (a lead
--     from Telegram) and crm_import_apply() use it.
--     The format is unchanged: DLD-0325 (four digits), PRS-344 (three digits). From PRS-1000 on, the number is
--     written in full (the old 'FM000' would have written "PRS-###").
--   * crm_export_record(): after the log line, sec_notice('crm_export', ...) leaves one notice in Access, e.g.
--     "CRM export by Ann: client list, 12 rows, with phone numbers." No client data and no filters are in it.
--   * 3.4-2: the view crm_lines (each purchase line with the Catalogue's brand where it is matched, the stored label
--     beside it, and its ticket); crm_queue (brands_bought), crm_insights, crm_health and crm_attention_ids read it.
--     The stored label in crm_transactions is never written. See the section at the end.
--
-- Each function is re-created whole from its definition in db/schema.sql (no later migration changed them); only the
-- lines marked "wave 3.4" differ (crm_queue from its pg_get_viewdef). The rights stay as they were: the service role
-- only. No data changes here, other than the two new sequences. Safe to run twice.

-- ------------------------------------------------------------------ client numbers
-- One sequence per prefix. Each is set from the highest number in crm_clients wherever this runs (never lowered: run
-- again, it keeps a value already handed out). Closed to the outside roles; the service role draws from them.
create sequence if not exists public.crm_client_dld_seq as bigint minvalue 1 start 1;
create sequence if not exists public.crm_client_prs_seq as bigint minvalue 1 start 1;
revoke all on sequence public.crm_client_dld_seq, public.crm_client_prs_seq from public, anon, authenticated;
grant usage, select, update on sequence public.crm_client_dld_seq, public.crm_client_prs_seq to service_role;

do $$
declare v_pre text; v_seq regclass; v_max bigint; v_last bigint;
begin
  foreach v_pre in array array['DLD', 'PRS'] loop
    v_seq := case v_pre when 'DLD' then 'public.crm_client_dld_seq' else 'public.crm_client_prs_seq' end::regclass;
    select coalesce(max(substring(client_id from 5)::bigint), 0) into v_max
      from public.crm_clients where client_id ~ ('^' || v_pre || '-\d+$');
    execute format('select case when is_called then last_value else 0 end from %s', v_seq) into v_last;
    v_max := greatest(v_max, v_last);
    -- the next nextval gives v_max + 1 (or 1 when there is no number yet)
    perform setval(v_seq, greatest(v_max, 1), v_max > 0);
  end loop;
end $$;

-- The next free client number for a prefix: DLD-0325 (four digits at least) or PRS-344 (three at least); a number
-- with more digits is written in full, never cut. A number already on file (a record made by hand, or by a loader
-- that did not use the sequence) is passed over, whatever its zeros, so the answer never collides. A number drawn in
-- a transaction that is then rolled back is not reused: the numbers can have gaps.
create or replace function public.crm_next_client_id(p_prefix text) returns text
language plpgsql set search_path = public, pg_temp as $$
declare v_n bigint; v_w int; v_id text;
begin
  if p_prefix is null or p_prefix not in ('DLD', 'PRS') then
    raise exception using errcode = 'P0001', message = 'Unknown client number prefix.';
  end if;
  v_w := case p_prefix when 'DLD' then 4 else 3 end;
  loop
    v_n := nextval(case p_prefix when 'DLD' then 'public.crm_client_dld_seq' else 'public.crm_client_prs_seq' end::regclass);
    v_id := p_prefix || '-' || case when length(v_n::text) >= v_w then v_n::text else lpad(v_n::text, v_w, '0') end;
    exit when not exists (select 1 from crm_clients c
                           where c.client_id ~ ('^' || p_prefix || '-\d+$') and substring(c.client_id from 5)::bigint = v_n);
  end loop;
  return v_id;
end $$;
revoke execute on function public.crm_next_client_id(text) from public, anon, authenticated;

-- New prospects added by hand: PRS numbers from the sequence. Otherwise as before.
CREATE OR REPLACE FUNCTION public.crm_client_add(p jsonb, p_actor text)
 RETURNS text
 LANGUAGE plpgsql
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare
  v_name text := crm_blank(p->>'name');
  v_phone text := crm_blank(p->>'phone');
  v_norm text;
  v_gender text := crm_blank(p->>'gender');
  v_dob date;
  v_owner text := crm_blank(p->>'owner');
  v_src text;
  v_how text := crm_blank(p->>'how_met');
  v_note text := crm_blank(p->>'note');
  v_force boolean := coalesce((p->>'force')::boolean, false);
  v_id text;
  v_dups text[];
begin
  if v_name is null or char_length(v_name) < 3 then perform crm_fail('Write the client''s name.'); end if;
  if char_length(v_name) > 120 then perform crm_fail('Keep the name under 120 characters.'); end if;
  if v_gender is not null and v_gender not in ('M', 'F') then perform crm_fail('Gender must be M or F.'); end if;
  if v_how is not null and char_length(v_how) > 80 then perform crm_fail('Keep how you met under 80 characters.'); end if;
  if v_note is not null and char_length(v_note) > 500 then perform crm_fail('Keep the note under 500 characters.'); end if;
  begin
    v_dob := nullif(p->>'dob', '')::date;
  exception when others then perform crm_fail('That is not a date.');
  end;
  if v_dob is not null and crm_plausible_dob(v_dob, current_date) is null then
    perform crm_fail('That date of birth is outside the plausible range.');
  end if;
  if v_phone is not null then
    v_norm := crm_phone_norm(v_phone);
    if v_norm is null or length(regexp_replace(v_norm, '\D', '', 'g')) > 15 then perform crm_fail('That is not a phone number.'); end if;
  end if;

  if v_owner is null then
    v_src := 'Unassigned';
  else
    select source_name into v_src from crm_sales_reps where (label = v_owner or source_name = v_owner) and active limit 1;
    if v_src is null then perform crm_fail('Choose a current sales rep or the shared list.'); end if;
  end if;

  if not v_force then
    select array_agg(x order by x) into v_dups from (
      select c.client_id x from crm_clients c
      where c.record_state not in ('merged', 'deleted')
        and ( (v_norm is not null and c.client_id = any (crm_phone_ids(regexp_replace(v_norm, '\D', '', 'g'))))
              or crm_name_key(coalesce(c.name_confirmed, c.name_colibri, c.name_marketing)) = crm_name_key(v_name) )
      limit 5) d;
    if v_dups is not null then
      perform crm_fail('Already on file: ' || array_to_string(v_dups, ', ') || '. Open that record, or say it is a different person.');
    end if;
  end if;

  -- wave 3.4: the next number from the PRS sequence (two adds at the same moment no longer get the same one)
  v_id := crm_next_client_id('PRS');

  insert into crm_clients (client_id, record_type, record_state, in_colibri, in_marketing,
    name_marketing, phone_marketing, gender_marketing, dob_marketing, match_phone,
    client_owner, assigned_owner, assigned_by, assigned_at, assignment_reason,
    added_by_hand, how_met)
  values (v_id, 'prospect', 'open', false, true,
    v_name, v_phone, v_gender, v_dob, v_norm,
    v_src, v_src, p_actor, now(), 'manual: added by hand',
    true, v_how);

  perform crm_recompute_flags(v_id);
  insert into crm_events (client_id, actor, action, field, new_value, note)
    values (v_id, p_actor, 'created_by_hand', null, v_src, v_how);
  if v_note is not null then perform crm_add_note(v_id, v_note, p_actor); end if;
  return v_id;
end $function$;
revoke execute on function public.crm_client_add(jsonb, text) from public, anon, authenticated;

-- New clients from a Colibri refresh: DLD numbers from the sequence. Otherwise as before.
CREATE OR REPLACE FUNCTION public.crm_import_apply(p_batch bigint, p_actor text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare
  b crm_import_batches%rowtype; v_sum jsonb; r record; k record; v_id text; v_label int;
  v_note text; v_touched text[] := '{}'; v_new text[] := '{}'; v_owner text; v_active boolean;
  v_golive date; v_refused int := 0;
begin
  select * into b from crm_import_batches where id = p_batch for update;
  if not found then perform crm_fail('No such refresh.'); end if;
  if b.status <> 'staged' then perform crm_fail('This refresh has already been decided.'); end if;
  v_sum := crm_import_prepare(p_batch);        -- against the file as it stands now
  if (v_sum->'to_decide'->>'lines')::int > 0 then
    perform crm_fail('Some lines could belong to more than one client. Decide them first.');
  end if;
  -- from the go-live date the Delardi sales tool owns purchases: lines dated on or after it are not applied
  v_golive := (select go_live_date from pos_settings where id = 1);
  if v_golive is not null then
    v_refused := (select count(*) from crm_import_lines
                   where batch_id = p_batch and dup_tx_id is null and coalesce(decision, '') <> 'skip'
                     and sold_at >= v_golive and (client_id is not null or match = 'new'));
  end if;
  -- Every existing record this refresh may touch, as it stands now, so an
  -- undo can put it back exactly.
  insert into crm_import_changes (batch_id, client_id, kind, old_value)
  select p_batch, c.client_id, 'client_row', (to_jsonb(c) - 'updated_at')::text
  from crm_clients c
  where c.client_id in (select client_id from crm_import_lines where batch_id = p_batch and client_id is not null
                        union select client_id from crm_import_cards where batch_id = p_batch and client_id is not null);
  v_note := 'Colibri refresh, ' || to_char(coalesce(b.period_from, b.period_to), 'DD.MM.YYYY') || '–' || to_char(b.period_to, 'DD.MM.YYYY') || '.';

  -- 1. A seller the file has never seen gets the next label, not yet assignable.
  select coalesce(max(substring(label from 'Sales rep (\d+)')::int), 0) into v_label from crm_sales_reps;
  for r in select distinct advisor_raw from crm_import_lines
           where batch_id = p_batch and advisor is null and advisor_raw is not null and dup_tx_id is null
           order by advisor_raw loop
    v_label := v_label + 1;
    insert into crm_sales_reps (source_name, label, active) values (r.advisor_raw, 'Sales rep ' || v_label, false);
    insert into crm_import_changes (batch_id, kind, new_value) values (p_batch, 'rep_created', 'Sales rep ' || v_label);
    update crm_import_lines set advisor = r.advisor_raw where batch_id = p_batch and advisor_raw = r.advisor_raw;
  end loop;

  -- 2. New clients, one per name, numbered on from the last reference.
  for r in select new_key, min(btrim(name_raw)) name_raw, min(phone_norm) phone,
                  (array_agg(advisor order by net desc nulls last))[1] top_advisor
           from crm_import_lines
           where batch_id = p_batch and match = 'new' and dup_tx_id is null and coalesce(decision, '') <> 'skip'
             and (v_golive is null or sold_at < v_golive)
           group by new_key order by min(sold_at), new_key loop
    v_id := crm_next_client_id('DLD');             -- wave 3.4: from the DLD sequence
    select * into k from crm_import_cards
    where batch_id = p_batch and match = 'new_client'
      and (phone_norm = r.phone or name_key = r.new_key or crm_name_key(concat_ws(' ', surname, first_name)) = r.new_key)
    order by (phone_norm = r.phone) desc nulls last, row_no limit 1;
    v_active := exists (select 1 from crm_sales_reps where source_name = r.top_advisor and active);
    v_owner := case when v_active then r.top_advisor else 'Unassigned' end;
    insert into crm_clients (client_id, record_type, in_colibri, in_marketing, name_colibri, phone_colibri, gender_colibri,
                             dob_colibri, patronymic, client_owner, assigned_owner, assigned_by, assigned_at, assignment_reason,
                             created_by_batch)
    values (v_id, 'client', true, false, r.name_raw, coalesce(r.phone, k.phone_norm),
            case upper(btrim(k.gender)) when 'М' then 'M' when 'M' then 'M' when 'Ж' then 'F' when 'F' then 'F' end,
            crm_plausible_dob(k.dob, coalesce(b.report_date, b.period_to)), nullif(btrim(k.patronymic), ''),
            coalesce(r.top_advisor, 'Unassigned'), v_owner, p_actor, now(),
            case when v_active then 'rule: new client, owned by the rep who made the sale'
                 else 'rule: new client, seller not a current rep — shared list' end,
            p_batch);
    perform crm_recompute_flags(v_id);
    update crm_import_lines set client_id = v_id where batch_id = p_batch and match = 'new' and new_key = r.new_key;
    insert into crm_import_changes (batch_id, client_id, kind) values (p_batch, v_id, 'client_created');
    insert into crm_events (client_id, actor, action, note) values (v_id, p_actor, 'created_by_import', v_note);
    v_new := v_new || v_id;
  end loop;

  -- 3. The new lines.
  with ins as (
    insert into crm_transactions (client_id, sold_at, brand, category, item, qty, gross_uzs, discount_pct, net_uzs, advisor, article, import_batch)
    select client_id, sold_at, brand, category, item, qty, gross, discount_pct, net, advisor, btrim(article), p_batch
    from crm_import_lines
    where batch_id = p_batch and dup_tx_id is null and client_id is not null and coalesce(decision, '') <> 'skip'
      and (v_golive is null or sold_at < v_golive)
    returning id, client_id
  )
  insert into crm_import_changes (batch_id, client_id, kind, tx_id) select p_batch, client_id, 'tx_added', id from ins;
  select coalesce(array_agg(distinct client_id), '{}') into v_touched
  from crm_import_changes where batch_id = p_batch and kind = 'tx_added';

  -- 4. Known lines: a brand or seller the file lacked.
  insert into crm_import_changes (batch_id, client_id, kind, field, old_value, new_value, tx_id)
  select p_batch, t.client_id, 'tx_field', 'brand', t.brand, l.fill_brand, t.id
  from crm_import_lines l join crm_transactions t on t.id = l.dup_tx_id
  where l.batch_id = p_batch and l.fill_brand is not null;
  insert into crm_import_changes (batch_id, client_id, kind, field, old_value, new_value, tx_id)
  select p_batch, t.client_id, 'tx_field', 'advisor', t.advisor, l.fill_advisor, t.id
  from crm_import_lines l join crm_transactions t on t.id = l.dup_tx_id
  where l.batch_id = p_batch and l.fill_advisor is not null;
  update crm_transactions t set brand = l.fill_brand from crm_import_lines l
  where l.batch_id = p_batch and l.dup_tx_id = t.id and l.fill_brand is not null;
  update crm_transactions t set advisor = l.fill_advisor from crm_import_lines l
  where l.batch_id = p_batch and l.dup_tx_id = t.id and l.fill_advisor is not null;

  -- 5. A questionnaire-only person who has now bought becomes a client.
  for r in select distinct l.client_id, min(btrim(l.name_raw)) name_raw, min(l.phone_norm) phone
           from crm_import_lines l join crm_clients c on c.client_id = l.client_id
           where l.batch_id = p_batch and l.dup_tx_id is null and c.record_type = 'prospect'
             and (v_golive is null or l.sold_at < v_golive)
           group by l.client_id loop
    insert into crm_import_changes (batch_id, client_id, kind, field, old_value, new_value)
    select p_batch, r.client_id, 'field_changed', f, o, n
    from crm_clients c, lateral (values ('record_type', c.record_type, 'client'),
                                        ('in_colibri', c.in_colibri::text, 'true'),
                                        ('name_colibri', c.name_colibri, coalesce(c.name_colibri, r.name_raw)),
                                        ('phone_colibri', c.phone_colibri, coalesce(c.phone_colibri, r.phone))) v(f, o, n)
    where c.client_id = r.client_id and o is distinct from n;
    update crm_clients set record_type = 'client', in_colibri = true,
      name_colibri = coalesce(name_colibri, r.name_raw), phone_colibri = coalesce(phone_colibri, r.phone)
    where client_id = r.client_id;
    insert into crm_events (client_id, actor, action, note) values (r.client_id, p_actor, 'became_client', v_note);
  end loop;

  -- 6. What the POS cards now say.
  for r in select * from crm_import_card_changes(p_batch) loop
    insert into crm_import_changes (batch_id, client_id, kind, field, old_value, new_value)
    values (p_batch, r.client_id, 'field_changed',
            case r.field when 'phone' then 'phone_colibri' when 'dob' then 'dob_colibri' when 'gender' then 'gender_colibri'
                         when 'name' then 'name_colibri' else r.field end, r.old_value, r.new_value);
    if r.field = 'phone' then
      update crm_clients set phone_colibri = r.new_value,
        phone_flag = case when phone_flag = 'rule' then 'none' else phone_flag end where client_id = r.client_id;
    elsif r.field = 'dob' then
      update crm_clients set dob_colibri = r.new_value::date,
        dob_flag = case when dob_flag = 'rule' then 'none' else dob_flag end where client_id = r.client_id;
    elsif r.field = 'gender' then
      update crm_clients set gender_colibri = r.new_value,
        gender_flag = case when gender_flag = 'rule' then 'none' else gender_flag end where client_id = r.client_id;
    elsif r.field = 'name' then
      update crm_clients set name_colibri = r.new_value,
        name_flag = case when name_flag = 'rule' then 'none' else name_flag end where client_id = r.client_id;
    elsif r.field = 'patronymic' then
      update crm_clients set patronymic = r.new_value where client_id = r.client_id;
    end if;
    perform crm_recompute_flags(r.client_id);
    insert into crm_events (client_id, actor, action, field, old_value, new_value, note)
    values (r.client_id, p_actor, 'colibri_changed', r.field,
            case when r.field = 'phone' then null else r.old_value end,
            case when r.field = 'phone' then null else r.new_value end, v_note);
  end loop;

  -- 7. Totals, a line in each client's history, then the classes.
  perform crm_recompute_purchases(v_touched);
  insert into crm_events (client_id, actor, action, new_value, note)
  select c.client_id, p_actor, 'purchases_imported', count(*)::text,
         v_note || ' ' || count(*) || ' line(s), ' || to_char(sum(t.net_uzs), 'FM999G999G999G999') || ' UZS.'
  from crm_import_changes c join crm_transactions t on t.id = c.tx_id
  where c.batch_id = p_batch and c.kind = 'tx_added'
  group by c.client_id;
  perform crm_recompute_segments('import');
  update crm_import_changes x set new_value = (to_jsonb(c) - 'updated_at')::text
  from crm_clients c where x.batch_id = p_batch and x.kind = 'client_row' and c.client_id = x.client_id;

  update crm_import_batches set status = 'applied', decided_at = now(), decided_by = p_actor,
    summary = v_sum || jsonb_build_object('refused_after_go_live', v_refused, 'applied', jsonb_build_object(
      'new_clients', cardinality(v_new), 'clients_touched', cardinality(v_touched),
      'lines_added', (select count(*) from crm_import_changes where batch_id = p_batch and kind = 'tx_added')))
  where id = p_batch;
  delete from crm_import_buyers where batch_id = p_batch;
  delete from crm_import_sales where batch_id = p_batch;
  delete from crm_import_cards where batch_id = p_batch;
  return (select summary from crm_import_batches where id = p_batch);
end $function$;
revoke execute on function public.crm_import_apply(bigint, text) from public, anon, authenticated;

-- New prospects from a Telegram load (a chat with no client behind it, a lead): PRS numbers from the sequence, so a
-- lead and a prospect added by hand never get the same number, and PRS-1000 on is written in full (the old
-- lpad(..., 3, '0') cut it to "PRS-100"). Otherwise as before.
CREATE OR REPLACE FUNCTION public.crm_telegram_load(p jsonb, p_actor text, p_source text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare r jsonb; v_ids text[]; v_link text; v_chat bigint; v_cid text; v_n int;
  n_loaded int := 0; n_skipped int := 0; n_linked int := 0; n_suggested int := 0; n_leads int := 0;
begin
  for r in select value from jsonb_array_elements(p) loop
    if exists (select 1 from crm_telegram_chats where telegram_id = r->>'tg') then n_skipped := n_skipped + 1; continue; end if;
    v_link := r->>'link';
    v_ids := array(select c.client_id from crm_clients c
                   where c.client_id in (select jsonb_array_elements_text(coalesce(r->'ids', '[]'::jsonb)))
                     and c.record_state not in ('merged','deleted','to_delete') order by c.client_id);
    if v_link = 'phone' and cardinality(v_ids) <> 1 then v_link := case when cardinality(v_ids) > 1 then 'suggested' else 'none' end; end if;
    if v_link = 'suggested' and cardinality(v_ids) = 0 then v_link := 'none'; end if;
    insert into crm_telegram_chats (telegram_id, link_status, match_basis, suggested_ids, display_name, phone, language, segment, dormant, do_not_contact,
      first_contact, last_contact, last_client_message, messages_total, messages_from_client, messages_from_boutique, inquiries,
      replies_over_24h, never_answered, broadcasts_received, interest_brands, purchase_signal, pos_revenue_uzs, pos_items, last_pos_purchase, pos_brands,
      max_discount_pct, flags, last_client_excerpt, as_of, source)
    values (r->>'tg', v_link, r->>'basis', case when v_link = 'suggested' then v_ids else '{}' end,
      crm_blank(r->>'name'), crm_phone_norm(r->>'phone'), r->>'lang', r->>'seg', (r->>'dormant')::boolean, coalesce((r->>'dnc')::boolean, false),
      (r->>'first')::date, (r->>'last')::date, (r->>'lastc')::date, (r->>'mt')::int, (r->>'mc')::int, (r->>'mb')::int, (r->>'inq')::int,
      (r->>'late')::int, (r->>'never')::int, (r->>'bc')::int,
      array(select jsonb_array_elements_text(coalesce(r->'brands', '[]'::jsonb))), coalesce((r->>'sig')::boolean, false),
      (r->>'prev')::numeric, (r->>'pitems')::int, (r->>'plast')::date, array(select jsonb_array_elements_text(coalesce(r->'pbrands', '[]'::jsonb))),
      (r->>'disc')::numeric, array(select jsonb_array_elements_text(coalesce(r->'flags', '[]'::jsonb))), crm_blank(r->>'ex'),
      (r->>'asof')::date, p_source)
    returning id into v_chat;
    n_loaded := n_loaded + 1;
    if v_link = 'phone' then
      v_cid := v_ids[1];
      update crm_telegram_chats set client_id = v_cid where id = v_chat;
      update crm_clients set in_telegram = true, telegram_id = coalesce(telegram_id, r->>'tg'),
        name_telegram = coalesce(crm_blank(name_telegram), crm_blank(r->>'name')),
        phone_telegram = coalesce(crm_blank(phone_telegram), crm_phone_norm(r->>'phone'))
      where client_id = v_cid;
      insert into crm_events (client_id, actor, action, note) values (v_cid, p_actor, 'telegram_linked', 'phone');
      n_linked := n_linked + 1;
    elsif v_link = 'suggested' then
      n_suggested := n_suggested + 1;
    elsif v_link = 'lead' then
      v_cid := crm_next_client_id('PRS');            -- wave 3.4: from the PRS sequence
      insert into crm_clients (client_id, record_type, record_state, in_colibri, in_marketing, in_telegram, telegram_id, name_telegram, phone_telegram, match_phone)
      values (v_cid, 'prospect', 'open', false, false, true, r->>'tg', crm_blank(r->>'name'), crm_phone_norm(r->>'phone'), crm_phone_norm(r->>'phone'));
      update crm_telegram_chats set client_id = v_cid where id = v_chat;
      insert into crm_events (client_id, actor, action, new_value, note)
      values (v_cid, p_actor, 'created_from_telegram', case when coalesce((r->>'sig')::boolean, false) then 'chat_buyer' else 'lead' end, (r->>'lastc'));
      n_leads := n_leads + 1;
    end if;
  end loop;
  return jsonb_build_object('loaded', n_loaded, 'skipped', n_skipped, 'linked', n_linked, 'suggested', n_suggested, 'leads', n_leads);
end $function$;
revoke execute on function public.crm_telegram_load(jsonb, text, text) from public, anon, authenticated;

-- ------------------------------------------------------------------ delete guard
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
  -- into the right record or set it aside instead. The row lock above and the purchase lines' foreign key keep a
  -- purchase from arriving between this check and the update.
  if p_state = 'deleted' and exists (select 1 from crm_transactions t where t.client_id = p_id) then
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

-- ------------------------------------------------------------------ export notice
CREATE OR REPLACE FUNCTION public.crm_export_record(p_actor text, p_kind text, p_filters jsonb, p_rows integer, p_phones boolean)
 RETURNS bigint
 LANGUAGE plpgsql
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare
  v_id bigint;
  v_actor text := coalesce(nullif(btrim(p_actor), ''), 'unknown');
  v_kind text := case when p_kind = 'birthdays' then 'birthdays' else 'list' end;
  v_rows integer := greatest(coalesce(p_rows, 0), 0);
  v_phones boolean := coalesce(p_phones, false);
begin
  insert into crm_export_log (actor, kind, filters, rows_out, with_phones)
  values (v_actor, v_kind, coalesce(p_filters, '{}'::jsonb), v_rows, v_phones)
  returning id into v_id;
  -- wave 3.4: a notice for the administrator in Access. Who, which list, how many rows, with or without phone
  -- numbers; never a client's name, number or phone, and not the filters (a search can hold a name or a phone).
  perform sec_notice('crm_export',
    format('CRM export by %s: %s, %s %s, %s.', v_actor,
           case v_kind when 'birthdays' then 'birthday list' else 'client list' end,
           v_rows, case when v_rows = 1 then 'row' else 'rows' end,
           case when v_phones then 'with phone numbers' else 'without phone numbers' end),
    null, v_actor);
  return v_id;
end
$function$;
revoke execute on function public.crm_export_record(text, text, jsonb, integer, boolean) from public, anon, authenticated;

-- ------------------------------------------------------------------ brand from the Catalogue, ticket per line (3.4-2)
-- crm_lines: every purchase line as the CRM reads it. Where the line is matched to a Catalogue design (cat_model_id)
-- and that design is still on file with a brand, `brand` is the Catalogue's brand, spelled the CRM's way
-- (crm_brand_canon, as the import spells a stored label); otherwise it is the label stored on the line.
-- `brand_stored` is the stored label, which is never overwritten: a Catalogue correction shows at once, and a design
-- whose brand is fixed again in the Catalogue is followed on the next read. `ticket_id` and `ticket_no` are the Cash
-- Registry ticket of the line's ticket line (ticket_line_id), null for a line without one (every 2022 sale).
-- Every CRM reader of a line's brand reads this view: the card and the "bought brand X" filter (crm-api), the queue's
-- brands_bought (crm_queue), the insights (crm_insights), the health page's lines and its "brand not identified"
-- list (crm_health, crm_attention_ids). The import keeps reading crm_transactions: it writes stored labels.
create or replace view public.crm_lines with (security_invoker = true) as
select t.id, t.client_id, t.sold_at,
       coalesce(case when coalesce(btrim(m.brand), '') = '' or lower(btrim(m.brand)) = 'unassigned' then null
                     when m.brand = t.brand then t.brand   -- the same label: nothing to look up (crm_brand_canon is a call per line)
                     else crm_brand_canon(m.brand) end,
                t.brand) as brand,
       t.category, t.item, t.qty, t.gross_uzs, t.discount_pct, t.net_uzs, t.advisor, t.article, t.import_batch,
       t.cat_model_id, t.cat_variant_id, t.cat_name_ru, t.cat_name_en, t.cat_thumb_url, t.ticket_line_id,
       t.brand as brand_stored, tl.ticket_id, tk.ticket_no
  from public.crm_transactions t
  left join public.cat_models m on m.model_id = t.cat_model_id
  left join public.ops_ticket_lines tl on tl.line_id = t.ticket_line_id
  left join public.ops_tickets tk on tk.ticket_id = tl.ticket_id;
revoke all on public.crm_lines from public, anon, authenticated;
grant select on public.crm_lines to service_role;

-- crm_queue: brands_bought counts the brands as crm_lines gives them. The rest is as it was (pg_get_viewdef).
create or replace view public.crm_queue with (security_invoker = true) as
 SELECT v.client_id,
    v.record_type,
    v.record_state,
    v.in_colibri,
    v.in_marketing,
    v.abc_class,
    v.rfm_segment,
    v.lifecycle_status,
    v.client_owner,
    v.lifetime_spend_uzs,
    v.last_purchase_at,
    v.conflict_fields,
    v.gap_fields,
    v.settled_fields,
    v.queue_class,
    v.reviewed_by,
    v.reviewed_at,
    v.review_notes,
    v.updated_at,
    v.related_party,
    v.historic_owner,
    v.review_status,
    v.display_name,
    v.name_search,
    v.do_not_contact,
    v.merged_into,
    v.state_reason,
    v.first_purchase_at,
    v.purchase_occasions,
    v.brands_bought,
    v.birth_month,
    v.in_telegram,
    v.last_contact_on,
    v.last_contact_by,
    v.last_contact_channel,
    v.review_rank,
    v.lifecycle_rank,
    v.owner_label,
    v.added_by_hand,
    v.how_met,
    EXTRACT(day FROM COALESCE(k.dob_confirmed, k.dob_colibri, k.dob_marketing))::integer AS birth_day_any,
    EXTRACT(month FROM COALESCE(k.dob_confirmed, k.dob_colibri, k.dob_marketing))::integer AS birth_month_any,
    k.dob_confirmed IS NOT NULL AS birth_confirmed
   FROM ( SELECT q.client_id,
            q.record_type,
            q.record_state,
            q.in_colibri,
            q.in_marketing,
            q.abc_class,
            q.rfm_segment,
            q.lifecycle_status,
            q.client_owner,
            q.lifetime_spend_uzs,
            q.last_purchase_at,
            q.conflict_fields,
            q.gap_fields,
            q.settled_fields,
            q.queue_class,
            q.reviewed_by,
            q.reviewed_at,
            q.review_notes,
            q.updated_at,
            q.related_party,
            q.historic_owner,
            q.review_status,
            q.display_name,
            q.name_search,
            q.do_not_contact,
            q.merged_into,
            q.state_reason,
            q.first_purchase_at,
            q.purchase_occasions,
            q.brands_bought,
            q.birth_month,
            q.in_telegram,
            q.last_contact_on,
            q.last_contact_by,
            q.last_contact_channel,
            q.review_rank,
            q.lifecycle_rank,
            q.owner_label,
            c.added_by_hand,
            c.how_met
           FROM ( SELECT c_1.client_id,
                    c_1.record_type,
                    c_1.record_state,
                    c_1.in_colibri,
                    c_1.in_marketing,
                    c_1.abc_class,
                    c_1.rfm_segment,
                    c_1.lifecycle_status,
                    COALESCE(c_1.assigned_owner, c_1.client_owner) AS client_owner,
                    c_1.lifetime_spend_uzs,
                    c_1.last_purchase_at,
                    n.conflict_fields,
                    n.gap_fields,
                    n.settled_fields,
                        CASE
                            WHEN n.conflict_fields > 0 THEN 'conflict'::text
                            WHEN n.gap_fields > 0 THEN 'gap'::text
                            ELSE 'clean'::text
                        END AS queue_class,
                    c_1.reviewed_by,
                    c_1.reviewed_at,
                    c_1.review_notes,
                    c_1.updated_at,
                    c_1.related_party,
                    c_1.client_owner AS historic_owner,
                    s.rs AS review_status,
                    COALESCE(public.crm_blank(c_1.name_confirmed), public.crm_blank(c_1.name_colibri), public.crm_blank(c_1.name_marketing), public.crm_blank(c_1.name_telegram)) AS display_name,
                    translate(lower(concat_ws(' '::text, c_1.name_confirmed, c_1.name_colibri, c_1.name_marketing, c_1.name_telegram)), 'ё'::text, 'е'::text) AS name_search,
                    c_1.do_not_contact,
                    c_1.merged_into,
                    c_1.state_reason,
                    c_1.first_purchase_at,
                    c_1.purchase_occasions,
                    ( SELECT count(DISTINCT t.brand)::integer AS count
                           FROM public.crm_lines t
                          WHERE t.client_id = c_1.client_id AND t.brand IS NOT NULL AND t.brand <> 'Unassigned'::text) AS brands_bought,
                    EXTRACT(month FROM c_1.dob_confirmed)::integer AS birth_month,
                    c_1.in_telegram,
                    lc.contacted_on AS last_contact_on,
                    lc.by_name AS last_contact_by,
                    lc.channel AS last_contact_channel,
                        CASE s.rs
                            WHEN 'decision'::text THEN 1
                            WHEN 'confirm'::text THEN 2
                            WHEN 'set_aside'::text THEN 3
                            WHEN 'lead'::text THEN 4
                            WHEN 'clean'::text THEN 5
                            WHEN 'checked'::text THEN 6
                            WHEN 'merged'::text THEN 7
                            WHEN 'deleted'::text THEN 8
                            ELSE 9
                        END AS review_rank,
                        CASE c_1.lifecycle_status
                            WHEN 'Active'::text THEN 1
                            WHEN 'At risk'::text THEN 2
                            WHEN 'Lapsed'::text THEN 3
                            WHEN 'Dormant'::text THEN 4
                            ELSE 5
                        END AS lifecycle_rank,
                    ( SELECT r.label
                           FROM public.crm_sales_reps r
                          WHERE r.source_name = COALESCE(c_1.assigned_owner, c_1.client_owner)
                         LIMIT 1) AS owner_label
                   FROM public.crm_clients c_1
                     CROSS JOIN LATERAL ( SELECT count(*) FILTER (WHERE v_1.f::text = 'conflict'::text)::integer AS conflict_fields,
                            count(*) FILTER (WHERE v_1.f::text = 'gap'::text)::integer AS gap_fields,
                            count(*) FILTER (WHERE v_1.f::text = ANY (ARRAY['agreed'::text, 'client'::text, 'delardi'::text, 'manual'::text, 'rule'::text]))::integer AS settled_fields
                           FROM ( VALUES (c_1.name_flag), (c_1.phone_flag), (c_1.gender_flag), (c_1.dob_flag)) v_1(f)) n
                     CROSS JOIN LATERAL ( SELECT
                                CASE c_1.record_state
                                    WHEN 'merged'::text THEN 'merged'::text
                                    WHEN 'deleted'::text THEN 'deleted'::text
                                    WHEN 'to_delete'::text THEN 'deleted'::text
                                    WHEN 'parked'::text THEN 'set_aside'::text
                                    WHEN 'confirmed'::text THEN 'checked'::text
                                    ELSE
                                    CASE
WHEN c_1.record_type = 'prospect'::text AND c_1.in_telegram AND NOT c_1.in_colibri AND NOT c_1.in_marketing THEN 'lead'::text
WHEN n.conflict_fields > 0 THEN 'decision'::text
WHEN n.gap_fields > 0 THEN 'confirm'::text
ELSE 'clean'::text
                                    END
                                END AS rs) s
                     LEFT JOIN LATERAL ( SELECT x.contacted_on,
                            x.by_name,
                            x.channel
                           FROM public.crm_contacts x
                          WHERE x.client_id = c_1.client_id
                          ORDER BY x.contacted_on DESC, x.id DESC
                         LIMIT 1) lc ON true) q
             JOIN public.crm_clients c ON c.client_id = q.client_id) v
     JOIN public.crm_clients k ON k.client_id = v.client_id;

-- crm_insights, crm_health, crm_attention_ids: re-created whole from db/schema.sql (no later migration changed
-- them); only the line marked "wave 3.4" differs in each. The service role only, as before.
CREATE OR REPLACE FUNCTION public.crm_insights(p_include_related boolean DEFAULT false)
 RETURNS jsonb
 LANGUAGE sql
 STABLE
 SET search_path TO 'public', 'pg_temp'
AS $function$
with
asof as (select (now() at time zone 'Asia/Tashkent')::date as d),
reps as (select source_name, label, active from crm_sales_reps),
live as (
  select c.*, coalesce(c.assigned_owner, c.client_owner) as owner_src
  from crm_clients c
  where c.record_state not in ('merged','deleted','to_delete')
    and (p_include_related or not c.related_party)
),
bd as (
  select l.client_id, l.record_type,
         coalesce(crm_blank(l.name_confirmed), crm_blank(l.name_colibri), crm_blank(l.name_marketing)) as display_name,
         coalesce(l.dob_confirmed, l.dob_colibri, l.dob_marketing) as bd_date,
         (l.dob_confirmed is not null) as bd_confirmed,
         crm_next_birthday(coalesce(l.dob_confirmed, l.dob_colibri, l.dob_marketing), (select d from asof)) as next_bd,
         l.abc_class, l.lifecycle_status, l.rfm_segment, l.lifetime_spend_uzs as spend,
         case when l.owner_src is null then null else coalesce(r.label, 'Unassigned') end as owner_label
  from live l left join reps r on r.source_name = l.owner_src
  where coalesce(l.dob_confirmed, l.dob_colibri, l.dob_marketing) is not null and not coalesce(l.do_not_contact, false)
),
cl as (
  select l.client_id, l.abc_class, l.lifecycle_status, l.rfm_segment, l.related_party,
         l.lifetime_spend_uzs as spend, l.purchase_occasions as occ,
         l.first_purchase_at, l.last_purchase_at, l.do_not_contact,
         extract(year from l.first_purchase_at)::int as first_year,
         case when l.owner_src is null then null else coalesce(r.label, 'Unassigned') end as owner_label,
         case when l.owner_src is null or l.owner_src = 'Unassigned' then 'shared'
              when coalesce(r.active, false) then 'named' else 'left' end as owner_kind,
         l.client_id in (select client_id from bd where next_bd - (select d from asof) between 0 and 30) as bday30
  from live l left join reps r on r.source_name = l.owner_src
  where l.record_type = 'client' and coalesce(l.purchase_occasions, 0) > 0
),
tx as (
  select t.client_id, t.sold_at, extract(year from t.sold_at)::int as y,
         coalesce(nullif(t.brand, ''), 'Unassigned') as brand,
         coalesce(nullif(t.category, ''), 'Unassigned') as category,
         t.qty, t.net_uzs, cl.first_year
  -- wave 3.4: the brand as crm_lines gives it (the Catalogue's for a matched line)
  from crm_lines t join cl on cl.client_id = t.client_id
),
per_client_brands as (
  select client_id, count(distinct brand) filter (where brand <> 'Unassigned') as nb
  from tx group by client_id
)
select jsonb_build_object(
  'as_of', (select d from asof),
  'basis', case when p_include_related then 'all' else 'retail' end,
  'last_recalculated', (select jsonb_build_object('ran_at', ran_at, 'as_of', as_of, 'trigger', trigger)
                        from crm_recompute_runs order by ran_at desc limit 1),
  'headline', (select jsonb_build_object(
      'clients', count(*),
      'spend', coalesce(sum(spend), 0),
      'active', count(*) filter (where lifecycle_status = 'Active'),
      'active_spend', coalesce(sum(spend) filter (where lifecycle_status = 'Active'), 0),
      'repeat', count(*) filter (where occ > 1),
      'priority', count(*) filter (where rfm_segment in ('Cannot lose','At risk - high value')),
      'priority_spend', coalesce(sum(spend) filter (where rfm_segment in ('Cannot lose','At risk - high value')), 0),
      'birthdays_30', (select count(*) from bd where next_bd - (select d from asof) between 0 and 30)
    ) from cl),
  'related', (select jsonb_build_object('clients', count(*), 'spend', coalesce(sum(lifetime_spend_uzs), 0))
              from crm_clients where related_party and record_type = 'client'
                and record_state not in ('merged','deleted','to_delete')),
  'grid', (select coalesce(jsonb_agg(jsonb_build_object('abc', abc_class, 'lifecycle', lifecycle_status,
              'clients', n, 'spend', s) order by abc_class, lifecycle_status), '[]')
           from (select abc_class, lifecycle_status, count(*) n, sum(spend) s from cl group by 1, 2) g),
  'segments', (select coalesce(jsonb_agg(jsonb_build_object('segment', rfm_segment, 'clients', n, 'spend', s,
              'named', named, 'shared', shared, 'left', lft, 'active', act) order by s desc), '[]')
           from (select rfm_segment, count(*) n, sum(spend) s,
                        count(*) filter (where owner_kind = 'named') named,
                        count(*) filter (where owner_kind = 'shared') shared,
                        count(*) filter (where owner_kind = 'left') lft,
                        count(*) filter (where lifecycle_status = 'Active') act
                 from cl group by 1) g),
  'owners', (select coalesce(jsonb_agg(jsonb_build_object('owner', owner, 'kind', kind, 'clients', n, 'spend', s,
              'a_class', a, 'active', act, 'at_risk', ar, 'lapsed', lp, 'dormant', dm, 'priority', pr,
              'birthdays_30', b30) order by case kind when 'named' then 0 when 'shared' then 1 else 2 end, owner), '[]')
           from (select case when owner_kind = 'left' then 'Owner has left' else owner_label end owner,
                        owner_kind kind, count(*) n, sum(spend) s,
                        count(*) filter (where abc_class = 'A') a,
                        count(*) filter (where lifecycle_status = 'Active') act,
                        count(*) filter (where lifecycle_status = 'At risk') ar,
                        count(*) filter (where lifecycle_status = 'Lapsed') lp,
                        count(*) filter (where lifecycle_status = 'Dormant') dm,
                        count(*) filter (where rfm_segment in ('Cannot lose','At risk - high value')) pr,
                        count(*) filter (where bday30) b30
                 from cl group by 1, 2) g),
  'years', (select coalesce(jsonb_agg(jsonb_build_object('year', y, 'revenue', rev, 'lines', lines, 'pieces', pcs,
              'buyers', buyers, 'new_clients', coalesce(nc.n, 0), 'new_revenue', new_rev,
              'returning_buyers', ret, 'returning_revenue', ret_rev) order by y), '[]')
           from (select y, sum(net_uzs) rev, count(*) lines, sum(qty) pcs, count(distinct client_id) buyers,
                        coalesce(sum(net_uzs) filter (where first_year = y), 0) new_rev,
                        count(distinct client_id) filter (where first_year < y) ret,
                        coalesce(sum(net_uzs) filter (where first_year < y), 0) ret_rev
                 from tx group by y) yy
           left join (select first_year, count(*) n from cl group by 1) nc on nc.first_year = yy.y),
  'frequency', (select coalesce(jsonb_agg(jsonb_build_object('bucket', b, 'clients', n, 'spend', s) order by o), '[]')
           from (select case when occ = 1 then '1' when occ = 2 then '2' when occ <= 4 then '3-4' else '5+' end b,
                        min(least(occ, 5)) o, count(*) n, sum(spend) s from cl group by 1) f),
  'brands', (select coalesce(jsonb_agg(jsonb_build_object('brand', brand, 'revenue', rev, 'lines', lines,
              'clients', n) order by rev desc), '[]')
           from (select brand, sum(net_uzs) rev, count(*) lines, count(distinct client_id) n from tx group by 1) b),
  'brand_years', (select coalesce(jsonb_agg(jsonb_build_object('brand', brand, 'year', y, 'revenue', rev)
              order by brand, y), '[]')
           from (select brand, y, sum(net_uzs) rev from tx group by 1, 2) b),
  'categories', (select coalesce(jsonb_agg(jsonb_build_object('category', category, 'revenue', rev, 'lines', lines,
              'clients', n) order by rev desc), '[]')
           from (select category, sum(net_uzs) rev, count(*) lines, count(distinct client_id) n from tx group by 1) c),
  'multi_brand', (select coalesce(jsonb_agg(jsonb_build_object('bucket', b, 'clients', n, 'spend', s) order by b), '[]')
           from (select case when coalesce(p.nb, 0) >= 3 then '3+' else coalesce(p.nb, 0)::text end b,
                        count(*) n, sum(cl.spend) s
                 from cl left join per_client_brands p using (client_id) group by 1) m),
  'brand_pairs', (select coalesce(jsonb_agg(jsonb_build_object('a', a, 'b', b, 'clients', n) order by n desc, a, b), '[]')
           from (select a, b, n from (
                   select x.brand a, y.brand b, count(distinct x.client_id) n
                   from (select distinct client_id, brand from tx where brand <> 'Unassigned') x
                   join (select distinct client_id, brand from tx where brand <> 'Unassigned') y
                     on x.client_id = y.client_id and x.brand < y.brand
                   group by 1, 2) p order by n desc, a, b limit 8) q),
  'birthdays', jsonb_build_object(
      'on_file', (select count(*) from bd),
      'confirmed', (select count(*) from bd where bd_confirmed),
      'to_confirm', (select count(*) from bd where not bd_confirmed),
      'missing', (select count(*) from live where coalesce(dob_confirmed, dob_colibri, dob_marketing) is null),
      'do_not_contact', (select count(*) from live where coalesce(dob_confirmed, dob_colibri, dob_marketing) is not null and coalesce(do_not_contact, false)),
      'by_month', (select jsonb_agg(jsonb_build_object('month', m, 'clients', coalesce(n, 0), 'spend', coalesce(s, 0), 'to_confirm', coalesce(tc, 0)) order by m)
                   from generate_series(1, 12) m
                   left join (select extract(month from bd_date)::int mm, count(*) n, sum(spend) s,
                                     count(*) filter (where not bd_confirmed) tc
                              from bd group by 1) x on x.mm = m),
      'upcoming', (select coalesce(jsonb_agg(jsonb_build_object(
                     'client_id', client_id, 'display_name', display_name, 'record_type', record_type,
                     'date', to_char(next_bd, 'YYYY-MM-DD'), 'days', next_bd - (select d from asof),
                     'owner', owner_label, 'abc', abc_class, 'lifecycle', lifecycle_status,
                     'segment', rfm_segment, 'spend', spend, 'confirmed', bd_confirmed)
                   order by next_bd, spend desc nulls last), '[]')
                   from bd where next_bd - (select d from asof) between 0 and 30)
  )
)
$function$;
revoke execute on function public.crm_insights(boolean) from public, anon, authenticated;

CREATE OR REPLACE FUNCTION public.crm_health()
 RETURNS jsonb
 LANGUAGE sql
 STABLE
 SET search_path TO 'public', 'pg_temp'
AS $function$
  -- wave 3.4: only the columns read here, so the queue's per-client brand count (brands_bought) is not computed
  with q as (select q.review_status, q.reviewed_at, c.name_flag, c.phone_flag, c.gender_flag, c.dob_flag
             from crm_queue q join crm_clients c using (client_id)),
  live as (select * from q where review_status not in ('merged','deleted','lead')),
  f as (
    select 'name' field, name_flag flag from live union all
    select 'phone', phone_flag from live union all
    select 'gender', gender_flag from live union all
    select 'dob', dob_flag from live
  ),
  keys(k, ord) as (values ('duplicates',1),('changed_after_check',2),('new_from_refresh',3),('shared_active',4),
                          ('no_phone',5),('no_dob',6),('initials_only',7),('brand_unassigned',8),('telegram_to_confirm',9)),
  raw as (
    select 'contact_channel' f, channel_raw v from crm_clients union all
    select 'purchase_for', purchase_for_raw from crm_clients union all
    select 'awareness_source', awareness_source_raw from crm_clients union all
    select 'online_interest', online_interest_raw from crm_clients union all
    select 'brand_preference', brand_preference_raw from crm_clients
  )
  select jsonb_build_object(
    'as_of', (now() at time zone 'Asia/Tashkent')::date,
    'status', (select jsonb_build_object(
        'records', count(*) filter (where review_status not in ('merged','deleted','lead')),
        'decision', count(*) filter (where review_status = 'decision'),
        'confirm', count(*) filter (where review_status = 'confirm'),
        'clean', count(*) filter (where review_status = 'clean'),
        'checked', count(*) filter (where review_status = 'checked'),
        'set_aside', count(*) filter (where review_status = 'set_aside'),
        'done', count(*) filter (where review_status in ('clean','checked')),
        'deleted', count(*) filter (where review_status = 'deleted'),
        'merged', count(*) filter (where review_status = 'merged'),
        'leads', count(*) filter (where review_status = 'lead'),
        'reviewed', count(*) filter (where reviewed_at is not null and review_status not in ('merged','deleted','lead')))
      from q),
    'fields', (select jsonb_object_agg(field, j) from (
        select field, jsonb_build_object(
          'settled', count(*) filter (where flag in ('agreed','client','delardi','manual','rule')),
          'conflict', count(*) filter (where flag = 'conflict'),
          'gap', count(*) filter (where flag = 'gap'),
          'none', count(*) filter (where flag = 'none' or flag is null)) j
        from f group by field) x),
    'trend', (select coalesce(jsonb_agg(jsonb_build_object('day', day, 'records', records, 'decision', decision,
                'confirm', confirm, 'done', done, 'set_aside', set_aside) order by day), '[]'::jsonb)
              from crm_health_snapshots where day >= (now() at time zone 'Asia/Tashkent')::date - 180),
    'activity', (select coalesce(jsonb_agg(jsonb_build_object('day', d, 'records', n) order by d), '[]'::jsonb) from (
        select (at at time zone 'Asia/Tashkent')::date d, count(distinct client_id) n from crm_events
        where at >= now() - interval '60 days'
          and action in ('field_resolved','field_reset','single_source_accepted','state_changed','merged_from',
                         'duplicate_cleared','note','do_not_contact_set','contact_note_set','referred_by_set',
                         'telegram_linked','telegram_rejected','missed_demand_set')
          and actor <> 'system'
        group by 1) a),
    'attention', (select jsonb_agg(jsonb_build_object('key', k, 'count', cardinality(ids),
                     'spend', (select coalesce(sum(lifetime_spend_uzs), 0) from crm_clients where client_id = any(ids))) order by ord)
                  from (select k, ord, crm_attention_ids(k) ids from keys) a),
    'lines', (select jsonb_build_object(
        'total', count(*), 'no_brand', count(*) filter (where brand = 'Unassigned'),
        'no_brand_spend', coalesce(sum(net_uzs) filter (where brand = 'Unassigned'), 0),
        'no_category', count(*) filter (where category is null or category = 'Unassigned'),
        'no_seller', count(*) filter (where advisor is null)) from crm_lines),   -- wave 3.4: the brand as the CRM shows it
    'unmapped', (select count(distinct (f, v)) from raw
                 where v is not null and not exists (select 1 from crm_value_mappings m where m.field = raw.f and m.raw_value = raw.v)),
    'refresh', jsonb_build_object(
        'staged', (select jsonb_build_object('id', id, 'created_at', created_at, 'period_from', period_from, 'period_to', period_to,
                     'to_decide', summary->'to_decide')
                   from crm_import_batches where status = 'staged' order by id desc limit 1),
        'last', (select jsonb_build_object('id', id, 'decided_at', decided_at, 'period_from', period_from, 'period_to', period_to,
                   'report_date', report_date, 'applied', summary->'applied')
                 from crm_import_batches where status = 'applied' order by id desc limit 1))
  )
$function$;
revoke execute on function public.crm_health() from public, anon, authenticated;

CREATE OR REPLACE FUNCTION public.crm_attention_ids(p_key text)
 RETURNS text[]
 LANGUAGE sql
 STABLE
 SET search_path TO 'public', 'pg_temp'
AS $function$
  -- wave 3.4: only the columns read here, so the queue's per-client brand count (brands_bought) is not computed
  with q as (select client_id, review_status, record_type, related_party, lifecycle_status, client_owner, display_name
             from crm_queue where review_status not in ('merged','deleted')),
  reps as (select source_name from crm_sales_reps where active),
  dup as (
    select e.client_id, m[1] other
    from crm_events e, regexp_matches(coalesce(e.note, ''), '\m((?:DLD|PRS)-\d{3,4})\M', 'g') m
    where e.action = 'duplicate_suspect' and m[1] <> e.client_id
  ), dup_open as (
    select d.client_id, d.other from dup d
    where not exists (select 1 from crm_events x where x.action = 'duplicate_cleared'
                        and ((x.client_id = d.client_id and x.new_value = d.other) or (x.client_id = d.other and x.new_value = d.client_id)))
      and exists (select 1 from q where q.client_id = d.client_id)
      and exists (select 1 from q where q.client_id = d.other)
  ), resolved as (
    select client_id, field, max(at) at from crm_events where action = 'field_resolved' group by 1, 2
  ), last_applied as (
    select max(id) id from crm_import_batches where status = 'applied'
  )
  select coalesce(array_agg(distinct id order by id), '{}') from (
    select client_id id from dup_open where p_key = 'duplicates'
    union all select other from dup_open where p_key = 'duplicates'
    union all
    select e.client_id from crm_events e join resolved r on r.client_id = e.client_id and r.field = e.field and e.at > r.at
    where p_key = 'changed_after_check' and e.action = 'colibri_changed'
      and exists (select 1 from q where q.client_id = e.client_id)
    union all
    select q.client_id from q join crm_clients c using (client_id), last_applied la
    where p_key = 'new_from_refresh' and c.created_by_batch = la.id and q.review_status in ('decision','confirm')
    union all
    select q.client_id from q
    where p_key = 'shared_active' and q.record_type = 'client' and not q.related_party
      and q.lifecycle_status in ('Active','At risk')
      and (q.client_owner is null or q.client_owner = 'Unassigned' or q.client_owner not in (select source_name from reps))
    union all
    select q.client_id from q join crm_clients c using (client_id)
    where p_key = 'no_phone' and q.record_type = 'client' and c.phone_flag = 'none' and crm_blank(c.phone_telegram) is null
    union all
    select q.client_id from q join crm_clients c using (client_id)
    where p_key = 'no_dob' and q.record_type = 'client' and c.dob_flag = 'none'
    union all
    select q.client_id from q
    where p_key = 'initials_only' and q.review_status <> 'lead' and coalesce(q.display_name, '') !~ '[[:alpha:]]{3,}'
    union all
    select distinct t.client_id from crm_lines t join q using (client_id)   -- wave 3.4: the brand as the CRM shows it
    where p_key = 'brand_unassigned' and t.brand = 'Unassigned'
    union all
    select s.id from crm_telegram_chats ch, unnest(ch.suggested_ids) s(id)
    where p_key = 'telegram_to_confirm' and ch.link_status = 'suggested' and exists (select 1 from q where q.client_id = s.id)
  ) x
$function$;
revoke execute on function public.crm_attention_ids(text) from public, anon, authenticated;

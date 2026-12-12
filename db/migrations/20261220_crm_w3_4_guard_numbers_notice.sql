-- CRM, wave 3, slice 4 (task 3.4-3): a client with purchases cannot be deleted, client numbers come from two
-- sequences, and every export leaves a notice in Access. Needs 20261209_ses_1_session_check.sql (sec_notice) and
-- 20261115_pos_2_feeds.sql (crm_import_apply as it is now).
-- Like every migration here, this file has no "begin" and "commit" of its own. In the Supabase SQL Editor run it in
-- one go as:  begin;  <this whole file>  commit;  then  notify pgrst, 'reload schema';  (one function is new).
-- Without the "begin", "set local" does nothing and a failure half-way would leave the first statements applied.
set local lock_timeout = '5s';

-- Until now:
--   * crm_set_state() soft-deleted any record, with its purchases. A deleted record leaves the totals, the lists and
--     the insights, so its purchases went with it.
--   * crm_client_add() numbered a new prospect "highest PRS + 1", and crm_import_apply() numbered a new Colibri
--     client "highest DLD + 1". Two at the same moment could get the same number (the second then failed on the key).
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
--     crm_next_client_id(prefix), which draws the next free number. crm_client_add() and crm_import_apply() use it.
--     The format is unchanged: DLD-0325 (four digits), PRS-344 (three digits). From PRS-1000 on, the number is
--     written in full (the old 'FM000' would have written "PRS-###").
--   * crm_export_record(): after the log line, sec_notice('crm_export', ...) leaves one notice in Access, e.g.
--     "CRM export by Ann: client list, 12 rows, with phone numbers." No client data and no filters are in it.
--
-- Each function is re-created whole from its definition in db/schema.sql (no later migration changed them); only the
-- lines marked "wave 3.4" differ. The rights stay as they were: the service role only. No data changes here, other
-- than the two new sequences. Safe to run twice.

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

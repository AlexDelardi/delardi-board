-- Sales, follow-up 5.5 (wave 5, slice 5.2b step 3): the CRM's copy of the sales is no longer written. It is renamed
-- to what it now is, the purchase history, and frozen.
-- Like every migration here, this file has no "begin" and "commit" of its own (db/dev/make_paste.sh makes the paste).
set local lock_timeout = '5s';

-- What changes for people: nothing they can see. Since slice 5.2b step 2 every screen reads a client's purchases from
-- the till's tickets; the copy (crm_transactions) was still written beside them, and read only for its lines of 2022
-- that have no ticket and, for the older lines that have one, for Colibri's wording of the item, article, brand and
-- category. From this step on:
-- 1. The till writes the ticket only: pos_post_sale adds no line to the copy, pos_void_ticket deletes none. The
--    client's stored figures are counted again after a sale and after a void, as before (from the tickets).
-- 2. A client merge (crm_merge) rewrites no purchase line: the merged record's purchases read under its survivor
--    because the record points at it (crm_client_now). The merge log (crm_merge_log.moved_tx) keeps the numbers of
--    the purchases that changed hands, as before; nothing reads it back.
-- 3. The Catalogue no longer refreshes the copy's stored names and picture: the functions cat_link_transactions,
--    edt_photo_crm_refresh, cat_photos_relink (with its trigger on cat_photos) and crm_transactions_cat_link (with
--    its trigger on the copy) are dropped; the four photo functions no longer call them. The names and the picture
--    of a purchase line are worked out from the Catalogue when read (crm_lines_next), as since step 2; the three
--    stored columns cat_name_ru, cat_name_en and cat_thumb_url are read by nothing live and stay as they are.
--    One thing the Catalogue load keeps doing, because the reading needs it: the design and colour a line of history
--    is matched to (cat_model_id, cat_variant_id; read by crm_sale_facts for the lines with no ticket and for the
--    older ticket lines that name no design themselves) are matched again from the line's article after every load,
--    by the new function cat_link_purchase_history, which cat_load calls where it called cat_link_transactions. It
--    writes these two columns and nothing else. So an old purchase still follows a design that is loaded later or
--    comes under another reference. This step itself does not run the match.
-- 4. The table crm_transactions is renamed crm_purchase_history. Every row and every column stays as it is. The
--    sequence (crm_transactions_id_seq: the ticket lines draw their purchase numbers from it), the indexes and the
--    constraints keep their names. The views follow the rename by themselves; every function text that named the
--    table is replaced.
-- 5. Writing is closed. What is frozen: every row, and in it every column except the two Catalogue link columns of
--    point 3. Two triggers (crm_purchase_history_frozen) refuse every INSERT, DELETE and TRUNCATE, and every UPDATE
--    in which any column other than cat_model_id and cat_variant_id differs, for every role, with no setting that
--    lets one through. Both are ENABLE ALWAYS: they fire under session_replication_role = replica too. service_role
--    keeps SELECT only (the Catalogue load's match runs with its owner's rights). The link from a line of history to
--    its ticket line no longer empties itself when that ticket line is deleted (ON DELETE SET NULL would turn the
--    line into a second, ticket-less sale): the delete is refused (ON DELETE RESTRICT). The till never deletes a
--    ticket line; clearing the training tickets does, and no line of history points at one.
-- 6. The Colibri-era loaders are switched off, not deleted (quarantine, to be reviewed in slice 5.4): the purchase
--    refresh (crm_import_prepare, _apply, _undo, _summary, _detail, _decide), the Colibri ticket load
--    (ops_load_tickets) and the linker (ops_link_crm_tickets). Closed to service_role, with a comment that says so.
--    Their texts name the renamed table and stay valid.
-- 7. The comparison of the copy with the tickets (ops_sales_compare, ops_sales_compare_detail, the view
--    crm_lines_copy) no longer means anything once new sales exist only as tickets: quarantined the same way. The
--    owner can still run db/checks/sales_compare.sql in the SQL Editor.
-- Services: crm-import (crm/src/import-api) answers a ticket load with 410 "switched off" instead of calling the
-- loader. No other service and no page changes.
-- Go-live order: 1. deploy crm-import, 2. this step, 3. the merge. crm-import goes FIRST because its 410 comes before
-- the request's one-time key is claimed: a ticket load sent after that deploy is refused whole and its key stays
-- unused. Were this step live under the older crm-import, a ticket load would claim its key and only then meet the
-- database's refusal (ops_load_tickets is closed to service_role): the request would fail with its key spent.
-- Safe to run twice. Undo: db/rollback/ops_w5_05_freeze_copy_rollback.sql. Read-only check before and after:
-- the verify query kept with the paste (row count and fingerprints of the table, the triggers, the rights).

-- ---------------------------------------------------------------------------------------------------------------
-- The locks, all of them up front and each in the strongest mode the step needs, so that none is taken or raised
-- later, and the rename. In the order the till takes them when it posts a sale (pos_post_sale until this step: the
-- ticket line, then the copy's line, whose insert trigger read the Catalogue's photos):
--   ops_ticket_lines   ACCESS EXCLUSIVE: the link from the copy is dropped and made again (ON DELETE RESTRICT), and
--                      dropping it takes this lock on the table the link points at;
--   the copy           ACCESS EXCLUSIVE: the rename, its triggers, its link;
--   cat_photos         ACCESS EXCLUSIVE: its trigger cat_photos_relink is dropped;
--   crm_merge_log      SHARE UPDATE EXCLUSIVE: a column comment; it stops no reader and no writer.
-- Nothing else is locked later in a way a reader or a writer waits for: replacing a function, a grant and a revoke
-- lock no table; the comment on the view crm_lines_copy takes SHARE UPDATE EXCLUSIVE on that view alone; the end
-- checks only read. A sale in flight holds its locks in this same order, so the step waits for it and cannot form a
-- deadlock with it. Two writers take them the other way round: a photo saved in the Catalogue at this very moment
-- writes cat_photos and then, through the trigger this step drops, the copy; and a Catalogue load (cat_load) can
-- move a photo when it folds sizes (cat_photos), then matches the copy, then reads the ticket lines. Against one of
-- these the step either waits its five seconds and gives up, or Postgres ends one of the two as a deadlock. Run
-- the step in a quiet minute, with no Catalogue load running. When it gives up (lock timeout or deadlock) it has
-- changed nothing, and is simply run again.
do $$
declare v_old boolean := to_regclass('public.crm_transactions') is not null;
        v_new boolean := to_regclass('public.crm_purchase_history') is not null;
        v_sum text;
begin
  if v_old and v_new then
    raise exception 'both crm_transactions and crm_purchase_history exist: nothing was changed';
  end if;
  if not v_old and not v_new then
    raise exception 'neither crm_transactions nor crm_purchase_history exists: nothing was changed';
  end if;
  lock table public.ops_ticket_lines in access exclusive mode;
  if v_old then
    lock table public.crm_transactions in access exclusive mode;
  else
    lock table public.crm_purchase_history in access exclusive mode;
  end if;
  lock table public.cat_photos in access exclusive mode;
  lock table public.crm_merge_log in share update exclusive mode;
  if v_old then
    alter table public.crm_transactions rename to crm_purchase_history;
  end if;
  -- every row as it is now, as two fingerprints the end check compares: what is frozen (every column except the two
  -- Catalogue link columns), and the whole row (this step does not run the Catalogue match, so not even those two
  -- may change while it runs)
  select count(*) || ':' || md5(coalesce(string_agg(md5((to_jsonb(t) - 'cat_model_id' - 'cat_variant_id')::text), '' order by t.id), ''))
    into v_sum from public.crm_purchase_history t;
  perform set_config('w55.frozen_before', v_sum, true);
  select count(*) || ':' || md5(coalesce(string_agg(md5(t::text), '' order by t.id), '')) into v_sum from public.crm_purchase_history t;
  perform set_config('w55.rows_before', v_sum, true);
end $$;

comment on table public.crm_purchase_history is
  'Frozen since follow-up 5.5 (migration 20270101_ops_w5_05_freeze_copy): no row is added or removed, and no column is changed except the two Catalogue link columns, cat_model_id and cat_variant_id, which only the Catalogue load matches again from the line''s article (cat_link_purchase_history, called by cat_load). The CRM''s copy of the sales until then (crm_transactions). Still read for two things: the purchase history of 2022, its lines with no ticket (ticket_line_id is null), and, for the older lines linked to a ticket line, Colibri''s wording of the sale (item, article, brand, category, import batch) and the design it is matched to. Every sale since is on its ticket only (ops_tickets, ops_ticket_lines). The three stored display columns cat_name_ru, cat_name_en and cat_thumb_url are no longer refreshed and are read by nothing live: a line''s names and picture are worked out from the Catalogue when it is read (crm_lines_next); only the quarantined view crm_lines_copy still shows them. Do not drop this table before the sequence crm_transactions_id_seq is given another owner: the sequence is still owned by this table''s id column and numbers every new sale (ops_ticket_lines.purchase_no), and it would be dropped with the table.';
comment on column public.ops_ticket_lines.purchase_no is
  'The number the CRM knows this purchase by. From the sequence the CRM''s old copy numbered its lines with (crm_transactions_id_seq; the copy is now crm_purchase_history, frozen), so the numbers of old lines are kept and none is used twice.';
comment on column public.crm_merge_log.moved_tx is
  'The numbers of the purchases that read under the duplicate when it was merged (ops_ticket_lines.purchase_no, or the id of a line of crm_purchase_history with no ticket). A record only: nothing reads it back. Until follow-up 5.5 a merge rewrote these lines of the copy; since then no line is rewritten, the survivor reads them through the merge.';

-- ---------------------------------------------------------------------------------------------------------------
-- 1 and 2. The till and the merge
-- include: db/functions/pos_post_sale.sql
-- include: db/functions/pos_void_ticket.sql
-- include: db/functions/crm_merge.sql

-- ---------------------------------------------------------------------------------------------------------------
-- 3. The Catalogue's refreshers of the copy: the one that stays under its new name (the two link columns only), the
-- callers, then the two triggers and the four functions that go
-- include: db/functions/cat_link_purchase_history.sql
-- include: db/functions/cat_load.sql
-- include: db/functions/cat_photo_add.sql
-- include: db/functions/cat_photo_remove.sql
-- include: db/functions/cat_photo_main.sql
-- include: db/functions/cat_photo_batch.sql
drop trigger if exists cat_photos_relink on public.cat_photos;
drop trigger if exists crm_transactions_cat_link on public.crm_purchase_history;
drop function if exists public.cat_photos_relink();
drop function if exists public.crm_transactions_cat_link();
drop function if exists public.edt_photo_crm_refresh(text);
drop function if exists public.cat_link_transactions();

-- ---------------------------------------------------------------------------------------------------------------
-- 4. The reader that names the table in its text (a view follows a rename by itself; a function's text does not)
-- include: db/functions/crm_brand_canon.sql

-- ---------------------------------------------------------------------------------------------------------------
-- 5. Writing is closed
-- include: db/functions/crm_purchase_history_frozen.sql
create or replace trigger crm_purchase_history_frozen
  before insert or update or delete on public.crm_purchase_history
  for each row execute function public.crm_purchase_history_frozen();
create or replace trigger crm_purchase_history_frozen_truncate
  before truncate on public.crm_purchase_history
  for each statement execute function public.crm_purchase_history_frozen();
-- ENABLE ALWAYS: they fire under session_replication_role = replica as well (an ordinary trigger does not)
alter table public.crm_purchase_history enable always trigger crm_purchase_history_frozen;
alter table public.crm_purchase_history enable always trigger crm_purchase_history_frozen_truncate;
revoke all on table public.crm_purchase_history from public, anon, authenticated, service_role;
grant select on table public.crm_purchase_history to service_role;

-- a ticket line that a line of history is linked to cannot be deleted (it was: the link emptied itself, which would
-- now make the line read as a second, ticket-less sale). Same constraint name; the rows are checked again as it is
-- made (a few thousand). Both tables are already locked ACCESS EXCLUSIVE (see the top): no lock is raised here.
do $$
begin
  if (select c.confdeltype from pg_constraint c
       where c.conrelid = 'public.crm_purchase_history'::regclass and c.conname = 'crm_transactions_ticket_line_id_fkey') is distinct from 'r' then
    alter table public.crm_purchase_history drop constraint if exists crm_transactions_ticket_line_id_fkey;
    alter table public.crm_purchase_history add constraint crm_transactions_ticket_line_id_fkey
      foreign key (ticket_line_id) references public.ops_ticket_lines(line_id) on delete restrict;
  end if;
end $$;

-- ---------------------------------------------------------------------------------------------------------------
-- 6. The Colibri-era loaders: switched off (each file closes its function to service_role), and marked
-- include: db/functions/crm_import_prepare.sql
-- include: db/functions/crm_import_apply.sql
-- include: db/functions/crm_import_undo.sql
-- include: db/functions/crm_import_summary.sql
-- include: db/functions/crm_import_detail.sql
-- include: db/functions/crm_import_decide.sql
-- include: db/functions/ops_load_tickets.sql
-- include: db/functions/ops_link_crm_tickets.sql
comment on function public.crm_import_prepare(bigint) is
  'QUARANTINED by follow-up 5.5 (wave 5): the Colibri purchase refresh is switched off (closed to service_role). Sales are posted through the Cash Registry; the purchase history (crm_purchase_history) is frozen. Kept for review in slice 5.4, not deleted.';
comment on function public.crm_import_apply(bigint, text) is
  'QUARANTINED by follow-up 5.5 (wave 5): the Colibri purchase refresh is switched off (closed to service_role). It wrote the purchase history (crm_purchase_history), which is frozen: run by anyone, it is refused there. Kept for review in slice 5.4, not deleted.';
comment on function public.crm_import_undo(bigint, text) is
  'QUARANTINED by follow-up 5.5 (wave 5): the undo of a Colibri purchase refresh is switched off (closed to service_role). It wrote the purchase history (crm_purchase_history), which is frozen: run by anyone, it is refused there. Kept for review in slice 5.4, not deleted.';
comment on function public.crm_import_summary(bigint) is
  'QUARANTINED by follow-up 5.5 (wave 5): part of the Colibri purchase refresh, which is switched off (closed to service_role). Read-only. Kept for review in slice 5.4, not deleted.';
comment on function public.crm_import_detail(bigint) is
  'QUARANTINED by follow-up 5.5 (wave 5): part of the Colibri purchase refresh, which is switched off (closed to service_role). Read-only. Kept for review in slice 5.4, not deleted.';
comment on function public.crm_import_decide(bigint, text, text, text) is
  'QUARANTINED by follow-up 5.5 (wave 5): part of the Colibri purchase refresh, which is switched off (closed to service_role); it runs crm_import_prepare. Kept for review in slice 5.4, not deleted.';
comment on function public.ops_load_tickets(jsonb, text) is
  'QUARANTINED by follow-up 5.5 (wave 5): the Colibri ticket load is switched off (closed to service_role; the service crm-import refuses a ticket load). Sales are posted through the Cash Registry; a Colibri load could write a sale that no till ticket holds. Kept for review in slice 5.4, not deleted.';
comment on function public.ops_link_crm_tickets(text) is
  'QUARANTINED by follow-up 5.5 (wave 5): the linker between Colibri''s tickets and the CRM''s copy is switched off (closed to service_role). It wrote the purchase history (crm_purchase_history), which is frozen: run by anyone, it is refused there. Kept for review in slice 5.4, not deleted.';

-- ---------------------------------------------------------------------------------------------------------------
-- 7. The comparison of the copy with the tickets: quarantined the same way
-- include: db/functions/ops_sales_compare.sql
-- include: db/functions/ops_sales_compare_detail.sql
comment on function public.ops_sales_compare() is
  'QUARANTINED by follow-up 5.5 (wave 5): the comparison of the CRM''s copy with the tickets (closed to service_role). Since the freeze a new sale exists only as a ticket, so every new line counts as a difference and the answer no longer says anything. Kept for review in slice 5.4, not deleted.';
comment on function public.ops_sales_compare_detail() is
  'QUARANTINED by follow-up 5.5 (wave 5): the comparison of the CRM''s copy with the tickets (closed to service_role). Since the freeze a new sale exists only as a ticket, so every new line counts as a difference and the answer no longer says anything. Kept for review in slice 5.4, not deleted.';
revoke all on table public.crm_lines_copy from public, anon, authenticated, service_role;
comment on view public.crm_lines_copy is
  'QUARANTINED by follow-up 5.5 (wave 5): the reading of the CRM''s copy as the screens had it until slice 5.2b step 2, kept for the comparison (ops_sales_compare), which is quarantined too. Closed to service_role. Kept for review in slice 5.4, not deleted.';

-- ---------------------------------------------------------------------------------------------------------------
-- End checks: the step stops, changing nothing, when one fails.
do $$
declare v text; n bigint; f regprocedure;
begin
  -- the table: renamed, every row as it was (what is frozen, and the two Catalogue link columns too: the step does
  -- not run the match), row security still on
  if to_regclass('public.crm_transactions') is not null or to_regclass('public.crm_purchase_history') is null then
    raise exception 'the table is not renamed';
  end if;
  select count(*) || ':' || md5(coalesce(string_agg(md5(t::text), '' order by t.id), '')) into v from public.crm_purchase_history t;
  if v is distinct from current_setting('w55.rows_before', true) then
    raise exception 'the rows of the purchase history changed during the step: % before, % after', current_setting('w55.rows_before', true), v;
  end if;
  select count(*) || ':' || md5(coalesce(string_agg(md5((to_jsonb(t) - 'cat_model_id' - 'cat_variant_id')::text), '' order by t.id), ''))
    into v from public.crm_purchase_history t;
  if v is distinct from current_setting('w55.frozen_before', true) then
    raise exception 'the frozen columns of the purchase history changed during the step: % before, % after', current_setting('w55.frozen_before', true), v;
  end if;
  if not (select c.relrowsecurity from pg_class c where c.oid = 'public.crm_purchase_history'::regclass) then
    raise exception 'crm_purchase_history: row security is off';
  end if;
  -- the two triggers, switched on for every session (ENABLE ALWAYS), and no other trigger on the table
  select count(*) filter (where t.tgfoid = 'public.crm_purchase_history_frozen()'::regprocedure and t.tgenabled = 'A'
                            and t.tgname in ('crm_purchase_history_frozen', 'crm_purchase_history_frozen_truncate')),
         string_agg(t.tgname::text, ', ') filter (where t.tgname not in ('crm_purchase_history_frozen', 'crm_purchase_history_frozen_truncate'))
    into n, v
    from pg_trigger t where t.tgrelid = 'public.crm_purchase_history'::regclass and not t.tgisinternal;
  if n <> 2 then raise exception 'crm_purchase_history: % of its 2 freeze triggers are in place and ENABLE ALWAYS', n; end if;
  if v is not null then raise exception 'crm_purchase_history: another trigger is left on it: %', v; end if;
  -- the rights: service_role reads and nothing else; the outside roles nothing
  if not has_table_privilege('service_role', 'public.crm_purchase_history', 'select') then
    raise exception 'crm_purchase_history: service_role cannot read it';
  end if;
  foreach v in array array['insert', 'update', 'delete', 'truncate', 'references', 'trigger'] loop
    if has_table_privilege('service_role', 'public.crm_purchase_history', v) then
      raise exception 'crm_purchase_history: service_role still holds %', v;
    end if;
  end loop;
  if has_any_column_privilege('service_role', 'public.crm_purchase_history', 'insert, update') then
    raise exception 'crm_purchase_history: service_role may still write a column';
  end if;
  foreach v in array array['anon', 'authenticated', 'public'] loop
    if has_table_privilege(v, 'public.crm_purchase_history', 'select, insert, update, delete, truncate, references, trigger')
       or has_table_privilege(v, 'public.crm_lines_copy', 'select, insert, update, delete, truncate, references, trigger') then
      raise exception '%: holds a right on the purchase history or on crm_lines_copy', v;
    end if;
  end loop;
  -- a linked ticket line cannot be deleted
  if (select c.confdeltype from pg_constraint c
       where c.conrelid = 'public.crm_purchase_history'::regclass and c.conname = 'crm_transactions_ticket_line_id_fkey') is distinct from 'r' then
    raise exception 'crm_purchase_history: the link to the ticket line is not ON DELETE RESTRICT';
  end if;
  -- the refreshers are gone, and no function text names the old table or one of them
  if to_regprocedure('public.cat_link_transactions()') is not null or to_regprocedure('public.cat_photos_relink()') is not null
     or to_regprocedure('public.edt_photo_crm_refresh(text)') is not null or to_regprocedure('public.crm_transactions_cat_link()') is not null then
    raise exception 'a refresher of the copy is still there';
  end if;
  select string_agg(p.proname::text, ', ' order by p.proname) into v from pg_proc p
   where p.pronamespace = 'public'::regnamespace
     and p.prosrc ~ '\m(crm_transactions|cat_link_transactions|cat_photos_relink|edt_photo_crm_refresh|crm_transactions_cat_link)\M';
  if v is not null then raise exception 'function texts still name the old table or a dropped refresher: %', v; end if;
  -- who names the frozen table: the one reader, the freeze itself, the Catalogue load's match of the two link
  -- columns, and the quarantined loaders. Nothing else, so nothing else that runs can write it.
  select string_agg(p.proname::text, ', ' order by p.proname) into v from pg_proc p
   where p.pronamespace = 'public'::regnamespace and p.prosrc ~ '\mcrm_purchase_history\M'
     and p.proname not in ('crm_brand_canon', 'crm_purchase_history_frozen', 'cat_link_purchase_history', 'pos_post_sale', 'pos_void_ticket', 'crm_merge',
                           'crm_import_prepare', 'crm_import_apply', 'crm_import_undo', 'crm_import_summary', 'crm_import_detail',
                           'ops_load_tickets', 'ops_link_crm_tickets');
  if v is not null then raise exception 'unexpected functions name crm_purchase_history: %', v; end if;
  select string_agg(p.proname::text, ', ' order by p.proname) into v from pg_proc p
   where p.pronamespace = 'public'::regnamespace and p.proname in ('pos_post_sale', 'pos_void_ticket', 'crm_merge', 'crm_brand_canon')
     and p.prosrc ~* '(insert\s+into|update|delete\s+from|truncate)\s+(only\s+)?(public\.)?crm_purchase_history\M';
  if v is not null then raise exception 'a live function still writes crm_purchase_history: %', v; end if;
  -- the Catalogue load's match: there, run by cat_load, open to service_role only, and its one write sets the two
  -- link columns and nothing else
  if to_regprocedure('public.cat_link_purchase_history()') is null
     or not has_function_privilege('service_role', 'public.cat_link_purchase_history()', 'execute')
     or has_function_privilege('anon', 'public.cat_link_purchase_history()', 'execute')
     or has_function_privilege('authenticated', 'public.cat_link_purchase_history()', 'execute')
     or has_function_privilege('public', 'public.cat_link_purchase_history()', 'execute')
     or not (select p.prosecdef from pg_proc p where p.oid = 'public.cat_link_purchase_history()'::regprocedure) then
    raise exception 'cat_link_purchase_history: missing, not a definer function, or not open to service_role alone';
  end if;
  if (select p.prosrc !~ '\mupdate crm_purchase_history t set cat_model_id = x\.model_id, cat_variant_id = d\.variant_id\s+from\M'
             or (select count(*) from regexp_matches(p.prosrc, '\m(insert\s+into|update|delete\s+from|truncate)\s+(only\s+)?(public\.)?crm_purchase_history\M', 'gi')) <> 1
        from pg_proc p where p.oid = 'public.cat_link_purchase_history()'::regprocedure) then
    raise exception 'cat_link_purchase_history: its text writes more than the two Catalogue link columns';
  end if;
  if (select p.prosrc !~ '\mperform cat_link_purchase_history\(\)' from pg_proc p where p.oid = 'public.cat_load(jsonb,text)'::regprocedure) then
    raise exception 'cat_load does not run cat_link_purchase_history';
  end if;
  -- the quarantine: closed to service_role and to the outside roles
  foreach f in array array['public.crm_import_prepare(bigint)', 'public.crm_import_apply(bigint,text)', 'public.crm_import_undo(bigint,text)',
                           'public.crm_import_summary(bigint)', 'public.crm_import_detail(bigint)', 'public.crm_import_decide(bigint,text,text,text)',
                           'public.ops_load_tickets(jsonb,text)', 'public.ops_link_crm_tickets(text)',
                           'public.ops_sales_compare()', 'public.ops_sales_compare_detail()']::regprocedure[] loop
    if has_function_privilege('service_role', f, 'execute') or has_function_privilege('anon', f, 'execute')
       or has_function_privilege('authenticated', f, 'execute') or has_function_privilege('public', f, 'execute') then
      raise exception '%: not closed', f;
    end if;
    if coalesce(obj_description(f, 'pg_proc'), '') not like 'QUARANTINED by follow-up 5.5 (wave 5): %' then
      raise exception '%: not marked as quarantined', f;
    end if;
  end loop;
  if has_table_privilege('service_role', 'public.crm_lines_copy', 'select') then
    raise exception 'crm_lines_copy: still open to service_role';
  end if;
  -- the till, the merge and the readers stay open to service_role
  foreach f in array array['public.pos_post_sale(jsonb,text)', 'public.pos_void_ticket(uuid,text,text)', 'public.crm_merge(text,text,text,text)',
                           'public.crm_brand_canon(text)', 'public.crm_recompute_purchases(text[])',
                           'public.cat_load(jsonb,text)']::regprocedure[] loop
    if not has_function_privilege('service_role', f, 'execute') then raise exception '%: service_role cannot run it', f; end if;
  end loop;
  foreach v in array array['crm_lines', 'crm_lines_next', 'crm_sale_facts', 'crm_client_now', 'crm_client_totals_next', 'crm_queue'] loop
    if not has_table_privilege('service_role', 'public.' || v, 'select') then raise exception '%: service_role cannot read it', v; end if;
  end loop;
  -- the purchase numbers still come from the copy's sequence, which the table's id column still owns. Read from
  -- the catalogue's own links (pg_depend), not from the default's text, which is written differently under another
  -- search_path.
  if not exists (select 1 from pg_attrdef d join pg_attribute a on a.attrelid = d.adrelid and a.attnum = d.adnum
                   join pg_depend x on x.classid = 'pg_attrdef'::regclass and x.objid = d.oid
                  where d.adrelid = 'public.ops_ticket_lines'::regclass and a.attname = 'purchase_no'
                    and x.refclassid = 'pg_class'::regclass and x.refobjid = 'public.crm_transactions_id_seq'::regclass) then
    raise exception 'ops_ticket_lines.purchase_no no longer draws from crm_transactions_id_seq';
  end if;
  if not exists (select 1 from pg_depend x join pg_attribute a on a.attrelid = x.refobjid and a.attnum = x.refobjsubid
                  where x.classid = 'pg_class'::regclass and x.objid = 'public.crm_transactions_id_seq'::regclass and x.deptype = 'a'
                    and x.refclassid = 'pg_class'::regclass and x.refobjid = 'public.crm_purchase_history'::regclass and a.attname = 'id') then
    raise exception 'crm_transactions_id_seq is not owned by crm_purchase_history.id (the table comment says it is)';
  end if;
  select count(*) into n from public.lock_open_objects() o where o.kind <> 'default';   -- the platform's own default rights are not ours
  if n > 0 then raise exception '% object(s) open to the outside roles', n; end if;
end $$;

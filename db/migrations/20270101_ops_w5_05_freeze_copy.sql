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
-- 3. The Catalogue no longer refreshes the copy: the functions cat_link_transactions, edt_photo_crm_refresh,
--    cat_photos_relink (with its trigger on cat_photos) and crm_transactions_cat_link (with its trigger on the copy)
--    did nothing else and are dropped; cat_load and the four photo functions no longer call them. The names and the
--    picture of a purchase line are worked out from the Catalogue when read (crm_lines_next), as since step 2. The
--    design a line of the copy was matched to (cat_model_id, cat_variant_id) stays as it is on this day.
-- 4. The table crm_transactions is renamed crm_purchase_history. Every row and every column stays as it is. The
--    sequence (crm_transactions_id_seq: the ticket lines draw their purchase numbers from it), the indexes and the
--    constraints keep their names. The views follow the rename by themselves; every function text that named the
--    table is replaced.
-- 5. Writing is closed. Two triggers refuse every INSERT, UPDATE, DELETE and TRUNCATE, for every role, with no
--    setting that lets one through (crm_purchase_history_frozen). service_role keeps SELECT only. The link from a
--    line of history to its ticket line no longer empties itself when that ticket line is deleted (ON DELETE SET
--    NULL would turn the line into a second, ticket-less sale): the delete is refused (ON DELETE RESTRICT). The
--    till never deletes a ticket line; clearing the training tickets does, and no line of history points at one.
-- 6. The Colibri-era loaders are switched off, not deleted (quarantine, to be reviewed in slice 5.4): the purchase
--    refresh (crm_import_prepare, _apply, _undo, _summary, _detail, _decide), the Colibri ticket load
--    (ops_load_tickets) and the linker (ops_link_crm_tickets). Closed to service_role, with a comment that says so.
--    Their texts name the renamed table and stay valid.
-- 7. The comparison of the copy with the tickets (ops_sales_compare, ops_sales_compare_detail, the view
--    crm_lines_copy) no longer means anything once new sales exist only as tickets: quarantined the same way. The
--    owner can still run db/checks/sales_compare.sql in the SQL Editor.
-- Services: crm-import (crm/src/import-api) answers a ticket load with "switched off" instead of calling the loader;
-- deploy it before or after this step (before: no load reaches the database; after: until then a ticket load gets the
-- database's own refusal). No other service and no page changes.
-- Safe to run twice. Undo: db/rollback/ops_w5_05_freeze_copy_rollback.sql. Read-only check before and after:
-- the verify query kept with the paste (row count and checksum of the table, the triggers, the rights).

-- ---------------------------------------------------------------------------------------------------------------
-- The locks, up front and in the order the writers take them (the Catalogue's photos; the till's ticket lines, then
-- the copy), and the rename. A writer that holds one and waits for another can make this step give up after the
-- lock timeout or as a deadlock: it then changes nothing, and is simply run again.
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
  lock table public.cat_photos in access exclusive mode;
  lock table public.ops_ticket_lines in share row exclusive mode;
  if v_old then
    lock table public.crm_transactions in access exclusive mode;
    alter table public.crm_transactions rename to crm_purchase_history;
  else
    lock table public.crm_purchase_history in access exclusive mode;
  end if;
  -- every row as it is now, as one fingerprint: the end check compares
  select count(*) || ':' || md5(coalesce(string_agg(md5(t::text), '' order by t.id), '')) into v_sum from public.crm_purchase_history t;
  perform set_config('w55.rows_before', v_sum, true);
end $$;

comment on table public.crm_purchase_history is
  'Frozen since follow-up 5.5 (migration 20270101_ops_w5_05_freeze_copy): nothing is added, changed or removed. The CRM''s copy of the sales until then (crm_transactions). Still read for two things: the purchase history of 2022, its lines with no ticket (ticket_line_id is null), and, for the older lines linked to a ticket line, Colibri''s wording of the sale (item, article, brand, category, import batch) and the design it was matched to. Every sale since is on its ticket only (ops_tickets, ops_ticket_lines).';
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
-- 3. The Catalogue's refreshers of the copy: the callers first, then the two triggers and the four functions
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
revoke all on table public.crm_purchase_history from public, anon, authenticated, service_role;
grant select on table public.crm_purchase_history to service_role;

-- a ticket line that a line of history is linked to cannot be deleted (it was: the link emptied itself, which would
-- now make the line read as a second, ticket-less sale). Same constraint name; the rows are checked again as it is
-- made (a few thousand).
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
  -- the table: renamed, every row as it was, row security still on
  if to_regclass('public.crm_transactions') is not null or to_regclass('public.crm_purchase_history') is null then
    raise exception 'the table is not renamed';
  end if;
  select count(*) || ':' || md5(coalesce(string_agg(md5(t::text), '' order by t.id), '')) into v from public.crm_purchase_history t;
  if v is distinct from current_setting('w55.rows_before', true) then
    raise exception 'the rows of the purchase history changed during the step: % before, % after', current_setting('w55.rows_before', true), v;
  end if;
  if not (select c.relrowsecurity from pg_class c where c.oid = 'public.crm_purchase_history'::regclass) then
    raise exception 'crm_purchase_history: row security is off';
  end if;
  -- the two triggers, switched on, and no other trigger on the table
  select count(*) filter (where t.tgfoid = 'public.crm_purchase_history_frozen()'::regprocedure and t.tgenabled = 'O'
                            and t.tgname in ('crm_purchase_history_frozen', 'crm_purchase_history_frozen_truncate')),
         string_agg(t.tgname::text, ', ') filter (where t.tgname not in ('crm_purchase_history_frozen', 'crm_purchase_history_frozen_truncate'))
    into n, v
    from pg_trigger t where t.tgrelid = 'public.crm_purchase_history'::regclass and not t.tgisinternal;
  if n <> 2 then raise exception 'crm_purchase_history: % of its 2 freeze triggers are in place and on', n; end if;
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
  -- who names the frozen table: the one reader, the freeze itself, and the quarantined loaders. Nothing else, so
  -- nothing that runs can write it.
  select string_agg(p.proname::text, ', ' order by p.proname) into v from pg_proc p
   where p.pronamespace = 'public'::regnamespace and p.prosrc ~ '\mcrm_purchase_history\M'
     and p.proname not in ('crm_brand_canon', 'crm_purchase_history_frozen', 'pos_post_sale', 'pos_void_ticket', 'crm_merge',
                           'crm_import_prepare', 'crm_import_apply', 'crm_import_undo', 'crm_import_summary', 'crm_import_detail',
                           'ops_load_tickets', 'ops_link_crm_tickets');
  if v is not null then raise exception 'unexpected functions name crm_purchase_history: %', v; end if;
  select string_agg(p.proname::text, ', ' order by p.proname) into v from pg_proc p
   where p.pronamespace = 'public'::regnamespace and p.proname in ('pos_post_sale', 'pos_void_ticket', 'crm_merge', 'crm_brand_canon')
     and p.prosrc ~* '(insert\s+into|update|delete\s+from|truncate)\s+(only\s+)?(public\.)?crm_purchase_history\M';
  if v is not null then raise exception 'a live function still writes crm_purchase_history: %', v; end if;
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
                           'public.crm_brand_canon(text)', 'public.crm_recompute_purchases(text[])']::regprocedure[] loop
    if not has_function_privilege('service_role', f, 'execute') then raise exception '%: service_role cannot run it', f; end if;
  end loop;
  foreach v in array array['crm_lines', 'crm_lines_next', 'crm_sale_facts', 'crm_client_now', 'crm_client_totals_next', 'crm_queue'] loop
    if not has_table_privilege('service_role', 'public.' || v, 'select') then raise exception '%: service_role cannot read it', v; end if;
  end loop;
  -- the purchase numbers still come from the copy's sequence
  if not exists (select 1 from pg_attrdef d join pg_attribute a on a.attrelid = d.adrelid and a.attnum = d.adnum
                  where d.adrelid = 'public.ops_ticket_lines'::regclass and a.attname = 'purchase_no'
                    and pg_get_expr(d.adbin, d.adrelid) = 'nextval(''crm_transactions_id_seq''::regclass)') then
    raise exception 'ops_ticket_lines.purchase_no no longer draws from crm_transactions_id_seq';
  end if;
  select count(*) into n from public.lock_open_objects() o where o.kind <> 'default';   -- the platform's own default rights are not ours
  if n > 0 then raise exception '% object(s) open to the outside roles', n; end if;
end $$;

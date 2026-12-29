-- Sales, follow-up 5.5 (20270101_ops_w5_05_freeze_copy.sql): the CRM's copy of the sales is no longer written. It is
-- the purchase history now (crm_purchase_history), frozen: a sale, a void, a client merge and a photo change leave it
-- as it is, byte for byte, while the purchase lists and the clients' figures stay right; a Catalogue load matches its
-- two Catalogue link columns again (cat_model_id, cat_variant_id: cat_link_purchase_history) and leaves every other
-- column byte for byte, so an old purchase follows a design loaded later or moved under another reference; every
-- other write to it is refused, for the owner and for service_role, under session_replication_role = replica too; a
-- ticket line that a line of history is linked to cannot be deleted; the Colibri-era loaders and the comparison are
-- closed to service_role.
-- Part 1 tests the database as it is. Part 2 runs the migration twice, the rollback file (twice), and the migration
-- again, and compares the structure each time with db/checks/drift.sql: after the rollback it is the line the
-- repository gave before this step (db/checks/drift.expected at commit e705505).
-- Invented fixtures (clients ZZH-*; tickets ZZH-*; designs ZZH-M, ZZH-N, ZZH-N2; people "ZZP H ..."; days in 2022 and
-- July 2034).
-- Everything is rolled back: nothing here commits. (A sequence does not go back with a rollback: the numbers this
-- test takes are gone, as with every test that sells.)
\set QUIET on
-- the rollback file and the migration (as production gets it: db/dev/make_paste.sh --body), each without its own
-- "begin;" and "commit;", so that they run inside this test's transaction; the migration from wherever it is now
-- (db/migrations/, or the archive after a baseline refresh)
\set rollback_body `sed -E '/^(begin|commit);[[:space:]]*$/d' db/rollback/ops_w5_05_freeze_copy_rollback.sql`
\set migration_body `db/dev/make_paste.sh --body "$(ls db/migrations/20270101_ops_w5_05_freeze_copy.sql db/migrations/archive/20270101_ops_w5_05_freeze_copy.sql 2>/dev/null | head -1)" | sed -E '/^(begin|commit);[[:space:]]*$/d'`
-- the structure check (db/checks/drift.sql, its one query without the last ";"), and the line it gave before this step
\set drift_q `sed -E '$ s/;[[:space:]]*$//' db/checks/drift.sql`
\set drift_before `git show e705505:db/checks/drift.expected | grep -v -e '^#' -e '^[[:space:]]*$' | head -1`
-- the later step on the same database (20270102_cat_held_01_counts) is undone before this step's rollback and run again
-- after this step, so that the structure can be compared with the line of that time
\set held_rollback `sed -E '/^(begin|commit);[[:space:]]*$/d' db/rollback/cat_held_01_counts_rollback.sql`
\set held_body `db/dev/make_paste.sh --body "$(ls db/migrations/20270102_cat_held_01_counts.sql db/migrations/archive/20270102_cat_held_01_counts.sql 2>/dev/null | head -1)" | sed -E '/^(begin|commit);[[:space:]]*$/d'`
-- and so is the one after it (20270103_crm_01_two_letter_names)
\set names_rollback `sed -E '/^(begin|commit);[[:space:]]*$/d' db/rollback/crm_two_letter_names_rollback.sql`
\set names_body `db/dev/make_paste.sh --body "$(ls db/migrations/20270103_crm_01_two_letter_names.sql db/migrations/archive/20270103_crm_01_two_letter_names.sql 2>/dev/null | head -1)" | sed -E '/^(begin|commit);[[:space:]]*$/d'`
-- and so is the one after that (20270104_reg_01_post_refs); its rollback file keeps its table on purpose, so the test drops
-- that itself, in this transaction only
\set refs_rollback `sed -E '/^(begin|commit);[[:space:]]*$/d' db/rollback/reg_01_post_refs_rollback.sql`
-- and the last three, folding in the Catalogue (20270105_cat_fold_01_level, 20270106_cat_fold_02_page, 20270107_cat_fold_03_arrivals), the later first; the rollback of the first takes its tables along
\set fold_rollback `sed -E '/^(begin|commit);[[:space:]]*$/d' db/rollback/cat_fold_01_level_rollback.sql`
\set refs_body `db/dev/make_paste.sh --body "$(ls db/migrations/20270104_reg_01_post_refs.sql db/migrations/archive/20270104_reg_01_post_refs.sql 2>/dev/null | head -1)" | sed -E '/^(begin|commit);[[:space:]]*$/d'`
\set fold_body `db/dev/make_paste.sh --body "$(ls db/migrations/20270105_cat_fold_01_level.sql db/migrations/archive/20270105_cat_fold_01_level.sql 2>/dev/null | head -1)" | sed -E '/^(begin|commit);[[:space:]]*$/d'`
\set fold2_rollback `sed -E '/^(begin|commit);[[:space:]]*$/d' db/rollback/cat_fold_02_page_rollback.sql`
\set fold2_body `db/dev/make_paste.sh --body "$(ls db/migrations/20270106_cat_fold_02_page.sql db/migrations/archive/20270106_cat_fold_02_page.sql 2>/dev/null | head -1)" | sed -E '/^(begin|commit);[[:space:]]*$/d'`
\set fold3_rollback `sed -E '/^(begin|commit);[[:space:]]*$/d' db/rollback/cat_fold_03_arrivals_rollback.sql`
\set fold3_body `db/dev/make_paste.sh --body "$(ls db/migrations/20270107_cat_fold_03_arrivals.sql db/migrations/archive/20270107_cat_fold_03_arrivals.sql 2>/dev/null | head -1)" | sed -E '/^(begin|commit);[[:space:]]*$/d'`
-- and the figures' step of Performance (20270108_perf_w6_01_figures), undone before all of these
-- (and before that the labels' step of the Catalogue, 20270120_cat_state_01_labels)
\set state_body `db/dev/make_paste.sh --body "$(ls db/migrations/20270120_cat_state_01_labels.sql db/migrations/archive/20270120_cat_state_01_labels.sql 2>/dev/null | head -1)" | sed -E '/^(begin|commit);[[:space:]]*$/d'`
\set state_rollback `sed -E '/^(begin|commit);[[:space:]]*$/d' db/rollback/cat_state_01_labels_rollback.sql`
\set perf_rollback `sed -E '/^(begin|commit);[[:space:]]*$/d' db/rollback/perf_w6_01_figures_rollback.sql`
\set perf_body `db/dev/make_paste.sh --body "$(ls db/migrations/20270108_perf_w6_01_figures.sql db/migrations/archive/20270108_perf_w6_01_figures.sql 2>/dev/null | head -1)" | sed -E '/^(begin|commit);[[:space:]]*$/d'`
-- and the step of Tasks after it (20270109_tsk_w6_01_sensitive_owner), undone before them
\set tsk_rollback `sed -E '/^(begin|commit);[[:space:]]*$/d' db/rollback/tsk_w6_01_sensitive_owner_rollback.sql`
\set tsk_body `db/dev/make_paste.sh --body "$(ls db/migrations/20270109_tsk_w6_01_sensitive_owner.sql db/migrations/archive/20270109_tsk_w6_01_sensitive_owner.sql 2>/dev/null | head -1)" | sed -E '/^(begin|commit);[[:space:]]*$/d'`
-- and the step of Access after it (20270110_acc_w6_01_access), undone before that one
\set accw_rollback `sed -E '/^(begin|commit);[[:space:]]*$/d' db/rollback/acc_w6_01_access_rollback.sql`
\set accw_body `db/dev/make_paste.sh --body "$(ls db/migrations/20270110_acc_w6_01_access.sql db/migrations/archive/20270110_acc_w6_01_access.sql 2>/dev/null | head -1)" | sed -E '/^(begin|commit);[[:space:]]*$/d'`
-- and the step of Tasks and the Cockpit after it (20270121_tsk_w6_02_helper_crm_requests), undone before that one
\set help_rollback `sed -E '/^(begin|commit);[[:space:]]*$/d' db/rollback/tsk_w6_02_helper_crm_requests_rollback.sql`
\set help_body `db/dev/make_paste.sh --body "$(ls db/migrations/20270121_tsk_w6_02_helper_crm_requests.sql db/migrations/archive/20270121_tsk_w6_02_helper_crm_requests.sql 2>/dev/null | head -1)" | sed -E '/^(begin|commit);[[:space:]]*$/d'`
-- and the step of the Catalogue and the CRM after it (20270122_cat_reserve_01_client), undone before that one
\set res_rollback `sed -E '/^(begin|commit);[[:space:]]*$/d' db/rollback/cat_reserve_01_client_rollback.sql`
\set res_body `db/dev/make_paste.sh --body "$(ls db/migrations/20270122_cat_reserve_01_client.sql db/migrations/archive/20270122_cat_reserve_01_client.sql 2>/dev/null | head -1)" | sed -E '/^(begin|commit);[[:space:]]*$/d'`
-- and the step of the Catalogue's photos after it (20270123_cat_photo_01_shared_file), undone before that one
\set pic_rollback `sed -E '/^(begin|commit);[[:space:]]*$/d' db/rollback/cat_photo_01_shared_file_rollback.sql`
\set pic_body `db/dev/make_paste.sh --body "$(ls db/migrations/20270123_cat_photo_01_shared_file.sql db/migrations/archive/20270123_cat_photo_01_shared_file.sql 2>/dev/null | head -1)" | sed -E '/^(begin|commit);[[:space:]]*$/d'`
-- and the step of Performance after it (20270124_perf_big_01_ticket), undone before that one
\set big_rollback `sed -E '/^(begin|commit);[[:space:]]*$/d; /^notify /d' db/rollback/perf_big_01_ticket_rollback.sql`
\set big_body `db/dev/make_paste.sh --body "$(ls db/migrations/20270124_perf_big_01_ticket.sql db/migrations/archive/20270124_perf_big_01_ticket.sql 2>/dev/null | head -1)" | sed -E '/^(begin|commit);[[:space:]]*$/d'`
-- and the step of the Catalogue assistant after it (20270125_ast_01_assistant), undone before that one
\set ast_rollback `sed -E '/^(begin|commit);[[:space:]]*$/d; /^notify /d' db/rollback/ast_01_assistant_rollback.sql`
\set ast_body `db/dev/make_paste.sh --body "$(ls db/migrations/20270125_ast_01_assistant.sql db/migrations/archive/20270125_ast_01_assistant.sql 2>/dev/null | head -1)" | sed -E '/^(begin|commit);[[:space:]]*$/d'`
-- and the assistant's own right (20270126_ast_02_right), undone before that one
\set ask_rollback `sed -E '/^(begin|commit);[[:space:]]*$/d; /^notify /d' db/rollback/ast_02_right_rollback.sql`
\set ask_body `db/dev/make_paste.sh --body "$(ls db/migrations/20270126_ast_02_right.sql db/migrations/archive/20270126_ast_02_right.sql 2>/dev/null | head -1)" | sed -E '/^(begin|commit);[[:space:]]*$/d'`
-- and the tag code of Labels after it (20270127_lbl_01_tag_code), undone before that one
\set lbl_rollback `sed -E '/^(begin|commit);[[:space:]]*$/d; /^notify /d' db/rollback/lbl_01_tag_code_rollback.sql`
\set lbl_body `db/dev/make_paste.sh --body "$(ls db/migrations/20270127_lbl_01_tag_code.sql db/migrations/archive/20270127_lbl_01_tag_code.sql 2>/dev/null | head -1)" | sed -E '/^(begin|commit);[[:space:]]*$/d'`
-- and the till's search by the tag code after it (20270129_reg_02_search_tag_code), undone before that one
\set scan_rollback `sed -E '/^(begin|commit);[[:space:]]*$/d; /^notify /d' db/rollback/reg_02_search_tag_code_rollback.sql`
\set scan_body `db/dev/make_paste.sh --body "$(ls db/migrations/20270129_reg_02_search_tag_code.sql db/migrations/archive/20270129_reg_02_search_tag_code.sql 2>/dev/null | head -1)" | sed -E '/^(begin|commit);[[:space:]]*$/d'`
-- and the Labels tool after it (20270130_lbl_02_labels_tool), undone before that one
\set lbl2_rollback `sed -E '/^(begin|commit);[[:space:]]*$/d; /^notify /d' db/rollback/lbl_02_labels_tool_rollback.sql`
\set lbl2_body `db/dev/make_paste.sh --body "$(ls db/migrations/20270130_lbl_02_labels_tool.sql db/migrations/archive/20270130_lbl_02_labels_tool.sql 2>/dev/null | head -1)" | sed -E '/^(begin|commit);[[:space:]]*$/d'`
begin;
\ir fixtures/frozen_history.sql
select set_config('zz.drift_q', :'drift_q', true) as a, set_config('zz.drift_before', :'drift_before', true) as b \gset zz_

-- ---- helpers
-- the answer of db/checks/drift.sql now, as "column=value" pairs in the order of the column names
create function pg_temp.zz_drift() returns text language plpgsql as $$
declare v text;
begin
  execute 'select string_agg(e.key || ''='' || e.value, '' '' order by e.key) from (select to_jsonb(d) j from ('
          || current_setting('zz.drift_q') || ') d) x, jsonb_each_text(x.j) e' into v;
  return v;
end $$;
-- a saved line of qa/drift.sh, in the same order
create function pg_temp.zz_sorted(p text) returns text language sql as $$
  select string_agg(w, ' ' order by split_part(w, '=', 1)) from unnest(string_to_array(btrim(p), ' ')) w
$$;
-- p_sql must be refused: with the freeze's own sentence ('frozen'), for want of a right ('denied'), or by the link
-- to the ticket line ('link'). Run as p_role when one is given. What it did is undone.
create function pg_temp.zz_refused(p_sql text, p_how text, p_role text default null) returns void language plpgsql as $$
declare v_state text; v_msg text;
begin
  begin
    if p_role is not null then execute format('set local role %I', p_role); end if;
    execute p_sql;
    reset role;
    raise exception using errcode = 'ZZRAN', message = 'it ran';
  exception when others then
    get stacked diagnostics v_state = returned_sqlstate, v_msg = message_text;
    reset role;
    if v_state = 'ZZRAN' then raise exception 'not refused%: %', coalesce(' for ' || p_role, ''), p_sql; end if;
    if p_how = 'frozen' and not (v_state = 'P0001' and v_msg like 'crm_purchase_history is frozen: % refused.%') then
      raise exception 'refused, but not by the freeze (% %): %', v_state, v_msg, p_sql;
    elsif p_how = 'denied' and v_state <> '42501' then
      raise exception 'refused, but not for want of a right (% %): %', v_state, v_msg, p_sql;
    elsif p_how = 'link' and not (v_state = '23503' and v_msg like '%crm_transactions_ticket_line_id_fkey%') then
      raise exception 'refused, but not by the link to the ticket line (% %): %', v_state, v_msg, p_sql;
    end if;
  end;
end $$;
-- a client's six stored figures, and the same six as the reading counts them now
create function pg_temp.zz_stored(p text) returns text language sql as $$
  select concat_ws('|', lifetime_spend_uzs, purchase_occasions, items_bought, first_purchase_at, last_purchase_at, advisors_seen)
    from crm_clients where client_id = p
$$;
create function pg_temp.zz_counted(p text) returns text language sql as $$
  select coalesce((select concat_ws('|', lifetime_spend_uzs, purchase_occasions, items_bought, first_purchase_at, last_purchase_at, advisors_seen)
                     from crm_client_totals_next where client_id = p), '')
$$;
create function pg_temp.zz_items(p text) returns text language sql as $$
  select coalesce(string_agg(item || ':' || origin || ':' || net_uzs, ', ' order by item), '') from crm_lines_next where client_id = p
$$;
select pg_temp.zz_drift() as drift_built \gset
select set_config('zz.drift_built', :'drift_built', true) as a \gset zz_

-- ======================================================================================================
-- Part 1: the database as it is
-- ======================================================================================================
do $$
declare
  pl jsonb; r jsonb; res jsonb; p1 uuid; p2 uuid; p3 uuid; v text; f regprocedure;
  v_old uuid; v_old_line uuid; v_old_no bigint; v_h_a bigint; v_h_b bigint; v_col uuid; v_col_line uuid;
  v_tid uuid; v_line uuid; v_tid_b uuid; v_no_b bigint; v_sum text; v_tr uuid; n bigint;
  pl2 jsonb; pl3 jsonb; v_fsum text;
begin
  -- ---- the structure
  assert to_regclass('public.crm_transactions') is null and to_regclass('public.crm_purchase_history') is not null, 'the table has its new name';
  assert (select relrowsecurity from pg_class where oid = 'public.crm_purchase_history'::regclass), 'row security stays on';
  assert obj_description('public.crm_purchase_history'::regclass, 'pg_class') like 'Frozen since follow-up 5.5%', 'the table says what it is';
  assert (select string_agg(attname, ',' order by attnum) from pg_attribute where attrelid = 'public.crm_purchase_history'::regclass and attnum > 0 and not attisdropped)
       = 'id,client_id,sold_at,brand,category,item,qty,gross_uzs,discount_pct,net_uzs,advisor,article,import_batch,cat_model_id,cat_variant_id,cat_name_ru,cat_name_en,cat_thumb_url,ticket_line_id',
         'every column stays';
  assert (select string_agg(t.tgname::text || ':' || t.tgenabled::text || ':' || t.tgfoid::regproc::text, ', ' order by t.tgname) from pg_trigger t
           where t.tgrelid = 'public.crm_purchase_history'::regclass and not t.tgisinternal)
       = 'crm_purchase_history_frozen:A:crm_purchase_history_frozen, crm_purchase_history_frozen_truncate:A:crm_purchase_history_frozen',
         'the two freeze triggers, on for every session (ENABLE ALWAYS), and no other trigger';
  assert (select pg_get_triggerdef(t.oid) like '%BEFORE INSERT OR DELETE OR UPDATE ON public.crm_purchase_history FOR EACH ROW%' from pg_trigger t
           where t.tgrelid = 'public.crm_purchase_history'::regclass and t.tgname = 'crm_purchase_history_frozen'), 'before every row written or deleted';
  assert (select pg_get_triggerdef(t.oid) like '%BEFORE TRUNCATE ON public.crm_purchase_history FOR EACH STATEMENT%' from pg_trigger t
           where t.tgrelid = 'public.crm_purchase_history'::regclass and t.tgname = 'crm_purchase_history_frozen_truncate'), 'and before a truncate';
  -- the freeze has no switch: its function reads no setting, no role and no argument. Its one condition lets through
  -- an update in which nothing differs but the two Catalogue link columns.
  assert (select p.prosrc !~* 'current_setting|session_user|current_user|current_role|tg_argv|pg_has_role'
            from pg_proc p where p.oid = 'public.crm_purchase_history_frozen()'::regprocedure),
         'the freeze function reads no setting and no role';
  assert (select (select count(*) from regexp_matches(p.prosrc, '\mif\M', 'gi')) = 4   -- "if tg_op ... if (...) ... end if; end if;"
             and p.prosrc ~ $re$if tg_op = 'UPDATE' then\s+if \(to_jsonb\(new\) - 'cat_model_id' - 'cat_variant_id'\) = \(to_jsonb\(old\) - 'cat_model_id' - 'cat_variant_id'\) then\s+return new;$re$
            from pg_proc p where p.oid = 'public.crm_purchase_history_frozen()'::regprocedure),
         'the freeze function has one condition: an update of the two Catalogue link columns alone';
  assert (select pg_get_constraintdef(c.oid) from pg_constraint c where c.conrelid = 'public.crm_purchase_history'::regclass and c.conname = 'crm_transactions_ticket_line_id_fkey')
       = 'FOREIGN KEY (ticket_line_id) REFERENCES ops_ticket_lines(line_id) ON DELETE RESTRICT', 'the link to the ticket line no longer empties itself';
  assert (select pg_get_constraintdef(c.oid) from pg_constraint c where c.conrelid = 'public.crm_purchase_history'::regclass and c.conname = 'crm_transactions_client_id_fkey')
       = 'FOREIGN KEY (client_id) REFERENCES crm_clients(client_id) ON DELETE RESTRICT', 'the link to the client is as it was';
  assert to_regclass('public.crm_transactions_id_seq') is not null and to_regclass('public.crm_transactions_pkey') is not null
     and to_regclass('public.crm_transactions_ticket_line') is not null and to_regclass('public.crm_transactions_brand_lower') is not null
     and to_regclass('public.crm_tx_client_date_idx') is not null, 'the sequence and the indexes keep their names';
  assert (select pg_get_expr(d.adbin, d.adrelid) from pg_attrdef d join pg_attribute a on a.attrelid = d.adrelid and a.attnum = d.adnum
           where d.adrelid = 'public.ops_ticket_lines'::regclass and a.attname = 'purchase_no') = 'nextval(''crm_transactions_id_seq''::regclass)',
         'a ticket line still draws its purchase number from the copy''s sequence';
  -- the Catalogue load's match of the two link columns: a definer function, open to service_role alone
  assert (select p.prosecdef and p.prorettype = 'integer'::regtype and p.proconfig = array['search_path=public']
            from pg_proc p where p.oid = 'public.cat_link_purchase_history()'::regprocedure), 'cat_link_purchase_history: definer, integer, search_path public';
  assert has_function_privilege('service_role', 'public.cat_link_purchase_history()', 'execute')
     and not has_function_privilege('anon', 'public.cat_link_purchase_history()', 'execute')
     and not has_function_privilege('authenticated', 'public.cat_link_purchase_history()', 'execute')
     and not has_function_privilege('public', 'public.cat_link_purchase_history()', 'execute'), 'cat_link_purchase_history: service_role only';
  assert (select string_agg(p.proname::text, ', ') from pg_proc p where p.pronamespace = 'public'::regnamespace and p.prosrc ~ '\mcat_link_purchase_history\s*\(\)') = 'cat_load'
     and (select p.prosrc ~ '\mperform cat_link_purchase_history\(\)' from pg_proc p where p.oid = 'public.cat_load(jsonb,text)'::regprocedure),
         'the Catalogue load runs it, and nothing else does';
  -- the refreshers of the copy are gone, with their triggers; no function text names the old table or one of them
  assert to_regprocedure('public.cat_link_transactions()') is null and to_regprocedure('public.cat_photos_relink()') is null
     and to_regprocedure('public.edt_photo_crm_refresh(text)') is null and to_regprocedure('public.crm_transactions_cat_link()') is null,
         'the four refreshers are dropped';
  assert not exists (select 1 from pg_trigger where tgrelid = 'public.cat_photos'::regclass and not tgisinternal and tgname = 'cat_photos_relink'),
         'no relink trigger on the photos';
  select string_agg(p.proname::text, ', ' order by p.proname) into v from pg_proc p
   where p.pronamespace = 'public'::regnamespace
     and p.prosrc ~ '\m(crm_transactions|cat_link_transactions|cat_photos_relink|edt_photo_crm_refresh|crm_transactions_cat_link)\M';
  assert v is null, format('function texts still name the old table or a dropped refresher: %s', v);
  -- the only texts that write the table are the quarantined loaders' and the Catalogue load's match
  select string_agg(p.proname::text, ', ' order by p.proname) into v from pg_proc p
   where p.pronamespace = 'public'::regnamespace
     and p.prosrc ~* '(insert\s+into|update|delete\s+from|truncate)\s+(only\s+)?(public\.)?crm_purchase_history\M';
  assert v = 'cat_link_purchase_history, crm_import_apply, crm_import_undo, ops_link_crm_tickets', format('the functions whose text writes the table: %s', v);
  -- every view that reads the table followed the rename
  assert (select string_agg(distinct c.relname::text, ', ' order by c.relname::text) from pg_depend d join pg_rewrite w on w.oid = d.objid
            join pg_class c on c.oid = w.ev_class
           where d.refobjid = 'public.crm_purchase_history'::regclass and d.classid = 'pg_rewrite'::regclass and c.relkind = 'v')
       = 'crm_lines_copy, crm_sale_facts', 'the views that read the table itself';

  -- ---- the rights
  assert has_table_privilege('service_role', 'public.crm_purchase_history', 'select'), 'service_role reads the purchase history';
  foreach v in array array['insert', 'update', 'delete', 'truncate', 'references', 'trigger'] loop
    assert not has_table_privilege('service_role', 'public.crm_purchase_history', v), format('service_role holds %s on the purchase history', v);
  end loop;
  assert not has_any_column_privilege('service_role', 'public.crm_purchase_history', 'insert, update'), 'no column is writable for service_role either';
  foreach v in array array['anon', 'authenticated'] loop
    assert not has_table_privilege(v, 'public.crm_purchase_history', 'select, insert, update, delete, truncate, references, trigger')
       and not has_any_column_privilege(v, 'public.crm_purchase_history', 'select, insert, update'), format('%s holds a right on the purchase history', v);
  end loop;
  assert (select count(*) from lock_open_objects()) = 0, 'nothing open to the outside roles';

  -- ---- fixtures: a seller, three clients, a design with three pieces
  insert into ops_stores(store_id, code, name)
  select 1, 'POS-STORE', 'POS store' where not exists (select 1 from ops_stores where store_id = 1);
  insert into board_users(name, signin_hash, active, sells, crm_rep_label) values ('ZZP H Source', 'zzp-hash-ops-t5-1', true, true, 'Zz H Rep');
  insert into board_users(name, signin_hash, active, can_manage_stock, can_edit_stock) values ('ZZP H Editor', 'zzp-hash-ops-t5-2', true, true, true);
  insert into crm_sales_reps(source_name, label) values ('ZZP H Source', 'Zz H Rep');
  insert into crm_clients(client_id, record_type, name_colibri, name_confirmed) values
    ('ZZH-A', 'client', 'Zz Ha', 'Zz Ha'), ('ZZH-B', 'client', 'Zz Hb', 'Zz Hb'), ('ZZH-C', 'client', 'Zz Hc', 'Zz Hc');
  -- a sale of before the freeze: its ticket, and the line the till wrote beside it then (under the ticket line's number)
  insert into ops_tickets(store_id, source, ticket_no, sold_at, seller, client_id, status, walk_in)
    values (1, 'delardi', 'ZZH-OLD', date '2034-07-01', 'ZZP H Source', 'ZZH-A', 'posted', false) returning ticket_id into v_old;
  insert into ops_ticket_lines(ticket_id, line_no, kind, qty, article, item_name, price_current, net, brand_raw)
    values (v_old, 1, 'sale', 1, 'ZZH-ART-OLD', 'Zz H old sale', 700000, 700000, 'Zz H Brand') returning line_id, purchase_no into v_old_line, v_old_no;
  -- a Colibri ticket of client C whose line has no line of history
  insert into ops_tickets(store_id, source, ticket_no, sold_at, seller, client_id, status, walk_in)
    values (1, 'colibri', 'ZZH-K1', date '2034-07-02', 'ZZP H Source', 'ZZH-C', 'posted', false) returning ticket_id into v_col;
  insert into ops_ticket_lines(ticket_id, line_no, kind, qty, article, item_name, price_current, net, brand_raw)
    values (v_col, 1, 'sale', 1, 'ZZH-ART-K', 'Zz H colibri', 123000, 123000, 'Zz H Brand') returning line_id into v_col_line;
  -- the purchase history: frozen, so these invented rows go in with its triggers off, and on again at once
  perform pg_temp.zz_history_open();
  insert into crm_purchase_history(id, client_id, sold_at, brand, category, item, qty, gross_uzs, discount_pct, net_uzs, advisor, article, ticket_line_id)
    values (v_old_no, 'ZZH-A', date '2034-07-01', 'Zz H Brand', 'jewellery', 'Zz H old wording', 1, 700000, 0, 700000, 'ZZP H Source', 'ZZH-ART-OLD', v_old_line);
  insert into crm_purchase_history(client_id, sold_at, brand, category, item, qty, gross_uzs, net_uzs, advisor, article)
    values ('ZZH-A', date '2022-03-01', 'Zz H Old', 'Ring', 'Zz H history A', 1, 500000, 500000, 'Zz H Oldseller', 'ZZH-HIST-1') returning id into v_h_a;
  insert into crm_purchase_history(client_id, sold_at, brand, category, item, qty, gross_uzs, net_uzs, advisor)
    values ('ZZH-B', date '2022-04-01', 'Zz H Old', 'Ring', 'Zz H history B', 1, 300000, 300000, 'Zz H Oldseller') returning id into v_h_b;
  perform pg_temp.zz_history_close();
  assert (select count(*) from pg_trigger t where t.tgrelid = 'public.crm_purchase_history'::regclass and not t.tgisinternal and t.tgenabled = 'A') = 2,
         'fixture: the freeze is on again';
  perform crm_recompute_purchases(array['ZZH-A', 'ZZH-B', 'ZZH-C']);
  -- from here on not one byte of the purchase history may change, except its two Catalogue link columns when a
  -- Catalogue load brings a design a line's article names (v_fsum: every other column; v_sum: the whole row)
  v_sum := pg_temp.zz_history_sum();
  v_fsum := pg_temp.zz_history_frozen_sum();
  assert pg_temp.zz_items('ZZH-A') = 'Zz H history A:history:500000, Zz H old wording:ticket:700000',
         format('fixture: A reads its history and its old sale (Colibri''s wording kept): %s', pg_temp.zz_items('ZZH-A'));
  assert pg_temp.zz_stored('ZZH-A') = '1200000|2|2|2022-03-01|2034-07-01|2' and pg_temp.zz_stored('ZZH-A') = pg_temp.zz_counted('ZZH-A'),
         format('fixture: A''s figures: %s', pg_temp.zz_stored('ZZH-A'));

  -- ---- a Catalogue load: the pieces the till will sell. No line of history names this design: nothing changes.
  pl := jsonb_build_object('built', 'ops t5',
    'models', jsonb_build_array(jsonb_build_object('model_id', 'ZZH-M', 'article', 'ZZH-ART', 'brand', 'Zz H Brand',
                'brand_raw', jsonb_build_array('Zz H Brand'), 'category', 'jewellery', 'retail_category', 'Jewellery',
                'collection', 'Zz Collection', 'model_name', 'Zz H ring', 'in_stock', true, 'qty_stock', 3,
                'arrival_years', '[]'::jsonb, 'variant_count', 1, 'completeness', 0, 'missing_crucial', '[]'::jsonb,
                'has_unconfirmed', false, 'metal_keys', '["gold_white"]'::jsonb, 'stone_keys', '["diamond"]'::jsonb,
                'size_keys', '[]'::jsonb, 'qty_transit', 0)),
    'variants', jsonb_build_array(jsonb_build_object('variant_id', 'ZZH-M-V1', 'model_id', 'ZZH-M', 'colour_code', 'WG',
                'in_stock', true, 'qty_stock', 3, 'qty_in', 3, 'qty_sold', 0, 'arrival_years', '[]'::jsonb,
                'found_online', false, 'sources', '[]'::jsonb, 'sort_order', 1, 'qty_transit', 0)),
    'pieces', jsonb_build_array(
      jsonb_build_object('serial', 'ZZ.78.00001', 'variant_id', 'ZZH-M-V1', 'size', '16', 'price_uzs', 1000000),
      jsonb_build_object('serial', 'ZZ.78.00002', 'variant_id', 'ZZH-M-V1', 'size', '17', 'price_uzs', 2000000),
      jsonb_build_object('serial', 'ZZ.78.00003', 'variant_id', 'ZZH-M-V1', 'size', '18', 'price_uzs', 3000000)),
    'attributes', '[]'::jsonb, 'links', '[]'::jsonb, 'expected', '[]'::jsonb);
  r := cat_load(pl, 'ops t5');
  select piece_id into p1 from ops_pieces where serial = 'ZZ.78.00001';
  select piece_id into p2 from ops_pieces where serial = 'ZZ.78.00002';
  select piece_id into p3 from ops_pieces where serial = 'ZZ.78.00003';
  assert p1 is not null and p2 is not null and p3 is not null, 'fixture pieces loaded';
  assert pg_temp.zz_history_sum() = v_sum, 'a Catalogue load that brings no design a line names leaves the purchase history as it was';
  -- a photo added, made the main one and removed again: the same
  res := cat_photo_add(p1, '{"path_full":"zz/h/p1-1200.webp","path_thumb":"zz/h/p1-400.webp","source_file":"zz-h-p1"}', 'ZZP H Editor');
  res := cat_photo_main(p1, (select id from cat_photos where source_file = 'zz-h-p1'), 'ZZP H Editor');
  res := cat_photo_remove(p1, (select id from cat_photos where source_file = 'zz-h-p1'), 'ZZP H Editor');
  assert pg_temp.zz_history_sum() = v_sum, 'the photo functions leave the purchase history as it was';

  -- ---- the Catalogue link follows the Catalogue. Two lines name an article no design has yet: a line of history
  -- with no ticket (ZZH-HIST-1) and the old sale's line, whose ticket line names no design (ZZH-ART-OLD).
  assert (select cat_model_id is null and cat_variant_id is null from crm_lines_next where id = v_h_a)
     and (select cat_model_id is null and cat_variant_id is null from crm_lines_next where ticket_line_id = v_old_line),
         'before the load: neither line reads with a design';
  -- (a) a load, as the service runs it, that adds the design ZZH-N with these two colours: both lines gain the link
  pl2 := pl || jsonb_build_object(
    'models', pl->'models' || jsonb_build_array(jsonb_build_object('model_id', 'ZZH-N', 'article', 'ZZH-N', 'brand', 'Zz H Brand',
                'brand_raw', jsonb_build_array('Zz H Brand'), 'category', 'jewellery', 'retail_category', 'Jewellery',
                'collection', 'Zz Collection', 'model_name', 'Zz H later ring', 'in_stock', false, 'qty_stock', 0,
                'arrival_years', '[]'::jsonb, 'variant_count', 2, 'completeness', 0, 'missing_crucial', '[]'::jsonb,
                'has_unconfirmed', false, 'metal_keys', '[]'::jsonb, 'stone_keys', '[]'::jsonb, 'size_keys', '[]'::jsonb, 'qty_transit', 0)),
    'variants', pl->'variants' || jsonb_build_array(
      jsonb_build_object('variant_id', 'ZZH-HIST-1', 'model_id', 'ZZH-N', 'colour_code', 'WG', 'in_stock', false, 'qty_stock', 0, 'qty_in', 0,
                'qty_sold', 0, 'arrival_years', '[]'::jsonb, 'found_online', false, 'sources', '[]'::jsonb, 'sort_order', 1, 'qty_transit', 0),
      jsonb_build_object('variant_id', 'ZZH-ART-OLD', 'model_id', 'ZZH-N', 'colour_code', 'YG', 'in_stock', false, 'qty_stock', 0, 'qty_in', 0,
                'qty_sold', 0, 'arrival_years', '[]'::jsonb, 'found_online', false, 'sources', '[]'::jsonb, 'sort_order', 2, 'qty_transit', 0)));
  for v in select c.relname from pg_class c where c.relnamespace = pg_my_temp_schema() and c.relkind = 'r' loop execute format('drop table %I', v); end loop;   -- (a load's temp tables last until the commit)
  set local role service_role;
  r := cat_load(pl2, 'ops t5');
  reset role;
  assert (select cat_model_id = 'ZZH-N' and cat_variant_id = 'ZZH-HIST-1' and cat_name_en is not null from crm_lines_next where id = v_h_a),
         format('(a) the line of history gains its design, colour and name: %s', (select to_jsonb(n) from crm_lines_next n where n.id = v_h_a));
  assert (select cat_model_id = 'ZZH-N' and cat_variant_id = 'ZZH-ART-OLD' and item = 'Zz H old wording' from crm_lines_next where ticket_line_id = v_old_line),
         format('(a) the old sale''s line gains its design and colour: %s', (select to_jsonb(n) from crm_lines_next n where n.ticket_line_id = v_old_line));
  assert (select cat_model_id = 'ZZH-N' and cat_variant_id = 'ZZH-HIST-1' from crm_purchase_history where id = v_h_a)
     and (select cat_model_id = 'ZZH-N' and cat_variant_id = 'ZZH-ART-OLD' from crm_purchase_history where id = v_old_no)
     and (select cat_model_id is null and cat_variant_id is null from crm_purchase_history where id = v_h_b),
         '(a) the two link columns are stored; a line with no article stays unmatched';
  -- (b) and nothing else: every other column of every row byte for byte, the three stored display columns included
  assert pg_temp.zz_history_frozen_sum() = v_fsum, '(b) the load changed no other column of the purchase history';
  assert pg_temp.zz_history_sum() <> v_sum, '(b) (the whole-row fingerprint does see the two link columns)';
  assert (select cat_name_ru is null and cat_name_en is null and cat_thumb_url is null from crm_purchase_history where id = v_h_a),
         '(b) the stored names and picture are not refreshed: the reading works them out';
  -- the same load again: nothing differs, nothing is written
  v_sum := pg_temp.zz_history_sum();
  for v in select c.relname from pg_class c where c.relnamespace = pg_my_temp_schema() and c.relkind = 'r' loop execute format('drop table %I', v); end loop;   -- (a load's temp tables last until the commit)
  r := cat_load(pl2, 'ops t5');
  assert pg_temp.zz_history_sum() = v_sum, 'the same load again leaves the purchase history as it was';
  -- (a) a load that moves the colour ZZH-HIST-1 under another reference (ZZH-N2): the line of history follows it,
  -- the old sale's line stays on ZZH-N
  pl3 := pl2 || jsonb_build_object(
    'models', pl2->'models' || jsonb_build_array((pl2->'models'->1) || '{"model_id":"ZZH-N2","article":"ZZH-N2","brand":"Zz H Old","brand_raw":["Zz H Old"],"variant_count":1}'::jsonb),
    'variants', jsonb_build_array(pl2->'variants'->0, (pl2->'variants'->1) || '{"model_id":"ZZH-N2"}'::jsonb, pl2->'variants'->2));
  for v in select c.relname from pg_class c where c.relnamespace = pg_my_temp_schema() and c.relkind = 'r' loop execute format('drop table %I', v); end loop;   -- (a load's temp tables last until the commit)
  r := cat_load(pl3, 'ops t5');
  assert (select cat_model_id = 'ZZH-N2' and cat_variant_id = 'ZZH-HIST-1' from crm_lines_next where id = v_h_a),
         format('(a) the line of history follows its colour to the new reference: %s', (select to_jsonb(n) from crm_lines_next n where n.id = v_h_a));
  assert (select cat_model_id = 'ZZH-N' and cat_variant_id = 'ZZH-ART-OLD' from crm_lines_next where ticket_line_id = v_old_line), '(a) the old sale''s line stays where it was';
  assert pg_temp.zz_history_frozen_sum() = v_fsum, '(b) the second load changed no other column either';
  -- (c) the two link columns are the Catalogue load's alone. service_role holds no right to write them itself;
  perform pg_temp.zz_refused(format('update crm_purchase_history set cat_model_id = %L where id = %s', 'ZZH-M', v_h_a), 'denied', 'service_role');
  perform pg_temp.zz_refused(format('update crm_purchase_history set cat_variant_id = null where id = %s', v_h_a), 'denied', 'service_role');
  perform pg_temp.zz_refused('update crm_purchase_history set cat_model_id = null, cat_variant_id = null', 'denied', 'service_role');
  -- an update that changes any other column with them is refused by the freeze, for the owner too;
  perform pg_temp.zz_refused(format('update crm_purchase_history set cat_model_id = %L, item = %L where id = %s', 'ZZH-M', 'Zz H other', v_h_a), 'frozen');
  perform pg_temp.zz_refused(format('update crm_purchase_history set cat_variant_id = null, net_uzs = net_uzs + 1 where id = %s', v_h_a), 'frozen');
  perform pg_temp.zz_refused(format('update crm_purchase_history set cat_model_id = null, cat_name_en = %L where id = %s', 'Zz H name', v_h_a), 'frozen');
  perform pg_temp.zz_refused(format('update crm_purchase_history set cat_model_id = null, article = null where id = %s', v_h_a), 'frozen');
  perform pg_temp.zz_refused(format('update crm_purchase_history set cat_model_id = null, id = id + 1000000 where id = %s', v_h_a), 'frozen');
  -- and the match writes only the rows that differ: with one link emptied by the owner (the one update the freeze
  -- lets through), it sets that one row again, as the service runs it, and then finds nothing to do
  v_sum := pg_temp.zz_history_sum();
  update crm_purchase_history set cat_model_id = null, cat_variant_id = null where id = v_h_a;
  assert pg_temp.zz_history_sum() <> v_sum and pg_temp.zz_history_frozen_sum() = v_fsum, 'the owner may change the two link columns alone';
  set local role service_role;
  n := cat_link_purchase_history();
  assert n = 1, format('the match wrote %s row(s), not the one that differed', n);
  n := cat_link_purchase_history();
  assert n = 0, format('the match run again wrote %s row(s)', n);
  reset role;
  assert pg_temp.zz_history_sum() = v_sum, 'the match put the link back, and nothing else';
  perform pg_temp.zz_refused('select cat_link_purchase_history()', 'denied', 'anon');
  perform pg_temp.zz_refused('select cat_link_purchase_history()', 'denied', 'authenticated');
  assert pg_temp.zz_items('ZZH-A') = 'Zz H history A:history:500000, Zz H old wording:ticket:700000',
         format('A''s purchase list is the same two lines: %s', pg_temp.zz_items('ZZH-A'));
  assert pg_temp.zz_stored('ZZH-A') = '1200000|2|2|2022-03-01|2034-07-01|2' and pg_temp.zz_stored('ZZH-A') = pg_temp.zz_counted('ZZH-A'),
         format('and A''s figures: %s', pg_temp.zz_stored('ZZH-A'));

  -- ---- a sale posted by the till, as the service runs it (service_role)
  perform pos_set_mode('live', 'ops t5');
  set local role service_role;
  res := pos_post_sale(jsonb_build_object('client_id', 'ZZH-A', 'walk_in', false, 'seller', 'Zz H Rep',
           'lines', jsonb_build_array(jsonb_build_object('piece_id', p1, 'price_uzs', 1000000)),
           'payments', jsonb_build_array(jsonb_build_object('method', 'card', 'card_type', 'uzcard', 'amount', 1000000))), 'ops t5');
  reset role;
  assert res->>'mode' = 'live', 'a live sale: ' || res::text;
  v_tid := (res->>'ticket_id')::uuid;
  select line_id into v_line from ops_ticket_lines where ticket_id = v_tid;
  assert pg_temp.zz_history_sum() = v_sum, 'a posted sale leaves the purchase history as it was';
  assert not exists (select 1 from crm_purchase_history t where t.ticket_line_id = v_line), 'and has no line in it';
  assert (select n.id = l.purchase_no and n.client_id = 'ZZH-A' and n.origin = 'ticket' and n.net_uzs = 1000000 and n.qty = 1 and n.item = 'Zz H ring'
             and n.article = 'ZZH-ART' and n.cat_model_id = 'ZZH-M' and n.cat_variant_id = 'ZZH-M-V1' and n.advisor = 'ZZP H Source' and n.ticket_id = v_tid
            from crm_lines_next n join ops_ticket_lines l on l.line_id = n.ticket_line_id where n.ticket_line_id = v_line),
         format('the sale reads from its ticket, under the line''s number: %s', (select to_jsonb(n) from crm_lines_next n where n.ticket_line_id = v_line));
  assert pg_temp.zz_items('ZZH-A') = 'Zz H history A:history:500000, Zz H old wording:ticket:700000, Zz H ring:ticket:1000000',
         format('A''s purchase list after the sale: %s', pg_temp.zz_items('ZZH-A'));
  assert (select lifetime_spend_uzs = 2200000 and purchase_occasions = 3 and items_bought = 3 and first_purchase_at = date '2022-03-01'
             and last_purchase_at = date '2034-07-01' from crm_clients where client_id = 'ZZH-A')
     and pg_temp.zz_stored('ZZH-A') = pg_temp.zz_counted('ZZH-A'), format('A''s stored figures hold the sale: %s', pg_temp.zz_stored('ZZH-A'));
  assert (select count(*) from crm_lines where client_id = 'ZZH-A') = 3, 'the client card''s view reads the same three lines';

  -- ---- the sale voided
  set local role service_role;
  res := pos_void_ticket(v_tid, 'Zz H wrong piece', 'ops t5');
  reset role;
  assert pg_temp.zz_history_sum() = v_sum, 'a void leaves the purchase history as it was';
  assert not exists (select 1 from crm_lines_next where ticket_line_id = v_line), 'the voided sale is out of the purchase list';
  assert pg_temp.zz_stored('ZZH-A') = '1200000|2|2|2022-03-01|2034-07-01|2' and pg_temp.zz_stored('ZZH-A') = pg_temp.zz_counted('ZZH-A'),
         format('A''s figures are back: %s', pg_temp.zz_stored('ZZH-A'));

  -- ---- a sale of before the freeze voided: its line of history stays, linked, and no longer shows
  set local role service_role;
  res := pos_void_ticket(v_old, 'Zz H old mistake', 'ops t5');
  reset role;
  assert pg_temp.zz_history_sum() = v_sum, 'a void of an old sale leaves the purchase history as it was';
  assert (select ticket_line_id from crm_purchase_history where id = v_old_no) = v_old_line, 'its line of history keeps its link';
  assert pg_temp.zz_items('ZZH-A') = 'Zz H history A:history:500000', format('the old sale no longer shows, and not as history either: %s', pg_temp.zz_items('ZZH-A'));
  assert pg_temp.zz_stored('ZZH-A') = '500000|1|1|2022-03-01|2022-03-01|1' and pg_temp.zz_stored('ZZH-A') = pg_temp.zz_counted('ZZH-A'),
         format('A''s figures without the old sale: %s', pg_temp.zz_stored('ZZH-A'));

  -- ---- a client merge, as the service runs it (crm_merge runs with the caller's rights: service_role, which cannot
  -- write the purchase history). B has a line of history and a sale; B is merged into A.
  set local role service_role;
  res := pos_post_sale(jsonb_build_object('client_id', 'ZZH-B', 'walk_in', false, 'seller', 'Zz H Rep',
           'lines', jsonb_build_array(jsonb_build_object('piece_id', p2, 'price_uzs', 2000000)),
           'payments', jsonb_build_array(jsonb_build_object('method', 'card', 'card_type', 'uzcard', 'amount', 2000000))), 'ops t5');
  reset role;
  v_tid_b := (res->>'ticket_id')::uuid;
  select purchase_no into v_no_b from ops_ticket_lines where ticket_id = v_tid_b;
  assert pg_temp.zz_stored('ZZH-B') = pg_temp.zz_counted('ZZH-B') and (select lifetime_spend_uzs = 2300000 and items_bought = 2 from crm_clients where client_id = 'ZZH-B'),
         format('B before the merge: %s', pg_temp.zz_stored('ZZH-B'));
  set local role service_role;
  perform crm_merge('ZZH-A', 'ZZH-B', 'same person', 'ZZP H Tester');
  reset role;
  assert pg_temp.zz_history_sum() = v_sum, 'a merge leaves the purchase history as it was';
  assert (select client_id from crm_purchase_history where id = v_h_b) = 'ZZH-B', 'the merged record''s line of history still names it';
  assert (select client_id from ops_tickets where ticket_id = v_tid_b) = 'ZZH-B', 'and so does its ticket';
  assert pg_temp.zz_items('ZZH-A') = 'Zz H history A:history:500000, Zz H history B:history:300000, Zz H ring:ticket:2000000',
         format('the survivor reads both records'' purchases: %s', pg_temp.zz_items('ZZH-A'));
  assert pg_temp.zz_items('ZZH-B') = '', 'nothing reads under the merged record';
  assert (select lifetime_spend_uzs = 2800000 and purchase_occasions = 3 and items_bought = 3 and first_purchase_at = date '2022-03-01'
            from crm_clients where client_id = 'ZZH-A') and pg_temp.zz_stored('ZZH-A') = pg_temp.zz_counted('ZZH-A'),
         format('the survivor''s stored figures hold both: %s', pg_temp.zz_stored('ZZH-A'));
  assert pg_temp.zz_stored('ZZH-B') = '' and pg_temp.zz_counted('ZZH-B') = '', format('the merged record''s figures are empty: %s', pg_temp.zz_stored('ZZH-B'));
  -- the merge log keeps the numbers of the purchases that changed hands: B's line of history and B's ticket line
  assert (select moved_tx from crm_merge_log where survivor_id = 'ZZH-A' and duplicate_id = 'ZZH-B')
       = (select array_agg(x order by x) from unnest(array[v_h_b, v_no_b]) x),
         format('the merge log: %s', (select moved_tx from crm_merge_log where survivor_id = 'ZZH-A' and duplicate_id = 'ZZH-B'));
  assert (select note like '% 2 purchase line(s) moved here.' from crm_events where client_id = 'ZZH-A' and action = 'merged_from'), 'the survivor''s history says how many';
  assert (select brands_bought from crm_queue where client_id = 'ZZH-A') = 2, 'the client list counts the survivor''s brands (Zz H Brand, Zz H Old)';
  -- a sale to the merged-away record's survivor after the merge, and the readers as the service reads them
  set local role service_role;
  assert (select count(*) from crm_lines where client_id = 'ZZH-A') = 3 and (select count(*) from crm_sale_facts where client_id = 'ZZH-A') = 3
     and crm_brand_canon('zz h old') = 'Zz H Old', 'service_role reads the lists and the brand helper (which reads the purchase history)';
  reset role;

  -- ---- every write to the purchase history is refused: for the owner by the freeze, for service_role for want of
  -- the right (and by the freeze, were the right ever given back)
  perform pg_temp.zz_refused($q$insert into crm_purchase_history(client_id, sold_at, item, qty, net_uzs) values ('ZZH-A', date '2034-07-05', 'Zz H no', 1, 1)$q$, 'frozen');
  perform pg_temp.zz_refused(format('update crm_purchase_history set net_uzs = net_uzs + 1 where id = %s', v_h_a), 'frozen');
  perform pg_temp.zz_refused(format('update crm_purchase_history set discount_pct = 0 where id = %s', v_h_a), 'frozen');   -- from empty to 0
  perform pg_temp.zz_refused(format('update crm_purchase_history set cat_thumb_url = %L where id = %s', 'zz/h/no.webp', v_h_a), 'frozen');
  perform pg_temp.zz_refused(format('update crm_purchase_history set item = item || %L', ' '), 'frozen');
  perform pg_temp.zz_refused(format('update crm_purchase_history set client_id = %L where id = %s', 'ZZH-C', v_h_a), 'frozen');
  perform pg_temp.zz_refused(format('update crm_purchase_history set ticket_line_id = null where id = %s', v_old_no), 'frozen');
  perform pg_temp.zz_refused(format('delete from crm_purchase_history where id = %s', v_h_a), 'frozen');
  perform pg_temp.zz_refused('truncate crm_purchase_history', 'frozen');
  perform pg_temp.zz_refused('truncate ops_ticket_lines, ops_pieces, crm_purchase_history cascade', 'frozen');
  -- no setting opens it: the ones the CRM and the people links use for their own guards change nothing here
  perform set_config('crm.system_recompute', 'on', true);
  perform pg_temp.zz_refused(format('delete from crm_purchase_history where id = %s', v_h_a), 'frozen');
  perform set_config('crm.system_recompute', 'off', true);
  perform pg_temp.zz_refused($q$insert into crm_purchase_history(client_id, sold_at, item, qty, net_uzs) values ('ZZH-A', date '2034-07-05', 'Zz H no', 1, 1)$q$, 'denied', 'service_role');
  perform pg_temp.zz_refused(format('update crm_purchase_history set net_uzs = 1 where id = %s', v_h_a), 'denied', 'service_role');
  perform pg_temp.zz_refused(format('delete from crm_purchase_history where id = %s', v_h_a), 'denied', 'service_role');
  perform pg_temp.zz_refused('truncate crm_purchase_history', 'denied', 'service_role');
  perform pg_temp.zz_refused('select 1 from crm_purchase_history', 'denied', 'anon');
  perform pg_temp.zz_refused('select 1 from crm_purchase_history', 'denied', 'authenticated');
  -- with the right given back by mistake, the freeze still refuses service_role
  grant insert, update, delete, truncate on table public.crm_purchase_history to service_role;
  perform pg_temp.zz_refused(format('delete from crm_purchase_history where id = %s', v_h_a), 'frozen', 'service_role');
  perform pg_temp.zz_refused(format('update crm_purchase_history set cat_model_id = null, client_id = %L where id = %s', 'ZZH-C', v_h_a), 'frozen', 'service_role');
  perform pg_temp.zz_refused('truncate crm_purchase_history', 'frozen', 'service_role');
  revoke insert, update, delete, truncate on table public.crm_purchase_history from service_role;
  -- (an update that sets a column to the value it has changes nothing and is not an error: the row stays byte for byte)
  update crm_purchase_history set net_uzs = net_uzs, item = item where id = v_h_a;
  assert pg_temp.zz_history_sum() = v_sum, 'an update that changes no value leaves the row as it was';
  -- a session in replica mode (session_replication_role = replica: ordinary triggers do not fire there) is refused
  -- all the same: both triggers are ENABLE ALWAYS
  set local session_replication_role = replica;
  perform pg_temp.zz_refused($q$insert into crm_purchase_history(client_id, sold_at, item, qty, net_uzs) values ('ZZH-A', date '2034-07-05', 'Zz H no', 1, 1)$q$, 'frozen');
  perform pg_temp.zz_refused(format('update crm_purchase_history set client_id = %L where id = %s', 'ZZH-C', v_h_a), 'frozen');
  perform pg_temp.zz_refused(format('delete from crm_purchase_history where id = %s', v_h_a), 'frozen');
  perform pg_temp.zz_refused('delete from crm_purchase_history', 'frozen');
  perform pg_temp.zz_refused('truncate crm_purchase_history', 'frozen');
  set local session_replication_role = origin;
  assert current_setting('session_replication_role') = 'origin', 'back in the ordinary mode';
  assert pg_temp.zz_history_sum() = v_sum, 'not one refused write changed anything';

  -- ---- a ticket line that a line of history is linked to cannot be deleted (until this step the link emptied
  -- itself, and the line would now read as a second, ticket-less sale)
  perform pg_temp.zz_refused(format('delete from ops_ticket_lines where line_id = %L', v_old_line), 'link');
  perform pg_temp.zz_refused(format('delete from ops_tickets where ticket_id = %L', v_old), 'link');
  perform pg_temp.zz_refused(format('delete from ops_ticket_lines where line_id = %L', v_old_line), 'link', 'service_role');
  assert (select ticket_line_id from crm_purchase_history where id = v_old_no) = v_old_line and pg_temp.zz_history_sum() = v_sum,
         'the line of history keeps its link';
  -- a ticket line with no line of history goes as before
  delete from ops_ticket_lines where line_id = v_col_line;
  assert not exists (select 1 from ops_ticket_lines where line_id = v_col_line), 'a ticket line nothing is linked to is deleted';
  -- the one live path that deletes ticket lines, clearing the training tickets: a training sale has no line of history
  perform pos_set_mode('training', 'ops t5');
  set local role service_role;
  res := pos_post_sale(jsonb_build_object('client_id', 'ZZH-A', 'walk_in', false, 'seller', 'Zz H Rep',
           'lines', jsonb_build_array(jsonb_build_object('piece_id', p3, 'price_uzs', 3000000)),
           'payments', jsonb_build_array(jsonb_build_object('method', 'card', 'card_type', 'uzcard', 'amount', 3000000))), 'ops t5');
  reset role;
  v_tr := (res->>'ticket_id')::uuid;
  assert res->>'mode' = 'training' and exists (select 1 from ops_ticket_lines where ticket_id = v_tr), 'a training sale: ' || res::text;
  assert pg_temp.zz_items('ZZH-A') = 'Zz H history A:history:500000, Zz H history B:history:300000, Zz H ring:ticket:2000000', 'a training sale is no purchase';
  set local role service_role;
  res := pos_clear_training('ops t5');
  reset role;
  assert (res->>'tickets')::int >= 1 and not exists (select 1 from ops_ticket_lines where ticket_id = v_tr), 'the training tickets are cleared, with their lines: ' || res::text;
  assert pg_temp.zz_history_sum() = v_sum, 'clearing the training tickets leaves the purchase history as it was';
  perform pos_set_mode('live', 'ops t5');

  -- ---- the quarantine: the Colibri-era loaders, the comparison and its view are closed to service_role, and marked
  foreach f in array array['public.crm_import_prepare(bigint)', 'public.crm_import_apply(bigint,text)', 'public.crm_import_undo(bigint,text)',
                           'public.crm_import_summary(bigint)', 'public.crm_import_detail(bigint)', 'public.crm_import_decide(bigint,text,text,text)',
                           'public.ops_load_tickets(jsonb,text)', 'public.ops_link_crm_tickets(text)',
                           'public.ops_sales_compare()', 'public.ops_sales_compare_detail()']::regprocedure[] loop
    assert not has_function_privilege('service_role', f, 'execute') and not has_function_privilege('anon', f, 'execute')
       and not has_function_privilege('authenticated', f, 'execute') and not has_function_privilege('public', f, 'execute'), format('%s is not closed', f);
    assert obj_description(f, 'pg_proc') like 'QUARANTINED by follow-up 5.5 (wave 5): %', format('%s is not marked', f);
  end loop;
  assert obj_description('public.crm_lines_copy'::regclass, 'pg_class') like 'QUARANTINED by follow-up 5.5 (wave 5): %', 'crm_lines_copy is not marked';
  perform pg_temp.zz_refused('select crm_import_prepare(1)', 'denied', 'service_role');
  perform pg_temp.zz_refused($q$select crm_import_apply(1, 'ZZP H Tester')$q$, 'denied', 'service_role');
  perform pg_temp.zz_refused($q$select crm_import_undo(1, 'ZZP H Tester')$q$, 'denied', 'service_role');
  perform pg_temp.zz_refused('select crm_import_summary(1)', 'denied', 'service_role');
  perform pg_temp.zz_refused('select crm_import_detail(1)', 'denied', 'service_role');
  perform pg_temp.zz_refused($q$select crm_import_decide(1, 'zz', 'skip', 'ZZP H Tester')$q$, 'denied', 'service_role');
  perform pg_temp.zz_refused($q$select ops_load_tickets('{"tickets": []}'::jsonb, 'ops t5')$q$, 'denied', 'service_role');
  perform pg_temp.zz_refused($q$select ops_link_crm_tickets('ops t5')$q$, 'denied', 'service_role');
  perform pg_temp.zz_refused('select ops_sales_compare()', 'denied', 'service_role');
  perform pg_temp.zz_refused('select 1 from ops_sales_compare_detail()', 'denied', 'service_role');
  perform pg_temp.zz_refused('select 1 from crm_lines_copy', 'denied', 'service_role');
  -- the owner can still run the comparison (db/checks/sales_compare.sql); it now names a new sale as a line only on a ticket
  assert ops_sales_compare() ? 'differences' and exists (select 1 from ops_sales_compare_detail() d where d.field = 'only_in_tickets' and d.id = v_no_b),
         'the owner still runs the comparison';
  -- a quarantined writer run by the owner all the same meets the freeze: the linker, with a line of history it would link
  insert into ops_tickets(store_id, source, ticket_no, sold_at, seller, client_id, status, walk_in)
    values (1, 'colibri', 'ZZH-K2', date '2034-07-10', 'ZZP H Source', 'ZZH-C', 'posted', false) returning ticket_id into v_col;
  insert into ops_ticket_lines(ticket_id, line_no, kind, qty, article, item_name, price_current, net, brand_raw)
    values (v_col, 1, 'sale', 1, 'ZZH-ART-L', 'Zz H to link', 456000, 456000, 'Zz H Brand');
  perform pg_temp.zz_history_open();
  insert into crm_purchase_history(client_id, sold_at, item, qty, net_uzs, article) values ('ZZH-C', date '2034-07-10', 'Zz H to link', 1, 456000, 'ZZH-ART-L');
  perform pg_temp.zz_history_close();
  v_sum := pg_temp.zz_history_sum();
  perform pg_temp.zz_refused($q$select ops_link_crm_tickets('ops t5')$q$, 'frozen');
  assert pg_temp.zz_history_sum() = v_sum, 'the quarantined linker changed nothing';
  perform set_config('zz.sum', v_sum, true);
  perform set_config('zz.items_a', pg_temp.zz_items('ZZH-A'), true);
  perform set_config('zz.stored_a', pg_temp.zz_stored('ZZH-A'), true);
end $$;
-- the database is still the one the repository builds
do $$ begin
  assert pg_temp.zz_drift() = current_setting('zz.drift_built'), 'part 1 changed no structure';
end $$;

-- ======================================================================================================
-- Part 2: the migration twice, the rollback file twice, the migration again
-- ======================================================================================================
:migration_body
;
:migration_body
;
do $$
begin
  assert pg_temp.zz_drift() = current_setting('zz.drift_built'),
         format(E'run twice more: the structure is the built database''s:\n%s\nand not\n%s', pg_temp.zz_drift(), current_setting('zz.drift_built'));
  assert pg_temp.zz_history_sum() = current_setting('zz.sum'), 'run twice more: every row of the purchase history as it was';
  assert pg_temp.zz_items('ZZH-A') = current_setting('zz.items_a') and pg_temp.zz_stored('ZZH-A') = current_setting('zz.stored_a'), 'run twice more: the lists and the figures';
  assert (select count(*) from lock_open_objects()) = 0, 'run twice more: nothing open';
end $$;

-- the migration refuses cleanly, changing nothing, when a table of the old name exists beside the new one
select set_config('zz.body', :'migration_body', true) as a \gset zz_
do $$
begin
  create table public.crm_transactions (id bigint);
  begin
    execute current_setting('zz.body');
    raise exception 'the migration went through';
  exception when raise_exception then
    assert sqlerrm = 'both crm_transactions and crm_purchase_history exist: nothing was changed', format('the migration said: %s', sqlerrm);
  end;
  drop table public.crm_transactions;
  assert pg_temp.zz_drift() = current_setting('zz.drift_built'), 'refused: nothing changed';
end $$;

-- ---- the rollback file (here inside the transaction, its own begin and commit left out), the later steps undone first
:lbl2_rollback
;
:scan_rollback
;
:lbl_rollback
;
:ask_rollback
;
:ast_rollback
;
:big_rollback
;
:pic_rollback
:res_rollback
;
:help_rollback
;
:state_rollback
;
:accw_rollback
;
:tsk_rollback
;
:perf_rollback
;
:fold3_rollback
;
:fold2_rollback
;
:fold_rollback
;
:refs_rollback
;
drop table public.pos_post_refs;
:names_rollback
;
:held_rollback
;
:rollback_body
;
do $$
declare p3 uuid := (select piece_id from ops_pieces where serial = 'ZZ.78.00003'); res jsonb; v_line uuid; v text;
begin
  assert pg_temp.zz_drift() = pg_temp.zz_sorted(current_setting('zz.drift_before')),
         format(E'rollback: the structure is the one of before the step:\n%s\nand not\n%s', pg_temp.zz_drift(), pg_temp.zz_sorted(current_setting('zz.drift_before')));
  assert to_regclass('public.crm_purchase_history') is null and to_regclass('public.crm_transactions') is not null, 'rollback: the old name';
  assert (select md5(coalesce(string_agg(md5(t::text), '' order by t.id), '')) from crm_transactions t) = split_part(current_setting('zz.sum'), ':', 2),
         'rollback: every row as it was';
  assert obj_description('public.crm_transactions'::regclass, 'pg_class') is null and obj_description('public.ops_load_tickets(jsonb,text)'::regprocedure, 'pg_proc') is null
     and obj_description('public.crm_lines_copy'::regclass, 'pg_class') is null, 'rollback: the step''s comments are off';
  select string_agg(p.proname::text, ', ' order by p.proname) into v from pg_proc p
   where p.pronamespace = 'public'::regnamespace and p.prosrc ~ '\mcrm_purchase_history\M';
  assert v is null, format('rollback: function texts still name the new table: %s', v);
  assert to_regprocedure('public.cat_link_purchase_history()') is null and to_regprocedure('public.crm_purchase_history_frozen()') is null
     and to_regprocedure('public.cat_link_transactions()') is not null
     and (select p.prosrc ~ '\mperform cat_link_transactions\(\)' from pg_proc p where p.oid = 'public.cat_load(jsonb,text)'::regprocedure),
         'rollback: the step''s match is dropped, the load runs the old one again';
  -- the till writes the copy again, as the service runs it, and a void deletes the line again
  set local role service_role;
  res := pos_post_sale(jsonb_build_object('client_id', 'ZZH-C', 'walk_in', false, 'seller', 'Zz H Rep',
           'lines', jsonb_build_array(jsonb_build_object('piece_id', p3, 'price_uzs', 3000000)),
           'payments', jsonb_build_array(jsonb_build_object('method', 'card', 'card_type', 'uzcard', 'amount', 3000000))), 'ops t5');
  reset role;
  select line_id into v_line from ops_ticket_lines where ticket_id = (res->>'ticket_id')::uuid;
  assert (select t.id = l.purchase_no and t.client_id = 'ZZH-C' and t.cat_model_id = 'ZZH-M' from crm_transactions t join ops_ticket_lines l on l.line_id = t.ticket_line_id
           where t.ticket_line_id = v_line), 'rollback: the till writes the line of the copy again';
  set local role service_role;
  perform pos_void_ticket((res->>'ticket_id')::uuid, 'Zz H undo', 'ops t5');
  assert ops_sales_compare() ? 'differences', 'rollback: service_role runs the comparison again';
  reset role;
  assert not exists (select 1 from crm_transactions where ticket_line_id = v_line), 'rollback: a void deletes the line of the copy again';
  assert (select count(*) from lock_open_objects()) = 0, 'rollback: nothing open';
end $$;
-- the rollback file again: nothing left to undo, no error
:rollback_body
;
do $$ begin
  assert pg_temp.zz_drift() = pg_temp.zz_sorted(current_setting('zz.drift_before')), 'rollback twice: the same structure';
end $$;

-- ---- the migration again (and the later steps after it): the built database, the rows untouched, the freeze back.
-- Bodies unchecked: an earlier step's function has today's text here, which may name a later step's tables
set local check_function_bodies = off;
:migration_body
;
:held_body
;
:names_body
;
:refs_body
;
:fold_body
;
:fold2_body
;
:fold3_body
;
:perf_body
;
:tsk_body
;
:accw_body
;
:state_body
;
:help_body
;
:res_body
:pic_body
;
:big_body
;
:ast_body
;
:ask_body
;
:lbl_body
;
:scan_body
;
:lbl2_body
;
set local check_function_bodies = on;
do $$
begin
  assert pg_temp.zz_drift() = current_setting('zz.drift_built'),
         format(E'applied again: the structure is the built database''s:\n%s\nand not\n%s', pg_temp.zz_drift(), current_setting('zz.drift_built'));
  assert pg_temp.zz_history_sum() = current_setting('zz.sum'), 'applied again: every row of the purchase history as it was';
  perform pg_temp.zz_refused('delete from crm_purchase_history', 'frozen');
  set local session_replication_role = replica;
  perform pg_temp.zz_refused('delete from crm_purchase_history', 'frozen');
  set local session_replication_role = origin;
  perform pg_temp.zz_refused('truncate crm_purchase_history', 'denied', 'service_role');
  set local role service_role;
  assert cat_link_purchase_history() = 0, 'applied again: the match runs for the service and finds nothing to do';
  reset role;
  perform pg_temp.zz_refused($q$select ops_link_crm_tickets('ops t5')$q$, 'denied', 'service_role');
  assert pg_temp.zz_items('ZZH-A') = current_setting('zz.items_a') and pg_temp.zz_stored('ZZH-A') = current_setting('zz.stored_a'), 'applied again: the lists and the figures';
  assert (select count(*) from lock_open_objects()) = 0, 'applied again: nothing open';
end $$;
\set QUIET off
select 'ops_t5 ok' as result;
rollback;

-- People, wave 5, slice 3, step 3 (20261231_acc_w5_03c_log_links.sql): a link to the person beside every "who did it"
-- name. Part 1 runs the rollback file (twice: the state before the step) and lays invented rows in it. Part 2 runs
-- the migration and checks the fill of the rows already there (a person's rows linked, the system's not, no name and
-- no date changed), the trigger on new rows and on a changed name, a link the writer sets, the piece history staying
-- append-only but for its link, a deleted person's links emptied, the ticket screen without the links, and the
-- read-only check. Part 3 runs the migration again (safe to run twice), then the rollback and the migration once more.
-- Invented fixtures only: people 'ZZP ...', tickets ZZP-T*, pieces ZZP6.*. Everything is rolled back.
\set QUIET on
\set rollback_body `sed -E '/^(begin|commit);[[:space:]]*$/d' db/rollback/acc_w5_03c_log_links_rollback.sql`
\set links_check `grep -v '^--' db/checks/people_links.sql | sed -E 's/;[[:space:]]*$//'`
\set migration_body `db/dev/make_paste.sh --body "$(ls db/migrations/20261231_acc_w5_03c_log_links.sql db/migrations/archive/20261231_acc_w5_03c_log_links.sql 2>/dev/null | head -1)" | sed -E '/^(begin|commit);[[:space:]]*$/d'`
begin;
set local client_min_messages = warning;
create function pg_temp.zz_id(p text) returns uuid language sql as $$ select id from public.board_users where name = p $$;

-- ---- Part 1: the state before the step
:rollback_body
;
:rollback_body
;
do $$
begin
  assert not exists (select 1 from information_schema.columns where table_schema = 'public'
                        and column_name in ('actor_id', 'who_id', 'author_id', 'done_by_id', 'created_by_id', 'entered_by_id', 'voided_by_id')
                        and table_name not in ('pos_post_refs', 'cat_fold_log')),   -- a later table (wave 6, slice 6.4) made with its own link: not this step's
         'rollback: the link columns are gone';
  assert to_regprocedure('public.acc_fill_actor_links()') is null, 'rollback: the trigger function is gone';
end $$;
insert into board_users(name, signin_hash) values ('ZZP Ann', 'none:zzp-ann'), ('ZZP Bob', 'none:zzp-bob');
insert into write_log(action, actor) values ('zzp-old', 'ZZP Ann'), ('zzp-old', 'system'), ('zzp-old', null), ('zzp-old', 'zzp ann');
insert into usage_logins(at, who, tool) values (now(), 'ZZP Bob', 'sales');
insert into ops_pieces(store_id, brand, serial, state) values (1, 'ZZP', 'ZZP6.1', 'in_stock');
insert into ops_piece_events(piece_id, to_state, reason, actor)
  select piece_id, 'in_stock', 'arrived', 'ZZP Ann' from ops_pieces where serial = 'ZZP6.1';
insert into ops_tickets(store_id, source, ticket_no, sold_at, status, walk_in, entered_by, voided_by)
  values (1, 'delardi', 'ZZP-T61', date '2035-11-01', 'posted', true, 'ZZP Ann', null);
select set_config('zz.rows_old', (select md5(string_agg(to_jsonb(w)::text, ',' order by w.id)) from write_log w where action = 'zzp-old'), true);
select set_config('zz.ticket_old', (select to_jsonb(t)::text from ops_tickets t where ticket_no = 'ZZP-T61'), true);

-- ---- Part 2: the step
:migration_body
;
-- the read-only check itself (db/checks/people_links.sql), on the filled rows and with one link emptied by hand
select set_config('zz.unlinked_0', (select x.logs_unlinked::text from (
:links_check
) x), true);
update write_log set actor_id = null where action = 'zzp-old' and actor = 'ZZP Ann';
select set_config('zz.unlinked_1', (select x.logs_unlinked::text from (
:links_check
) x), true);
update write_log set actor_id = pg_temp.zz_id('ZZP Ann') where action = 'zzp-old' and actor = 'ZZP Ann';
do $$
declare v_piece uuid := (select piece_id from ops_pieces where serial = 'ZZP6.1'); v_ev bigint; v_t uuid; j jsonb; v_task uuid; v_item bigint;
begin
  -- the rows already there
  assert (select actor_id from write_log where action = 'zzp-old' and actor = 'ZZP Ann') = pg_temp.zz_id('ZZP Ann'), 'old row of a person: linked';
  assert (select count(*) from write_log where action = 'zzp-old' and actor_id is not null) = 1, 'old rows of the system, of nobody and of another spelling: no link';
  assert (select md5(string_agg((to_jsonb(w) - 'actor_id')::text, ',' order by w.id)) from write_log w where action = 'zzp-old') = current_setting('zz.rows_old'),
         'old rows: nothing but the link changed';
  assert (select who_id from usage_logins where who = 'ZZP Bob') = pg_temp.zz_id('ZZP Bob'), 'old sign-in: linked';
  assert (select actor_id from ops_piece_events where piece_id = v_piece) = pg_temp.zz_id('ZZP Ann'), 'old piece event: linked, the guard let the link through';
  assert (select (to_jsonb(t) - 'entered_by_id' - 'voided_by_id')::text from ops_tickets t where ticket_no = 'ZZP-T61') = current_setting('zz.ticket_old'),
         'ticket: nothing but the links changed (no "last changed" date moved)';
  assert (select entered_by_id from ops_tickets where ticket_no = 'ZZP-T61') = pg_temp.zz_id('ZZP Ann'), 'ticket: who entered it is linked';

  -- new rows
  insert into write_log(action, actor) values ('zzp-new', 'ZZP Bob'), ('zzp-new', 'system'), ('zzp-new', null);
  assert (select actor_id from write_log where action = 'zzp-new' and actor = 'ZZP Bob') = pg_temp.zz_id('ZZP Bob'), 'new row of a person: linked';
  assert (select count(*) from write_log where action = 'zzp-new' and actor_id is null) = 2, 'new rows of the system and of nobody: written, no link';
  insert into write_log(action, actor, actor_id) values ('zzp-set', 'ZZP helper', pg_temp.zz_id('ZZP Ann'));
  assert (select actor_id from write_log where action = 'zzp-set') = pg_temp.zz_id('ZZP Ann'), 'a link the writer sets is kept';
  assert (select actor from write_log where action = 'zzp-set') = 'ZZP helper', 'and the name stays as written';

  -- a name that changes: the void stamp of a ticket, a checklist line ticked and unticked
  update ops_tickets set voided_by = 'ZZP Bob' where ticket_no = 'ZZP-T61';
  assert (select voided_by_id from ops_tickets where ticket_no = 'ZZP-T61') = pg_temp.zz_id('ZZP Bob'), 'voided by: linked when the name is written';
  assert (select entered_by_id from ops_tickets where ticket_no = 'ZZP-T61') = pg_temp.zz_id('ZZP Ann'), 'entered by: untouched by it';
  insert into tsk_tasks(scope_id, title, created_by) values ((select min(scope_id) from tsk_scopes), 'Zz task 6', 'ZZP Ann') returning task_id into v_task;
  assert (select created_by_id from tsk_tasks where task_id = v_task) = pg_temp.zz_id('ZZP Ann'), 'task: who made it is linked';
  assert (select owner_id from tsk_tasks where task_id = v_task) is null, 'task: the owner link is the other trigger''s, untouched';
  insert into tsk_checklist(task_id, body) values (v_task, 'Zz line') returning item_id into v_item;
  update tsk_checklist set done = true, done_by = 'ZZP Bob' where item_id = v_item;
  assert (select done_by_id from tsk_checklist where item_id = v_item) = pg_temp.zz_id('ZZP Bob'), 'checklist: ticked by, linked';
  update tsk_checklist set done = false, done_by = null where item_id = v_item;
  assert (select done_by_id from tsk_checklist where item_id = v_item) is null, 'checklist: unticked, the link goes with the name';

  -- the piece history stays append-only
  select event_id into v_ev from ops_piece_events where piece_id = v_piece;
  begin
    update ops_piece_events set reason = 'sold' where event_id = v_ev;
    assert false, 'piece history: a change of another column must be refused';
  exception when raise_exception then null;
  end;
  begin
    update ops_piece_events set reason = 'sold', actor_id = null where event_id = v_ev;
    assert false, 'piece history: a change of another column with the link must be refused';
  exception when raise_exception then null;
  end;
  begin
    update ops_piece_events set actor_id = pg_temp.zz_id('ZZP Bob') where event_id = v_ev;
    assert false, 'piece history: a link is never moved to another person';
  exception when raise_exception then null;
  end;
  begin
    delete from ops_piece_events where event_id = v_ev;
    assert false, 'piece history: a delete must be refused';
  exception when raise_exception then null;
  end;

  -- the ticket screen is not sent the links
  select ticket_id into v_t from ops_tickets where ticket_no = 'ZZP-T61';
  j := pos_ticket_detail(v_t) -> 'ticket';
  assert j ? 'entered_by' and j ? 'voided_by', 'ticket screen: the names are sent as before';
  assert not (j ? 'entered_by_id') and not (j ? 'voided_by_id') and not (j ? 'seller_id'), 'ticket screen: no link is sent';

  -- the read-only check
  assert current_setting('zz.unlinked_0') = '0', 'db/checks/people_links.sql: no row of a person without a link';
  assert current_setting('zz.unlinked_1') = '1', 'db/checks/people_links.sql: counts a row of a person whose link is empty';

  -- a deleted person: the links are emptied, the names stay, the piece history lets it through
  delete from tsk_checklist where item_id = v_item; delete from tsk_tasks where task_id = v_task;
  delete from board_users where name = 'ZZP Ann';
  assert (select actor_id from ops_piece_events where event_id = v_ev) is null, 'deleted person: the piece event''s link is emptied';
  assert (select actor from ops_piece_events where event_id = v_ev) = 'ZZP Ann', 'deleted person: the name stays';
  assert (select count(*) from write_log where actor = 'ZZP Ann' and actor_id is not null) = 0, 'deleted person: the log links are emptied';
  assert (select entered_by from ops_tickets where ticket_no = 'ZZP-T61') = 'ZZP Ann'
     and (select entered_by_id from ops_tickets where ticket_no = 'ZZP-T61') is null, 'deleted person: the ticket keeps the name';
end $$;
select set_config('zz.objects', (select md5(string_agg(x, ',' order by x)) from (
  select c.relname || '.' || t.tgname || ':' || pg_get_triggerdef(t.oid) x from pg_trigger t join pg_class c on c.oid = t.tgrelid
   where not t.tgisinternal and c.relnamespace = 'public'::regnamespace
  union all select table_name || '.' || column_name || ':' || data_type from information_schema.columns where table_schema = 'public'
  union all select conrelid::regclass::text || '.' || conname || ':' || pg_get_constraintdef(oid) from pg_constraint where connamespace = 'public'::regnamespace
  union all select indexname || ':' || indexdef from pg_indexes where schemaname = 'public') z), true);

-- ---- Part 3: again, and undone and done once more
:migration_body
;
do $$
begin
  assert (select md5(string_agg(x, ',' order by x)) from (
    select c.relname || '.' || t.tgname || ':' || pg_get_triggerdef(t.oid) x from pg_trigger t join pg_class c on c.oid = t.tgrelid
     where not t.tgisinternal and c.relnamespace = 'public'::regnamespace
    union all select table_name || '.' || column_name || ':' || data_type from information_schema.columns where table_schema = 'public'
    union all select conrelid::regclass::text || '.' || conname || ':' || pg_get_constraintdef(oid) from pg_constraint where connamespace = 'public'::regnamespace
    union all select indexname || ':' || indexdef from pg_indexes where schemaname = 'public') z) = current_setting('zz.objects'),
    'run again: the same triggers, columns, references and indexes';
  assert (select count(*) from pg_trigger where not tgisinternal and tgfoid = 'public.acc_fill_actor_links()'::regprocedure) = 19, 'run again: nineteen triggers';
  assert (select actor from write_log where action = 'zzp-set') = 'ZZP helper', 'run again: no name changed';
end $$;
:rollback_body
;
do $$
begin
  assert to_regprocedure('public.acc_fill_actor_links()') is null, 'undone: the trigger function is gone';
  begin
    update ops_piece_events set reason = reason where piece_id = (select piece_id from ops_pieces where serial = 'ZZP6.1');
    assert false, 'undone: the piece history refuses every update again';
  exception when raise_exception then null;
  end;
end $$;
:migration_body
;
do $$
begin
  assert (select who_id from usage_logins where who = 'ZZP Bob') = pg_temp.zz_id('ZZP Bob'), 'done once more: linked again';
end $$;
\set QUIET off
select 'acc_t6 ok' as result;
rollback;

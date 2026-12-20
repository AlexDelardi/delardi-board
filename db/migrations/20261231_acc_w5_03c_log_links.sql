-- People, wave 5, slice 3, step 3 (5.3c): a link to the person beside every "who did it" name.
-- Like every migration here, this file has no "begin" and "commit" of its own (db/dev/make_paste.sh makes the paste).
set local lock_timeout = '5s';
-- Every table the step changes is locked up front, the till's first, and the people list too (each new reference
-- to it needs that lock). A writer that holds one of them and waits for another can make this step give up after the
-- lock timeout or as a deadlock: it then changes nothing, and is simply run again.
lock table public.pos_drafts, public.ops_tickets in access exclusive mode;
lock table public.board_users in share row exclusive mode;
lock table public.crm_events, public.crm_contacts, public.crm_export_log, public.crm_merge_log, public.ops_piece_events,
  public.ops_piece_changes, public.ops_link_runs, public.stk_train_events, public.write_log, public.usage_logins,
  public.acc_log, public.tsk_tasks, public.tsk_log, public.tsk_comments, public.tsk_checklist, public.perf_input_log,
  public.pos_settings_log in access exclusive mode;

-- What changes for people: nothing they can see, and no service is deployed. Plan approved 20 Dec 2026.
-- 1. Twenty link columns, each beside its name (the list is in the block below): the logs (who did it), and the stamps
--    of who entered or voided a ticket, who made a task or a suspended sale, who wrote a task comment and who ticked a
--    checklist line. Each refers to the person (board_users.id) and is emptied if that person is ever deleted (people
--    are switched off, not deleted). An index on each link, over the rows that have one.
-- 2. A trigger on each table fills the link of every row written afterwards from the name
--    (db/functions/acc_fill_actor_links.sql): the person whose name is exactly the name written. Every writer keeps
--    working as it is, and no name is ever changed.
-- 3. The rows already there are linked once, where the name is exactly one person's name. A row written by the system,
--    by an import or by a helper (a name that is no person's) stays without a link. No name and no date is changed.
-- 4. The history of a piece (ops_piece_events) stays append-only: its guard now lets through an update that changes
--    the link alone (db/functions/ops_piece_events_immutable.sql), which the fill and the emptied link need.
-- 5. The new links stay out of what the screens are sent: the till's ticket screen (db/functions/pos_ticket_detail.sql)
--    and the CRM client card's history (crm/src/api/index.ts v17, which reads every column of crm_events and must be
--    DEPLOYED BEFORE this step). Every other reader names its columns.
-- Not in this step: the "last changed by" stamps on records (reviewed in 5.4), the Board's retired tables, the import
-- staging tables, and the task helper (free text).
-- Safe to run twice. Undo: db/rollback/acc_w5_03c_log_links_rollback.sql. Read-only check at any later time:
-- db/checks/people_links.sql (logs_unlinked).

-- include: db/functions/acc_fill_actor_links.sql
-- include: db/functions/ops_piece_events_immutable.sql
-- include: db/functions/pos_ticket_detail.sql

do $$
declare
  r record;
  v_trg text;
  v_args text;
  v_cols text;
begin
  for r in
    select x.tbl, array_agg(x.name_col order by x.ord) as names, array_agg(x.link_col order by x.ord) as links
      from (values
        (1,  'crm_events',       'actor',      'actor_id'),
        (2,  'crm_contacts',     'created_by', 'created_by_id'),
        (3,  'crm_export_log',   'actor',      'actor_id'),
        (4,  'crm_merge_log',    'actor',      'actor_id'),
        (5,  'ops_piece_events', 'actor',      'actor_id'),
        (6,  'ops_piece_changes','actor',      'actor_id'),
        (7,  'ops_link_runs',    'actor',      'actor_id'),
        (8,  'stk_train_events', 'actor',      'actor_id'),
        (9,  'write_log',        'actor',      'actor_id'),
        (10, 'usage_logins',     'who',        'who_id'),
        (11, 'acc_log',          'actor',      'actor_id'),
        (12, 'tsk_tasks',        'created_by', 'created_by_id'),
        (13, 'tsk_log',          'actor',      'actor_id'),
        (14, 'tsk_comments',     'author',     'author_id'),
        (15, 'tsk_checklist',    'done_by',    'done_by_id'),
        (16, 'perf_input_log',   'actor',      'actor_id'),
        (17, 'pos_settings_log', 'actor',      'actor_id'),
        (18, 'pos_drafts',       'created_by', 'created_by_id'),
        (19, 'ops_tickets',      'entered_by', 'entered_by_id'),
        (20, 'ops_tickets',      'voided_by',  'voided_by_id')) as x(ord, tbl, name_col, link_col)
     group by x.tbl order by min(x.ord)
  loop
    v_trg := r.tbl || '_actor_links';
    v_args := ''; v_cols := '';
    for i in 1 .. array_length(r.names, 1) loop
      execute format('alter table public.%I add column if not exists %I uuid', r.tbl, r.links[i]);
      if not exists (select 1 from pg_constraint c where c.conrelid = ('public.' || r.tbl)::regclass
                        and c.conname = r.tbl || '_' || r.links[i] || '_fkey') then
        execute format('alter table public.%I add constraint %I foreign key (%I) references public.board_users(id) on delete set null',
                       r.tbl, r.tbl || '_' || r.links[i] || '_fkey', r.links[i]);
      end if;
      v_args := v_args || case when i > 1 then ', ' else '' end || quote_literal(r.names[i]) || ', ' || quote_literal(r.links[i]);
      v_cols := v_cols || case when i > 1 then ', ' else '' end || quote_ident(r.names[i]);
    end loop;
    execute format('drop trigger if exists %I on public.%I', v_trg, r.tbl);
    execute format('create trigger %I before insert or update of %s on public.%I for each row execute function public.acc_fill_actor_links(%s)',
                   v_trg, v_cols, r.tbl, v_args);
    -- the rows already there: linked where the name is exactly a person's name. The trigger above does not fire (the
    -- name is not written), and no other column is.
    for i in 1 .. array_length(r.names, 1) loop
      execute format('update public.%I t set %I = u.id from public.board_users u where t.%I is null and u.name = t.%I',
                     r.tbl, r.links[i], r.links[i], r.names[i]);
      execute format('create index if not exists %I on public.%I (%I) where %I is not null',
                     r.tbl || '_' || r.links[i] || '_idx', r.tbl, r.links[i], r.links[i]);
    end loop;
  end loop;
end $$;

-- ---------------------------------------------------------------------------------------------------------------
-- End checks: the step stops, changing nothing, when one fails.
do $$
declare
  r record; n bigint; v_total integer := 0;
begin
  for r in
    select c.relname::text as tbl, t.tgname::text as trg, t.tgnargs, t.tgargs
      from pg_trigger t join pg_class c on c.oid = t.tgrelid
     where not t.tgisinternal and t.tgfoid = 'public.acc_fill_actor_links()'::regprocedure
  loop
    v_total := v_total + r.tgnargs / 2;
    for i in 0 .. r.tgnargs / 2 - 1 loop
      -- every pair: no row whose name is exactly a person's name is left without a link
      execute format('select count(*) from public.%I t join public.board_users u on u.name = t.%I where t.%I is null',
                     r.tbl, split_part(encode(r.tgargs, 'escape'), '\000', 2 * i + 1), split_part(encode(r.tgargs, 'escape'), '\000', 2 * i + 2))
         into n;
      if n > 0 then raise exception '%: % row(s) written by a person have no link', r.tbl, n; end if;
    end loop;
  end loop;
  if v_total <> 20 then raise exception 'the "who did it" links: % of 20 are kept by a trigger', v_total; end if;
  if has_function_privilege('anon', 'public.acc_fill_actor_links()', 'execute')
     or has_function_privilege('authenticated', 'public.acc_fill_actor_links()', 'execute')
     or has_function_privilege('public', 'public.acc_fill_actor_links()', 'execute') then
    raise exception 'acc_fill_actor_links: open to the outside roles';
  end if;
  select count(*) into n from public.lock_open_objects() o where o.kind <> 'default';   -- the platform's own default rights are not ours
  if n > 0 then raise exception '% object(s) open to the outside roles', n; end if;
end $$;

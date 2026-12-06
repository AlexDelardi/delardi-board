-- Performance: changing targets (perf_save_month) and marking tickets (perf_mark_ticket) need the Edit Performance
-- right in the database too, not only in the service. Invented fixtures only (Zz names). Rolled back.
begin;
do $$
declare t uuid; ok boolean; e text;
begin
  insert into board_users(name, signin_hash, active, can_view_performance, can_edit_performance) values
    ('Zz Viewer', 'zz-hash-pe-1', true, true, false), ('Zz Editor', 'zz-hash-pe-2', true, true, true),
    ('Zz Nobody', 'zz-hash-pe-3', true, false, false), ('Zz Gone', 'zz-hash-pe-4', false, true, true);
  insert into ops_tickets(store_id, source, ticket_no, sold_at, status, seller) values (1, 'colibri', 'ZZ-PE1', '2031-10-10', 'posted', 'Zz Seller')
    returning ticket_id into t;

  -- view only: refused with the service's own sentence, nothing written
  begin perform perf_save_month('{"month":"2031-10-01","plan_uzs":1}', 'Zz Viewer'); e := null; exception when raise_exception then e := sqlerrm; end;
  assert e = 'This account cannot edit Performance.', 'save_month: view-only refused with the edit sentence, got ' || coalesce(e, 'no error');
  begin perform perf_mark_ticket(t, '{"basis":"trade"}', 'Zz Viewer'); e := null; exception when raise_exception then e := sqlerrm; end;
  assert e = 'This account cannot edit Performance.', 'mark_ticket: view-only refused with the edit sentence, got ' || coalesce(e, 'no error');
  assert not exists (select 1 from perf_months where month = '2031-10-01') and not exists (select 1 from perf_ticket_marks where ticket_id = t)
     and not exists (select 1 from perf_input_log where actor = 'Zz Viewer'), 'a refused call writes nothing';

  -- no view at all, or switched off: the no-access sentence as before
  for e in select unnest(array['Zz Nobody', 'Zz Gone', 'Zz Unknown']) loop
    begin perform perf_save_month('{"month":"2031-10-01","plan_uzs":1}', e); ok := false; exception when raise_exception then ok := sqlerrm = 'Your account cannot open Performance.'; end;
    assert ok, 'save_month: ' || e || ' gets the no-access sentence';
    begin perform perf_mark_ticket(t, '{"basis":"trade"}', e); ok := false; exception when raise_exception then ok := sqlerrm = 'Your account cannot open Performance.'; end;
    assert ok, 'mark_ticket: ' || e || ' gets the no-access sentence';
  end loop;

  -- edit: saves and marks, logged as before
  perform perf_save_month('{"month":"2031-10-01","plan_uzs":100,"plan_tickets":2}', 'Zz Editor');
  assert (select plan_uzs from perf_months where store_id = 1 and month = '2031-10-01') = 100, 'save_month: the editor saves';
  perform perf_mark_ticket(t, '{"basis":"trade"}', 'Zz Editor');
  assert (select basis from perf_ticket_marks where ticket_id = t) = 'trade', 'mark_ticket: the editor marks';
  assert (select count(*) from perf_input_log where actor = 'Zz Editor') = 2, 'both logged';
  -- the right taken away: refused at once
  update board_users set can_edit_performance = false where name = 'Zz Editor';
  begin perform perf_mark_ticket(t, '{"basis":"staff"}', 'Zz Editor'); e := null; exception when raise_exception then e := sqlerrm; end;
  assert e = 'This account cannot edit Performance.' and (select basis from perf_ticket_marks where ticket_id = t) = 'trade', 'edit taken away: refused, mark unchanged';

  -- same security settings as before: security definer, fixed search path, closed to the page
  assert (select bool_and(p.prosecdef) and bool_and(p.proconfig @> array['search_path=public, pg_temp']) from pg_proc p
           where p.oid in ('public.perf_save_month(jsonb,text)'::regprocedure, 'public.perf_mark_ticket(uuid,jsonb,text)'::regprocedure)), 'security definer with search_path';
  assert not has_function_privilege('anon', 'public.perf_save_month(jsonb,text)', 'execute')
     and not has_function_privilege('authenticated', 'public.perf_save_month(jsonb,text)', 'execute')
     and not has_function_privilege('anon', 'public.perf_mark_ticket(uuid,jsonb,text)', 'execute')
     and not has_function_privilege('authenticated', 'public.perf_mark_ticket(uuid,jsonb,text)', 'execute'), 'closed to the page';
end $$;
select ' ok' as result;
rollback;

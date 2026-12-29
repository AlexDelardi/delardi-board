-- Old labels still accepted, new labels stored, the log converted. Invented fixtures only. Rolled back.
begin;
do $$
declare r jsonb; p jsonb; ok boolean;
begin
  insert into board_users(name, signin_hash, active, can_view_sales, can_post_sales, can_view_stock, can_view_crm) values
    ('Zz Open', 'zz-l1', true, true, true, true, true);
  insert into board_users(name, signin_hash, active, can_manage_stock) values ('Zz Manage', 'zz-l2', true, true);

  -- hub_open: old and new label, one line under the new id
  assert hub_open('Zz Open', 'sales', '203.0.113.7'), 'old label allowed';
  assert (select count(*) from usage_logins where who = 'Zz Open' and tool = 'registry') = 1
     and (select count(*) from usage_logins where who = 'Zz Open' and tool = 'sales') = 0, 'filed under registry';
  ok := hub_open('Zz Open', 'sales');
  assert ok and (select count(*) from usage_logins where who = 'Zz Open') = 1, 'second call within the hour: no line';
  ok := hub_open('Zz Open', 'registry');
  assert ok and (select count(*) from usage_logins where who = 'Zz Open') = 1, 'new label, same visit: no line';
  update usage_logins set at = now() - interval '61 minutes' where who = 'Zz Open';
  ok := hub_open('Zz Open', 'registry');
  assert ok and (select count(*) from usage_logins where who = 'Zz Open' and tool = 'registry') = 2, 'new label after the hour: files registry';
  ok := hub_open('Zz Open', 'stock');
  assert ok and (select count(*) from usage_logins where who = 'Zz Open' and tool = 'inventory') = 1, 'stock filed as inventory';
  begin perform hub_open('Zz Open', 'nonsense'); ok := false; exception when others then ok := sqlerrm = 'That is not a tool.'; end;
  assert ok, 'unknown label raises';
  begin perform hub_open('Zz Open', null); ok := false; exception when others then ok := sqlerrm = 'That is not a tool.'; end;
  assert ok, 'null raises';
  begin perform hub_open('Zz Open', 'home'); ok := false; exception when others then ok := sqlerrm = 'That is not a tool.'; end;
  assert ok, 'home is not a tool';
  assert not hub_open('Zz Open', 'access') and not hub_open('Zz Manage', 'stock') and not hub_open('Nobody', 'registry'), 'no right: false';
  assert (select count(*) from usage_logins where who in ('Zz Manage', 'Nobody') or (who = 'Zz Open' and tool = 'access')) = 0, 'and nothing written';

  -- ses_check keeps the new id
  insert into editor_sessions(token, display_name, expires_at, shared, last_seen_at) values
    ('zz-lab-one-00000000000001', 'Zz Open', now() + interval '5 hours', true, now()),
    ('zz-lab-two-00000000000002', 'Zz Open', now() + interval '5 hours', true, now());
  perform ses_check('zz-lab-one-00000000000001', 'stock');
  assert (select last_tool from editor_sessions where token = 'zz-lab-one-00000000000001') = 'inventory', 'stock stored as inventory';
  perform ses_check('zz-lab-one-00000000000001', 'perf');
  assert (select last_tool from editor_sessions where token = 'zz-lab-one-00000000000001') = 'performance', 'perf stored as performance';
  perform ses_check('zz-lab-two-00000000000002', 'home');
  assert (select last_tool from editor_sessions where token = 'zz-lab-two-00000000000002') = 'home', 'home stays home';

  -- a session issued by a tool is logged under the new id
  delete from usage_logins;
  insert into editor_sessions(token, display_name, expires_at, can_use_perf) values ('zz-lab-perf-0000000000003', 'Zz Open', now() + interval '8 hours', true);
  insert into editor_sessions(token, display_name, expires_at, can_use_stock) values ('zz-lab-stk-00000000000004', 'Zz Open', now() + interval '8 hours', true);
  insert into editor_sessions(token, display_name, expires_at, can_use_sales) values ('zz-lab-sal-00000000000005', 'Zz Open', now() + interval '8 hours', true);
  assert (select count(*) from usage_logins where who = 'Zz Open' and tool in ('performance', 'inventory', 'registry')) = 3, 'tool sessions logged under new ids';
  assert not exists (select 1 from usage_logins where tool in ('sales', 'stock', 'perf')), 'no old label written';

  -- the conversion statement, run again over old rows
  delete from usage_logins;
  insert into usage_logins(at, who, tool) values (now() - interval '3 days', 'Zz Log', 'sales'), (now() - interval '3 days', 'Zz Log', 'stock'),
    (now() - interval '3 days', 'Zz Log', 'perf'), (now() - interval '3 days', 'Zz Log', 'board');
  update editor_sessions set last_tool = 'stock' where token = 'zz-lab-two-00000000000002';
  update public.usage_logins u set tool = t.id from public.app_tools t where u.tool = any (t.aliases);
  update public.editor_sessions s set last_tool = t.id from public.app_tools t where s.last_tool = any (t.aliases);
  assert (select array_agg(tool order by id) from usage_logins where who = 'Zz Log') = array['registry', 'inventory', 'performance', 'board'], 'log converted, board left';
  assert (select last_tool from editor_sessions where token = 'zz-lab-two-00000000000002') = 'inventory', 'session label converted';

  -- the usage report
  r := usage_report(30);
  assert r->'tools' = '["registry","inventory","crm","catalogue","tasks","performance","labels","access"]'::jsonb, 'tools: ' || (r->'tools')::text;
  select x into p from jsonb_array_elements(r->'people') x where x->>'name' = 'Zz Open';
  assert (p->'tools'->'registry'->>'allowed')::boolean and (p->'tools'->'inventory'->>'allowed')::boolean and not (p->'tools'->'access'->>'allowed')::boolean, 'allowed from hub_tools';
  select x into p from jsonb_array_elements(r->'people') x where x->>'name' = 'Zz Manage';
  assert not (p->'tools'->'inventory'->>'allowed')::boolean, 'managing stock without seeing it is not allowed';
  select x into p from jsonb_array_elements(r->'people') x where x->>'name' = 'Zz Log';
  assert (p->'tools'->'registry'->>'logins')::int = 1 and (p->'tools'->'performance'->>'logins')::int = 1, 'logins counted under the new ids';
end $$;
select ' ok' as result;
rollback;

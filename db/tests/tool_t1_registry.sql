-- The registry of tools: one table is the master; the sign-in functions read it. Invented fixtures only. Rolled back.
begin;
do $$
declare r jsonb; t jsonb; e jsonb; ids text[]; ok boolean;
begin
  assert not has_table_privilege('anon', 'public.app_tools', 'select') and not has_table_privilege('authenticated', 'public.app_tools', 'select'), 'table closed to the page';
  assert not has_function_privilege('anon', 'public.hub_registry()', 'execute') and not has_function_privilege('authenticated', 'public.hub_registry()', 'execute'), 'hub_registry closed to the page';
  assert not has_function_privilege('anon', 'public.tool_id(text)', 'execute') and not has_function_privilege('authenticated', 'public.tool_id(text)', 'execute'), 'tool_id closed to the page';

  r := hub_registry();
  assert jsonb_typeof(r) = 'array' and jsonb_array_length(r) = 7, 'seven tools: ' || r::text;
  select array_agg(x->>'id' order by o) into ids from jsonb_array_elements(r) with ordinality a(x, o);
  assert ids = array['registry', 'inventory', 'crm', 'catalogue', 'tasks', 'performance', 'access'], 'ids in order: ' || ids::text;
  assert r->0 @> '{"id":"registry","aliases":["sales"],"short":{"en":"Registry","ru":"Касса"}}'::jsonb, 'first entry: ' || (r->0)::text;
  assert r->1 @> '{"aliases":["stock"],"name":{"en":"Inventory Management","ru":"Склад"}}'::jsonb, 'second entry';
  assert r->5 @> '{"aliases":["perf"],"name":{"en":"Performance Dashboard","ru":"Панель показателей"},"short":{"en":"Performance","ru":"Показатели"}}'::jsonb, 'sixth entry';
  assert r->4 @> '{"name":{"en":"Task Manager","ru":"Менеджер задач"},"short":{"en":"Tasks","ru":"Задачи"}}'::jsonb, 'tasks names';
  assert r->6 @> '{"id":"access","no_right":"hide","art":"access.svg"}'::jsonb, 'access is hidden without the right';
  assert (select count(*) from jsonb_array_elements(r) x where x->>'no_right' = 'grey') = 6, 'all others grey';
  assert not exists (select 1 from jsonb_array_elements(r) x where x ? 'open_rights' or x ? 'rights'), 'no rights in the registry';
  assert not exists (select 1 from jsonb_array_elements(r) x where coalesce(x->'desc'->>'en', '') = '' or coalesce(x->'desc'->>'ru', '') = ''), 'every tool has both descriptions';
  assert r->0->'desc'->>'en' = 'Sell a piece, take payment, print the receipt, find any ticket.', 'description kept word for word';

  assert tool_id('sales') = 'registry' and tool_id('registry') = 'registry' and tool_id('stock') = 'inventory' and tool_id('perf') = 'performance'
     and tool_id('crm') = 'crm' and tool_id('access') = 'access', 'labels resolve';
  assert tool_id('home') is null and tool_id(null) is null and tool_id('nonsense') is null, 'not a tool: null';

  insert into board_users(name, signin_hash, active, can_post_sales) values ('Zz Seller', 'zz-t1', true, true);
  insert into board_users(name, signin_hash, active) values ('Zz Nothing', 'zz-t2', true);
  insert into board_users(name, signin_hash, active, can_post_sales) values ('Zz Gone', 'zz-t3', false, true);
  insert into board_users(name, signin_hash, active, can_view_crm, can_edit_crm, can_view_catalogue, can_manage_catalogue, can_use_floor_tasks, can_view_performance, can_manage_access)
    values ('Zz Wide', 'zz-t4', true, true, true, true, true, true, true, true);

  t := hub_tools('Zz Seller');
  assert (t->>'registry')::boolean and (t->>'sales')::boolean, 'selling opens registry under both labels';
  assert not (t->>'inventory')::boolean and not (t->>'stock')::boolean and not (t->>'access')::boolean, 'nothing else opens';
  assert t ? 'crm_edit' and t ? 'catalogue_manage' and jsonb_typeof(t->'perf') = 'boolean', 'old keys kept';
  assert (select count(*) from jsonb_each(t)) = 12, 'seven ids, three aliases, two extras: ' || t::text;
  t := hub_tools('Zz Nothing');
  assert not (select bool_or(value::boolean) from jsonb_each_text(t)), 'every right off: all false';
  t := hub_tools('Zz Wide');
  assert (t->>'crm')::boolean and (t->>'crm_edit')::boolean and (t->>'catalogue_manage')::boolean and (t->>'tasks')::boolean
     and (t->>'performance')::boolean and (t->>'perf')::boolean and (t->>'access')::boolean and not (t->>'registry')::boolean, 'wide person';
  assert hub_tools('Zz Gone') is null and hub_tools('Nobody') is null, 'switched off or unknown: null';

  -- a row switched off leaves the registry and the answer
  update app_tools set active = false where id = 'access';
  assert jsonb_array_length(hub_registry()) = 6 and not exists (select 1 from jsonb_array_elements(hub_registry()) x where x->>'id' = 'access'), 'off row leaves hub_registry';
  assert not (hub_tools('Zz Wide') ? 'access') and tool_id('access') is null, 'off row leaves hub_tools and tool_id';
  update app_tools set active = true where id = 'access';

  -- an eighth tool appears with no function change
  insert into app_tools(id, position, name_en, short_en, name_ru, short_ru, desc_en, desc_ru, art, open_rights, no_right)
    values ('zzextra', 8, 'Zz Extra', 'Zz', 'Зз Экстра', 'Зз', 'Zz tool.', 'Зз.', 'zzextra.webp', '{can_view_crm}', 'grey');
  assert jsonb_array_length(hub_registry()) = 8 and hub_registry()->7->>'id' = 'zzextra', 'eighth row in hub_registry, last';
  assert (hub_tools('Zz Wide')->>'zzextra')::boolean and not (hub_tools('Zz Nothing')->>'zzextra')::boolean, 'eighth row in hub_tools';

  -- the table's own rules
  begin insert into app_tools(id, position, name_en, short_en, name_ru, short_ru, desc_en, desc_ru, art, open_rights, no_right)
    values ('Bad1', 9, 'a', 'a', 'a', 'a', 'a', 'a', 'a', '{}', 'grey'); ok := false; exception when check_violation then ok := true; end;
  assert ok, 'id must be lower-case letters';
  begin insert into app_tools(id, position, name_en, short_en, name_ru, short_ru, desc_en, desc_ru, art, open_rights, no_right)
    values ('zzother', 8, 'a', 'a', 'a', 'a', 'a', 'a', 'a', '{}', 'grey'); ok := false; exception when unique_violation then ok := true; end;
  assert ok, 'position is unique';
  begin insert into app_tools(id, position, name_en, short_en, name_ru, short_ru, desc_en, desc_ru, art, open_rights, no_right)
    values ('zzother', 9, 'a', 'a', 'a', 'a', 'a', 'a', 'a', '{}', 'show'); ok := false; exception when check_violation then ok := true; end;
  assert ok, 'no_right is grey or hide';

  assert not exists (select 1 from lock_open_objects()), 'nothing open to the outside roles: ' || coalesce((select string_agg(name, ', ') from lock_open_objects()), '');
end $$;
select ' ok' as result;
rollback;

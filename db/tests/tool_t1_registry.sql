-- The registry of tools: one table is the master; the sign-in functions read it. Invented fixtures only. Rolled back.
begin;
do $$
declare r jsonb; t jsonb; e jsonb; ids text[]; ok boolean; c jsonb; v_msg text; k int := 0;
begin
  assert not has_table_privilege('anon', 'public.app_tools', 'select') and not has_table_privilege('authenticated', 'public.app_tools', 'select'), 'table closed to the page';
  assert not has_function_privilege('anon', 'public.hub_registry()', 'execute') and not has_function_privilege('authenticated', 'public.hub_registry()', 'execute'), 'hub_registry closed to the page';
  assert not has_function_privilege('anon', 'public.tool_id(text)', 'execute') and not has_function_privilege('authenticated', 'public.tool_id(text)', 'execute'), 'tool_id closed to the page';

  r := hub_registry();
  assert jsonb_typeof(r) = 'array' and jsonb_array_length(r) = 8, 'eight tools: ' || r::text;
  select array_agg(x->>'id' order by o) into ids from jsonb_array_elements(r) with ordinality a(x, o);
  assert ids = array['registry', 'inventory', 'crm', 'catalogue', 'tasks', 'performance', 'labels', 'access'], 'ids in order: ' || ids::text;
  assert r->0 @> '{"id":"registry","aliases":["sales"],"short":{"en":"Registry","ru":"Касса"}}'::jsonb, 'first entry: ' || (r->0)::text;
  assert r->1 @> '{"aliases":["stock"],"name":{"en":"Inventory Management","ru":"Склад"}}'::jsonb, 'second entry';
  assert r->5 @> '{"aliases":["perf"],"name":{"en":"Performance Dashboard","ru":"Панель показателей"},"short":{"en":"Performance","ru":"Показатели"}}'::jsonb, 'sixth entry';
  assert r->4 @> '{"name":{"en":"Task Manager","ru":"Менеджер задач"},"short":{"en":"Tasks","ru":"Задачи"}}'::jsonb, 'tasks names';
  assert r->7 @> '{"id":"access","no_right":"grey","art":"access.svg"}'::jsonb, 'access is greyed without the right (since wave 6; it was hidden)';
  assert (select count(*) from jsonb_array_elements(r) x where x->>'no_right' = 'grey') = 8, 'and so is every other tool';
  assert not exists (select 1 from jsonb_array_elements(r) x where x ? 'open_rights' or x ? 'rights'), 'no rights in the registry';
  assert not exists (select 1 from jsonb_array_elements(r) x where coalesce(x->'desc'->>'en', '') = '' or coalesce(x->'desc'->>'ru', '') = ''), 'every tool has both descriptions';
  assert r->0->'desc'->>'en' = 'Sell a piece, take payment, print the receipt, find any ticket.', 'description kept word for word';
  assert r->1->'desc'->>'en' = 'Every piece and where it is: in stock, reserved, with marketing or in transit.', 'Inventory''s description in English';
  assert r->1->'desc'->>'ru' = 'Каждое изделие и где оно: в наличии, в резерве, в маркетинге или в пути.', 'Inventory in Russian says Marketing, as its pages do: ' || (r->1->'desc')::text;

  assert tool_id('sales') = 'registry' and tool_id('registry') = 'registry' and tool_id('stock') = 'inventory' and tool_id('perf') = 'performance'
     and tool_id('crm') = 'crm' and tool_id('access') = 'access', 'labels resolve';
  assert tool_id('home') is null and tool_id(null) is null and tool_id('nonsense') is null, 'not a tool: null';

  insert into board_users(name, signin_hash, active, can_post_sales) values ('Zz Seller', 'zz-t1', true, true);
  insert into board_users(name, signin_hash, active) values ('Zz Nothing', 'zz-t2', true);
  insert into board_users(name, signin_hash, active, can_post_sales) values ('Zz Gone', 'zz-t3', false, true);
  insert into board_users(name, signin_hash, active, can_view_crm, can_edit_crm, can_view_catalogue, can_manage_catalogue, can_use_floor_tasks, can_view_performance, can_manage_access)
    values ('Zz Wide', 'zz-t4', true, true, true, true, true, true, true, true);

  t := hub_tools('Zz Seller');
  assert (t->>'registry')::boolean and not (t ? 'sales'), 'selling opens registry, answered under its id only';
  assert not (t->>'inventory')::boolean and not (t ? 'stock') and not (t->>'access')::boolean, 'nothing else opens';
  assert t ? 'crm_edit' and t ? 'catalogue_manage' and jsonb_typeof(t->'performance') = 'boolean' and not (t ? 'perf'), 'extras kept, no old label';
  assert (select count(*) from jsonb_each(t)) = 10, 'eight ids, two extras: ' || t::text;
  t := hub_tools('Zz Nothing');
  assert not (select bool_or(value::boolean) from jsonb_each_text(t)), 'every right off: all false';
  t := hub_tools('Zz Wide');
  assert (t->>'crm')::boolean and (t->>'crm_edit')::boolean and (t->>'catalogue_manage')::boolean and (t->>'tasks')::boolean
     and (t->>'performance')::boolean and (t->>'access')::boolean and not (t->>'registry')::boolean, 'wide person';
  assert hub_tools('Zz Gone') is null and hub_tools('Nobody') is null, 'switched off or unknown: null';

  -- a row switched off leaves the registry and the answer
  update app_tools set active = false where id = 'access';
  assert jsonb_array_length(hub_registry()) = 7 and not exists (select 1 from jsonb_array_elements(hub_registry()) x where x->>'id' = 'access'), 'off row leaves hub_registry';
  assert not (hub_tools('Zz Wide') ? 'access') and tool_id('access') is null, 'off row leaves hub_tools and tool_id';
  update app_tools set active = true where id = 'access';

  -- a ninth tool appears with no function change
  insert into app_tools(id, position, name_en, short_en, name_ru, short_ru, desc_en, desc_ru, art, open_rights, no_right)
    values ('zzextra', 9, 'Zz Extra', 'Zz', 'Зз Экстра', 'Зз', 'Zz tool.', 'Зз.', 'zzextra.webp', '{can_view_crm}', 'grey');
  assert jsonb_array_length(hub_registry()) = 9 and hub_registry()->8->>'id' = 'zzextra', 'ninth row in hub_registry, last';
  assert (hub_tools('Zz Wide')->>'zzextra')::boolean and not (hub_tools('Zz Nothing')->>'zzextra')::boolean, 'ninth row in hub_tools';

  -- the table's own rules
  begin insert into app_tools(id, position, name_en, short_en, name_ru, short_ru, desc_en, desc_ru, art, open_rights, no_right)
    values ('Bad1', 10, 'a', 'a', 'a', 'a', 'a', 'a', 'a', '{}', 'grey'); ok := false; exception when check_violation then ok := true; end;
  assert ok, 'id must be lower-case letters';
  begin insert into app_tools(id, position, name_en, short_en, name_ru, short_ru, desc_en, desc_ru, art, open_rights, no_right)
    values ('zzother', 9, 'a', 'a', 'a', 'a', 'a', 'a', 'a', '{}', 'grey'); ok := false; exception when unique_violation then ok := true; end;
  assert ok, 'position is unique';
  begin insert into app_tools(id, position, name_en, short_en, name_ru, short_ru, desc_en, desc_ru, art, open_rights, no_right)
    values ('zzother', 10, 'a', 'a', 'a', 'a', 'a', 'a', 'a', '{}', 'show'); ok := false; exception when check_violation then ok := true; end;
  assert ok, 'no_right is grey or hide';

  -- bad rows are refused, with a plain message, before they can reach sign-in
  for c in select jsonb_array_elements($j$[
      {"id":"zzbad","rights":"{no_such_right}","aliases":"{}"},
      {"id":"zzbad","rights":"{name}","aliases":"{}"},
      {"id":"zzbad","rights":"{signin_hash}","aliases":"{}"},
      {"id":"zzbad","rights":"{can_view_crm}","aliases":"{registry}"},
      {"id":"zzbad","rights":"{can_view_crm}","aliases":"{sales}"},
      {"id":"zzbad","rights":"{can_view_crm}","aliases":"{zzextra}"},
      {"id":"zzbad","rights":"{can_view_crm}","aliases":"{zzbad}"},
      {"id":"zzbad","rights":"{can_view_crm}","aliases":"{zzdup,zzdup}"},
      {"id":"zzbad","rights":"{can_view_crm}","aliases":"{home}"},
      {"id":"zzbad","rights":"{can_view_crm}","aliases":"{crm_edit}"},
      {"id":"zzbad","rights":"{can_view_crm}","aliases":"{catalogue_manage}"},
      {"id":"zzbad","rights":"{can_view_crm}","aliases":"{Bad_Alias}"},
      {"id":"zzbad","rights":"{can_view_crm}","aliases":"{abcdefghijklmnopqrstu}"},
      {"id":"home","rights":"{can_view_crm}","aliases":"{}"},
      {"id":"stock","rights":"{can_view_crm}","aliases":"{}"},
      {"id":"sales","rights":"{can_view_crm}","aliases":"{}"}]$j$::jsonb) loop
    k := k + 1;
    begin
      insert into app_tools(id, position, name_en, short_en, name_ru, short_ru, desc_en, desc_ru, art, open_rights, aliases, no_right)
        values (c->>'id', 20 + k, 'a', 'a', 'a', 'a', 'a', 'a', 'a', (c->>'rights')::text[], (c->>'aliases')::text[], 'grey');
      v_msg := null;
    exception when others then v_msg := sqlerrm;
    end;
    assert v_msg like 'Tool %', 'refused with a plain message: ' || c::text || ' / ' || coalesce(v_msg, 'accepted');
  end loop;
  assert not exists (select 1 from app_tools where id in ('zzbad', 'home', 'stock', 'sales')), 'none stored';
  begin update app_tools set aliases = '{sales}' where id = 'crm'; v_msg := null; exception when others then v_msg := sqlerrm; end;
  assert v_msg like 'Tool crm%', 'an update is checked too: ' || coalesce(v_msg, 'accepted');
  begin update app_tools set open_rights = '{name}' where id = 'crm'; v_msg := null; exception when others then v_msg := sqlerrm; end;
  assert v_msg like 'Tool crm%', 'an update of the rights is checked too';
  update app_tools set aliases = '{sales}', position = position where id = 'registry';
  assert (select aliases from app_tools where id = 'registry') = '{sales}', 'a row keeps its own alias on update';
  -- the exact id wins over an alias
  update app_tools set aliases = '{}' where id = 'registry';
  update app_tools set aliases = '{zzlate}' where id = 'inventory';
  assert tool_id('inventory') = 'inventory' and tool_id('zzlate') = 'inventory', 'exact id and alias';
  update app_tools set aliases = '{stock}' where id = 'inventory';
  update app_tools set aliases = '{sales}' where id = 'registry';
  assert tool_id('registry') = 'registry' and tool_id('crm') = 'crm', 'exact id match';
  alter table app_tools disable trigger app_tools_check;
  update app_tools set aliases = '{crm}' where id = 'registry';
  assert tool_id('crm') = 'crm', 'even if an alias clashed, the exact id wins';
  update app_tools set aliases = '{sales}' where id = 'registry';
  alter table app_tools enable trigger app_tools_check;

  assert not exists (select 1 from lock_open_objects()), 'nothing open to the outside roles: ' || coalesce((select string_agg(name, ', ') from lock_open_objects()), '');
end $$;
select ' ok' as result;
rollback;

-- The sign-in answer names each tool once, by its id; the old labels are still accepted as input. Invented fixtures only. Rolled back.
begin;
do $$
declare t jsonb; r jsonb; p jsonb; keys text[]; a bigint;
begin
  assert not has_function_privilege('anon', 'public.hub_tools(text)', 'execute') and not has_function_privilege('authenticated', 'public.hub_tools(text)', 'execute')
     and not has_function_privilege('public', 'public.hub_tools(text)', 'execute'), 'hub_tools closed to the outside roles';
  assert (select p.prosecdef and p.provolatile = 's' and l.lanname = 'sql' and p.proconfig @> array['search_path=public, pg_temp']
            and pg_get_function_result(p.oid) = 'jsonb' and pg_get_function_identity_arguments(p.oid) = 'p_name text'
            from pg_proc p join pg_language l on l.oid = p.prolang where p.oid = 'public.hub_tools(text)'::regprocedure), 'same signature, language and settings';

  insert into board_users(name, signin_hash, active, created_at, can_post_sales, can_view_stock) values ('Zz Byid Seller', 'zz-b1', true, now() - interval '90 days', true, false);
  insert into board_users(name, signin_hash, active) values ('Zz Byid Nothing', 'zz-b2', true);
  insert into board_users(name, signin_hash, active, can_post_sales) values ('Zz Byid Gone', 'zz-b3', false, true);
  insert into board_users(name, signin_hash, active, created_at, can_view_crm, can_edit_crm, can_view_catalogue, can_manage_catalogue, can_use_backoffice_tasks, can_view_performance, can_manage_access)
    values ('Zz Byid Wide', 'zz-b4', true, now() - interval '90 days', true, true, true, true, true, true, true);

  -- one key per active tool, by its id, plus the two extras
  t := hub_tools('Zz Byid Seller');
  select array_agg(k order by k) into keys from jsonb_object_keys(t) k;
  assert keys = array['access', 'catalogue', 'catalogue_manage', 'crm', 'crm_edit', 'inventory', 'labels', 'performance', 'registry', 'tasks'], 'ids and extras only: ' || keys::text;
  assert not (t ? 'sales') and not (t ? 'stock') and not (t ? 'perf'), 'no old label in the answer: ' || t::text;
  assert (select bool_and(jsonb_typeof(value) = 'boolean') from jsonb_each(t)), 'every value a boolean';

  -- the rights as before
  assert (t->>'registry')::boolean and not (t->>'inventory')::boolean and not (t->>'crm')::boolean and not (t->>'access')::boolean
     and not (t->>'crm_edit')::boolean and not (t->>'catalogue_manage')::boolean, 'selling opens registry only: ' || t::text;
  t := hub_tools('Zz Byid Nothing');
  assert (select count(*) from jsonb_each(t)) = 10 and not (select bool_or(value::boolean) from jsonb_each_text(t)), 'no right: ten keys, all false';
  t := hub_tools('Zz Byid Wide');
  assert (t->>'crm')::boolean and (t->>'crm_edit')::boolean and (t->>'catalogue')::boolean and (t->>'catalogue_manage')::boolean
     and (t->>'tasks')::boolean and (t->>'performance')::boolean and (t->>'access')::boolean
     and not (t->>'registry')::boolean and not (t->>'inventory')::boolean, 'wide person: ' || t::text;
  assert hub_tools('Zz Byid Gone') is null and hub_tools('Nobody') is null and hub_tools(null) is null, 'switched off or unknown: null';

  -- a tool switched off leaves the answer
  update app_tools set active = false where id = 'performance';
  t := hub_tools('Zz Byid Wide');
  assert not (t ? 'performance') and not (t ? 'perf') and (select count(*) from jsonb_each(t)) = 9, 'off tool leaves the answer: ' || t::text;
  update app_tools set active = true where id = 'performance';

  -- a ninth tool with an alias: under its id only
  insert into app_tools(id, aliases, position, name_en, short_en, name_ru, short_ru, desc_en, desc_ru, art, open_rights, no_right)
    values ('zzbyid', '{zzoldname}', 9, 'Zz Byid', 'Zz', 'Зз', 'Зз', 'Zz tool.', 'Зз.', 'zzbyid.webp', '{can_view_crm}', 'grey');
  t := hub_tools('Zz Byid Wide');
  assert (t->>'zzbyid')::boolean and not (t ? 'zzoldname') and (select count(*) from jsonb_each(t)) = 11, 'ninth tool under its id only: ' || t::text;
  assert not (hub_tools('Zz Byid Nothing')->>'zzbyid')::boolean, 'ninth tool: no right, false';
  assert tool_id('zzoldname') = 'zzbyid', 'its alias still resolves';
  delete from app_tools where id = 'zzbyid';

  -- the aliases stay in the table and in the registry; old labels are still accepted as input
  assert (select aliases from app_tools where id = 'registry') = '{sales}' and (select aliases from app_tools where id = 'inventory') = '{stock}'
     and (select aliases from app_tools where id = 'performance') = '{perf}', 'aliases kept in app_tools';
  assert hub_registry()->0 @> '{"id":"registry","aliases":["sales"]}'::jsonb, 'aliases kept in hub_registry';
  assert tool_id('sales') = 'registry' and tool_id('stock') = 'inventory' and tool_id('perf') = 'performance', 'old labels resolve';

  -- hub_open with an old label: allowed by the id, logged under the id
  assert hub_open('Zz Byid Seller', 'sales', '203.0.113.9'), 'old label opens';
  assert (select count(*) from usage_logins where who = 'Zz Byid Seller' and tool = 'registry') = 1
     and (select count(*) from usage_logins where who = 'Zz Byid Seller' and tool = 'sales') = 0, 'logged under the id';
  assert hub_open('Zz Byid Wide', 'perf'), 'perf opens performance';
  assert (select count(*) from usage_logins where who = 'Zz Byid Wide' and tool = 'performance') = 1, 'and is logged under performance';
  assert not hub_open('Zz Byid Seller', 'stock') and not hub_open('Zz Byid Wide', 'sales'), 'no right under an old label: false';
  assert not hub_open('Zz Byid Gone', 'sales') and not hub_open('Nobody', 'registry'), 'switched off or unknown: false';

  -- the announcements read hub_tools by tool id: same items as before
  insert into app_news(published_at, title_en, body_en, tools) values (now() - interval '1 day', 'Zz Byid Perf', 'Zz', '{performance}') returning id into a;
  insert into app_news(published_at, title_en, body_en, tools) values (now() - interval '2 days', 'Zz Byid Till', 'Zz', '{registry}');
  insert into app_news(published_at, title_en, body_en) values (now() - interval '3 days', 'Zz Byid All', 'Zz');
  r := news_unseen('Zz Byid Seller');
  assert (select array_agg(x->'title'->>'en' order by o) from jsonb_array_elements(r) with ordinality q(x, o)) = array['Zz Byid All', 'Zz Byid Till'], 'unseen, seller: ' || r::text;
  r := news_unseen('Zz Byid Wide');
  assert (select array_agg(x->'title'->>'en' order by o) from jsonb_array_elements(r) with ordinality q(x, o)) = array['Zz Byid All', 'Zz Byid Perf'], 'unseen, wide: ' || r::text;
  r := news_recent('Zz Byid Seller');
  assert (select array_agg(x->'title'->>'en' order by o) from jsonb_array_elements(r) with ordinality q(x, o)) = array['Zz Byid Till', 'Zz Byid All'], 'recent, seller: ' || r::text;
  r := news_recent('Zz Byid Wide');
  assert (select array_agg(x->'title'->>'en' order by o) from jsonb_array_elements(r) with ordinality q(x, o)) = array['Zz Byid Perf', 'Zz Byid All'], 'recent, wide: ' || r::text;

  -- who used what: allowed read from hub_tools by id
  r := usage_report(30);
  select x into p from jsonb_array_elements(r->'people') x where x->>'name' = 'Zz Byid Seller';
  assert (p->'tools'->'registry'->>'allowed')::boolean and not (p->'tools'->'inventory'->>'allowed')::boolean and not (p->'tools'->'performance'->>'allowed')::boolean, 'usage, seller: ' || (p->'tools')::text;
  select x into p from jsonb_array_elements(r->'people') x where x->>'name' = 'Zz Byid Wide';
  assert (p->'tools'->'performance'->>'allowed')::boolean and (p->'tools'->'access'->>'allowed')::boolean and not (p->'tools'->'registry'->>'allowed')::boolean, 'usage, wide: ' || (p->'tools')::text;
  assert (p->'tools'->'performance'->>'logins')::int = 1, 'the perf visit counted under performance';

  assert not exists (select 1 from lock_open_objects()), 'nothing open to the outside roles: ' || coalesce((select string_agg(name, ', ') from lock_open_objects()), '');
end $$;
select ' ok' as result;
rollback;

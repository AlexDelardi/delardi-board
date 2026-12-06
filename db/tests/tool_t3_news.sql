-- Announcements: shown once per person, on any device. Invented fixtures only. Rolled back.
begin;
do $$
declare a bigint; b bigint; c bigint; d bigint; r jsonb; n int; v_msg text;
begin
  assert not has_table_privilege('anon', 'public.app_news', 'select') and not has_table_privilege('authenticated', 'public.app_news', 'select'), 'app_news closed';
  assert not has_table_privilege('anon', 'public.app_news_seen', 'select') and not has_table_privilege('authenticated', 'public.app_news_seen', 'select'), 'app_news_seen closed';
  assert not has_function_privilege('anon', 'public.news_unseen(text)', 'execute') and not has_function_privilege('authenticated', 'public.news_unseen(text)', 'execute'), 'news_unseen closed';
  assert not has_function_privilege('anon', 'public.news_seen(text, bigint[])', 'execute') and not has_function_privilege('authenticated', 'public.news_seen(text, bigint[])', 'execute'), 'news_seen closed';
  assert not exists (select 1 from app_news), 'the migration inserts no announcement';

  insert into board_users(name, signin_hash, active, created_at) values ('Zz Ipad One', 'zz-n1', true, now() - interval '90 days');
  insert into board_users(name, signin_hash, active, created_at) values ('Zz Ipad Two', 'zz-n2', true, now() - interval '90 days');
  insert into board_users(name, signin_hash, active, created_at) values ('Zz Gone N', 'zz-n3', false, now() - interval '90 days');
  assert news_unseen('Zz Ipad One') = '[]'::jsonb, 'nothing yet';

  insert into app_news(title_en, body_en, title_ru, body_ru) values ('Zz Title', 'Zz Body', 'Zz Заголовок', 'Zz Текст') returning id into a;
  r := news_unseen('Zz Ipad One');
  assert jsonb_array_length(r) = 1 and r->0->>'id' = a::text, 'first person sees it: ' || r::text;
  assert (r->0) @> '{"title":{"en":"Zz Title","ru":"Zz Заголовок"},"body":{"en":"Zz Body","ru":"Zz Текст"}}'::jsonb and (r->0) ? 'published_at', 'shape: ' || r::text;
  assert jsonb_array_length(news_unseen('Zz Ipad Two')) = 1, 'second person sees it too';
  assert news_unseen('Zz Gone N') = '[]'::jsonb and news_unseen('Nobody') = '[]'::jsonb and news_unseen(null) = '[]'::jsonb, 'inactive or unknown: empty';

  assert news_seen('Zz Ipad One', array[a]) = 1, 'newly marked: 1';
  assert news_seen('Zz Ipad One', array[a]) = 0, 'repeat: 0';
  assert news_unseen('Zz Ipad One') = '[]'::jsonb, 'first person: nothing left';
  assert jsonb_array_length(news_unseen('Zz Ipad Two')) = 1, 'second person still has it';
  assert news_seen('Zz Ipad One', array[a, a + 100000]) = 0, 'unknown id ignored';
  assert news_seen('Zz Ipad One', null) = 0 and news_seen('Zz Ipad One', '{}') = 0, 'null or empty list';
  assert news_seen('Nobody', array[a]) = 0 and news_seen('Zz Gone N', array[a]) = 0, 'unknown or inactive person marks nothing';
  assert (select count(*) from app_news_seen) = 1, 'one seen row';

  -- order: oldest first
  insert into app_news(published_at, title_en, body_en) values (now() - interval '2 days', 'Zz Older', 'Zz Older body') returning id into b;
  r := news_unseen('Zz Ipad Two');
  assert jsonb_array_length(r) = 2 and r->0->>'id' = b::text and r->1->>'id' = a::text, 'oldest first: ' || r::text;
  assert r->0->'title'->>'ru' = '' , 'empty Russian is allowed and returned as empty';

  -- a person created after the announcement does not get it
  insert into board_users(name, signin_hash, active) values ('Zz Newcomer', 'zz-n4', true);
  assert news_unseen('Zz Newcomer') = '[]'::jsonb, 'created after published_at: nothing';

  -- tool-bound announcements
  insert into board_users(name, signin_hash, active, created_at) values ('Zz Viewer', 'zz-n5', true, now() - interval '90 days');
  delete from app_news;
  insert into app_news(title_en, body_en, tools) values ('Zz Perf', 'Zz Perf body', '{performance}') returning id into c;
  assert news_unseen('Zz Viewer') = '[]'::jsonb, 'without the right: not returned';
  update board_users set can_view_performance = true where name = 'Zz Viewer';
  assert jsonb_array_length(news_unseen('Zz Viewer')) = 1, 'with the right: returned';
  assert news_seen('Zz Viewer', array[c]) = 1, 'marked';
  assert news_unseen('Zz Viewer') = '[]'::jsonb, 'then seen once';
  delete from app_news;
  insert into board_users(name, signin_hash, active, created_at, can_view_performance) values ('Zz Viewer Two', 'zz-n6', true, now() - interval '90 days', true);
  insert into app_news(published_at, title_en, body_en, tools) values (now() - interval '31 days', 'Zz Old Perf', 'Zz', '{performance}');
  assert news_unseen('Zz Viewer Two') = '[]'::jsonb, 'tool-bound at 31 days: not returned';
  insert into app_news(published_at, title_en, body_en, tools) values (now() - interval '29 days', 'Zz Recent Perf', 'Zz', '{performance, access}');
  assert jsonb_array_length(news_unseen('Zz Viewer Two')) = 1, 'at least one of the tools is enough, 29 days is fine';
  delete from app_news;
  insert into app_news(published_at, title_en, body_en) values (now() - interval '31 days', 'Zz Old For All', 'Zz') returning id into d;
  assert jsonb_array_length(news_unseen('Zz Viewer')) = 1, 'for everyone at 31 days: still returned';

  -- what may be stored
  begin insert into app_news(title_en, body_en, tools) values ('Zz', 'Zz', '{sales}'); assert false, 'alias stored';
  exception when others then get stacked diagnostics v_msg = message_text; assert v_msg not like 'alias stored', 'alias refused'; end;
  begin insert into app_news(title_en, body_en, tools) values ('Zz', 'Zz', '{nonsense}'); assert false, 'unknown tool stored';
  exception when others then get stacked diagnostics v_msg = message_text; assert v_msg not like 'unknown tool stored', 'unknown refused'; end;
  begin insert into app_news(title_en, body_en, tools) values ('Zz', 'Zz', array[null]::text[]); assert false, 'null stored';
  exception when others then get stacked diagnostics v_msg = message_text; assert v_msg not like 'null stored', 'null refused'; end;
  begin update app_news set tools = '{perf}' where id = d; assert false, 'alias stored on update';
  exception when others then get stacked diagnostics v_msg = message_text; assert v_msg not like 'alias stored on update', 'alias refused on update'; end;
  begin insert into app_news(title_en, body_en) values ('', 'Zz'); assert false, 'empty title stored';
  exception when others then get stacked diagnostics v_msg = message_text; assert v_msg not like 'empty title stored', 'empty English title refused'; end;
  begin insert into app_news(title_en, body_en) values ('Zz', '  '); assert false, 'empty body stored';
  exception when others then get stacked diagnostics v_msg = message_text; assert v_msg not like 'empty body stored', 'blank English body refused'; end;

  -- removing a person or an announcement removes the seen rows
  delete from app_news;
  assert not exists (select 1 from app_news_seen), 'seen rows go with the announcement';

  assert not exists (select 1 from lock_open_objects()), 'nothing open to the outside roles: ' || coalesce((select string_agg(name, ', ') from lock_open_objects()), '');
end $$;
select ' ok' as result;
rollback;

-- What's new: the list of recent announcements. Invented fixtures only. Rolled back.
begin;
do $$
declare a bigint; b bigint; c bigint; r jsonb; i int;
begin
  assert not has_function_privilege('anon', 'public.news_recent(text, int)', 'execute') and not has_function_privilege('authenticated', 'public.news_recent(text, int)', 'execute'), 'news_recent closed';

  insert into board_users(name, signin_hash, active, created_at) values ('Zz Recent One', 'zz-r1', true, now() - interval '200 days');
  insert into board_users(name, signin_hash, active, created_at) values ('Zz Recent Gone', 'zz-r2', false, now() - interval '200 days');
  assert news_recent('Zz Recent One') = '[]'::jsonb, 'nothing yet';

  -- newest first, shape, seen flag
  insert into app_news(published_at, title_en, body_en, title_ru, body_ru) values (now() - interval '3 days', 'Zz Older', 'Zz Older body', 'Zz Старое', 'Zz Текст') returning id into a;
  insert into app_news(published_at, title_en, body_en) values (now() - interval '1 day', 'Zz Newer', 'Zz Newer body') returning id into b;
  r := news_recent('Zz Recent One');
  assert jsonb_array_length(r) = 2 and r->0->>'id' = b::text and r->1->>'id' = a::text, 'newest first: ' || r::text;
  assert (r->1) @> '{"title":{"en":"Zz Older","ru":"Zz Старое"},"body":{"en":"Zz Older body","ru":"Zz Текст"},"seen":false}'::jsonb and (r->1) ? 'published_at', 'shape: ' || r::text;
  assert news_seen('Zz Recent One', array[a]) = 1, 'marked';
  r := news_recent('Zz Recent One');
  assert (r->0->>'seen')::boolean = false and (r->1->>'seen')::boolean = true, 'seen flag: ' || r::text;
  assert news_recent('Zz Recent Gone') = '[]'::jsonb and news_recent('Nobody') = '[]'::jsonb and news_recent(null) = '[]'::jsonb, 'inactive or unknown: empty';

  -- the limit
  delete from app_news;
  for i in 1..25 loop
    insert into app_news(published_at, title_en, body_en) values (now() - make_interval(hours => i), 'Zz N' || i, 'Zz');
  end loop;
  assert jsonb_array_length(news_recent('Zz Recent One')) = 10, 'default 10';
  assert jsonb_array_length(news_recent('Zz Recent One', 0)) = 1, '0 becomes 1';
  assert jsonb_array_length(news_recent('Zz Recent One', -5)) = 1, 'negative becomes 1';
  assert jsonb_array_length(news_recent('Zz Recent One', 50)) = 20, '50 becomes 20';
  assert jsonb_array_length(news_recent('Zz Recent One', 3)) = 3, '3 stays 3';
  assert jsonb_array_length(news_recent('Zz Recent One', null)) = 10, 'null is 10';
  assert news_recent('Zz Recent One', 1)->0->'title'->>'en' = 'Zz N1', 'the newest comes first';

  -- older than the person: left out
  delete from app_news;
  insert into board_users(name, signin_hash, active, created_at) values ('Zz Recent New', 'zz-r3', true, now() - interval '2 days');
  insert into app_news(published_at, title_en, body_en) values (now() - interval '5 days', 'Zz Before', 'Zz');
  insert into app_news(published_at, title_en, body_en) values (now() - interval '1 day', 'Zz After', 'Zz');
  r := news_recent('Zz Recent New');
  assert jsonb_array_length(r) = 1 and r->0->'title'->>'en' = 'Zz After', 'older than the person left out: ' || r::text;

  -- tools: not openable is left out; for everybody at 60 days is kept; openable one is kept at 60 days
  delete from app_news;
  insert into app_news(published_at, title_en, body_en, tools) values (now() - interval '1 day', 'Zz Perf', 'Zz', '{performance}') returning id into c;
  assert news_recent('Zz Recent One') = '[]'::jsonb, 'tool not openable: left out';
  insert into app_news(published_at, title_en, body_en) values (now() - interval '60 days', 'Zz Old For All', 'Zz');
  r := news_recent('Zz Recent One');
  assert jsonb_array_length(r) = 1 and r->0->'title'->>'en' = 'Zz Old For All', 'for everybody at 60 days kept: ' || r::text;
  update board_users set can_view_performance = true where name = 'Zz Recent One';
  assert jsonb_array_length(news_recent('Zz Recent One')) = 2, 'with the right: the tool one appears';
  update app_news set published_at = now() - interval '60 days' where id = c;
  assert jsonb_array_length(news_recent('Zz Recent One')) = 2, 'no 30-day limit here';

  assert not exists (select 1 from lock_open_objects()), 'nothing open to the outside roles: ' || coalesce((select string_agg(name, ', ') from lock_open_objects()), '');
end $$;
select ' ok' as result;
rollback;

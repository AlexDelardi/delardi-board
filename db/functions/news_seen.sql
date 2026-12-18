-- public.news_seen(p_name text, p_ids bigint[])
-- Generated from the database by db/dev/export_functions.sh. Change the function here, then make the migration
-- with db/dev/make_paste.sh — see db/functions/README.md
CREATE OR REPLACE FUNCTION public.news_seen(p_name text, p_ids bigint[])
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare v_n int;
begin
  insert into public.app_news_seen (news_id, person_id)
  select n.id, b.id
    from public.board_users b
    join public.app_news n on n.id = any (coalesce(p_ids, '{}'))
   where b.name = p_name and b.active
  on conflict do nothing;
  get diagnostics v_n = row_count;
  return v_n;
end $function$;
revoke execute on function public.news_seen(text, bigint[]) from public, anon, authenticated;
grant execute on function public.news_seen(text, bigint[]) to service_role;

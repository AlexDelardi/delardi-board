-- public.app_news_check()
-- Generated from the database by db/dev/export_functions.sh. Change the function here, then make the migration
-- with db/dev/make_paste.sh — see db/functions/README.md
CREATE OR REPLACE FUNCTION public.app_news_check()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare v text;
begin
  foreach v in array coalesce(new.tools, '{}') loop
    if v is null or tool_id(v) is distinct from v then
      raise exception 'Announcement: "%" is not a tool id.', coalesce(v, '');
    end if;
  end loop;
  return new;
end $function$;
revoke execute on function public.app_news_check() from public, anon, authenticated;
grant execute on function public.app_news_check() to service_role;

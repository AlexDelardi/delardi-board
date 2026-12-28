-- public.ast_status(p_actor text)
-- Generated from the database by db/dev/export_functions.sh. Change the function here, then make the migration
-- with db/dev/make_paste.sh — see db/functions/README.md
CREATE OR REPLACE FUNCTION public.ast_status(p_actor text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare
  s ast_settings%rowtype;
  v_today timestamptz := date_trunc('day', now() at time zone 'Asia/Tashkent') at time zone 'Asia/Tashkent';
  v_month timestamptz := date_trunc('month', now() at time zone 'Asia/Tashkent') at time zone 'Asia/Tashkent';
  v_on boolean;
begin
  -- the log is kept 90 days: the page asks this when it opens, so no timer is needed
  delete from ast_log where at < now() - interval '90 days';
  select * into s from ast_settings;
  -- "on" is whether the button is drawn: switched on, the right of its own ("Ask the assistant", with "See the
  -- Catalogue") and money left this month. A person with no questions left today keeps the button and reads why.
  v_on := coalesce(s.enabled, false)
    and exists (select 1 from board_users u where u.name = p_actor and u.active and u.can_view_catalogue and u.can_ask_assistant)
    and (select coalesce(sum(spent), 0) from ast_log where at >= v_month) < s.monthly_usd;
  return jsonb_build_object('on', v_on, 'left', case when v_on
    then greatest(s.daily_limit - (select count(*) from ast_log where actor = p_actor and at >= v_today), 0) else 0 end);
end $function$;
revoke execute on function public.ast_status(text) from public, anon, authenticated;
grant execute on function public.ast_status(text) to service_role;

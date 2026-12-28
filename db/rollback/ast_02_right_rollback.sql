-- Rollback of 20270126_ast_02_right: the three functions get their texts of before back, byte for byte, and the right
-- "Ask the assistant" goes with whoever held it. The assistant is then open again to whoever sees and manages the
-- Catalogue. No service needs to go back, and the Access page neither: it shows only the rights the database names, so
-- this one is simply not there.
-- Dropping the column loses every grant made in Access, and applying the step again grants by the old view-and-manage
-- rule, so people given Ask without manage must be given it again.
-- A lock not free within 5 seconds stops it with nothing changed: run it again. Safe to run twice.
begin;
set local lock_timeout = '5s';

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
  -- "on" is whether the button is drawn: switched on, the right (for the trial: sees and manages the Catalogue) and
  -- money left this month. A person with no questions left today keeps the button and reads why.
  v_on := coalesce(s.enabled, false)
    and exists (select 1 from board_users u where u.name = p_actor and u.active and u.can_view_catalogue and u.can_manage_catalogue)
    and (select coalesce(sum(spent), 0) from ast_log where at >= v_month) < s.monthly_usd;
  return jsonb_build_object('on', v_on, 'left', case when v_on
    then greatest(s.daily_limit - (select count(*) from ast_log where actor = p_actor and at >= v_today), 0) else 0 end);
end $function$;
revoke execute on function public.ast_status(text) from public, anon, authenticated;
grant execute on function public.ast_status(text) to service_role;

CREATE OR REPLACE FUNCTION public.ast_begin(p_actor text, p_conversation uuid, p_lang text, p_question text, p_run_model text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare
  s ast_settings%rowtype;
  v_today timestamptz := date_trunc('day', now() at time zone 'Asia/Tashkent') at time zone 'Asia/Tashkent';
  v_month timestamptz := date_trunc('month', now() at time zone 'Asia/Tashkent') at time zone 'Asia/Tashkent';
  v_asked int; v_turns jsonb; v_id bigint; v_model text;
begin
  -- a question run (p_run_model) asks for one of the two models; anything else is a mistake of the caller
  if p_run_model is not null and p_run_model not in ('claude-sonnet-5-6', 'claude-haiku-5-5') then
    raise exception 'Unknown model.';
  end if;
  -- one question at a time from here to the end of the transaction: two quick ones cannot both pass the limit
  select * into s from ast_settings for update;
  -- without its row nothing is set, the month's money neither: off, a question run too
  if not found then return jsonb_build_object('ok', false, 'reason', 'off'); end if;
  -- a question run does not ask the switch, the right or the daily limit; the month's money it does
  if p_run_model is null then
    if not s.enabled then return jsonb_build_object('ok', false, 'reason', 'off'); end if;
    if not exists (select 1 from board_users u where u.name = p_actor and u.active and u.can_view_catalogue and u.can_manage_catalogue) then
      return jsonb_build_object('ok', false, 'reason', 'right');
    end if;
  end if;
  -- the day and the month are Tashkent's
  select count(*) into v_asked from ast_log where actor = p_actor and at >= v_today;
  if p_run_model is null and v_asked >= s.daily_limit then return jsonb_build_object('ok', false, 'reason', 'limit'); end if;
  if (select coalesce(sum(spent), 0) from ast_log where at >= v_month) >= s.monthly_usd then
    return jsonb_build_object('ok', false, 'reason', 'budget');
  end if;
  v_model := coalesce(p_run_model, s.model);

  -- the last 6 answered questions of this conversation, of this actor only, within 8 hours; oldest first
  select coalesce(jsonb_agg(jsonb_build_object('question', t.question, 'answer', t.answer, 'found_ids', to_jsonb(t.found_ids)) order by t.at, t.id), '[]'::jsonb)
    into v_turns
    from (select l.id, l.at, l.question, l.answer, l.found_ids from ast_log l
           where l.actor = p_actor and l.conversation = p_conversation and l.answer is not null and l.at > now() - interval '8 hours'
           order by l.at desc, l.id desc limit 6) t;

  insert into ast_log(actor, conversation, lang, model, question)
  values (p_actor, p_conversation, p_lang, v_model, p_question)
  returning id into v_id;
  return jsonb_build_object('ok', true, 'id', v_id, 'left', greatest(s.daily_limit - v_asked - 1, 0), 'model', v_model, 'turns', v_turns);
end $function$;
revoke execute on function public.ast_begin(text, uuid, text, text, text) from public, anon, authenticated;
grant execute on function public.ast_begin(text, uuid, text, text, text) to service_role;

CREATE OR REPLACE FUNCTION public.acc_right_keys()
 RETURNS text[]
 LANGUAGE sql
 IMMUTABLE
 SET search_path TO 'public', 'pg_temp'
AS $function$
  select array[
    'can_view_crm', 'can_edit_crm', 'can_view_all_cockpits', 'can_export_crm', 'can_import_crm',
    'can_view_catalogue', 'can_manage_catalogue', 'can_reserve_pieces',
    'can_view_sales', 'can_post_sales', 'can_void_sales', 'can_manage_till',
    'can_view_stock', 'can_manage_stock', 'can_edit_stock', 'can_view_cost',
    'can_view_performance', 'can_edit_performance', 'can_view_manager_kpis', 'can_view_my_performance',
    'can_use_floor_tasks', 'can_use_backoffice_tasks', 'can_manage_tasks', 'can_view_sensitive', 'can_view_email_suggestions',
    'can_manage_access', 'can_view_logins']
$function$;
revoke execute on function public.acc_right_keys() from public, anon, authenticated;
grant execute on function public.acc_right_keys() to service_role;

alter table public.board_users drop column if exists can_ask_assistant;
commit;
notify pgrst, 'reload schema';

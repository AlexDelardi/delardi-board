-- public.ast_begin(p_actor text, p_conversation uuid, p_lang text, p_question text, p_run_model text)
-- Generated from the database by db/dev/export_functions.sh. Change the function here, then make the migration
-- with db/dev/make_paste.sh — see db/functions/README.md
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
    -- the right of its own, "Ask the assistant", with "See the Catalogue"
    if not exists (select 1 from board_users u where u.name = p_actor and u.active and u.can_view_catalogue and u.can_ask_assistant) then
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

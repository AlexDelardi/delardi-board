-- public.pos_post_check(p_ref uuid, p_actor text, p_manage boolean)
-- Generated from the database by db/dev/export_functions.sh. Change the function here, then make the migration
-- with db/dev/make_paste.sh — see db/functions/README.md
CREATE OR REPLACE FUNCTION public.pos_post_check(p_ref uuid, p_actor text, p_manage boolean DEFAULT false)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
 SET lock_timeout TO '3s'
AS $function$
-- Was the sale sent under this reference (pos_post_once) posted? (wave 6, slice 6.4)
-- It answers one of three states, and "not posted" is a fact, because asking CLOSES a reference nobody used: a request
-- that arrives later under it is refused by pos_post_once.
--   * running: a post under the reference has not finished. This waits for it at most 3 seconds (lock_timeout above),
--     changes nothing, and the till asks again;
--   * not_posted: the reference is closed, by this call, an earlier one, or a refusal of the sale;
--   * posted: with the ticket for the person who posted it, and for one who may manage the till (p_manage: the service
--     passes it from the rights it has just read for the session, never from the request). Anyone else is told only
--     that it was posted. status: posted, void, or cleared (the test sales were cleared).
-- Never ask about a sale that was sent without a reference (the service's action "post"): it leaves no row here, so
-- the answer would be a wrong "not posted".
declare
  v_actor text := nullif(btrim(p_actor), '');
  v_mine  boolean;
  r       pos_post_refs%rowtype;
begin
  -- a fault of the caller, never an answer
  if p_ref is null or v_actor is null then
    raise exception using errcode = 'null_value_not_allowed', message = 'pos_post_check: the reference and the person are needed';
  end if;

  begin
    insert into pos_post_refs(post_ref, state, actor) values (p_ref, 'closed', v_actor) on conflict (post_ref) do nothing;
  exception when lock_not_available then
    return jsonb_build_object('state', 'running');
  end;

  select * into strict r from pos_post_refs where post_ref = p_ref;
  if r.state = 'closed' then
    return jsonb_build_object('state', 'not_posted');
  end if;

  -- the same person: by the link where the row has one, by the name otherwise (as in pos_post_once)
  v_mine := case when r.actor_id is not null then r.actor_id is not distinct from (select u.id from board_users u where u.name = v_actor)
                 else r.actor = v_actor end;
  if not v_mine and not coalesce(p_manage, false) then
    return jsonb_build_object('state', 'posted', 'mine', false);
  end if;
  return jsonb_build_object('state', 'posted', 'mine', v_mine, 'ticket_id', r.ticket_id,
    'ticket_no', r.answer->'ticket_no', 'display_no', r.answer->'display_no', 'mode', r.answer->'mode', 'total', r.answer->'total',
    'status', coalesce((select t.status from ops_tickets t where t.ticket_id = r.ticket_id), 'cleared'));
end $function$;
revoke execute on function public.pos_post_check(uuid, text, boolean) from public, anon, authenticated;
grant execute on function public.pos_post_check(uuid, text, boolean) to service_role;

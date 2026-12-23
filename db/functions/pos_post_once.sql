-- public.pos_post_once(p jsonb, p_ref uuid, p_actor text)
-- Generated from the database by db/dev/export_functions.sh. Change the function here, then make the migration
-- with db/dev/make_paste.sh — see db/functions/README.md
CREATE OR REPLACE FUNCTION public.pos_post_once(p jsonb, p_ref uuid, p_actor text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
-- Posts a sale under the one-time reference the till made for this press of Post (wave 6, slice 6.4). The sale itself
-- is posted by pos_post_sale, unchanged. The same reference never makes a second ticket:
--   * new: the reference is taken first, then the sale is posted. Two requests with one reference meet on the primary
--     key: the second waits for the first, then reads what it left;
--   * posted before, by the same person with the same sale: the stored answer again, repeated true, with the ticket's
--     state now (posted, void, or cleared when the test sales were cleared). This comes before every check of the sale,
--     so it holds after a switch of the mode or when the piece is sold;
--   * posted before, with another sale or by another person: refused, and nothing of the ticket is said;
--   * closed (by a refusal below, or by pos_post_check): refused.
-- A sale that pos_post_sale refuses (SQLSTATE P0001) closes the reference, and the sentence is ANSWERED as state
-- 'refused', not raised: raising would undo the closed row, and a second copy of the same request still on its way could
-- then post a sale the till has already called not posted. Any other error is raised and leaves no row: the till then
-- does not know, and asks pos_post_check.
-- The sale's content is kept as a fingerprint only, and of the answer only the fields named here (references, the mode,
-- the total): no name, no phone, no text of the sale.
declare
  v_actor text := nullif(btrim(p_actor), '');
  v_dig   text := encode(sha256(convert_to(p::text, 'UTF8')), 'hex');   -- all of the sale: mode, new client, payments
  v_new   int;
  r       pos_post_refs%rowtype;
  a       jsonb;
  v_msg   text;
begin
  -- faults of the caller, not refusals of a sale: any code but P0001, so the till never reads them as "not posted"
  if p_ref is null or v_actor is null or p is null then
    raise exception using errcode = 'null_value_not_allowed', message = 'pos_post_once: the sale, the reference and the person are needed';
  end if;

  -- taken as closed: it reads posted only once the ticket exists
  insert into pos_post_refs(post_ref, state, actor, digest) values (p_ref, 'closed', v_actor, v_dig)
  on conflict (post_ref) do nothing;
  get diagnostics v_new = row_count;

  if v_new = 0 then
    select * into strict r from pos_post_refs where post_ref = p_ref;
    if r.state = 'closed' then
      raise exception 'This attempt was closed as not posted. Post the sale again.';
    end if;
    -- the same person: by the link where the row has one, by the name otherwise (as in pos_post_check)
    if r.digest is distinct from v_dig
       or not (case when r.actor_id is not null then r.actor_id is not distinct from (select u.id from board_users u where u.name = v_actor)
                    else r.actor = v_actor end) then
      raise exception 'This posting reference belongs to another sale.';
    end if;
    return r.answer || jsonb_build_object('state', 'posted', 'post_ref', p_ref, 'repeated', true,
      'status', coalesce((select t.status from ops_tickets t where t.ticket_id = r.ticket_id), 'cleared'));
  end if;

  begin
    a := pos_post_sale(p, p_actor);
  exception when raise_exception then
    get stacked diagnostics v_msg = message_text;
    update pos_post_refs set digest = null where post_ref = p_ref;      -- nothing reads it on a closed row, and no ticket holds this sale
    return jsonb_build_object('state', 'refused', 'post_ref', p_ref, 'message', v_msg);
  end;

  a := jsonb_build_object('ticket_id', a->'ticket_id', 'ticket_no', a->'ticket_no', 'display_no', a->'display_no',
                          'colibri_no', a->'colibri_no', 'mode', a->'mode', 'total', a->'total',
                          'cash_notice', a->'cash_notice', 'new_client_id', a->'new_client_id');
  update pos_post_refs set state = 'posted', ticket_id = (a->>'ticket_id')::uuid, answer = a where post_ref = p_ref;
  return a || jsonb_build_object('state', 'posted', 'post_ref', p_ref, 'repeated', false, 'status', 'posted');
end $function$;
revoke execute on function public.pos_post_once(jsonb, uuid, text) from public, anon, authenticated;
grant execute on function public.pos_post_once(jsonb, uuid, text) to service_role;

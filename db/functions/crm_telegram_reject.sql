-- public.crm_telegram_reject(p_id text, p_chat bigint, p_actor text)
-- Generated from the database by db/dev/export_functions.sh. Change the function here, then make the migration
-- with db/dev/make_paste.sh — see db/functions/README.md
CREATE OR REPLACE FUNCTION public.crm_telegram_reject(p_id text, p_chat bigint, p_actor text)
 RETURNS void
 LANGUAGE plpgsql
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare ch crm_telegram_chats%rowtype; v_rest text[];
begin
  perform crm_open_record(p_id);
  select * into ch from crm_telegram_chats where id = p_chat for update;
  if not found then perform crm_fail('No such Telegram chat.'); end if;
  if not (p_id = any(ch.suggested_ids)) then perform crm_fail('This Telegram chat was not suggested for this record.'); end if;
  v_rest := array_remove(ch.suggested_ids, p_id);
  update crm_telegram_chats set suggested_ids = v_rest,
    link_status = case when cardinality(v_rest) = 0 then 'rejected' else link_status end,
    decided_by = p_actor, decided_at = now()
  where id = p_chat;
  insert into crm_events (client_id, actor, action) values (p_id, p_actor, 'telegram_rejected');
end $function$;
revoke execute on function public.crm_telegram_reject(text, bigint, text) from public, anon, authenticated;
grant execute on function public.crm_telegram_reject(text, bigint, text) to service_role;

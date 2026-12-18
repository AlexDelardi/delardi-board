-- public.crm_telegram_link(p_id text, p_chat bigint, p_actor text)
-- Generated from the database by db/dev/export_functions.sh. Change the function here, then make the migration
-- with db/dev/make_paste.sh — see db/functions/README.md
CREATE OR REPLACE FUNCTION public.crm_telegram_link(p_id text, p_chat bigint, p_actor text)
 RETURNS void
 LANGUAGE plpgsql
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare r crm_clients%rowtype; ch crm_telegram_chats%rowtype; v_phone boolean;
begin
  r := crm_open_record(p_id);
  select * into ch from crm_telegram_chats where id = p_chat for update;
  if not found then perform crm_fail('No such Telegram chat.'); end if;
  if ch.client_id is not null then perform crm_fail('This Telegram chat is already linked to a record.'); end if;
  if not (p_id = any(ch.suggested_ids)) then perform crm_fail('This Telegram chat was not suggested for this record.'); end if;
  v_phone := crm_blank(r.phone_colibri) is null and crm_blank(r.phone_marketing) is null and crm_blank(r.phone_telegram) is null and ch.phone is not null;
  update crm_telegram_chats set client_id = p_id, link_status = 'confirmed', suggested_ids = '{}', decided_by = p_actor, decided_at = now() where id = p_chat;
  update crm_clients set in_telegram = true, telegram_id = coalesce(telegram_id, ch.telegram_id),
    name_telegram = coalesce(crm_blank(name_telegram), ch.display_name),
    phone_telegram = coalesce(crm_blank(phone_telegram), ch.phone), match_phone = coalesce(match_phone, ch.phone)
  where client_id = p_id;
  update crm_missed_demand set client_id = p_id where telegram_id = ch.telegram_id and client_id is null;
  insert into crm_events (client_id, actor, action, new_value, note)
  values (p_id, p_actor, 'telegram_linked', 'confirmed', case when v_phone then 'phone_added' end);
end $function$;
revoke execute on function public.crm_telegram_link(text, bigint, text) from public, anon, authenticated;
grant execute on function public.crm_telegram_link(text, bigint, text) to service_role;

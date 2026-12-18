-- public.crm_telegram_load(p jsonb, p_actor text, p_source text)
-- Generated from the database by db/dev/export_functions.sh. Change the function here, then make the migration
-- with db/dev/make_paste.sh — see db/functions/README.md
CREATE OR REPLACE FUNCTION public.crm_telegram_load(p jsonb, p_actor text, p_source text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare r jsonb; v_ids text[]; v_link text; v_chat bigint; v_cid text; v_n int;
  n_loaded int := 0; n_skipped int := 0; n_linked int := 0; n_suggested int := 0; n_leads int := 0;
begin
  for r in select value from jsonb_array_elements(p) loop
    if exists (select 1 from crm_telegram_chats where telegram_id = r->>'tg') then n_skipped := n_skipped + 1; continue; end if;
    v_link := r->>'link';
    v_ids := array(select c.client_id from crm_clients c
                   where c.client_id in (select jsonb_array_elements_text(coalesce(r->'ids', '[]'::jsonb)))
                     and c.record_state not in ('merged','deleted','to_delete') order by c.client_id);
    if v_link = 'phone' and cardinality(v_ids) <> 1 then v_link := case when cardinality(v_ids) > 1 then 'suggested' else 'none' end; end if;
    if v_link = 'suggested' and cardinality(v_ids) = 0 then v_link := 'none'; end if;
    insert into crm_telegram_chats (telegram_id, link_status, match_basis, suggested_ids, display_name, phone, language, segment, dormant, do_not_contact,
      first_contact, last_contact, last_client_message, messages_total, messages_from_client, messages_from_boutique, inquiries,
      replies_over_24h, never_answered, broadcasts_received, interest_brands, purchase_signal, pos_revenue_uzs, pos_items, last_pos_purchase, pos_brands,
      max_discount_pct, flags, last_client_excerpt, as_of, source)
    values (r->>'tg', v_link, r->>'basis', case when v_link = 'suggested' then v_ids else '{}' end,
      crm_blank(r->>'name'), crm_phone_norm(r->>'phone'), r->>'lang', r->>'seg', (r->>'dormant')::boolean, coalesce((r->>'dnc')::boolean, false),
      (r->>'first')::date, (r->>'last')::date, (r->>'lastc')::date, (r->>'mt')::int, (r->>'mc')::int, (r->>'mb')::int, (r->>'inq')::int,
      (r->>'late')::int, (r->>'never')::int, (r->>'bc')::int,
      array(select jsonb_array_elements_text(coalesce(r->'brands', '[]'::jsonb))), coalesce((r->>'sig')::boolean, false),
      (r->>'prev')::numeric, (r->>'pitems')::int, (r->>'plast')::date, array(select jsonb_array_elements_text(coalesce(r->'pbrands', '[]'::jsonb))),
      (r->>'disc')::numeric, array(select jsonb_array_elements_text(coalesce(r->'flags', '[]'::jsonb))), crm_blank(r->>'ex'),
      (r->>'asof')::date, p_source)
    returning id into v_chat;
    n_loaded := n_loaded + 1;
    if v_link = 'phone' then
      v_cid := v_ids[1];
      update crm_telegram_chats set client_id = v_cid where id = v_chat;
      update crm_clients set in_telegram = true, telegram_id = coalesce(telegram_id, r->>'tg'),
        name_telegram = coalesce(crm_blank(name_telegram), crm_blank(r->>'name')),
        phone_telegram = coalesce(crm_blank(phone_telegram), crm_phone_norm(r->>'phone'))
      where client_id = v_cid;
      insert into crm_events (client_id, actor, action, note) values (v_cid, p_actor, 'telegram_linked', 'phone');
      n_linked := n_linked + 1;
    elsif v_link = 'suggested' then
      n_suggested := n_suggested + 1;
    elsif v_link = 'lead' then
      v_cid := crm_next_client_id('PRS');            -- wave 3.4: from the PRS sequence
      insert into crm_clients (client_id, record_type, record_state, in_colibri, in_marketing, in_telegram, telegram_id, name_telegram, phone_telegram, match_phone)
      values (v_cid, 'prospect', 'open', false, false, true, r->>'tg', crm_blank(r->>'name'), crm_phone_norm(r->>'phone'), crm_phone_norm(r->>'phone'));
      update crm_telegram_chats set client_id = v_cid where id = v_chat;
      insert into crm_events (client_id, actor, action, new_value, note)
      values (v_cid, p_actor, 'created_from_telegram', case when coalesce((r->>'sig')::boolean, false) then 'chat_buyer' else 'lead' end, (r->>'lastc'));
      n_leads := n_leads + 1;
    end if;
  end loop;
  return jsonb_build_object('loaded', n_loaded, 'skipped', n_skipped, 'linked', n_linked, 'suggested', n_suggested, 'leads', n_leads);
end $function$;
revoke execute on function public.crm_telegram_load(jsonb, text, text) from public, anon, authenticated;
grant execute on function public.crm_telegram_load(jsonb, text, text) to service_role;

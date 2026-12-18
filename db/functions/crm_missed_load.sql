-- public.crm_missed_load(p jsonb, p_source text)
-- Generated from the database by db/dev/export_functions.sh. Change the function here, then make the migration
-- with db/dev/make_paste.sh — see db/functions/README.md
CREATE OR REPLACE FUNCTION public.crm_missed_load(p jsonb, p_source text)
 RETURNS integer
 LANGUAGE sql
 SET search_path TO 'public', 'pg_temp'
AS $function$
  with ins as (
    insert into crm_missed_demand (telegram_id, client_id, asked_at, kind, brand, excerpt, late, answered, first_reply_minutes, source)
    select r->>'tg', (select client_id from crm_telegram_chats ch where ch.telegram_id = r->>'tg'),
           (r->>'at')::timestamptz, r->>'kind', crm_blank(r->>'brand'), crm_blank(r->>'ex'),
           coalesce((r->>'late')::boolean, false), (r->>'ans')::boolean, (r->>'frm')::numeric, p_source
    from jsonb_array_elements(p) r
    on conflict (telegram_id, asked_at, kind) do nothing
    returning 1)
  select count(*)::int from ins
$function$;
revoke execute on function public.crm_missed_load(jsonb, text) from public, anon, authenticated;
grant execute on function public.crm_missed_load(jsonb, text) to service_role;

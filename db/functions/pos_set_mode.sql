-- public.pos_set_mode(p_mode text, p_actor text)
-- Generated from the database by db/dev/export_functions.sh. Change the function here, then make the migration
-- with db/dev/make_paste.sh — see db/functions/README.md
CREATE OR REPLACE FUNCTION public.pos_set_mode(p_mode text, p_actor text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare s public.pos_settings%rowtype;
begin
  if p_mode is null or p_mode not in ('training', 'live') then
    raise exception 'mode must be training or live';
  end if;
  select * into s from public.pos_settings where id = 1 for update;
  insert into public.pos_settings_log(actor, field, old_value, new_value)
    values (coalesce(nullif(btrim(p_actor), ''), 'unknown'), 'mode', s.mode, p_mode);
  update public.pos_settings
     set mode = p_mode,
         go_live_date = coalesce(go_live_date,
                                 case when p_mode = 'live' then (now() at time zone 'Asia/Tashkent')::date end),
         updated_at = now(), updated_by = p_actor
   where id = 1
   returning * into s;
  return jsonb_build_object('mode', s.mode, 'go_live_date', s.go_live_date);
end $function$;
revoke execute on function public.pos_set_mode(text, text) from public, anon, authenticated;
grant execute on function public.pos_set_mode(text, text) to service_role;

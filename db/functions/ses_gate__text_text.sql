-- public.ses_gate(p_ip text, p_device text)
-- Generated from the database by db/dev/export_functions.sh. Change the function here, then make the migration
-- with db/dev/make_paste.sh — see db/functions/README.md
CREATE OR REPLACE FUNCTION public.ses_gate(p_ip text, p_device text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare a text := coalesce(nullif(p_ip, ''), 'unknown');
        d bigint;
        lim int;
        tid bigint;
begin
  perform pg_advisory_xact_lock(hashtext('ses_record'));
  d := public.ses_device_of(p_device);
  if d is not null then
    if (select count(*) from public.auth_attempts
         where device_id = d and not ok and created_at > now() - interval '15 minutes') >= 5 then
      return jsonb_build_object('allowed', false, 'scope', 'device');
    end if;
    -- The shared rule, only for a device first seen in the last 24 hours (see the top of this file).
    if public.ses_young_wrong_count(d, null) >= 40 then
      return jsonb_build_object('allowed', false, 'scope', 'device');
    end if;
  else
    if a <> 'unknown'
       and (select count(*) from public.auth_attempts
             where ip = a and device_id is null and not ok and created_at > now() - interval '15 minutes') >= 5 then
      return jsonb_build_object('allowed', false, 'scope', 'address');
    end if;
    select outside_limit into lim from public.ses_settings;
    if not public.ses_is_known(a) and public.ses_outside_count(null) >= coalesce(lim, 20) then
      return jsonb_build_object('allowed', false, 'scope', 'outside');
    end if;
  end if;
  insert into public.auth_attempts (ip, ok, device_id) values (a, false, d) returning id into tid;
  return jsonb_build_object('allowed', true, 'try', tid, 'device', d is not null);
end $function$;
revoke execute on function public.ses_gate(text, text) from public, anon, authenticated;
grant execute on function public.ses_gate(text, text) to service_role;

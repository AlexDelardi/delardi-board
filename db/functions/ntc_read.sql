-- public.ntc_read(p_actor text, p_ids bigint[])
-- Generated from the database by db/dev/export_functions.sh. Change the function here, then make the migration
-- with db/dev/make_paste.sh — see db/functions/README.md
CREATE OR REPLACE FUNCTION public.ntc_read(p_actor text, p_ids bigint[])
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare me jsonb := acc_me(p_actor); n int;
begin
  update sec_notices set read_at = now() where read_at is null and (p_ids is null or id = any (p_ids));
  get diagnostics n = row_count;
  return n;
end $function$;
revoke execute on function public.ntc_read(text, bigint[]) from public, anon, authenticated;
grant execute on function public.ntc_read(text, bigint[]) to service_role;

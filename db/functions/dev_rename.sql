-- public.dev_rename(p_actor text, p_id bigint, p_name text)
-- Generated from the database by db/dev/export_functions.sh. Change the function here, then make the migration
-- with db/dev/make_paste.sh — see db/functions/README.md
CREATE OR REPLACE FUNCTION public.dev_rename(p_actor text, p_id bigint, p_name text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare me jsonb := acc_me(p_actor);
begin
  update ses_devices set name = nullif(btrim(left(btrim(regexp_replace(coalesce(p_name, ''), '\s+', ' ', 'g')), 40)), '')
   where id = p_id and forgotten_at is null and last_used_at > now() - interval '90 days'
     and (ses_devices.created_by is null
          or exists (select 1 from board_users u where u.name = ses_devices.created_by and u.active));
  if not found then raise exception 'That device is not on the list.'; end if;
end $function$;
revoke execute on function public.dev_rename(text, bigint, text) from public, anon, authenticated;
grant execute on function public.dev_rename(text, bigint, text) to service_role;

-- public.pos_new_client_in(p jsonb)
-- Generated from the database by db/dev/export_functions.sh. Change the function here, then make the migration
-- with db/dev/make_paste.sh — see db/functions/README.md
CREATE OR REPLACE FUNCTION public.pos_new_client_in(p jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 IMMUTABLE
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare v jsonb := '{}'::jsonb; k text; s text;
begin
  if p is null or jsonb_typeof(p) = 'null' then return null; end if;
  if jsonb_typeof(p) <> 'object' then raise exception 'The new client''s details are not readable. Fill in the form again.'; end if;
  foreach k in array array['name', 'phone', 'gender', 'dob', 'owner', 'how_met', 'note'] loop
    s := nullif(btrim(p->>k), '');
    if s is not null then
      if length(s) > 500 then raise exception 'The new client''s % is too long.', replace(k, '_', ' '); end if;
      v := v || jsonb_build_object(k, s);
    end if;
  end loop;
  if v->>'name' is null then raise exception 'Write the client''s name.'; end if;
  if coalesce(p->>'force', '') = 'true' then v := v || '{"force": true}'::jsonb; end if;
  return v;
end $function$;
revoke execute on function public.pos_new_client_in(jsonb) from public, anon, authenticated;
grant execute on function public.pos_new_client_in(jsonb) to service_role;

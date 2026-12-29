-- public.lbl_tag_code_ok(p_code text)
-- Generated from the database by db/dev/export_functions.sh. Change the function here, then make the migration
-- with db/dev/make_paste.sh — see db/functions/README.md
CREATE OR REPLACE FUNCTION public.lbl_tag_code_ok(p_code text)
 RETURNS boolean
 LANGUAGE plpgsql
 IMMUTABLE
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare s int := 0; i int;
begin
  -- a tag code: twelve digits, the first a 2, the last the check digit of the eleven before it (as lbl_tag_code_make
  -- works it out). Nothing else is one: no spaces, no letters, not null.
  if p_code is null or p_code !~ '^2[0-9]{11}$' then return false; end if;
  for i in 1..11 loop
    s := s + substr(p_code, i, 1)::int * case when i % 2 = 1 then 3 else 1 end;
  end loop;
  return substr(p_code, 12, 1)::int = (10 - s % 10) % 10;
end $function$;
revoke execute on function public.lbl_tag_code_ok(text) from public, anon, authenticated;
grant execute on function public.lbl_tag_code_ok(text) to service_role;

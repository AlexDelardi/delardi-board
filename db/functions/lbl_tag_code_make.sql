-- public.lbl_tag_code_make(p_n bigint)
-- Generated from the database by db/dev/export_functions.sh. Change the function here, then make the migration
-- with db/dev/make_paste.sh — see db/functions/README.md
CREATE OR REPLACE FUNCTION public.lbl_tag_code_make(p_n bigint)
 RETURNS text
 LANGUAGE plpgsql
 IMMUTABLE
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare v text; s int := 0; i int;
begin
  -- the 12-digit tag code of running number p_n: a 2, the number in ten digits, and the check digit
  if p_n is null or p_n < 1 or p_n > 9999999999 then raise exception 'tag code number out of range'; end if;
  v := '2' || lpad(p_n::text, 10, '0');
  -- the check digit of a 12-digit product code (GS1): from the left, the digits in places 1, 3, ... 11 count three
  -- times and the others once; the check digit brings the sum up to the next ten
  for i in 1..11 loop
    s := s + substr(v, i, 1)::int * case when i % 2 = 1 then 3 else 1 end;
  end loop;
  return v || ((10 - s % 10) % 10)::text;
end $function$;
revoke execute on function public.lbl_tag_code_make(bigint) from public, anon, authenticated;
grant execute on function public.lbl_tag_code_make(bigint) to service_role;

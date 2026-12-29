-- public.lbl_tag_code_trg()
-- Generated from the database by db/dev/export_functions.sh. Change the function here, then make the migration
-- with db/dev/make_paste.sh — see db/functions/README.md
CREATE OR REPLACE FUNCTION public.lbl_tag_code_trg()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
begin
  -- the tag code is the register's own: nobody writes it, and once given it stays
  if tg_op = 'INSERT' then
    if new.tag_code is not null then raise exception 'A tag code is given by the register, not written by hand.'; end if;
  elsif new.tag_code is distinct from old.tag_code then
    if old.tag_code is not null then raise exception 'A tag code never changes.'; end if;
    raise exception 'A tag code is given by the register, not written by hand.';
  end if;
  -- a piece gets its code the moment it is in store, whichever function wrote the row; it keeps it in every later state
  if new.tag_code is null and new.state in ('in_stock', 'reserved', 'booked_out', 'damaged') then
    new.tag_code := lbl_tag_code_make(nextval('lbl_tag_code_seq'));
  end if;
  return new;
end $function$;
revoke execute on function public.lbl_tag_code_trg() from public, anon, authenticated;
grant execute on function public.lbl_tag_code_trg() to service_role;

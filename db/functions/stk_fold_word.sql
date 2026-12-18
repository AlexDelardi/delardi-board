-- public.stk_fold_word(p text)
-- Generated from the database by db/dev/export_functions.sh. Change the function here, then make the migration
-- with db/dev/make_paste.sh — see db/functions/README.md
CREATE OR REPLACE FUNCTION public.stk_fold_word(p text)
 RETURNS text
 LANGUAGE plpgsql
 IMMUTABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare v text := lower(stk_cell(p));
  up constant text[] := '{А,Б,В,Г,Д,Е,Ё,Ж,З,И,Й,К,Л,М,Н,О,П,Р,С,Т,У,Ф,Х,Ц,Ч,Ш,Щ,Ъ,Ы,Ь,Э,Ю,Я}'; lo constant text[] := '{а,б,в,г,д,е,ё,ж,з,и,й,к,л,м,н,о,п,р,с,т,у,ф,х,ц,ч,ш,щ,ъ,ы,ь,э,ю,я}';
begin
  if v is null then return null; end if;
  for i in 1 .. array_length(up, 1) loop v := replace(v, up[i], lo[i]); end loop;
  return regexp_replace(v, '\s+', ' ', 'g');
end $function$;
revoke execute on function public.stk_fold_word(text) from public, anon, authenticated;
grant execute on function public.stk_fold_word(text) to service_role;

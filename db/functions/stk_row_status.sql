-- public.stk_row_status(r jsonb)
-- Generated from the database by db/dev/export_functions.sh. Change the function here, then make the migration
-- with db/dev/make_paste.sh — see db/functions/README.md
CREATE OR REPLACE FUNCTION public.stk_row_status(r jsonb)
 RETURNS text
 LANGUAGE plpgsql
 IMMUTABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare v text := lower(stk_cell(r->'extra'->>'status'));
  up constant text[] := '{А,Б,В,Г,Д,Е,Ё,Ж,З,И,Й,К,Л,М,Н,О,П,Р,С,Т,У,Ф,Х,Ц,Ч,Ш,Щ,Ъ,Ы,Ь,Э,Ю,Я}'; lo constant text[] := '{а,б,в,г,д,е,ё,ж,з,и,й,к,л,м,н,о,п,р,с,т,у,ф,х,ц,ч,ш,щ,ъ,ы,ь,э,ю,я}';
begin
  for i in 1 .. array_length(up, 1) loop v := replace(v, up[i], lo[i]); end loop;
  v := regexp_replace(v, '\s+', ' ', 'g');
  if v is null or v in ('в наличии', 'in stock') then return 'in_stock'; end if;
  if v in ('в пути', 'in transit') then return 'in_transit'; end if;
  if v in ('под заказ', 'to order') then return 'to_order'; end if;
  if v in ('снят с заказа', 'off order') then return 'off_order'; end if;
  raise exception 'bad_status';
end $function$;
revoke execute on function public.stk_row_status(jsonb) from public, anon, authenticated;
grant execute on function public.stk_row_status(jsonb) to service_role;

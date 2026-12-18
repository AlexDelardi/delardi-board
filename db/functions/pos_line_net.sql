-- public.pos_line_net(p_price numeric, p_disc numeric, p_net numeric)
-- Generated from the database by db/dev/export_functions.sh. Change the function here, then make the migration
-- with db/dev/make_paste.sh — see db/functions/README.md
CREATE OR REPLACE FUNCTION public.pos_line_net(p_price numeric, p_disc numeric, p_net numeric)
 RETURNS numeric
 LANGUAGE plpgsql
 IMMUTABLE
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare v numeric := p_price * (1 - p_disc / 100);
begin
  if p_net is null then return round(v); end if;
  if p_net <> trunc(p_net) or p_net <= 0 or p_net > p_price or abs(p_net - v) > p_price * 0.000001 + 1 then
    raise exception 'a line total does not match its price and discount';
  end if;
  return p_net;
end $function$;
revoke execute on function public.pos_line_net(numeric, numeric, numeric) from public, anon, authenticated;
grant execute on function public.pos_line_net(numeric, numeric, numeric) to service_role;

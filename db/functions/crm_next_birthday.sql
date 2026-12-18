-- public.crm_next_birthday(p_dob date, p_asof date)
-- Generated from the database by db/dev/export_functions.sh. Change the function here, then make the migration
-- with db/dev/make_paste.sh — see db/functions/README.md
CREATE OR REPLACE FUNCTION public.crm_next_birthday(p_dob date, p_asof date)
 RETURNS date
 LANGUAGE sql
 IMMUTABLE
 SET search_path TO 'public', 'pg_temp'
AS $function$
  select case when p_dob is null then null else (
    select case when d >= p_asof then d else
      (select case when extract(month from p_dob) = 2 and extract(day from p_dob) = 29
                    and not (((y + 1) % 4 = 0 and (y + 1) % 100 <> 0) or (y + 1) % 400 = 0)
               then make_date(y + 1, 2, 28)
               else make_date(y + 1, extract(month from p_dob)::int, extract(day from p_dob)::int) end)
      end
    from (select y,
            case when extract(month from p_dob) = 2 and extract(day from p_dob) = 29
                  and not ((y % 4 = 0 and y % 100 <> 0) or y % 400 = 0)
                 then make_date(y, 2, 28)
                 else make_date(y, extract(month from p_dob)::int, extract(day from p_dob)::int) end as d
          from (select extract(year from p_asof)::int as y) yy) x
  ) end
$function$;
revoke execute on function public.crm_next_birthday(date, date) from public, anon, authenticated;
grant execute on function public.crm_next_birthday(date, date) to service_role;

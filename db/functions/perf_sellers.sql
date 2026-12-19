-- public.perf_sellers()
-- Generated from the database by db/dev/export_functions.sh. Change the function here, then make the migration
-- with db/dev/make_paste.sh — see db/functions/README.md
CREATE OR REPLACE FUNCTION public.perf_sellers()
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
  -- The people who can be given a target (wave 5, slice 5.3b): the switched-on sellers of the one list (acc_sellers:
  -- the Sells tick in Access). seller is the label the screens show (the sales rep name, else the name); the rows are
  -- tied to the person (person_id), not to a name.
  select coalesce(jsonb_agg(jsonb_build_object('person_id', s.person_id, 'name', s.name, 'label', s.label, 'seller', s.label)
                            order by s.label, s.name, s.person_id), '[]'::jsonb)
    from acc_sellers s
   where s.active;
$function$;
revoke execute on function public.perf_sellers() from public, anon, authenticated;
grant execute on function public.perf_sellers() to service_role;

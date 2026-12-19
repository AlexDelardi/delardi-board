-- public.acc_rep_person(p_source text, p_label text)
-- Generated from the database by db/dev/export_functions.sh. Change the function here, then make the migration
-- with db/dev/make_paste.sh — see db/functions/README.md
CREATE OR REPLACE FUNCTION public.acc_rep_person(p_source text, p_label text)
 RETURNS uuid
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
  -- The person a row of the seller list (crm_sales_reps) stands for (wave 5, slice 5.3a): the person whose seller
  -- label (board_users.crm_rep_label) is the row's label, without case and outer spaces; a switched-on person before
  -- a switched-off one. No one (null) for 'Unassigned' ("Shared (store)", the store as a whole), for an empty label,
  -- when no person has the label, and when two people have it (among the switched-on, or, with none switched on,
  -- among the switched-off): it never guesses.
  select case when count(*) = 1 then (array_agg(x.id))[1] end
    from (select u.id, u.active, bool_or(u.active) over () as any_on
            from board_users u
           where lower(btrim(coalesce(p_source, ''))) <> 'unassigned'
             and lower(btrim(coalesce(p_label, ''))) not in ('', 'shared (store)')
             and lower(btrim(u.crm_rep_label)) = lower(btrim(p_label))) x
   where x.active = x.any_on
$function$;
revoke execute on function public.acc_rep_person(text, text) from public, anon, authenticated;
grant execute on function public.acc_rep_person(text, text) to service_role;

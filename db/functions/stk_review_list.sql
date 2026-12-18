-- public.stk_review_list()
-- Generated from the database by db/dev/export_functions.sh. Change the function here, then make the migration
-- with db/dev/make_paste.sh — see db/functions/README.md
CREATE OR REPLACE FUNCTION public.stk_review_list()
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
  select coalesce(jsonb_agg(jsonb_build_object('review_id', r.review_id, 'kind', r.kind, 'raised_at', r.raised_at,
           'note', r.note, 'piece', jsonb_build_object('piece_id', o.piece_id, 'serial', o.serial, 'brand', o.brand,
             'article', coalesce(o.article, m.article), 'model_name', m.model_name, 'state', o.state))
           order by r.raised_at, r.review_id), '[]'::jsonb)
    from ops_review r
    join ops_pieces o on o.piece_id = r.piece_id
    left join cat_models m on m.model_id = o.model_id
   where r.status = 'open';
$function$;
revoke execute on function public.stk_review_list() from public, anon, authenticated;
grant execute on function public.stk_review_list() to service_role;

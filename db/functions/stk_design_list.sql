-- public.stk_design_list()
-- Generated from the database by db/dev/export_functions.sh. Change the function here, then make the migration
-- with db/dev/make_paste.sh — see db/functions/README.md
CREATE OR REPLACE FUNCTION public.stk_design_list()
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
  -- Inventory's Review, "Same design?": the references the rule is not sure of, each with the cards it may belong to, and
  -- the last ten answers. A card is named by the reference of it that shows best: in stock, with a picture.
  with face as (
    select m.model_id, jsonb_build_object('model_id', m.model_id, 'article', m.article, 'brand', m.brand, 'model_name', m.model_name, 'retail_category', m.retail_category,
             'thumb', m.image_key, 'in_stock', m.in_stock, 'price_uzs', (r.r->>'price')::numeric, 'colours', r.r->'colours') f,
           m.in_stock, m.image_key is not null pic
      from cat_models m cross join lateral cat_fold_row(m.model_id) r(r)
     where m.model_id in (select f.model_id from cat_fold_members f where f.state = 'check' and f.decided_by is null
                          union select unnest(f.suggested) from cat_fold_members f where f.state = 'check' and f.decided_by is null)),
  open as (
    select f.model_id, f.decided_at, f.reasons, a.f me,
           (select jsonb_agg(z.card order by z.o) from (
              select min(s.o) o, (array_agg(b.f order by b.in_stock desc, b.pic desc, s.o))[1] || jsonb_build_object('count', (select greatest(count(*), 1) from cat_fold_members n where n.fold_id = max(g.fold_id))) card
                from unnest(f.suggested) with ordinality s(id, o) join face b on b.model_id = s.id join cat_fold_members g on g.model_id = s.id
               group by coalesce(g.fold_id::text, 'alone ' || g.model_id)) z) cards
      from cat_fold_members f join face a on a.model_id = f.model_id join cat_models m on m.model_id = f.model_id where f.state = 'check' and f.decided_by is null
       and (m.in_stock or m.to_order or coalesce(m.qty_transit, 0) + coalesce(m.qty_damaged, 0) + coalesce(m.qty_reserved, 0) + coalesce(m.qty_booked_out, 0) > 0)),   -- sold out: nobody is asked
  undone as (select (u.was->>'undoes')::bigint id from cat_fold_log u where u.answer = 'undo'),
  lately as (
    select l.*, (select e from jsonb_array_elements(l.was->'rows') e where e->>'model_id' = l.model_id limit 1) was_row
      from cat_fold_log l join cat_models m on m.model_id = l.model_id
     where l.answer <> 'undo' and l.id not in (select id from undone where id is not null) order by l.id desc limit 10)
  select jsonb_build_object(
    'open', coalesce((select jsonb_agg(o.me || jsonb_build_object('reasons', to_jsonb(o.reasons), 'cards', o.cards) order by o.decided_at, o.model_id) from open o where o.cards is not null), '[]'::jsonb),
    'lately', coalesce((select jsonb_agg(jsonb_build_object('log_id', l.id, 'model_id', l.model_id, 'article', m.article, 'brand', m.brand, 'answer', l.answer, 'actor', l.actor, 'at', l.at,
                 'with_article', (select x.article from cat_models x where x.model_id = coalesce(l.was->>'with', case when l.answer = 'apart' then l.was_row->'suggested'->>0 end,
                                    (select o.model_id from cat_fold_members me join cat_fold_members o on o.fold_id = me.fold_id and o.model_id <> me.model_id where me.model_id = l.model_id order by o.model_id limit 1))),
                 'can_undo', not exists (select 1 from cat_fold_log n where n.id > l.id and n.answer <> 'undo' and n.id not in (select id from undone where id is not null)
                    and exists (select 1 from jsonb_array_elements(n.was->'rows') e, jsonb_array_elements(l.was->'rows') h where e->>'model_id' = h->>'model_id'))) order by l.id desc)
                 from lately l join cat_models m on m.model_id = l.model_id), '[]'::jsonb))
$function$;
revoke execute on function public.stk_design_list() from public, anon, authenticated;
grant execute on function public.stk_design_list() to service_role;

-- public.cat_link_purchase_history()
-- Generated from the database by db/dev/export_functions.sh. Change the function here, then make the migration
-- with db/dev/make_paste.sh — see db/functions/README.md
CREATE OR REPLACE FUNCTION public.cat_link_purchase_history()
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare n integer;
begin
  -- The one write the frozen purchase history (crm_purchase_history) still takes: its two Catalogue link columns,
  -- cat_model_id and cat_variant_id, matched again from each line's article. Run by the Catalogue load (cat_load)
  -- and by nothing else, so that an old purchase follows a design that is loaded later or comes under another
  -- reference. The match is the one the load always made: the design and colour the article names
  -- (cat_match_article), the colour as cat_txn_display settles it (the article's own; else read from Colibri's
  -- words for the item; else the design's only colour). Only rows whose link differs are written, and no other
  -- column is: the freeze trigger (crm_purchase_history_frozen) lets exactly this update through and nothing else.
  -- It runs with its owner's rights: service_role may run it and holds no right to write the table itself.
  update crm_purchase_history t set cat_model_id = x.model_id, cat_variant_id = d.variant_id
    from crm_purchase_history h
    cross join lateral cat_match_article(h.article) x
    cross join lateral cat_txn_display(x.model_id, x.variant_id, h.item) d
   where h.id = t.id and (t.cat_model_id, t.cat_variant_id) is distinct from (x.model_id, d.variant_id);
  get diagnostics n = row_count;
  return n;
end $function$;
revoke execute on function public.cat_link_purchase_history() from public, anon, authenticated;
grant execute on function public.cat_link_purchase_history() to service_role;

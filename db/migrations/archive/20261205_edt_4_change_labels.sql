-- Stock editor mode, fix round 2: the change history of stk_piece_detail shows words, not ids.
--   Each element of "changes" also carries old_label and new_label: for field 'colour' the colour code of that
--   variant (its English name when the code is empty; the stored value when the variant is gone), for field 'design'
--   the design's article (the stored value when the design is gone), null for every other field.
do $do$
declare d text; n text;
begin
  d := pg_get_functiondef('public.stk_piece_detail(uuid)'::regprocedure);
  n := replace(d, '''source'', c.source, ''actor'', c.actor)',
                  '''source'', c.source, ''actor'', c.actor,
                ''old_label'', case c.field
                  when ''colour'' then coalesce((select coalesce(nullif(btrim(cv.colour_code), ''''), cv.colour_name_en) from cat_variants cv where cv.variant_id = c.old_value), c.old_value)
                  when ''design'' then coalesce((select cm.article from cat_models cm where cm.model_id = c.old_value), c.old_value) end,
                ''new_label'', case c.field
                  when ''colour'' then coalesce((select coalesce(nullif(btrim(cv.colour_code), ''''), cv.colour_name_en) from cat_variants cv where cv.variant_id = c.new_value), c.new_value)
                  when ''design'' then coalesce((select cm.article from cat_models cm where cm.model_id = c.new_value), c.new_value) end)');
  if n = d or position('''old_label''' in n) = 0 then
    raise exception 'edt_4: stk_piece_detail not patched as expected';
  end if;
  execute n;
end $do$;

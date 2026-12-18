-- Slice 5.2b step 2: the five indexes, made on production BEFORE the migration, each statement on its own (its
-- own transaction), so that the go-live itself takes no lock the till waits on. Each locks one table for writes
-- for well under a second. Safe to run twice. The migration repeats them with "if not exists".
create index if not exists cat_variants_article_key on public.cat_variants ((upper(regexp_replace(variant_id, '[\s\-]+', '', 'g'))));
create index if not exists cat_article_alias_upper on public.cat_article_alias ((upper(article)));
create index if not exists ops_ticket_lines_brand_lower on public.ops_ticket_lines ((lower(brand_raw)));
create index if not exists crm_transactions_brand_lower on public.crm_transactions ((lower(brand)));
create index if not exists crm_clients_merged_into on public.crm_clients (merged_into);

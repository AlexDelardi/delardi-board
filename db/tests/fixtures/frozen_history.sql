-- Test helper: seeding the frozen purchase history.
-- Since follow-up 5.5 (20270101_ops_w5_05_freeze_copy.sql) the table crm_purchase_history (the CRM's copy of the sales
-- until then) refuses every write, for every role, except the Catalogue load's match of its two Catalogue link
-- columns (cat_link_purchase_history); production code has no switch for it. A test that needs rows in it (a line of
-- the 2022 history, or the line an old sale left beside its ticket line) switches the two freeze triggers off as the
-- superuser, inside its own transaction, writes its invented rows, and switches them on again straight away (ENABLE
-- ALWAYS, as the migration leaves them):
--     perform pg_temp.zz_history_open();
--     insert into crm_purchase_history(...) values (...);
--     perform pg_temp.zz_history_close();
-- Everything the test then checks runs with the freeze on, as in production. A test of one of the quarantined
-- Colibri loaders (which wrote the table) opens it around the call for the same reason, and says so.
-- Include it with \ir fixtures/frozen_history.sql (from db/tests/), before the first use.
create or replace function pg_temp.zz_history_open() returns void language plpgsql as $$
begin
  alter table public.crm_purchase_history disable trigger crm_purchase_history_frozen;
  alter table public.crm_purchase_history disable trigger crm_purchase_history_frozen_truncate;
end $$;
create or replace function pg_temp.zz_history_close() returns void language plpgsql as $$
begin
  alter table public.crm_purchase_history enable always trigger crm_purchase_history_frozen;
  alter table public.crm_purchase_history enable always trigger crm_purchase_history_frozen_truncate;
end $$;
-- every row of the purchase history as one fingerprint (the count and an md5 over every column of every row): two
-- equal answers mean that not one byte of it changed in between
create or replace function pg_temp.zz_history_sum() returns text language sql as $$
  select count(*) || ':' || md5(coalesce(string_agg(md5(t::text), '' order by t.id), '')) from public.crm_purchase_history t
$$;
-- what is frozen, as one fingerprint: every column of every row except the two Catalogue link columns (cat_model_id,
-- cat_variant_id), which the Catalogue load matches again from the line's article (cat_link_purchase_history)
create or replace function pg_temp.zz_history_frozen_sum() returns text language sql as $$
  select count(*) || ':' || md5(coalesce(string_agg(md5((to_jsonb(t) - 'cat_model_id' - 'cat_variant_id')::text), '' order by t.id), ''))
    from public.crm_purchase_history t
$$;

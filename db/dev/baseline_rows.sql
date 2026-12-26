-- The rows a freshly built local test database holds, before any test runs: settings, the list of tools, the
-- task scopes, the training set, one made-up person and the one store. Every row comes from a migration in this
-- repository (db/migrations/archive/) or from the old test seed; none is copied from production.
-- Written by db/dev/refresh_baseline.sh. Do not edit by hand: a new row is added by a migration in db/migrations/.
-- Tables without rows are left out; every sequence has its line.

--
-- PostgreSQL database dump
--



SET statement_timeout = 0;
SET lock_timeout = 0;
SET idle_in_transaction_session_timeout = 0;
SET client_encoding = 'UTF8';
SET standard_conforming_strings = on;
SELECT pg_catalog.set_config('search_path', '', false);
SET check_function_bodies = false;
SET xmloption = content;
SET client_min_messages = warning;
SET row_security = off;

--
-- Data for Name: board_users; Type: TABLE DATA; Schema: public; Owner: -
--

SET SESSION AUTHORIZATION DEFAULT;

ALTER TABLE public.board_users DISABLE TRIGGER ALL;

INSERT INTO public.board_users (id, name, signin_hash, can_view_sensitive, can_view_email_suggestions, active, created_at, can_view_board, can_view_crm, can_edit_crm, can_import_crm, crm_rep_label, can_export_crm, can_view_catalogue, can_manage_catalogue, can_manage_stock, can_view_sales, can_post_sales, can_void_sales, can_manage_till, can_view_stock, can_view_cost, can_view_performance, can_view_all_cockpits, can_use_floor_tasks, can_use_backoffice_tasks, can_manage_tasks, role, can_refund_sales, can_manage_access, can_view_logins, passcode_enc, passcode_set_at, can_edit_stock, can_edit_performance, can_view_my_performance, can_view_manager_kpis, sells, can_reserve_pieces) VALUES ('48251107-f6af-477b-9b2f-d4df50abb99f', 'Alex', 'not-a-real-hash', false, false, true, '2026-12-18 09:39:12.130213+00', true, false, false, false, NULL, false, false, false, true, true, true, true, true, true, true, true, false, false, false, false, NULL, false, false, false, NULL, NULL, false, false, false, false, false, false);


ALTER TABLE public.board_users ENABLE TRIGGER ALL;

--
-- Data for Name: app_tools; Type: TABLE DATA; Schema: public; Owner: -
--

ALTER TABLE public.app_tools DISABLE TRIGGER ALL;

INSERT INTO public.app_tools (id, aliases, "position", name_en, short_en, name_ru, short_ru, desc_en, desc_ru, art, open_rights, no_right, active) VALUES ('access', '{}', 7, 'Access Management', 'Access', 'Управление доступом', 'Доступ', 'People, their rights and passcodes, and who signed in.', 'Люди, их права и коды доступа, журнал входов.', 'access.svg', '{can_manage_access}', 'grey', true);
INSERT INTO public.app_tools (id, aliases, "position", name_en, short_en, name_ru, short_ru, desc_en, desc_ru, art, open_rights, no_right, active) VALUES ('catalogue', '{}', 4, 'Catalogue', 'Catalogue', 'Каталог', 'Каталог', 'Find any piece, show it to the client, send a selection.', 'Найти любое изделие, показать клиенту, отправить подборку.', 'catalogue.webp', '{can_view_catalogue}', 'grey', true);
INSERT INTO public.app_tools (id, aliases, "position", name_en, short_en, name_ru, short_ru, desc_en, desc_ru, art, open_rights, no_right, active) VALUES ('crm', '{}', 3, 'CRM', 'CRM', 'Клиенты', 'Клиенты', 'Every client, who looks after them, and who to contact next.', 'Каждый клиент, кто его ведёт и с кем связаться следующим.', 'crm.webp', '{can_view_crm}', 'grey', true);
INSERT INTO public.app_tools (id, aliases, "position", name_en, short_en, name_ru, short_ru, desc_en, desc_ru, art, open_rights, no_right, active) VALUES ('inventory', '{stock}', 2, 'Inventory Management', 'Inventory', 'Склад', 'Склад', 'Every piece and where it is: in stock, reserved, with marketing or in transit.', 'Каждое изделие и где оно: в наличии, в резерве, в маркетинге или в пути.', 'inventory.webp', '{can_view_stock}', 'grey', true);
INSERT INTO public.app_tools (id, aliases, "position", name_en, short_en, name_ru, short_ru, desc_en, desc_ru, art, open_rights, no_right, active) VALUES ('performance', '{perf}', 6, 'Performance Dashboard', 'Performance', 'Панель показателей', 'Показатели', 'The month against plan and last year, and what explains the gap.', 'Месяц против плана и прошлого года и чем объясняется разница.', 'performance.webp', '{can_view_performance,can_view_my_performance}', 'grey', true);
INSERT INTO public.app_tools (id, aliases, "position", name_en, short_en, name_ru, short_ru, desc_en, desc_ru, art, open_rights, no_right, active) VALUES ('registry', '{sales}', 1, 'Cash Registry', 'Registry', 'Касса', 'Касса', 'Sell a piece, take payment, print the receipt, find any ticket.', 'Продать изделие, принять оплату, напечатать чек, найти любой чек.', 'registry.webp', '{can_view_sales,can_post_sales}', 'grey', true);
INSERT INTO public.app_tools (id, aliases, "position", name_en, short_en, name_ru, short_ru, desc_en, desc_ru, art, open_rights, no_right, active) VALUES ('tasks', '{}', 5, 'Task Manager', 'Tasks', 'Менеджер задач', 'Задачи', 'Who does what by when, for the boutique and the back office.', 'Кто что делает и к какому сроку, в бутике и в бэк-офисе.', 'tasks.webp', '{can_use_floor_tasks,can_use_backoffice_tasks}', 'grey', true);


ALTER TABLE public.app_tools ENABLE TRIGGER ALL;

--
-- Data for Name: cat_facet_revision; Type: TABLE DATA; Schema: public; Owner: -
--

ALTER TABLE public.cat_facet_revision DISABLE TRIGGER ALL;

INSERT INTO public.cat_facet_revision (singleton, counter, rebuilt_at, unfiltered_facets, total_models, dirty, folded) VALUES (true, 2, '2026-12-18 09:39:15.619764+00', '[{"key": "availability", "mode": "single", "options": [{"count": 0, "value": "all", "disabled": false, "metadata": null, "selected": true}], "applicable": true}, {"key": "brands", "mode": "multi", "options": [], "applicable": true}, {"key": "case_diameters_mm", "mode": "multi", "options": [{"count": 0, "value": "unspecified", "disabled": true, "metadata": null, "selected": false}], "applicable": true}, {"key": "category", "mode": "single", "options": [], "applicable": true}, {"key": "collections", "mode": "multi", "options": [], "applicable": true}, {"key": "genders", "mode": "multi", "options": [], "applicable": true}, {"key": "materials", "mode": "multi", "options": [], "applicable": true}, {"key": "movements", "mode": "multi", "options": [], "applicable": true}, {"key": "sizes", "mode": "multi", "options": [], "applicable": true}, {"key": "stone_presence", "mode": "single", "options": [], "applicable": true}, {"key": "stone_types", "mode": "multi", "options": [], "applicable": true}, {"key": "types", "mode": "multi", "options": [], "applicable": true}]', 0, true, false);


ALTER TABLE public.cat_facet_revision ENABLE TRIGGER ALL;

--
-- Data for Name: ops_stores; Type: TABLE DATA; Schema: public; Owner: -
--

ALTER TABLE public.ops_stores DISABLE TRIGGER ALL;

INSERT INTO public.ops_stores (store_id, code, name, address, active, opened_on) VALUES (1, 'BKH26', 'Delardi Boutique', 'Bukhara 26, Tashkent', true, NULL);


ALTER TABLE public.ops_stores ENABLE TRIGGER ALL;

--
-- Data for Name: crm_recompute_runs; Type: TABLE DATA; Schema: public; Owner: -
--

ALTER TABLE public.crm_recompute_runs DISABLE TRIGGER ALL;

INSERT INTO public.crm_recompute_runs (id, ran_at, as_of, trigger, clients, abc_changed, lifecycle_changed, segment_changed) VALUES (1, '2026-12-19 07:45:50.224234+00', '2026-12-19', 'daily', 0, 0, 0, 0);


ALTER TABLE public.crm_recompute_runs ENABLE TRIGGER ALL;

--
-- Data for Name: pos_settings; Type: TABLE DATA; Schema: public; Owner: -
--

ALTER TABLE public.pos_settings DISABLE TRIGGER ALL;

INSERT INTO public.pos_settings (id, mode, go_live_date, vat_pct, cash_notice_uzs, shop_address, updated_at, updated_by, shop_address_ru, shelf_vat_pct, usd_shelf_rate, main_ticket_no) VALUES (1, 'training', NULL, 0.00, 170000000, '', NULL, NULL, 'Узбекистан, Ташкент, ул. Бухара, 26 · +998 95 145 08 88', 12.00, 12500.00, 'till');


ALTER TABLE public.pos_settings ENABLE TRIGGER ALL;

--
-- Data for Name: ses_settings; Type: TABLE DATA; Schema: public; Owner: -
--

ALTER TABLE public.ses_settings DISABLE TRIGGER ALL;

INSERT INTO public.ses_settings (one, outside_limit) VALUES (true, 20);


ALTER TABLE public.ses_settings ENABLE TRIGGER ALL;

--
-- Data for Name: stk_train_stores; Type: TABLE DATA; Schema: public; Owner: -
--

ALTER TABLE public.stk_train_stores DISABLE TRIGGER ALL;

INSERT INTO public.stk_train_stores (store_id, code, name) VALUES (1, 'TRN-A', 'Training store A');
INSERT INTO public.stk_train_stores (store_id, code, name) VALUES (2, 'TRN-B', 'Training store B');


ALTER TABLE public.stk_train_stores ENABLE TRIGGER ALL;

--
-- Data for Name: stk_train_pieces; Type: TABLE DATA; Schema: public; Owner: -
--

ALTER TABLE public.stk_train_pieces DISABLE TRIGGER ALL;

INSERT INTO public.stk_train_pieces (piece_id, store_id, to_store_id, brand, serial, barcode, article, collection, model_name, colour, size, category, metal_keys, stone_keys, price_uzs, state, state_since, hold_client_id, hold_until, state_note, first_seen_at) VALUES ('00000000-0000-4000-9000-000000000001', 1, NULL, 'Training Jeweller', 'TRN-0001', '2900000000001', 'TJ-R-101', 'Aurora', 'Aurora ring', 'WG', '52', 'ring', '{white_gold}', '{diamond}', 18500000, 'in_stock', '2026-12-18 09:39:12.812887+00', NULL, NULL, NULL, '2026-12-18 09:39:12.812887+00');
INSERT INTO public.stk_train_pieces (piece_id, store_id, to_store_id, brand, serial, barcode, article, collection, model_name, colour, size, category, metal_keys, stone_keys, price_uzs, state, state_since, hold_client_id, hold_until, state_note, first_seen_at) VALUES ('00000000-0000-4000-9000-000000000002', 1, NULL, 'Training Jeweller', 'TRN-0002', '2900000000002', 'TJ-R-101', 'Aurora', 'Aurora ring', 'WG', '54', 'ring', '{white_gold}', '{diamond}', 18500000, 'in_stock', '2026-12-18 09:39:12.812887+00', NULL, NULL, NULL, '2026-12-18 09:39:12.812887+00');
INSERT INTO public.stk_train_pieces (piece_id, store_id, to_store_id, brand, serial, barcode, article, collection, model_name, colour, size, category, metal_keys, stone_keys, price_uzs, state, state_since, hold_client_id, hold_until, state_note, first_seen_at) VALUES ('00000000-0000-4000-9000-000000000003', 1, NULL, 'Training Jeweller', 'TRN-0003', '2900000000003', 'TJ-N-205', 'Aurora', 'Aurora necklace', 'YG', NULL, 'necklace', '{yellow_gold}', '{}', 42000000, 'in_stock', '2026-12-18 09:39:12.812887+00', NULL, NULL, NULL, '2026-12-18 09:39:12.812887+00');
INSERT INTO public.stk_train_pieces (piece_id, store_id, to_store_id, brand, serial, barcode, article, collection, model_name, colour, size, category, metal_keys, stone_keys, price_uzs, state, state_since, hold_client_id, hold_until, state_note, first_seen_at) VALUES ('00000000-0000-4000-9000-000000000004', 1, NULL, 'Training Jeweller', 'TRN-0004', '2900000000004', 'TJ-E-310', 'Meridian', 'Meridian earrings', 'RG', NULL, 'earrings', '{rose_gold}', '{diamond}', 27300000, 'in_stock', '2026-12-18 09:39:12.812887+00', NULL, NULL, NULL, '2026-12-18 09:39:12.812887+00');
INSERT INTO public.stk_train_pieces (piece_id, store_id, to_store_id, brand, serial, barcode, article, collection, model_name, colour, size, category, metal_keys, stone_keys, price_uzs, state, state_since, hold_client_id, hold_until, state_note, first_seen_at) VALUES ('00000000-0000-4000-9000-000000000005', 1, NULL, 'Training Jeweller', 'TRN-0005', '2900000000005', 'TJ-B-412', 'Meridian', 'Meridian bracelet', 'WG', '17', 'bracelet', '{white_gold}', '{sapphire}', 61000000, 'in_stock', '2026-12-18 09:39:12.812887+00', NULL, NULL, NULL, '2026-12-18 09:39:12.812887+00');
INSERT INTO public.stk_train_pieces (piece_id, store_id, to_store_id, brand, serial, barcode, article, collection, model_name, colour, size, category, metal_keys, stone_keys, price_uzs, state, state_since, hold_client_id, hold_until, state_note, first_seen_at) VALUES ('00000000-0000-4000-9000-000000000006', 1, NULL, 'Training Watchmaker', 'TRN-0006', '2900000000006', 'TW-4001', 'Navigator', 'Navigator 40 mm', NULL, '40', 'watch', '{steel}', '{}', 96000000, 'in_stock', '2026-12-18 09:39:12.812887+00', NULL, NULL, NULL, '2026-12-18 09:39:12.812887+00');
INSERT INTO public.stk_train_pieces (piece_id, store_id, to_store_id, brand, serial, barcode, article, collection, model_name, colour, size, category, metal_keys, stone_keys, price_uzs, state, state_since, hold_client_id, hold_until, state_note, first_seen_at) VALUES ('00000000-0000-4000-9000-000000000007', 1, NULL, 'Training Watchmaker', 'TRN-0007', '2900000000007', 'TW-4001', 'Navigator', 'Navigator 40 mm', NULL, '40', 'watch', '{steel}', '{}', 96000000, 'in_stock', '2026-12-18 09:39:12.812887+00', NULL, NULL, NULL, '2026-12-18 09:39:12.812887+00');
INSERT INTO public.stk_train_pieces (piece_id, store_id, to_store_id, brand, serial, barcode, article, collection, model_name, colour, size, category, metal_keys, stone_keys, price_uzs, state, state_since, hold_client_id, hold_until, state_note, first_seen_at) VALUES ('00000000-0000-4000-9000-000000000008', 1, NULL, 'Training Watchmaker', 'TRN-0008', '2900000000008', 'TW-3602', 'Soirée', 'Soirée 36 mm', 'RG', '36', 'watch', '{rose_gold}', '{diamond}', 248000000, 'in_stock', '2026-12-18 09:39:12.812887+00', NULL, NULL, NULL, '2026-12-18 09:39:12.812887+00');
INSERT INTO public.stk_train_pieces (piece_id, store_id, to_store_id, brand, serial, barcode, article, collection, model_name, colour, size, category, metal_keys, stone_keys, price_uzs, state, state_since, hold_client_id, hold_until, state_note, first_seen_at) VALUES ('00000000-0000-4000-9000-000000000009', 2, NULL, 'Training Jeweller', 'TRN-0009', '2900000000009', 'TJ-R-101', 'Aurora', 'Aurora ring', 'WG', '56', 'ring', '{white_gold}', '{diamond}', 18500000, 'in_stock', '2026-12-18 09:39:12.812887+00', NULL, NULL, NULL, '2026-12-18 09:39:12.812887+00');
INSERT INTO public.stk_train_pieces (piece_id, store_id, to_store_id, brand, serial, barcode, article, collection, model_name, colour, size, category, metal_keys, stone_keys, price_uzs, state, state_since, hold_client_id, hold_until, state_note, first_seen_at) VALUES ('00000000-0000-4000-9000-000000000010', 2, NULL, 'Training Jeweller', 'TRN-0010', '2900000000010', 'TJ-N-205', 'Aurora', 'Aurora necklace', 'YG', NULL, 'necklace', '{yellow_gold}', '{}', 42000000, 'in_stock', '2026-12-18 09:39:12.812887+00', NULL, NULL, NULL, '2026-12-18 09:39:12.812887+00');
INSERT INTO public.stk_train_pieces (piece_id, store_id, to_store_id, brand, serial, barcode, article, collection, model_name, colour, size, category, metal_keys, stone_keys, price_uzs, state, state_since, hold_client_id, hold_until, state_note, first_seen_at) VALUES ('00000000-0000-4000-9000-000000000011', 2, NULL, 'Training Watchmaker', 'TRN-0011', '2900000000011', 'TW-4001', 'Navigator', 'Navigator 40 mm', NULL, '40', 'watch', '{steel}', '{}', 96000000, 'in_stock', '2026-12-18 09:39:12.812887+00', NULL, NULL, NULL, '2026-12-18 09:39:12.812887+00');
INSERT INTO public.stk_train_pieces (piece_id, store_id, to_store_id, brand, serial, barcode, article, collection, model_name, colour, size, category, metal_keys, stone_keys, price_uzs, state, state_since, hold_client_id, hold_until, state_note, first_seen_at) VALUES ('00000000-0000-4000-9000-000000000012', 2, NULL, 'Training Watchmaker', 'TRN-0012', '2900000000012', 'TW-S-01', 'Navigator', 'Navigator strap', NULL, NULL, 'strap', '{}', '{}', 3200000, 'in_stock', '2026-12-18 09:39:12.812887+00', NULL, NULL, NULL, '2026-12-18 09:39:12.812887+00');


ALTER TABLE public.stk_train_pieces ENABLE TRIGGER ALL;

--
-- Data for Name: stk_train_events; Type: TABLE DATA; Schema: public; Owner: -
--

ALTER TABLE public.stk_train_events DISABLE TRIGGER ALL;

INSERT INTO public.stk_train_events (event_id, piece_id, at, from_state, to_state, reason, from_store_id, to_store_id, actor, note, actor_id) OVERRIDING SYSTEM VALUE VALUES (1, '00000000-0000-4000-9000-000000000001', '2026-12-18 09:39:12.812887+00', NULL, 'in_stock', 'training_set', NULL, 1, 'system', NULL, NULL);
INSERT INTO public.stk_train_events (event_id, piece_id, at, from_state, to_state, reason, from_store_id, to_store_id, actor, note, actor_id) OVERRIDING SYSTEM VALUE VALUES (2, '00000000-0000-4000-9000-000000000002', '2026-12-18 09:39:12.812887+00', NULL, 'in_stock', 'training_set', NULL, 1, 'system', NULL, NULL);
INSERT INTO public.stk_train_events (event_id, piece_id, at, from_state, to_state, reason, from_store_id, to_store_id, actor, note, actor_id) OVERRIDING SYSTEM VALUE VALUES (3, '00000000-0000-4000-9000-000000000003', '2026-12-18 09:39:12.812887+00', NULL, 'in_stock', 'training_set', NULL, 1, 'system', NULL, NULL);
INSERT INTO public.stk_train_events (event_id, piece_id, at, from_state, to_state, reason, from_store_id, to_store_id, actor, note, actor_id) OVERRIDING SYSTEM VALUE VALUES (4, '00000000-0000-4000-9000-000000000004', '2026-12-18 09:39:12.812887+00', NULL, 'in_stock', 'training_set', NULL, 1, 'system', NULL, NULL);
INSERT INTO public.stk_train_events (event_id, piece_id, at, from_state, to_state, reason, from_store_id, to_store_id, actor, note, actor_id) OVERRIDING SYSTEM VALUE VALUES (5, '00000000-0000-4000-9000-000000000005', '2026-12-18 09:39:12.812887+00', NULL, 'in_stock', 'training_set', NULL, 1, 'system', NULL, NULL);
INSERT INTO public.stk_train_events (event_id, piece_id, at, from_state, to_state, reason, from_store_id, to_store_id, actor, note, actor_id) OVERRIDING SYSTEM VALUE VALUES (6, '00000000-0000-4000-9000-000000000006', '2026-12-18 09:39:12.812887+00', NULL, 'in_stock', 'training_set', NULL, 1, 'system', NULL, NULL);
INSERT INTO public.stk_train_events (event_id, piece_id, at, from_state, to_state, reason, from_store_id, to_store_id, actor, note, actor_id) OVERRIDING SYSTEM VALUE VALUES (7, '00000000-0000-4000-9000-000000000007', '2026-12-18 09:39:12.812887+00', NULL, 'in_stock', 'training_set', NULL, 1, 'system', NULL, NULL);
INSERT INTO public.stk_train_events (event_id, piece_id, at, from_state, to_state, reason, from_store_id, to_store_id, actor, note, actor_id) OVERRIDING SYSTEM VALUE VALUES (8, '00000000-0000-4000-9000-000000000008', '2026-12-18 09:39:12.812887+00', NULL, 'in_stock', 'training_set', NULL, 1, 'system', NULL, NULL);
INSERT INTO public.stk_train_events (event_id, piece_id, at, from_state, to_state, reason, from_store_id, to_store_id, actor, note, actor_id) OVERRIDING SYSTEM VALUE VALUES (9, '00000000-0000-4000-9000-000000000009', '2026-12-18 09:39:12.812887+00', NULL, 'in_stock', 'training_set', NULL, 2, 'system', NULL, NULL);
INSERT INTO public.stk_train_events (event_id, piece_id, at, from_state, to_state, reason, from_store_id, to_store_id, actor, note, actor_id) OVERRIDING SYSTEM VALUE VALUES (10, '00000000-0000-4000-9000-000000000010', '2026-12-18 09:39:12.812887+00', NULL, 'in_stock', 'training_set', NULL, 2, 'system', NULL, NULL);
INSERT INTO public.stk_train_events (event_id, piece_id, at, from_state, to_state, reason, from_store_id, to_store_id, actor, note, actor_id) OVERRIDING SYSTEM VALUE VALUES (11, '00000000-0000-4000-9000-000000000011', '2026-12-18 09:39:12.812887+00', NULL, 'in_stock', 'training_set', NULL, 2, 'system', NULL, NULL);
INSERT INTO public.stk_train_events (event_id, piece_id, at, from_state, to_state, reason, from_store_id, to_store_id, actor, note, actor_id) OVERRIDING SYSTEM VALUE VALUES (12, '00000000-0000-4000-9000-000000000012', '2026-12-18 09:39:12.812887+00', NULL, 'in_stock', 'training_set', NULL, 2, 'system', NULL, NULL);


ALTER TABLE public.stk_train_events ENABLE TRIGGER ALL;

--
-- Data for Name: tsk_scopes; Type: TABLE DATA; Schema: public; Owner: -
--

ALTER TABLE public.tsk_scopes DISABLE TRIGGER ALL;

INSERT INTO public.tsk_scopes (scope_id, ribbon, slug, name_en, name_ru, sort_order) VALUES (1, 'floor', 'operations', 'Operations', 'Операции', 1);
INSERT INTO public.tsk_scopes (scope_id, ribbon, slug, name_en, name_ru, sort_order) VALUES (2, 'floor', 'crm', 'CRM', 'CRM', 2);
INSERT INTO public.tsk_scopes (scope_id, ribbon, slug, name_en, name_ru, sort_order) VALUES (3, 'floor', 'brand', 'Brand', 'Бренды', 3);
INSERT INTO public.tsk_scopes (scope_id, ribbon, slug, name_en, name_ru, sort_order) VALUES (4, 'floor', 'aftersales', 'Aftersales', 'Сервис', 4);
INSERT INTO public.tsk_scopes (scope_id, ribbon, slug, name_en, name_ru, sort_order) VALUES (5, 'floor', 'sales', 'Sales', 'Продажи', 5);
INSERT INTO public.tsk_scopes (scope_id, ribbon, slug, name_en, name_ru, sort_order) VALUES (11, 'backoffice', 'marketing', 'Marketing', 'Маркетинг', 1);
INSERT INTO public.tsk_scopes (scope_id, ribbon, slug, name_en, name_ru, sort_order) VALUES (12, 'backoffice', 'retail', 'Retail', 'Ритейл', 2);
INSERT INTO public.tsk_scopes (scope_id, ribbon, slug, name_en, name_ru, sort_order) VALUES (13, 'backoffice', 'operations', 'Operations', 'Операции', 3);
INSERT INTO public.tsk_scopes (scope_id, ribbon, slug, name_en, name_ru, sort_order) VALUES (14, 'backoffice', 'steering', 'Company Steering', 'Управление компанией', 4);


ALTER TABLE public.tsk_scopes ENABLE TRIGGER ALL;

--
-- Name: acc_log_log_id_seq; Type: SEQUENCE SET; Schema: public; Owner: -
--

SELECT pg_catalog.setval('public.acc_log_log_id_seq', 1, false);


--
-- Name: app_news_id_seq; Type: SEQUENCE SET; Schema: public; Owner: -
--

SELECT pg_catalog.setval('public.app_news_id_seq', 1, false);


--
-- Name: auth_attempts_id_seq; Type: SEQUENCE SET; Schema: public; Owner: -
--

SELECT pg_catalog.setval('public.auth_attempts_id_seq', 1, false);


--
-- Name: cat_fold_log_id_seq; Type: SEQUENCE SET; Schema: public; Owner: -
--

SELECT pg_catalog.setval('public.cat_fold_log_id_seq', 1, false);


--
-- Name: cat_folds_fold_id_seq; Type: SEQUENCE SET; Schema: public; Owner: -
--

SELECT pg_catalog.setval('public.cat_folds_fold_id_seq', 1, false);


--
-- Name: cat_import_runs_id_seq; Type: SEQUENCE SET; Schema: public; Owner: -
--

SELECT pg_catalog.setval('public.cat_import_runs_id_seq', 1, false);


--
-- Name: cat_photos_id_seq; Type: SEQUENCE SET; Schema: public; Owner: -
--

SELECT pg_catalog.setval('public.cat_photos_id_seq', 1, false);


--
-- Name: cat_pieces_id_seq; Type: SEQUENCE SET; Schema: public; Owner: -
--

SELECT pg_catalog.setval('public.cat_pieces_id_seq', 1, false);


--
-- Name: cat_reports_id_seq; Type: SEQUENCE SET; Schema: public; Owner: -
--

SELECT pg_catalog.setval('public.cat_reports_id_seq', 1, false);


--
-- Name: crm_client_dld_seq; Type: SEQUENCE SET; Schema: public; Owner: -
--

SELECT pg_catalog.setval('public.crm_client_dld_seq', 1, false);


--
-- Name: crm_client_prs_seq; Type: SEQUENCE SET; Schema: public; Owner: -
--

SELECT pg_catalog.setval('public.crm_client_prs_seq', 1, false);


--
-- Name: crm_contacts_id_seq; Type: SEQUENCE SET; Schema: public; Owner: -
--

SELECT pg_catalog.setval('public.crm_contacts_id_seq', 1, false);


--
-- Name: crm_events_id_seq; Type: SEQUENCE SET; Schema: public; Owner: -
--

SELECT pg_catalog.setval('public.crm_events_id_seq', 1, false);


--
-- Name: crm_export_log_id_seq; Type: SEQUENCE SET; Schema: public; Owner: -
--

SELECT pg_catalog.setval('public.crm_export_log_id_seq', 1, false);


--
-- Name: crm_import_batches_id_seq; Type: SEQUENCE SET; Schema: public; Owner: -
--

SELECT pg_catalog.setval('public.crm_import_batches_id_seq', 1, false);


--
-- Name: crm_import_changes_id_seq; Type: SEQUENCE SET; Schema: public; Owner: -
--

SELECT pg_catalog.setval('public.crm_import_changes_id_seq', 1, false);


--
-- Name: crm_important_dates_id_seq; Type: SEQUENCE SET; Schema: public; Owner: -
--

SELECT pg_catalog.setval('public.crm_important_dates_id_seq', 1, false);


--
-- Name: crm_merge_log_id_seq; Type: SEQUENCE SET; Schema: public; Owner: -
--

SELECT pg_catalog.setval('public.crm_merge_log_id_seq', 1, false);


--
-- Name: crm_missed_demand_id_seq; Type: SEQUENCE SET; Schema: public; Owner: -
--

SELECT pg_catalog.setval('public.crm_missed_demand_id_seq', 1, false);


--
-- Name: crm_recompute_runs_id_seq; Type: SEQUENCE SET; Schema: public; Owner: -
--

SELECT pg_catalog.setval('public.crm_recompute_runs_id_seq', 1, true);


--
-- Name: crm_sales_reps_id_seq; Type: SEQUENCE SET; Schema: public; Owner: -
--

SELECT pg_catalog.setval('public.crm_sales_reps_id_seq', 1, false);


--
-- Name: crm_telegram_chats_id_seq; Type: SEQUENCE SET; Schema: public; Owner: -
--

SELECT pg_catalog.setval('public.crm_telegram_chats_id_seq', 1, false);


--
-- Name: crm_transactions_id_seq; Type: SEQUENCE SET; Schema: public; Owner: -
--

SELECT pg_catalog.setval('public.crm_transactions_id_seq', 1, true);


--
-- Name: crm_value_mappings_id_seq; Type: SEQUENCE SET; Schema: public; Owner: -
--

SELECT pg_catalog.setval('public.crm_value_mappings_id_seq', 1, false);


--
-- Name: ops_colibri_diffs_diff_id_seq; Type: SEQUENCE SET; Schema: public; Owner: -
--

SELECT pg_catalog.setval('public.ops_colibri_diffs_diff_id_seq', 1, false);


--
-- Name: ops_link_runs_run_id_seq; Type: SEQUENCE SET; Schema: public; Owner: -
--

SELECT pg_catalog.setval('public.ops_link_runs_run_id_seq', 1, false);


--
-- Name: ops_piece_changes_change_id_seq; Type: SEQUENCE SET; Schema: public; Owner: -
--

SELECT pg_catalog.setval('public.ops_piece_changes_change_id_seq', 1, false);


--
-- Name: ops_piece_codes_code_id_seq; Type: SEQUENCE SET; Schema: public; Owner: -
--

SELECT pg_catalog.setval('public.ops_piece_codes_code_id_seq', 1, false);


--
-- Name: ops_piece_events_event_id_seq; Type: SEQUENCE SET; Schema: public; Owner: -
--

SELECT pg_catalog.setval('public.ops_piece_events_event_id_seq', 1, false);


--
-- Name: ops_receipts_receipt_id_seq; Type: SEQUENCE SET; Schema: public; Owner: -
--

SELECT pg_catalog.setval('public.ops_receipts_receipt_id_seq', 1, false);


--
-- Name: ops_review_review_id_seq; Type: SEQUENCE SET; Schema: public; Owner: -
--

SELECT pg_catalog.setval('public.ops_review_review_id_seq', 1, false);


--
-- Name: ops_temp_serial_seq; Type: SEQUENCE SET; Schema: public; Owner: -
--

SELECT pg_catalog.setval('public.ops_temp_serial_seq', 1, false);


--
-- Name: ops_ticket_payments_payment_id_seq; Type: SEQUENCE SET; Schema: public; Owner: -
--

SELECT pg_catalog.setval('public.ops_ticket_payments_payment_id_seq', 1, false);


--
-- Name: perf_basis_rules_rule_id_seq; Type: SEQUENCE SET; Schema: public; Owner: -
--

SELECT pg_catalog.setval('public.perf_basis_rules_rule_id_seq', 1, false);


--
-- Name: perf_input_log_log_id_seq; Type: SEQUENCE SET; Schema: public; Owner: -
--

SELECT pg_catalog.setval('public.perf_input_log_log_id_seq', 1, false);


--
-- Name: perf_manager_cards_card_id_seq; Type: SEQUENCE SET; Schema: public; Owner: -
--

SELECT pg_catalog.setval('public.perf_manager_cards_card_id_seq', 1, false);


--
-- Name: perf_schemes_scheme_id_seq; Type: SEQUENCE SET; Schema: public; Owner: -
--

SELECT pg_catalog.setval('public.perf_schemes_scheme_id_seq', 1, false);


--
-- Name: perf_seller_rules_rule_id_seq; Type: SEQUENCE SET; Schema: public; Owner: -
--

SELECT pg_catalog.setval('public.perf_seller_rules_rule_id_seq', 1, false);


--
-- Name: pos_drafts_draft_id_seq; Type: SEQUENCE SET; Schema: public; Owner: -
--

SELECT pg_catalog.setval('public.pos_drafts_draft_id_seq', 1, false);


--
-- Name: pos_settings_log_id_seq; Type: SEQUENCE SET; Schema: public; Owner: -
--

SELECT pg_catalog.setval('public.pos_settings_log_id_seq', 1, false);


--
-- Name: pos_ticket_no_seq; Type: SEQUENCE SET; Schema: public; Owner: -
--

SELECT pg_catalog.setval('public.pos_ticket_no_seq', 1, false);


--
-- Name: pos_training_no_seq; Type: SEQUENCE SET; Schema: public; Owner: -
--

SELECT pg_catalog.setval('public.pos_training_no_seq', 1, false);


--
-- Name: sec_notices_id_seq; Type: SEQUENCE SET; Schema: public; Owner: -
--

SELECT pg_catalog.setval('public.sec_notices_id_seq', 1, false);


--
-- Name: ses_devices_id_seq; Type: SEQUENCE SET; Schema: public; Owner: -
--

SELECT pg_catalog.setval('public.ses_devices_id_seq', 1, false);


--
-- Name: stk_train_events_event_id_seq; Type: SEQUENCE SET; Schema: public; Owner: -
--

SELECT pg_catalog.setval('public.stk_train_events_event_id_seq', 12, true);


--
-- Name: tsk_checklist_item_id_seq; Type: SEQUENCE SET; Schema: public; Owner: -
--

SELECT pg_catalog.setval('public.tsk_checklist_item_id_seq', 1, false);


--
-- Name: tsk_comments_comment_id_seq; Type: SEQUENCE SET; Schema: public; Owner: -
--

SELECT pg_catalog.setval('public.tsk_comments_comment_id_seq', 1, false);


--
-- Name: tsk_log_log_id_seq; Type: SEQUENCE SET; Schema: public; Owner: -
--

SELECT pg_catalog.setval('public.tsk_log_log_id_seq', 1, false);


--
-- Name: usage_logins_id_seq; Type: SEQUENCE SET; Schema: public; Owner: -
--

SELECT pg_catalog.setval('public.usage_logins_id_seq', 1, false);


--
-- Name: write_log_id_seq; Type: SEQUENCE SET; Schema: public; Owner: -
--

SELECT pg_catalog.setval('public.write_log_id_seq', 1, false);


--
-- PostgreSQL database dump complete
--



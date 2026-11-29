# Stock upload statuses, release 1 — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** The Stock Import file takes a status per row (in stock / in transit), creates designs the Catalogue does not have, pieces in transit can be marked arrived by the team, and the till search stops showing pieces that are not in the boutique.

**Architecture:** Everything stays inside the existing path: the browser reads the workbook and sends `{row, colibri, extra}` rows to stock-api `import`, which calls `stk_import(p, actor, apply)`. New behaviour is added in SQL (`stk_import` and helpers, a new `ops_arrive`), with thin additions to stock-api, the Stock pages, catalogue-api and the Catalogue page for the "new" mark. No new tables.

**Tech Stack:** Postgres (plpgsql, migrations in `db/migrations`, tests in `db/tests` run by `db/dev/run_sql_tests.sh <prefix>`), Supabase edge functions (Deno, `stock/src/api/index.ts`, `catalogue/src/api/index.ts`), plain JS pages built by `python3 build.py`, page tests `NODE_PATH=/opt/npm-tools/node_modules node qa/test.js`.

**Spec:** `docs/specs/2026-11-29-stock-upload-statuses-design.md` (approved by Alex, 29 Nov 2026). Releases 2 (photos) and 3 (to order) get their own plans.

## Global Constraints

- Public repository: fixtures use invented brands, references and serials (prefix `ZZ`), never real ones.
- Every upload is previewed first; `p_apply` loads nothing while any row is in error (unchanged rule).
- Rights: upload and "Arrived" need `manage_stock`; clearing the "new" mark needs `manage_catalogue`.
- An empty Status cell means in stock, so files made before this change load exactly as before.
- `To order` is not part of this release: a row with that status is an error `status_later`.
- New SQL functions: `security definer`, `set search_path = public, pg_temp`, execute revoked from `public, anon, authenticated`.
- Production order when Alex says go: database, then API, then merge. Nothing here is applied to production by the implementer.
- Page copy: every new English string gets its Russian pair in the page's `RU` map.

## Review Focus

- A file loaded twice must not create in-transit pieces twice, with or without serials.
- A serial typed at "Arrived" that another live piece of the brand already has must be refused, not create a duplicate.
- A new design whose reference equals an existing `model_id` of another brand must not overwrite or attach to that design.
- A brand typed in a different case or with extra spaces must reuse the Catalogue's spelling, not create a second brand.
- A piece in transit must never be returned by the till search, including by exact serial or barcode scan.

---

### Task 1: Status on a row; pieces in transit, with or without a serial

**Files:**
- Create: `db/migrations/20261204_upl_1_status.sql`
- Test: `db/tests/upl_t1_status.sql`

**Interfaces:**
- Produces: `stk_row_status(r jsonb) returns text` — `'in_stock' | 'in_transit'`; raises `'bad_status'` or `'status_later'`.
- Produces: columns `ops_pieces.serial_pending boolean not null default false`, `ops_pieces.shipment text`, `ops_pieces.arrived_on date`; sequence `ops_temp_serial_seq`.
- Produces: `stk_import` preview rows with `status: 'create'` now carry `state` (`in_stock` | `in_transit`) and `serial_pending` (bool); summary gains `in_transit` (count of rows that will create a piece in transit).
- Consumes: `stk_cell`, `stk_row_design`, `stk_row_price`, `stk_import_row`, `ops_brand_key` (existing, `db/migrations/20261129_reg_5_import_create.sql`).

- [ ] **Step 1: Write the failing tests** in `db/tests/upl_t1_status.sql`, following the fixture style of `db/tests/reg_t5_import_create.sql` (one known design `ZZ-UPL-A` with one colour, actor with `manage_stock`):

```sql
-- status parsing
assert stk_row_status('{"extra":{}}') = 'in_stock';
assert stk_row_status('{"extra":{"status":" В пути "}}') = 'in_transit';
assert stk_row_status('{"extra":{"status":"in transit"}}') = 'in_transit';
assert stk_row_status('{"extra":{"status":"В наличии"}}') = 'in_stock';
-- 'To order' / 'Под заказ' raises status_later; 'xyz' raises bad_status (assert via exception blocks)

-- in transit with a serial: created as in_transit, event reason 'shipped', shipped_on and shipment kept
res := stk_import(file(row(brand, 'ZZ-UPL-A', 'ZZ.UPL.0001', '{"status":"В пути","shipment":"ZZ-SHIP-1","shipped_on":"2026-11-20"}')), actor, true);
assert (select state = 'in_transit' and shipment = 'ZZ-SHIP-1' and shipped_on = date '2026-11-20' and not serial_pending
          from ops_pieces where serial = 'ZZ.UPL.0001');

-- in transit without a serial: two rows, same shipment/reference/size -> two pieces, serial like 'T-%', serial_pending
res := stk_import(file(row_noserial x 2, shipment 'ZZ-SHIP-2'), actor, false);
assert res->'summary'->>'error' = '0' and res->'summary'->>'in_transit' = '2';
res := stk_import(same file, actor, true);
assert (select count(*) = 2 from ops_pieces where shipment = 'ZZ-SHIP-2' and serial_pending and serial like 'T-%' and state = 'in_transit');
-- loading the same file again creates nothing
res := stk_import(same file, actor, true);
assert (select count(*) = 2 from ops_pieces where shipment = 'ZZ-SHIP-2');
-- the same file with three such rows creates one more
-- a row without a serial and without status in transit: error no_serial (as today)
-- a row without a serial in transit and without shipment: error no_shipment
-- a row with status in stock and a serial we do not hold: state in_stock, event reason 'arrived' (unchanged)
```

- [ ] **Step 2: Run to see it fail**

Run: `db/dev/run_sql_tests.sh upl_`
Expected: FAIL, `function stk_row_status(jsonb) does not exist`

- [ ] **Step 3: Write the migration**
  - `alter table ops_pieces add column serial_pending …, shipment text, arrived_on date; create sequence ops_temp_serial_seq;`
  - Add `'shipped'` to `ops_piece_events_reason_check`.
  - `stk_row_status`: reads `stk_cell(r->'extra'->>'status')`, lower-cased and single-spaced. `null`, `в наличии`, `in stock` → `in_stock`; `в пути`, `in transit` → `in_transit`; `под заказ`, `to order` → raise `status_later`; else raise `bad_status`.
  - `stk_import` (copy the function from `20261129_reg_5_import_create.sql` and change it):
    - pass 1: status errors add `{"code":"bad_status"}` / `{"code":"status_later"}`; `no_serial` only when status is `in_stock`; in transit without serial needs `extra.shipment`, else `{"code":"no_shipment"}`; `extra.shipped_on` validated like the other dates (`bad_date`).
    - serial-less rows are grouped by (brand key, shipment, normalised reference, `Код цвета`, `Размер`); with `n_file` rows in a group and `n_have` live pieces `where serial_pending and shipment = … ` on the same design, colour and size, the first `n_have` rows are `same`, the rest `create`.
    - `create` rows insert with `state = stk_row_status(r)`; serial-less ones get `serial = 'T-' || lpad(nextval('ops_temp_serial_seq')::text, 6, '0')`, `serial_pending = true`; event reason `'shipped'` for in transit, `'arrived'` for in stock; `shipment`, `shipped_on` from the row.
    - a design the Catalogue does not have still goes to `pending` in this task (Task 2 changes that).

- [ ] **Step 4: Run the tests**

Run: `db/dev/run_sql_tests.sh upl_ && db/dev/run_sql_tests.sh stk_ && db/dev/run_sql_tests.sh reg_`
Expected: all PASS (old import tests untouched).

- [ ] **Step 5: Commit** `git add db/migrations/20261204_upl_1_status.sql db/tests/upl_t1_status.sql && git commit -m "Stock upload: a status per row; pieces in transit, with or without a serial"`

### Task 2: The upload creates a design the Catalogue does not have

**Files:**
- Create: `db/migrations/20261204_upl_2_new_design.sql`
- Test: `db/tests/upl_t2_new_design.sql`

**Interfaces:**
- Produces: `cat_models.is_new boolean not null default false`, `cat_models.new_since timestamptz`, `cat_models.new_by text`.
- Produces: `stk_new_design(p_brand text, p_article text, r jsonb, p_actor text, p_apply boolean) returns jsonb` — `{model_id, variant_id, new_brand}` or `{errors:[…]}`; with `p_apply` it inserts the model and variant.
- Produces: `cat_clear_new(p_model text, p_actor text) returns void` (needs `manage_catalogue`).
- Produces: preview `create` rows gain `new_design: true` and `new_brand: true|false`; summary gains `new_designs`, `new_brands` (distinct counts).
- Consumes: `stk_row_design` reason `no_design`; the rebuild calls at the end of `cat_load` (`cat_rebuild_search`, `cat_rebuild_facets`, `cat_rebuild_facets_v2_safe`); `cat_refresh_stock(text[])`.

- [ ] **Step 1: Write the failing tests**

```sql
-- unknown reference of a known brand, category given: preview says create + new_design, not new_brand
res := stk_import(file(row('Zz Maison', 'ZZ-NEW-1', 'ZZ.NEW.0001', '{"status":"В пути","category":"Кольцо","model_name":"Zz Aurora ring","collection":"Zz Aurora"}', colour 'WG')), actor, false);
assert res->'rows'->0->>'status' = 'create' and (res->'rows'->0->>'new_design')::bool and not (res->'rows'->0->>'new_brand')::bool;
-- applied: model, variant, piece exist; the model is marked new; the Catalogue counts it in transit
perform stk_import(same, actor, true);
assert (select is_new and brand = 'Zz Maison' and category = 'jewellery' and retail_category = 'ring' and model_name = 'Zz Aurora ring' and qty_transit = 1
          from cat_models where model_id = 'ZZ-NEW-1');
assert exists (select 1 from cat_variants where variant_id = 'ZZ-NEW-1-WG' and model_id = 'ZZ-NEW-1');
-- brand typed 'zz  maison' reuses 'Zz Maison'
-- a brand nothing has: new_brand true, brand stored as typed (trimmed, single spaces)
-- no category on a new design: error design_needs_category, nothing created
-- a category word nothing maps: error bad_category
-- reference equal to another brand's model_id: model_id becomes reference || '~' || ops_brand_key(brand); the other design untouched
-- two rows of the same new reference, colours WG and YG: one model, two variants, variant_count = 2
-- 'Часы' -> category watch / retail watch; 'Ремешок' -> accessory / strap
-- cat_clear_new by an actor without manage_catalogue raises; with it, is_new becomes false
-- the new design is found by the catalogue search text (search_text contains 'aurora')
```

- [ ] **Step 2: Run to see it fail**

Run: `db/dev/run_sql_tests.sh upl_`
Expected: FAIL on `new_design`

- [ ] **Step 3: Implement**
  - Category words → `retail_category` (English and Russian, case-blind): ring/кольцо, necklace/колье/подвеска/pendant, earrings/серьги, bracelet/браслет, cufflinks/запонки, watch/часы, strap/ремешок, clasp/застёжка/застежка. `category` = `watch` for watch, `accessory` for strap and clasp, else `jewellery`.
  - `model_id` = the reference as typed (trimmed); if taken by another brand, `reference || '~' || ops_brand_key(brand)`. `variant_id` = `model_id || '-' || upper(Код цвета)` when the row has a colour code, else `model_id`. Variant `colour_code`, `colour_name_ru` from the Colibri colour cells; `sources = '{upload}'`, `confidence = 'low'`.
  - `model_name` from `extra.model_name`, `collection` from `extra.collection` (both optional); `brand_raw = array[brand]`.
  - In `stk_import`: when `stk_row_design` returns `no_design`, call `stk_new_design(…, false)` in pass 1 (errors go to the row; a later row of the same file for the same new reference must see it as the same design — keep the file's new designs in a temp table for the call) and `stk_new_design(…, true)` in pass 2 before inserting the piece. `design_unclear` and `colour_unclear` still wait, as today.
  - After pass 2, when any design was created: run the three rebuilds and `cat_refresh_stock` for the new models.
  - `cat_clear_new`: sets `is_new = false`; raises `'Your account cannot change the catalogue.'` without the right.

- [ ] **Step 4: Run** `db/dev/run_sql_tests.sh upl_ && db/dev/run_sql_tests.sh cat_ && db/dev/run_sql_tests.sh stk_` — Expected: all PASS.

- [ ] **Step 5: Commit** `git commit -m "Stock upload: a row creates a design the Catalogue does not have, marked new"`

### Task 3: "Arrived"

**Files:**
- Create: `db/migrations/20261204_upl_3_arrive.sql`
- Test: `db/tests/upl_t3_arrive.sql`

**Interfaces:**
- Produces: `ops_arrive(p_piece uuid, p_actor text, p_serial text default null) returns jsonb` — `{piece_id, serial}`.
- Changes: `stk_piece_arrived(uuid)` returns `coalesce(receipt arrival date, receipt invoice date, ops_pieces.arrived_on)`.
- Changes: `stk_import`, a row with status in stock whose serial is on a piece in transit → that piece arrives (preview status `update` with `arrives: true`; summary `arrived`).

- [ ] **Step 1: Failing tests**

```sql
-- piece in transit with a serial: arrives, state in_stock, arrived_on = current_date, event in_transit -> in_stock 'arrived' 'manual'
-- serial_pending piece: ops_arrive without p_serial raises 'serial needed'; with 'ZZ.ARR.0009' sets it, serial_pending false
-- p_serial that a live piece of the brand already has: raises 'serial already on file'
-- a piece not in transit: raises
-- actor without manage_stock: raises
-- stk_piece_arrived(piece) = current_date afterwards
-- upload row (in stock) for a serial that is in transit: preview arrives true; applied -> in_stock
-- upload row (in stock, with serial) for shipment+reference+colour+size of a serial_pending piece and extra.shipment given: that piece takes the serial and arrives (no second piece)
```

- [ ] **Step 2: Run** `db/dev/run_sql_tests.sh upl_` — Expected: FAIL, `ops_arrive` does not exist.
- [ ] **Step 3: Implement.** `ops_arrive` locks the piece, checks the right and the state, sets the serial when pending (uniqueness against `ops_pieces_live_serial` checked first, with the plain message above), then updates state, `state_since`, `arrived_on`, and writes the event. It does not go through `ops_move_state` (that function's allowed moves stay as they are).
- [ ] **Step 4: Run** `db/dev/run_sql_tests.sh upl_ && db/dev/run_sql_tests.sh stk_ && db/dev/run_sql_tests.sh reg_` — Expected: PASS.
- [ ] **Step 5: Commit** `git commit -m "Stock: a piece in transit can be marked arrived, by hand or by the upload"`

### Task 4: The till search shows only what is in the boutique

**Files:**
- Create: `db/migrations/20261204_upl_4_till_search.sql`
- Test: `db/tests/upl_t4_till_search.sql`

**Interfaces:**
- Changes: `pos_search_pieces(p_q text, p_mode text)` — pieces whose state is `in_transit` or `not_received` are left out of the result, for every kind of match (barcode, exact serial, words). Other states keep today's behaviour.

- [ ] **Step 1: Failing test:** a piece in transit is not returned by its exact serial, its barcode, or its reference; a reserved piece with the same reference is returned with `sellable = false`; `pos_post_sale` with the in-transit piece's id still raises `is not in stock`.
- [ ] **Step 2: Run** `db/dev/run_sql_tests.sh upl_` — Expected: FAIL (the piece is returned).
- [ ] **Step 3: Implement** by patching the function text (`pg_get_functiondef` + `replace`, with a guard that the patch landed, as `20261129_reg_5_import_create.sql` does for `stk_apply_pending`): add `and o.state not in ('in_transit', 'not_received')` to the final select over `v_ids`.
- [ ] **Step 4: Run** `db/dev/run_sql_tests.sh upl_ && db/dev/run_sql_tests.sh pos_` — Expected: PASS.
- [ ] **Step 5: Commit** `git commit -m "Till: pieces that are not in the boutique no longer appear in the search"`

### Task 5: APIs

**Files:**
- Modify: `stock/src/api/index.ts` (version comment, new action)
- Modify: `catalogue/src/api/index.ts` (`LIST_COLUMNS`, model read, new action)
- Test: `stock/src/qa/test.js`, `catalogue/src/qa/test.js` mock rights/actions tables

**Interfaces:**
- Produces: stock-api action `arrive` `{piece_id, serial?}` → `rpc("ops_arrive", {p_piece, p_actor, p_serial})`; listed with the actions that need the manage right; training mode refuses it like `set_state` does for real pieces.
- Produces: catalogue-api: `is_new` in `LIST_COLUMNS` and in the model payload; action `clear_new` `{model_id}` → `rpc("cat_clear_new", …)`, manage-catalogue right.
- `import` needs no change: rows already travel as `{row, colibri, extra}`.

- [ ] **Step 1:** add the two actions and the column; bump the header version notes in both files.
- [ ] **Step 2:** `cd stock/src && python3 build.py && NODE_PATH=/opt/npm-tools/node_modules node qa/test.js`; same in `catalogue/src` — Expected: existing checks PASS.
- [ ] **Step 3: Commit** `git commit -m "APIs: arrive, clear the new mark, is_new on designs"`

### Task 6: Pages

**Files:**
- Modify: `stock/src/import.js`, `stock/src/piece.js`, `stock/src/list.js` (temporary serial shown as "no serial yet")
- Modify: `catalogue/src/app.js` (the mark on cards and on the design page; "Details complete" button)
- Test: `stock/src/qa/test.js`, `catalogue/src/qa/test.js`

**Interfaces:**
- Consumes: Task 1–3 preview fields (`state`, `serial_pending`, `new_design`, `new_brand`, `arrives`; summary `in_transit`, `new_designs`, `new_brands`, `arrived`), stock-api `arrive`, catalogue-api `is_new`, `clear_new`.

- [ ] **Step 1: Failing page checks** (mock API as the existing tests do):
  - Import: the template download has the headings `Статус`, `Поставка`, `Дата отгрузки`, `Название модели`, `Коллекция` after the existing ones; a file with only `Бренд`, `Артикул` filled and `Статус = В пути` is sent (no "headings missing" for `Серийный номер` cells being empty — the heading must still exist); a preview row with `new_design` shows "New design"; `new_brand` shows the warning "New brand: {b}. Check the spelling."; the summary line names pieces in transit and new designs; error codes `bad_status`, `status_later`, `no_shipment`, `design_needs_category`, `bad_category` have texts in both languages.
  - Piece page: a piece in transit shows an **Arrived** button for the manage right only; with `serial_pending` the form asks for the serial and refuses an empty one; success redraws the panel as in stock.
  - Stock list: a `serial_pending` piece shows "No serial yet" instead of `T-000123` (the T-number stays searchable).
  - Catalogue: a card and the design page of an `is_new` design show the mark "New — details incomplete"; the manage-catalogue right sees "Details complete", which calls `clear_new` and removes the mark.
- [ ] **Step 2: Run** the two `qa/test.js` — Expected: the new checks FAIL.
- [ ] **Step 3: Implement.** `UPLOAD_OURS` gains `["Статус","status"], ["Поставка","shipment"], ["Дата отгрузки","shipped_on"], ["Название модели","model_name"], ["Коллекция","collection"]` (`shipped_on` goes through `uploadDate`). Help text on the Import screen: one sentence each on the status values, on serial-less rows needing a shipment, and that a design the Catalogue does not know is created and needs a category. Marks use the kit's existing tag styles (`info`).
- [ ] **Step 4: Run** both page suites, `node qa/kit.cjs`, `python3 qa/check-builds.py` — Expected: PASS.
- [ ] **Step 5: Commit** `git commit -m "Stock and Catalogue pages: status in the upload, Arrived, the new-design mark"`

### Task 7: Wrap-up

- [ ] Update `README.md` (Stock import section) and `stock/src/README.md`: the status column, serial-less transit, new designs, Arrived.
- [ ] Run everything: `/tmp/alltests.sh` (all DB suites), both page suites, `node qa/kit.cjs`, `node qa/hub.cjs`, `node qa/home-tools.cjs`, `python3 qa/check-builds.py`. Expected: no FAIL (`qa/ui-foundations.cjs` fails on main already and is out of scope).
- [ ] Refresh `db/schema.sql` the way earlier migrations in this repo did.
- [ ] Open the PR against `main` with `gh api repos/AlexDelardi/delardi-board/pulls …`; read the review comments before any merge. Production waits for Alex's go, in the order database → API → merge.

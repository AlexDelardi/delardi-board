# "To order" designs in the Catalogue (release 3) — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A row with status "Под заказ" in the Stock upload file puts a design in the Catalogue as orderable (a mark on the design's colour, no piece), with its details filled from the file; the Catalogue filters, labels and prices it as "To order". Also (owner, 30 Nov): the Stock tool shows the design's photo on the list and the piece sheet for every viewer.

**Architecture:** The mark lives on `cat_variants` (per colour) and is mirrored on `cat_models` for the list. `stk_import` learns two more row statuses and never creates a piece for them. File details go through the existing `cat_overlay` → `cat_apply_overlay()` path, only into empty fields. The Catalogue's two filter engines (page-side list filters in catalogue-api, and the server-side `cat_filter_v2`) both learn the availability value `order`. Stock photos reuse the existing `photos` action and add one thumbnail value to the list rows.

**Tech Stack:** Postgres (plpgsql; `db/migrations`, `db/tests`, `db/dev/run_sql_tests.sh <prefix>`; a test passes on exit 0 and a line `select '<name> ok' as result;` before `rollback;`), Supabase edge functions (Deno; `catalogue/src/api/index.ts` + `filter-v2.ts`, `stock/src/api/index.ts`), plain JS pages built by `cd <tool>/src && python3 build.py`, page tests `NODE_PATH=/opt/npm-tools/node_modules node qa/test.js`.

**Spec:** `docs/specs/2026-11-30-catalogue-to-order-design.md` (approved 30 Nov 2026).

## Global Constraints

- Public repository: fixtures use invented brands, references, serials and people (prefix `ZZ`), never real ones.
- A to-order design is never stock: no `ops_pieces` row is created for a to-order row, and no count, list, valuation, export or till search may include it. `qty_stock`, `qty_transit`, `in_stock` and piece prices are never changed by a to-order row.
- Status words (case and spaces ignored): `под заказ` / `to order` → `to_order`; `снят с заказа` / `off order` → `off_order`. Existing words keep their meaning.
- Details from the file fill a Catalogue field only when that colour has no value for the key in `cat_attributes` and none in `cat_overlay`; rows written have `source = 'upload'` and `flag = 'unconfirmed'`. Nothing confirmed is ever overwritten.
- New SQL functions: `security definer`, `set search_path = public, pg_temp`, execute revoked from `public, anon, authenticated`. Refusals in the upload are row error codes as today (the page words them); other refusals are sentences.
- Page copy: every new English string gets its Russian pair in the page's `RU` map. Follow `Tools_Design_Guideline_v2`: existing classes, no new colours.
- Existing suites stay green: all `db/tests` (61 files), stock 842, catalogue 373, sales 526, access 163, `qa/kit.cjs`, `qa/hub.cjs`, `qa/home-tools.cjs`, `python3 qa/check-builds.py`.
- Production order on the owner's go: database, then APIs, then merge. Nothing here is applied to production by an implementer. Two pull requests: 3a = Tasks 1–5 (to order), 3b = Task 6 (photos shown in Stock); Task 7 (docs) rides with each.

## Review Focus

- A to-order row with a serial or a shipment is an error and saves nothing; a file mixing in-stock, in-transit and to-order rows of one design loads each row by its own rule.
- The same to-order file loaded twice changes nothing the second time (rows show as "same").
- A design to order whose first piece arrives later: stock label and piece price win in the Catalogue, the mark stays; when the piece is sold the design shows "To order" again, not "Sold out".
- A Catalogue load (`cat_load`) right after a to-order upload keeps the marked designs and colours, including one Colibri does not list and one Colibri used to list.
- Detail filling never overwrites an existing value, skips keys the design's category does not expect, and a second load adds nothing.

---

## Step 3a — to order

### Task 1: The mark and the upload rows

**Files:**
- Create: `db/migrations/20261207_ord_1_mark_upload.sql`
- Test: `db/tests/ord_t1_mark_upload.sql`

**Interfaces:**
- Produces columns: `cat_variants.to_order boolean not null default false`, `cat_variants.order_price_uzs bigint`, `cat_variants.order_sizes text`, `cat_variants.to_order_since timestamptz`, `cat_variants.to_order_by text`; `cat_models.to_order boolean not null default false`, `cat_models.order_price_min_uzs bigint`, `cat_models.order_price_max_uzs bigint`, `cat_models.avail_rank smallint not null default 3`.
- Produces: `cat_refresh_to_order(p_models text[]) returns void` — sets the three `cat_models` to-order columns from the design's marked colours and `avail_rank`: 0 when `in_stock`, 1 when `qty_transit > 0`, 2 when `to_order`, else 3. `cat_refresh_stock(text[])` is patched to keep `avail_rank` right too (call the same rule), and a backfill sets `avail_rank` for every design.
- Produces: `stk_row_status(jsonb)` returns `'to_order'` and `'off_order'` for the words above (no more `status_later`).
- Produces: `stk_import` handles the two statuses. Preview row for them: `status` = `'order'` (mark set or changed), `'order_off'` (mark removed) or `'same'`; keys `model_id`, `variant_id`, `order_price_uzs`, `order_sizes`, `new_design`, `new_brand`, `new_colour` as for created pieces. Summary keys, present only when above 0: `to_order` (rows that set or change a mark), `off_order`, and `new_designs` / `new_brands` / `new_colours` counted as today.
- Row errors (codes): `order_has_serial`, `order_has_shipment`, `no_brand`, `no_article`, `bad_price`, the design errors of a serial-less row (`colour_unclear`, `design_needs_category`, …), and `order_not_found` for an off-order row whose design or colour the Catalogue does not have.
- Consumes: `stk_row_design`, `stk_new_design`, `stk_new_colour`, `stk_row_price`, `stk_cell`, the plan array pattern of `stk_import` (pass 1 decides, pass 2 applies), `cat_load`.

Behaviour to implement:
- To-order row: resolve the design and colour exactly as a serial-less in-transit row does (existing design and clear colour; else create design or colour from the row; else the error). Apply: `to_order = true`, `order_price_uzs` = the row's price (null when the cell is empty), `order_sizes` = the Размер cell (trimmed, null when empty), `to_order_since` = now() when the mark is new, `to_order_by` = actor. "Same" when the mark, price and sizes already equal the row's.
- A design created only by to-order rows of the file has `is_new = false` (its `new_since` stays set, so Catalogue loads keep it). A design that a piece row of the same file also creates keeps `is_new = true`.
- Off-order row: `to_order = false`, `order_price_uzs`, `order_sizes` null. "Same" when the colour is not marked.
- After applying: `cat_refresh_to_order` for the designs touched, then the search and facet rebuilds the upload already runs for new designs (run them when any mark changed).
- `cat_load`: a design with `to_order`, and a colour with `to_order`, is never deleted for being absent from the load (add to the existing `new_since` keep rules).

- [ ] **Step 1: Write the failing test** `db/tests/ord_t1_mark_upload.sql` (frame and fixtures as `db/tests/upl_t2_new_design.sql`: user `ZZ Stocker` with manage_stock; existing design `ZZ-ORD-A` with colours WG and YG and one in-stock piece of WG priced 5 000 000; nothing for `ZZ-ORD-NEW`):

```sql
-- stk_row_status: 'Под заказ', ' to ORDER ' -> 'to_order'; 'Снят с заказа', 'off order' -> 'off_order'; '' -> 'in_stock'
-- preview of a to-order row for ZZ-ORD-A / YG with price and Размер '50-60': status 'order', summary {"to_order":1}; nothing saved
-- apply: cat_variants(YG).to_order, order_price_uzs = the row price, order_sizes '50-60', to_order_by 'ZZ Stocker', to_order_since set;
--   cat_models.to_order true, order_price_min = max = the price; count(ops_pieces) unchanged; qty_stock, in_stock, price_min_uzs of the design unchanged
-- avail_rank: ZZ-ORD-A (has stock) = 0; a marked design without pieces = 2; an unmarked design without pieces = 3; one with only a transit piece = 1
-- the same file again: status 'same', summary has no to_order key, to_order_since unchanged
-- empty price: order_price_uzs null; 'abc' price: error bad_price
-- a row with a serial: error order_has_serial; with Поставка: error order_has_shipment; nothing saved for the whole file
-- new design ZZ-ORD-NEW with Категория 'Кольцо': created, colour created, to_order true, is_new false, new_since not null,
--   summary {"to_order":1,"new_designs":1}; without a category: error design_needs_category
-- one file with an in-transit row (with shipment) and a to-order row of the same new design: one piece in transit, the mark set, is_new true
-- off order for YG: mark, price, sizes cleared, summary {"off_order":1}; again: 'same'; for an unknown reference: error order_not_found
-- pos_search_pieces finds no to-order design; stk_piece_list total unchanged by any to-order load
-- cat_load with a payload that lacks ZZ-ORD-NEW and lacks ZZ-ORD-A's YG colour: both still there and still marked
```

- [ ] **Step 2: Run** `db/dev/run_sql_tests.sh ord_` — Expected: FAIL (`status_later` raised / column missing).
- [ ] **Step 3: Write the migration.** `stk_import` is replaced whole (`create or replace` with the full body, as `db/migrations/20261204_upl_6_final_fixes.sql` does); `cat_load`, `cat_refresh_stock`, `stk_row_status` by guarded patch or full replace.
- [ ] **Step 4: Run** rebuild + `db/dev/run_sql_tests.sh ord_`, then `upl_`, `reg_`, `stk_`, `cat_`, `pos_`, `edt_` — Expected: PASS.
- [ ] **Step 5: Commit** `To order: the mark and the upload rows`.

### Task 2: Details from the file fill the Catalogue card

**Files:**
- Create: `db/migrations/20261207_ord_2_fill_card.sql`
- Test: `db/tests/ord_t2_fill_card.sql`

**Interfaces:**
- Produces: `stk_fill_card(p_variant text, r jsonb) returns int` — the number of `cat_overlay` rows it wrote for that colour from one upload row (`r` = `{row, colibri:{…}, extra:{…}}`), following the Global Constraint on filling. It does not call `cat_apply_overlay()`.
- Produces: `stk_import` calls `stk_fill_card` in pass 2 for every to-order row that sets a mark, and for every row that creates a design or a colour (plan kinds `new`, `colour`), and when any row wrote something runs `select cat_apply_overlay();` once before the rebuilds. The preview is unchanged.
- Consumes: `cat_overlay(variant_id, key, value, value_num, source, previous, flag)` unique on (variant_id, key), `cat_attributes`, `cat_expected_keys(category, key)`, `cat_models.category`, `stk_cell`.

Mapping (file cell → key; a key is used only when `cat_expected_keys` has it for the design's category; first non-empty source wins):

| Key | From |
|---|---|
| `name_ru` | colibri «Наименование товара (рус)» |
| `name_en` | colibri «Наименование товара (англ)» |
| `model_name` | extra `model_name` |
| `collection` | extra `collection`, else colibri «Наименование коллекции» |
| `gender` | colibri «Пол»: `ж…`/`w…`/`f…` → `women`, `м…`/`m…` → `men`, `у…`/`u…` → `unisex`; anything else skipped |
| `metal` | extra `metal` |
| `fineness` | extra `metal_purity` |
| `metal_weight_g` | extra `metal_weight_g` (value_num when numeric; comma or dot decimals) |
| `stones` | extra `stones`, else colibri «Камни» |
| `total_stone_carat` | colibri «Вес, каратность и качество камней» (text as given) |
| `certificate` | extra `certificate_no` |
| `case_diameter_mm` | colibri «Диаметр» (value_num when numeric) |
| `movement_type` | colibri «Механизм» |
| `case_material` | colibri «Материал» |
| `subcategory` | extra `subcategory` |

- [ ] **Step 1: Write the failing test** `db/tests/ord_t2_fill_card.sql` (the local database has no `cat_expected_keys` rows: the test inserts the jewellery and watch keys it needs):

```sql
-- stk_fill_card on an empty colour of a jewellery design with all cells filled: one overlay row per mapped jewellery key,
--   source 'upload', flag 'unconfirmed'; case_diameter_mm and movement_type NOT written (not jewellery keys)
-- metal_weight_g '3,45' -> value '3,45' kept as text and value_num 3.45
-- gender 'Женский' -> 'women'; 'xyz' -> not written
-- a key already in cat_attributes for the colour (any flag): not written, attribute unchanged
-- a key already in cat_overlay for the colour: not written, overlay row unchanged (its source and flag too)
-- second call with the same row: returns 0
-- through stk_import: a to-order row of a new design fills the card and cat_attributes holds the values after the apply;
--   an in-transit row that creates a design fills it too; a row for an existing piece (update) fills nothing
-- a to-order row for an existing design with a confirmed 'metal': metal unchanged, missing keys filled
```

- [ ] **Step 2: Run** `db/dev/run_sql_tests.sh ord_` — Expected: FAIL (function missing).
- [ ] **Step 3: Write the migration** (`stk_import` again replaced whole, from Task 1's text plus the calls).
- [ ] **Step 4: Run** rebuild + `ord_`, `upl_`, `cat_`, `reg_` — Expected: PASS.
- [ ] **Step 5: Commit** `To order: details from the file fill the Catalogue card`.

### Task 3: The server-side filter engine learns "order"

**Files:**
- Create: `db/migrations/20261207_ord_3_filter_v2.sql`
- Test: `db/tests/ord_t3_filter_v2.sql`
- Modify: `catalogue/src/api/filter-v2.ts`, `catalogue/src/api/filter-v2.test.*` if one exists

**Interfaces:**
- Produces: in `cat_filter_v2` / `cat_rebuild_facets_v2` (and `cat_filter_match_v2` if needed) the availability of a design gains the value `order` when the design is marked (`cat_models.to_order`), whatever its stock; `boutique`, `transit` and `out` keep their meaning, except that a marked design without pieces is `order` and not `out`. The answer's `eligible_availability` gains `order`. With availability `all`, the `newest` sort puts designs in this order: boutique, transit, order, out (by `cat_models.avail_rank`).
- Produces: `filter-v2.ts` accepts `availability: "order"`.
- Consumes: Task 1 columns.

- [ ] **Step 1: Read** `cat_rebuild_facets_v2`, `cat_filter_v2`, `cat_filter_match_v2` and the tests `db/tests/cat_*` that exercise them; write the failing test: a marked design without pieces is returned for availability `order` and not for `out`; a marked design with a piece is returned for `boutique` and for `order`; an unmarked sold-out design only for `out`; the facet counts for availability include `order`; the `newest` order with `all`.
- [ ] **Step 2: Run** `db/dev/run_sql_tests.sh ord_` — Expected: FAIL.
- [ ] **Step 3: Implement** (guarded patches; if the engine cannot be patched without a rewrite of more than about 60 lines, stop and report BLOCKED with what you found).
- [ ] **Step 4: Run** rebuild + `ord_`, `cat_` — Expected: PASS.
- [ ] **Step 5: Commit** `To order: the server-side filter knows "order"`.

### Task 4: catalogue-api and the Catalogue page

**Files:**
- Modify: `catalogue/src/api/index.ts` (header note v19), `catalogue/src/api/README.md`
- Modify: `catalogue/src/app.js`, `catalogue/src/model.js`, `catalogue/src/template.html` (styles only if needed), `catalogue/src/qa/mock.js`, `catalogue/src/qa/test.js`; rebuild `catalogue/index.html`

**Interfaces:**
- Consumes: Task 1 columns, Task 3 availability value.
- Produces (API): `LIST_COLUMNS` gains `to_order, order_price_min_uzs, order_price_max_uzs`; `VARIANT_COLUMNS` gains `to_order, order_price_uzs, order_sizes`; `STOCK` gains `"order"` → filter `to_order=is.true`; `stock = "out"` also requires `to_order=is.false`; the `newest` sort starts with `avail_rank.asc` in place of `in_stock.desc`.
- Produces (page): helper `availOf(m)` → `"in" | "transit" | "order" | "out"` used by the list card and the design page; element/class hooks `stock order` (label), `data-order-price`, `mp-order` (the per-colour to-order line) for the tests.

Behaviour:
- Stock filter group (both engines): All, In stock, In transit, **To order**, Sold out.
- List card: label "To order" for a marked design with nothing in stock or transit. Its price: the order price range, or "Price on request" when none (behind the same eye button as other prices). A design with stock shows what it shows today.
- Design page, per colour: when marked and without pieces — label "To order", "Sizes to order: …" when `order_sizes` is set, the order price or "Price on request"; when marked and with pieces — today's view plus the line "Can also be ordered" (with the sizes to order when set).
- The colour dots row: a marked colour without pieces shows "to order" where it shows "sold out" today.

- [ ] **Step 1: Write the failing page tests**: the filter chip exists in both engines and sends `stock: "order"` / `availability: "order"`; a marked sold-out design's card shows "To order" and its order price; without a price "Price on request"; a marked design with stock shows "In stock" and its piece price; the design page lines above; Russian pairs for every new string.
- [ ] **Step 2: Run** `cd catalogue/src && python3 build.py && NODE_PATH=/opt/npm-tools/node_modules node qa/test.js` — Expected: the new tests FAIL.
- [ ] **Step 3: Implement** page and API (no Deno here: the TypeScript is checked by reading; keep `README.md` in step).
- [ ] **Step 4: Run** the catalogue suite, `node qa/kit.cjs`, `python3 qa/check-builds.py` — Expected: PASS.
- [ ] **Step 5: Commit** `To order: the Catalogue filter, label and price`.

### Task 5: The Import screen in Stock

**Files:**
- Modify: `stock/src/import.js`, `stock/src/qa/mock.js`, `stock/src/qa/test.js`; rebuild `stock/index.html`

**Interfaces:**
- Consumes: Task 1 preview rows (`status` `order` / `order_off`), summary keys `to_order`, `off_order`, error codes `order_has_serial`, `order_has_shipment`, `order_not_found`.

Behaviour: the guide's status rule names the four values («В наличии», «В пути», «Под заказ», «Снят с заказа») and says a to-order row is a design, not a piece: no serial, no shipment; price optional ("Price on request" when empty); Размер = the sizes that can be ordered. The preview shows a to-order row with the tag "To order" (and "New design" when it creates one), an off-order row with "Off order"; the summary line shows "To order: N" and "Off order: N" when present. The three error codes get sentences: "A to-order row is a design, not a piece: leave the serial number empty.", "A to-order row has no shipment.", "This design is not in the Catalogue, so there is nothing to take off order." The required-cells rule in the guide says the serial may be empty for a piece in transit and for a to-order row.

- [ ] **Step 1: Write the failing page tests** for each sentence above, the tags, the summary and the Russian pairs.
- [ ] **Step 2: Run** the stock suite — Expected: the new tests FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** the stock suite, `node qa/kit.cjs`, `python3 qa/check-builds.py` — Expected: PASS.
- [ ] **Step 5: Commit** `To order: the Import screen`. (The controller opens pull request 3a.)

---

## Step 3b — the Stock tool shows the photo

### Task 6: Photo on the Stock list and piece sheet

**Files:**
- Create: `db/migrations/20261207_ord_4_stock_thumb.sql`
- Test: `db/tests/ord_t4_stock_thumb.sql`
- Modify: `stock/src/api/index.ts` (header note v14), `stock/src/api/README.md`, `stock/src/list.js`, `stock/src/piece.js`, `stock/src/photos.js`, `stock/src/template.html`, `stock/src/qa/mock.js`, `stock/src/qa/test.js`; rebuild `stock/index.html`

**Interfaces:**
- Produces: each row of `stk_piece_list` carries `thumb`: the `path_thumb` of the first photo of the piece's colour (by `ord`), else the design's `image_key`, else null. `stk_export` is unchanged (no `thumb` key in its rows).
- Produces (API): `list` answers `photo_base` next to its rows.
- Produces (page): the list shows a small thumbnail at the start of each row (a neutral placeholder when there is none; `loading="lazy"`, empty `alt`); the piece sheet shows the photos of the piece's colour (then the design's photos without a colour) for every viewer, read with the existing `photos` action, the main one first and larger, a tap opening the full picture in a new tab. In Editor mode the existing Photos block stays as it is, under the facts; the read-only strip is not duplicated there (one photo display at a time). Not in training.

- [ ] **Step 1: Write the failing SQL test**: a piece whose colour has two photos gets the first by `ord`; a piece whose colour has none but whose design has `image_key` gets that; none → null; `stk_export` rows have no `thumb`.
- [ ] **Step 2: Write the failing page tests**: list rows show the thumbnail or the placeholder; the sheet shows the photos without Editor mode; with Editor mode on only the Photos block shows; no photo request in training; Russian pairs.
- [ ] **Step 3: Run** both — Expected: FAIL.
- [ ] **Step 4: Implement.**
- [ ] **Step 5: Run** rebuild + `ord_`, `stk_`, the stock suite, `node qa/kit.cjs`, `python3 qa/check-builds.py` — Expected: PASS.
- [ ] **Step 6: Commit** `Stock: the photo on the list and the piece sheet`. (The controller opens pull request 3b.)

### Task 7: Documents

**Files:**
- Modify: `stock/src/api/README.md`, `catalogue/src/api/README.md` (done in their tasks; check), `docs/specs/2026-11-30-catalogue-to-order-design.md` ("As built"), this plan (tick the boxes).

- [ ] **Step 1:** Update with each pull request; commit `To order: documents`.

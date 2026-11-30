# Stock editor mode (release 2) — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A login with a new right can switch on Editor mode on the Stock piece sheet and, for that piece, change its status by hand, correct its fields, and add, reorder and remove the photos of its design's colour. Every change is logged and shown in History.

**Architecture:** Same path as the rest of Stock: the page calls stock-api, which checks the session and the right and calls database functions that check the right again and do the work. Three new write functions for pieces (`ops_edit_state`, `ops_edit_piece`) and three for photos (`cat_photo_add`, `cat_photo_main`, `cat_photo_remove`); photo files go to the existing `catalogue-photos` bucket through stock-api. No new tables.

**Tech Stack:** Postgres (plpgsql; migrations in `db/migrations`, tests in `db/tests`, run by `db/dev/run_sql_tests.sh <prefix>`; a test passes on exit 0 and a line `select '<name> ok' as result;` before `rollback;`), Supabase edge functions (Deno, `stock/src/api/index.ts`), plain JS pages built by `cd <tool>/src && python3 build.py`, page tests `NODE_PATH=/opt/npm-tools/node_modules node qa/test.js`.

**Spec:** `docs/specs/2026-11-30-stock-editor-mode-design.md` (approved 30 Nov 2026).

## Global Constraints

- Public repository: fixtures use invented brands, references, serials and people (prefix `ZZ`), never real ones.
- The right is `board_users.can_edit_stock`; in `ops_has_right` it is `'edit_stock'` and is true only when `can_manage_stock` is also true. Every editor function checks it and raises `Your account cannot edit stock records.` otherwise.
- New SQL functions: `security definer`, `set search_path = public, pg_temp`, execute revoked from `public, anon, authenticated`. Refusals are `raise exception` with a sentence for the screen (stock-api returns them as 409 verbatim).
- Sold is never set or removed by the editor. On a sold piece only `barcode`, `size` and `variant_id` can be edited.
- No editor action exists in training mode (no `train_*` twin; the page does not show the switch in training).
- Editor mode appears on the Stock piece sheet only. No change to the Catalogue or Sales pages.
- Page copy: every new English string gets its Russian pair in the page's `RU` map. Follow `Tools_Design_Guideline_v2` (existing classes of the piece sheet; no new colours).
- Existing suites stay green: all `db/tests`, stock 721, catalogue 373, sales 526, access suite, `qa/kit.cjs`, `qa/hub.cjs`, `qa/home-tools.cjs`, `python3 qa/check-builds.py`.
- Production order on the Retail Director's go: database, then API, then merge. Nothing here is applied to production by an implementer. Delivery is two pull requests: 2a = Tasks 1–4, 2b = Tasks 5–7; Task 8 (docs) rides with each.

## Review Focus

- A serial edit that collides with another piece of the brand, or equals a temporary number, is refused; one that matches a row waiting in `ops_upload_pending` applies that row afterwards (`stk_apply_pending`).
- Moving a reserved or booked-out piece to another status clears `hold_client_id` and `hold_until`.
- Moving a piece to another design or colour leaves both designs' counts and `in_stock` flags right (the `ops_pieces` statement triggers do this; the test asserts it).
- The server refuses the forbidden fields of a sold piece even when the page is bypassed.
- A photo upload that fails after the files are stored leaves no `cat_photos` row and no orphan files; `cat_load` and `cat_photos_relink` keep photos whose `source = 'manual'`.

---

## Step 2a — right, switch, status, fields

### Task 1: The right, and status by hand

**Files:**
- Create: `db/migrations/20261205_edt_1_right_state.sql`
- Test: `db/tests/edt_t1_right_state.sql`

**Interfaces:**
- Produces: column `board_users.can_edit_stock boolean not null default false`.
- Produces: `ops_has_right(actor, 'edit_stock')` = `can_manage_stock and can_edit_stock` (patch the existing function; other rights unchanged).
- Produces: `acc_right_keys()` lists `'can_edit_stock'` right after `'can_manage_stock'`.
- Produces: `ops_edit_state(p_piece uuid, p_state text, p_actor text, p_note text, p_client text default null, p_until date default null) returns void`.
- Consumes: `ops_pieces`, `ops_piece_events` (reason and ref_kind are checked columns: extend the checks to allow reason `'manual_correction'` if they do not), `ops_arrive_piece` rules for the serial.

- [x] **Step 1: Write the failing test** `db/tests/edt_t1_right_state.sql` (fixture style of `db/tests/upl_t3_arrive.sql`: design `ZZ-EDT-A` with colours `ZZ-EDT-A-WG`, `ZZ-EDT-A-YG`; users `ZZ Editor` (manage + edit), `ZZ Manager` (manage only), `ZZ OnlyEdit` (edit only); pieces in each state):

```sql
assert ops_has_right('ZZ Editor', 'edit_stock');
assert not ops_has_right('ZZ Manager', 'edit_stock');
assert not ops_has_right('ZZ OnlyEdit', 'edit_stock');
assert 'can_edit_stock' = any(acc_right_keys());
-- ZZ Manager calling ops_edit_state raises 'Your account cannot edit stock records.'
-- empty note raises 'Write why the status is changed.'
-- in_stock -> in_transit: state in_transit, event(from in_stock, to in_transit, reason 'manual_correction', ref_kind 'manual', actor, note)
-- in_transit -> in_stock: arrived_on = Tashkent today when it was null; kept when it was set
-- in_transit with serial_pending -> in_stock raises 'serial needed'
-- in_transit -> not_received and not_received -> in_transit both allowed
-- reserved (hold_client_id, hold_until set) -> damaged: hold_client_id and hold_until null, state_note = note
-- -> reserved with p_client, p_until: both stored
-- any -> 'sold' raises 'A sale is made at the till.'; sold piece -> anything raises 'A sold piece changes only through its ticket.'
-- same state raises 'The piece already has this status.'
-- unknown state raises 'Unknown status.'
```

- [x] **Step 2: Run** `db/dev/run_sql_tests.sh edt_` — Expected: FAIL (`'edit_stock'` right false / function missing).
- [x] **Step 3: Write the migration.** `ops_edit_state` locks the piece row, applies the rules above, sets `state`, `state_since = now()`, `state_note` (null when the new state is `in_stock`), the hold fields only for `reserved`/`booked_out`, `updated_at`, and inserts one `ops_piece_events` row.
- [x] **Step 4: Run** `db/dev/local_db.sh stop; db/dev/local_db.sh start; db/dev/run_sql_tests.sh edt_` — Expected: PASS. Then `db/dev/run_sql_tests.sh acc_` and `hub_` — Expected: PASS.
- [x] **Step 5: Commit** `Stock editor: the right and status by hand`.

### Task 2: Field corrections

**Files:**
- Create: `db/migrations/20261205_edt_2_fields.sql`
- Test: `db/tests/edt_t2_fields.sql`

**Interfaces:**
- Produces: `ops_edit_piece(p_piece uuid, p jsonb, p_actor text) returns jsonb` → `{"changed": ["serial", ...]}`. Keys of `p` it reads (any other key raises `Unknown field: <key>.`): `serial`, `barcode`, `size`, `price_uzs`, `shipment`, `shipped_on`, `arrived_on`, `variant_id`, `model_id`. A key present with JSON null or empty text clears the field (not allowed for `serial`, `variant_id`, `model_id`).
- Produces: `stk_piece_detail(uuid)` gains `"changes"`: the piece's `ops_piece_changes` rows, newest first, at most 100, each `{at, field, old_value, new_value, source, actor}`.
- Produces: `stk_edit_options(p_piece uuid, p_q text default null) returns jsonb` → `{"colours": [{variant_id, colour_code, colour_name_en}], "designs": [{model_id, article, model_name, collection}]}`; `colours` are those of the piece's design; `designs` are designs of the piece's brand whose article or name contains `p_q` (at least 2 characters, at most 20 rows; empty without `p_q`).
- Consumes: `ops_has_right(…, 'edit_stock')` (Task 1), `ops_piece_changes(piece_id, field, old_value, new_value, source, actor)` with source `'manual'` (extend the `field` check if there is one), `ops_brand_key`, `stk_apply_pending()`.

- [x] **Step 1: Write the failing test** `db/tests/edt_t2_fields.sql` (same fixtures plus a second design `ZZ-EDT-B` of the same brand with colour `ZZ-EDT-B-WG`, a design `ZZ-OTH-A` of another brand, a sold piece):

```sql
-- without the right: 'Your account cannot edit stock records.'
-- {} or values equal to the current ones: 'Nothing to change.'
-- serial 'ZZ.EDT.0009' on a piece with serial 'ZZ.EDT.0001': serial changed, one ops_piece_changes row
--   (field 'serial', old 'ZZ.EDT.0001', new 'ZZ.EDT.0009', source 'manual', actor 'ZZ Editor'); result changed = ["serial"]
-- serial of another piece of the brand (any case, spaces): 'serial already on file'
-- serial '' or 'T-000123' or the piece's own temp_serial: 'serial needed'
-- serial set on a serial_pending piece: serial_pending false, temp_serial kept
-- serial edited to the key of a row in ops_upload_pending: that row is applied and gone afterwards
-- price_uzs 1500000 -> stored; -1 or 1.5 or 'abc': 'The price must be a whole number of soums.'; null clears
-- shipped_on / arrived_on '2026-02-31' or '31.02.2026': 'That is not a real date.'
-- size ' 17 ' stored as '17'; barcode, shipment free text, trimmed, empty clears
-- variant_id of the same design: moved; cat_variants.qty_stock of old and new colour follow
-- variant_id of another design without model_id: 'That colour is not a colour of this design.'
-- model_id 'ZZ-EDT-B' with variant_id 'ZZ-EDT-B-WG': moved, article becomes that design's article,
--   cat_models.qty_stock/in_stock of both designs follow
-- model_id without variant_id when the design has several colours: 'Choose the colour.'; with one colour: that colour
-- model_id 'ZZ-OTH-A': 'That design belongs to another brand.'
-- two fields at once: two change rows, one updated_at
-- sold piece: serial, price_uzs, model_id, shipment, shipped_on, arrived_on each raise
--   'A sold piece: only barcode, size and colour can be corrected.'; barcode and size are stored
-- stk_piece_detail(piece)->'changes'->0 is the latest change
-- stk_edit_options(piece, 'EDT-B')->'designs' has ZZ-EDT-B and not ZZ-OTH-A; ->'colours' has both colours of ZZ-EDT-A
```

- [x] **Step 2: Run** `db/dev/run_sql_tests.sh edt_` — Expected: FAIL (function missing).
- [x] **Step 3: Write the migration.** One `update ops_pieces` for all changed fields, so the statement triggers refresh the Catalogue once. Patch `stk_piece_detail` with the guarded `pg_get_functiondef` + `replace` pattern used in `db/migrations/20261204_upl_5_serial_pending_read.sql`.
- [x] **Step 4: Run** rebuild + `db/dev/run_sql_tests.sh edt_`, then `stk_`, `reg_`, `upl_`, `cat_` — Expected: PASS.
- [x] **Step 5: Commit** `Stock editor: field corrections`.

### Task 3: stock-api and the Access tool

**Files:**
- Modify: `stock/src/api/index.ts` (header note v12), `stock/src/api/README.md`
- Modify: `access/src/app.js` (the Stock group of the rights matrix), `access/src/qa/mock.js`, `access/src/qa/test.js`; rebuild `access/index.html`

**Interfaces:**
- Consumes: `ops_edit_state`, `ops_edit_piece`, `stk_edit_options` (Tasks 1–2).
- Produces: `Rights` gains `edit: boolean` (from `can_edit_stock && can_manage_stock`); `unlock` and `ping` return it in `rights`; `Need` gains `"edit"` with message `Your account cannot edit stock records.`.
- Produces actions (all need `"edit"`; each returns the piece detail as `piece` does, except `edit_options`):
  - `edit_state {token, piece_id, state, note, client_id?, until?}` — `state` one of `in_transit, in_stock, reserved, booked_out, damaged, not_received`; note required (400 `Write why the status is changed.`); client checked as in `stateChangeIn`.
  - `edit_piece {token, piece_id, fields}` — `fields` an object with only the keys of `ops_edit_piece`; values string, number or null; strings at most 200 characters.
  - `edit_options {token, piece_id, q?}` → the `stk_edit_options` document.
- Produces: Access matrix row `["can_edit_stock", "Edit stock records", "Editor mode on the piece sheet: status by hand, field corrections, photos."]` after `can_manage_stock`.

- [x] **Step 1: Access test first** — in `access/src/qa/test.js` assert the Stock group shows the row "Edit stock records" and that toggling it sends `can_edit_stock`. Run the access suite — Expected: FAIL.
- [x] **Step 2: Implement** the Access row and mock key; `python3 build.py`; run the access suite — Expected: PASS.
- [x] **Step 3: Implement the three actions** in stock-api and document them in `stock/src/api/README.md`. (No Deno here: the file is checked by the reviewer by reading.)
- [x] **Step 4: Commit** `Stock editor: API actions and the Access right`.

### Task 4: The piece sheet

**Files:**
- Modify: `stock/src/piece.js`, `stock/src/app.js` (state `S.editor`), `stock/src/template.html` (styles only if needed), `stock/src/qa/mock.js`, `stock/src/qa/test.js`; rebuild `stock/index.html`

**Interfaces:**
- Consumes: `S.rights.edit`, actions `edit_state`, `edit_piece`, `edit_options` (Task 3); `d.changes` (Task 2).
- Produces: `S.editor` (boolean, false at load, not stored anywhere); element ids `pc-editor-switch`, `pc-editor-band`, `pc-edit-state`, `pc-edit-fields`, `pc-changes` for the tests.

Behaviour:
- With `S.rights.edit` and not in training, the sheet header shows a switch "Editor mode". On: a band "Editor mode — changes are recorded under your name" and two blocks under the facts: **Status** (a select of the allowed statuses other than the current one, the note, client and until for Reserved/Booked out, button "Change status") and **Correct details** (inputs for serial, barcode, size, price, shipment, shipped date, arrival date; a colour select from `edit_options`; "Move to another design" with a search box calling `edit_options` with `q`, then a colour select). "Save corrections" sends only the fields that differ.
- A sold piece: no Status block; only barcode, size and colour inputs.
- Server refusals show in the block that caused them; `serial needed` and `serial already on file` use the existing `arriveError` wording.
- History gains the change lines ("Serial: old → new · person · date"), merged with events by time.
- The normal buttons (Reserve, Arrived…) stay as they are when the mode is on.

- [x] **Step 1: Write the failing page tests** in `stock/src/qa/test.js`: no switch without `rights.edit`; no switch in training; switch on shows band and both blocks; switch survives opening another piece and is off after reload; "Change status" without a note shows the note error and sends nothing; a status change sends `edit_state` with state and note and redraws from the answer; "Save corrections" with one edited field sends only that field; a 409 message is shown in its block; sold piece shows three inputs and no Status block; a change in `d.changes` shows in History; Russian strings exist for every new English string.
- [x] **Step 2: Run** `cd stock/src && python3 build.py && NODE_PATH=/opt/npm-tools/node_modules node qa/test.js` — Expected: the new tests FAIL.
- [x] **Step 3: Implement.**
- [x] **Step 4: Run** the stock suite, `node qa/kit.cjs`, `python3 qa/check-builds.py` — Expected: PASS.
- [x] **Step 5: Commit** `Stock editor: the piece sheet`. Open pull request 2a.

---

## Step 2b — photos

### Task 5: Photo functions

**Files:**
- Create: `db/migrations/20261206_edt_3_photos.sql`
- Test: `db/tests/edt_t3_photos.sql`

**Interfaces:**
- Produces: column `cat_photos.added_by text`.
- Produces: `cat_photo_add(p_piece uuid, p jsonb, p_actor text) returns jsonb` — `p` = `{path_full, path_thumb, width, height, bytes_full, bytes_thumb, source_file}`; inserts for the piece's `model_id` and `variant_id` with `source = 'manual'`, `ord` = last + 1; returns the photo list (below). Refuses a 13th photo of the colour: `This colour already has 12 photos.`
- Produces: `cat_photo_main(p_piece uuid, p_photo bigint, p_actor text) returns jsonb` — makes that photo `ord` 1 of its colour and renumbers the rest in their order; returns the list.
- Produces: `cat_photo_remove(p_piece uuid, p_photo bigint, p_actor text) returns jsonb` — deletes the row, renumbers, returns `{"photos": [...], "removed": {"path_full", "path_thumb"}}`.
- Produces: `stk_piece_photos(p_piece uuid) returns jsonb` → `{"photos": [{id, variant_id, ord, path_full, path_thumb, source, added_by, added_at}]}`: the photos of the piece's colour and the design's photos without a colour, in display order.
- All four refuse a photo that is not of the piece's design (`That photo is not of this design.`); the three writes need `edit_stock`. After each write `cat_models.image_key` is the `path_thumb` of the design's first photo (order `ord, variant_id nulls first`, as catalogue-api `photo_upload` does), or null when none is left.
- `cat_load` and `cat_photos_relink` must keep `source = 'manual'` photos attached to their design and colour (assert; patch only if the test shows they do not).

- [x] **Step 1: Write the failing test** covering each line above, plus: without the right each write raises `Your account cannot edit stock records.`; removing the main photo makes the next one main and updates `image_key`; a photo added from one piece is returned by `stk_piece_photos` of another piece of the same colour.
- [x] **Step 2: Run** `db/dev/run_sql_tests.sh edt_` — Expected: FAIL.
- [x] **Step 3: Write the migration.**
- [x] **Step 4: Run** rebuild + `edt_`, `cat_`, `reg_`, `upl_` — Expected: PASS.
- [x] **Step 5: Commit** `Stock editor: photo functions`.

### Task 6: stock-api photo actions

**Files:**
- Modify: `stock/src/api/index.ts` (header note v13), `stock/src/api/README.md`

**Interfaces:**
- Consumes: Task 5 functions; Supabase Storage bucket `catalogue-photos` (see `putObject` and `safePath` in `catalogue/src/api/index.ts`).
- Produces actions:
  - `photos {token, piece_id}` (view right) → `{photos, photo_base}`.
  - `photo_add {token, piece_id, full_b64, thumb_b64, width, height}` (edit) — each picture 100 bytes to 2 000 000 bytes, WebP (`RIFF….WEBP`) or JPEG (`FF D8 FF`), both the same format; stored at `<safe model>/<safe variant or "all">/m-<16 random hex>-1200.<webp|jpg>` and `…-400.<ext>` with the matching content type; then `cat_photo_add`. If the database call fails, both files are deleted before the error is returned.
  - `photo_main {token, piece_id, photo_id}` (edit).
  - `photo_remove {token, piece_id, photo_id}` (edit) — `cat_photo_remove`, then deletes the two files it names (a failed file delete is logged, not returned as an error).
- The request size cap for stock-api becomes 6 MB (reject larger with 413).

- [x] **Step 1: Implement** and document in the README (checked by reading; no Deno here).
- [x] **Step 2: Commit** `Stock editor: photo actions`.

### Task 7: Photos on the piece sheet

**Files:**
- Modify: `stock/src/piece.js` (or a new `stock/src/photos.js` added to `build.py` if `piece.js` passes 700 lines), `stock/src/qa/mock.js`, `stock/src/qa/test.js`; rebuild `stock/index.html`

**Interfaces:**
- Consumes: actions of Task 6; `S.editor`.
- Produces: element ids `pc-photos`, `pc-photo-add`, `data-photo-main`, `data-photo-remove`; function `shrinkPhoto(file) → Promise<{full_b64, thumb_b64, width, height}>` (long side 1200 and 400; WebP when `canvas.toBlob` returns `image/webp`, otherwise JPEG at quality 0.85).

Behaviour: in editor mode a **Photos** block shows the thumbnails with "Main" on the first, "Make main" and "Remove" on the others, and "Add photo" (`<input type="file" accept="image/*">`, so the iPad offers camera and library). A line under the title: "Photos belong to the design's colour: they show for every piece of this colour, in Stock, the Catalogue and Sales." Remove asks once in the sheet (no browser dialog): "Remove this photo? This cannot be undone." While a photo uploads the button shows "Uploading…" and is disabled. A file that is not a picture, or over 25 MB before shrinking: "Choose a photo."

- [x] **Step 1: Write the failing page tests**: no Photos block outside editor mode; block lists mock photos with the first marked Main; "Make main" sends `photo_main` and redraws from the answer; "Remove" shows the question first and sends `photo_remove` only after "Remove photo"; adding a file calls `shrinkPhoto` (stubbed in the test) and sends `photo_add` with both pictures; a 409 shows in the block; Russian pairs exist.
- [x] **Step 2: Run** the stock suite — Expected: new tests FAIL.
- [x] **Step 3: Implement.**
- [x] **Step 4: Run** the stock suite, `node qa/kit.cjs`, `python3 qa/check-builds.py` — Expected: PASS.
- [x] **Step 5: Commit** `Stock editor: photos on the piece sheet`. Open pull request 2b.

### Task 8: Documents

**Files:**
- Modify: `stock/src/api/README.md` (done in Tasks 3 and 6; check), `access/src/README.md` (the new right), `docs/specs/2026-11-30-stock-editor-mode-design.md` (mark what is built), this plan (tick the boxes).

- [x] **Step 1:** Update with each pull request; commit `Stock editor: documents`.

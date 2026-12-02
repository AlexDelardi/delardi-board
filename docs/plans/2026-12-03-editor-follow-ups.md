# Stock editor mode — follow-ups (release 2f) — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** The six points release 2 left open: a hand status wins over the Colibri load and closes the reviews it answers; "Edit stock records" needs "Manage stock"; no arrival-date edit on a piece with an arrival document; the website photo batch only adds; photo actions appear in History.

**Architecture:** Three database migrations (`fol_1` … `fol_3`) patching existing functions, two small page changes (Access, Stock editor), one change to `catalogue-api` `photo_upload` (it calls a new database function instead of writing `cat_photos` itself). No new screens.

**Tech Stack:** Postgres (plpgsql; migrations in `db/migrations`, tests in `db/tests`, run by `db/dev/run_sql_tests.sh <prefix>` after `db/dev/local_db.sh start` in the same shell command; a test passes on exit 0 and a line `select '<name> ok' as result;` before `rollback;`), Supabase edge functions (Deno, `<tool>/src/api/index.ts`), plain JS pages built by `cd <tool>/src && python3 build.py`, page tests `NODE_PATH=/opt/npm-tools/node_modules node qa/test.js`.

**Spec:** `docs/specs/2026-12-03-editor-follow-ups-design.md`

## Global Constraints

- Public repository: fixtures use invented brands, references, serials and people (prefix `ZZ`), never real ones. No real names, counts or figures in code, tests, comments or commit messages.
- Migrations are named `db/migrations/20261208_fol_<n>_<name>.sql`; tests `db/tests/fol_t<n>_<name>.sql`. `/tmp/alltests.sh` must run the `fol_` prefix: it is outside the repository, the controller adds it.
- Existing functions are changed the way `db/migrations/20261205_edt_5_review_fixes.sql` does it: either `create or replace` with the whole body, or a `do` block that patches `pg_get_functiondef` with `replace()` and raises when the text did not change. Signatures and grants stay as they are.
- New SQL functions: `security definer`, `set search_path = public, pg_temp`, execute revoked from `public, anon, authenticated`. Refusals are `raise exception` with a sentence for the screen.
- Check constraints are extended, never dropped without being re-created in the same migration.
- Page copy: every new English string gets its Russian pair in the page's `RU` map.
- Existing suites stay green: all `db/tests` (68), stock 907, catalogue 458, sales 526, access 163, `qa/kit.cjs`, `qa/hub.cjs`, `qa/home-tools.cjs`, `python3 qa/check-builds.py`. Built pages are committed with their sources (as the repository does today).
- Nothing here is applied to production by an implementer. No Supabase tool is called.
- Commits: author Claude <noreply@anthropic.com>; message trailers
  `Co-Authored-By: Claude Fable 5.2 <noreply@anthropic.com>` and
  `Claude-Session: https://claude.ai/code/session_01T7Uo2rwXkRSCU6pgcooH5o`.

## Review Focus

- A piece set In transit by hand and then arrived by `ops_arrive_piece` (latest event no longer manual): the next load treats it as any piece.
- A serial set Not received by hand and later carried by a new live piece: the load sees the live piece and creates nothing.
- The same batch photo uploaded twice: one row, `ord`, `variant_id`, paths and `cat_models.image_key` unchanged; the API stores no file the second time.
- A photo removed by hand and then added again by hand (`cat_photo_add`, same file name) is allowed and clears the remembered removal.
- A person with `can_edit_stock` and not `can_manage_stock` before the migration has `can_edit_stock` false after it.

---

### Task 1: Hand status and the Colibri load (decisions 1 and 2)

**Files:**
- Create: `db/migrations/20261208_fol_1_hand_status.sql`
- Test: `db/tests/fol_t1_hand_status.sql`

**Interfaces:**
- Produces: `ops_state_by_hand(p_piece uuid) returns boolean` (stable): true when the piece's latest `ops_piece_events` row (by `at`, then `event_id`) has `reason = 'manual_correction'`.
- Changes: `ops_sync_pieces(bigint)`; `ops_edit_state(uuid,text,text,text,text,date)`; `ops_review_resolution_check` gains `'status_by_hand'`.
- Consumes: the test fixture style of `db/tests/edt_t5a_colibri*.sql` (how a load is staged and `ops_sync_pieces` called).

- [ ] **Step 1: Write the failing test** with these cases (each an `assert` with a message):
  - H1 piece in stock, `ops_edit_state` → `in_transit` by `ZZ Editor`; a load lists its serial in stock → state stays `in_transit`, no new piece, answer `kept_by_hand = 1`, `last_seen_run` is the run.
  - H2 same piece then `ops_arrive_piece` (or the function the "Arrived" button calls) → in stock; hand-set `in_transit` again is not involved: a second piece set in transit by an upload (not by hand) and listed in stock by the load → arrives as today (`arrived` counts it).
  - H3 piece set `not_received` by hand; the load lists its serial → no new piece, no `serial_reused` review, `kept_by_hand` counts it.
  - H4 piece set `not_received` through `ops_resolve_review(..., 'not_delivered', ...)`; the load lists its serial → created again with a `serial_reused` review (unchanged).
  - H5 serial set `not_received` by hand, a new live piece of the brand carries it (inserted by the fixture) → the load refreshes the live piece, creates nothing, `kept_by_hand` does not count it.
  - R1 piece in stock with an open `missing_from_export` review; `ops_edit_state` → `damaged` with note `'zz note'` → review `status = 'resolved'`, `resolution = 'status_by_hand'`, `resolved_by = 'ZZ Editor'`, `note = 'zz note'`.
  - R2 piece in transit with open `overdue_in_transit` and `dropped_from_incoming` → hand `in_stock` closes both the same way.
  - R3 an open `serial_reused` and an open `ticket_conflict` review stay open after a hand change.
  - the Stock review list reader (find it: the function behind the review screen) still returns its rows without error when a `status_by_hand` review exists.
- [ ] **Step 2: Run it** — `db/dev/run_sql_tests.sh fol_` → FAIL (function `ops_state_by_hand` missing).
- [ ] **Step 3: Write the migration.**
  - `ops_state_by_hand`.
  - `ops_sync_pieces` step 1: add `and not ops_state_by_hand(o.piece_id)` to the `moved` update; count the skipped pieces (in transit by hand, listed `in_stock`) into a new `v_by_hand`.
  - `ops_sync_pieces` step 4: `ops_sync_new` also excludes a load row whose brand and serial belong to a piece in state `not_received` with `ops_state_by_hand`, when no live piece carries the serial (the existing `not exists` on live pieces already covers H5); those rows are added to `v_by_hand` and not to `v_raised`.
  - The answer gains `'kept_by_hand', v_by_hand` only when it is above zero (as `serial_completed` does).
  - `ops_edit_state`: after the event insert, close the piece's open reviews of the three kinds as the spec says.
  - Extend `ops_review_resolution_check`.
- [ ] **Step 4: Run** `db/dev/run_sql_tests.sh fol_` → PASS; then every other prefix (`acc_ cat_ crm_ edt_ hub_ ord_ perf_ pos_ reg_ s2_ s3_ stk_ tsk_ upl_`) → all PASS.
- [ ] **Step 5:** If the Stock review screen shows resolved reviews with a label per resolution (`stock/src/review.js`), add the label "Status set by hand" / «Статус задан вручную», rebuild Stock, run its suite (907 + any new check). If it shows open reviews only, change nothing and say so in the report.
- [ ] **Step 6: Commit** `Stock: a status set by hand wins over the Colibri load and closes its reviews`.

### Task 2: The right and the arrival date (decisions 3 and 4)

**Files:**
- Create: `db/migrations/20261208_fol_2_right_arrival.sql`
- Test: `db/tests/fol_t2_right_arrival.sql`
- Modify: `access/src/*.js` (the rights list; `can_edit_stock` at `access/src/app.js` or the file that holds the line `["can_edit_stock", "Edit stock records", …]`), `stock/src/editor.js`, their `qa/test.js`, built pages.

**Interfaces:**
- Changes: `acc_set_right(text,uuid,text,boolean)`; `acc_save_person(text,jsonb,text,text)` if it can write rights (read it; if it cannot, leave it); `ops_edit_piece(uuid,jsonb,text)`; `ops_edit_state(...)` (as left by Task 1); the reader that gives the editor its piece (`stk_piece_detail` or `stk_edit_options`) gains a boolean `arrival_doc`.
- Produces: `stk_piece_has_arrival_doc(p_piece uuid) returns boolean` (stable): the piece has an `ops_receipts` row through `receipt_id` whose `arrival_date` or `invoice_date` is not null (the same two dates `stk_piece_arrived` reads).

- [ ] **Step 1: Write the failing test**:
  - A1 `acc_set_right(admin, person without manage, 'can_edit_stock', true)` raises `"Edit stock records" needs "Manage stock".`
  - A2 person with both; `acc_set_right(..., 'can_manage_stock', false)` → both false; `acc_log` has two rows (one per right).
  - A3 person with manage only → `can_edit_stock` on works.
  - A4 the migration's clean-up: covered by a statement-level assert that no `board_users` row has `can_edit_stock and not can_manage_stock`.
  - D1 piece with a receipt that has an arrival date: `ops_edit_piece(piece, '{"arrived_on":"2026-01-05"}', editor)` raises `The arrival date comes from the arrival document.`; other fields in the same call are not applied.
  - D2 piece without a receipt: the same call works as today.
  - D3 piece with a receipt, in transit, `arrived_on` null: `ops_edit_state` → `in_stock` leaves `arrived_on` null; the same on a piece without a receipt sets today's Tashkent date (unchanged).
  - D4 the reader returns `arrival_doc` true / false for the two pieces.
- [ ] **Step 2: Run** → FAIL.
- [ ] **Step 3: Migration**: clean-up update (`can_edit_stock = false where can_edit_stock and not can_manage_stock`), the function changes, the helper.
- [ ] **Step 4: Run** `fol_` and all prefixes → PASS.
- [ ] **Step 5: Access page**: the "Edit stock records" box is disabled while the person's "Manage stock" is off, with the hint `Needs "Manage stock".` / «Нужно право «Управление складом».» (use the page's existing Russian name of that right); after switching "Manage stock" off, the page shows both boxes off from the server's answer. Add page checks; run the access suite.
- [ ] **Step 6: Stock editor**: when the piece has `arrival_doc`, the "Arrival date" field is not rendered and not sent. Add page checks; run the stock suite.
- [ ] **Step 7: Commit** `Access and Stock: edit right needs manage; arrival date follows the arrival document`.

### Task 3: Photos — the batch only adds; photo actions in History (decisions 5 and 6)

**Files:**
- Create: `db/migrations/20261208_fol_3_photos.sql`
- Test: `db/tests/fol_t3_photos.sql`
- Modify: `catalogue/src/api/index.ts` (`photo_upload`), `stock/src/editor.js` or the file with the History labels (see `db/migrations/20261205_edt_4_change_labels.sql` and where the page prints a change line), `stock/src/qa/test.js`, built pages.

**Interfaces:**
- Produces: table `cat_photos_removed(model_id text, source_file text, removed_at timestamptz default now(), removed_by text, primary key (model_id, source_file))`, RLS on, no policies (as the repository's other internal tables).
- Produces: `cat_photo_batch(p jsonb, p_commit boolean) returns jsonb`. `p` carries `model_id, variant_id, source_file, path_full, path_thumb, width, height, bytes_full, bytes_thumb, source_slug`. Answer `{"status": "exists" | "removed" | "new" | "added"}`:
  - a `cat_photos` row with this `model_id` and `source_file` → `exists` (nothing written);
  - a `cat_photos_removed` row → `removed` (nothing written);
  - otherwise with `p_commit = false` → `new`; with `p_commit = true` → inserts with `source = 'website'`, `ord` = the colour's highest `ord` + 1 (colour = the `variant_id`, null included), then `edt_photo_image_key(model)` and `edt_photo_crm_refresh(model)` → `added`.
  - Executable by `service_role` only.
- Changes: `cat_photo_remove` records the removal in `cat_photos_removed` (upsert); `cat_photo_add` deletes a remembered removal of the same design and file name; all three photo writes insert one `ops_piece_changes` row for `p_piece`: `field = 'photo'`, `source = 'manual'`, `actor = p_actor`, and
  - add: `old_value` null, `new_value = 'added'`;
  - main: `old_value` null, `new_value = 'main'` (only when the main photo really changed);
  - remove: `old_value = 'removed'`, `new_value` null.
- `catalogue-api` `photo_upload`: after the key and model checks, call `cat_photo_batch(p, false)` through the existing `rpc` helper; on `exists` or `removed` answer `{ ok: true, skipped: <status> }` without storing files; otherwise store the two files and call `cat_photo_batch(p, true)`; the direct `cat_photos` write and the `image_key` patch are removed. The object path keeps today's scheme but uses the request's `ord` only for the file name. Add a version line to the header comment (next version number after the latest in the file).

- [ ] **Step 1: Write the failing test** (fixture style of `db/tests/edt_t6b_photo*.sql`):
  - B1 `cat_photo_batch(p, false)` on a design with no photo → `new`, no row; with `true` → `added`, `ord = 1`, `image_key` = its thumb.
  - B2 the same `p` again (`true`) → `exists`; row count, `ord`, paths unchanged.
  - B3 a second file for the same colour → `added` with `ord = 2`; `image_key` unchanged.
  - B4 editor makes photo 2 main (`cat_photo_main`); batch adds a third → `image_key` still photo 2's thumb; photo orders of 1 and 2 unchanged.
  - B5 editor removes photo 1 (`cat_photo_remove`); batch sends photo 1's file again → `removed`, no row.
  - B6 editor adds a photo by hand with photo 1's file name → allowed; `cat_photos_removed` no longer has it.
  - B7 `anon` and `authenticated` cannot execute `cat_photo_batch`.
  - P1–P3 after add / main / remove through the editor functions: one `ops_piece_changes` row each with the values above, for the piece passed; making main the photo that is already main writes no row.
  - P4 the History reader (the function the piece sheet's History uses; see `edt_4`) returns the three lines without error.
- [ ] **Step 2: Run** → FAIL.
- [ ] **Step 3: Migration.**
- [ ] **Step 4: Run** `fol_` and all prefixes → PASS.
- [ ] **Step 5: catalogue-api** change as above. If the repository has a Deno type check or an API test for catalogue-api, run it; otherwise say so.
- [ ] **Step 6: Stock History**: a change line with `field = 'photo'` reads "Photo added" / «Фото добавлено», "Main photo changed" / «Главное фото изменено», "Photo removed" / «Фото удалено» (no "old → new" arrow). Add page checks; run the stock suite.
- [ ] **Step 7: Commit** `Photos: the website batch only adds; photo actions in the piece's History`.

### Task 4: Documents

**Files:**
- Modify: `docs/specs/2026-11-30-stock-editor-mode-design.md` (in "As built", replace the "Not built, by decision" bullet with a pointer to this release), `docs/specs/2026-12-03-editor-follow-ups-design.md` (add "As built" with anything decided during the build), the Stock user guide if the repository has one that mentions the arrival date or photos (search `docs/` and `stock/` for "Arrival date").

- [ ] **Step 1:** Make the edits. **Step 2:** `python3 qa/check-builds.py` → passes. **Step 3: Commit** `Docs: editor follow-ups as built`.

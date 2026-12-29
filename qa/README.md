# Local verification

Run from the repository root. No live credentials or private data are needed.

Everything at once: `qa/run-all.sh` (one line per suite, a summary, non-zero on any failure; see the README's "Running the checks").
The scripts need `/opt/npm-tools/node_modules` on `NODE_PATH` (run-all.sh adds it to what is already there; it does not replace it).
The individual scripts:

```powershell
node qa/ui-foundations.cjs
node qa/api-boundaries.cjs
node qa/correctness.cjs
python qa/check-builds.py
```

API tests require Node 22.13+ with `node:module.stripTypeScriptTypes`. They execute the actual edge source after stripping types, with stubbed Deno/fetch. They cover request shape, response cache policy, error disclosure, the answers of the database's session check (`ses_check`: expired, idle, unknown) and the access checks. This is not a Deno type check, database/RLS test or full action-level authorisation audit.

Existing browser suites additionally require Playwright and Chromium. CRM workbook checks use `PYTHON` if supplied, otherwise `python` on Windows and `python3` elsewhere. Example:

```powershell
$env:PYTHON = 'C:\path\to\python.exe'
node crm/src/qa/test.js
node catalogue/src/qa/test.js
```

Browser execution has not been verified in this environment. Local-file browser access was blocked by policy; do not route around that restriction with another automation API. Use an authorised preview/environment for visual and browser review.

## What the scripts cover

- `qa/ui-foundations.cjs`: the scripts of nine pages parse (Home and the eight tools); each colour of guideline v4 is set once, to the guideline's value, and has the contrast it needs on every ground it stands on (words 4.5:1, lines 3:1); no words in another colour, with one exception: on the Labels page the black of the tag's own rule (`color: #000` in `.lbl-tag`), because a printed tag is black for the thermal printer. One finding is listed as known, pinned to its measured value: slate on mist, 4.29:1, small words in a table row under the pointer (`qa/ui-foundations-known.cjs` proves that a changed or cured one fails, and a pale, second or foreign colour, and that the exception excuses no other black).
- `qa/api-boundaries.cjs`: the CRM and Catalogue services' request shape, no-store, hidden internal detail, the foreign-page refusal, the session answers and the access checks.
- `qa/assistant.cjs`: the Catalogue assistant (`assistant-api`) without Deno, a database or Claude: what is hidden from a question and which figures of an answer have no source; then the real service against a stand-in for PostgREST and a scripted Claude: who may ask, that no field outside the allowed list reaches Claude, the page or a log, the four searches, the check of the answer, faults, the 45 seconds (a stand-in clock) and the cost. What a real Claude answers is not checked here.
- `qa/catalogue-held.cjs`: the Catalogue service and held pieces (damaged, reserved, booked out): it says `held`, and why only to a request that asks (`held_reasons: true`); the filter's `held`; Reserved and Marketing: the pieces only for a request with `piece_states: true`, the client's name only for people who may see clients, a refusal as 409. The real `index.ts` and `filter-v2.ts` against a stand-in database.
- `qa/correctness.cjs`: out-of-order Catalogue model/list responses, stale success and failure, lock/session changes, cross-route scroll preservation, CRM pending-list responses and median boundaries. It evaluates real source functions against controlled promise responses; it does not claim browser rendering or database validation.
- `qa/v4-kit.cjs`: the checks of guideline v4, section 8 (`qa/lib/v4checks.cjs`, one function per shared assertion) on the invented model page `qa/fixtures/v4/kit.html`, at every width of section 8, in thirteen states (plain, menu open, phone detail view, detail panel, the undo bar shown, client view, signed out, and each of the six tabs), EN and RU; `--fast` (or `V4_FAST=1`) runs the 8 main widths only. It also checks that the model page's invented data agree with each other (`fixture`: the matrix, its counts and "Last entry", and Latest entries all come from one event list; no event in a cell without the right; totals add up).
- `qa/layer.cjs`: the controller of panels over the page (`ui/layer.js`): focus in, the Tab round, the page behind shut, Escape and the scrim, asking first, focus back (also with no opener, as on an iPad), radio groups, a confirm over a panel, a page redrawn behind it, unsaved typing, the undo bar, lock, a tool's modal that a late answer puts in while a confirm is open (never over it), `kitDlgAfter`, a toast on a phone at the top while a dialog is open; the same late modal on the eight built tools and Home, and their own toasts over a confirm at 390 and 360 px in both languages; then changed copies of the script, each of which must fail the check named beside it, before any other and without a crash.
- `qa/kit-parts.cjs`: no rule of the kit or of a page waits for a class on `<html>`, a table and a button are dressed in one place, each name a page asks for with `var()` is one it has; the frame, the hover, the sums box; `kitFold`; `kitHeader`'s `menuSwitches`, and no controls of a tool in the bar; the field borders of the six tools and of Home at 3:1 or more; on the styles of every built page the buttons that are switched off (the same under the pointer), the small quiet button, a close sign's font, and the error panel in each markup the tools have for it.
- `qa/v4-proof.cjs`: proves the v4 gate fails. Copies of what the kit draws change the kit's own file (`ui/kit.css`, `ui/shell.js`, `ui/fold.js`), served in its place. At least one broken copy of the model page per counted check, more where a check has more than one way to miss a fault (made at run time, nothing committed twice); each must fail its own check in every view and no other check.
- `qa/v4-tools.cjs`: the tool check sets of v4 section 8 (`TOOL_SETS` in `qa/lib/v4checks.cjs`), each switched off until its step (V2 to V5; `V4_STEP` or `{ step }` switches it on, and an assertion not proved yet then fails). The sets run on the real pages of the seven tools that have one and of Home, in `qa/v4-shell.cjs` (Labels has none of its own). Proves here, on invented copies in `qa/fixtures/v4/`, the Catalogue column counts and the Access fold points, each with broken copies; an empty or incomplete configuration of Access's assertions is reported as missing (never an empty pass), and the bottom bar's rows and height are configuration (one row of 80 px by default; the Cash Registry sale's two rows within 120 px plus the safe area).
- `qa/v4-shell.cjs`: the same checks on the real pages: the eight built tools and Home, opened on their own mocks (`<tool>/src/qa/mock.js`, `qa/lib/hub-mock.cjs`) by `qa/lib/v4tools.cjs`, in their main states, at every width of section 8, EN and RU, with a fixed clock and no network; `--fast` runs the 8 main sizes and does not check for stale entries (it says so). `TOOLS=inventory,catalogue` runs only these tools, `STATES=person,devices` only these states of them, `ONLY=<check>` one check, `V4_PROOF=only` the changed copies alone. About 13 minutes in full with `V4_JOBS=3` on a busy machine; tool by tool with `TOOLS=` and `V4_PROOF=0` it is one to four minutes each. A state marked `few` in `v4tools.cjs` (one more view of a page already measured everywhere) runs at the main sizes and beside the folds only. Every state in `v4tools.cjs` names what it must show (`here`); a state that is no longer drawn before or after the checks fails. A tool has no signed-out screen: each one is opened once more without a session and must go to the home page's sign-in and show nothing of its own on the way.
  - **The shell must pass** (script errors, sideways scroll of the page, bar, menu, currency, keyboard; tab row and pinning in the five tools with the kit's tabs). `qa/lib/v4shell.cjs` holds the exact exceptions: `EXCEPTIONS` (bar parts a tool keeps until its own step), `PENDING` (faults a task of the running slice fixes) and `FOUND` (faults that end with the tool's own step, or need a decision; both empty since slice 6.3), limited to the states, size classes and languages they were seen in. When one of the last two is repaired the suite fails until its entry is taken out.
  - **The content is compared with `qa/v4-known.json`** (scrolling boxes, spilling parts, mixed frames, controls under 44 px, text under 11 px, a chart's words as large as they are drawn): a finding that is not listed fails, and in a full run an entry that no longer occurs fails. An entry is an element's stable name with the states and size classes it shows in; a control under 44 px also has the smallest size it was drawn in, and fails when it gets more than 2 px smaller. After a repair run `node qa/v4-shell.cjs --update-known` and read the difference: it should only shrink. A finding of the same kind on another element with the same name (one more row, one more chip in a long series) is covered by the entry.
  - **A tool's own step** ends its exceptions and needs an empty list: set `"done": true` for it in `qa/v4-known.json` (or try it with `V4_STEP=V2`). All eight tools and Home are done, so nothing waits: what only concerns a waiting tool is proved on a made-up one (Access as if its step were not done, with one small button on its list). `contrast`, `rowHeight`, `errorPanel` (one look for what could not be loaded or done), `fieldSize` (16 px in a field up to 1376 px) and the tool's own set (`toolSet`: the Catalogue's columns, the row above its grid, what a client may read; Inventory's rows and row groups, the till's two frames and bar, its main action and the panel after a refused post; the columns and the bar of a client's page in the CRM; every value of Performance's charts in a table beside them, the estimate in a manager's sums, and the fold points of the target split (800 px) and of a manager's lines (900 px); how wide an open task is, and its facts; Home's tiles and badge; Access's list or picker, its folds, a name being changed, an unread notice, the cells without a right) run on a tool only from then.
  - It ends with changed copies of the pages that must each fail their own check, and says which check no copy has proved.
- `qa/v4-print.cjs`: a page of a tool on v4 printed on A4 from the browser: the lists, the design / piece pages, the till's Tickets, a ticket and the receipt, a client in the CRM, Performance's screens, Tasks, the list of Labels, Home and Access, EN and RU, from a wide screen and an upright iPad, as Chromium prints them. What the page is about is on the paper; nothing is cut off at the right; no navy bar, button or fixed part; every table has its head (and can repeat it on the next sheet) or its labels, and no row is cut in two; in a row what stands in two cells beside each other is 4 px apart. Of Access neither a card nor a passcode is on any sheet. The receipt is left out of the rule about page margins on purpose: no page rule may reach it, only the receipt is on the paper, and it is also measured on a roll of 80 mm. The tags of Labels (its preview open, with or without the question after a print) are a third case, since their paper is the tag itself: the browser's PDF is read sheet by sheet (`qa/lib/pdf.cjs`, the one reader of a PDF, which the Labels suite uses too) and must hold one sheet for each tag and none more, each of its tag's size (58 × 31 mm or 56 × 13 mm) and with the words of its own tag; nothing but the tags is drawn; and nothing is cut at the width of the tag's sheet. Then changed copies, each of which must fail its own check. `PDF=<folder>` keeps the files to look at. About a minute and a half. Safari's own print and a printer's margins are not seen here.

Supabase source edits are **not deployed** by any of this; deployment needs a separate review and a smoke check on the proper target.

## The database checks

`qa/run-all.sh` runs these first, in this order, on the local test database (`db/dev/README.md`). It builds the
database before the SQL tests and again after them: the tests leave it changed (rows, and a few run an archived
migration again and keep the result), and the checks after them judge what the repository builds.

- the SQL tests in `db/tests/` (`db/dev/run_sql_tests.sh <prefix>` for every prefix);
- `qa/registry-parity.sh`: the kit's built-in tool list equals what the database returns;
- `qa/drift.sh --expect db/checks/drift.expected`: the database built from the repository still gives the saved
  fingerprint line of `db/checks/drift.sql`. A migration that changes the schema changes the line, so it fails until
  the new line is saved in `db/checks/drift.expected` (print it with `qa/drift.sh`). The script also fails if
  `drift.sql`, `drift_detail.sql` and `drift_body.sql` no longer share one text for what they look at.
- `qa/drift.sh --production`: the same line equals the row production itself gave, saved by hand in
  `db/checks/drift.production` with the day it was read. It runs only when no migration waits for its go-live
  (every file in `db/migrations/` is named in `qa/applied-migrations.txt`); otherwise production rightly differs
  and the line reads `skipped: N migrations wait for go-live`, which counts as passed.
- `qa/functions.sh`: `db/functions/` holds one file per function of schema `public`, and each file is true. It
  fails, naming the function, when a function has no file, a file has no function, loading all the files (in a
  transaction that is rolled back) changes any function's text, settings or rights, or a file is not byte for byte
  what `db/dev/export_functions.sh` writes. "The migration and the file disagree" means: change the file, then build
  the migration from it (`db/functions/README.md`). It also tests `db/dev/make_paste.sh` (which the local database
  is built through) and the include lines on a made-up migration in a temporary folder. Last line: `N passed, M failed` (one check per function, then the
  paste checks).

## Keeping the repository public-safe

- `python3 qa/public-check.py` fails (exit 1, file:line and kind only) on a public IPv4 address, a secret-looking string, or an e-mail address that is not an example one. Set `PRIVATE_WORDS` to a file of words (kept outside the repository) to also fail on those words; migrations already applied to production are exempt from the word check: every file in `db/migrations/archive/`, and the files of `db/migrations/` named in `qa/applied-migrations.txt` (add a name when its migration has gone live; `db/dev/refresh_baseline.sh` takes it off when it moves the file to the archive). The archive is exempt as a whole because `db/migrations/archive/MANIFEST` records the sha256 of every file in it, and `qa/test_public_check.py` fails when a file there is not listed, has changed, or sorts after `db/schema.version`.
- `python3 -m unittest qa/test_public_check.py qa/test_strip_comments.py` tests the check and the comment stripper that every build runs on its page (`ui/strip_comments.py`).

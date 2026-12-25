# Delardi Stock — source (`inventory/src/`)

Stock shows every piece the boutique holds or expects (in stock, reserved, booked
out, in transit, damaged, not received, sold) with its state, how long it has
been in that state and its retail price, and lets a manager change a piece's
state and answer the review queue. Design notes are kept outside the repository.

`inventory/index.html` is one self-contained file: the page, its styles, its script
and the brand marks, with no network request except to `stock-api`. That file
is **built**, not edited by hand. The page holds no database key: everything
goes through `stock-api`, whose contract is **`inventory/src/api/README.md`**
(actions, filters, statuses and the exact error sentences).

## Building and testing

```
cd inventory/src
python3 build.py        # writes ../index.html
node qa/test.js         # Playwright (Chromium) against qa/mock.js: everything, one count at the end
node qa/test.js review import       # one screen or several: shell, start, list, review, piece, editor, import
ONLY="review queue" node qa/test.js # only the groups whose name holds these words
SHOTS=/tmp/shots node qa/test.js    # everything, saving screenshots
```

Each screen has its own files, so that work on one screen stays out of the others:

| Screen | Source | Styles | Checks |
|---|---|---|---|
| the shell and what several screens share | `app.js` | `css/base.css` | `qa/shell.js`, `qa/start.js` |
| the list, its filters, the export | `list.js`, `listx.js`, `export.js` | `css/list.css` | `qa/list.js` |
| Review and Colibri differences | `review.js`, `samedesign.js`, `diffs.js` | `css/review.css` | `qa/review.js`, `qa/samedesign.js` |
| the piece page and Editor mode | `piece.js`, `more.js`, `editor.js`, `photos.js` | `css/piece.css` | `qa/piece.js`, `qa/editor.js` |
| Import | `import.js` | `css/import.css` | `qa/import.js` |
| any page on paper (A4) | — | `css/print.css` | `qa/v4-print.cjs` at the root |

A Russian word stands in the file of the screen that shows it, and in `app.js` when several screens do. What the checks
share (opening the page, a session, reading the bar and the list) is `qa/lib.js`.

`qa/states.js` names the screens that take a few steps to reach (an import with errors, waiting rows, an open form, a
sold piece); `node qa/shots.js <folder> [states] [widths] [languages]` takes pictures of the built page in them.

From the repository root, `node qa/kit.cjs` checks the page against the kit's
palette rules, `TOOLS=inventory node qa/v4-shell.cjs` the page in all its states
and widths against the house look, `TOOLS=inventory node qa/v4-print.cjs` what it
prints, and `python3 qa/check-builds.py` that the committed page matches its source.

`qa/mock.js` is an in-memory `stock-api` that follows the contract: 60 invented
pieces (`ZZ.00.xxxxx`, brands "Zz Atelier", "Zz Jeweller", "Zz Watchmaker")
across all seven states, two without a price, one with a 60-character model
name, five open review items and a history per piece. Passcodes: `demo` (view,
manage, crm), `look` (view only), `nocrm` (view and manage, no crm), `none` (no
view: 403). The suite serves the built page at the GitHub Pages URL
(`…/delardi-board/stock/`), sends `stock-api` calls to the mock and fails any
other request.

## Files

`build.py` puts `ui/kit.css` where `template.html` has the `/*__KIT_CSS__*/`
marker and the files of `css/` at `/*__TOOL_CSS__*/` (base first, then the screens), inlines the brand marks as data URIs (the vector wordmark
`brand/wordmark_white.svg`, the favicon) and drops these modules, in this
order, just before the `/* ---- init */` marker in `app.js` (a module that is
not there yet is skipped):

| File | What is in it |
|---|---|
| `app.js` | the shell: state `S`, `api()`, the dictionary (`tr`, `RU`, `pl`), `el()`, `toast()` (gone after 3 seconds; an error stays until it is closed, and a notice that comes meanwhile stands above it in `#toast-over`; yes / no questions are the kit's `kitConfirm`), `fmtDate` / `fmtUZS` / `fmtMoney` (a true minus, spaces that do not break; the exports keep the bare number), `figureBox` (a price box: thousands apart while it is typed, `figureBare` is what is sent), `dayWords` (the date in words under a date box), `tryHeld` / `tryBack` (the focus of "Try again" while it asks), `STATE_WORDS` and `stateTag(state)` (a word without a box; a lock or a truck only before Reserved and In transit), `errorPanel(title, text, retry)`, `setTabCount(name, label, n)`, `closePanels()` (the lock, the Training switch and another screen: whatever is open over the page goes), routes and `go()`, the header and tabs, the hand-over to the home page's sign-in, the lock and the idle lock (touch devices, 15 minutes), `openPiece(id)`, the start (`start()`: refused with 401 or 403 the home page takes over; any other failure keeps the person signed in, `startPage()`: the bar, the menu and Lock, one framed line with the reason, and "Try again"), and the init block |
| `list.js` | `#/pieces`: the row with the search and the filters, the pieces by state and the Totals window, the rows, the pager (`renderList(main)`) |
| `listx.js` | the list's filters and sort: the More filters panel, the headings that sort, the checklist of a column (▾), the chips |
| `piece.js` | the piece page and state changes: defines `renderPiecePage(main, id)` (the `#/piece/<id>` route), `showPiece(id)`, `pieceBack()` (its Back) and `closePiece()`, called on lock and when the page is left |
| `more.js` | the piece page's tabs Colibri format and Origin & cost |
| `editor.js` | Editor mode on the piece page: Status, Correct details, the manual corrections in History |
| `photos.js` | the photos of the piece's colour: the strip everybody sees, and adding, Make main and Remove in Editor mode |
| `review.js` | `#/review`, the review queue: `renderReview(main)`, `loadReviews()` (also the count on the tab) |
| `diffs.js` | `#/colibri`, Colibri differences: `renderDiffs(main)`, the filters, the ticks, 100 lines a page, "Keep ours" and "Take Colibri's" |
| `../../ui/xlsx.js` | the kit's workbook writer, `kitXlsx` (see `ui/README.md`) |
| `import.js`, `../../ui/xlsxread.js` | `#/import`, and the kit's reader of a workbook |
| `export.js` | the "Download .xlsx" button: asks `stock-api` for every piece matching the filters and saves `Delardi_stock_<date>.xlsx` (the Serial cell is empty for a piece without its serial yet) |

## Routes

- `#/pieces` (the default; any unknown hash shows it): the list.
- `#/review`: the open review items (answering one needs the manage right).
- `#/colibri`: what Colibri says differently from Stock (manage right); see "Review and Colibri differences".
- `#/import`: the upload file for new arrivals (manage right); see "The Import file".
- `#/piece/<id>`: one piece's page (`id` is the piece's UUID, URL-encoded), also in Training. See "The piece page".

## Rights

The passcode gives a Stock session that opens nothing else. Every call re-reads the
login's rights (contract: `api/README.md`):

| Right | Opens |
|---|---|
| `view` (`can_view_stock`) | the list, the piece page, the review queue (read), the export. Without it: 403 at unlock. |
| `manage` (`can_manage_stock`) | Reserve, Marketing, Damaged, Back in stock, Arrived, answering review items, Colibri differences, Import |
| `edit` (`can_edit_stock` and `can_manage_stock`) | Editor mode on the piece page |
| `crm` (`can_view_crm`) | a held piece's client **name**; without it the client reference |
| `cost` | the money on the Origin & cost tab |

Marketing and Damaged need a note; Reserve and Back in stock take an optional one.
A request that takes longer than 20 seconds is cut and the page says "The server
did not answer. Try again."; the busy form is released.

## The list

- **One row above the list:** the search (debounced 300 ms), Brand, Category and **More filters**. It scrolls away with the
  page. More filters is a panel from the right: State and Brand (several of each), Category, Store in Training, Price from /
  to in whole so'm (`figureBox`), Sort by. What is chosen there holds at once; its button says how many pieces that shows and closes it.
- Filters live in `S.filters` and `S.page` and nowhere else: not in the URL, not in storage. A change goes back to page 1.
- **Chips** under the row: one a filter (and the sort), each with a button that takes it off, then "Clear filters" and the
  number found, "4 of 60 pieces". With nothing found "Clear filters" stands once, in the empty list, and there is no pager. While the answer to a new filter is on its way the number reads "…", never the old one.
- **The pieces by state** stand in one line without money (in stock, reserved, marketing, in transit, damaged, not received,
  sold, and "N without price"). Each is a button that shows that state only; pressed again, all. **Totals** opens the values
  in so'm, in a window that goes with the lock, the Training switch and another screen.
- **Columns:** Piece (photo; the name, under it brand · reference) · Size · Serial · Store (Training only) · State · Arrived
  (Since in Training) · Price. A heading sorts (again: the other way); ▾ at Piece, State and Store opens a checklist of the
  column's values with their counts. An upright iPad leaves Arrived out (the piece page has it). To 720 px a row is three
  lines without headings: the name; brand, reference, serial, size; state and price. On paper it stays a table.
- **Arrived** is the date of the arrival document, or "≈ year, estimated" from the design's last arrival. A piece in transit has
  not arrived: a dash, here and on its page. The export carries the service's columns as they are.
- A row click, Enter or Space calls `openPiece(piece_id)`, which goes to the piece's page.
- A piece uploaded in transit without a serial shows "No serial yet", its temporary `T-…` number under it (a search finds it).
- 50 rows a page; "Page N of M" with Previous / Next.

Every string has its Russian in `RU`; dates are `16 Nov 2026` / `16 ноя 2026`
in Tashkent time; money is `31 500 000 so'm` / `сум`.

## The piece page

- Every place that names a piece opens its page with `openPiece(id)`: a list row, the serial in the import
  preview, a Review row, a Colibri differences row. The address becomes `#/piece/<id>`; there is no side panel.
- Full width on every size inside the screen's 1200 px. The header line has **Back** («Назад», 44 px), "Piece <serial>" and the
  Editor mode switch; then the title (the page's `h1`: the design's name, with brand and reference small under it), the
  state and since when, the Editor band and the tabs Overview / Colibri format / Origin & cost.
- **Overview** is two frames, side by side from 1024 px, one under the other below that: the piece (photos, the facts with
  Arrived and First seen, hold, actions, the Editor blocks), and what happened to it (History, Open reviews, Sales, Who bought
  it). The other two tabs have a frame for each section.
- **A form** (Reserve, Marketing, Arrived, the Editor's blocks) opens inside its frame on the `card` ground: one field in a row
  up to 599 px, two from 600 px; the note, the errors and the buttons take the whole row.
- **Back** returns to where the piece was opened from, through the browser's history, so the list comes back with
  its filters, its scroll and the focus on the row that was opened (the import, Review or Colibri screen as it was,
  the opener focused). The browser's or phone's Back does the same. Where it was opened from is kept in the piece
  page's own history entry, so after the browser's Back and Forward between several pieces each page's Back still
  steps back to its own opener. A page opened by a link, a refresh or a typed address has no such place: Back goes
  to `#/pieces`. Escape does not leave the page.
- `history.scrollRestoration = 'manual'` applies to every route, not only the piece page: after the browser's Back
  between the list, Review and Colibri the screen starts at the top (only a Back from a piece page to its opener
  puts the opener's scroll back).
- A refresh on `#/piece/<id>` opens the same piece. An id that is not a piece reference, or a piece the server does
  not know in this mode (404 / 400), shows "This piece was not found." / «Изделие не найдено.» with Back.
- On opening, the heading takes the focus and the page starts at the top.
- Editor mode with something typed asks "Leave without saving?" before Back, the browser's Back, a tab, the logo,
  the menu and opening another piece (`ui/unsaved.js`). Back is ignored while a change is being confirmed or sent.
  An address typed in the bar or a bookmark asks the same: the piece's address is put back while the question is
  open; Leave goes on to the typed address, Stay keeps the piece and what was typed.
- The lock and the idle lock empty the page and keep the address, so signing in again comes back to the same piece.
  Switching Training on or off, or resetting the training data, goes to the list.

### Confirms (Tools Design Guideline v3, slice 3.3)

- **Status.** Both ways to change a status ask first with the kit's `kitConfirm`: the action buttons (Reserve, Marketing,
  Damaged, Back in stock, Arrived) as before, and the Editor's Status block: "Change the status of <serial>?" /
  «Изменить статус <serial>?», the row Status: was → becomes in the page's status words, the client and date of a hold
  and "Reason: …" as plain lines, **Change status** / **Изменить статус**. Cancel keeps the choice and the reason.
- **Price.** A hand price change in "Correct details" of more than 30% either way (|new / old − 1| > 0.30, an old price
  above 0; counted in whole numbers, so exactly 30% saves at once) asks "Change the price by +45%?" / «Изменить цену на
  +45%?» (rounded, signed, a true minus for a decrease; where the whole number would read 30, one decimal rounded up,
  "+30.1%" / «+30,1%»), the row Price: was → becomes in so'm as the page shows money,
  **Change the price** / **Изменить цену**. No reason is asked (owner, 9 Dec). Cancel keeps what was typed; the other
  fields typed with it go in the same save. `bigPriceChange(old, new)` in `editor.js`.
- **Make main** (Photos, Editor mode) asks first with `kitConfirm`: "Make this the main photo?" / «Сделать это фото
  главным?», the row Main photo: was → becomes by place in the colour's list ("Photo 1" → "Photo 4" / «Фото 1» →
  «Фото 4»; "Another colour's photo" / «Фото другого цвета» when the design's main is a photo of another colour, and
  only the new one when the design has none), one line "The list cards show the main photo." / «Карточки в списке
  показывают главное фото.», **Make main** / **Сделать главным**. Not an undo bar: `cat_photo_main` puts the chosen
  photo first and renumbers the rest, and stock-api has no call that puts an order back, so an Undo could not restore
  exactly what was there (ui/README.md, the undo rule).

## The Import file

The Colibri template (columns A–AK) with our columns from AL. A row's **Статус** (Status):

| Status cell | What the row does |
|---|---|
| empty, "В наличии", "In stock" | a piece in stock, as before; if its serial is on a piece in transit, that piece arrives |
| "В пути", "In transit" | a piece in transit, with its shipment ("Поставка") and shipping date ("Дата отгрузки") |
| "Под заказ", "To order" | an error for now ("not available yet") |
| anything else | an error |

- **No serial.** Only a row in transit may lack one, and then it needs "Поставка". The piece gets a temporary `T-…` number. Loading the same file twice creates nothing new, also after some of its pieces arrived (the shipment is compared without regard to case or extra spaces). A temporary number is never a serial: a row that carries one in the serial column is an error. A Colibri load completes a serial-less piece when Colibri brings its serial: the piece in transit of that brand, colour and size takes the serial and arrives, instead of a second piece being created.
- **A design the Catalogue does not have** is created from the row when "Категория" is filled, with the model name ("Название модели") and collection ("Коллекция") when given. Accepted words, English or Russian, any case: ring/кольцо, necklace/колье/подвеска/pendant, earrings/серьги, bracelet/браслет, cufflinks/запонки, watch/часы, strap/ремешок, clasp/застёжка. The design shows "New — details incomplete" in the Catalogue until someone with the catalogue right presses "Details complete". A new brand name is accepted, with a warning in the preview. A row with a serial and no category waits for Colibri as before; a row without a serial and without a category is an error. A Catalogue load keeps such a design, also after "Details complete". A row whose colour code differs from the one colour (with a code) of a design creates that colour.
- **Arrival by a second upload.** A row in stock whose serial is on a piece in transit makes it arrive; a row with a new serial and the same "Поставка", brand, colour and size as a piece still without its serial gives that piece the serial and makes it arrive.
- The preview and the summary count rows in transit, new designs, new colours, new brands and arrivals.
- **The screen:** the title with "Download the template" and "Choose a file"; the rows that wait for their pieces, in a frame of
  their own; the guide "How to fill the file", closed until it is opened; then the preview of the chosen file. The tables fold
  into a block a row by the width of their frame: the file's rows at 600 px, the waiting rows and the guide's columns at 640 px.
- **New references find their card** (Catalogue folding; `design` on a row, `joins`, `to_check` and `design_failed` in the
  summary): the second tag is "New version" (it joins a card), "Please check" (a question for Review) or "New design". None of
  them holds a load back.
- **What happened is brought into sight** after a file, Load, Check now and Remove, under the pinned row.
- **When a load fails.** "The file was not loaded." stands only over the service's own refusal (a 4xx with its sentence). A fault
  of the service, no answer or an answer that is not the service's reads "Not clear whether the file was loaded.": the load may
  have gone through; the same file chosen again shows "No change" on the pieces that were loaded.
- **Load asks first** (a load is not taken back): "Load 21 rows?" / «Загрузить 21 строку?» (`pl(n, "row")`), the file
  name, and one row per count above 0 from the preview's summary, in this order: Will update / «Будет обновлено» (the
  summary card's words), New pieces, New designs, New colours, New brands, Marked to order, Taken off order, Waiting for
  their piece (`importConfirmRows`). Arrivals and price changes are not rows of their own: the server counts such a row
  in `update` too, so they show as a quiet line under Will update, "Of which: 3 arrive, 2 change price." / «Из них:
  3 поступают, 2 меняют цену.» (`importOfWhich`, `importConfirmParts`); **Load** / **Загрузить**. Cancel leaves the preview as it was; a second press while the
  question is open, or while the load is on its way, does nothing.

## Review and Colibri differences

- **Review.** One question a row: kind, piece, state, raised, and (manage right) its answers. An answer opens a form in the
  same tinted block; "Close the review" / «Закрыть проверку» asks once more and sends it. A typed note belongs to its question: an answer tapped in another row does not lose
  it. The table folds to 1099 px; on paper it is a table without the answers. Why the
  question was raised is a sentence the load or the till wrote in English; `reviewNote` (`piece.js`) says it in the page's
  language. A new sentence in `db/functions` needs its line there; one it does not know is shown as written.
- **"Same design?"** (`samedesign.js`, manage right), under the queue: a new reference beside the card it may belong to, why
  it is asked, **Same design** / **Keep apart**, and the last ten answers with **Undo**. The answers ask nothing back, because
  both can be undone and no piece or price changes. The tab counts these questions too.
- **Colibri differences.** A Colibri load never changes a piece we hold; what it says differently about price, size, barcode or
  design waits here. A line leads with brand and reference. "Keep ours" (the same value is not raised again) or "Take
  Colibri's" for one line, the ticked ones, or "All N".
- **A decision is about the lines that were counted.** More than one line asks first, and the question names the brand and the
  field that are chosen. "All N" collects the lines page by page and sends their ids, 2 000 at most (more: choose a brand or a
  field), so a line that a load brings meanwhile is never decided unseen. While an answer is on its way nothing can be decided;
  ticks stay when a page or a filter does not load.
- **Without a connection.** A tab that was read before and cannot be read again keeps its old lines and says "Could not load the
  differences." (Review: "the reviews") with the reason. Try again clears the old error, shows "Loading…" and keeps the focus.

## On paper

A page printed from the browser is A4: no bar, tabs, buttons or filters; the lists stay tables whatever the width of the window,
with their heads on every sheet; the Training band prints. A window or a panel that is open over the page is not printed; the page is. A
new control that is no `.btn` gets a line in `css/print.css`. A heading that is a button has `display: contents` there: Chromium
leaves a button out of a head that it repeats.

## Arrived

A piece in transit shows **Arrived** on its piece page (manage right, not in Training). It asks for the serial only when the piece has none yet (its temporary number is refused), then moves the piece to in stock with today's date (Tashkent) as its arrival date; the history reads "Arrived". A serial another live piece of the brand already has is refused.

## Going live

Not done yet; each step waits for the owner's yes. Nothing here touches production
until then.

1. Apply migration `stk_1` (the read functions, `can_view_stock`,
   `editor_sessions.can_use_stock`, `ops_has_right` learning `'view_stock'`).
2. Deploy `stock-api` with `verify_jwt` off, like `sales-api`; the repository
   copy `inventory/src/api/index.ts` and the deployed one must be identical.
3. Merge the pull request (the page, `inventory/index.html`).
4. The owner opens Stock, checks the counts against the ones he sees in Colibri,
   and does one Reserve, then Back in stock, on a piece.

## Screenshots

`SHOTS=/tmp/shots node qa/test.js` writes `s01-list`, `s02-piece` (the piece page), `s03-change`
(a filled Reserve form), `s04-review`, `s05-lock` at 1024×768 and
`s06-list-portrait`, `s07-piece-portrait` at 768×1024. The "no sideways scroll"
check on each screen runs with or without `SHOTS`. The confirms of slice 3.3 add `price-confirm-390-ru` (390×844) and
`import-confirm-1280-ru` (1280×800), both in Russian at device scale 2.

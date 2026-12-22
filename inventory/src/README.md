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
node qa/test.js review import       # one screen or several: shell, list, review, piece, editor, import
ONLY="review queue" node qa/test.js # only the groups whose name holds these words
SHOTS=/tmp/shots node qa/test.js    # everything, saving screenshots
```

Each screen has its own files, so that work on one screen stays out of the others:

| Screen | Source | Styles | Checks |
|---|---|---|---|
| the shell and what several screens share | `app.js` | `css/base.css` | `qa/shell.js` |
| the list, its filters, the export | `list.js`, `listx.js`, `export.js` | `css/list.css` | `qa/list.js` |
| Review and Colibri | `review.js`, `diffs.js` | `css/review.css` | `qa/review.js` |
| the piece page and Editor mode | `piece.js`, `more.js`, `editor.js`, `photos.js` | `css/piece.css` | `qa/piece.js`, `qa/editor.js` |
| Import | `import.js` | `css/import.css` | `qa/import.js` |

A Russian word stands in the file of the screen that shows it, and in `app.js` when several screens do. What the checks
share (opening the page, a session, reading the bar and the list) is `qa/lib.js`.

`qa/states.js` names the screens that take a few steps to reach (an import with errors, waiting rows, an open form, a
sold piece); `node qa/shots.js <folder> [states] [widths] [languages]` takes pictures of the built page in them.

From the repository root, `node qa/kit.cjs` checks the page against the kit's
palette rules and `python3 qa/check-builds.py` checks that the committed page
matches its source.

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
| `app.js` | the shell: state `S`, `api()`, the dictionary (`tr`, `RU`, `pl`), `el()`, `toast()` (gone after 3 seconds; an error stays until it is closed; yes / no questions are the kit's `kitConfirm`), `fmtDate` / `fmtUZS` / `fmtMoney`, `STATE_WORDS` and `stateTag(state)` (a word without a box; a lock or a truck only before Reserved and In transit), `errorPanel(title, text, retry)`, `setTabCount(name, label, n)`, `closePanels()` (the lock and the Training switch: whatever is open over the page goes), routes and `go()`, the header and tabs, the hand-over to the home page's sign-in, the lock and the idle lock (touch devices, 15 minutes), `openPiece(id)`, and the init block |
| `list.js` | `#/pieces`: filters, totals by state, the table, the pager (`renderList(main)`) |
| `piece.js` | the piece page and state changes: defines `renderPiecePage(main, id)` (the `#/piece/<id>` route), `showPiece(id)`, `pieceBack()` (its Back) and `closePiece()`, called on lock and when the page is left |
| `review.js` | the review queue (Task 5): defines `renderReview(main)`; until then `#/review` shows a placeholder |
| `../../ui/xlsx.js` | the kit's workbook writer, `kitXlsx` (see `ui/README.md`) |
| `export.js` | the "Download .xlsx" button: asks `stock-api` for every piece matching the filters and saves `Delardi_stock_<date>.xlsx` (the Serial cell is empty for a piece without its serial yet) |

## Routes

- `#/pieces` (the default; any unknown hash shows it): the list.
- `#/review`: the open review items (answering one needs the manage right).
- `#/import`: the upload file for new arrivals (manage right); see "The Import file".
- `#/piece/<id>`: one piece's page (`id` is the piece's UUID, URL-encoded), also in Training. See "The piece page".

## Rights

The passcode gives a Stock session that opens nothing else. Every call re-reads the
login's rights (contract: `api/README.md`):

| Right | Opens |
|---|---|
| `view` (`can_view_stock`) | the list, the piece page, the review queue (read), the export. Without it: 403 at unlock. |
| `manage` (`can_manage_stock`) | Reserve, Book out, Damaged, Back in stock, and answering review items |
| `crm` (`can_view_crm`) | a held piece's client **name**; without it the client reference |

Book out and Damaged need a note; Reserve and Back in stock take an optional one.
A request that takes longer than 20 seconds is cut and the page says "The server
did not answer. Try again."; the busy form is released.

## The list

- Filters (search, debounced 300 ms; state; brand; category; price from / to in
  whole so'm) live in `S.filters` and `S.page` and nowhere else — not in the
  URL, not in storage. A change goes back to page 1.
- The totals strip has one card per state present in the answer's `totals`
  (order: in stock, reserved, booked out, in transit, damaged, not received,
  sold) with pieces, value in so'm and "N without price". Clicking a card sets
  the state filter; clicking it again clears it.
- Columns: Serial · Brand · Reference / Model · Size · State · Since · Price.
  A row click or Enter calls `openPiece(piece_id)`, which goes to the piece's page.
- A piece uploaded in transit without a serial shows "No serial yet" in the Serial column (its temporary `T-…` number is the tooltip, and a search for it still finds it).
- 50 rows a page; "Page N of M" with Previous / Next.

Every string has its Russian in `RU`; dates are `16 Nov 2026` / `16 ноя 2026`
in Tashkent time; money is `31 500 000 so'm` / `сум`.

## The piece page

- Every place that names a piece opens its page with `openPiece(id)`: a list row, the serial in the import
  preview, a Review row, a Colibri differences row. The address becomes `#/piece/<id>`; there is no side panel.
- Full width on every size inside the screen's 1200 px. From 1024 px two columns: the piece (photos, facts, hold,
  actions, the Editor blocks) and, to the right, History, Open reviews, Sales and Who bought it; under 1024 px one
  column. The header line has **Back** («Назад», 44 px), "Piece <serial>" and the Editor mode switch; then the title
  (the page's `h1`), the state, the Editor band and the tabs Overview / Colibri format / Origin & cost.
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

- **Status.** Both ways to change a status ask first with the kit's `kitConfirm`: the action buttons (Reserve, Book out,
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
- **Load asks first** (a load is not taken back): "Load 21 rows?" / «Загрузить 21 строку?» (`pl(n, "row")`), the file
  name, and one row per count above 0 from the preview's summary, in this order: Will update / «Будет обновлено» (the
  summary card's words), New pieces, New designs, New colours, New brands, Marked to order, Taken off order, Waiting for
  their piece (`importConfirmRows`). Arrivals and price changes are not rows of their own: the server counts such a row
  in `update` too, so they show as a quiet line under Will update, "Of which: 3 arrive, 2 change price." / «Из них:
  3 поступают, 2 меняют цену.» (`importOfWhich`, `importConfirmParts`); **Load** / **Загрузить**. Cancel leaves the preview as it was; a second press while the
  question is open, or while the load is on its way, does nothing.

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

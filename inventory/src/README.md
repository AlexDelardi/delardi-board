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
node qa/test.js         # Playwright (Chromium) against qa/mock.js
SHOTS=/tmp/shots node qa/test.js    # the same, saving screenshots
```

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
marker, inlines the brand marks as data URIs (the vector wordmark
`brand/wordmark_white.svg`, the favicon) and drops these modules, in this
order, just before the `/* ---- init */` marker in `app.js` (a module that is
not there yet is skipped):

| File | What is in it |
|---|---|
| `app.js` | the shell: state `S`, `api()`, the dictionary (`tr`, `RU`, `pl`), `el()`, `toast()`, `modal()`, `confirmBox()`, `fmtDate` / `fmtUZS` / `fmtMoney`, `STATE_WORDS` and `stateTag(state)`, routes and `go()`, the header and tabs, the hand-over to the home page's sign-in, the lock and the idle lock (touch devices, 15 minutes), `openPiece(id)`, and the init block |
| `../../ui/tools.js` | the kit's Tools switcher |
| `list.js` | `#/pieces`: filters, totals by state, the table, the pager (`renderList(main)`) |
| `piece.js` | the piece panel and state changes (Task 4): defines `showPiece(id)`, called by `openPiece`, and `closePiece()`, called on lock |
| `review.js` | the review queue (Task 5): defines `renderReview(main)`; until then `#/review` shows a placeholder |
| `../../ui/xlsx.js` | the kit's workbook writer, `kitXlsx` (see `ui/README.md`) |
| `export.js` | the "Download .xlsx" button: asks `stock-api` for every piece matching the filters and saves `Delardi_stock_<date>.xlsx` (the Serial cell is empty for a piece without its serial yet) |

## Routes

- `#/pieces` (the default; any unknown hash shows it): the list.
- `#/review`: the open review items (answering one needs the manage right).
- `#/import`: the upload file for new arrivals (manage right); see "The Import file".
- A piece opens in a right-hand panel over either screen (`openPiece(id)`); it has no route of its own.

## Rights

The passcode gives a Stock session that opens nothing else. Every call re-reads the
login's rights (contract: `api/README.md`):

| Right | Opens |
|---|---|
| `view` (`can_view_stock`) | the list, the piece panel, the review queue (read), the export. Without it: 403 at unlock. |
| `manage` (`can_manage_stock`) | Reserve, Book out, Damaged, Back in stock, and answering review items |
| `crm` (`can_view_crm`) | a held piece's client **name**; without it the client reference |

Book out and Damaged need a note; Reserve and Back in stock take an optional one.
A request that takes longer than 20 seconds is cut and the page says "The server
did not answer. Try again."; the busy panel is released.

## The list

- Filters (search, debounced 300 ms; state; brand; category; price from / to in
  whole so'm) live in `S.filters` and `S.page` and nowhere else — not in the
  URL, not in storage. A change goes back to page 1.
- The totals strip has one card per state present in the answer's `totals`
  (order: in stock, reserved, booked out, in transit, damaged, not received,
  sold) with pieces, value in so'm and "N without price". Clicking a card sets
  the state filter; clicking it again clears it.
- Columns: Serial · Brand · Reference / Model · Size · State · Since · Price.
  A row click or Enter calls `openPiece(piece_id)`.
- A piece uploaded in transit without a serial shows "No serial yet" in the Serial column (its temporary `T-…` number is the tooltip, and a search for it still finds it).
- 50 rows a page; "Page N of M" with Previous / Next.

Every string has its Russian in `RU`; dates are `16 Nov 2026` / `16 ноя 2026`
in Tashkent time; money is `31 500 000 so'm` / `сум`.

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

`SHOTS=/tmp/shots node qa/test.js` writes `s01-list`, `s02-piece`, `s03-change`
(a filled Reserve form), `s04-review`, `s05-lock` at 1024×768 and
`s06-list-portrait`, `s07-piece-portrait` at 768×1024. The "no sideways scroll"
check on each screen runs with or without `SHOTS`.

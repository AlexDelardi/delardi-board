# Delardi Catalogue — source (`catalogue/src/`)

`catalogue/index.html` is one self-contained file: the page, its styles, its
script and the brand marks, with no network request except to the API. That
file is **built**, not edited by hand.

## Building the page

```
cd catalogue/src
python3 build.py        # writes ../index.html
```

| File | What is in it |
|---|---|
| `template.html` | the page shell |
| `css/` | the styles, joined in this order by `build.py`: `base.css` (colours, what every screen shares), `grid.css` (start screen, tiles, list, cards), `design.css` (the design page), `selection.css` (the selection and the printed sheet), `panels.css` (the filter, PDF and report panels, the reports page), `ask.css` ("Ask"), `print.css` (a page on paper). A rule goes into the file of its screen; where two rules have the same weight, the later file wins |
| `app.js` | what every screen shares: the language, the session, the calls, the addresses and the filter behind them, the top bar |
| `list.js` | the start screen, the tiles, the list and its cards |
| `filters.js` | the filter panel, on the kit's panel controller (`openPanel` in `floor.js`): 560 px from the right, the whole screen on a phone; sort is in it |
| `model.js` | the design page: photo gallery (v6), "In transit" with the pieces on their way (v8), colour switch, crucial facts, advisor block, specifications with TBC and marks, description, matching pieces, the owner's data block (part 3), the "new" mark |
| `folds.js` | one card per design (v24): the card's line and price, the version buttons on the design page, opening a sister |
| `pieces.js` | the pieces of the colour on screen with their labels: Reserve (for a client of the CRM, or none), Change, Marketing, Back in stock |
| `crmclients.js` | "Find client" in the Reserve window: the till's own panel (`ui/clients.js`) and the CRM's add form (`crm/src/addclient.js`), put by the build into one closed scope, `crmClients`. Only for people who see clients in the CRM; the others type the reference |
| `ask.js` | "Ask" (the assistant): the button above the grid, on the design page and in the menu, and its panel. Staff only |
| `floor.js` | client view, the panels (`openPanel`, over `kitLayer`), report an error (a typed report asks before it is lost), the owner's review of reports (`#/reports`), the 15-minute idle lock on iPads and phones, what happens when the line is back, the back button closing panels (part 4) |
| `selection.js` | the selection: pick buttons, the page, the printed sheet, the message, the link |
| `sheet.js` | the panel behind "Share as PDF": who it is for, prices or not, share, save, print |
| `pdf.js` | the selection's sheet as a PDF file: drawn on A4 canvases, written out by hand (no library) |

**Russian words**: each file adds its own with `Object.assign(RU, { … })` at its top. A word used by more than one file, or one the server sends, stays in the table in `app.js`.

`../brands/` holds the brand logos on the brand tiles (v9): one-colour navy PNGs, made from each brand's own logo (Wikimedia Commons, the brand's website or delardi.uz, 26 Oct 2026), on white. The list of brands with a logo is `BRAND_LOGOS` in `list.js`; a brand without one shows its name.

Russian values (v10): attribute values written in English (metals, stones, finishes, notes) carry their Russian from `cat_text_ru` (one translation per distinct English text, kept apart from the stock load so a reload never wipes it). The API (v5) adds `ru` to each attribute it can translate; the page shows it in the Russian version and falls back to the built-in word list.

Sub-categories, size filter, back button (v11, API v6 — 27 Oct 2026):
- **Sub-category pages:** a category tile with more than one kind of piece (Jewellery, Accessories) opens a sub-page of its kinds — Rings, Necklaces, Earrings, Bracelets — at `#/cat/<category>`; a category with one kind (Watches) goes straight to the list. Counts come from the reference, so no extra call.
- **Size filter:** once a category or a kind of piece is chosen, the filter sheet offers the sizes that kind has in stock, scoped per category (watches use case size instead). `cat_models.size_keys` holds each model's in-stock piece sizes (rebuilt in `cat_rebuild_facets`); the API (v6) filters on them; `cat_reference` carries the per-retail-category size facet.
- **The way back:** the design page has one link above it, **"Catalogue"** (`backLink` in `model.js`), that returns to the list exactly as it was — the same filters and the scroll position. Opened from another tool it reads "Back to client" or "Back to piece" instead (`ui/back.js`). The "Home ›" line (`crumbs()`) is on the other screens only. The position is saved on the list as it is left and restored on return, so the browser's own Back behaves the same.

Price filter in full so'm (v12 — 29 Oct 2026): the price range filter now takes **full so'm** (the same units shown on the cards), not millions, and the input is a text field so grouped entry like `46 000 000` is accepted; a reversed from/to is corrected. Previously a field in millions plus a strict number input meant a normal full entry filtered everything out.

Watch movement split + spec tidy (v13 — 4 Nov 2026):
- **Watches split by movement.** The Watches category now opens a sub-page of movement tiles — **All watches** (first, so the ones with no movement on file stay reachable), then **Automatic / Quartz / Hand-wound** for those present — each opening the watch list filtered on that movement. Jewellery and Accessories are unchanged. Counts come from the reference's movement facet (movement is only set on watches, so it is the watch split); no extra API call, no data change.
- **Model page — rows that don't apply are dropped.** A spec row that belongs only to a kind of piece (ring size → rings, length/clasp → necklaces & bracelets, fastening → earrings) is no longer shown as "TBC" on pieces it can't apply to; it is dropped when empty, and still shown if it happens to carry a value. `SPEC_ONLY_FOR` in `model.js`.
- **Model page — stoneless pieces collapse.** A piece with no stones (empty `stone_keys`, the same signal as the "no stones" filter) reads a single **"No stones" / "Без камней"** line in place of the empty stone block, at the top fact and in the Specifications. Genuinely-unknown fields on pieces that do have stones still read "TBC".

Refresh (24 Nov 2026) — retire, keep, add:
- **Gone:** the dark theme (one light look in every tool); the "Retail category" way in (`#/types` now opens Category, whose sub-pages are the same kinds); dimmed tiles (a brand, kind or collection with nothing in stock has no tile; its sold-out models are still found by search and in a list set to "All"); filter options with 0 behind them, and any group left empty (a chosen option stays at 0 so it can be taken off).
- **For the catalogue owner only** (`can_manage`): the "least complete first" sort and the "details still TBC" filter.
- **The selection** (`selection.js`, `#/selection`): pieces ticked on the cards or on a model page (the colour on screen), shown side by side with what a client may see (material, stones, size, price; no stock counts, serials or TBC). From there: a branded sheet (the Delardi mark, the boutique's address, the brands' logos, who prepared it; an optional "prepared for" line and a prices switch, neither kept), the same list copied as a message, and a link for a colleague (`#/selection?p=<model>~<colour>`), which opens their list without touching one's own. The device keeps references only (`cat_cart`), at most 24.
- **The selection's page** (slice 6.3): from 1024 px the list beside one frame with the number of pieces, the total and the buttons; narrower, the buttons, the list, the total. In client view a line shows no brand, no reference and no "Sold out", and Copy the link, Clear and the discount fields are not there.
- **Remove and Clear, with Undo** (9 Dec 2026): "Remove" on a line and "Clear the selection" happen at once and show the kit's undo bar (`ui/undo.js` `kitUndo`) for 15 seconds, in place of the old toasts. Undo puts back the piece at its place with its discount, or every line of a cleared list with the discounts. The reverse (`cartRemoveAt`, `cartClear`) reads the selection as it is when Undo is pressed: a piece already back is not added twice, the old place is kept within the list's length, pieces added since a Clear stay after the old lines, and the list never passes 24 (Undo of a Remove into a full list says "The selection is full…" in the bar). The bar stays while moving inside the Catalogue and the page on screen is redrawn after Undo; it ends on Lock, when the sheet's panel opens and when a colleague's list is taken over. The ticks on the cards and on a model page are plain switches and keep their toast. A list opened by link has no Remove and no Clear. The checks move the page's clock (`page.clock`); the page has no switch for it.
- **The sheet is a PDF file** (9 Dec 2026, `pdf.js`): printing did nothing on the iPads (Safari ignores a print call that does not come straight from the tap), so the page makes the file itself. Each A4 page is drawn on a canvas (1240 × 1754 px), kept as a JPEG and written into a PDF 1.4 by hand: no library, nothing loaded from outside; the text in it cannot be selected. The file is made when the panel opens and again when the name or the prices switch changes; the button reads "Preparing…" until it is ready, then "Share PDF" where the device can share a file (`navigator.canShare`: the iPad's share sheet, so Telegram or Files) and "Save PDF" elsewhere (the downloads). It is named `Delardi_Selection_<name>_<dd.mm.yyyy>.pdf`. Photos are fetched from the catalogue's storage (it must answer with CORS headers; a photo that is missing or does not come within 6 s gives way to the words "Photo coming soon"). "Print" stays as a second button on a device with a mouse; the sheet then prints alone (`#print` in `css/selection.css`), and every other page prints as itself. The checks read what was drawn from `S.selSheet.pdfText`.
- **Guideline v2:** the top bar and the menu are the kit's (`ui/shell.js` `kitHeader`): the switches are the selection, client view and hide amounts (in the menu at every width); the menu's sections are the start, Brands, Category, Collections and, for the owner, Error reports; the selection stands once, with its count, under "With a client". Client view is the kit's client bar: the wordmark (no link), the name, the language and the way out only, no menu. 44 px to tap; no text under 11 px.
- **One list engine** (9 Dec 2026, owner's decision J): the list and its filter sheet run on the server's filter engine only (API `filter_version` 2: `filtersFromV2`, `listHashV2`, `v2List` in `app.js`, `openSheetV2` in `filters.js`). The older list, its sheet, its pills and its form of address are gone from the page.
  - **"In stock" is the boutique.** Availability is All, In stock (`avail=boutique`), In transit, To order, Sold out; a design that is only on its way is under In transit, not In stock. The tiles' "N in stock" (`cat_reference`: designs with a piece in the boutique) is the number of designs their list opens on. New arrivals on the start screen are the first eight of the list "See all" opens.
  - **Old addresses keep working.** A link or bookmark in the old form is translated when it is opened and the address is rewritten in the new form (`fromOldAddress`): `stock=in|transit|order|out|all` → `avail=boutique|transit|order|out|all`; `collection=<name>` → `coll=<brand>::<name>` for each brand that has it (among the brands named); `nostones=1` → `stonep=without_stones`; `size=<label>` → the server's size keys with that label and `cmin`/`cmax` → the case sizes on file within the range (both read from one `facets` call). `brand`, `category`, `type`, `gender`, `metal`, `stone`, `movement`, `q`, `pmin`, `pmax`, `incomplete` and `sort` are written as before. A part with no equivalent left (a size or collection that is no longer there) is named in a toast. Every link the page builds is in the new form.
  - **If the server answers `filter_version` 1** (its setting `CATALOGUE_FILTER_V2_ENABLED` is off), there is no other engine to fall back on: the list area reads "The catalogue list is being updated. Please try again in a few minutes, or tell the administrator." The start screen (without New arrivals), the tiles, model pages, opened recently, the selection and the reports work as usual. Each time a list is opened the reference is asked again, so the list comes back without a reload once the setting is on.
  - **The API's plain `list` stays**: the page still calls it by ids, for the cards of a filtered page (`v2List`, in batches of 40) and for "Opened recently". Its flat filters (`stock=…` and the rest) are no longer sent by the page.

New designs from the stock upload (API v18 — 29 Nov 2026): a design the Stock upload creates is marked new (`cat_models.is_new`). The API sends `is_new` with every list card and the model page; the page shows a "New, details incomplete" mark on them (not in client view), and on the model page the catalogue owner (`can_manage`) gets a "Details complete" button that calls the API action `clear_new {model_id}`, which takes the mark off and answers `{ ok, model_id, is_new: false }`.

Brand tiles for brands on their way (3 Dec 2026): a brand gets a tile when it has designs in the boutique, in transit or to order (owner's decision, so the team can learn a new brand before its first order arrives). `cat_reference()` brands carry `in_transit` and `to_order` beside `in_stock`, all three counting designs (migration `20261208_cat_ref_brand_transit_order.sql`). The tile reads "0 in stock · 29 in transit · 29 models" and, for a brand with nothing in the boutique, opens its list on In transit (else To order) rather than on an empty In stock. Logos added for Akillis, Franck Muller and Vhernier.

The filter sheet keeps up with the person (slice 6.0, U1-3 — 20 Dec 2026): every edit (a chip, a price keystroke, the tick, Clear filters, closing or opening the sheet) raises the request token at once, so a count still on its way is ignored whether it succeeded or failed, and the counts are asked again after one pause (300 ms) for every kind of edit. An answer updates the counts, the chips and the button in place: the price fields, the focus, the caret, the on-screen keyboard and the sheet's scroll are not rebuilt. The prices stay as typed, also after the field loses focus; the server's tidied filters update the chips, never the price fields. The button is off and reads "Updating…" / «Обновляем…» from the first keystroke or tap of an edit until the count for that edit is in, then "Show N" ("Show 0" for a true zero). A failed or unreadable count reads "Could not count. Retry" / «Не удалось посчитать. Повторить»: a tap or Enter asks again and applies nothing. The checks hold, reorder, fail and spoil the mock's count answers (`holdFacets`, `releaseFacets`, `failFacets` in `qa/mock.js`) at iPad and phone widths.

Held pieces (API v23 — 22 Dec 2026): a design whose only pieces are damaged, reserved or booked out is in the house but not offered, and no longer reads "Sold out".
- **The word** comes from one place (`availOf`, `STOCK_WORD` in `app.js`), first match wins: In stock, In transit, To order, **Damaged / Повреждено**, **Reserved / В резерве**, **Marketing / Маркетинг** (the database's `booked_out`), Sold out. It stands on the card, the design page (with the number of pieces), a colour's chip and the selection. A held design is not dimmed, and a design opens on its held colour rather than on an empty one.
- **In client view it is "On request" / «По запросу», never the reason** (a sold-out design, colour or selection line that a client opens says the same: `stateShown` in `app.js`). The page does not ask for the reasons there (`held_reasons`, in `call`), drops them from what it keeps when client view comes on (`dropReasons`, `heldBoxes` in `floor.js`), and asks for them again when it goes off (`heldReasons`; until they come the word is "Held" / «Не в продаже»). What leaves for the client says "On request" too, whoever makes it: the PDF, the printed sheet and the copied message (`sheetMark` in `selection.js`).
- **The filter** has one more choice for staff, "Held (damaged, reserved, marketing)" / «Не в продаже (повреждено, в резерве, маркетинг)» (`avail=held`), offered when there is something behind it. Sold out lists only what is really gone. In client view the choice is not offered; an address that names it reads "On request".
- **With an older service** (no `capabilities.held_reasons`) the page says today's words, never sends the question, and ignores `avail=held`.

Reserved for a client (API v27, 26 Dec 2026; `pieces.js`, `crmclients.js`; checks: `qa/areas/reserve.js`, with a stand-in for crm-api in `qa/crm.js`):

- The Reserve window finds the client in the CRM, or leaves it empty. The piece then says for whom, and the name opens the client's page there, with the way back. The CRM shows the piece on that page, under Reservations.
- **Change** on a reserved piece (another day, client or note) keeps it reserved. The page offers it only when the service says so (`piece_change`).
- Whoever has no right to the CRM sees neither the search nor a name, only the reference. In client view none of it is there.

Reserved and Marketing (API v25, 25 Dec 2026; `pieces.js`):
- **The pieces one by one** stand on the design page for staff: serial, size, label, until when, for whom, the note. The client's name comes only to people who may see clients, the others read the reference. The labelled pieces come first; over six, a button shows the rest.
- **Reserve, Marketing, Back in stock**: for people with "Reserve and lend pieces" or "Manage stock" (`can_reserve`). The database decides again; its refusal comes as 409 and is said in the panel (403 would lock the page). After every try, refused or not, the design and its cards are asked again.
- **Sell this** (API v26, 26 Dec 2026): on a piece in stock, for people who may make sales (`can_sell`). A link to the Cash Registry, `#/sell/<serial>`; the till looks the piece up, applies its own rules and posts nothing. An older service does not say `can_sell`: no button.
- **Nothing is released by itself**: past its day a label reads "was until …". Damaged is set in Inventory only.
- **Three filters** (`avail=reserved|marketing|damaged`) in place of Held; a card in such a list says that word though another piece is in stock.
- **Client view** has none of it: not drawn, not asked for, dropped from memory (`dropReasons`), and such an address opens the default list.
- **With an older service** (no `capabilities.piece_states`) the page is as before: "Held", no pieces.

One card per design (API v24 — 24 Dec 2026): references that differ only in gold, carat or strap colour stand on one card, when the database's switch is on (`capabilities.folds`). Off, or with an older service, nothing is asked and every screen is as before.
- **The card** opens the version that can be had (in stock first, then one with a photo, then the lowest price) among those the filters let through. Its line says what there is ("0.10 to 2.00 ct, 2 golds"), its price is "from" the lowest of the versions in the same state. Staff read the design's number on it, or the reference when they searched.
- **The design page** has a row for each thing the versions differ in; nine values or more are a list. A version keeps its own reference, address, price, stock and photos. A sold-out version is not offered, unless it is the one that is open. A button that would also change the gold, or opens a version that is not in stock, says so.
- **Collection, style and setting** are taken from a sister when a version has none, with a dotted line for staff (`borrow`); never the carat.
- **Who bought it** shows this version first, "All versions" beside it.
- **In client view** no reference and no reason stands on a button, and the service leaves out what is sold out (`offered`).

The house look (guideline v4 — 22 Dec 2026): the page takes the whole of `ui/kit.css` (`build.py` puts it at the top of `css/base.css`); the Catalogue's own files hold only what the kit does not have, in the kit's variables.
- **A start that fails** (`start()`, `startPage()` in `app.js`): refused with 401 or 403, the home page takes over. Any other failure (no line, 429, 5xx, no answer in 20 seconds) keeps the person signed in: the bar, the menu and Lock, one framed line with the reason, and "Try again"; without a line it opens by itself when the line is back. In client view the bar stays the client's, the sentence is a plain one (never the service's own words), and the address and Back are held as in the open page.
- **Every wait has an end.** `call()` (`app.js`) cuts a request after 20 seconds (`apiLimit`): the place that asked says "The server did not answer. Try again."; the "No connection" band stays off. A save that was cut (a report, a piece's label) may have arrived, so the panel never says "not saved" of it (`saveFailed`). An answer that breaks off midway is no answer: the same sentence.
- **A save that arrives late.** The service refuses a piece's label when the piece is no longer what the page showed (`cat_set_piece_state` compares the state and its time), so a late one never lands on a newer one. `report_close` compares nothing: an answer to a report is therefore not cut after 20 seconds, only the wait for it; it stays under way for two minutes, and the next answer to that report waits for it, 15 seconds and no longer (`answerReport`, `floor.js`).
- **What went wrong is kept as the sentence itself** (`failure`, `said` in `app.js`), not as its translation: `whyText` puts it into words where it is drawn, so it follows the language of the page.
- **The line is back** (the browser's `online`): the band goes, and a list, a design, the reports or a list of the start page that failed is asked for again (`dropFailed`). On the start page new arrivals and the designs opened recently say so when they fail, with Try again.
- **Days are Tashkent's,** whatever the device says, in one form: "18 Nov 2026", with its time "18 Nov 2026, 01:30" (`fmtDate`, `fmtDateTime` in `app.js`).
- **The bar** holds the wordmark, the name, the person, Lock and the menu. Selection (with its count), Show to a client and Hide amounts are in the menu under "With a client" (`menuSwitches` in `app.js`). Client view is also one tap above the grid (`clientViewButton` in `floor.js`) and on the selection. There is one client bar and no second line under it.
- **A notice or an error:** `toast(text)` goes by itself after 3 seconds; `toast(text, true)` is an error and stays until it is closed. `errorPanel(title, text, retry)` stands where a list or a page did not load and names what failed.
- **A stock word** is `stockWord(state)`: slate, never boxed, a lock before Reserved and a truck before In transit; Damaged is in the alert red.
- **A piece without a photo** reads "Photo coming soon". **Money** is so'm / сум everywhere, on paper too.
- **A panel on a page** is the kit's `.frame`. The page has no width limit.
- **The row above the grid** (search, Filters, Brand, Category, In stock / All, client view) scrolls away with the page. A search still waiting is applied before the filter panel opens. An order other than the usual one is named beside the count.
- **On the design page** a missing or doubtful fact is a word, "TBC" or "Check", not a sign; in client view an empty fact is left out. Until a colour is chosen the price is "from" the lowest of the colours that stand as the one shown does; the colour chosen shows its own price. "from" stands only when the colour shown has a price itself.

What a client reads (client view, slice 6.3). The rule: nothing names the brand, a reference, a reason or what is still to complete.
- **The address bar** counts too. An address that would say a reference, a search the staff typed or a staff filter stands there as `#/c/<n>`, the n-th address kept for the tab (`shownHash`, `realHash` in `app.js`; `parseHash` reads the real one, and so does the rest of the page). Client view left, the real address is back. An address from another tab opens the start page.
- **Back** walks through the steps made in client view: they are written to the history by hand, marked (`go`), because a step the browser makes itself cannot be told from one before client view, and was held.
- **A card is a framed tile** (Alex, 23 Dec 2026: white tiles on a white page ran into one another): a sky line round it, the photo on white, the words on the pale fill. Matching pieces on the design page look the same.
- **The grid** leaves sold-out designs out and counts without them. A card has no brand line and no reference; the brands are still a way in.
- **Texts** go through `forClient` and `nameShown` (`model.js`): a text that names the brand, a reference of the design or Colibri is not shown at all; a design's name only loses that part. Every new text on a client's screen goes through one of them.
- **How a brand or a reference is recognised in a text:** in any case, with or without accents, with a space, hyphen, dot, slash
  or nothing between its parts, and for the brands on a short list in Cyrillic too. Only the design's own brand is looked for;
  an abbreviation is not recognised. A colour without a name is "Colour 2" to a client, never its code.
- **A search the staff made** stays on when client view starts, but its words are not shown: the title says "Search results".
- **The sort** in use stands as small words beside the count when it is not the usual one (staff and client; a client is not
  offered the sort by reference).
- **A colour without a name** reads "Colour 2" / «Цвет 2», never its code.
- **Not offered:** the sort by reference, "Key details TBC", the counts on filter options, the reports (`#/reports` opens the start), the menu.

"Ask" (28 Dec 2026; `ask.js`, `css/ask.css`; the service is `assistant-api`; checks: `qa/areas/ask.js`, with a stand-in for the service in `qa/mock.js`, `setAsk`):
- **The button** is there only when the service says so (`status`, asked once the page is open, never before it). Off, a refusal, no line, an answer that is not one: no button and no word about it. It is asked again when client view is left, when the line is back and after an answer of 503. A status that comes late puts the button in its place without drawing the page again (`askPlace`).
- **The conversation** lives in `S.ask` while the page is open; closing the panel keeps it. `askDrop()` (Lock, client view, New question) puts a new object there: whatever was on its way finds another `S.ask` and is dropped. An answer that comes while the panel is closed is there when it is opened again.
- **The cards** are drawn from `catalogue-api` by the ids in the answer (five at most), and all of them are asked again with every answer and every opening. A design the list does not return has no card. A card is one reference, with its own price, also where a design has versions.
- **"Show all N"** turns the service's filters into the list's address (`askMore`). Filters the address cannot carry whole would open another number: then there is no such button.
- **Its call** is its own (`askCall`): 50 s, no band and no toast. A question that fails goes back into the field; an example that fails while something else is typed there leaves the typing alone and stays in the panel with Try again. Only a refused question or remark (401) locks the page; a refused status does not.
- **A question** has 500 characters at most, here and in the service. The field cuts a longer paste; the panel then says so (`askPaste`) until the person types or asks.
- **On a phone** the panel takes the part of the screen the keyboard leaves (`askFitNow`).
- **Text from the service is text**: `textContent`, never markup.

On paper (A4, `css/print.css`): a page printed from the browser shows what is read, without the bar, the search, the switches and the buttons; three cards in a row; a design's photo beside its facts. The check is `node qa/v4-print.cjs` at the root; the client's own sheet is not this but the PDF above.

`../app/` holds the home-screen manifest and icons (the brandbook monogram, white on navy). There is no service worker: nothing is kept for offline use.

## Checking it

```
cd catalogue/src
node qa/test.js                  # everything
node qa/test.js list design      # only these areas
```

Each area is a file in `qa/areas/` and opens its own pages, so it runs alone or with the others: `shell` (sign-in, Lock, the bar and the menu), `start` (how the start can fail, for staff and in client view), `list`, `filters`, `design`, `client`, `reports`, `reserve`, `selection`, `sheet` (print and PDF), `held`, `pieces`, `folds`, `ask` (the assistant's button and panel), `ends` (every wait has an end, the line is back, a reason in both languages, a report answered late, the days). What they share is in `qa/page.js`.

`qa/mock.js` stands in for `catalogue-api`: invented brands, references and
prices, no real stock. It answers `filter_version` 2; `setV2(false)` makes it answer 1, for the checks of the
"being updated" message. A group of checks opens old-form addresses and reads what the list is asked for. The checks run offline in Chromium through Playwright
and cover:
- the passcode gate
- the start screen and the three ways in
- search
- the list's sort, filters, pills and "show more"
- sold-out models and the TBC mark
- the eye button
- opened recently
- Russian
- the lock and an expired session
- the iPad-portrait and phone layouts: tap targets, and nothing scrolling sideways
- the house look: an old dark choice ignored, square and flat, the house colours only, the whole width used, one tap to client view, notices and errors

They also cover:
- sub-category pages (v11): a category with several kinds opens its kinds; a single-kind category (Accessories) goes straight to the list
- the watch movement split (v13): Watches open an All watches / Automatic / Quartz / Hand-wound sub-page, each movement tile filtering the list
- the spec tidy (v13): a stoneless piece reads one "No stones" line, and a row that doesn't apply to the kind of piece (ring size on earrings) is dropped while applicable unknowns still read TBC
- the size filter (v11): offered on a category/kind, scoped to it, in-stock sizes only, kept out of watches; reaches the API and shows as a pill
- the way back (v11): returns to the list with its filters and the scroll position restored
- in transit (v8): models whose pieces are shipped but not in Colibri yet say "In transit" rather than "Sold out", have their own filter (they are not under "In stock", which is the boutique), and the model page shows how many are on their way and when they were shipped (staff only)
- the facts at the top of a model page opening their lists (collection, category, type, metal, each stone, movement, gender)
- photos: the first photo on list cards, the gallery per colour with thumbnails (one photo at a time; a thumbnail, a swipe or the arrow keys change it, and nothing scrolls sideways), a colour without photos borrowing another colour's (marked)
- the model page: colours, carried-over facts, marks, TBC, Russian
- the metal, stone and movement filters
- client view: what it hides, that it survives a reload, and that locking ends it
- reporting an error and the owner's review
- back closing panels
- held pieces: the words per state and in Russian, the filter choice, the selection, PDF and message, client view (no reason asked for, kept or drawn), the view changing while an answer is on its way, and a service from before (`setHeld` in the mock)
- the idle lock on an iPad, held across a closed page and not applied on a desk computer
- opening without a connection

## The API

`api/index.ts` is the deployed `catalogue-api` edge function, kept here so the
page and its API can be read side by side. It is deployed from Supabase, not
from this repository.

**No key and no catalogue data, ever, in this repository.**

### v19 — To order (30 Nov 2026)

A design can be marked orderable in the database (`cat_models.to_order`, `cat_variants.to_order`), with no piece in stock needed.

- **`list` rows** gain `to_order`, `order_price_min_uzs` and `order_price_max_uzs` (null when no order price: the page says "Price on request"). Colour dots also carry `to_order`.
- **`model` colours** gain `to_order`, `order_price_uzs` and `order_sizes` (free text such as "50-60").
- **`list` filter `stock`** takes a fifth value, `order`: the marked designs, with or without pieces. `stock = "out"` leaves marked designs out. In filter version 2 the same is `filters.availability = "order"` (answered by the database function; the page needs no extra call).
- **Sort `newest`** starts with `avail_rank` (0 in stock, 1 in transit, 2 to order, 3 the rest) instead of `in_stock`.
- **Opens on what is in the boutique** (2 Dec 2026): a list whose address names no availability shows what is in the boutique (`availability=boutique`), shown as the In stock pill and the pressed In stock switch. Taking the pill off, the All / In stock switch and the Stock chips are the person's choice: written in the address (`avail=all` too) and kept for the browser session (`sessionStorage` `cat_avail`), so later lists opened without one use it. A search with text and no availability in its address looks in everything, so a reference not in stock is found; links to a design, and the selection, are not affected.
- **Hidden designs** (2 Dec 2026, still v19): a design the to-order rows created, then taken off order, that never had a piece (`cat_models.hidden`) is not in the Catalogue: not in any list or count of either filter version, not in search or Sold out, not in the start screen's tiles; its model page answers 404 ("That model is not in the catalogue."). It stays in the database and comes back when marked to order again or when a piece arrives.
- **Price filter and price sorts** (filter version 1, 2 Dec 2026, still v19) read `cat_models.list_price_min_uzs` / `list_price_max_uzs`: the order prices of a design that can only be ordered, the piece prices otherwise. A design to order is found and sorted by its order price, as in filter version 2.
- **Page:** the Stock filter and its chips read All, In stock, In transit, To order, Sold out (URL `avail=order`). A card is "To order" when the design is marked and has nothing in stock or in transit; it shows the order price, or "Price on request", behind the same eye button as other prices. A marked colour with pieces keeps its usual view and adds the line "Can also be ordered" (with its sizes to order when set). Since 2 Dec 2026 the line shows on any colour with pieces (in stock or in transit) when some colour of the design is marked, and names the marked colours (with their sizes) when another colour than the one shown can be ordered.

### v24 — one card per design (24 Dec 2026)

Needs migration `20270106_cat_fold_02_page.sql`: run it before this version is deployed. Then the switch (see the migration's section in `db/migrations/README.md`).
- `reference`: `capabilities.folds`. `list`, `facets` and `model` take `folds: true`; `list` and `facets` by filter also `offered: true`.
- A row, the model and its related designs carry `fold: {fold_id, design_no, versions}`; the model page also `borrow` and `fold_buyers` (`fold_buyers_count` without client access).

### v23 — held pieces (22 Dec 2026)

Needs migration `20270102_cat_held_01_counts.sql`: run it before this version is deployed.

- **`held`** (true or false) on every design and colour the service sends: `list` rows and their `colours`, and in `model` the design, its colours and the related designs. True when nothing is in stock, in transit or to order but a piece is damaged, reserved or booked out.
- **Why** is for staff and never sent unasked. A request with `held_reasons: true` (exactly `true`) also gets `qty_damaged`, `qty_reserved` and `qty_booked_out` on the same rows, and in `facets` the option `held`. The service cannot know which view a screen is in, so the page asks only outside client view; any other caller gets no reason.
- **Filter:** `stock = "held"` and `filters.availability = "held"`; `stock = "out"` leaves held designs out.
- **`reference`** says `capabilities.held_reasons: true`: a page asks only a service that says so (filter version 2 refuses a key it does not know).

"To order" on the start screen (25 Dec 2026, owner's wish): a card between Collections and Selection, and a line in the menu, open the list of every brand's designs that can be ordered (`avail=order`). The card says how many (`to_order` of `cat_reference`, summed) and names the brands with the most; with nothing to order there is no card and no line. Opening it does not change what the lists open on.

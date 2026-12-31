# Labels

The tool that prints the tags of the pieces in store: pick pieces, see their tags as they will print, print them, and keep a record of every print. A tag carries a QR with the piece's tag code, so a scanner at the till finds the piece.

Who may use it: a login with the right "Print tags" (`can_print_tags`). The database step gives it to nobody; it is switched on in Access. Without it every request is refused and the page hands over to the home page.

The design, with the reasons for each rule: `Labels_Tool_QR_Tags_Design_29Dec2026.md` in the project's knowledge folder. The build plan for this page: `Labels_Part2_Labels_Page_Plan_29Dec2026.md` there.

## What is built

One screen, no tabs, and the preview that opens over it:

- **What to show:** "No tag yet" (the start), "Price changed", "All in store", each with its count; a brand; an arrival (brand and date, newest first, with how many pieces and how many without a tag; those without a date under "No arrival date"); a search by serial, article, tag code or Colibri barcode.
- **The list:** a piece a row: a tick box, brand, article, serial, the Catalogue's Russian name, price, arrival, state, and the tag's state: "No tag yet", "Printed 12 Dec 2026" or "Price changed". The service gives 500 pieces at most and says how many there are.
- **What is chosen:** a line at the bottom of the window with the count, "Clear" and "Preview and print". What is ticked stays ticked when the filter changes. The tick box in the head ticks, or unticks, the rows shown.
- **Layout:** one of `LAYOUTS` (`tagdraw.js`), remembered on the device.
- **Preview:** "Preview and print" opens the chosen tags over the page, drawn as they print and enlarged, each inside a line that shows where its paper ends (the dumbbell with its two ends and its neck, where the printer will set it). Above them: how many tags, which printer to choose in the print window, and what a tag could not say (no price, a material without a word, a line cut short, a code that is not valid, a piece no longer in store), each note with the piece's serial.
- **Print:** "Print" opens the browser's print window. On paper there is one tag a sheet, the sheet of the tag's own size, and nothing else. The page sends nothing to a printer by itself: the person picks the printer in that window, on the PC with the tag printer.
- **The record:** when the print window has closed the page asks "Did the tags print?": "Yes, all N", "Not all" (the tags of the print, to untick those that did not) or "No". Only what the person confirms is recorded, and it is no longer ticked afterwards.

There is no screen for the history of prints and none for settings.

## Files

| File | What |
|---|---|
| `app.js` | the start: the helpers, the header, the session and the lock, the idle lock, the boot |
| `words.js` | the Russian for every English sentence of the page, and how a day is written |
| `data.js` | the state (`S`), the requests to `labels-api`, the start and the list, what is chosen, the layout |
| `list.js` | the screen: the filters, the pieces, the line of what is chosen |
| `printing.js` | the preview of the chosen tags, the print, the question after it and the record |
| `qr.js`, `tagwords.js`, `tagdraw.js` | the tag: its QR, its words, its drawing in the two layouts |
| `css/` | the styles around the shared kit (`ui/kit.css`): `base.css` the page, `list.css` the filters and the pieces, `tags.css` the drawn tag, `preview.css` the preview and the question after a print, `print.css` paper; `build.py` holds their order (STYLES) and the scripts' (MODULES) |
| `template.html` | the shell the build fills |
| `build.py` | builds `../index.html`: `python3 build.py` |
| `api/` | `labels-api`, the only route to the data (its own `README.md` says what it takes and answers) |
| `qa/mock.js`, `qa/lib.js`, `qa/test.js` | a stand-in for the API on invented pieces, what the checks share, and their runner |
| `qa/base.js`, `qa/list.js`, `qa/printing.js`, `qa/words.js` | the page's checks: the way in and the lock · the filters, the list and what is chosen · the preview, the tags on paper, the question and the record · the two languages, the widths and paper |
| `qa/states.js` | the screens by name with the steps that lead to them, for the checks shared by all tools (`qa/lib/v4tools.cjs` at the root takes all of them) |
| `qa/*.test.cjs`, `qa/tagdraw.html`, `qa/fixtures/` | the checks of the QR, the tag's words, its drawing and the service |

## Build and check

From this folder:

```
python3 build.py && node qa/test.js          # everything, with one count at the end
node qa/test.js list                         # one part or several: base, list, printing, words
ONLY="search" node qa/test.js list           # only the groups whose name holds these words
SHOTS=<folder> node qa/test.js               # pictures on the way
node qa/qr.test.cjs && node qa/tagwords.test.cjs && node qa/tagdraw.test.cjs && node qa/api.test.cjs
```

The checks need Playwright with its Chromium. They run against `qa/mock.js`: no database and no service is asked, and nothing goes to a printer (the print window is replaced by a stand-in, and the paper is read from the PDF Chromium writes, by `qa/lib/pdf.cjs` at the root: the sheets, their size, their words and where the QR lies on each).

The checks shared by all tools open this page too, from the repository's root: `TOOLS=labels node qa/v4-shell.cjs` (the bar, the menu, the keyboard, the sizes, at every width) and `TOOLS=labels node qa/v4-print.cjs` (the list on A4, and the tags: a sheet for each, of its tag's size, with its words and nothing else). Nothing of this page is on their list of known findings (`qa/v4-known.json`).

## How the page works

- **The state** is `S` (`data.js`): the session, `start` (who asks, the counts, the brands, the arrivals), `filter` (`which`, `brand`, `arrival`, `q`), `list` (`total`, `pieces`), `chosen` (a Map from a piece's reference to the piece as it was last read) and `layout`. `loadStart()` asks for the start and, the first time, for the list after it. `loadList()` asks for what the filter leaves. `chosenList()` gives the chosen pieces in the list's order.
- **The filter** always names `which`; brand, arrival and the search are sent only when they are set, never as null (the service refuses null). A brand narrows the arrival list to its own arrivals.
- **The search** asks 300 ms after the last key, and at once on Enter. A tag code is 12 digits however they are spaced, so the page sends the 12 digits alone; anything else goes as typed, without the blanks at its ends.
- **Two answers:** the one to the newer request counts, whichever comes first. While a list is on its way the pieces of before stay, dimmed: "Loading…" stands where their number was, and none of them can be ticked or unticked until the answer is there. What is chosen stays chosen, and Clear, the filters and the search keep working.
- **A lock** (the button, 15 minutes idle on a touch device, a session that ended, the right taken away: 401 and 403 from any request) drops the pieces, what was chosen and what was typed, and hands over to the home page's sign-in. The layout stays: it belongs to the device. Of a print that was not confirmed yet the tab keeps the number of tags ("How a print works").
- **The widths:** the list is a table from 1200 px, where its nine columns have room, and a block of lines for each piece below. On paper it is always a table, on A4, without the tick boxes: each of its eight columns has a share of the sheet's width (`css/print.css`), what is longer takes another line, and the tag's state stands in plain words, only "Price changed" in bold.
- **No piece to show**, or a list that did not come: one row of two cells, the empty cell of the tick boxes and the words across the other columns, so that the row has the head's columns on paper too.
- **Text from the data** (a brand, an article, a serial, a name) is set as text, never as markup.

## How a print works

- **Before the tags are drawn** (`openPreview()` in `printing.js`) the page reads the chosen pieces by their ids (`readPieces()` in `data.js`), whatever the filter shows, and with them, at the same time, the start and the list. A tag is drawn from what was read, so a piece that was re-priced since it was ticked has today's price. While it reads, the button says "Loading…", a second press does nothing and no piece can be ticked. If the pieces cannot be read, no preview opens, the page says so and the ticks stay; counts or a list that did not come stop nothing.
- **What is left out:** a chosen piece that is no longer in store is not drawn and loses its tick; a note names it. A piece whose tag code fails its check is not drawn, not printed and not recorded; a note names it and it stays ticked. With no tag to draw, "Print" is off. A print takes 500 tags, as a record takes 500 pieces: with more chosen the page says so and opens no preview.
- **The preview** is `#print-view`, a layer of the kit over the whole page (`kitLayer`): Escape and "Back" close it and keep the ticks; once "Print" was pressed they raise the question instead, until it is answered (a browser may never say that its print window has closed). The same tags, at their true size, wait in `#print-sheet`, a child of `body` that no screen shows.
- **On paper** (`css/print.css`): while the preview is open `body` has the class `printing-tags`, and everything but `#print-sheet` is left out. Each tag takes its layout's named page (`tag-58x31`: 58 x 31 mm, `dumbbell-56x13`: 56 x 13 mm, no margin) and ends its sheet. Without a preview the page prints its list on A4.
- **The batch:** each press of "Print" (`printNow()`) makes a reference of its own (`crypto.randomUUID()`), kept through every try to record that print, so the database holds one row for a piece and a batch however often it is sent. A print started from the browser's own menu while the preview is open is asked about in the same way.
- **The question** (`askPrinted(batch)`) is the kit's dialog. Only an answer ends it: Escape, a tap beside it and "Back" leave it open and the batch kept. "No" records nothing, keeps the ticks and leaves the preview open to print again. From the press of "Print" until the answer is on record or given up, leaving the page asks first (`kitUnsaved`).
- **The record** (`recordPrinted(batch, pieces)`) sends the batch, the layout and of each piece its reference, its tag code and its price as they were drawn (`price_uzs` is null for a piece without a price). While it is on its way the question says "Recording…" and takes no answer. A press on a button that records, on "Leave unrecorded" or on "No", in a step's first 300 ms is taken for the second tap of a double tap and does nothing.
- **Afterwards:** on record, the pieces are unticked, the question and the preview close, the page says how many were recorded and reads the start and the list again.
- **A record that did not go through** (no connection, an error of the server, a lost answer, a refusal of its shape) keeps the question open under "The record is not confirmed", with what went wrong and "Try again", which sends the same batch and the same pieces. "Leave unrecorded" gives it up: the page says that the tags may not be recorded, closes the preview, keeps the ticks and reads the start and the list again, which show what is on file.
- **A record that the database refuses** (409: a piece is not on file with the code that was drawn) is refused whole, and the refusal does not name the piece. The page reads the batch's pieces by their ids. Those that are gone, or have another code by now, are marked in the list of the batch and take no tick; "Record the ticked ones" records the rest on the same batch. A piece that is gone loses its tick in the list; one with another code keeps it, and its next tag is drawn with that code. When no such piece is found, or the reading fails, the same batch can be sent again.
- **A lock** takes the preview, what waits for the paper and an open question with it (`dropPreview()`, called by `forget()` in `data.js`); an answer still on its way finds nothing to finish.
- **A lock before the answer** (`keepUnconfirmed()`, called by `lockDown()` and, as `leaving`, by the kit when it ends the session itself: idle time, the 8 hours, Lock in another tab): from the press of "Print" until the print is on record, answered "No" or left unrecorded, the tab keeps the number of its tags (`labels_unconfirmed` in `sessionStorage`), and no piece, code, price or batch. The next start that comes takes the number out and says once, in the kit's dialog, that this print was not confirmed and may not be on record, and that the list shows what is on record (`sayUnconfirmed()`). The question itself is not asked again.

## The tag rules, in short

- The tag code is `ops_pieces.tag_code`: 12 digits, the first a 2, the last the GS1 check digit. The register gives it; nobody writes it by hand. A code that fails its check is never drawn (`tagCodeOk` in `qr.js`).
- The QR holds these 12 digits and nothing else: version 1 (21 x 21 squares), numeric mode, error correction H.
- Two layouts: `tag_58x31` (58 x 31 mm, a QR square is 4 printer dots) and `dumbbell_56x13` (56 x 13 mm, 3 dots). One printer dot is 0.125 mm, and every edge of a QR lies on a multiple of it.
- The printer sets a dumbbell 3.5 mm above its place on the sheet: its paper sensor looks at the middle of the roll and sees the neck, not the ends (measured on 30 Dec 2026; the driver's start position does not correct it). So the layout has `high: 3.5` in `tagdraw.js`: the sheet is drawn that much lower, the preview shows the tag as it comes out, and the last 3.5 mm of the tag stay white. Another printer, or a roll without a neck, needs another `high`.
- The dumbbell's paper is measured too (`DUMBBELL`): the ends keep their full height for 16.2 mm, then curve in to the neck. Every line and the QR stay 0.5 mm inside it.
- The words on a tag are Russian, whatever the page's language. A material without a Russian word here is left out, not guessed.
- The class of a drawn tag is `lbl-tag`. The kit's `.tag` is the small status chip of the list.

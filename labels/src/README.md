# Labels

The tool that prints the tags of the pieces in store: pick pieces, see their tags as they will print, print them, and keep a record of every print. A tag carries a QR with the piece's tag code, so a scanner at the till finds the piece.

Who may use it: a login with the right "Print tags" (`can_print_tags`). The database step gives it to nobody; it is switched on in Access. Without it every request is refused and the page hands over to the home page.

The design, with the reasons for each rule: `Labels_Tool_QR_Tags_Design_29Dec2026.md` in the project's knowledge folder. The build plan for this page: `Labels_Part2_Labels_Page_Plan_29Dec2026.md` there.

## What is built so far

One screen, no tabs:

- **What to show:** "No tag yet" (the start), "Price changed", "All in store", each with its count; a brand; an arrival (brand and date, newest first, with how many pieces and how many without a tag; those without a date under "No arrival date"); a search by serial, article, tag code or Colibri barcode.
- **The list:** a piece a row: a tick box, brand, article, serial, the Catalogue's Russian name, price, arrival, state, and the tag's state: "No tag yet", "Printed 12 Dec 2026" or "Price changed". The service gives 500 pieces at most and says how many there are.
- **What is chosen:** a line at the bottom of the window with the count, "Clear" and "Preview and print". What is ticked stays ticked when the filter changes. The tick box in the head ticks, or unticks, the rows shown.
- **Layout:** one of `LAYOUTS` (`tagdraw.js`), remembered on the device.

Not built yet: the preview, the print and the record of it ("Preview and print" is drawn and does nothing). They come with the next step of the plan.

## Files

| File | What |
|---|---|
| `app.js` | the start: the helpers, the header, the session and the lock, the idle lock, the boot |
| `words.js` | the Russian for every English sentence of the page, and how a day is written |
| `data.js` | the state (`S`), the requests to `labels-api`, the start and the list, what is chosen, the layout |
| `list.js` | the screen: the filters, the pieces, the line of what is chosen |
| `qr.js`, `tagwords.js`, `tagdraw.js` | the tag: its QR, its words, its drawing in the two layouts |
| `css/` | the styles around the shared kit (`ui/kit.css`): `base.css` the page, `list.css` the filters and the pieces, `tags.css` the drawn tag, `print.css` paper; `build.py` holds their order (STYLES) and the scripts' (MODULES) |
| `template.html` | the shell the build fills |
| `build.py` | builds `../index.html`: `python3 build.py` |
| `api/` | `labels-api`, the only route to the data (its own `README.md` says what it takes and answers) |
| `qa/mock.js`, `qa/lib.js`, `qa/test.js` | a stand-in for the API on invented pieces, what the checks share, and their runner |
| `qa/base.js`, `qa/list.js`, `qa/words.js` | the page's checks: the way in and the lock · the filters, the list and what is chosen · the two languages, the widths and paper |
| `qa/states.js` | the screens by name with the steps that lead to them, for the checks shared by all tools |
| `qa/*.test.cjs`, `qa/tagdraw.html`, `qa/fixtures/` | the checks of the QR, the tag's words, its drawing and the service |

## Build and check

From this folder:

```
python3 build.py && node qa/test.js          # everything, with one count at the end
node qa/test.js list                         # one part or several: base, list, words
ONLY="search" node qa/test.js list           # only the groups whose name holds these words
SHOTS=<folder> node qa/test.js               # pictures on the way
node qa/qr.test.cjs && node qa/tagwords.test.cjs && node qa/tagdraw.test.cjs && node qa/api.test.cjs
```

The checks need Playwright with its Chromium. They run against `qa/mock.js`: no database and no service is asked.

## How the page works

- **The state** is `S` (`data.js`): the session, `start` (who asks, the counts, the brands, the arrivals), `filter` (`which`, `brand`, `arrival`, `q`), `list` (`total`, `pieces`), `chosen` (a Map from a piece's reference to the piece as the newest list gave it) and `layout`. `loadStart()` asks for the start and, the first time, for the list after it. `loadList()` asks for what the filter leaves. `chosenList()` gives the chosen pieces in the list's order.
- **The filter** always names `which`; brand, arrival and the search are sent only when they are set, never as null (the service refuses null). A brand narrows the arrival list to its own arrivals.
- **The search** asks 300 ms after the last key, and at once on Enter. A tag code is 12 digits however they are spaced, so the page sends the 12 digits alone; anything else goes as typed, without the blanks at its ends.
- **Two answers:** the one to the newer request counts, whichever comes first. While a list is on its way the pieces of before stay, dimmed: "Loading…" stands where their number was, and none of them can be ticked or unticked until the answer is there. What is chosen stays chosen, and Clear, the filters and the search keep working.
- **A lock** (the button, 15 minutes idle on a touch device, a session that ended, the right taken away: 401 and 403 from any request) drops the pieces, what was chosen and what was typed, and hands over to the home page's sign-in. The layout stays: it belongs to the device.
- **The widths:** the list is a table from 1200 px, where its nine columns have room, and a block of lines for each piece below. On paper it is always a table, on A4.
- **Text from the data** (a brand, an article, a serial, a name) is set as text, never as markup.

## The tag rules, in short

- The tag code is `ops_pieces.tag_code`: 12 digits, the first a 2, the last the GS1 check digit. The register gives it; nobody writes it by hand. A code that fails its check is never drawn (`tagCodeOk` in `qr.js`).
- The QR holds these 12 digits and nothing else: version 1 (21 x 21 squares), numeric mode, error correction H.
- Two layouts: `tag_58x31` (58 x 31 mm, a QR square is 4 printer dots) and `dumbbell_56x13` (56 x 13 mm, 3 dots). One printer dot is 0.125 mm, and every edge of a QR lies on a multiple of it.
- The words on a tag are Russian, whatever the page's language. A material without a Russian word here is left out, not guessed.
- The class of a drawn tag is `lbl-tag`. The kit's `.tag` is the small status chip of the list.

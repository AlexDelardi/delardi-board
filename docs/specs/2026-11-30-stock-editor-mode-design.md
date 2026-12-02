# Stock editor mode — design (release 2 of the stock upload work)

30 Nov 2026. Follows `2026-11-29-stock-upload-statuses-design.md`, section 5.

## Why

The tools must run without the Retail Director or Claude at the keyboard. Release 1 lets the team load stock by
file. What is still missing is a way to correct one piece by hand: a status set wrongly, a mistyped serial or
size, a missing photo. Today each of those needs a database change by Claude.

## Goals

- On the Stock piece sheet, a person with the right can switch on **Editor mode** and then, for that piece:
  1. change its status by hand;
  2. correct its fields;
  3. add, reorder and remove the photos of its design.
- Every change is recorded with who, when, old value and new value, and shows in the piece's History.

## Not in scope

- Editor mode anywhere but the Stock piece sheet (not in the Catalogue, not in Sales, not in the list).
- Editing a design's catalogue details (name, collection, metal, stones). Those stay in the Catalogue's data.
- Changing or undoing a sale. A sold piece is tied to its ticket; the till's void is the only way back.
- Creating or deleting a piece. The upload creates pieces; nothing deletes one.
- Training mode: no editor there.

## Anti-goals

- An edit nobody can trace. No change without a line in the history.
- A second way to sell or un-sell a piece outside the till.
- A Colibri load silently undoing a manual correction (it must raise a difference to review, as it does now).

## Approaches considered

1. **Editor mode on the piece sheet, behind a right of its own (chosen).** One switch, one place, the same sheet
   people already open. A new right keeps it to one person now and lets it be given to someone else later from
   the Access tool, with no build.
2. A separate admin page. More to build and to learn, and the piece still has to be found first.
3. Corrections through the upload file only. Works today for some fields, but slow for one piece, cannot move a
   status backwards, and does nothing for photos.

## Design

### Who

- A new right, **Edit stock records** (`board_users.can_edit_stock`), shown in the Access tool. At roll-out one
  person holds it. It needs the manage-stock right as well.
- The **Editor mode** switch appears on the piece sheet only for a login with the right. It is off every time
  Stock is opened and stays on while moving from piece to piece in that session. While it is on, the sheet shows
  a clear "Editor mode" band.
- The server checks the right on every editor action; the switch is only what the page shows.

### 1. Status by hand

- From any status except Sold, to any of: In transit, In stock, Reserved, Booked out, Damaged, Not received.
  Sold cannot be set or removed here.
- A note is required (why). Reserved and Booked out keep their usual client and until-date fields.
- Moving to In stock from In transit sets the arrival date to today if the piece has none; a piece without its
  serial still needs the serial first (same rule as "Arrived").
- Recorded in History as a manual correction, with the note.

### 2. Field corrections

Editable on the sheet, each with its own check:

| Field | Check |
|---|---|
| Serial | not empty, not a temporary number, not already on another piece of the brand |
| Barcode | free text |
| Size | free text |
| Price | whole number of soums, zero or more; empty clears it |
| Shipment, shipped date, arrival date | free text; real dates |
| Colour | one of the colours of the same design |
| Design (reference) | an existing design of the same brand; the colour is then chosen from that design |

- One Save for the fields changed; each changed field is one line in the change log (source "manual"), shown in
  History as "Serial: old → new" with the person and time.
- A sold piece: only barcode, size and colour can be corrected (its serial, price and design are on the ticket).
- Catalogue counts and search follow the change at once (the existing triggers do this).

### 3. Photos

- Photos belong to the design's colour, so a photo added from one piece shows for every piece of that colour,
  in Stock, the Catalogue and Sales. The sheet says so next to the block.
- In editor mode the sheet gets a **Photos** block: the current photos, **Add photo** (camera or library on the
  iPad, a file on a computer), **Make main**, **Remove**. Remove asks once and cannot be undone.
- The page shrinks the picture before sending (long side 1200 px, plus a 400 px thumbnail), so a phone photo
  uploads in seconds. Up to 12 photos per colour.
- The server stores them in the existing photo store and marks who added them. The main photo is the one the
  list cards show.

### Delivery

Two steps, each live on the Retail Director's go, in the usual order (database, server, pages):

- **2a** — the right, the switch, status by hand, field corrections.
- **2b** — photos.

## Left to the builder

- Where the editor controls sit on the sheet and their exact wording (follow `Tools_Design_Guideline_v2`).
- Picture format: WebP where the browser can make it, JPEG otherwise; the server accepts both.
- Whether photo actions go through stock-api or catalogue-api, as long as the edit-stock right is checked.
- How "main" is stored (the existing `ord`).

## Review focus

- A serial edit that collides with another piece, or with a row waiting in the upload queue.
- Moving a held piece (reserved, booked out) to another status clears the hold.
- A design change on a piece whose old design then has no pieces left (counts, "in stock" flags).
- A sold piece: the server, not only the page, refuses the fields it must not change.
- A photo upload that fails halfway leaves no half-registered photo.

## As built (30 Nov 2026)

Both steps are built on the branches `stock-editor-mode` (2a) and `stock-editor-photos` (2b). Decisions taken during
the build that add to the text above:

- **A corrected serial and Colibri.** A piece Colibri has seen keeps the serial Colibri knows it by
  (`ops_pieces.colibri_serial`); the Colibri load reads that row as the corrected piece, so no second piece appears.
- **Shipped date.** A Colibri load fills a shipped date only when ours is empty.
- **History** shows the colour code and the reference for colour and design changes.
- **Status select** starts on "Choose…".
- **One main photo per design.** "Make main" makes the photo the one the lists show for the design
  (`cat_models.image_key`); adding a photo never changes the main; removing the main moves it to the first remaining
  photo. Client purchase lines in the CRM follow it.
- **Left open, built in release 2f:** a History line for photo actions, closing open reviews from a hand status change,
  the arrival date of a piece that has an arrival document, and the Catalogue's website photo batch (it now only adds).
  See `2026-12-03-editor-follow-ups-design.md`, "As built".

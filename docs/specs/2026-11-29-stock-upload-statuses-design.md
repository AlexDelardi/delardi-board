# One upload file for stock: in stock, in transit, to order — and photos by the team

Approved by Alex, 29 Nov 2026.

## Why
Today new stock gets into the tools in three ways that depend on Alex or Claude: pieces in transit are loaded by
hand from packing lists, a design the Catalogue does not know has to wait for Colibri, and photos go in through a
script. The boutique must be able to run stock and inventory without either of them.

## Goals
- One upload file, on the Stock Import screen, for everything the boutique has, expects or can order.
- A person with the right can bring in a brand the Catalogue has never seen, with its photos, start to finish.
- A piece that is not physically in the boutique cannot be sold at the till.

## Not goals
- No change to how Colibri differences are reviewed.
- No euro-to-sum price conversion in the tool. Prices come from the file.
- No customer order taking (deposit, order tracking). "To order" only shows what can be ordered.

## Must not happen
- "To order" designs counted as stock, in any count, list, valuation or export.
- A wrong file quietly overwriting good data: every upload is previewed first, as today.

## Approaches considered
1. **Extend today's Import file with a status column** (taken, Alex 29 Nov). One file and one screen for every case;
   the Colibri columns stay in the template until go-live but only in-stock rows need them.
2. **A short second template** next to the Colibri one. Easier to type, but two files to explain and maintain.
3. **An on-screen "add piece" form** as well as a file. Most work; a one-row file covers the case.

## What

### 1. A status on every row
New column **Status** in the template, with three values (English or Russian): `In stock` (default when empty, so
old files keep working), `In transit`, `To order`.

| Status | Becomes | Stock tool | Catalogue | Till |
|---|---|---|---|---|
| In stock | a piece, state in stock | listed | in the boutique | can be sold |
| In transit | a piece, state in transit; serial may be empty | listed as in transit | in transit | not shown |
| To order | a design only, no piece | not listed | "To order" filter and label | not shown |

- **In transit without a serial.** The piece gets a temporary number. "Arrived" on the piece page (manage right)
  asks for the serial when it is missing, then moves the piece to in stock with today as arrival date.
- **A second upload of the same piece** with `In stock` marks it arrived (matched by serial, or by shipment +
  reference + colour + size when it has no serial yet).
- **To order** rows need brand, reference and name; colour, category, price and details are optional. Empty price
  shows as "price on request". Uploading a `To order` row for a design that has pieces changes nothing about the
  pieces; the design simply also carries the "to order" mark. A column value `No` removes the mark.

### 2. The upload creates a design the Catalogue does not have
When brand + reference (+ colour) match nothing, the row creates the design and its colour from the file: brand,
reference, colour, name, category, and whatever detail columns are filled. Decided by Alex: it is visible to sellers
straight away, with a "New — details incomplete" mark until someone with the catalogue right clears it. A new brand
name is accepted, with a warning in the preview so a typing mistake ("Vhernier" / "Vernier") is seen before loading.

### 3. Till guard
The server already refuses to post a sale of a piece that is not in stock. Change: the till search no longer shows
pieces in transit or not received at all. Pieces that are reserved, or held on another open sale, stay visible but
cannot be added, as today, because the seller needs to see why.

### 4. Photos by the team
On the Catalogue design page, for people with the catalogue right: **Add photo** (camera or file, phone or
computer), choose the colour it belongs to, **Make main**, **Remove**. The browser shrinks the picture before
sending. The Stock piece page links to its design page. Removing a photo is logged with who and when.

### 5. Release 2 as an editor mode (Alex, 30 Nov 2026)
Release 2 is built as one **editor mode** on the Stock piece sheet only (not in the Catalogue), switched on by Alex
alone: with it on, the sheet allows a manual status change, corrections of the piece's and its design's fields by
hand, and photo upload for the piece's design and colour (add, make main, remove). It replaces the "photos on the
Catalogue design page" wording of section 4; the rest of section 4 stands. Its own design and plan come before it
is built.

## Rights
- Upload, "Arrived": the existing manage-stock right.
- Photos, clearing the "new" mark: the existing manage-catalogue right.

## Releases (each one usable by itself)
1. Status column with in transit, new designs from the upload, "Arrived", till search guard.
2. Photo upload.
3. "To order" in the upload and the Catalogue.

## Open
- "Personal order" (Alex, 29 Nov): treated here as the same thing as "To order". A separate status for a piece
  already ordered for a named client is not in this design.

## Left to the builder
Column names and their Russian wording, the temporary number format, how the preview groups rows, picture size
limits, the look of the marks and the filter.

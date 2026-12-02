# "To order" designs in the Catalogue — design (release 3 of the stock upload work)

30 Nov 2026. Follows `2026-11-29-stock-upload-statuses-design.md` (section 1, the "To order" row of the table) and
`2026-11-30-stock-editor-mode-design.md`.

## Why

A seller on the floor should be able to pull up the iPad and show a customer what can be ordered from a brand, apart
from what is in the boutique or on its way. Today the Catalogue only knows designs that have, or had, a piece. The
upload file already has a status column; "Под заказ" is refused until this release.

## Goals

- A row with status **Под заказ / To order** in the same upload file puts a design in the Catalogue as orderable: a
  full Catalogue card, no piece.
- The Catalogue shows it under a **To order** filter and with a **To order** label, with its price or "Price on
  request".
- The details in the file (name, collection, metal, weight, stones…) fill the Catalogue card, so the card is worth
  showing.
- A to-order design is never stock: not in any count, list, valuation, export, or the till.

## Not in scope

- Taking the customer's order (deposit, order tracking, a piece ordered for a named client).
- Supplier prices or cost on a to-order design.
- A separate file or screen: it is the same Import screen in Stock.

## Anti-goals

- A to-order design that looks available in the boutique.
- A to-order upload that changes anything about pieces we hold.
- A Colibri load removing to-order designs because Colibri does not know them.

## Approaches considered

1. **A mark on the design's colour, set by the upload (chosen).** No piece is created, so nothing in Stock, the till
   or the counts can pick it up by mistake. The Catalogue already lists designs with no pieces ("Sold out"); the mark
   tells the two apart.
2. A piece in a new state "to order". Everything that counts or lists pieces would need to learn to skip it; one
   missed place and it shows as stock.
3. A separate catalogue of orderable designs. Two places to search for the same reference.

## Design

### The upload row

- Status values: `Под заказ` / `To order` sets the mark; `Снят с заказа` / `Off order` removes it.
- A to-order row needs brand and reference. It must not have a serial or a shipment (error: a to-order row is a
  design, not a piece). Colour code and colour name work as for any row.
- A design the Catalogue does not have is created from the row, as in release 1: the category is then required.
  It is **not** given the "new" mark (a brand's whole catalogue would otherwise be marked new); the To order label
  says what it is.
- A design that already exists, with or without pieces, just gets the mark on that colour. Its pieces, counts and
  prices are untouched.
- **Price:** the row's retail price in soums, when filled, is kept as the colour's order price. Empty = "Price on
  request". It never touches the price of a piece.
- **Sizes:** the Размер cell of a to-order row is free text ("50–60", "17, 18, 19") shown as "Sizes to order".
- The preview counts to-order rows separately ("To order: 120 designs, 14 new") and nothing is saved before Load.
- The Stock list, exports and counts do not change: there is no piece.

### Details from the file fill the Catalogue card

For a to-order row, and also for a design created by an in-stock or in-transit row, the file's detail cells fill
the card's fields **only where the card has nothing**; a value already there is never overwritten. Filled values are
marked "to confirm", like other unverified data.

| File column | Card field |
|---|---|
| Наименование товара (рус) / (англ) | name (RU / EN) |
| Название модели, Коллекция (or Наименование коллекции) | model name, collection |
| Пол | gender |
| Металл, Проба, Вес металла, г | metal, fineness, metal weight |
| Камни (ключи) or Камни; Вес, каратность и качество камней | stones; stone weight and quality |
| Диаметр, Механизм, Материал (watches) | case size, movement, case material |
| Описание | description |

### The Catalogue

- **Filter:** the Stock group gains **To order** next to All, In stock, In transit, Sold out. "In stock" and
  "In transit" never include a design only because it can be ordered.
- **Label:** a design with no piece in the boutique or in transit and the mark shows **To order** where "Sold out"
  would be. A design that has pieces keeps its stock label and gains a small "Can also be ordered" line on its page.
- **Price:** the order price, or "Price on request", for a to-order colour without pieces (behind the same eye
  button as other prices).
- **Design page:** per colour, "To order" with its sizes to order; no serials, since there are none.
- **Order:** in "All", to-order designs come after designs in stock and in transit, before sold-out ones.
- A Catalogue load from Colibri keeps designs that carry the mark.

### Elsewhere

- **Till / Sales:** unchanged; there is no piece to find or sell.
- **Stock:** unchanged, except the Import screen (status values, preview line, guide text).
- **Performance, CRM:** unchanged.

### Photos

A to-order design has no piece, so the Photos block of the Stock piece sheet cannot reach it. For this release,
photos of to-order designs are loaded in bulk from the brand's files, as was done for Fabio and Palmiero. Whether
the team should add them by hand is an open question below.

## Decided by the owner (30 Nov 2026)

- Photos of to-order designs are loaded by Claude in bulk this time; no hand upload for them in this release.
- The Stock tool also shows the design's photo: a thumbnail on the list and the photos on the piece sheet, for every
  viewer (not only in Editor mode).

## Left to the builder

- Column and status wording in Russian, the label's look, where the mark is stored, how the two filter engines of
  the Catalogue (page-side and server-side) both learn "To order".
- The exact card field for each file column per category (jewellery, watch, accessory), following
  `cat_expected_keys`.

## Review focus

- A to-order row with a serial, or for a design whose only colour has no colour code.
- The same file loaded twice; a file mixing in-stock, in-transit and to-order rows of one design.
- A design to order whose first piece later arrives (label and price switch to the piece; the mark stays).
- A Colibri load right after a to-order upload (the designs stay; nothing is counted).
- Detail filling never overwrites a confirmed value and never runs for a design that already has the field.

## As built (2 Dec 2026)

Step 3a (live 2 Dec, pull request 73) and step 3b (photo in Stock, upload speed).

- Decided by the owner on 2 Dec: a design taken off order that the boutique never held is hidden from the Catalogue
  (`cat_models.hidden`); the first piece of a design the to-order rows created marks it new; the Catalogue opens on
  what is in the boutique (the choice holds for the session; a search with text looks in everything).
- The price filter and price sorts of the older list engine use `list_price_min_uzs` / `list_price_max_uzs`.
- A file may carry at most 500 to-order rows. On production the load has an 8-second limit: step 3b makes the apply
  faster (`20261207_ord_5_upload_speed.sql`); the cap is set from a measurement on production after it is applied.
- An upload applies only the Catalogue corrections its own rows wrote (`cat_apply_overlay(models)`); anything else that
  writes `cat_overlay` must apply it itself, or it waits for the next Catalogue load.
- Stock shows the photo: a thumbnail at the start of each list row (the first photo of the piece's colour, else the
  design's main photo, else a grey tile) and the photos at the top of the piece sheet's Overview for every viewer.
  Adding, making main and removing stay with Editor mode.
- Known: the two list engines mean different things by "In stock" (the older one includes pieces in transit).

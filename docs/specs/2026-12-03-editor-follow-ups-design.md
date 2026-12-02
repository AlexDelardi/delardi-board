# Stock editor mode — follow-ups (release 2f)

Approved by the Retail Director: the six decisions on 2 Dec 2026, start on 3 Dec 2026.

## Why

Release 2 (Editor mode on the Stock piece sheet) went live on 30 Nov 2026 with six points left open on purpose
(`docs/specs/2026-11-30-stock-editor-mode-design.md`, "Not built, by decision" and "Known limits"). The owner has
answered all six. The common thread: **our tools are the top priority; Colibri and the website batch are inputs that
never undo what a person did in our tools.**

## What is built

### 1. A status set by hand wins over the Colibri load

"Set by hand" = the piece's latest status event is a manual correction (`ops_piece_events.reason =
'manual_correction'`). While that holds:

- A piece set **In transit** by hand is not moved to In stock by a Colibri load that lists its serial in stock. It
  arrives through "Arrived", an upload, or another hand change.
- A piece set **Not received** by hand is not created again when a Colibri load still lists its serial (and no live
  piece carries it). No review is raised for it.
- The load's answer counts both as `kept_by_hand`.

Everything else in the load is unchanged: the piece is still marked as seen when live, differences in price, size,
barcode and design are still raised for review, and the reviews of steps 5–7 (missing from the export, dropped from
the incoming list, overdue) are still raised — a review is a question, not a change.

A piece set Not received by answering a review ("not delivered") keeps today's behaviour (created again, with a
"serial reused" review).

### 2. A hand status change closes the reviews it answers

When `ops_edit_state` changes a status, the piece's open reviews of kind `missing_from_export`,
`dropped_from_incoming` and `overdue_in_transit` are closed: status `resolved`, resolution `status_by_hand`, resolved
by the editor, with the editor's note. Reviews about the serial (`ticket_conflict`, `serial_reused`) stay open.

### 3. "Edit stock records" needs "Manage stock"

- Access refuses to switch on "Edit stock records" for a person without "Manage stock":
  `"Edit stock records" needs "Manage stock".`
- Switching off "Manage stock" also switches off "Edit stock records" (both logged).
- On the Access page the "Edit stock records" box is disabled while "Manage stock" is off.

### 4. Arrival date and the arrival document

A piece that has an arrival document shows no "Arrival date" field in Editor mode; the server refuses the change too:
`The arrival date comes from the arrival document.` A hand status change to In stock no longer sets the arrival date
of such a piece (the document's date is the one shown).

### 5. Photos: one record, managed in Stock; the website batch only adds

`cat_photos` is the one record feeding Catalogue, CRM, Sales and Stock; the Stock piece sheet is where it is managed
by hand. The batch upload (`catalogue-api`, `photo_upload`) may only add:

- a photo already on the design (same design and file name) is left exactly as it is — order, colour and files;
- a photo a person removed is not brought back (removals are remembered per design and file name);
- a new photo goes to the end of its colour's order;
- the design's main photo changes only when the design has none.

### 6. Photo actions in History

Adding a photo, making one main and removing one each write a line to the History of the piece the editor was on:
"Photo added", "Main photo changed", "Photo removed", with who and when.

## Not in scope

- A "status" line in the Colibri differences review (Colibri says in stock, ours says otherwise).
- Stopping the step 5–7 reviews for a piece whose status was set by hand.
- Photo history on the other pieces of the same design.
- "Take Colibri" replacing a manual field correction (unchanged, logged).

## Calls made by the builder of this design (not asked)

- Which reviews a hand change closes, and the resolution name `status_by_hand`.
- Switching off "Manage stock" removes "Edit stock records" instead of being refused.
- The History line is written for the piece the photo action was made from only.

## Review focus

- A piece set In transit by hand, then arrived by "Arrived" (not manual): the next Colibri load treats it normally.
- A serial set Not received by hand, later given to a new live piece: the load sees the live piece.
- A batch photo upload repeated for the same file: no second row, files untouched, order and main unchanged.
- A removed photo uploaded again by hand through Editor mode is allowed (the person decides); only the batch is held.
- Access: a person with "Edit stock records" on and "Manage stock" off today (none expected) is cleaned by the migration.

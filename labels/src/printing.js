/* Delardi Labels — printing.js
   The preview of the chosen tags, the print, the question after it and the record of what was printed.
   openPreview()                → "Preview and print": reads the chosen pieces again, then opens #print-view over the page
                                  with a tag for each of them that is still in store, drawn as it prints and enlarged, and puts the same
                                  tags at their true size into #print-sheet, a child of body that only paper shows
                                  (css/print.css: while body has the class printing-tags, nothing else is on paper).
   printNow()                   → Print: a batch reference of its own for this print, then the browser's print window.
   askPrinted(batch)            → once that window has closed, or on the way out of the preview when the browser never said
                                  that it did: "Did the tags print?" Yes, all · Not all · No.
   recordPrinted(batch, pieces) → the record of the pieces the person confirmed, each as it was drawn.
   Only what the person confirms is recorded. A batch keeps its reference through every try to record it, so the database
   holds one row for a piece and a batch however often it is sent. From the press of Print the batch is kept until the
   person has answered: Escape, a tap beside the question and Back do not end it. When the database refuses a record because
   a piece is no longer on file as it was drawn, the page finds the piece and the rest can be recorded, without a reprint.
   A lock leaves nothing of all this (dropPreview, called by forget() in data.js) but the number of tags of a print that was not
   confirmed yet (keepUnconfirmed); the next start says that this print may not be on record (sayUnconfirmed). Whatever comes from the data is set as text. */
const PRINT_MOST = 500;              // the pieces a record takes (lbl_record), and so the tags of one print
let PV = null;                       // the open preview: { layout, tags: [{ piece }] as drawn, batch, ask: the open question, layer }
let pvReading = false;               // the chosen pieces are being read for a preview: the button says so (list.js drawChosen), a second press does nothing
let pvSaid = null;                   // the kit's dialog this file has open: the question, or a word on why no preview opens

// How a piece is named beside a note and in the list of a batch: by its serial; one without by its article, else its code.
const pieceSaid = (p) => String([p.serial, p.article, p.tag_code].find((v) => !blank(v)) || "—");
// Where the paper of a tag ends, in mm from its corner. The dumbbell is two ends with a thin neck between them, joined by a
// curve (DUMBBELL in tagdraw.js); any other layout is its rectangle.
function tagOutline(l) {
  if (l.id !== "dumbbell_56x13") return "M0 0h" + l.w + "v" + l.h + "H0z";
  const { full, neck, edge } = DUMBBELL, mid = (full + neck) / 2, w = l.w, h = l.h;
  return "M0 0H" + full + "C" + mid + " 0 " + mid + " " + edge + " " + neck + " " + edge + "H" + (w - neck) + "C" + (w - mid) + " " + edge + " " + (w - mid) + " 0 " + (w - full) + " 0H" + w
    + "V" + h + "H" + (w - full) + "C" + (w - mid) + " " + h + " " + (w - mid) + " " + (h - edge) + " " + (w - neck) + " " + (h - edge) + "H" + neck + "C" + mid + " " + (h - edge) + " " + mid + " " + h + " " + full + " " + h + "H0z";
}
// A tag as the preview shows it: on white inside the line of its paper, enlarged (css/preview.css), and as it comes out of
// the printer, so moved up by the layout's high (tagdraw.js). The line is the screen's alone.
function tagPaper(node, l) {
  return el("div", { class: "pv-paper " + l.id, style: "--w: " + l.w + "mm; --h: " + l.h + "mm; --high: " + l.high + "mm" },
    el("span", { class: "pv-outline", "aria-hidden": "true", html: '<svg viewBox="0 0 ' + l.w + " " + l.h + '"><path d="' + tagOutline(l) + '"/></svg>' }), node);
}

/* ------------------------------------------------------------------ preview */
// Why no preview opens, or what became of the last print (sayUnconfirmed), in the kit's dialog.
function sayWhy(id, title, text) {
  const d = pvSaid = kitDialog({ title, lang: LANG, onClose: () => { if (pvSaid === d) pvSaid = null; }, body: el("p", { class: "kit-calm", id, text }) });
}
// A print takes as many tags as a record takes pieces. More are told at once: a refusal would come after they are on paper.
function tooMany() {
  const n = S.chosen.size;
  if (n <= PRINT_MOST) return false;
  sayWhy("print-many", tr("Too many tags"), tr("A print takes up to 500 tags. {n} are chosen.", { n }));
  return true;
}
async function openPreview() {
  if (pvReading || PV || S.locked || !S.chosen.size || tooMany()) return;
  // What the page holds of a chosen piece may be old (another price, sold since), and the filter may show other pieces by
  // now: the chosen ones are read by their ids before they are drawn, and with them, in one wait, the counts and the list.
  const ids = [...S.chosen.keys()];
  let now = null;                    // the pieces as they stand; null: they could not be read
  pvReading = true;
  drawChosen();
  try { [now] = await Promise.all([readPieces(ids).catch(() => null), loadStart(), loadList()]); } finally { pvReading = false; }
  drawChosen();
  // locked meanwhile, or "Clear" was pressed. Counts or a list that did not come stop nothing: the tags are not drawn from them.
  if (S.locked || !S.chosen.size) return;
  if (!now) { sayWhy("print-unread", tr("Preview and print"), tr("Could not read the pieces. Try again.")); return; }
  const l = LAYOUTS.find((x) => x.id === S.layout), tags = [], notes = [], before = chosenList();
  chosenNow(ids, now);
  drawChosen();
  // the list's order, with each piece that is gone in the place it had
  for (const p of before.filter((x) => !now.has(x.piece_id)).concat(chosenList()).sort(inOrder)) {
    if (!now.has(p.piece_id)) { notes.push([p, tr("No longer in store, left out.")]); continue; }
    // a code that fails its check is never drawn: its piece is left out of the preview, of the paper and of the record
    if (!tagCodeOk(p.tag_code)) { notes.push([p, tr("Not a valid tag code, left out.")]); continue; }
    const t = tagNode(p, l.id);
    tags.push({ piece: p, node: t.node });
    for (const n of t.notes) notes.push([p, tr(n.text, n.vars)]);
  }
  const view = el("div", { id: "print-view", role: "dialog", "aria-modal": "true", "aria-labelledby": "print-title" },
    el("div", { class: "pv-head" },
      el("h2", { class: "h2", id: "print-title", text: tr("Preview") }),
      el("button", { type: "button", class: "btn", id: "print-back", onclick: () => { if (PV) PV.layer.leave(); }, text: tr("Back") }),
      el("button", { type: "button", class: "btn primary", id: "print-go", disabled: !tags.length, onclick: printNow, text: tr("Print") })),
    el("div", { class: "pv-body" },
      el("p", { id: "print-count", text: pl(tags.length, "tag") + " · " + l.name[LANG === "ru" ? "ru" : "en"] }),
      el("p", { id: "print-printer", text: tr("Choose the printer \"{p}\" in the print window. Printing is done on the PC with the tag printer.", { p: l.printer }) }),
      notes.length ? el("div", { class: "notice", id: "print-notes" }, el("p", { class: "lbl", text: tr("Notes") }),
        el("ul", {}, notes.map(([p, text]) => el("li", {}, el("span", { class: "pv-who", text: pieceSaid(p) }), " ", text)))) : null,
      tags.length ? el("div", { id: "print-tags" }, tags.map((t) => tagPaper(t.node, l))) : el("p", { id: "print-none", text: tr("No tag to print.") })));
  // what goes on paper: the same tags, sign for sign, at their true size and nothing around them
  const sheet = el("div", { id: "print-sheet", "aria-hidden": "true" }, tags.map((t) => t.node.cloneNode(true)));
  const pv = PV = { layout: l.id, tags: tags.map((t) => ({ piece: t.piece })), batch: null, ask: null, layer: null };
  document.body.append(view, sheet);
  document.body.classList.add("printing-tags");
  // Escape and Back close it; the ticks are the list's and stay. Once Print was pressed they ask what printed instead, until
  // that is answered (a browser may never say that its print window has closed). The kit takes the layer out of the page (ui/layer.js).
  pv.layer = kitLayer(view, { focus: tags.length ? "#print-go" : "#print-back", opener: $("#to-print"), fallback: () => $("#pick-all:enabled") || $("#q"),
    canClose: () => { if (!pv.batch) return true; askPrinted(pv.batch); return false; },
    onClose: () => {
      sheet.remove(); document.body.classList.remove("printing-tags");
      if (PV !== pv) return;
      // closed from outside with its question still open (the kit clears what lies over a page that leaves for the
      // sign-in, ui/shell.js kitMenuClose, and leaves a dialog to its owner): the question never outlives its preview
      PV = null;
      const d = pvSaid; pvSaid = null;
      if (d) d.close(false);
    } });
}
// A lock: the question, the preview and what waited for the paper go, and an answer still on its way finds nothing to finish.
function dropPreview() {
  const pv = PV, d = pvSaid;
  PV = null; pvSaid = null;
  if (d) d.close(false);
  if (pv && pv.layer) pv.layer.close(false);
}

/* -------------------------------------------------------------------- print */
// Each press of Print is a print of its own, with a reference of its own for its record. The one before it is answered first.
function printNow() {
  if (!PV || PV.ask || !PV.tags.length) return;
  if (PV.batch) { askPrinted(PV.batch); return; }
  PV.batch = crypto.randomUUID();
  window.print();
}
// The print window has closed, whether Print opened it or the browser's own menu did while the preview was open: the page
// asks what printed. (An iPad says so before it has drawn its own preview, so the tags stay in #print-sheet meanwhile.)
window.addEventListener("afterprint", () => { if (PV && !PV.ask && PV.tags.length) askPrinted(PV.batch || crypto.randomUUID()); });

/* ----------------------------------------------------------------- question */
function askPrinted(batch) {
  if (!PV || PV.ask || !PV.tags.length) return;
  PV.batch = batch;
  // view: the step; ticked: what printed, for "Not all" (all of it at first); sent: the pieces of the last try; err: why it did
  // not go through; gone: the pieces the page found no longer on file as they were drawn; cur: the dialog that stands for it now
  PV.ask = { batch, view: "ask", ticked: new Set(PV.tags.map((t) => t.piece.piece_id)), sent: null, sending: false, err: null, gone: new Set(), cur: null };
  askShow("ask");
}
// "No": nothing printed, nothing is recorded. The preview stays, to print again.
function askNo(pv) {
  pv.ask = null; pv.batch = null;
  if (pvSaid) pvSaid.close();
}
// "Leave unrecorded": a try may have reached the database and its answer not the page, so the page says that it does not
// know, and reads the counts and the list again: they show what is on file. The ticks stay.
function askLeave(pv) {
  pv.ask = null; pv.batch = null;
  if (pvSaid) pvSaid.close(false);
  pv.layer.close();
  toast(tr("These tags may not be recorded. Check the list."));
  loadStart();
  loadList();
}
// "Record the ticked ones" is there for a tick.
function askTicks() {
  const a = PV && PV.ask, b = pvSaid && pvSaid.el.querySelector(".kit-dlg-actions .btn.primary");
  if (a && b && a.view === "some") b.disabled = !a.ticked.size;
}
// A record is on its way: the question says so and takes no answer until it has come.
function askBusy() {
  if (!pvSaid) return;
  for (const b of pvSaid.el.querySelectorAll(".kit-dlg-actions .btn")) b.setAttribute("aria-disabled", "true");
  for (const b of pvSaid.el.querySelectorAll("#ask-some input")) b.disabled = true;
  pvSaid.el.querySelector("#ask-status").textContent = tr("Recording…");
}
// The question in the kit's dialog, in one of its steps: "ask" (did they print), "some" (the batch, to untick what did not;
// after a refusal with the pieces that are gone marked in it) and "failed" (a record that did not go through, to try again).
// A step replaces the one before it.
function askShow(view) {
  const pv = PV, a = pv.ask, all = pv.tags.map((t) => t.piece), n = all.length, me = a.cur = {}, opened = performance.now();
  a.view = view;
  // While a record is on its way no button answers. A button that records, or gives the record up ("No" too), takes no press
  // in the first 300 ms either: that is the second tap of a double tap on whatever opened this step.
  const idle = (fn) => () => (a.sending ? false : fn());
  const late = (fn) => idle(() => { if (performance.now() - opened >= 300) fn(); return false; });
  const record = (pieces) => late(() => recordPrinted(a.batch, pieces()));
  const to = (step) => idle(() => { askShow(step); return false; });
  const leave = { label: tr("Leave unrecorded"), cancel: true, onClick: late(() => askLeave(pv)) };
  const refused = view === "some" && a.gone.size > 0, none = refused && a.gone.size === n;
  let title, body, actions;
  if (view === "some") {
    title = none ? tr("These tags cannot be recorded") : refused ? tr("Some tags cannot be recorded") : tr("Which tags printed?");
    body = el("div", { id: "ask-some" }, refused ? el("div", { class: "err-box", id: "ask-refused", role: "alert" }, el("p", { text: a.err.say() })) : null,
      refused && !none ? el("p", { class: "kit-calm", text: tr("The ticked tags can still be recorded, there is no need to print them again.") }) : null,
      none ? null : el("p", { class: "kit-calm", text: tr("Untick the tags that did not print.") }),
      el("ul", {}, all.map((p) => {
        const gone = a.gone.has(p.piece_id);
        const box = el("input", { type: "checkbox", disabled: gone, onchange: (e) => { if (e.target.checked) a.ticked.add(p.piece_id); else a.ticked.delete(p.piece_id); askTicks(); } });
        box.checked = a.ticked.has(p.piece_id);
        return el("li", {}, el("label", { class: "ask-line" }, box, el("span", { class: "ask-who" }, el("span", { class: "ask-name", text: pieceSaid(p) }), " ",
          el("span", { class: "small", text: [p.brand, p.article].filter((v) => !blank(v) && String(v) !== pieceSaid(p)).join(" · ") }),
          gone ? [" ", el("span", { class: "ask-gone", text: tr("No longer on file with this code.") })] : null)));
      })));
    actions = [refused ? leave : { label: tr("Back"), cancel: true, onClick: to("ask") }, { label: tr("Record the ticked ones"), primary: true, onClick: record(() => all.filter((p) => a.ticked.has(p.piece_id))) }];
  } else if (view === "failed") {
    // the kit's error panel: what went wrong, in the service's words or the page's, and what to do
    title = tr("The record is not confirmed");
    body = el("div", { class: "err-box", id: "record-err", role: "alert" }, el("p", { text: a.err.say() }), el("p", { text: tr("Try again. The same print is never recorded twice.") }));
    actions = [leave, { label: tr("Try again"), primary: true, onClick: record(() => a.sent) }];
  } else {
    title = tr("Did the tags print?");
    body = el("p", { class: "kit-calm", id: "ask-printed", text: tr("Only what you confirm is recorded.") });
    actions = [{ label: tr("No"), cancel: true, onClick: late(() => askNo(pv)) }].concat(n > 1 ? [{ label: tr("Not all"), onClick: to("some") }] : [],
      [{ label: n > 1 ? tr("Yes, all {n}", { n }) : tr("Yes"), primary: true, onClick: record(() => all) }]);
  }
  const d = pvSaid = kitDialog({ title, lang: LANG, actions, focus: none ? "cancel" : undefined, body: el("div", {}, body, el("p", { class: "small", id: "ask-status", role: "status" })), onClose: () => {
    if (pvSaid === d) pvSaid = null;
    if (PV !== pv || pv.ask !== a || a.cur !== me) return;      // a button has answered, the next step stands in its place, or the page is locked
    // Escape, or a tap beside it, is no answer: the tags may be on paper. The step stands again, over the Print it came from.
    const go = $("#print-go");
    if (go) go.focus();
    askShow(a.view);
  } });
  d.el.querySelector(".kit-dlg").classList.add("kit-confirm");      // the kit's look of a question: in the sheet from the bottom its buttons stand one over the other
  askTicks();
  if (a.sending) askBusy();
}

/* ------------------------------------------------------------------- record */
// The pieces of a refused batch as they stand now, or null when they could not be read. What is chosen of them follows: a
// piece no longer in store loses its tick, one with another code keeps it, and its next tag is drawn with that code.
async function refusedRead(pv) {
  const ids = pv.tags.map((t) => t.piece.piece_id);
  loadStart(); loadList();
  let now;
  try { now = await readPieces(ids); } catch (e) { return null; }
  if (PV !== pv) return null;
  chosenNow(ids, now);
  drawChosen();
  return now;
}
// Sends the record of these pieces of the open print: each with the code and the price that were drawn (price_uzs is null
// for a piece without a price; the service wants the key). One try at a time.
async function recordPrinted(batch, pieces) {
  const pv = PV, a = pv && pv.ask;
  if (!a || a.sending || !pieces || !pieces.length) return;
  a.sending = true; a.sent = pieces;
  askBusy();
  try {
    await api("record", { batch, layout: pv.layout, pieces: pieces.map((p) => ({ piece_id: p.piece_id, tag_code: p.tag_code, price_uzs: blank(p.price_uzs) ? null : p.price_uzs })) });
  } catch (e) {
    if (PV !== pv || pv.ask !== a) return;                         // locked meanwhile: a 401 and a 403 lock the page from inside api()
    a.err = e;
    // 409: the database refused the whole batch, because what was drawn of a piece is no longer what is on file. Which piece
    // it does not say, so the page reads the batch by its ids; the counts and the list with it.
    const now = e.status === 409 ? await refusedRead(pv) : null;
    if (PV !== pv || pv.ask !== a) return;
    a.sending = false;
    if (now) a.gone = new Set(pv.tags.map((t) => t.piece).filter((p) => !now.has(p.piece_id) || now.get(p.piece_id).tag_code !== p.tag_code).map((p) => p.piece_id));
    // One of those that were sent is gone: the batch, without it, to be recorded at once. Otherwise the same pieces can be sent again.
    if (now && pieces.some((p) => a.gone.has(p.piece_id))) {
      a.ticked = new Set(pieces.map((p) => p.piece_id).filter((id) => !a.gone.has(id)));
      askShow("some");
    } else askShow("failed");
    return;
  }
  if (PV !== pv || pv.ask !== a) return;
  // On record: these pieces are no longer chosen, the question and the preview close, and the list is read again with its
  // counts. The page says how many the person confirmed: a batch sent again after a lost answer writes nothing new, and
  // they are on record all the same.
  for (const p of pieces) S.chosen.delete(p.piece_id);
  drawChosen();
  pv.ask = null;
  if (pvSaid) pvSaid.close(false);
  pv.layer.close();
  toast(tr("{n} recorded.", { n: pl(pieces.length, "tag") }));
  loadStart();
  loadList();
}
// From the press of Print until the answer is on record or given up, leaving the page asks first (ui/unsaved.js: the
// browser's own warning; the bar and the menu are shut behind the preview).
kitUnsaved(() => unconfirmed() > 0);

/* ------------------------------------------------------- a lock before the answer */
// How many tags the print has that waits for its answer: from the press of Print until it is on record, answered "No" or
// given up. 0: there is none.
function unconfirmed() { return PV && (PV.ask || PV.batch) ? PV.tags.length : 0; }
// The page locks (app.js lockDown) or the kit takes it to the sign-in (kitHubAdopt's leaving): the tab keeps that number, and
// nothing else of the print. With no such print it changes nothing: both can be called for one lock.
function keepUnconfirmed() { const n = unconfirmed(); if (n) sstore(UNCONFIRMED_KEY, n); }
// The first start that comes after it (data.js loadStart) says so, once, in the kit's dialog, which stands until it is closed.
function sayUnconfirmed() {
  const n = Number(sstore(UNCONFIRMED_KEY));
  sstore(UNCONFIRMED_KEY, null);
  if (!(n > 0)) return;
  sayWhy("print-lost", tr("The record is not confirmed"),
    tr("A print of {n} was not confirmed before the page locked, so it may not be on record. The list shows what is on record.", { n: pl(n, "tag") }));
}

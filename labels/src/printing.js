/* Delardi Labels — printing.js
   The preview of the chosen tags, the print, the question after it and the record of what was printed.
   openPreview()                → "Preview and print": reads the start and the list again, then opens #print-view over the
                                  page with a tag for each chosen piece, drawn as it prints and enlarged, and puts the same
                                  tags at their true size into #print-sheet, a child of body that only paper shows
                                  (css/print.css: while body has the class printing-tags, nothing else is on paper).
   printNow()                   → Print: a batch reference of its own for this print, then the browser's print window.
   askPrinted(batch)            → once that window has closed: "Did the tags print?" Yes, all · Not all · No.
   recordPrinted(batch, pieces) → the record of the pieces the person confirmed, each as it was drawn.
   Only what the person confirms is recorded. A batch keeps its reference through every try to record it, so the database
   holds one row for a piece and a batch however often it is sent. A record that the service refuses is not tried again:
   the page reads the list again and the person goes back to it. A lock leaves nothing of all this (dropPreview, called
   by forget() in data.js). Whatever comes from the data is set as text. */
const PRINT_MOST = 500;              // the pieces a record takes (lbl_record), and so the tags of one print
let PV = null;                       // the open preview: { layout, tags: [{ piece }] as drawn, batch, ask: the open question, layer }
let pvReading = false;               // the list is being read again for a preview: a second press does nothing
let pvSaid = null;                   // the kit's dialog this file has open: the question, or the word that a print takes 500

// How a piece is named beside a note and in the list of a batch: by its serial; one without by its article, else its code.
const pieceSaid = (p) => String([p.serial, p.article, p.tag_code].find((v) => !blank(v)) || "—");
// Where the paper of a tag ends, in mm from its corner. The dumbbell is two ends of 22 x 13 mm with a neck of 12 x 6 mm
// between them, on which tagdraw.js draws nothing (an estimate until the tags are measured); any other layout is its rectangle.
function tagOutline(l) {
  if (l.id !== "dumbbell_56x13") return "M0 0h" + l.w + "v" + l.h + "H0z";
  const end = 22, neck = l.w - 2 * end, edge = (l.h - 6) / 2;
  return "M0 0h" + end + "v" + edge + "h" + neck + "V0h" + end + "v" + l.h + "h-" + end + "v-" + edge + "h-" + neck + "v" + edge + "H0z";
}
// A tag as the preview shows it: on white inside the line of its paper, enlarged (css/preview.css). The line is the
// screen's alone.
function tagPaper(node, l) {
  return el("div", { class: "pv-paper " + l.id, style: "--w: " + l.w + "mm; --h: " + l.h + "mm" },
    el("span", { class: "pv-outline", "aria-hidden": "true", html: '<svg viewBox="0 0 ' + l.w + " " + l.h + '"><path d="' + tagOutline(l) + '"/></svg>' }), node);
}

/* ------------------------------------------------------------------ preview */
// A print takes as many tags as a record takes pieces. More are told at once: a refusal would come after they are on paper.
function tooMany() {
  const n = S.chosen.size;
  if (n <= PRINT_MOST) return false;
  const d = pvSaid = kitDialog({ title: tr("Too many tags"), lang: LANG, onClose: () => { if (pvSaid === d) pvSaid = null; },
    body: el("p", { class: "kit-calm", id: "print-many", text: tr("A print takes up to 500 tags. {n} are chosen.", { n }) }) });
  return true;
}
async function openPreview() {
  if (pvReading || PV || S.locked || !S.chosen.size || tooMany()) return;
  // The list may have gone stale since a piece was ticked (another price, a tag printed by somebody else): the page reads
  // again first, and every chosen piece that the list holds is then as it stands today (data.js loadList). One that the
  // list no longer holds is drawn from what the page holds; the database judges it when it is recorded.
  pvReading = true;
  try { await loadStart(); if (!S.locked) await loadList(); } finally { pvReading = false; }
  // No preview when the page was locked meanwhile, when the list did not come (its own error says so; counts that did not
  // come stop nothing), when another list has been asked for since, or when nothing is chosen any more.
  if (S.locked || S.loading || S.listErr || !S.list || !S.chosen.size || tooMany()) return;
  const l = LAYOUTS.find((x) => x.id === S.layout), tags = [], notes = [];
  for (const p of chosenList()) {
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
  // Escape and Back close it; the ticks are the list's and stay. The kit takes the layer out of the page (ui/layer.js).
  pv.layer = kitLayer(view, { focus: tags.length ? "#print-go" : "#print-back", opener: $("#to-print"), fallback: () => $("#pick-all:enabled") || $("#q"),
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
// Each press of Print is a print of its own, with a reference of its own for its record.
function printNow() {
  if (!PV || PV.ask || !PV.tags.length) return;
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
  // ticked: what printed, for "Not all" (all of it at first); sent: the pieces of the last try; cur: the dialog that stands for it now
  // refused: the service refused the record as it was sent (a piece is not on file with that code), so no second try
  PV.ask = { batch, view: "ask", ticked: new Set(PV.tags.map((t) => t.piece.piece_id)), sent: null, sending: false, err: null, refused: false, cur: null };
  askShow("ask");
}
// The question is over with nothing more to record: "No", Cancel after a failure, Escape, a tap beside it. The preview
// stays, unless the record was refused: its tags are then not what is on file, so it closes too, back to the list, where
// the pieces are still ticked and the next preview draws them as they stand.
function askOver(pv, a) {
  if (pv.ask !== a) return;
  pv.ask = null; pv.batch = null;
  if (!a.refused) return;
  if (pvSaid) pvSaid.close(false);
  pv.layer.close();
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
// The question in the kit's dialog, in one of its three steps: "ask" (did they print), "some" (the batch, to untick what did
// not) and "failed" (a record that did not go through: to try again, or after a refusal to go back to the list). A step
// replaces the one before it.
function askShow(view) {
  const pv = PV, a = pv.ask, all = pv.tags.map((t) => t.piece), n = all.length, me = a.cur = {}, opened = performance.now();
  a.view = view;
  // While a record is on its way no button answers. A button that records takes no press in the first 300 ms either: that
  // is the second tap of a double tap on whatever opened this step.
  const idle = (fn) => () => (a.sending ? false : fn());
  const record = (pieces) => idle(() => { if (performance.now() - opened >= 300) recordPrinted(a.batch, pieces()); return false; });
  const to = (step) => idle(() => { askShow(step); return false; });
  const over = idle(() => { askOver(pv, a); });
  let title = tr("Did the tags print?"), body, actions;
  if (view === "some") {
    title = tr("Which tags printed?");
    body = el("div", { id: "ask-some" }, el("p", { class: "kit-calm", text: tr("Untick the tags that did not print.") }),
      el("ul", {}, all.map((p) => {
        const box = el("input", { type: "checkbox", onchange: (e) => { if (e.target.checked) a.ticked.add(p.piece_id); else a.ticked.delete(p.piece_id); askTicks(); } });
        box.checked = a.ticked.has(p.piece_id);
        return el("li", {}, el("label", { class: "ask-line" }, box, el("span", { class: "ask-who" }, el("span", { class: "ask-name", text: pieceSaid(p) }), " ",
          el("span", { class: "small", text: [p.brand, p.article].filter((v) => !blank(v) && String(v) !== pieceSaid(p)).join(" · ") }))));
      })));
    actions = [{ label: tr("Back"), cancel: true, onClick: to("ask") }, { label: tr("Record the ticked ones"), primary: true, onClick: record(() => all.filter((p) => a.ticked.has(p.piece_id))) }];
  } else if (view === "failed") {
    // the kit's error panel: what did not happen, what the service said of it, what to do. A record that did not get through
    // can be sent again; one that was refused would be refused again, and the only way is back to the list.
    body = el("div", { class: "err-box", id: "record-err", role: "alert" }, el("p", { text: tr("Could not record the tags.") }), el("p", { text: a.err.say() }),
      el("p", { text: a.refused ? tr("Go back to the list, then preview and print these tags again.") : tr("Try again. The same print is never recorded twice.") }));
    actions = a.refused ? [{ label: tr("Back to the list"), primary: true, onClick: over }]
      : [{ label: tr("Cancel"), cancel: true, onClick: over }, { label: tr("Try again"), primary: true, onClick: record(() => a.sent) }];
  } else {
    body = el("p", { class: "kit-calm", id: "ask-printed", text: tr("Only what you confirm is recorded.") });
    actions = [{ label: tr("No"), cancel: true, onClick: over }].concat(n > 1 ? [{ label: tr("Not all"), onClick: to("some") }] : [],
      [{ label: n > 1 ? tr("Yes, all {n}", { n }) : tr("Yes"), primary: true, onClick: record(() => all) }]);
  }
  const d = pvSaid = kitDialog({ title, lang: LANG, actions, body: el("div", {}, body, el("p", { class: "small", id: "ask-status", role: "status" })), onClose: () => {
    if (pvSaid === d) pvSaid = null;
    if (PV !== pv || pv.ask !== a || a.cur !== me) return;      // a button has answered, the next step stands in its place, or the page is locked
    // Escape, or a tap beside it: as "No". While a record is on its way the question stays until the answer is there.
    if (a.sending) askShow(a.view); else askOver(pv, a);
  } });
  d.el.querySelector(".kit-dlg").classList.add("kit-confirm");      // the kit's look of a question: in the sheet from the bottom its buttons stand one over the other
  askTicks();
  if (a.sending) askBusy();
}

/* ------------------------------------------------------------------- record */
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
    a.sending = false; a.err = e;
    // 400 and 409 are the service's own refusals of what was sent (api/README.md). Anything else is a failure on the way:
    // no answer, an error of the server, an answer that is not the service's.
    a.refused = e.status === 400 || e.status === 409;
    askShow("failed");
    // the database refused the batch: what the page holds of a piece is no longer what is on file, so it reads again
    if (e.status === 409) { loadStart(); loadList(); }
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
// From the moment the print window has closed until the answer is on record or given up, leaving the page asks first
// (ui/unsaved.js: the browser's own warning; the bar and the menu are shut behind the question).
kitUnsaved(() => !!(PV && PV.ask));

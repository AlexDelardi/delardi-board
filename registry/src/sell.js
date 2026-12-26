/* ===========================================================================
   "Sell this" from the Catalogue (backlog item 20)
   The Catalogue's button opens #/sell/<serial>. The till looks the piece up with its own search and puts it on the sale by
   the rules of a scan (sale.js addPiece): the price is Inventory's, and a piece that cannot be sold is not added, with the
   reason. Nothing is posted. Then the address becomes #/sale, so a reload adds nothing twice; only a lock before the answer
   leaves it, for the page that opens after the sign-in.
   The trip has two directions: the sale screen offers the way back to the design (ui/back.js), and the sale is set aside in
   this tab when the page is left (app.js keepSale), so the next piece joins it, also after a reload or a sign-in. "Leave" on the till's question drops it.
   A sale somebody else began is left alone: the piece does not go on it.
   ========================================================================= */
Object.assign(RU, {
  "Added to the sale in progress: {n}.": "Добавлено в текущую продажу: {n}.",
  "{s} was not added.": "Изделие {s} не добавлено.",
  "It was not found among the pieces in the house.": "Его нет среди изделий бутика.",
  "It cannot be sold: {why}.": "Его нельзя продать: {why}.",
  "The sale went on while the piece was looked up. Go back to the sale and choose the piece again.":
    "Пока искали изделие, продажа перешла дальше. Вернитесь к продаже и выберите изделие ещё раз.",
  "Looking up {s}…": "Ищем изделие {s}…",
  "First settle the sale whose status is unknown.": "Сначала разберитесь с продажей, статус которой неизвестен.",
  "The sale on screen was begun by {who}. Post it, suspend it or take its pieces off, then choose the piece again.":
    "Продажу на экране начал(а) {who}. Проведите её, отложите или уберите из неё изделия, затем выберите изделие снова.",
});
const SELL_RE = /^#\/sell\/([^/?#]+)/;
let sellAsking = false, sellLeft = false;          // sellLeft: the person chose to leave the sale behind
let sellHold = null;                               // the check of a sale that was being suspended (keptSuspending)
function sellSerial() {
  const m = SELL_RE.exec(location.hash || "");
  if (!m) return null;
  try { return decodeURIComponent(m[1]); } catch (e) { return m[1]; }
}
// The history entry keeps its state: the way back to the Catalogue is written there. Another piece asked for since stays.
function sellAddressDone(serial) {
  if (sellSerial() === serial) { try { history.replaceState(history.state, "", "#/sale"); } catch (e) { /* the address stays */ } }
}
const sameSerial = (a, b) => String(a || "").replace(/\s/g, "").toUpperCase() === String(b || "").replace(/\s/g, "").toUpperCase();
const onSale = () => ["sale", "sell"].includes(route().name);
// After the start, once the tab's own sale is back on screen, and when the address changes. note: what the start said and
// must stay on screen; a refusal here says it too.
async function sellFromAddress(note) {
  const serial = sellSerial();
  if (serial === null || S.locked || sellAsking) return;
  sellAsking = true;
  try { history.replaceState(Object.assign({}, history.state, { sellAsked: true }), ""); } catch (e) { /* ignore */ }
  try { await sellPiece(serial, note); }
  finally { sellAsking = false; document.querySelectorAll("#sell-wait").forEach((n) => n.remove()); }
  if (!S.locked && sellSerial() !== null && sellSerial() !== serial) sellFromAddress(note);      // one more came meanwhile
}
async function sellPiece(serial, note) {
  const no = (why) => { sellAddressDone(serial); toast([tr("{s} was not added.", { s: serial }), why, note || backWarning()].filter(Boolean).join(" "), true); };
  const unknown = () => { if (S.attempt) no(tr("First settle the sale whose status is unknown.")); return !!S.attempt; };
  if (!S.rights.post) { sellAddressDone(serial); return; }                   // the screen says it
  if (unknown()) return;
  let found = null;
  try { found = (await api("search", { q: serial })).pieces || []; }
  catch (e) { if (e.status !== 401 && !S.locked) no(e.message); return; }
  // a sale on its way to the suspended ones takes no more pieces: the answer to that first
  while (suspending && !S.locked) await new Promise((go) => setTimeout(go, 50));
  if (S.sale.suspend_asked && !S.locked) await (sellHold || keptSuspending());
  if (S.locked || unknown()) return;
  if (S.sale.suspend_asked) { no(tr("It is not known whether the sale was suspended. Look in Suspended before you do it again.")); return; }
  if (!onSale()) { no(tr("The sale went on while the piece was looked up. Go back to the sale and choose the piece again.")); return; }
  const by = S.sale.made_by, other = !!by && !sameName(by, S.name), p = found.find((x) => sameSerial(x.serial, serial));
  if (other && S.sale.lines.length) { no(tr("The sale on screen was begun by {who}. Post it, suspend it or take its pieces off, then choose the piece again.", { who: who(by) })); return; }
  if (!p) { no(tr("It was not found among the pieces in the house.")); return; }
  if (!inSale(p) && !p.sellable) { no(tr("It cannot be sold: {why}.", { why: stateWords(p) })); return; }
  if (other) { S.sale = newSale(); S.lastPct = null; }     // no piece on it: what is left of it does not go to another person's sale
  const had = S.sale.lines.length;
  sellAddressDone(serial);
  S.sale.trip = true;                              // kept when the page is left, as long as it is this sale
  addPiece(p, false);
  if (had && S.sale.lines.length > had) toast(tr("Added to the sale in progress: {n}.", { n: pl(S.sale.lines.length, "piece") }));
}
// Back to an address that was asked about before the person went on: not a new choice.
window.addEventListener("hashchange", () => {
  sellSteps();
  if (sellSerial() !== null && !sellAsking && history.state && history.state.sellAsked) { sellAddressDone(sellSerial()); renderAll(); return; }
  sellFromAddress();
});
const sellWaits = () => (sellSerial() === null || !S.rights.post || S.attempt ? null : el("p", { class: "small", id: "sell-wait", role: "status", text: tr("Looking up {s}…", { s: sellSerial() }) }));

/* The way back, on the sale screen of such a trip. ui/back.js writes it into the history entry the page was opened on; the
   till's own steps (Payment, Tickets, New sale) are entries after it, and each carries how many steps back the design is
   (state.sellSteps). It is not the kit's own mark: a ticket opened on the way goes back to the tickets. */
let sellAt = 0;                                    // of the entry the page is on; 0: no way back
function sellSteps() {
  const b = kitBackHere(), st = history.state && typeof history.state === "object" ? history.state : null;
  if (b) sellAt = b.from === "catalogue" ? b.steps : 0;
  else if (st && st.sellSteps > 0) sellAt = st.sellSteps;
  else if (sellAt) { sellAt++; try { history.replaceState(Object.assign({}, st, { sellSteps: sellAt }), ""); } catch (e) { sellAt = 0; } }
  return sellAt;
}
// ui/unsaved.js adds an entry of its own while a total is being typed, and carries only the kit's mark on it. It is counted at
// once: after the input, change, click or key that made the kit add it (so this is switched on after the kit's, app.js boot),
// and a Back is counted before the kit answers it with another such entry (so this one listens before the kit's).
window.addEventListener("popstate", () => { sellSteps(); });
function sellCountGuards() {
  for (const t of ["input", "change", "click", "keyup"]) document.addEventListener(t, () => { setTimeout(sellSteps, 0); }, true);
}
function sellBack() {
  if (!sellSteps() || history.length <= sellAt) return null;
  return el("button", { type: "button", class: "btn quiet", id: "sell-back", onclick: () => {
    kitUnsavedAsk(LANG).then((ok) => {
      if (!ok || !sellSteps()) return;
      S.sale.trip = true;                          // also a sale begun here by a scan
      kitUnsavedLeaving(); history.go(-sellAt);
    }); } },
    el("span", { "aria-hidden": "true", text: "← " }), kitBackLabel(LANG, { from: "catalogue", thing: "model" }));
}
// Left by the button, or by the browser's own Back. A page with the sale sent and not answered keeps that by itself. The copy
// of a sale that this page set aside and then suspended, posted or replaced is not left behind.
window.addEventListener("pagehide", () => {
  if (S.locked) return;
  if (keptOf && keptOf !== S.sale) { sstore(KEPT_KEY, null); keptOf = null; }
  if (sellAt && S.sale.lines.length) S.sale.trip = true;                 // begun by a scan on the trip: the same as the button
  if (S.sale.trip && !sellLeft && !S.attempt) keepSale();
});
window.addEventListener("pageshow", (e) => { if (e.persisted) sellLeft = false; });

// With the kept sale (app.js keepSale, takeKeptSale). A lock comes back to the same history entry, but ui/back.js carries
// only its own mark over the sign-in: the steps go with the sale.
const sellKeep = () => (S.locked && sellAt ? { steps: sellAt, len: history.length } : undefined);
function sellKept(k) {
  const b = k.back;
  if (b && !sellSteps() && b.len === history.length && b.steps > 0 && b.steps < b.len) { sellAt = b.steps; try { history.replaceState(Object.assign({}, history.state, { sellSteps: sellAt }), ""); } catch (e) { sellAt = 0; } }
  if (S.sale.suspend_asked) keptSuspending();
}
// Is the tab's copy one that a later page of the till set aside on such a trip? (app.js pageshow)
function sellNewer() {
  const k = readJSON(KEPT_KEY);
  return !!(k && k.sale && k.sale.trip && Array.isArray(k.sale.lines) && k.mode === S.mode);
}

// Suspend was asked for this sale and its answer never came (s.suspend_asked): is it among the suspended ones? Then that is
// where it is. A list that could not be read says nothing, and the mark stays.
function keptSuspending() {
  const s = S.sale;
  if (!S.rights.post) return Promise.resolve();    // no list for this person (drafts.js): it says nothing
  sellHold = loadDrafts().then((list) => {
    if (!list || S.sale !== s || S.locked) return;
    const pieces = (x) => x.lines.map((l) => l.piece_id).sort().join(), d = list.find((x) => x.draft_id !== s.draft_id && pieces(x) === pieces(s));
    s.suspend_asked = undefined;
    if (!d) return;
    S.sale = newSale(); S.lastPct = null;
    if (onSale()) renderAll(); else go("#/sale");
    toast(tr("Sale suspended as #{n}.", { n: d.draft_id }));
  }).finally(() => { sellHold = null; });
  return sellHold;
}

/* ===========================================================================
   "Sell this" from the Catalogue (backlog item 20)
   The Catalogue's button opens #/sell/<serial>. The till looks the piece up with its own search and puts it on the sale by
   the rules of a scan (sale.js addPiece): the price is Inventory's, and a piece that cannot be sold is not added, with the
   reason. Nothing is posted. Then the address becomes #/sale, so a reload adds nothing twice; only a lock before the answer
   leaves it, for the page that opens after the sign-in.
   The trip has two directions: the sale screen offers the way back to the design (ui/back.js), and the sale is set aside in
   this tab when the page is left (app.js keepSale), so the next piece joins it. "Leave" on the till's question drops it.
   A sale somebody else began is left alone: the piece does not go on it.
   ========================================================================= */
Object.assign(RU, {
  "Added to the sale in progress: {n}.": "Добавлено в текущую продажу: {n}.",
  "{s} was not added.": "Изделие {s} не добавлено.",
  "It was not found among the pieces in the house.": "Его нет среди изделий бутика.",
  "It cannot be sold: {why}.": "Его нельзя продать: {why}.",
  "First settle the sale whose status is unknown.": "Сначала разберитесь с продажей, статус которой неизвестен.",
  "The sale on screen was begun by {who}. Post it, suspend it or take its pieces off, then choose the piece again.":
    "Продажу на экране начал(а) {who}. Проведите её, отложите или уберите из неё изделия, затем выберите изделие снова.",
});
const SELL_RE = /^#\/sell\/([^/?#]+)/;
S.sellTrip = false;                                // opened from the Catalogue's button
let sellAsking = false, sellLeft = false;          // sellLeft: the person chose to leave the sale behind
function sellSerial() {
  const m = SELL_RE.exec(location.hash || "");
  if (!m) return null;
  try { return decodeURIComponent(m[1]); } catch (e) { return ""; }
}
// The history entry keeps its state: the way back to the Catalogue is written there.
function sellAddressDone() {
  if (sellSerial() !== null) { try { history.replaceState(history.state, "", "#/sale"); } catch (e) { /* the address stays */ } }
}
const sameSerial = (a, b) => String(a || "").replace(/\s/g, "").toUpperCase() === String(b || "").replace(/\s/g, "").toUpperCase();
// After the start, once the tab's own sale is back on screen, and when the address changes.
async function sellFromAddress() {
  const serial = sellSerial();
  if (serial === null || S.locked || sellAsking) return;
  S.sellTrip = true;
  const no = (why) => { sellAddressDone(); toast([tr("{s} was not added.", { s: serial }), why, backWarning()].filter(Boolean).join(" "), true); };
  if (!S.rights.post) { sellAddressDone(); return; }                         // the screen says it
  if (S.attempt) { no(tr("First settle the sale whose status is unknown.")); return; }
  sellAsking = true;
  let found = null;
  try { found = (await api("search", { q: serial })).pieces || []; }
  catch (e) { if (e.status !== 401 && !S.locked) no(e.message); return; }
  finally { sellAsking = false; }
  if (S.locked) return;
  if (S.attempt) { no(tr("First settle the sale whose status is unknown.")); return; }
  const by = S.sale.made_by, p = found.find((x) => sameSerial(x.serial, serial));
  if (by && !sameName(by, S.name)) {
    if (S.sale.lines.length) { no(tr("The sale on screen was begun by {who}. Post it, suspend it or take its pieces off, then choose the piece again.", { who: who(by) })); return; }
    S.sale = newSale(); S.lastPct = null;          // no piece on it: what is left of it does not go to another person's sale
  }
  if (!p) { no(tr("It was not found among the pieces in the house.")); return; }
  if (!inSale(p) && !p.sellable) { no(tr("It cannot be sold: {why}.", { why: stateWords(p) })); return; }
  const had = S.sale.lines.length;
  sellAddressDone();
  addPiece(p, false);
  if (had && S.sale.lines.length > had) toast(tr("Added to the sale in progress: {n}.", { n: pl(S.sale.lines.length, "piece") }));
}
window.addEventListener("hashchange", () => { sellFromAddress(); });
// The way back, on the sale screen of such a trip.
function sellBack() {
  if (!S.sellTrip || !kitBackHere()) return null;
  return el("button", { type: "button", class: "btn quiet", id: "sell-back", onclick: () => { kitBackGo(LANG); } },
    el("span", { "aria-hidden": "true", text: "← " }), kitBackLabel(LANG));
}
// Left by the button, or by the browser's own Back. A page with the sale sent and not answered keeps that by itself.
window.addEventListener("pagehide", () => { if (S.sellTrip && !sellLeft && !S.locked && !S.attempt && S.sale.lines.length) keepSale(); });
window.addEventListener("pageshow", (e) => { if (e.persisted) sellLeft = false; });

/* ===========================================================================
   The sale that came back: its editable copy in this tab (wave 6, slice 6.4, step B; UX-04 F1-F3)
   A sale that was sent and not posted comes back on screen, editable. From then on this tab keeps it as it stands, so a
   reload gives back the same sale: with what was changed since, and with what the server refused.
   - comeBack is the one way such a sale gets on screen (refused, asked and not posted, given back at a sign-in). The copy is
     written before the frozen one goes; if the tab cannot write it, the frozen one stays and the person is told.
   - saveBack runs after every drawing, tap, change and typed letter, and when the page is left. It writes what differs.
   - The copy lives as long as that sale is S.sale. Posted again (the frozen copy is then the sale), suspended, replaced or
     left with "Leave": it goes. With its last piece taken off it still holds the client and the payments; with nothing at
     all on it there is nothing to keep.
   - At boot (takeBack) it is for the account that sent it, with the post right, in its mode. For anyone else it moves to
     the tab's list of sales that wait for their account (outcome.js keepRefused, takeRefused).
   A sale never sent is not kept here: a reload clears it, as before.
   ========================================================================= */
Object.assign(RU, {
  "This tab cannot keep the latest changes to this sale. Do not reload or close the page before the sale is posted or suspended.":
    "Вкладка не может сохранить последние изменения этой продажи. Не перезагружайте и не закрывайте страницу, пока продажа не проведена или не отложена.",
  "A sale that was not posted is kept in this tab, but it cannot be put back now: the browser has no room for it. Reload the page to try again.":
    "Непроведённая продажа сохранена в этой вкладке, но вернуть её сейчас нельзя: браузеру не хватает места. Перезагрузите страницу, чтобы попробовать снова.",
});
const RETURNED_KEY = "sales_returned_sale";      // sessionStorage, this tab only
// S.back: { id, account, mode, at, sale (the object on screen), written (the copy as last written), warned, suspending }
//   id: the attempt it was sent as; mode: the one it was sent in, or the one its pieces were begun in again, once it had none
//   suspending: the request to suspend it is on its way, so a reload cannot tell whether it is suspended (stillSuspending)
S.back = null;

const validBack = (k) => !!(k && typeof k.id === "string" && k.id) && validRefused(k);
function readBack() { const k = readJSON(RETURNED_KEY); return validBack(k) ? k : null; }

// k: an attempt or an entry of the tab's list; refusal: { text, more, checked, stored } or null. Returns whether the tab keeps it.
function comeBack(k, refusal) {
  S.sale = saleForNow(k.sale);
  S.lastPct = k.lastPct === undefined ? null : k.lastPct;
  S.refusal = refusal ? Object.assign({}, refusal, { sale: S.sale }) : null;
  // k.suspending: read back from the tab, and still not known; the mark goes only once the list was read (stillSuspending)
  S.back = { id: k.id || newPostRef(), account: k.account, mode: k.mode, at: k.at || new Date().toISOString(), sale: S.sale, written: null, warned: false, suspending: k.suspending };
  return saveBack();
}
// The frozen copy of the same sale, once the newer one is safe or the sale is over.
function dropFrozenOf(id) {
  const a = readJSON(ATTEMPT_KEY);
  if (a && a.id === id && !(S.attempt && S.attempt.id === id)) storeJSON(ATTEMPT_KEY, null);
}
function saveBack() {
  const b = S.back;
  if (!b) return false;
  if (S.sale !== b.sale) { dropBack(); return false; }
  const s = S.sale;
  if (!s.lines.length && !s.payments.length && !s.client_id && !s.new_client && !s.held_new && !s.walk_in) { dropBack(); return false; }
  if (!s.lines.length) b.emptied = true;
  else if (b.emptied) { b.emptied = false; b.mode = s.made_in || b.mode; }
  // a refusal about a piece taken off since says nothing about this sale: it is not kept
  const r = currentRefusal();
  const k = { id: b.id, account: b.account, mode: b.mode, at: b.at, sale: s, lastPct: S.lastPct, suspending: b.suspending,
    refusal: r && { text: r.text, more: r.more, checked: r.checked, stored: r.stored, clientTyped: r.clientTyped } };
  const t = JSON.stringify(k);
  if (t === b.written) return true;
  const other = b.written === null ? readBack() : null;          // another sale, left because the list could not take it
  if ((!other || other.id === b.id || parkBack(other)) && storeJSON(RETURNED_KEY, k)) {
    b.written = t; b.warned = false;
    S.settled = S.settled.filter((n) => n.say !== "nokeep");
    dropFrozenOf(b.id);
    return true;
  }
  if (!b.warned) {
    b.warned = true;                                             // in a notice, and on the sale screen until it is kept again
    S.settled = S.settled.filter((n) => n.say !== "nokeep").concat({ say: "nokeep" });
    redrawOutcome();
    toast(backWarning(), true);
  }
  return false;
}
// "" while the tab keeps the sale. A notice that comes right after adds it, so that it never replaces the warning.
const backWarning = () => (S.back && S.back.warned ? settledText({ say: "nokeep" }) : "");
function dropBack() {
  const b = S.back;
  S.back = null;
  if (!b) return;
  S.settled = S.settled.filter((n) => n.say !== "nokeep");
  storeJSON(RETURNED_KEY, null);
  dropFrozenOf(b.id);
}
// Into the tab's list, for its account and mode. false: the tab cannot write it, and it stays where it is.
function parkBack(k) {
  const r = k.refusal || {};
  if (!keepRefused({ id: k.id, account: k.account, mode: k.mode, sale: k.sale, lastPct: k.lastPct, text: r.text || "", checked: !!r.checked, at: k.at })) return false;
  return storeJSON(RETURNED_KEY, null);
}
// At boot, with no newer attempt in the tab. Returns the number of pieces put back; null: it is not for this account or mode.
function takeBack(k) {
  const own = sameName(k.account, S.name) && S.rights.post;
  if (own && k.mode === S.mode) {
    comeBack(k, k.refusal);
    if (k.suspending) stillSuspending(k.id);
    // the page went away between two writes: the list's copy is the older one
    const list = readRefused();
    if (list.some((x) => x.id === k.id)) { const rest = list.filter((x) => x.id !== k.id); storeJSON(REFUSED_KEY, rest.length ? rest : null); }
    sstore(KEPT_KEY, null);
    S.refusedWaiting = readRefused().some((x) => sameName(x.account, S.name) && (x.mode === S.mode || hasRef(x)));
    return S.sale.lines.length;
  }
  S.settled.push(parkBack(k) ? { say: "kept", name: k.account, own, mode: k.mode === S.mode ? null : k.mode } : { say: "noroom" });
  return null;
}
// Loaded again while the sale was being suspended: if its pieces are in a suspended sale now, that is where it is.
async function stillSuspending(id) {
  const list = await loadDrafts(), b = S.back;
  if (!list || !b || b.id !== id || S.sale !== b.sale || S.locked) return;   // not read (list null): still not known, the mark stays
  b.suspending = undefined;
  const mine = S.sale.lines.map((l) => l.piece_id).sort().join();
  const d = list.find((x) => x.draft_id !== S.sale.draft_id && x.lines.map((l) => l.piece_id).sort().join() === mine);
  if (!d) { saveBack(); return; }
  S.sale = newSale(); S.lastPct = null; S.refusal = null;
  dropBack();
  go("#/sale");
  toast(tr("Sale suspended as #{n}.", { n: d.draft_id }));
}
// A page brought back whole from the browser's history: the tab's copy may be newer than what this page holds, or gone,
// because the sale was posted or suspended from the page after it.
window.addEventListener("pageshow", (e) => {
  const b = S.back;
  if (!e.persisted || !b || b.written === null || S.sale !== b.sale) return;
  const k = readBack();
  if (k && k.id === b.id) comeBack(k, k.refusal);
  else { S.back = null; S.sale = newSale(); S.lastPct = null; S.refusal = null; }
  if (!S.locked) renderAll();
});
// After the page's own handlers (they stand on the controls, this on the window).
["input", "change", "click", "pagehide"].forEach((ev) => window.addEventListener(ev, saveBack));
document.addEventListener("visibilitychange", () => { if (document.visibilityState === "hidden") saveBack(); });

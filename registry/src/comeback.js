/* ===========================================================================
   The sale that came back: its editable copy in this tab (wave 6, slice 6.4, step B; UX-04 F1-F3)
   A sale that was sent and not posted comes back on screen, editable. From then on this tab keeps it as it stands, so a
   reload gives back the same sale: with what was changed since, and with what the server refused.
   - comeBack is the one way such a sale gets on screen (refused, asked and not posted, given back at a sign-in). The copy is
     written before the frozen one goes; if the tab cannot write it, the frozen one stays and the person is told.
   - saveBack runs after every drawing, tap, change and typed letter, and when the page is left. It writes what differs.
   - The copy lives as long as that sale is S.sale. Posted again (the frozen copy is then the sale), suspended, replaced or
     left with "Leave": it goes. A sale with its last piece taken off is nothing to keep.
   - At boot (takeBack) it is for the account that sent it, with the post right, in its mode. For anyone else it moves to
     the tab's list of sales that wait for their account (outcome.js keepRefused, takeRefused).
   A sale never sent is not kept here: a reload clears it, as before.
   ========================================================================= */
Object.assign(RU, {
  "This tab cannot keep the latest changes to this sale. Do not reload or close the page before the sale is posted or suspended.":
    "Вкладка не может сохранить последние изменения этой продажи. Не перезагружайте и не закрывайте страницу, пока продажа не проведена или не отложена.",
});
const RETURNED_KEY = "sales_returned_sale";      // sessionStorage, this tab only
// S.back: { id, account, mode, at, sale (the object on screen), written (the copy as last written), warned }
//   id: the attempt it was sent as; mode: the one it was sent in
S.back = null;

const validBack = (k) => !!(k && typeof k.id === "string" && k.id) && validRefused(k);
function readBack() { const k = readJSON(RETURNED_KEY); return validBack(k) ? k : null; }

// k: an attempt or an entry of the tab's list; refusal: { text, more, checked, stored } or null. Returns whether the tab keeps it.
function comeBack(k, refusal) {
  S.sale = saleForNow(k.sale);
  S.lastPct = k.lastPct === undefined ? null : k.lastPct;
  S.refusal = refusal ? Object.assign({}, refusal, { sale: S.sale }) : null;
  S.back = { id: k.id || newPostRef(), account: k.account, mode: k.mode, at: k.at || new Date().toISOString(), sale: S.sale, written: null, warned: false };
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
  if (!S.sale.lines.length) { storeJSON(RETURNED_KEY, null); dropFrozenOf(b.id); b.written = null; return true; }
  // a refusal about a piece taken off since says nothing about this sale: it is not kept
  const r = currentRefusal();
  const k = { id: b.id, account: b.account, mode: b.mode, at: b.at, sale: S.sale, lastPct: S.lastPct,
    refusal: r && { text: r.text, more: r.more, checked: r.checked, stored: r.stored, clientTyped: r.clientTyped } };
  const t = JSON.stringify(k);
  if (t === b.written) return true;
  const other = b.written === null ? readBack() : null;          // another account's, left because the list could not take it
  if ((!other || other.id === b.id || sameName(other.account, b.account) || parkBack(other)) && storeJSON(RETURNED_KEY, k)) {
    b.written = t; b.warned = false;
    dropFrozenOf(b.id);
    return true;
  }
  if (!b.warned) {
    b.warned = true;
    toast(tr("This tab cannot keep the latest changes to this sale. Do not reload or close the page before the sale is posted or suspended."), true);
  }
  return false;
}
function dropBack() {
  const b = S.back;
  S.back = null;
  if (!b) return;
  storeJSON(RETURNED_KEY, null);
  dropFrozenOf(b.id);
}
// Into the tab's list, for its account and mode. false: the tab cannot write it, and it stays where it is.
function parkBack(k) {
  const r = k.refusal || {};
  if (!keepRefused({ id: k.id, account: k.account, mode: k.mode, sale: k.sale, lastPct: k.lastPct, text: r.text || "", checked: !!r.checked, at: k.at })) return false;
  return storeJSON(RETURNED_KEY, null);
}
// At boot, with no newer attempt in the tab. Returns the number of pieces put back.
function takeBack(k) {
  const own = sameName(k.account, S.name) && S.rights.post;
  if (own && k.mode === S.mode) {
    comeBack(k, k.refusal);
    sstore(KEPT_KEY, null);
    S.refusedWaiting = readRefused().some((x) => sameName(x.account, S.name) && (x.mode === S.mode || hasRef(x)));
    return S.sale.lines.length;
  }
  if (parkBack(k)) S.settled.push({ say: "kept", name: k.account, own, mode: k.mode === S.mode ? null : k.mode });
  return 0;
}
// After the page's own handlers (they stand on the controls, this on the window).
["input", "change", "click", "pagehide"].forEach((ev) => window.addEventListener(ev, saveBack));
document.addEventListener("visibilitychange", () => { if (document.visibilityState === "hidden") saveBack(); });

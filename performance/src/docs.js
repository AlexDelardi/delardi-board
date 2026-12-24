/* Delardi Performance — docs.js
   The documents of the service, one for each kind of screen. need(slot, key) gives the one a screen draws from and asks for
   it when it is not there; an answer for a key no longer wanted is dropped. A document is asked for again when its screen is
   opened and it is older than ten minutes or was marked old by a save (markOld), and by Refresh. Until the new one is
   there the old figures stay; when it does not come they stay too, and the reason is said.
   A slot: { key, doc, err, at (when it was read), old (marked), busy }. */
const DOC_AGE = 10 * 60000;
const DOCS = {
  monthDoc: { action: "month", screens: ["month", "incentive"], ask: (k) => ({ month: k }) },
  yearDoc: { action: "year", screens: ["year"], ask: (k) => ({ year: Number(k) }) },
  brandDoc: { action: "brands", screens: ["brands"], ask: (k) => (k[0] === "y" ? { year: Number(k.slice(1)) } : { month: k.slice(1) }) },
  inDoc: { action: "month", screens: ["inputs"], ask: (k) => ({ month: k }) },
  rulesDoc: { action: "rules", screens: ["rules"], ask: () => ({}) },
};
const slotOf = (screen) => Object.keys(DOCS).find((s) => DOCS[s].screens.includes(screen)) || null;
async function docLoad(slot) {
  const st = S[slot], run = st.run = {}, d = DOCS[slot];
  st.busy = true; st.err = null; st.old = false;
  try {
    const doc = await api(d.action, d.ask(st.key));
    if (S[slot] !== st || st.run !== run || S.locked) return;
    docPut(slot, doc);
  } catch (e) {
    if (S[slot] !== st || st.run !== run || S.locked) return;
    st.err = e.raw || e.message;
  }
  st.busy = false;
  if (S.screen === "inputs" && !S.inMonth) { inDecide(); renderAll(); return; }     // inputs.js: the month Inputs opens on
  redrawFor(d.screens);
}
// A document that came: with an answer, or with the answer to a save.
function docPut(slot, doc) {
  const st = S[slot];
  if (slot === "monthDoc" && st.doc) payKeep(st.doc, doc);     // incentive.js: what is typed stays, the rest follows the new figures
  st.doc = doc; st.err = null;
  st.at = st.old ? 0 : Date.now();                 // marked old while it was on its way
}
function need(slot, key) {
  const cur = S[slot];
  if (cur && cur.key === key) return cur;
  S[slot] = { key, doc: null, err: null, at: 0, old: false, busy: true };
  docLoad(slot);
  return S[slot];
}
// A save answers with the month recomputed: it is put where that month is shown, and what else was worked out from the
// same tickets and targets is marked old.
function markOld(...slots) { slots.forEach((s) => { if (S[s]) { S[s].old = true; S[s].at = 0; } }); }
function takeDoc(month, d) {
  markOld("monthDoc", "yearDoc", "brandDoc", "rulesDoc", "inDoc");
  for (const slot of ["monthDoc", "inDoc"]) if (S[slot] && S[slot].key === month) { S[slot].run = null; S[slot].busy = false; S[slot].old = false; docPut(slot, d); }
}
const docOld = (st) => !!st && !st.busy && (st.old || !!st.err || Date.now() - st.at >= DOC_AGE);
// A screen was opened, or the page came back into sight: its document is asked for again when it is old. The form of Inputs
// is built from its document, so there the old one goes at once.
function freshen(screen) {
  const slot = slotOf(screen), st = slot && S[slot];
  if (!docOld(st)) return;
  if (slot === "inDoc" || !st.doc) S[slot] = null; else docLoad(slot);
  spanLoad();
}
// The months there are sales for, asked for again with the figures: a month that has come is in the lists without a reload.
const spanOf = (sp) => (sp && sp.first ? { first: String(sp.first).slice(0, 7), last: String(sp.last).slice(0, 7) } : null);
async function spanLoad() {
  try {
    const was = JSON.stringify(S.span), sp = spanOf(await api("span"));
    if (S.locked || !sp || JSON.stringify(sp) === was) return;
    S.span = sp;
    renderAll();
  } catch (e) { /* the lists stay as they are */ }
}
function refreshNow() {
  const slot = slotOf(S.screen), st = slot && S[slot];
  if (!st || st.busy) return;
  docLoad(slot); spanLoad();
  renderAll();
}
document.addEventListener("visibilitychange", () => {
  if (document.visibilityState !== "visible" || S.locked || !S.ready || S.screen === "inputs" || !docOld(S[slotOf(S.screen)])) return;
  freshen(S.screen);
  renderAll();
});
// How old the figures are, with Refresh; and why the last Refresh brought nothing.
function freshLine(st) {
  return [el("p", { class: "fresh" }, el("span", { class: "small", id: "figures-at", text: tr("Figures at {t}", { t: fmtTime(new Date(st.at || Date.now()).toISOString()) }) }), " ",
    el("button", { type: "button", class: "btn", id: "refresh", disabled: st.busy ? true : null, onclick: refreshNow, text: tr(st.busy ? "Refreshing…" : "Refresh") })),
  st.err ? el("p", { class: "notice", role: "alert", id: "figures-err" }, tr(st.err) + " " + tr("The figures below are from {t}.", { t: fmtTime(new Date(st.at).toISOString()) })) : null];
}
// What a screen shows while its document is loading or could not be loaded. → true when it should stop there.
function pending(sec, st, loadingText, ids) {
  if (st.doc) return false;
  const id = ids || "doc";
  if (st.err) {
    const slot = Object.keys(DOCS).find((k) => S[k] === st);
    sec.append(el("p", { class: "notice", role: "alert", id: id + "-err" }, tr(st.err) + " ",
      el("button", { type: "button", class: "btn", onclick: () => { if (slot && S[slot] === st) S[slot] = null; if (S.screen === "inputs") inDecide(); renderAll(); }, text: tr("Try again") })));
  } else sec.append(el("p", { class: "small", role: "status", id: id + "-loading", text: tr(loadingText) }));
  return true;
}
function monthPending(sec) {
  if (S.month) return pending(sec, need("monthDoc", S.month), "Loading the month…", "month");
  sec.append(el("p", { class: "small", id: "no-sales", text: tr("There are no sales on file yet.") }));
  return true;
}

/* ===========================================================================
   The page on a device: what kind it is, what is remembered on it, the browser's history (an open client, form or menu is a
   step, so a phone's Back closes it instead of leaving the tool), the switch that hides the amounts.
   Nothing here changes the data rules: sellers as labels. (Phone numbers reach the page since v11, for everyone with CRM
   access: see personal.js.)
   ========================================================================= */
Object.assign(RU, {
  "Hide amounts": "Скрыть суммы",
  "Show amounts": "Показать суммы",
  "Amounts hidden on this device.": "Суммы скрыты на этом устройстве.",
  "Amounts shown.": "Суммы показаны.",
});

/* --------------------------------------------------------- device settings */
const MQ_PHONE = window.matchMedia("(max-width: 720px)");
const MQ_TOUCH = window.matchMedia("(pointer: coarse)");
const isPhone = () => MQ_PHONE.matches;
const isTouch = () => MQ_TOUCH.matches;
// Per-device conveniences only; the page works the same if storage is blocked.
function pref(key, val) {
  try {
    if (val === undefined) return localStorage.getItem(key);
    if (val === null) localStorage.removeItem(key); else localStorage.setItem(key, String(val));
  } catch (e) { /* storage blocked: keep the in-memory value */ }
  return null;
}
const REF_RE = /^(DLD|PRS)-\d{3,4}$/;
Object.assign(S, {
  navOpen: false,
  ov: [],                 // overlays that own a step in the browser history, oldest first
  afterPop: null,         // run once the history has caught up with a close
  discreet: pref("crm_discreet") === "1",
  countsOpen: pref("crm_counts") === "1",
  cardTab: null, purBrand: "", purView: "brand",
  recent: (() => {
    try { const r = JSON.parse(pref("crm_recent") || "[]"); return Array.isArray(r) ? r.filter((x) => REF_RE.test(x)).slice(0, 8) : []; }
    catch (e) { return []; }
  })(),
  recentRows: null,
});

/* ------------------------------------------------------------------ history */
// Each overlay (card, edit form, menu) pushes one history step. Closing it
// from the page steps back; the back button steps back and the page follows.
const baseUrl = () => location.pathname + location.search;
// The way back to another tool's page (ui/back.js) lives in the history entry the page was opened on. The client's page
// opened from that address is a step of its own (openFromHash), and so is a form over it: the way back is carried into
// those steps, one step longer each. A client opened from the list or from another client's page carries none, so its
// Back is the normal one.
function pushOverlay(name, url) {
  S.ov.push(name); S.popping = false;
  const from = name === "card" ? S.cardFrom : kitBackHere();
  if (name === "card") S.cardFrom = null;
  try { history.pushState(kitBackState({ crm: name, depth: S.ov.length }, from, 1), "", url || location.href); } catch (e) { /* ignore */ }
  noteHere();
}
// Close `name` and everything opened after it. `then` runs once the history
// has moved (or at once if there was nothing to step back over). fromLast: the
// last step of that name (a client opened from another client's page), not the first.
function popOverlay(name, then, fromLast) {
  const i = fromLast ? S.ov.lastIndexOf(name) : S.ov.indexOf(name);
  if (i < 0) { if (then) then(); return false; }
  const n = S.ov.length - i;
  S.ov.length = i;
  S.afterPop = then || null;
  S.popping = true;
  history.go(-n);
  return true;
}
function syncFromHistory() {
  if (S.locked) { S.ov = []; S.popping = false; noteHere(); return; }
  const depth = (history.state && history.state.depth) || 0;
  // A step back the page asked for that landed on a step still deeper than what is open: a copy of the place, left by
  // an address typed while a question was held (holdBack). It is passed over, so the close goes where it was meant to.
  if (S.popping && depth > S.ov.length) { history.go(S.ov.length - depth); return; }
  S.popping = false;
  const closing = S.ov.slice(depth);
  if (holdBack(closing)) return;
  // A kit confirm still open over what is closing (a merge, a removal, a chat link asked about on the client's page)
  // goes as Cancel, so it is not left standing over the list.
  const hm = /^#((?:DLD|PRS)-\d{3,4})$/.exec(location.hash);
  if (closing.length || (hm ? hm[1] !== S.cardId : !!S.cardId)) kitConfirmCancel();
  if (S.ov.length > depth) S.ov.length = depth;
  if (closing.includes("add") && S.add) closeAddClient(true);
  if (closing.includes("export") && S.exp) closeExport(true);
  if (closing.includes("edit") && S.edit) { S.edit = null; S.formError = null; if (S.cardId) renderDrawer(); }
  if (closing.includes("menu") && S.navOpen) closeNav(true);
  // A close the page asked for may have more to do once history has moved
  // (switch view, rename the card's address after a merge) — before the
  // address is read below.
  // If that step starts a step back of its own (a view chosen in the menu while a client's page is open closes the
  // page: closeCard, popOverlay), the address is still the client's until the history has moved: it is read on the
  // next popstate, not now, or the client would open again for a moment.
  if (S.afterPop) { const f = S.afterPop; S.afterPop = null; f(); if (S.popping) return; }
  const m = /^#((?:DLD|PRS)-\d{3,4})$/.exec(location.hash);
  if (m && m[1] !== S.cardId) openCard(m[1], "none");
  else if (!m && S.cardId) closeCard(true);
  noteHere();
}
window.addEventListener("popstate", syncFromHistory);
window.addEventListener("hashchange", () => { if (!S.locked) syncFromHistory(); });
// Links to another card (duplicates, merges, the refresh review) open it as a
// new step, so back returns to the card before.
document.addEventListener("click", (e) => {
  const a = e.target.closest && e.target.closest('a[href^="#DLD-"], a[href^="#PRS-"]');
  if (!a || S.locked || e.metaKey || e.ctrlKey || e.shiftKey) return;
  const id = a.getAttribute("href").slice(1);
  if (!REF_RE.test(id)) return;
  e.preventDefault();
  if (id !== S.cardId) openCard(id, "push");
});
// Deep link (…/crm/#DLD-0003): the card opens on top of the list, so back
// closes it rather than leaving the page.
function openFromHash() {
  const m = /^#((?:DLD|PRS)-\d{3,4})$/.exec(location.hash);
  if (!m || S.locked || m[1] === S.cardId) return;
  // opened from another tool's page (a ticket, a piece, a model, a task): the client's page carries the way back
  const from = kitBackHere();
  // Back from a page of another tool that this client's page opened: the same tab, at the same place
  const r = S.cameBack; S.cameBack = null;
  if (r && r.id === m[1] && CARD_TABS.some((x) => x[0] === r.tab)) { S.cardTab = r.tab; S.cardY = { id: r.id, y: Number(r.y) || 0 }; }
  try { history.replaceState(kitBackState(null, from, 0), "", baseUrl()); } catch (e) { /* ignore */ }
  S.cardFrom = from;
  openCard(m[1], "push");
  S.cardFrom = null;
}

/* ------------------------------------------------------------------ amounts */
function toggleDiscreet() {
  S.discreet = !S.discreet;
  pref("crm_discreet", S.discreet ? "1" : null);
  renderAll();
  if (S.cardId) renderDrawer();
  if (S.navOpen) renderNav();
  toast(tr(S.discreet ? "Amounts hidden on this device." : "Amounts shown."));
}
function eyeIcon(off) {
  const ns = "http://www.w3.org/2000/svg";
  const svg = document.createElementNS(ns, "svg");
  svg.setAttribute("width", "18"); svg.setAttribute("height", "18"); svg.setAttribute("viewBox", "0 0 24 24");
  svg.setAttribute("aria-hidden", "true"); svg.setAttribute("fill", "none"); svg.setAttribute("stroke", "currentColor");
  svg.setAttribute("stroke-width", "1.8"); svg.setAttribute("stroke-linecap", "round");
  const p = document.createElementNS(ns, "path");
  p.setAttribute("d", "M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z");
  const c = document.createElementNS(ns, "circle");
  c.setAttribute("cx", "12"); c.setAttribute("cy", "12"); c.setAttribute("r", "3");
  svg.append(p, c);
  if (off) { const l = document.createElementNS(ns, "path"); l.setAttribute("d", "M4 4l16 16"); svg.append(l); }
  return svg;
}
// The amounts switch. In the kit's bar (from 600 px) and in its menu (on a phone) as the tool's own switch, "kit-hbtn":
// kitHeader asks for it twice, so each call builds a new button, with no id. In the card, a quiet icon button.
function discreetBtn(cls) {
  return el("button", { class: cls + " discreet", type: "button",
    "aria-pressed": S.discreet ? "true" : "false", "aria-label": tr(S.discreet ? "Show amounts" : "Hide amounts"),
    title: tr(S.discreet ? "Show amounts" : "Hide amounts"), onclick: toggleDiscreet }, [eyeIcon(S.discreet)]);
}

/* ----------------------------------------- a phone turned, a window resized */
MQ_PHONE.addEventListener("change", () => { if (S.navOpen) closeNav(); renderAll(); if (S.cardId) renderDrawer(); });

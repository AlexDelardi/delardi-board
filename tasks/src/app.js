/* ===========================================================================
   Delardi task tracker — the page. Two ribbons (Shop floor, Backoffice), each
   with its scopes; My tasks, Team, Done, and for a manager the Archive.
   The page talks to tasks-api only; who may do what is decided there and in
   the database, and what it refuses is shown as it is said.
   Nothing is kept once the page is locked: tasks are dropped, and the home page's sign-in takes over.
   ========================================================================= */
const API = "https://hugduzqwyqwryicfzipu.supabase.co/functions/v1/tasks-api";
const SESSION_KEY = "tasks_session";      // sessionStorage: gone when the tab closes
const ACTIVE_KEY = "tasks_last_active";   // sessionStorage: last touch, for the idle lock
const LANG_KEY = "delardi_lang";          // shared with the landing page
const RIBBON_KEY = "tasks_ribbon";        // sessionStorage: the ribbon on screen
const IDLE_MIN = 15;                      // touch devices only

/* -------------------------------------------------------------------- state */
const S = {
  token: null, name: null, expires_at: null,
  locked: true,
  doc: null, err: null,              // the snapshot: me, scopes, people, tasks; why the first one did not come
  at: 0, askedAt: 0, loading: false, staleErr: null,             // when it was read, when it was last asked for (fresh.js), is it being asked for, why the last one did not come
  ribbon: null,                      // "floor" or "backoffice"
  filters: { owner: "", status: "open", high: false, q: "" },   // the Team screen's (address.js keeps them for the tab)
  panel: null,                       // the open task: see newPanel (task.js)
  archive: null,                     // { list, total, err } once asked for (managers only); archived tasks are not in the snapshot
};

/* ----------------------------------------------------------------- helpers */
function $(sel, root) { return (root || document).querySelector(sel); }
// el(tag, attrs, ...children): children may be strings, nodes or arrays of them.
function el(tag, attrs, ...kids) {
  const n = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (k === "class") { if (v) n.className = v; }
    else if (k === "text") n.textContent = v;
    else if (k === "value") n.value = v;
    else if (k === "html") n.innerHTML = v;        // fixed markup from this file only, never data
    else if (k.startsWith("on") && typeof v === "function") n.addEventListener(k.slice(2).toLowerCase(), v);
    else if (v !== null && v !== undefined && v !== false) n.setAttribute(k, v === true ? "" : v);
  }
  const add = (kid) => {
    if (kid === null || kid === undefined || kid === false) return;
    if (Array.isArray(kid)) { kid.forEach(add); return; }
    n.appendChild(typeof kid === "string" || typeof kid === "number" ? document.createTextNode(String(kid)) : kid);
  };
  kids.forEach(add);
  return n;
}
function blank(v) { return v === null || v === undefined || String(v).trim() === ""; }
function markInvalid(input, bad) {
  if (!input) return;
  if (bad) input.setAttribute("aria-invalid", "true"); else input.removeAttribute("aria-invalid");
}
function sstore(key, val) {
  try {
    if (val === undefined) return sessionStorage.getItem(key);
    if (val === null) sessionStorage.removeItem(key); else sessionStorage.setItem(key, String(val));
  } catch (e) { /* storage blocked: the session lives in memory only */ }
  return null;
}
const touchDevice = () => window.matchMedia("(pointer: coarse)").matches;

/* ------------------------------------------------------------------ header */
// The kit's top bar and menu (ui/shell.js kitHeader); the tabs sit under it, and the menu repeats them as this tool's
// sections. What stays pinned is the kit's rule (.kit-top). On a phone the ribbon switch moves under the tabs.
const PHONE_MQ = window.matchMedia("(max-width: 599px)");
const isPhone = () => PHONE_MQ.matches;
const TOOL_ID = "tasks";
const toolName = (full) => kitToolName(TOOL_ID, LANG, full);
PHONE_MQ.addEventListener("change", () => { if (!S.locked) renderAll(); });
function ribbonSwitch() {
  const rs = ribbons();
  if (rs.length < 2) return null;
  return el("div", { class: "seg ribbon-switch", id: "ribbon-switch", role: "group", "aria-label": tr("Ribbon") }, rs.map((r) =>
    el("button", { type: "button", class: "btn", "data-ribbon": r, "aria-pressed": S.ribbon === r ? "true" : "false", onclick: () => setRibbon(r), text: tr(RIBBON_NAME[r]) })));
}
function renderHeader() {
  const r = route().name, phone = isPhone();
  const mineOpen = S.doc ? tasksHere().filter((t) => t.status !== "done" && (t.owner === S.name || t.helper === S.name)).length : 0;
  const tabs = [["my", tr("My tasks"), mineOpen, true], ["team", tr("Team"), 0, true], ["done", tr("Done"), 0, true],
    ["archive", trc("Archive", "section"), 0, !!me().manage]]
    .filter((t) => t[3]).map(([name, label, n]) => ({ name, href: "#/" + name, label, count: n, current: r === name }));
  const sw = r === "archive" ? null : ribbonSwitch();   // the archive is one list for both ribbons
  const nav = el("nav", { class: "kit-tabs", "aria-label": toolName(true) },
    tabs.map((t) => el("a", { class: "kit-tab", href: t.href, id: "tab-" + t.name, "aria-current": t.current ? "page" : null, onclick: tabGo }, t.label, t.count ? el("span", { class: "count", text: String(t.count) }) : null)),
    phone || !sw ? null : el("div", { class: "kit-tabs-side" }, sw));
  const top = el("div", { class: "top kit-top" },
    kitHeader({ tool: TOOL_ID, lang: LANG, person: S.token ? S.name : null, sections: tabs.map(({ href, label, current }) => ({ href, label, current })),
      onLang: (l) => { if (LANG !== l) setLang(l); }, onLock: lockNow, beforeLeave: kitLeave }),
    nav);
  const bar = phone && sw ? el("div", { class: "ribbon-bar", id: "ribbon-bar" }, sw) : null;
  return [top, bar].filter(Boolean);
}

/* -------------------------------------------------------------------- gate
   The tool has no passcode of its own: a locked page hands over to the home page's sign-in (kitHubGate). */
function renderGate() {
  if (!S.locked) return;
  if (kitHubGate(TOOL_ID)) return;                // signing in is the home page's job (ui/hub.js)
}
/* A lock asks nothing (an iPad left alone, a session that ended), so what is typed is gone with it. The page says so once the same
   person is back; what it was is not kept, only that there was something and whose it was. */
const LOST_KEY = "tasks_lost";            // sessionStorage
const LOST = "The page was locked before what you typed was saved. Look at the task and type again what is missing.";
function lostKeep() { const p = S.panel; if (p && S.name && (formDirty(p) || pendingComment(p) || pendingStep(p))) sstore(LOST_KEY, S.name); }
function lostTell() { const who = sstore(LOST_KEY); sstore(LOST_KEY, null); if (who && who === S.name) toastStay(tr(LOST)); }
// Locked in another tab: the sign-in code takes the page away by itself (ui/hub.js)
window.addEventListener("pagehide", () => { if (typeof kitHubLeaving !== "undefined" && kitHubLeaving && !S.locked) lostKeep(); });
// Drop the token and hand over to the home page's sign-in. No task stays in memory or on screen.
function lockDown() {
  if (!S.locked) lostKeep();
  S.token = null;
  sstore(SESSION_KEY, null);
  sstore(ACTIVE_KEY, null);
  S.locked = true;
  loadSeq++;
  S.doc = null; S.err = S.staleErr = null; S.loading = false; S.panel = null; S.archive = null; restored.clear();
  S.filters = noFilters(); sstore(FILTERS_KEY, null);
  kitMenuClose();
  document.querySelectorAll(".panel-wrap, #toast-stay").forEach((n) => n.remove());
  $("#app").innerHTML = "";
  renderGate();
}
// The person pressed Lock: the hand-over to the home page carries no place (the idle lock and a 401 keep it).
function lockNow() { kitHubNoPlace(); lockDown(); toast(tr("Locked.")); }

/* --------------------------------------------------------------- idle lock
   Touch devices only: an iPad left on the counter for 15 minutes is sent to
   the home page's sign-in; the page is left, so the filters on screen are not kept. */
let lastActive = Date.now(), lastSaved = 0;
function markActive() {
  lastActive = Date.now();
  if (!S.locked && lastActive - lastSaved > 20000) { lastSaved = lastActive; sstore(ACTIVE_KEY, lastActive); }
}
function activeNow() { lastActive = lastSaved = Date.now(); sstore(ACTIVE_KEY, lastActive); }
["pointerdown", "keydown", "touchstart", "wheel", "input"].forEach((ev) =>
  window.addEventListener(ev, markActive, { passive: true, capture: true }));
function idleCheck() {
  if (S.locked || !S.token || !touchDevice()) return;
  if (Date.now() - lastActive >= IDLE_MIN * 60000) lockDown();
}
setInterval(idleCheck, 30000);
document.addEventListener("visibilitychange", () => {
  if (document.visibilityState === "hidden") { if (!S.locked) sstore(ACTIVE_KEY, lastActive); return; }
  idleCheck();
});
window.addEventListener("pageshow", (e) => { if (e.persisted) idleCheck(); });

/* -------------------------------------------------------------------- init */
function restoreSession() {
  kitHubAdopt(TOOL_ID, SESSION_KEY, { idleKey: ACTIVE_KEY, active: activeNow });          // the home page's sign-in, taken as this tool's own (ui/hub.js)
  try {
    const s = JSON.parse(sstore(SESSION_KEY) || "null");
    if (!s || !s.token || new Date(s.expires_at).getTime() <= Date.now()) return false;
    const last = Number(sstore(ACTIVE_KEY) || 0);
    if (touchDevice() && last && Date.now() - last >= IDLE_MIN * 60000) { sstore(SESSION_KEY, null); return false; }
    S.token = s.token; S.name = s.name; S.expires_at = s.expires_at;
    return true;
  } catch (e) { return false; }
}

(async function boot() {
  kitBackHere();   // ui/back.js: opened from another tool's page? Read before anything changes the address or the history
  const cameBack = kitBackReturned();   // Back from a page of another tool that a task's link opened: that task opens again
  document.documentElement.lang = LANG;
  kitUnsaved(panelDirty);
  unsavedStart();
  ["input", "change", "click", "keyup"].forEach((t) => document.addEventListener(t, markLater, true));       // after the kit's own, which add the step
  window.addEventListener("popstate", markGuard);
  if (restoreSession()) {
    S.locked = false; activeNow();
    await loadTasks();                             // a session that is no longer good locks the page from inside api()
    if (!S.locked && S.doc && S.doc.me) { S.name = S.doc.me.name; filtersBack(); }
    if (!S.locked) lostTell();
  }
  if (S.locked) $("#app").innerHTML = "";
  renderGate();
  if (S.locked) return;
  arrive();                                        // with the task its address names
  if (!route().id && cameBack && typeof cameBack.task === "string" && UUID.test(cameBack.task)) openTask(cameBack.task);
})();

/* ===========================================================================
   Delardi Labels — the page. One screen, no tabs: the pieces in store, shown by what is to be printed (no tag yet, a price
   that changed, all of them), by brand, by arrival or by a search. The ticked ones are what goes to the preview and the
   printer, in the layout chosen on this device.
   The page talks to labels-api only; who may print tags is decided there and in the database, and what it refuses is
   shown as it is said.
   No piece is kept once the page is locked: the pieces are dropped, and the home page's sign-in takes over. The one thing
   that outlives a lock is a number: how many tags a print had whose question the lock cut off (printing.js).
   ========================================================================= */
const API = "https://hugduzqwyqwryicfzipu.supabase.co/functions/v1/labels-api";
const SESSION_KEY = "labels_session";     // sessionStorage: gone when the tab closes
const ACTIVE_KEY = "labels_last_active";  // sessionStorage: last touch, for the idle lock
const UNCONFIRMED_KEY = "labels_unconfirmed";  // sessionStorage: how many tags a print had whose question a lock cut off; the number alone, until the next start has said it
const LANG_KEY = "delardi_lang";          // shared with the landing page
const LAYOUT_KEY = "labels_layout";       // localStorage: the tag layout chosen on this device
const IDLE_MIN = 15;                      // touch devices only

/* ----------------------------------------------------------------- helpers */
function $(sel, root) { return (root || document).querySelector(sel); }
// el(tag, attrs, ...children): children may be strings, nodes or arrays of them.
function el(tag, attrs, ...kids) {
  const n = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (k === "class") { if (v) n.className = v; }
    else if (k === "text") n.textContent = v;
    else if (k === "value") n.value = v;
    else if (k === "html") n.innerHTML = v;        // fixed markup from these files only, never data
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
function sstore(key, val) {
  try {
    if (val === undefined) return sessionStorage.getItem(key);
    if (val === null) sessionStorage.removeItem(key); else sessionStorage.setItem(key, String(val));
  } catch (e) { /* storage blocked: the session lives in memory only */ }
  return null;
}
const touchDevice = () => window.matchMedia("(pointer: coarse)").matches;

/* ------------------------------------------------------------------- parts
   What the screen is built of, on the kit's classes (ui/kit.css) and css/base.css. */
// A tag in a word or two (the kit's chip, never the drawn tag's lbl-tag). kind: act (navy), done (slate), line
const chip = (text, kind) => el("span", { class: "tag" + (kind ? " " + kind : ""), text });
// A search box with its magnifier, before what is typed; a press on it is a press on the box (css/base.css)
const findBox = (input) => el("span", { class: "find" }, el("span", { "aria-hidden": "true", html: '<svg viewBox="0 0 20 20" width="20" height="20"><circle cx="8.5" cy="8.5" r="5.5"/><path d="M12.5 12.5 17 17"/></svg>' }), input);
// The kit's error panel: what was not loaded, what the service said of it, and Try again.
const errorBox = (id, title, text, again) => el("div", { class: "err-box", role: "alert", id }, el("p", { text: title }), blank(text) ? null : el("p", { text }),
  again ? el("button", { type: "button", class: "btn", onclick: again, text: tr("Try again") }) : null);
// A passing word (3 s).
function toast(msg) {
  const t = $("#toast");
  t.textContent = msg;
  t.classList.add("show");
  clearTimeout(toast._t);
  toast._t = setTimeout(() => t.classList.remove("show"), 3000);
}

/* ------------------------------------------------------------------ header */
// The kit's top bar and menu (ui/shell.js kitHeader). One screen, so no tabs under it and no sections in the menu.
const TOOL_ID = "labels";
const toolName = (full) => kitToolName(TOOL_ID, LANG, full);
function renderHeader() {
  return el("div", { class: "top kit-top" },
    kitHeader({ tool: TOOL_ID, lang: LANG, person: S.token ? S.name : null, sections: [], onLang: (l) => { if (LANG !== l) setLang(l); }, onLock: lockNow }));
}
// The whole page, from S: the bar, the screen (list.js) and the line of what is chosen. Nothing behind the gate.
function renderAll() {
  const app = $("#app");
  document.documentElement.lang = LANG;
  document.title = "Delardi " + toolName(true);
  if (S.locked) return;
  const a = document.activeElement, back = a && a.id && app.contains(a) ? a.id : null, x = window.scrollX, y = window.scrollY;
  if (!kitLayerOpen()) { app.setAttribute("aria-hidden", "false"); app.inert = false; }   // the preview of the tags and an open kit dialog keep the page inert
  app.innerHTML = "";
  app.append(renderHeader(), el("main", { id: "main" }));
  renderScreen($("#main"));                         // list.js: the screen, and under it the line of what is chosen
  const n = back && document.getElementById(back);  // the keyboard stays where it was (the search box, a list)
  if (n) n.focus({ preventScroll: true });
  if (window.scrollY !== y || window.scrollX !== x) window.scrollTo({ left: x, top: y, behavior: "instant" });
}

/* -------------------------------------------------------------------- gate
   The tool has no passcode of its own: a locked page hands over to the home page's sign-in (kitHubGate). */
function renderGate() {
  if (!S.locked) return;
  if (kitHubGate(TOOL_ID)) return;                // signing in is the home page's job (ui/hub.js)
}
// Drop the token and hand over to the home page's sign-in. No piece stays in memory or on screen; of a print that nobody
// has confirmed yet the tab keeps the number of tags.
function lockDown() {
  keepUnconfirmed();                               // printing.js: before forget() drops the print
  S.token = null;
  sstore(SESSION_KEY, null);
  sstore(ACTIVE_KEY, null);
  S.locked = true;
  forget();                                        // data.js: the start, the list, what is chosen, the filter, what is on its way, the preview and its question
  kitMenuClose();                                  // the menu, and whatever the kit has open over the page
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
  kitHubAdopt(TOOL_ID, SESSION_KEY, { idleKey: ACTIVE_KEY, active: activeNow, leaving: keepUnconfirmed });   // the home page's sign-in, taken as this tool's own (ui/hub.js); leaving: the kit ends the session by itself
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
  document.documentElement.lang = LANG;
  if (restoreSession()) {
    S.locked = false; activeNow();
    await loadStart();                             // data.js; a session that is no longer good locks the page from inside api()
  }
  if (S.locked) $("#app").innerHTML = "";
  renderGate();
})();

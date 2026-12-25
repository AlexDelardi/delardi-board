/* ===========================================================================
   Delardi Access — the page. People, their rights and their passcodes, and who
   signs in to what. For the holder of the "manage access" right only.
   The page talks to access-api only; who may do what is decided there and in
   the database, and what it refuses is shown as it is said.
   Nothing is kept once the page is locked (the home page's sign-in takes over): everything is dropped, and
   a passcode that was shown is never kept in the page's state.
   ========================================================================= */
const API = "https://hugduzqwyqwryicfzipu.supabase.co/functions/v1/access-api";
const SESSION_KEY = "access_session";     // sessionStorage: gone when the tab closes
const ACTIVE_KEY = "access_last_active";  // sessionStorage: last touch, for the idle lock
const LANG_KEY = "delardi_lang";          // shared with the landing page
const IDLE_MIN = 15;                      // touch devices only

const TOOL_ID = "access";
const toolName = (full) => kitToolName(TOOL_ID, LANG, full);


/* -------------------------------------------------------------------- state */
const S = {
  token: null, name: null, expires_at: null,
  locked: true,
  doc: null, err: null,              // the snapshot: me, rights, people, history, passcode_key
  panel: null,                       // { person (null: adding), form, busy, err, dirty }
  who: null,                         // the Rights screen on a narrow screen: whose rights are listed
  busy: {},                          // "person|right" → true while that switch is being saved
  passBusyFor: {},                   // person_id → a mark while a new passcode for them is being asked or issued (page-wide: a
                                     // card closed and opened again still has New passcode off)
  logins: null,                      // { days, data, err } once asked for
  devices: null,                     // { rows, err, busy, editing } once asked for
  notices: null,                     // { kind, data, err, busy } once asked for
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

/* ------------------------------------------------------------------ routes
   #/people (default)  #/rights  #/devices  #/notices  #/logins */
const ROUTES = { people: renderPeople, rights: renderRights, devices: renderDevices, notices: renderNotices, logins: renderLogins };
function route() {
  const m = /^#\/([a-z]+)/.exec(location.hash || "");
  return { name: m && ROUTES[m[1]] ? m[1] : "people" };
}
// Devices and Notices are read again every time their tab is entered; an answer to an earlier visit is ignored.
window.addEventListener("hashchange", () => {
  if (S.locked) return;
  const n = route().name;
  if (n === "devices") S.devices = null;
  if (n === "notices") S.notices = null;
  renderAll();
});

/* ------------------------------------------------------------------ header */
// The kit's top bar and menu (ui/shell.js kitHeader); the tabs sit under it, and the menu repeats them as this tool's
// sections. What stays pinned is the kit's rule (.kit-top in ui/kit.css, kitPin in ui/shell.js).
function renderHeader() {
  const r = route().name;
  const tabs = [["people", "People", true], ["rights", "Rights", true], ["devices", "Devices", true], ["notices", "Notices", true], ["logins", "Logins", me().logins]]
    .filter((t) => t[2]).map(([name, label]) => ({ name, href: "#/" + name, label: tr(label), current: r === name }));
  const nav = el("nav", { class: "kit-tabs", "aria-label": toolName(true) },
    tabs.map((t) => el("a", { class: "kit-tab", href: t.href, id: "tab-" + t.name, "aria-current": t.current ? "page" : null, onclick: (e) => linkGo(e), text: t.label })));
  return el("div", { class: "top kit-top" },
    kitHeader({ tool: TOOL_ID, lang: LANG, person: S.token ? S.name : null, sections: tabs.map(({ href, label, current }) => ({ href, label, current })),
      onLang: (l) => { if (LANG !== l) setLang(l); }, onLock: lockNow, beforeLeave: () => { dropTyping(); return true; } }),
    nav);
}

/* -------------------------------------------------------------------- gate */
function renderGate(why) {
  if (!S.locked) return;
  if (kitHubGate(TOOL_ID, why)) return;                // signing in is the home page's job (ui/hub.js)
}
// Drop the token and hand over to the home page's sign-in. Nobody's details, and no passcode, stay in memory or on screen.
function lockDown(why) {
  dropAll();
  renderGate(why);
}
// The page lets go of everything: the token, the data, every open box (a passcode on show with it). lockDown hands over
// after it; the single sign-in calls it on its own (leaving) before it sends the page to the home page itself.
function dropAll() {
  S.token = null;
  sstore(SESSION_KEY, null);
  sstore(ACTIVE_KEY, null);
  S.locked = true;
  loadSeq++;
  S.doc = null; S.err = null; S.panel = null; S.logins = null; S.devices = null; S.notices = null; S.who = null; S.busy = {}; S.passBusyFor = {};
  kitMenuClose();
  document.querySelectorAll(".modal-wrap, .panel-wrap").forEach((n) => n.remove());
  $("#app").innerHTML = "";
}
// The person pressed Lock: the hand-over to the home page carries no place (the idle lock and a 401 keep it).
function lockNow() { kitHubNoPlace(); lockDown(); toast(tr("Locked.")); }

/* --------------------------------------------------------------- idle lock
   Touch devices only: an iPad left on the counter for 15 minutes asks for the
   passcode again. */
let lastActive = Date.now(), lastSaved = 0;
function markActive() {
  lastActive = Date.now();
  ownTouched();
  if (!S.locked && lastActive - lastSaved > 20000) { lastSaved = lastActive; sstore(ACTIVE_KEY, lastActive); }
}
function activeNow() { lastActive = lastSaved = Date.now(); sstore(ACTIVE_KEY, lastActive); }
["pointerdown", "keydown", "touchstart", "wheel", "input", "scroll"].forEach((ev) =>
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
function renderAll() {
  const app = $("#app");
  document.documentElement.lang = LANG;
  document.title = "Delardi " + toolName(true);
  if (S.locked) return;                            // nothing behind the gate
  const r = route();
  const y = window.scrollY, mx = $("#matrix-wrap") ? $("#matrix-wrap").scrollLeft : 0;
  app.innerHTML = "";
  if (!kitDlgOpen() && !ownCodeOpen()) { app.setAttribute("aria-hidden", "false"); app.inert = false; }   // an open kit dialog, or one's own new passcode, keeps the page inert
  const main = el("main", { id: "main" });
  app.append(renderHeader(), main);
  ROUTES[r.name](main);
  const sec = main.querySelector(".screen"), mark = sec && typeof seasonMarkEl === "function" ? seasonMarkEl("flake") : null;
  if (mark) { sec.classList.add("in-season"); sec.prepend(mark); }
  window.scrollTo(0, y);
  if (mx && $("#matrix-wrap")) $("#matrix-wrap").scrollLeft = mx;
}
function restoreSession() {
  // leaving: another tab locked or signed in afresh, or the shared idle check ended the session: nothing stays behind
  kitHubAdopt(TOOL_ID, SESSION_KEY, { idleKey: ACTIVE_KEY, active: activeNow, leaving: () => { if (!S.locked) dropAll(); } });          // the home page's sign-in, taken as this tool's own (ui/hub.js)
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
  kitUnsaved(typingDirty);
  kitUnsavedBack({ lang: () => LANG, onLeave: dropTyping });
  if (restoreSession()) {
    S.locked = false; activeNow();
    await loadDoc();                               // a session that is no longer good locks the page from inside api()
    if (!S.locked && S.doc && S.doc.me) S.name = S.doc.me.name;
  }
  if (S.locked) $("#app").innerHTML = "";
  renderAll();
  renderGate();
})();

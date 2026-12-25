/* Delardi tools — the single sign-in, shared by the home page and every tool (ui/hub.js).
   One passcode on the home page gives one session (hub-api) that every tool's API accepts. It is kept in localStorage,
   so every tab on the device shares it; Lock, 8 hours, 30 idle minutes (15 on a touch device) end it everywhere.
   A tool calls two things:
     kitHubAdopt(tool, key, opts)  at start: take the shared session as the tool's own, or go to the home page to sign in;
     kitHubGate(tool, why)         where the tool is locked (why: an optional fixed flag, see KIT_HUB_WHY): go to the home page instead (the tools have no passcode card).
   While the person works, the page also tells hub-api "still here" (touch), at most once every 5 minutes per browser.
   The home page does the same: it calls kitHubHomePage({ ended: fn }) once, and when the session is over (the server's
   401, or 30 idle minutes, 15 on a touch device) the shared code drops the session and calls fn('ended' | 'idle'); the
   home page then shows its own sign-in. It never leaves the page. Nothing is sent or checked while nobody is signed in.
   When the server says the session is over, the page goes to the home page with the place it was at (the address
   hash, sent in the fragment of the home page address, not in its query), and the home page brings the person back to that place after signing in.
   window.__HUB_OFF = true (tests only) switches all this off. */
const KIT_HUB_API = 'https://hugduzqwyqwryicfzipu.supabase.co/functions/v1/hub-api';
const KIT_HUB_KEY = 'delardi_session';        // localStorage: { token, name, expires_at, tools, registry }
const KIT_HUB_ACTIVE = 'delardi_last_active'; // localStorage: last touch on any page, for the idle lock
const KIT_HUB_IDLE_MIN = 15;                  // touch devices only, as in every tool
const KIT_HUB_IDLE_ALL_MIN = 30;              // every device: the server ends the session after this many idle minutes
const KIT_HUB_TOUCH = 'delardi_last_touch';   // localStorage: last time the server heard from any tab ("still here")
const KIT_HUB_TOUCH_MIN = 5;                  // at most one "still here" per this many minutes per browser
let kitHubLeaving = false;
let kitHubTool = null;                        // the tool this page is, remembered by kitHubAdopt / kitHubGate
let kitHubLeaveCb = null;                     // the tool's own "I am about to leave" call (the till sets its sale aside)
let kitHubHomeCb = null;                      // the home page's registration (kitHubHomePage): its own "session is over" call
let kitHubTouchAt = 0;                        // this tab's last server touch; the shared one is in KIT_HUB_TOUCH

function kitHubOn() { return window.__HUB_OFF !== true; }
function kitHubTouch() { return window.matchMedia('(pointer: coarse)').matches; }
function kitHubGet(k) { try { return localStorage.getItem(k); } catch (e) { return null; } }
function kitHubSet(k, v) { try { if (v === null) localStorage.removeItem(k); else localStorage.setItem(k, v); } catch (e) { /* private mode */ } }
function kitHubClear() { kitHubSet(KIT_HUB_KEY, null); kitHubSet(KIT_HUB_ACTIVE, null); kitHubSet(KIT_HUB_TOUCH, null); kitHubTouchAt = 0; }
// A label (an id or an older name of a tool) as the tool's id; the label itself when ui/registry.js is not there or does not know it.
function kitHubId(label) {
  if (typeof kitTool !== 'function') return label;
  const t = kitTool(label);
  return t ? t.id : label;
}
// The session as stored. s.registry (the tool list from the sign-in or "who am I") is kept as stored when s has none.
function kitHubWrite(s) {
  let registry = Array.isArray(s.registry) ? s.registry : null;
  if (!registry) {
    try { const cur = JSON.parse(kitHubGet(KIT_HUB_KEY) || 'null'); if (cur && Array.isArray(cur.registry)) registry = cur.registry; } catch (e) { /* none stored */ }
  }
  const out = { token: s.token, name: s.name, expires_at: s.expires_at, tools: s.tools || {} };
  if (registry) out.registry = registry;
  kitHubSet(KIT_HUB_KEY, JSON.stringify(out));
}
function kitHubIdle() {
  const last = Number(kitHubGet(KIT_HUB_ACTIVE) || 0);
  return kitHubTouch() && last > 0 && Date.now() - last >= KIT_HUB_IDLE_MIN * 60000;
}
// The shared session, or null: none, past its 8 hours, or left idle on a touch device (then it is dropped here).
function kitHubRead() {
  let s = null;
  try { s = JSON.parse(kitHubGet(KIT_HUB_KEY) || 'null'); } catch (e) { s = null; }
  if (!s || !s.token || !(new Date(s.expires_at).getTime() > Date.now())) return null;
  if (kitHubIdle()) { kitHubCall('lock', { token: s.token }); kitHubClear(); return null; }
  return s;
}
// May the signed-in person open this tool? Unknown (no shared session) counts as yes: the tool's API decides anyway.
// The tools map is read under the tool's id; a session stored before go-live has only the older names, so the alias
// entries come next; with no entry at all the tool counts as unknown.
function kitHubAllowed(label) {
  if (!kitHubOn()) return true;
  let s = null;
  try { s = JSON.parse(kitHubGet(KIT_HUB_KEY) || 'null'); } catch (e) { s = null; }
  if (!s || !s.tools) return true;
  const t = typeof kitTool === 'function' ? kitTool(label) : null;
  const keys = t ? [t.id].concat(Array.isArray(t.aliases) ? t.aliases : []) : [label];
  for (const k of keys) { if (s.tools[k] !== undefined) return s.tools[k] === true; }
  return true;
}
// → { status, data }; status 0 when there was no answer. Never throws.
async function kitHubCall(action, body) {
  try {
    const res = await fetch(KIT_HUB_API, { method: 'POST', headers: { 'Content-Type': 'application/json' }, keepalive: true,
      body: JSON.stringify(Object.assign({ action: action }, body || {})) });
    let data = {};
    try { data = await res.json(); } catch (e) { /* empty body */ }
    return { status: res.status, data: data };
  } catch (e) { return { status: 0, data: {} }; }
}
let kitHubTick = 0;
// The server has just heard from this session (any call that carries the token counts), so no "still here" is due.
function kitHubTouched() {
  kitHubTouchAt = Date.now();
  kitHubSet(KIT_HUB_TOUCH, String(kitHubTouchAt));
}
// The page address to come back to: the part after '#', kept as it is. It goes to the home page in the FRAGMENT of the
// address ("#at=<encoded hash>"), never in the query: the web host logs every query string, and the hash can hold a
// client id. Empty when there is none, or when the person pressed Lock (kitHubNoPlace).
let kitHubNoPlaceOn = false;
// A deliberate Lock: the hand-over that follows carries no place. The tool calls this where its Lock button is pressed.
// (The idle lock, the server's 401 and a session ended in another tab keep the place.)
function kitHubNoPlace() { kitHubNoPlaceOn = true; }
function kitHubAt() { return !kitHubNoPlaceOn && location.hash && location.hash.length > 1 ? '#at=' + encodeURIComponent(location.hash) : ''; }
// "next=<tool>" for the home page, with the place to come back to as the fragment (after the query).
// why: a fixed flag the home page turns into a sentence (never free text); anything not in the list is dropped.
// passcode: the person's passcode was changed; idle: the page ended the session for idleness; ended: the server said it was over (401).
const KIT_HUB_WHY = ['passcode', 'idle', 'ended'];
function kitHubNext(tool, why) { return 'next=' + kitHubId(tool) + (KIT_HUB_WHY.indexOf(why) >= 0 ? '&why=' + why : '') + kitHubAt(); }
// The person is working: remember it for the idle lock, and tell the server the session is still in use when it has
// not heard for 5 minutes (this tab or any other: the time is shared). Only the server's 401 ends the session; no
// connection, an older service that does not know "touch" (400), 403, 429 or 5xx change nothing.
function kitHubActive() {
  const now = Date.now();
  if (now - kitHubTick < 10000) return;
  kitHubTick = now;
  let s = null;
  try { s = JSON.parse(kitHubGet(KIT_HUB_KEY) || 'null'); } catch (e) { s = null; }
  if (!s) return;
  kitHubSet(KIT_HUB_ACTIVE, String(now));
  if ((!kitHubTool && !kitHubHomeCb) || !s.token || !(new Date(s.expires_at).getTime() > now)) return;
  // A time in the future (the device clock was ahead and was then corrected) is no value: it must not stall the signal.
  const seen = function (t) { return t > 0 && t <= now ? t : 0; };
  const last = Math.max(seen(kitHubTouchAt), seen(Number(kitHubGet(KIT_HUB_TOUCH) || 0)));
  if (now - last < KIT_HUB_TOUCH_MIN * 60000) return;
  kitHubTouched();                                  // claimed before the answer, so other tabs do not send theirs
  const tool = kitHubTool;
  kitHubCall('touch', { token: s.token }).then(function (r) {
    if (r.status !== 401) return;
    let cur = null;
    try { cur = JSON.parse(kitHubGet(KIT_HUB_KEY) || 'null'); } catch (e) { cur = null; }
    if (cur && cur.token !== s.token) return;      // signed in afresh meanwhile: that session is another one
    kitHubEnd(tool, '', 'ended');
  });
}
// The session is over (the server said so, or the page has been idle too long): the tool is told it is leaving (the till
// sets its sale aside), the page is covered (an open question of the kit goes as Cancel first), the shared session is dropped, and the page goes to the home page with the
// place it was at. token: when given, hub-api is also told to end that session (best effort; it may be over already).
function kitHubEnd(tool, token, why) {
  if (kitHubLeaving) return;
  if (kitHubHomeCb) {                               // the home page: nowhere to go, it shows its own sign-in
    if (token) kitHubCall('lock', { token: token });
    kitHubClear(); kitHubHomeCb(why);
    return;
  }
  if (kitHubLeaveCb) { try { kitHubLeaveCb(); } catch (err) { /* leave anyway */ } }
  kitHubCover();
  if (token) kitHubCall('lock', { token: token });
  kitHubClear(); kitHubHome(kitHubNext(tool, why));
}
// Every device: when the browser's shared last-activity time (written on input in any tab) is 30 minutes old, the page
// covers itself and hands over like the server's 401 does. A touch device keeps its stricter 15 minutes. Run every
// 30 seconds and when a tab comes back to the front (timers sleep in background tabs).
let kitHubIdleTimer = 0;
function kitHubIdleCheck() {
  if (kitHubLeaving || (!kitHubTool && !kitHubHomeCb)) return;
  const last = Number(kitHubGet(KIT_HUB_ACTIVE) || 0);
  const limit = kitHubTouch() ? KIT_HUB_IDLE_MIN : KIT_HUB_IDLE_ALL_MIN;
  if (!(last > 0) || Date.now() - last < limit * 60000) return;
  let s = null;
  try { s = JSON.parse(kitHubGet(KIT_HUB_KEY) || 'null'); } catch (e) { s = null; }
  if (!s || !s.token) return;                       // no shared session: the storage listener or the next start deals with it
  kitHubEnd(kitHubTool, s.token, 'idle');
}
function kitHubIdleStart() {
  if (kitHubIdleTimer) return;
  kitHubIdleTimer = setInterval(kitHubIdleCheck, 30000);
  document.addEventListener('visibilitychange', function () { if (document.visibilityState === 'visible') kitHubIdleCheck(); });
  window.addEventListener('pageshow', function (e) { if (e.persisted) kitHubIdleCheck(); });
}
// The home page registers once, after its own sign-in code is in place. opts.ended(why): the session is over, why is
// 'ended' (the server said so) or 'idle' (the last-activity time is too old); the shared session is already dropped.
function kitHubHomePage(opts) {
  if (!kitHubOn() || !opts || typeof opts.ended !== 'function') return;
  kitHubHomeCb = opts.ended;
  kitHubIdleStart();
}
// A tool sits one folder under the home page.
function kitHubHome(query) {
  if (kitHubLeaving) return;
  kitHubLeaving = true;
  // the way back to another tool's page (ui/back.js) is kept for the page that returns here after the sign-in
  if (typeof kitBackKeep === 'function') kitBackKeep();
  location.replace('../' + (query ? '?' + query : ''));
}
// Nothing of the tool stays readable or usable while the page is on its way to the home page. What the kit has open (the
// menu, its dialogs, a confirm) goes first, a question as Cancel: the cover, not a covered button, takes the taps.
function kitHubCover() {
  if (document.getElementById('hub-cover')) return;
  if (typeof kitMenuClose === 'function') kitMenuClose();
  const c = document.createElement('div');
  c.id = 'hub-cover';
  c.setAttribute('style', 'position:fixed;inset:0;z-index:2147483000;background:var(--bg,#EEF1F7);');
  (document.body || document.documentElement).appendChild(c);
  const app = document.getElementById('app');
  if (app) app.inert = true;
}
// Take the shared session as this tool's own. → true when the tool may start with it. With none, the page goes to
// the home page to sign in and comes back. opts.local: the tool keeps its session in localStorage, not sessionStorage.
// opts.crmKey: the tool also keeps a CRM session under this sessionStorage key (the till's client panel).
// opts.idleKey: where the tool keeps its own last-touch time for its idle lock (opts.local says which storage). The
//   shared session was just read as not idle, so arriving here is a touch: an old time left in the tab must not lock a
//   session signed in a moment ago.
// opts.active(): the tool's own "touched now". Called when another tab is being used, so a tool left open beside it
//   does not lock everyone out for being idle itself.
// opts.leaving(): called before this tab is sent to the home page because another tab locked or signed in afresh.
function kitHubAdopt(tool, key, opts) {
  if (!kitHubOn()) return false;
  const h = kitHubRead();
  kitHubTool = tool;
  kitHubLeaveCb = opts && opts.leaving ? opts.leaving : null;
  if (!h) { kitHubCover(); kitHubHome(kitHubNext(tool)); return false; }
  const tools = h.tools || {};
  const id = kitHubId(tool);
  try {
    const st = opts && opts.local ? localStorage : sessionStorage;
    let cur = null;
    try { cur = JSON.parse(st.getItem(key) || 'null'); } catch (e) { cur = null; }
    if (!cur || cur.token !== h.token) {
      st.setItem(key, JSON.stringify({ token: h.token, name: h.name, expires_at: h.expires_at, can_edit: !!tools.crm_edit, can_manage: !!tools.catalogue_manage }));
    }
    if (opts && opts.idleKey) st.setItem(opts.idleKey, String(Date.now()));
    if (opts && opts.crmKey) {
      if (tools.crm) sessionStorage.setItem(opts.crmKey, JSON.stringify({ token: h.token, can_edit: !!tools.crm_edit, name: h.name, expires_at: h.expires_at }));
      else sessionStorage.removeItem(opts.crmKey);
    }
  } catch (e) { /* storage refused: the tool will ask the home page again */ }
  kitHubTouched();                                               // "open" below is the server's last word on this session
  kitHubActive();
  kitHubIdleStart();
  kitHubCall('open', { token: h.token, tool: id });            // the login log's line
  // Locked or signed in as someone else in another tab: this tab follows.
  window.addEventListener('storage', function (e) {
    if (e.key === KIT_HUB_ACTIVE) { if (e.newValue && opts && opts.active) { try { opts.active(); } catch (err) { /* the tool's own business */ } } return; }
    if (e.key !== KIT_HUB_KEY) return;
    const now = kitHubRead();
    if (!now || now.token !== h.token) {
      if (opts && opts.leaving) { try { opts.leaving(); } catch (err) { /* leave anyway */ } }
      kitHubCover(); kitHubHome(now ? '' : kitHubNext(tool));
    }
  });
  return true;
}
// Is the tool (by id) allowed in a tools map: true under its id or an older name (the same rule as kitHubAllowed: only true allows).
function kitHubIn(tools, id) {
  const t = typeof kitTool === 'function' ? kitTool(id) : null;
  const keys = [id].concat(t && Array.isArray(t.aliases) ? t.aliases : []);
  return keys.some(function (k) { return tools[k] === true; });
}
// The tool is locked (no session, or its API refused it). → true: the home page takes over (the tool draws
// nothing). The home page's API says which case it is:
//   200, no right to this tool: the person stays signed in and is told so;
//   200, although the tool's own API refused: the session is ended everywhere, sign in again and come back;
//   401: the server ended the session: the same, and the home page says so;
//   anything else (no line, 403, 429, 5xx, a 200 that is not its answer): that says nothing about the person. They stay signed
//   in and the home page opens, asks again itself, says what is wrong and offers "Try again". It is not told which tool
//   sent it, so it never leads back there by itself: the two cannot send each other round while the server fails.
// It waits 20 seconds at most. No answer by then: as for no line, the home page opens and the person stays signed in; an
// answer that comes later changes nothing. When the session is to be ended and only the server's word on that is
// missing, it ends here all the same.
// A Lock the person pressed (kitHubNoPlace) asks nothing: the session ends here at once, whatever the server says.
const KIT_HUB_WAIT_MS = 20000;
let kitHubAsking = false;
function kitHubGate(tool, why) {
  if (!kitHubOn()) return false;
  if (!kitHubTool) kitHubTool = tool;
  const id = kitHubId(tool);
  kitHubCover();
  if (kitHubLeaving) return true;
  const h = kitHubRead();
  if (!h) { kitHubClear(); kitHubHome(kitHubNext(tool, why)); return true; }
  if (kitHubNoPlaceOn) { kitHubCall('lock', { token: h.token }); kitHubClear(); kitHubHome(kitHubNext(tool, why)); return true; }
  if (kitHubAsking) return true;                                 // a tool may draw its locked page more than once
  kitHubAsking = true;
  let late = function () { kitHubHome(''); };                    // what the end of the 20 seconds does
  setTimeout(function () { late(); }, KIT_HUB_WAIT_MS);
  kitHubCall('me', { token: h.token }).then(function (r) {
    if (kitHubLeaving) return;                                   // on its way already: locked or signed in afresh in another tab, or the 20 seconds are over
    const now = kitHubRead();
    if (!now || now.token !== h.token) { kitHubHome(now ? '' : kitHubNext(tool, why)); return; }   // the same, not heard of yet
    const tools = r.status === 200 && r.data ? r.data.tools : null;
    if (r.status !== 401 && (!tools || typeof tools !== 'object')) { kitHubHome(''); return; }
    if (tools && !kitHubIn(tools, id)) {
      kitHubWrite({ token: h.token, name: r.data.name, expires_at: r.data.expires_at, tools: tools, registry: r.data.registry });
      kitHubHome('denied=' + id);
      return;
    }
    const done = function () { if (kitHubLeaving) return; kitHubClear(); kitHubHome(kitHubNext(tool, tools ? why : 'ended')); };
    if (tools) { late = done; kitHubCall('lock', { token: h.token }).then(done); } else done();
  });
  return true;
}
if (kitHubOn()) {
  document.addEventListener('pointerdown', kitHubActive, true);
  document.addEventListener('keydown', kitHubActive, true);
  // Scrolling counts too: capture, so a scroll inside an inner box (which does not bubble) is seen as well.
  document.addEventListener('wheel', kitHubActive, { capture: true, passive: true });
  document.addEventListener('touchmove', kitHubActive, { capture: true, passive: true });
  document.addEventListener('scroll', kitHubActive, { capture: true, passive: true });
}

/* ===========================================================================
   On a phone and an iPad: the lock after 15 minutes without use, coming back from the background, and the "no connection" notice
   instead of old data. Nothing is kept on the device for offline use. (The app icon and the manifest: app/, next to the page.)
   ========================================================================= */
Object.assign(RU, {
  "No connection — what you see may be out of date.": "Нет связи — данные могут быть устаревшими.",
  "No connection. Check the Wi-Fi or mobile data and try again.": "Нет связи. Проверьте Wi-Fi или мобильный интернет и попробуйте ещё раз.",
  "The server did not answer. Try again.": "Сервер не ответил. Попробуйте ещё раз.",
  "Connection is back.": "Связь восстановлена.",
  "Locked after {n} minutes without use.": "Заблокировано: {n} минут без действий.",
});

/* ------------------------------------------------------------ the idle lock */
// Idle lock on phones and iPads (Alex, 22 Sept: 15 minutes, passcode again;
// the session itself stays at 8 hours). Time in the background counts as
// idle: a phone put down on the counter locks. The moment of last use is kept
// on the device so that an app closed and reopened later asks again too; it
// is a time, nothing about any client. The desktop is unchanged.
const IDLE_MIN = 15;
const IDLE_KEY = "crm_last_active";
const idleApplies = () => isTouch();
let lastActive = Date.now(), lastSaved = 0;
function markActive() {
  lastActive = Date.now();
  if (!S.locked && lastActive - lastSaved > 20000) { lastSaved = lastActive; pref(IDLE_KEY, String(lastActive)); }
}
function activeNow() { lastActive = lastSaved = Date.now(); pref(IDLE_KEY, String(lastActive)); }
["pointerdown", "keydown", "touchstart", "wheel", "input"].forEach((ev) =>
  window.addEventListener(ev, markActive, { passive: true, capture: true }));
function idleLock() {
  pref(IDLE_KEY, null);
  lockDown(tr("Locked after {n} minutes without use.", { n: IDLE_MIN }));
}
function idleCheck() {
  if (S.locked || !S.session || !idleApplies()) return;
  if (Date.now() - lastActive >= IDLE_MIN * 60000) idleLock();
}
setInterval(idleCheck, 30000);
// Called by boot before a stored session is used.
function idleExpiredOnOpen() {
  if (!idleApplies()) return false;
  const t = Number(pref(IDLE_KEY) || 0);
  return !!t && Date.now() - t >= IDLE_MIN * 60000;
}
// Back from the background: lock if it was long enough; otherwise, after five
// minutes away, refresh quietly so what is on screen is current.
let hiddenAt = null;
document.addEventListener("visibilitychange", () => {
  if (document.visibilityState === "hidden") { hiddenAt = Date.now(); if (!S.locked) pref(IDLE_KEY, String(lastActive)); return; }
  const away = hiddenAt ? Date.now() - hiddenAt : 0;
  hiddenAt = null;
  idleCheck();
  if (!S.locked && away >= 5 * 60000) quietRefresh();
});
window.addEventListener("pageshow", (e) => { if (e.persisted) idleCheck(); });
// Everything the screen shows, fetched again; the open card too (under an open
// form: takeFresh in app.js).
async function quietRefresh() {
  if (S.locked || !S.session) return;
  await Promise.all([refreshBehind(), S.cardId && !S.busy ? refreshCard() : null]);          // app.js: an answer older than a save is dropped there
}
// No connection: the page says so, rather than passing old figures off as
// current. Nothing is cached for offline use; when the connection is back the
// screen reloads what it shows.
Object.assign(S, { offline: false });
function renderNet() {
  const top = $(".kit-top");
  if (!top) return;
  let n = $("#net");
  if (!n) { n = el("div", { id: "net", class: "band net-band", role: "status", "aria-live": "polite" }); top.append(n); }
  const on = S.offline && !startPage();            // the tool did not open: the page says so itself, once (app.js start)
  n.hidden = !on;
  n.textContent = on ? tr("No connection — what you see may be out of date.") : "";
  document.body.classList.toggle("offline", on);
}
function netDown() { if (!S.offline) { S.offline = true; renderNet(); } }
// An answer came (of a start that has failed it never is one: call, app.js), or the browser says that the line is back
// (said). The screen is read again, once: while it is, one of its calls without an answer and the next with one is not the
// line coming back again.
let reading = null;
function netUp(said) {
  if (!S.offline) return;
  S.offline = false; renderNet();
  if (S.locked || (reading && !said)) return;      // locked: an answer to the start itself, which says how it went
  toast(tr("Connection is back."));
  const now = reading = quietRefresh().finally(() => { if (reading === now) reading = null; });
}
window.addEventListener("offline", netDown);
// The browser says that the line is back. The one thing that starts a tool again that could not open: once each time it is said.
window.addEventListener("online", () => { if (startPage() && S.startErr && S.offline) start(); else netUp(true); });
if (navigator.onLine === false) S.offline = true;

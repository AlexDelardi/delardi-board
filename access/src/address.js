/* Delardi Access — address.js
   #/people  #/rights  #/devices  #/notices  #/logins, and the person beside the list: #/people/<id>, #/people/new (Add), #/rights/<id>.
   Choosing somebody is a step in the history, so Back goes to who stood there before; closing puts the list's address in its place.
   An id nobody has shows "Choose a person": never somebody else. */
const ROUTES = { people: renderPeople, rights: renderRights, devices: renderDevices, notices: renderNotices, logins: renderLogins };
function route() {
  const m = /^#\/([a-z]+)(?:\/([^/?#]+))?/.exec(location.hash || ""), known = !!m && Object.prototype.hasOwnProperty.call(ROUTES, m[1]);
  const name = known ? m[1] : "people";
  return { name, id: known && m[2] && (name === "people" || name === "rights") ? m[2] : null };
}
const addr = (name, id) => "#/" + name + (id ? "/" + id : "");
// Another person, Add (id "new"), or nobody (null), on the screen that stands there or on another one.
// byKey: chosen with the keyboard, so the focus goes into the card, to its heading (Add: to the name).
let intoCard = false;
function goWho(id, name, byKey) {
  const to = addr(name || route().name, id);
  if (location.hash !== to) leaveThen(() => { intoCard = !!byKey; location.hash = to; });
}
// Another address in the place of this one: a card that was closed, a person who was just added. The kit's step for Back (while
// something is typed) is let go with it: it remembers its address, and would take the same person, opened again, for a Back.
function putAddr(a) {
  try { history.replaceState(null, "", a); } catch (e) { /* the address stays as it is */ }
  watchBack();
  arrive();
}
let backWatch = null;
function watchBack() { if (backWatch) backWatch.off(); backWatch = kitUnsavedBack({ lang: () => LANG, onLeave: dropTyping }); }

let drawnAt = "";                  // the address that stands on the screen
let enteredAt = "";                // the screen that was entered last
// The address says what to show: at the start, after a tab, a link, Back and Forward.
function arrive() {
  const r = route(), entered = r.name !== enteredAt;
  drawnAt = location.hash; enteredAt = r.name;
  if (r.name !== "devices") S.devices.editing = null;
  if (entered && r.name === "notices") { S.notices.kind = ""; S.notices.limit = NOTICE_PAGE; }
  if (r.name === "logins" && S.doc && !me().logins) { location.hash = "#/people"; return; }
  panelFor(r.name === "people" ? r.id : null);     // card.js
  askOver();
  renderAll();
  if (r.id) oneInSight();
  if (intoCard && r.name === "people") { const n = $("#p-name") || $("#panel-title"); if (n) n.focus({ preventScroll: true }); }
  intoCard = false;
  if (entered && S[kindOf(r.name)].data) askAgain();       // what was never read is asked for where it is drawn (pending, parts.js)
}
window.addEventListener("hashchange", () => {
  if (S.locked) return;
  const to = location.hash;
  // Back closes the open question, and nothing of it is done (the question about what is typed has its own rule in the kit)
  if (to !== drawnAt && !kitUnsavedAsking()) kitConfirmCancel();
  if (to === drawnAt || (!typingDirty() && !saveNow)) { arrive(); return; }
  if (kitUnsavedAsking()) return;                  // Back, held by the kit: its question decides
  // An address typed by hand, or Back while a save runs: what stands there is put over it, with its address, and the way out is taken
  // once it may be, as a step back onto it: so the next Back goes one further, not round again.
  let over = true;
  try { history.pushState(null, "", drawnAt || "#/people"); } catch (e) { over = false; }
  leaveThen(() => { if (location.hash === to) arrive(); if (over) history.back(); else if (location.hash !== to) location.hash = to; });
});

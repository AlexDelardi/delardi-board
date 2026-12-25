/* Delardi Access — redraw.js  (the pattern of tasks/src/redraw.js)
   renderAll() draws the header and the screen again from the state; the open card (#one on People) is left alone by it, a passcode
   may be on show there: renderPanel() (card.js) draws it. Neither takes anything from the person: the box in use keeps the focus,
   the caret and the marked text, the keyboard keeps its place on a button or a row, and the page stays scrolled where it was. A new
   screen starts at its top. Both wait while a word is being put together in a box and while a list of choices is open. */
// what tells one of several alike apart, when it has no id
const PLACE_KEYS = ["data-group", "data-id", "data-right", "data-kit-key"];
let drawing = false;               // something is being drawn: what the browser says about focus is not the person's doing
let drawnScreen = "";              // the screen that stands there now
let placeWanted = null;            // a place that was not there in the last drawing (switched off while a save runs)
function placeName(n, root) {
  const parts = [];
  for (; n && n !== root; n = n.parentElement) {
    if (n.id) { parts.unshift("#" + CSS.escape(n.id)); break; }
    const like = [...n.parentElement.children].filter((x) => x.localName === n.localName);
    const own = n.localName + PLACE_KEYS.filter((k) => n.hasAttribute(k)).map((k) => "[" + k + '="' + CSS.escape(n.getAttribute(k)) + '"]').join("");
    parts.unshift(like.filter((x) => x.matches(own)).length === 1 ? own : n.localName + ":nth-of-type(" + (like.indexOf(n) + 1) + ")");
  }
  return parts.join(" > ");
}
// What has the focus in this part of the page → its name, its caret; null when nothing there has it.
function focusTake(root) {
  const a = document.activeElement;
  if (!root || !a || a === root || !root.contains(a)) return null;
  const p = { sel: placeName(a, root), from: null, to: null };
  try { p.from = a.selectionStart; p.to = a.selectionEnd; } catch (e) { /* a box with no caret */ }
  // an iPad puts its keyboard away when the box in use goes: a box of no size holds it for the moment
  if (kitUnsavedEditable(a)) { p.hold = el("input", { class: "place-hold", tabindex: "-1", "aria-hidden": "true" }); document.body.appendChild(p.hold); p.hold.focus({ preventScroll: true }); }
  return p;
}
function focusGive(root, p) {
  let n = null;
  try { n = p.sel ? root.querySelector(p.sel) : null; } catch (e) { /* nothing to go back to */ }
  if (!n || n.matches(":disabled")) return false;
  n.focus({ preventScroll: true });
  if (p.from !== null && p.from !== undefined) { try { n.setSelectionRange(p.from, p.to); } catch (e) { /* no caret */ } }
  return true;
}
// The box that goes is not left by the person: nobody hears of it. (Taking it away changes no value.)
["blur", "focusout", "change"].forEach((ev) => window.addEventListener(ev, (e) => { if (drawing && e.target !== window) e.stopImmediatePropagation(); }, true));
["pointerdown", "focusin", "wheel", "touchstart"].forEach((ev) => window.addEventListener(ev, () => { if (!drawing) placeWanted = null; }, { capture: true, passive: true }));

/* What the drawing waits for: the word being put together, the list that is open (from the press that opens it until something is
   chosen or the person does anything else; at the longest a quarter of a minute). */
let holds = null, holdTimer = null, later = false;
function holdOn(what) { holds = what; clearTimeout(holdTimer); if (what !== "word") holdTimer = setTimeout(holdOff, 15000); }
function holdOff() {
  if (!holds) return;
  holds = null; clearTimeout(holdTimer);
  setTimeout(() => { if (!holds && later) { later = false; renderAll(); } }, 0);          // after what the event itself does
}
window.addEventListener("compositionstart", () => holdOn("word"), true);
window.addEventListener("compositionend", holdOff, true);
["pointerdown", "pointermove", "keydown", "pointercancel", "wheel", "change", "focusout"].forEach((ev) => window.addEventListener(ev, (e) => {
  const list = e.target.localName === "select" && !!e.target.closest("#app");
  if (ev === "pointerdown" && list && holds !== "list") holdOn("list");
  else if (holds === "list" && (ev === "focusout" ? list : ev !== "pointermove" || !list)) holdOff();
}, { capture: true, passive: true }));

// Everything around the kept element is changed, the element itself never leaves the page: was → now, at the same place.
function swapAround(keep, slot, was, now) {
  for (let a = keep, b = slot; a !== was; a = a.parentNode, b = b.parentNode) {
    const box = a.parentNode, kids = [...b.parentNode.childNodes], at = kids.indexOf(b);
    for (const n of [...box.childNodes]) if (n !== a) n.remove();
    kids.slice(0, at).forEach((n) => box.insertBefore(n, a));
    kids.slice(at + 1).forEach((n) => box.appendChild(n));
  }
}
function renderAll() {
  const app = $("#app"), screen = route().name;
  document.documentElement.lang = LANG;
  document.title = "Delardi " + toolName(true);
  if (S.locked) { holds = null; later = false; return; }                            // nothing behind the gate
  if (holds && drawnScreen === screen) { later = true; return; }
  const same = drawnScreen === screen, was = placeWanted && placeWanted.screen === screen ? placeWanted : null, a = document.activeElement;
  const x = window.scrollX, y = same ? (was && was.y > window.scrollY ? was.y : window.scrollY) : 0;
  drawing = true;
  const one = same && screen === "people" ? $("#one") : null;
  const place = one && one.contains(a) ? null : focusTake(app) || (was && (!a || a === document.body) ? { sel: was.sel, from: was.from, to: was.to } : null);
  try {
    if (!kitDlgOpen() && !ownCodeOpen()) { app.setAttribute("aria-hidden", "false"); app.inert = false; }   // an open kit dialog, or one's own new passcode, keeps the page inert
    const top = renderHeader(), old = app.querySelector(".kit-top");
    if (old) old.replaceWith(top); else app.append(top, el("main", { id: "main" }));
    const main = $("#main"), sec = ROUTES[screen](), kept = one && sec.querySelector("#one"), oldSec = main.querySelector(".screen");
    if (kept) swapAround(one, kept, oldSec, sec); else main.replaceChildren(sec);
    drawnScreen = screen;
    if (screen === "people" && !kept) renderPanel();
    const there = !place || focusGive(app, place);
    if (window.scrollY !== y || window.scrollX !== x) window.scrollTo({ left: x, top: y, behavior: "instant" });
    // not there, or the page still too short: tried again at the next drawing, until the person goes somewhere else
    placeWanted = !there || window.scrollY < y - 1 ? { screen, sel: there ? null : place.sel, from: place && place.from, to: place && place.to, y } : null;
  } finally {
    if (place && place.hold) place.hold.remove();
    drawing = false;
  }
  rowSight();          // people.js
}

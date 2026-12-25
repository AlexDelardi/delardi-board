/* Delardi Task tracker — redraw.js
   renderAll() draws the header and the list again from the state, renderPanel() (task.js) the open task beside or over it, which
   renderAll() leaves alone. Neither takes anything from the person:
   the box in use keeps the focus, the caret and the marked text, the keyboard keeps its place on a button or a row, and the page
   stays scrolled where it was. A new screen starts at its top. Both wait while a word is being put together in a box (a Russian or
   Android keyboard, the suggestions of a phone), while a list of choices is open and while a card is dragged: all would be lost
   with the element they stand on. An answer that changes the open task waits with them (calm): what its boxes hold and what they show
   are changed together or not at all, or the next letter would be written over what has just come in. */
// what tells one of several alike apart, when it has no id
const PLACE_KEYS = ["data-group", "data-scope", "data-v", "data-ribbon", "data-kit-key"];
let drawing = false;               // something is being drawn: what the browser says about focus is not the person's doing
let drawnScreen = "";              // the screen that stands there now
let drawnDay = "";                 // and the day its groups were made for
let placeWanted = null;            // a place that was not there in the last drawing (still loading, or switched off while a save runs)
// A row is known by its task, wherever the list has put it by then; everything else by its way down from there.
function placeName(n, root) {
  const parts = [];
  for (; n && n !== root; n = n.parentElement) {
    if (n.id) { parts.unshift("#" + CSS.escape(n.id)); break; }
    if (n.localName === "li" && n.hasAttribute("data-id")) { parts.unshift('li[data-id="' + CSS.escape(n.getAttribute("data-id")) + '"]'); break; }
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
// The box that goes is not left by the person: nobody hears of it. (Taking the page away changes no value.)
["blur", "focusout", "change"].forEach((ev) => window.addEventListener(ev, (e) => { if (drawing && e.target !== window) e.stopImmediatePropagation(); }, true));
["pointerdown", "focusin", "wheel", "touchstart"].forEach((ev) => window.addEventListener(ev, () => { if (!drawing) placeWanted = null; }, { capture: true, passive: true }));

/* What the drawing waits for: the word being put together, the card on its way, the list that is open (from the press that opens
   it until something is chosen or the person does anything else; at the longest a quarter of a minute). */
let holds = null, holdAt = null, holdTimer = null, later = { page: false, task: false }, calmed = [];
function holdOn(what, at) { holds = what; holdAt = at; clearTimeout(holdTimer); if (what !== "word") holdTimer = setTimeout(holdOff, 15000); }
function holdOff() {
  if (!holds) return;
  holds = null; clearTimeout(holdTimer);
  setTimeout(() => { if (holds) return; const l = later, go = calmed; later = { page: false, task: false }; calmed = []; if (l.page) renderAll(); if (l.task) renderPanel(); go.forEach((f) => f()); }, 0);          // after what the event itself does
}
// for an answer: wait until no word and no list is open in the open task any more
const calm = () => (holds && $("#task-panel") && $("#task-panel").contains(holdAt) ? new Promise((go) => calmed.push(go)) : null);
window.addEventListener("compositionstart", (e) => holdOn("word", e.target), true);
window.addEventListener("compositionend", holdOff, true);
window.addEventListener("dragstart", (e) => holdOn("card", e.target), true);
["dragend", "drop"].forEach((ev) => window.addEventListener(ev, () => { if (holds === "card") holdOff(); }, true));
["pointerdown", "pointermove", "keydown", "pointercancel", "wheel", "change", "focusout"].forEach((ev) => window.addEventListener(ev, (e) => {
  const list = e.target.localName === "select";
  if (ev === "pointerdown" && list && holds !== "list") holdOn("list", e.target);
  else if (holds === "list" && (ev === "focusout" ? list : ev !== "pointermove" || !list)) holdOff();        // the press itself takes the focus from another box
}, { capture: true, passive: true }));

function renderAll() {
  const app = $("#app"), screen = route().name;
  document.documentElement.lang = LANG;
  document.title = "Delardi " + toolName(true);
  if (S.locked) { holds = null; later = { page: false, task: false }; return; }        // nothing behind the gate
  if (holds && drawnScreen === screen) { later.page = true; return; }
  const turned = !!drawnDay && drawnDay !== todayStr(), same = drawnScreen === screen, was = placeWanted && placeWanted.screen === screen ? placeWanted : null;
  const x = window.scrollX, y = same ? (was && was.y > window.scrollY ? was.y : window.scrollY) : 0;
  drawing = true;
  const a = document.activeElement, task = $("#task-panel");
  const place = task && task.contains(a) ? null : focusTake(app) || (was && (!a || a === document.body) ? { sel: was.sel, from: was.from, to: was.to } : null);
  try {
    if (!kitDlgOpen()) { app.setAttribute("aria-hidden", "false"); app.inert = false; }   // an open kit dialog keeps the page inert
    const top = renderHeader(), old = app.querySelector(".kit-top");
    if (old) old.replaceWith(top); else app.append(top, el("main", { id: "main", class: "layout" }, el("div", { id: "list" })));
    const list = $("#list");
    list.innerHTML = "";
    ROUTES[screen](list);
    const there = !place || focusGive(app, place);
    if (window.scrollY !== y || window.scrollX !== x) window.scrollTo({ left: x, top: y, behavior: "instant" });
    // not there, or the page still too short: tried again at the next drawing, until the person goes somewhere else
    placeWanted = !there || window.scrollY < y - 1 ? { screen, sel: there ? null : place.sel, from: place && place.from, to: place && place.to, y } : null;
  } finally {
    if (place && place.hold) place.hold.remove();
    drawnScreen = screen; drawnDay = todayStr();
    drawing = false;
  }
  if (turned) renderPanel();       // another day in Tashkent: the Due of the open task follows it as the lists do
}

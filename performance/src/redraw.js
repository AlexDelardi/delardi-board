/* Delardi Performance — redraw.js
   renderAll() draws the page again from the state. It takes nothing from the person: the box in use keeps the focus, the
   caret and the marked text, the keyboard keeps its place on a button or a list, and the page stays scrolled where it was.
   A new screen starts at its top. An answer that arrives late draws again only the screen it is about (redrawFor), and it
   waits while a word is being put together in a box (a Russian or Android keyboard, the suggestions of a phone) and while a
   list of choices is open: both would be lost with the box they stand on. */
// what tells one of several alike apart, when it has no id: its key, its person, its row
const PLACE_KEYS = ["data-part", "data-key", "data-seller", "data-id", "data-row", "data-line", "data-month", "data-brand", "data-cur", "data-mode", "data-person", "data-kind"];
let drawing = false;               // the page is being drawn: what the browser says about focus is not the person's doing
let drawnScreen = "";              // the screen that stands there now
let drawnAt = "";                  // and the period on it
let placeWanted = null;            // a place that was not there in the last drawing (still loading, or switched off while a save runs)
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
function placeTake(app) {
  const a = document.activeElement, was = placeWanted && placeWanted.screen === S.screen ? placeWanted : null;
  const p = { screen: S.screen, same: drawnScreen === S.screen, x: window.scrollX, y: was && was.y > window.scrollY ? was.y : window.scrollY, sel: null, from: null, to: null };
  if (a && a !== app && app.contains(a)) {
    p.sel = placeName(a, app);
    try { p.from = a.selectionStart; p.to = a.selectionEnd; } catch (e) { /* a box with no caret */ }
    // an iPad puts its keyboard away when the box in use goes: a box of no size holds it for the moment
    if (kitUnsavedEditable(a)) { p.hold = el("input", { class: "place-hold", tabindex: "-1", "aria-hidden": "true" }); document.body.appendChild(p.hold); p.hold.focus({ preventScroll: true }); }
  } else if (was && (!a || a === document.body)) { p.sel = was.sel; p.from = was.from; p.to = was.to; }
  return p;
}
function placeGive(app, p) {
  let n = null;
  try { n = p.sel ? app.querySelector(p.sel) : null; } catch (e) { /* nothing to go back to */ }
  // an arrow that has come to its end leaves the focus on the list beside it
  if (n && n.disabled && n.closest(".month-picker")) n = n.closest(".month-picker").querySelector("select");
  const there = !!n && !n.matches(":disabled");
  if (there) {
    n.focus({ preventScroll: true });
    if (p.from !== null && p.from !== undefined) { try { n.setSelectionRange(p.from, p.to); } catch (e) { /* no caret */ } }
  }
  const y = p.same ? p.y : 0;
  if (window.scrollY !== y || window.scrollX !== p.x) window.scrollTo({ left: p.x, top: y, behavior: "instant" });
  // not there, or the page still too short: tried again at the next drawing, until the person goes somewhere else
  placeWanted = (p.sel && !there) || window.scrollY < y - 1 ? { screen: p.screen, sel: there ? null : p.sel, from: p.from, to: p.to, y } : null;
}
// The box that goes is not left by the person: nobody hears of it. (Taking the page away changes no value.)
["blur", "focusout", "change"].forEach((ev) => window.addEventListener(ev, (e) => { if (drawing && e.target !== window) e.stopImmediatePropagation(); }, true));
["pointerdown", "focusin", "wheel", "touchstart"].forEach((ev) => window.addEventListener(ev, () => { if (!drawing) placeWanted = null; }, { capture: true, passive: true }));

/* What the page waits for, on the screen that stands there: the word being put together, the list that is open (from the press
   that opens it until something is chosen or the person does anything else; at the longest a quarter of a minute). */
let holds = null, holdTimer = null, drawLater = false;
function holdOn(what) { holds = what; clearTimeout(holdTimer); if (what === "list") holdTimer = setTimeout(holdOff, 15000); }
function holdOff() {
  if (!holds) return;
  holds = null; clearTimeout(holdTimer);
  setTimeout(() => { if (drawLater && !holds) renderAll(); }, 0);          // after what the event itself does
}
window.addEventListener("compositionstart", () => holdOn("word"), true);
window.addEventListener("compositionend", holdOff, true);
["pointerdown", "pointermove", "keydown", "pointercancel", "wheel", "change", "focusout"].forEach((ev) => window.addEventListener(ev, (e) => {
  const list = e.target.localName === "select";
  if (ev === "pointerdown" && list && holds !== "list") holdOn("list");
  else if (holds === "list" && (ev === "focusout" ? list : ev !== "pointermove" || !list)) holdOff();        // the press itself takes the focus from another box
}, { capture: true, passive: true }));

function renderAll() {
  const app = $("#app");
  document.documentElement.lang = LANG;
  document.title = "Delardi " + toolName(true);
  if (S.locked) { holds = null; drawLater = false; return; }        // nothing behind the gate
  if (holds && S.ready && drawnScreen === S.screen) { drawLater = true; return; }
  holds = null; drawLater = false;
  // the undo bar is about what was on this screen: it goes with it
  const at = S.ready ? addressNow() : "";
  if (at !== drawnAt) { drawnAt = at; kitUndoClear(); }
  const place = (drawing = true, placeTake(app));
  try {
    app.innerHTML = "";
    if (!kitDlgOpen()) { app.setAttribute("aria-hidden", "false"); app.inert = false; }   // an open kit dialog keeps the page inert
    const main = el("main", { id: "main" });
    app.append(renderHeader(), main);
    if (S.ready) ROUTES[S.screen](main); else renderStart(main);
    const top = main.querySelector(".page-name"), mark = top && S.ready && seasonMark(S.screen);
    if (mark) top.append(mark);
    chartsDraw();                                  // now that they stand on the page and have a width (charts.js)
    placeGive(app, place);
  } finally {
    if (place.hold) place.hold.remove();
    drawnScreen = S.screen;
    drawing = false;
  }
}
// Something arrived that these screens show: they are drawn again, any other stays as it is.
function redrawFor(screens) { if (screens.includes(S.screen)) renderAll(); }

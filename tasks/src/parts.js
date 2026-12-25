/* Delardi Task tracker — parts.js
   What every screen is built of, on the kit's classes (ui/kit.css) and css/base.css: the head of a screen, a frame, a heading of a
   grouped list, a row of a list, a tag, facts, a crumb, and the lines for nothing there, on its way and not loaded. A screen is a
   frame (.screen.frame), so these stand inside one. Nothing here knows a screen or a task. */

/* pageHead({ title, meta, tools }): the head of a screen: its title with what is said beside it, and at the right (under them where
   the frame is narrow) what chooses or adds. The heading takes the focus by script only, when nothing better is left for it. */
function pageHead(o) {
  const tools = [].concat(o.tools || []).filter(Boolean), mark = typeof seasonMarkEl === "function" ? seasonMarkEl("flake") : null;
  return el("div", { class: "page-head" },
    el("div", { class: "page-name" }, el("h1", { class: "title", tabindex: "-1", text: o.title }), mark, o.meta),
    tools.length ? el("div", { class: "page-tools" }, tools) : null);
}
// A frame with its title and, at the right, words or a node. As in performance/src/parts.js. level: of the heading (2)
function frame(title, aside, kids, o) {
  const x = o || {};
  return el("section", { class: "frame" + (x.cls ? " " + x.cls : ""), id: x.id || null },
    title ? el("div", { class: "phead" }, typeof title === "string" ? el("h" + (x.level || 2), { class: "h2", text: title }) : title, typeof aside === "string" ? el("span", { class: "aside", text: aside }) : aside) : null,
    kids);
}
// The heading of a group in a list, with how many it holds. late: the small navy square (Overdue)
const groupHead = (label, n, o) => el("h2", { class: "group-head" + (o && o.late ? " late" : ""), "data-group": (o && o.key) || null }, label, el("span", { class: "count", text: String(n) }));
/* A row of a list: one target that opens it, and beside it what can be done from the list.
     id, cls: the <li>'s; open: what a press does; label: its name for a screen reader; current: it is the one that is open
     title; meta: tags and small words under it; end: at the right, a date; before, after: nodes beside the target (a tick, a button) */
function listRow(o) {
  return el("li", { class: "task" + (o.cls ? " " + o.cls : "") + (o.current ? " is-open" : ""), "data-id": o.id }, o.before,
    el("button", { type: "button", class: "task-open", "aria-label": o.label, "aria-current": o.current ? "true" : null, onclick: o.open },
      el("span", { class: "task-title", text: o.title }), el("span", { class: "task-meta" }, o.meta), o.end ? el("span", { class: "task-end" }, o.end) : null), o.after);
}
// The row of the open task is marked, also when the list itself is not drawn again. id: null for none
function markRow(list, id) {
  for (const li of list.querySelectorAll(".task")) {
    const on = !!id && li.getAttribute("data-id") === id, b = li.querySelector(".task-open");
    li.classList.toggle("is-open", on);
    if (on) b.setAttribute("aria-current", "true"); else b.removeAttribute("aria-current");
  }
}
// A tag in a word or two. kind: act (navy), info (tinted), done (slate), line, alert (errors and voids only)
const chip = (text, kind, cls) => el("span", { class: "tag" + (kind ? " " + kind : "") + (cls ? " " + cls : ""), text });
// Facts with their names: four beside each other from 1101 px, two below. fact(label, value or node, bold)
const facts = (list, id) => el("dl", { class: "facts", id: id || null }, list.filter(Boolean));
const fact = (label, value, bold) => el("div", { class: "fact" }, el("dt", { class: "lbl", text: label }), el("dd", { class: bold ? "strong" : null }, value));
// Where a thing stands: "Shop floor / CRM"
const crumb = (parts) => el("p", { class: "crumb", text: parts.filter(Boolean).join(" / ") });
// A search box with its magnifier, before what is typed; a press on it is a press on the box (css/base.css)
const findBox = (input) => el("span", { class: "find" }, el("span", { "aria-hidden": "true", html: '<svg viewBox="0 0 20 20" width="20" height="20"><circle cx="8.5" cy="8.5" r="5.5"/><path d="M12.5 12.5 17 17"/></svg>' }), input);
// Nothing there: a line, a sentence, one thing to do. button: { label, run, id }
const emptyBox = (id, title, text, button) => el("div", { class: "empty", id }, el("p", { class: "h2", text: title }), text ? el("p", { text }) : null,
  button ? el("button", { type: "button", class: "btn", id: button.id || null, onclick: button.run, text: button.label }) : null);
// What was not loaded, with Try again where that helps; and the line while it loads.
const errorBox = (id, text, again) => el("div", { class: "err-box", role: "alert", id }, el("p", { text }), again ? el("button", { type: "button", class: "btn", onclick: again, text: tr("Try again") }) : null);
const loadingBox = (id, text) => el("p", { class: "loading", role: "status", "aria-busy": "true", id, text });

/* On paper a box shows only what fits into it: its text is printed whole in its place (css/print.css). */
let paperTwins = [];
window.addEventListener("beforeprint", () => {
  paperTwins = [...document.querySelectorAll("main :is(textarea, input[type=text], input[type=date], select)")].filter((n) => !n.closest(".add-row, .filters")).map((n) => {
    const text = n.localName === "select" ? (n.selectedOptions[0] || {}).textContent : n.type === "date" ? (n.value ? fmtDate(n.value + "T12:00:00Z") : "") : n.value;
    const twin = el("div", { class: "on-paper", text: text || "–" });
    n.after(twin);
    return twin;
  });
});
window.addEventListener("afterprint", () => { paperTwins.forEach((n) => n.remove()); paperTwins = []; });

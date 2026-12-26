/* Delardi Performance — parts.js
   What every screen is built of, on the kit's classes (ui/kit.css) and css/base.css: the top of a screen with its period,
   the headline cards, a frame, facts, a tag, a block closed until asked for, an empty place, a table that folds, a box
   over the page. Nothing here knows a screen. */
Object.assign(RU, {
  "in so'm": "в сумах", "in US dollars, {r} so'm each": "в долларах США, по {r} сум",
  "so far, 1 to {d}": "месяц идёт, 1–{d}", "so far, {d}": "месяц идёт, {d}", "the whole month": "весь месяц", "not begun yet": "ещё не начался",
  "Rounded, so sums can differ by {n}.": "Суммы округлены, поэтому итог может отличаться на {n}.",
  "so far, January to {m}": "год идёт, с января по {m}", "so far, January": "год идёт, январь", "the whole year": "весь год",
});

/* ------------------------------------------------------ the top of a screen
   pageTop({ title, id, meta, tools }): the title with a line about its period, and at the right (under them on a phone) what
   chooses the period. meta: words or nodes, empty ones left out, a dot between them. tools: nodes. */
function pageTop(o) {
  const meta = [].concat(o.meta || []).filter(Boolean), tools = [].concat(o.tools || []).filter(Boolean);
  return el("div", { class: "page-top" },
    el("div", { class: "page-name" }, el("h1", { class: "title", id: o.id || null, text: o.title }),
      meta.length ? el("p", { class: "meta" }, meta.map((m, i) => [i ? " · " : null, typeof m === "string" ? el("span", { text: m }) : m])) : null),
    tools.length ? el("div", { class: "page-tools" }, tools) : null);
}
// "so far, 1 to 17 Oct", "the whole month"; for a year (a number) "so far, January to October", "the whole year".
function periodWords(p) {
  if (typeof p === "number") {
    const st = yearState(p), m = Number(thisMonth().slice(5, 7)) - 1;
    if (st !== "running") return tr(st === "over" ? "the whole year" : "not begun yet");
    return m ? tr("so far, January to {m}", { m: LANG === "ru" ? MONTHS_LONG.ru[m].toLowerCase() : MONTHS_LONG.en[m] }) : tr("so far, January");
  }
  const st = monthState(p), t = tashkentDay(new Date().toISOString());
  if (st !== "running") return tr(st === "over" ? "the whole month" : "not begun yet");
  return tr(t.d > 1 ? "so far, 1 to {d}" : "so far, {d}", { d: t.d + " " + MONTHS[LANG][t.m - 1] });
}
const unitWords = () => (CUR === "usd" ? tr("in US dollars, {r} so'm each", { r: fmtUZS(USD_RATE) }) : tr("in so'm"));

/* ------------------------------------------------------------ the pieces */
// Each amount in dollars is rounded by itself, so what is added up on the screen can miss the total beside it. The line that says
// so stands only where it happens. sums: [[parts], total] in so'm, as they stand there; a part that is not known leaves its sum out.
function roundedNote(sums) {
  if (CUR !== "usd") return null;
  const off = Math.max(0, ...sums.filter(([parts, total]) => parts.concat(total).every((v) => num(v) !== null)).map(([parts, total]) => Math.abs(parts.reduce((a, v) => a + inCur(v), 0) - inCur(total))));
  return off ? el("p", { class: "note rounded", text: tr("Rounded, so sums can differ by {n}.", { n: off }) }) : null;
}
// A line of words whose figures do not break, and keep their currency: "plan 1 300 000 000 so'm" goes over to the next line before the 1.
const figures = (text) => String(text).split(/([+−]?\$?\d[\d \u00a0]*\d(?:[ \u00a0](?:so'm|сум)(?![a-zа-яё]))?)/).map((t, i) => (t === "" ? null : i % 2 ? el("span", { class: "nb", text: t }) : t));
// The headline cards, side by side from 721 px. headCard: its label, the figure, a small line or several (words or nodes);
// o.part draws a bar of that share (0 to 1) under them, o.wide on the first gives it more room. The figure stands on one line: its
// width in the letters' own size (--w; a digit is half as wide as the letters are high) makes it smaller where the card is narrow.
const figureWide = (text) => (/\d/.test(text) ? "--w:" + (text.replace(/[^\d+−$×%]/g, "").length * .52 + (text.match(/[ \u00a0]/g) || []).length * .25 + (/[ \u00a0](so'm|сум)$/.test(text) ? 2.1 : 0)).toFixed(2) : null);
const headCards = (cards) => el("div", { class: "heads" + (cards[0].classList.contains("wide") ? " wide-first" : "") }, cards);
const headCard = (id, label, big, lines, o) => el("div", { class: "head-card" + (o && o.wide ? " wide" : ""), id }, el("span", { class: "lbl", text: tr(label) }), el("strong", { class: "keynum", style: figureWide(big) }, figures(big)),
  el("div", { class: "head-lines" }, [].concat(lines || []).filter(Boolean).map((t) => (typeof t === "string" ? el("span", { class: "small" }, figures(t)) : t))),
  o && o.part !== undefined && o.part !== null ? meter(o.part) : null);
// A bar filled to a share. label: its words for a screen reader; without them it repeats what stands beside it and is left out.
const meter = (part, label, id) => { const f = Math.max(0, Math.min(1, num(part) || 0)) * 100;
  return el("div", Object.assign({ class: "meter", id: id || null }, label ? { role: "progressbar", "aria-valuemin": "0", "aria-valuemax": "100", "aria-valuenow": String(Math.floor(f)), "aria-label": label } : { "aria-hidden": "true" }),
    el("div", { class: "meter-fill", style: "width:" + f.toFixed(1) + "%" })); };
// A frame with its title and, at the right, words or a node. id: its own; cls: more classes.
function frame(title, aside, kids, cls, id) {
  return el("section", { class: "frame" + (cls ? " " + cls : ""), id: id || null },
    title ? el("div", { class: "phead" }, typeof title === "string" ? el("h2", { class: "h2", text: title }) : title, typeof aside === "string" ? (aside ? el("span", { class: "aside", text: aside }) : null) : aside) : null,
    kids);
}
// Two frames beside each other from 1024 px, under each other below. wide: the first one gets more room.
const pair = (a, b, wide) => el("div", { class: "pair" + (wide ? " wide-first" : "") }, a, b);
// Figures with their names, side by side as the room allows. fact(label, value, small)
const facts = (list, id) => el("div", { class: "facts", id: id || null }, list);
const fact = (label, value, small) => el("div", { class: "fact" }, el("span", { class: "lbl", text: tr(label) }), el("span", { class: "num" }, figures(value)), small ? el("span", { class: "small" }, figures(small)) : null);
// A tag in a word or two. kind: act (navy), info (tinted), done (slate), line, alert
const chip = (text, kind) => el("span", { class: "tag" + (kind ? " " + kind : ""), text });
// A block closed until asked for. It stays as the person left it when the page is drawn again.
const foldsOpen = new Set();
function folded(id, title, kids, open) {
  if (open && !foldsOpen.has("-" + id)) foldsOpen.add(id);
  const d = el("details", { class: "fold", id, open: foldsOpen.has(id) ? true : null }, el("summary", {}, title), kids);
  d.addEventListener("toggle", () => { if (d.open) { foldsOpen.add(id); foldsOpen.delete("-" + id); } else { foldsOpen.delete(id); foldsOpen.add("-" + id); } });
  return d;
}
// On paper everything is open; afterwards each block is as it was.
let foldsPrinted = [];
window.addEventListener("beforeprint", () => { foldsPrinted = [...document.querySelectorAll("details.fold:not([open])")]; foldsPrinted.forEach((d) => { d.open = true; }); });
window.addEventListener("afterprint", () => { foldsPrinted.forEach((d) => { d.open = false; }); foldsPrinted = []; });
// Nothing there yet: a line, a sentence that says why, one thing to do. button: { label, run, id }
const emptyBox = (title, text, button, id) => el("div", { class: "empty", id: id || null }, el("p", { class: "h2", text: title }), text ? el("p", { text }) : null,
  button ? el("button", { type: "button", class: "btn", id: button.id || null, onclick: button.run, text: button.label }) : null);
// What could not be loaded, with Try again; and the line while it loads.
const errorBox = (id, text, again, moreId) => el("div", { class: "notice err-box", role: "alert", id }, el("p", { text }), el("button", { type: "button", class: "btn", id: moreId || null, onclick: again, text: tr("Try again") }));
const loadingBox = (id, text) => el("p", { class: "loading", role: "status", "aria-busy": "true", id, text });

/* ------------------------------------------------------- a table that folds
   kitTable({ cls, fold, more, level, paper, id, caption, cols, rows, foot }): a table of the kit that turns into a block per row where its
   frame is `fold` px wide or narrower inside (ui/fold.js; more: extra rules for that state). Draw it in a frame.
   level: in a block the figures side by side stand on one line, whether their names take one line or two.
   paper: it fits a sheet of A4 upright as a table (css/print.css), so what is said of the blocks is for a screen only.
   cols: [{ label, r, cls, sr, head }]: r a figure (right), sr a heading only read out, head the label as the head writes it. rows and foot: { cells, attrs } or a plain
   list of cells; the first cell is the row's name. A cell: words, a node, a list of them, or { text, kids, cls, title }; empty ("" or
   null) it is left out of a block. */
const foldKnown = {};
function kitTable(o) {
  const more = (o.level ? ".tbl." + o.cls + " tr { align-items: end; }\n" : "") + (o.more || ""), mark = o.fold + more;
  if (o.fold && foldKnown[o.cls] !== mark) { foldKnown[o.cls] = mark; kitFold(o.cls, o.fold, more); if (o.paper) document.getElementById("kit-fold-" + o.cls).media = "screen"; }
  const cell = (c, i) => {
    const plain = c !== null && typeof c === "object" && !(c instanceof Node) && !Array.isArray(c), x = plain ? c : { kids: c }, col = o.cols[i];
    const cls = [col.r ? "r" : "", col.cls || "", x.cls || ""].filter(Boolean).join(" ") || null;
    const kids = x.text !== undefined ? [x.text === "" || x.text === null ? null : String(x.text)] : x.kids;
    return i ? el("td", { class: cls, "data-label": col.label, title: x.title || null }, kids) : el("th", { scope: "row", class: cls, title: x.title || null }, kids);
  };
  const row = (r) => { const cells = Array.isArray(r) ? r : r.cells; return el("tr", (!Array.isArray(r) && r.attrs) || {}, cells.map(cell)); };
  return el("table", { class: "tbl " + o.cls + (o.paper ? " paper" : ""), id: o.id || null },
    o.caption ? el("caption", { class: "sr-only", text: o.caption }) : null,
    el("thead", {}, el("tr", {}, o.cols.map((c) => el("th", { scope: "col", class: [c.r ? "r" : "", c.cls || ""].filter(Boolean).join(" ") || null }, c.sr ? el("span", { class: "sr-only", text: c.label }) : c.head || c.label)))),
    el("tbody", {}, o.rows.map(row)), o.foot ? el("tfoot", {}, row(o.foot)) : null);
}

/* ------------------------------------------------------ a box over the page
   sheet({ id, title, body, foot, canClose }) → { host, close, leave }: centred, from the bottom to 720 px. It stands outside #app, so a
   redraw of the page leaves it open. The kit keeps the keyboard and closes it on a lock (ui/layer.js kitLayer); Escape, the
   scrim and × ask canClose first (a Promise of true / false). foot: its buttons, the main one last. */
function sheet(o) {
  const scrim = el("div", { class: "modal-scrim" }), x = el("button", { class: "btn subtle close", type: "button", id: o.id + "-close", "aria-label": tr("Close"), text: "×" });
  const box = el("section", { class: "modal", role: "dialog", "aria-modal": "true", "aria-labelledby": o.id + "-title", tabindex: "-1" },
    el("div", { class: "modal-head" }, el("h2", { class: "h2", id: o.id + "-title", text: o.title }), x),
    el("div", { class: "modal-body" }, o.body), o.foot ? el("div", { class: "modal-foot" }, o.foot) : null);
  const host = el("div", { id: o.id, class: "modal-wrap" }, scrim, box);
  document.body.appendChild(host);
  const layer = kitLayer(host, { inside: box, focus: box, scrim, canClose: o.canClose });
  x.addEventListener("click", () => layer.leave("page"));
  // Escape on a list of choices is the list's own key: it does not leave the box (the window hears it before the kit does)
  const own = (e) => { if (!host.isConnected) window.removeEventListener("keydown", own, true); else if (e.key === "Escape" && e.target.localName === "select" && box.contains(e.target)) e.stopPropagation(); };
  window.addEventListener("keydown", own, true);
  return { host, close: () => layer.close(), leave: () => layer.leave("page") };
}

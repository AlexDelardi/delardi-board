/* ===========================================================================
   What every screen is built of, on the kit's classes (ui/kit.css) and css/base.css: a frame, a strip of figures, a mark,
   a block closed until asked for, the state of a list, a table that folds, sums and dates. Nothing here knows a screen.
   ========================================================================= */

/* --------------------------------------------------------- sums and dates */
// A sum in whole so'm, its thousands apart ("1 204 600 000 so'm"): the list and the client's page. unit false: the number
// alone, under a heading that names the currency. Hidden amounts are three dots everywhere.
const SUM_UNIT = () => (LANG === "ru" ? "сум" : "so'm");
function fmtSum(n, unit) {
  if (n === null || n === undefined || n === "") return "—";
  if (S.discreet) return "•••";
  const x = Math.round(Number(n));
  return (x < 0 ? "−" : "") + String(Math.abs(x)).replace(/\B(?=(\d{3})+$)/g, "\u00a0") + (unit === false ? "" : "\u00a0" + SUM_UNIT());
}
// The short form, "1.20bn", "474.9m": Cockpit and Insights only.
function fmtShort(n) {
  if (n === null || n === undefined || n === "") return "—";
  if (S.discreet) return "•••";
  const x = Number(n), a = Math.abs(x);
  const num = (v, d) => v.toLocaleString(LOC(), { minimumFractionDigits: d, maximumFractionDigits: d });
  if (a >= 1e9) return num(x / 1e9, 2) + (LANG === "ru" ? " млрд" : "bn");
  if (a >= 1e6) return num(x / 1e6, 1) + (LANG === "ru" ? " млн" : "m");
  return fmtSum(x, false);
}
// "29 Sep 2026", «29 сен 2026»: the kit's months. Without a year: "3 Mar".
const dayText = (d, m, y) => d + " " + KIT_MONTHS[LANG][m - 1] + (y ? " " + y : "");
// Always the boutique's day and time (Tashkent, five hours ahead all year), whatever the device says. A plain day is that day.
const inTashkent = (at) => new Date(new Date(at).getTime() + 5 * 3600e3);          // read it with getUTC…
const boutiqueDay = (iso) => { const s = String(iso), d = inTashkent(s); return s.length === 10 || isNaN(d) ? s : d.toISOString().slice(0, 10); };
function fmtDate(iso) {
  if (!iso) return "—";
  const [y, m, d] = boutiqueDay(iso).split("-").map(Number);
  return y && m && d ? dayText(d, m, y) : String(iso);
}
// The same with its weekday and without the year, for what is near: "Tue 13 Oct", «вт, 13 окт».
const WEEKDAYS = { en: ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"], ru: ["вс", "пн", "вт", "ср", "чт", "пт", "сб"] };
function fmtNear(iso) {
  const d = new Date(String(iso).slice(0, 10) + "T00:00:00Z");
  return WEEKDAYS[LANG][d.getUTCDay()] + (LANG === "ru" ? ", " : " ") + dayText(d.getUTCDate(), d.getUTCMonth() + 1);
}
const fmtTime = (iso) => inTashkent(iso).toISOString().slice(11, 16);
const fmtDateTime = (iso) => (!iso ? "—" : isNaN(new Date(iso)) ? String(iso) : fmtDate(iso) + ", " + fmtTime(iso));

/* ------------------------------------------------------------- the signs */
// Drawn on 20 x 20 in the colour of the words beside them: a line, or a filled shape (fill).
const ICONS = {
  search: ["M8.5 3a5.5 5.5 0 1 0 0 11a5.5 5.5 0 1 0 0-11M12.5 12.5L17 17"],
  filters: ["M3 5h14M3 10h14M3 15h14M7 3v4M13 8v4M9 13v4"],
  call: ["M5 2.5h3l1.2 4-2 1.3a9 9 0 0 0 5 5l1.3-2 4 1.2v3c0 .8-.7 1.5-1.5 1.5C9 16.5 3.5 11 3.5 4c0-.8.7-1.5 1.5-1.5z"],
  telegram: ["M2.5 9.5 17.5 3l-2.5 14-5-4-2.5 3v-4.5L15 5.5"],
  whatsapp: ["M3.5 16.5 4.6 13A7 7 0 1 1 7 15.4z", { fill: "M7.5 7.5c0 2.5 2.5 5 5 5l.8-1.4-1.6-.8-.8.8c-1-.4-1.6-1-2-2l.8-.8-.8-1.6z" }],
  ticket: ["M5 2.5h10v15l-2-1.3-1.7 1.3-1.3-1.3-1.3 1.3L7 16.2l-2 1.3z", "M7.5 7h5M7.5 10h5"],
};
function icon(name) {
  const make = (tag) => document.createElementNS("http://www.w3.org/2000/svg", tag), svg = make("svg");
  svg.setAttribute("viewBox", "0 0 20 20"); svg.setAttribute("class", "icon"); svg.setAttribute("aria-hidden", "true");
  for (const d of ICONS[name]) { const p = make("path"); p.setAttribute("d", d.fill || d); if (d.fill) p.setAttribute("class", "full"); svg.append(p); }
  return svg;
}

/* ------------------------------------------------------------ the pieces */
// A frame with its title and, at the right, a word or a button. id: its own; cls: more classes.
function frame(title, aside, kids, cls, id) {
  return el("section", { class: "frame" + (cls ? " " + cls : ""), id: id || null }, [
    title ? el("div", { class: "phead" }, [typeof title === "string" ? el("h2", { class: "h2", text: title }) : title,
      typeof aside === "string" && aside ? el("span", { class: "aside", text: aside }) : aside || null]) : null,
    ...[].concat(kids)]);
}
// The strip of figures: cells side by side, under each other on a phone. A cell with onclick is a button.
const figures = (cells, cls, id) => el("div", { class: "scoreboard" + (cls ? " " + cls : ""), id: id || null }, cells);
function tile(o) {
  const kids = [el("div", { class: "label", text: o.label }), el("div", { class: "val", text: o.val }),
    o.sub ? el("div", { class: "sub", text: o.sub, title: o.subTitle || null }) : null];
  if (!o.onclick) return el("div", { class: "stat" }, kids);
  return el("button", { class: "stat", type: "button", "aria-pressed": o.pressed ? "true" : "false",
    title: tr(o.pressed ? "Click to clear this filter" : "Click to filter the list"), onclick: o.onclick }, kids);
}
// A mark in a few words. def: { glyph, label }, or the words alone.
function chip(def, text, cls) {
  const d = typeof def === "string" ? { label: def } : def;
  return el("span", { class: "chip" + (cls ? " " + cls : "") }, [
    d.glyph ? el("span", { class: "glyph", "aria-hidden": "true", text: d.glyph }) : null, text || tr(d.label)]);
}
// A block closed until asked for.
const folded = (title, kids, open, cls) => el("details", { class: "fold" + (cls ? " " + cls : ""), open: open ? true : null }, [el("summary", { text: title }), ...[].concat(kids)]);
// kind: "empty", "loading", "error". button: { label, run }.
function stateBox(kind, text, button) {
  return el("div", { class: { empty: "empty", loading: "loading", error: "err-box" }[kind], role: kind === "error" ? "alert" : null }, [
    el("p", { text }), button ? el("button", { class: "btn", type: "button", onclick: button.run, text: button.label }) : null]);
}
// A table of the kit that turns into a block per row where its frame is px wide or narrower inside (ui/fold.js). Draw it in
// a frame. cols: [{ label, r }] (r: a figure, at the right); rows: [{ cells, id, open, name }] or plain lists of cells, a cell
// being words or a node, the first one the row's name. open: what a press on the row does; name: its words for a screen reader.
const foldKnown = {};
function kitTable(cls, px, cols, rows, caption) {
  if (foldKnown[cls] !== px) { foldKnown[cls] = px; kitFold(cls, px); }
  const put = (c) => (c === null || c === undefined ? [] : [typeof c === "object" ? c : String(c)]);
  return el("table", { class: "tbl " + cls }, [
    caption ? el("caption", { class: "sr-only", text: caption }) : null,
    el("thead", {}, [el("tr", {}, cols.map((c) => el("th", { scope: "col", class: c.r ? "r" : null, text: c.label })))]),
    el("tbody", {}, rows.map((r) => {
      const { cells, id, open, name } = Array.isArray(r) ? { cells: r } : r;
      return el("tr", { "data-id": id || null, class: open ? "opens" : null, tabindex: open ? "0" : null, "aria-label": name || null,
        ...(open ? { onclick: open } : {}),
        onkeydown: (e) => { if (open && e.target === e.currentTarget && (e.key === "Enter" || e.key === " ")) { e.preventDefault(); open(); } } },
        cells.map((c, i) => (i ? el("td", { class: cols[i].r ? "r" : null, "data-label": cols[i].label }, put(c)) : el("th", { scope: "row" }, put(c)))));
    })),
  ]);
}

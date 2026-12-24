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
function fmtDate(iso) {
  if (!iso) return "—";
  const d = new Date(String(iso).length === 10 ? iso + "T00:00:00Z" : iso);
  return isNaN(d) ? String(iso) : dayText(d.getUTCDate(), d.getUTCMonth() + 1, d.getUTCFullYear());
}
// The same with its weekday and without the year, for what is near: "Tue 13 Oct", «вт, 13 окт».
function fmtNear(iso) {
  const d = new Date(String(iso).slice(0, 10) + "T00:00:00Z");
  return d.toLocaleDateString(LOC(), { weekday: "short", timeZone: "UTC" }) + (LANG === "ru" ? ", " : " ") + dayText(d.getUTCDate(), d.getUTCMonth() + 1);
}
function fmtDateTime(iso) {
  if (!iso) return "—";
  const d = new Date(iso);
  return isNaN(d) ? String(iso) : dayText(d.getDate(), d.getMonth() + 1, d.getFullYear()) + ", " +
    d.toLocaleTimeString(LOC(), { hour: "2-digit", minute: "2-digit" });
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
// A mark in a few words. def: { glyph, label, tone }, or the words alone.
function chip(def, text, cls) {
  const d = typeof def === "string" ? { label: def } : def;
  return el("span", { class: "chip" + (cls ? " " + cls : ""), "data-tone": d.tone || null }, [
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

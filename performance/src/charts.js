/* Delardi Performance — charts.js
   The one place where charts are drawn. Four kinds, each in a frame of its own:
     barChart    standing bars from one zero line; beside each a second, paler one (last year), or behind it the plan's column
     lineChart   up to three lines over the same points
     lyingChart  a pair of bars lying down for each named thing, both values written out
     bridgeChart from one sum to another in signed parts, each value written out
   Rules (guideline v4, "Chart"): navy is the main series, sky only the second one beside it, mist the plan behind it; the
   month or year still running is an outline; below zero goes under the zero line; zero is a thin mark, what is not there is
   nothing. The axis has round steps, its unit stands in the title. A chart is drawn at its frame's own width, again when
   that changes, with 11 px text, 200 px high on a phone; on paper by its own height, whatever the page's styles say then.
   The whole chart is one control: a finger, the mouse and the arrow keys pick the nearest mark and show its values. The same
   figures are in a table: one of the page, or "Show the values" under the chart (values: true). */
Object.assign(RU, {
  "This year": "Этот год", "Last year": "Прошлый год", "Plan": "План",
  "million so'm": "млн сум", "thousand so'm": "тыс. сум", "million $": "млн $", "thousand $": "тыс. $",
  "Show the values": "Показать значения", "{m} so far": "{m}, месяц идёт", "{y} so far": "{y}, год идёт",
  "Showing the last {n} of {all} months. Every month is in the table below.": "Показаны последние {n} из {all} месяцев. Все месяцы есть в таблице ниже.",
  "Showing {n} of {all} brands. Every brand is in the table below.": "Показаны {n} из {all} брендов. Все бренды есть в таблице ниже.",
});
function svgNode(tag, attrs, kids) {
  const n = document.createElementNS("http://www.w3.org/2000/svg", tag);
  for (const [k, v] of Object.entries(attrs || {})) if (v !== null && v !== undefined) n.setAttribute(k, v);
  (kids || []).forEach((k) => k && n.appendChild(typeof k === "string" ? document.createTextNode(k) : k));
  return n;
}
const shareOf = (list) => list.map(num).filter((v) => v !== null);
// The width of a text as drawn, to keep labels apart.
let chartPen = null;
function textWide(s) {
  if (!chartPen) chartPen = document.createElement("canvas").getContext("2d");
  chartPen.font = "11px " + getComputedStyle(document.body).fontFamily;
  return chartPen.measureText(s).width;
}
// Round steps for an axis that holds every value and zero: two to four of them. whole: no half pieces.
function axisSteps(values, whole) {
  const lo = Math.min(0, ...values), hi = Math.max(0, ...values), raw = (hi - lo) / 4 || 1, ten = Math.pow(10, Math.floor(Math.log10(raw)));
  let step = [1, 2, 2.5, 5, 10].map((k) => k * ten).find((s) => s >= raw * (1 - 1e-9));
  if (whole) step = Math.max(1, Math.ceil(step));
  const ticks = [];
  for (let k = Math.ceil(lo / step - 1e-9); k <= Math.floor(hi / step + 1e-9); k++) ticks.push(k * step);
  return { lo, hi: hi > lo ? hi : lo + step, ticks };
}
// The unit of the axis: whole sums are too long for it. → { by, words }
function axisUnit(values) {
  const top = Math.max(0, ...values.map(Math.abs)) / (CUR === "usd" ? USD_RATE : 1), rate = CUR === "usd" ? USD_RATE : 1;
  if (top >= 3e6) return { by: 1e6 * rate, words: tr(CUR === "usd" ? "million $" : "million so'm") };
  if (top >= 3e3) return { by: 1e3 * rate, words: tr(CUR === "usd" ? "thousand $" : "thousand so'm") };
  return { by: rate, words: curUnit() };
}
const unitTail = (u) => (u.words ? "\u00a0· " + u.words.replace(/ /g, "\u00a0") : "");      // "million so'm" goes over to the next line as one, the dot stays with the words before it
// "1 000", "0.5", "−250", in the page's language, for the axis and beside a lying bar
function axisText(v) {
  const x = Math.round(v * 10) / 10, [a, b] = String(Math.abs(x)).split(".");
  return (x < 0 ? "−" : "") + a.replace(/\B(?=(\d{3})+(?!\d))/g, " ") + (b ? (LANG === "ru" ? "," : ".") + b : "");
}

/* ------------------------------------------------- the frame and the control */
const chartAt = {};                // the mark last picked, by chart: a redraw shows it again
const chartOf = new WeakMap();     // the plot on the page → its chart
let chartsNew = [];                // made in this drawing of the page, not drawn yet (redraw.js calls chartsDraw)
const chartWatch = new ResizeObserver((list) => list.forEach(({ target }) => {
  if (!target.isConnected) { chartWatch.unobserve(target); return; }        // the page was drawn again without it
  const c = chartOf.get(target); if (c.wide !== target.clientWidth) requestAnimationFrame(() => { if (target.isConnected) c.draw(); });
}));
function chartsDraw() { const list = chartsNew; chartsNew = []; list.forEach((c) => { c.draw(); chartWatch.observe(c.plot); }); }
// On paper a chart is drawn for the width of a sheet, so its text keeps its size; afterwards as it was.
let chartPaper = false;
["beforeprint", "afterprint"].forEach((ev) => window.addEventListener(ev, () => { chartPaper = ev === "beforeprint"; document.querySelectorAll(".chart-plot").forEach((n) => { const c = chartOf.get(n); if (c) c.draw(); }); }));
const keyMark = (cls) => el("span", { class: "key " + cls, "aria-hidden": "true" });
const legend = (items) => el("p", { class: "legend" }, items.filter(Boolean).map(([cls, words]) => el("span", {}, keyMark(cls), words)));
/* What every kind is made of. o: { id, title, sub, legend, height, marks (how many can be picked), at (the one to begin with), lying,
   tip(i) → { name, lines: [[key class, words, value]] }, draw(plot, width, height) → place(i) → { l, r, y, mark }: where its values stand beside it, near(x, y) → i, table } */
function chartFrame(o) {
  const plot = el("div", { class: "chart-plot", id: o.id, tabindex: "0", role: "slider", "aria-label": o.title, "aria-orientation": o.lying ? "vertical" : null, "aria-valuemin": "1", "aria-valuemax": String(o.marks()) });
  if (o.height) plot.style.height = o.height() + "px";
  const c = { plot, wide: -1, place: null, at: null, note: el("p", { class: "note", hidden: true }) }, sub = o.sub ? el("p", { class: "note" }) : null;
  const tipBox = el("div", { class: "chart-tip", "aria-hidden": "true", hidden: true });
  c.draw = () => {
    const w = plot.clientWidth;
    if (!w || !o.marks()) return;                  // not in sight (a closed block): drawn when it opens
    c.wide = w;
    if (o.height) plot.style.height = o.height() + "px";
    plot.textContent = "";
    c.place = o.draw(plot, chartPaper ? Math.min(w, 680) : w, o.height ? o.height() : 0);
    plot.append(tipBox);
    plot.setAttribute("aria-valuemax", String(o.marks()));
    const said = o.note && o.note();
    c.note.textContent = said || ""; c.note.hidden = !said;
    if (sub) sub.textContent = typeof o.sub === "function" ? o.sub() : o.sub;
    say(c.at === null ? first() : c.at);
    if (c.at !== null) show(c.at);
  };
  const first = () => Math.min(o.marks() - 1, chartAt[o.id] !== undefined ? chartAt[o.id] : o.at === undefined ? o.marks() - 1 : o.at);
  const words = (i) => { const t = o.tip(i); return t.name + ": " + t.lines.map(([, w, v]) => w + " " + v).join(", "); };
  const say = (i) => { plot.setAttribute("aria-valuenow", String(i + 1)); plot.setAttribute("aria-valuetext", words(i)); };
  function show(i) {
    if (!c.place || i < 0 || i >= o.marks()) return;
    c.at = i;
    const t = o.tip(i), p = c.place(i);
    tipBox.textContent = "";
    tipBox.append(el("strong", { text: t.name }), ...t.lines.map(([cls, w, v]) => el("span", {}, cls ? keyMark(cls) : null, el("span", { class: "tip-w", text: w }), el("span", { class: "num", text: v }))));
    tipBox.hidden = false;
    const w = tipBox.offsetWidth, h = tipBox.offsetHeight;
    // beside the mark, on the side with room; never past the plot's own edges
    const side = p.r + 4 + w <= c.wide ? p.r + 4 : p.l - 4 - w >= 0 ? p.l - 4 - w : Math.max(0, Math.min(c.wide - w, (p.l + p.r - w) / 2));
    tipBox.style.left = Math.round(side) + "px";
    tipBox.style.top = Math.round(o.lying ? (p.y + 8 + h > plot.offsetHeight && p.top - h - 4 > 0 ? p.top - h - 4 : p.y + 4) : Math.max(0, Math.min(plot.offsetHeight - h, p.y - h / 2))) + "px";
    plot.querySelectorAll(".picked").forEach((n) => n.classList.remove("picked"));
    if (p.mark) p.mark.classList.add("picked");
  }
  function pick(i) { if (!o.marks()) return; chartAt[o.id] = i; say(i); show(i); }
  function hide() { c.at = null; tipBox.hidden = true; plot.querySelectorAll(".picked").forEach((n) => n.classList.remove("picked")); }
  const focused = () => document.activeElement === plot;
  const near = (e) => { const r = plot.getBoundingClientRect(); return o.near(e.clientX - r.left, e.clientY - r.top); };
  const touch = (e) => { pick(near(e)); if (!focused()) plot.focus({ preventScroll: true }); };
  // the mouse shows what is under it; a finger moving across the chart picks (moving up or down it scrolls the page, css touch-action)
  plot.addEventListener("pointermove", (e) => { if (!c.place) return; if (e.pointerType === "mouse") show(near(e)); else touch(e); });
  plot.addEventListener("click", (e) => { if (c.place) touch(e); });
  plot.addEventListener("pointerleave", (e) => { if (e.pointerType !== "mouse") return; if (focused()) show(first()); else hide(); });
  plot.addEventListener("focus", () => { if (c.at === null) show(first()); });
  plot.addEventListener("blur", hide);
  plot.addEventListener("keydown", (e) => {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    const i = c.at === null ? first() : c.at, last = o.marks() - 1;
    const to = { ArrowLeft: i - 1, ArrowUp: i - 1, ArrowRight: i + 1, ArrowDown: i + 1, Home: 0, End: last }[e.key];
    if (e.key === "Escape" && c.at !== null) { e.preventDefault(); hide(); return; }
    if (to === undefined) return;
    e.preventDefault();
    pick(Math.max(0, Math.min(last, to)));
  });
  chartOf.set(plot, c);
  chartsNew.push(c);
  return frame(el("div", {}, el("h2", { class: "h2", text: o.title }), sub), o.legend, [plot, c.note, o.table ? folded(o.id + "-values", tr("Show the values"), o.table) : null], "chart", o.id + "-frame");
}
// a tap anywhere else puts the values away (an iPad leaves the focus where it was)
document.addEventListener("pointerdown", (e) => { const a = document.activeElement; if (a && a.classList && a.classList.contains("chart-plot") && !a.contains(e.target)) a.blur(); }, { capture: true, passive: true });

/* The figures of a chart as a table that opens under it: the marks down, the series across. */
function valuesTable(o, rows, cols) {
  return kitTable({ cls: "chart-values", fold: 425, cols: [{ label: o.what || tr("Month") }].concat(cols.map(([, words]) => ({ label: words, r: true }))),
    rows: rows.map((r) => ({ attrs: { "data-key": r.key }, cells: [r.name].concat(cols.map(([k]) => (num(r[k]) === null ? "—" : o.fmt(r[k])))) })) });
}
const chartHeight = (h) => () => (isPhone() ? 200 : h || 260);
// The axis at the left with its lines, and the names of the marks under it. → what the marks need to be placed.
function chartAxis(w, h, values, o, names) {
  const ax = axisSteps(values.map((v) => v / o.by), o.whole), texts = ax.ticks.map(axisText);
  const left = Math.ceil(Math.max(0, ...texts.map(textWide))) + 10, top = 12, foot = 26, step = (w - left) / Math.max(1, names.length);
  const y = (v) => top + (h - top - foot) * (1 - (v / o.by - ax.lo) / (ax.hi - ax.lo)), x = (i) => left + step * i + step / 2;
  // names stand apart: every one, or every other one when the bars are close; the last one is always there
  const every = Math.max(step < 40 && names.length > 6 ? 2 : 1, Math.ceil((Math.max(0, ...names.map(textWide)) + 6) / step));
  const kids = ax.ticks.map((t, k) => svgNode("g", { class: "axis" + (t === 0 ? " zero" : "") }, [svgNode("line", { x1: left, x2: w, y1: Math.round(y(t * o.by)) + .5, y2: Math.round(y(t * o.by)) + .5 }), svgNode("text", { x: left - 8, y: y(t * o.by) + 4, "text-anchor": "end" }, [texts[k]])]))
    .concat(names.map((s, i) => ((names.length - 1 - i) % every ? null : svgNode("text", { class: "tick", x: x(i), y: h - 6, "text-anchor": "middle" }, [s]))));
  return { left, step, x, y, kids, top, bottom: h - foot, near: (px) => Math.max(0, Math.min(names.length - 1, Math.floor((px - left) / step))) };
}
const chartSvg = (w, h, kids) => svgNode("svg", { width: w, height: h, viewBox: "0 0 " + w + " " + h, "aria-hidden": "true" }, kids);

/* ------------------------------------------------------------ standing bars
   barChart({ id, title, sub, money, whole, rows, main, second, plan, open, most, left, height, values, what })
     sub: a line under the title: words, or (first row, last row) → words, from the rows drawn
     rows: [{ key, label, name, v, v2, plan, open, more }]: label under the bar, name in full; v the bar, v2 the paler one beside it, plan the
       column behind it (null: not there); open: still running, drawn as an outline; more: further lines [words, value] for the picked mark
     main, second, plan: the names of the series; open: the name of the outline ("October so far")
     money: sums in so'm (the axis in millions, the values in full); whole: counted things
     most: at most so many on a phone (the last ones), left(n, all) → the sentence that says so
     values: true gives the table under it, for figures no table of the page has */
function barChart(o) {
  const all = o.rows, seen = () => (isPhone() && o.most ? all.slice(-o.most) : all);
  const values = shareOf(all.flatMap((r) => [r.v, r.v2, r.plan])), unit = o.money ? axisUnit(values) : { by: 1, words: "" };
  const fmt = o.fmt || (o.money ? fmtMoney : fmtNum), say = (v) => (num(v) === null ? "—" : fmt(v)), two = !!o.second;
  let ax = null;
  return chartFrame({ id: o.id, title: o.title + unitTail(unit), sub: typeof o.sub === "function" ? () => o.sub(seen()[0], seen()[seen().length - 1]) : o.sub, height: chartHeight(o.height), marks: () => seen().length,
    legend: legend([["k-main", o.main], o.open ? ["k-open", o.open] : null, two ? ["k-second", o.second] : null, o.plan ? ["k-plan", o.plan] : null]),
    note: () => (seen().length < all.length && o.left ? o.left(seen().length, all.length) : null),
    table: o.values ? valuesTable({ what: o.what, fmt: o.money ? fmtAmt : fmt }, all, [["v", o.main]].concat(two ? [["v2", o.second]] : [], o.plan ? [["plan", o.plan]] : [])) : null,
    tip: (i) => { const r = seen()[i]; return { name: r.name, lines: [[r.open ? "k-open" : "k-main", o.main, say(r.v)]].concat(two ? [["k-second", o.second, say(r.v2)]] : [], o.plan ? [["k-plan", o.plan, say(r.plan)]] : [], (r.more || []).map(([a, b]) => ["", a, b])) }; },
    near: (px) => ax.near(px),
    draw: (plot, w, h) => {
      const rows = seen();
      ax = chartAxis(w, h, values, { by: unit.by, whole: o.whole }, rows.map((r) => r.label));
      const wide = o.plan ? ax.step * .42 : two ? ax.step * .32 : ax.step * .5, bw = Math.max(3, Math.round(Math.min(two ? 26 : 44, wide))), pw = Math.round(Math.min(80, ax.step * .74)), y0 = ax.y(0);
      // a bar from the zero line, up or down; nothing sold is a thin mark on the line
      const bar = (x, bwide, v, cls) => { const a = num(v); if (a === null) return null; const y = ax.y(a), tall = Math.max(a === 0 ? 2 : 1, Math.abs(y0 - y)), in_ = cls.includes("open") && tall > 3 ? .75 : 0;
        return svgNode("rect", { class: cls, x: x + in_, y: (a > 0 ? y : a === 0 ? y0 - 1 : y0) + in_, width: Math.max(1, bwide - 2 * in_), height: Math.max(1, tall - 2 * in_) }); };
      const marks = rows.map((r, i) => { const cx = ax.x(i), x = Math.round(two ? cx + 1 : cx - bw / 2);
        return svgNode("g", { class: "bar" + (r.open ? " open" : ""), "data-key": r.key }, [svgNode("rect", { class: "hit", x: cx - ax.step / 2, y: ax.top, width: ax.step, height: ax.bottom - ax.top }),
          num(r.plan) !== null && num(r.plan) > 0 ? bar(Math.round(cx - pw / 2), pw, r.plan, "plan") : null, two ? bar(Math.round(cx - 1 - bw), bw, r.v2, "second") : null, bar(x, bw, r.v, r.open ? "main open" : "main")]); });
      plot.append(chartSvg(w, h, ax.kids.filter((k) => k && !k.classList.contains("zero")).concat(marks, ax.kids.filter((k) => k && k.classList.contains("zero")))));
      return (i) => ({ l: ax.x(i) - ax.step / 2, r: ax.x(i) + ax.step / 2, y: ax.y(Math.max(0, num(rows[i].v) || 0)), mark: marks[i] });
    } });
}

/* ------------------------------------------------------------------- lines
   lineChart({ id, title, sub, money, whole, rows: [{ key, label, name }], series: [{ kind: "main" | "second" | "plan", name, values }], height, values, what })
   values: a number for each row, null where there is none (the line ends there). The last point of the main line has a dot; so
   has a line's only one, which is no line. */
function lineChart(o) {
  const values = shareOf(o.series.flatMap((s) => s.values)), unit = o.money ? axisUnit(values) : { by: 1, words: "" }, n = o.rows.length;
  const fmt = o.fmt || (o.money ? fmtMoney : fmtNum), at = (s, i) => num(s.values[i]), has = o.series.find((s) => s.kind === "main");
  const last = has ? has.values.reduce((a, v, i) => (num(v) === null ? a : i), n - 1) : n - 1;
  let ax = null;
  return chartFrame({ id: o.id, title: o.title + unitTail(unit), sub: o.sub, height: chartHeight(o.height), marks: () => n, at: last,
    legend: legend(o.series.map((s) => ["k-line " + s.kind, s.name])),
    table: o.values ? valuesTable({ what: o.what, fmt: o.money ? fmtAmt : fmt }, o.rows.map((r, i) => Object.assign({}, r, Object.fromEntries(o.series.map((s) => [s.kind, s.values[i]])))), o.series.map((s) => [s.kind, s.name])) : null,
    tip: (i) => ({ name: o.rows[i].name, lines: o.series.map((s) => ["k-line " + s.kind, s.name, at(s, i) === null ? "—" : fmt(at(s, i))]) }),
    near: (px) => ax.near(px),
    draw: (plot, w, h) => {
      ax = chartAxis(w, h, values, { by: unit.by, whole: o.whole }, o.rows.map((r) => r.label));
      const kids = ax.kids.filter(Boolean), dots = o.rows.map((r, i) => svgNode("g", { class: "bar", "data-key": r.key }, [svgNode("line", { class: "hair", x1: ax.x(i), x2: ax.x(i), y1: ax.top, y2: ax.bottom })]));
      for (const s of o.series.slice().sort((a) => (a.kind === "main" ? 1 : -1))) {
        const pts = s.values.map((v, i) => [i, num(v)]).filter((p) => p[1] !== null).map(([i, v]) => [i, ax.x(i), ax.y(v)]);
        if (pts.length > 1) kids.push(svgNode("polyline", { class: "line " + s.kind, points: pts.map((p) => p[1].toFixed(1) + "," + p[2].toFixed(1)).join(" ") }));
        pts.forEach((p, k) => dots[p[0]].append(svgNode("circle", { class: "dot " + s.kind + (k === pts.length - 1 && (s.kind === "main" || !k) ? " end" : ""), cx: p[1], cy: p[2], r: 4 })));
      }
      plot.append(chartSvg(w, h, kids.concat(dots)));
      return (i) => ({ l: ax.x(i) - 8, r: ax.x(i) + 8, y: Math.min(...o.series.map((s) => (at(s, i) === null ? ax.bottom : ax.y(at(s, i))))), mark: dots[i] });
    } });
}

/* ------------------------------------------------------------- lying pairs
   lyingChart({ id, title, sub, money, rows: [{ key, name, v, v2, more }], main, second, open, most, mostPhone, left })
   The names are written in full beside the bars, above them on a phone. */
function lyingChart(o) {
  const all = o.rows, seen = () => all.slice(0, isPhone() ? o.mostPhone || 6 : o.most || 14);
  const values = shareOf(all.flatMap((r) => [r.v, r.v2])), unit = o.money ? axisUnit(values) : { by: 1, words: "" }, fmt = o.fmt || (o.money ? fmtMoney : fmtNum), say = (v) => (num(v) === null ? "—" : fmt(v));
  const lo = Math.min(0, ...values), hi = Math.max(0, ...values), span = hi - lo || 1, zero = -lo / span * 100;
  const bar = (v, cls) => { const a = num(v); if (a === null) return el("span", { class: "ly-none" }); const wide = Math.abs(a) / span * 100;
    return el("span", { class: "ly-bar " + cls + (a === 0 ? " nil" : ""), style: "left:" + (a < 0 ? zero - wide : zero).toFixed(2) + "%;width:" + wide.toFixed(2) + "%" }); };
  let lines = [];
  return chartFrame({ id: o.id, lying: true, title: o.title + unitTail(unit), sub: o.sub, marks: () => seen().length, at: 0,
    legend: legend([[o.open ? "k-open" : "k-main", o.main], o.second ? ["k-second", o.second] : null]),
    note: () => (seen().length < all.length && o.left ? o.left(seen().length, all.length) : null),
    tip: (i) => { const r = seen()[i]; return { name: r.name, lines: [[o.open ? "k-open" : "k-main", o.main, say(r.v)]].concat(o.second ? [["k-second", o.second, say(r.v2)]] : [], (r.more || []).map(([a, b]) => ["", a, b])) }; },
    near: (px, py) => { const k = lines.findIndex((n) => n.offsetTop + n.offsetHeight > py); return k < 0 ? lines.length - 1 : k; },
    draw: (plot) => {
      lines = seen().map((r) => el("div", { class: "ly-row bar" + (o.open ? " open" : ""), "data-key": r.key, "aria-hidden": "true" }, el("span", { class: "ly-name", text: r.name }),
        el("span", { class: "ly-bars" + (lo < 0 ? " signed" : ""), style: "--zero:" + zero.toFixed(2) + "%" }, bar(r.v, "main"), o.second ? bar(r.v2, "second") : null),
        el("span", { class: "ly-vals num" }, el("span", { text: num(r.v) === null ? "—" : axisText(r.v / unit.by) }), o.second ? el("span", { class: "small", text: num(r.v2) === null ? "—" : axisText(r.v2 / unit.by) }) : null)));
      const wide = seen().flatMap((r) => [r.v, r.v2]).map((v) => (num(v) === null ? "—" : axisText(v / unit.by)));
      plot.style.setProperty("--vals", Math.ceil(Math.max(...wide.map(textWide)) * 13 / 11) + 2 + "px");   // the same room in every row, so the bars share one scale
      plot.append(...lines);
      return (i) => { const n = lines[i], b = n.querySelector(".ly-bars"), x = b.offsetLeft + b.offsetWidth * (zero / 100 + Math.max(0, num(seen()[i].v) || 0) / span * .5); return { l: x, r: x, top: n.offsetTop, y: n.offsetTop + n.offsetHeight, mark: n }; };
    } });
}

/* ------------------------------------------------------------------ bridge
   bridgeChart(id, title, aside, { from, b, empty }): from the reference to the actual in three parts. Each part is a bar from
   a shared zero line, to the right when it adds, an outline to the left when it takes away; every value is written with its
   sign, so nothing rests on the fill alone. b: { from, to, tickets, mix, size } or null (then the sentence empty). */
Object.assign(RU, { "More or fewer tickets": "Количество чеков", "Share of large tickets": "Доля крупных чеков", "Ticket size": "Размер чека", "Actual": "Факт" });
function bridgeChart(id, title, aside, o) {
  const b = o.b;
  if (!b) return frame(title, aside, el("p", { class: "note", text: o.empty }), "bridge", id);
  const sums = { from: num(b.from), to: num(b.to), tickets: num(b.tickets) || 0, mix: num(b.mix) || 0 };
  sums.size = sums.to - sums.from - sums.tickets - sums.mix;
  const shown = Object.fromEntries(Object.entries(sums).map(([k, v]) => [k, inCur(v)]));
  const parts = [["tickets", "More or fewer tickets"], ["mix", "Share of large tickets"], ["size", "Ticket size"]];
  const top = Math.max(1, ...parts.map(([k]) => Math.abs(shown[k])));
  const line = (label, value, cls, v) => el("div", { class: "br-row " + cls }, el("span", { class: "br-l", text: label }),
    el("span", { class: "br-bar", "aria-hidden": "true" }, v === null ? null : el("span", { class: "br-fill " + (v < 0 ? "neg" : "pos"), style: "width:" + (Math.abs(v) / top * 50).toFixed(1) + "%;" + (v < 0 ? "right:50%" : "left:50%") })),
    el("span", { class: "br-v num", text: value }));
  return frame(title, aside, [line(o.from, fmtUZS(shown.from), "end", null), parts.map(([k, label]) => line(tr(label), signedRaw(shown[k]), "part", shown[k])), line(tr("Actual"), fmtUZS(shown.to), "end", null),
    roundedNote([[[sums.from, sums.tickets, sums.mix, sums.size], sums.to]])], "bridge", id);
}

/* ===========================================================================
   Stock — Colibri differences (spec 2026-11-27, one register).
   A Colibri load never changes a piece we hold. What it says differently about
   price, size, barcode or design waits here as open lines. With the manage right
   each line offers "Keep ours" (the same Colibri value is not raised again) or
   "Take Colibri's" (the piece changes and its history says so): one line, the
   ticked lines on the page, or everything the filters let through, on every page.
   100 lines a page, as the service cuts them. The tab carries the open count.
   S.df = { data | null, err, filters: { brand, field }, shown, page, sel: Set<diff_id>, busy, asking, at }
   shown: the filters that `data` answers. asking: a filter or a page was chosen and its answer is on its way;
   busy: a decision is. Until then nothing can be decided. at: the control that waits for the focus to come back.
   A decision always names its lines (ids): "all" is the lines that were counted, collected page by page when
   there is more than one, so a line that a load brings meanwhile is never decided unseen.
   ========================================================================= */
Object.assign(RU, {
  "Colibri differences": "Расхождения с Colibri",
  "Field": "Поле",
  "Ours": "У нас",
  "Load date": "Дата загрузки",
  "All fields": "Все поля",
  "Keep ours": "Оставить наше",
  "Take Colibri's": "Взять из Colibri",
  "Keep ours: all {n}": "Оставить наше: все {n}",
  "Take Colibri's: all {n}": "Взять из Colibri: все {n}",
  "Keep ours: all {n}?": "Оставить наше: все {n}?",
  "Take Colibri's: all {n}?": "Взять из Colibri: все {n}?",
  "All pages, not only the lines on this one.": "Все страницы, а не только строки на этой.",
  "At most 2 000 lines at once. Choose a brand or a field.": "Не больше 2 000 строк за раз. Выберите бренд или поле.",
  "Keep ours on {n} lines?": "Оставить наше в {n} строках?",
  "{a}–{b} of {n}": "{a}–{b} из {n}",
  "Take Colibri's value on {n} lines?": "Взять значение Colibri в {n} строках?",
  "The pieces change at once. Their history keeps the old values.": "Изделия изменятся сразу. Прежние значения останутся в истории.",
  "Colibri will not raise these values again.": "Colibri больше не поднимет эти значения.",
  "Kept ours.": "Оставили наше.",
  "Updated from Colibri.": "Обновлено из Colibri.",
  "Kept ours: {n}.": "Оставили наше: {n}.",
  "Updated from Colibri: {n}.": "Обновлено из Colibri: {n}.",
  "Already decided elsewhere.": "Уже решено на другом устройстве.",
  "Page {n} did not load; page 1 is shown.": "Страница {n} не загрузилась, показана страница 1.",
  "{n} skipped: the piece has left stock.": "Пропущено: {n} (изделие уже не на складе).",
  "No differences. Colibri and Stock agree.": "Расхождений нет. Colibri и Склад совпадают.",
  "Could not load the differences.": "Не удалось загрузить расхождения.",
  "{n} selected": "Выбрано: {n}",
  "Select line": "Выбрать строку",
  "Select all on this page": "Выбрать все на странице",
  "{n} open": "Открыто: {n}",
});

kitFold("diffs", 900);              // up to 900 px of room each line is a block (ui/fold.js); its places are in css/review.css
const DIFF_FIELD = { price: "Price", size: "Size", barcode: "Barcode", design: "Design" };
const diffFieldWord = (f) => tr(DIFF_FIELD[f] || humanKey(f));
const diffValue = (d, v) => (blank(v) ? "—" : d.field === "price" && /^\d+$/.test(String(v)) ? fmtUZS(Number(v)) : String(v));

const DF_MOST = 2000;                 // the lines the service takes in one decision
let dfSeq = 0, dfDraws = 0;
function dfState() { return S.df || (S.df = { data: null, err: null, filters: { brand: "", field: "" }, shown: {}, page: 1, sel: new Set(), busy: false, asking: false, at: null }); }
function dfFilters(df) { const f = {}; if (df.filters.brand) f.brand = df.filters.brand; if (df.filters.field) f.field = df.filters.field; return f; }
function setDiffTab() { setTabCount("colibri", "Colibri", S.diffCount); }
const dfPages = (data) => Math.max(1, Math.ceil(data.total / (data.per_page || 100)));
// The service's answer to the filters `asked`. → true: the caller asks again, with the filters and the page as they now are;
// this answer is then no list to show (its lines went), and nothing is kept of it.
function dfTake(df, data, asked) {
  df.data = data; df.shown = asked; df.err = null; S.diffCount = data.open_all;
  df.page = Number(data.page) || 1;
  const shown = new Set(data.rows.map((r) => r.diff_id));
  df.sel = new Set([...df.sel].filter((id) => shown.has(id)));
  // a filter whose last line went: back to everything rather than an empty table behind a stale filter
  let again = false;
  if (df.filters.brand && !data.brands.includes(df.filters.brand)) { df.filters.brand = ""; again = true; }
  if (df.filters.field && !data.open_by_field[df.filters.field]) { df.filters.field = ""; again = true; }
  if (again) { df.page = 1; again = data.open_all > 0; }
  // the last lines of the last page went: the page that is the last now
  else if (df.page > dfPages(data)) { df.page = dfPages(data); again = true; }
  if (again) df.data = null;
  return again;
}
function dfAsk(filters, page) { return api("diffs", { filters: page > 1 ? Object.assign({ page }, filters) : filters }); }
// An answer is on its way: what decides, ticks or turns the page waits, in place (a redraw would take the select or the
// button from under the finger). The next drawDiffs() frees it and gives the focus back.
function dfHold(df) {
  const host = $("#df-host"), a = document.activeElement;
  if (!host) return;
  if (a && a.id && host.contains(a)) df.at = a.id;
  for (const n of host.querySelectorAll(df.busy ? "button:not(.rv-piece), input, select" : "button:not(.rv-piece), input")) n.disabled = true;
}

// asked: true, a person chose a filter or a page; "opened", the tab. A failure is then said. The lines on screen and their ticks then stay, and the
// filters and the page number go back to theirs. An answer clears the ticks: they belong to the page they were made on.
async function loadDiffs(asked) {
  if (S.locked || !S.rights.manage || S.training) return;
  const df = dfState();
  if (asked === true) { df.asking = true; dfHold(df); }
  const seq = ++dfSeq, filters = dfFilters(df), held = !!df.err && tryHeld($("#df-host"));
  if (df.err) { df.err = null; drawDiffs(); }                             // asked again after a failure: "Loading…"
  try {
    const data = await dfAsk(filters, df.page);
    if (S.locked || S.df !== df || seq !== dfSeq) return;
    if (df.asking) df.sel = new Set();
    if (dfTake(df, data, filters)) return loadDiffs(asked);
  } catch (e) {
    if (S.locked || S.df !== df || seq !== dfSeq) return;
    if (!df.data) df.err = e.message;
    else {
      df.filters = { brand: df.shown.brand || "", field: df.shown.field || "" };
      df.page = Number(df.data.page) || 1;
      if (df.asking) toast(e.message, true);
      else if (asked === "opened" && $("#df-host")) toast(tr("Could not load the differences.") + " " + e.message, true);
    }
  }
  df.asking = false;
  setDiffTab();
  drawDiffs();
  if (held) tryBack($("#df-host"));
}
// Another page: from its first line, the heading focused for the keyboard (the button that was pressed is drawn anew).
async function dfTurn(page) {
  const df = S.df;
  if (!df || df.busy || df.asking) return;
  const was = df.data;
  df.page = page;
  await loadDiffs(true);
  if (S.df !== df || df.data === was || !$("#df-host")) return;
  window.scrollTo(0, 0);
  if (!touchDevice()) $("#df-title").focus({ preventScroll: true });
}

function renderDiffs(main) {
  main.append(el("section", { class: "screen", id: "screen-colibri" },
    el("h1", { class: "title", id: "df-title", tabindex: "-1", text: tr("Colibri differences") }),
    el("div", { id: "df-host" })));
  drawDiffs();
  loadDiffs("opened");
}

function drawDiffs() {
  const host = $("#df-host");
  if (!host || S.locked) return;
  const df = dfState();
  // a piece button with the keyboard focus (the one a piece's Back came back to) keeps it across the redraw
  const a = document.activeElement, here = a && host.contains(a), keep = here ? a.getAttribute("data-piece") : null;
  host.innerHTML = "";
  host.setAttribute("data-draws", ++dfDraws);                    // lets the tests wait for a redraw
  if (df.err && !df.data) {
    host.append(errorPanel(tr("Could not load the differences."), df.err, loadDiffs));
    return;
  }
  if (!df.data) { host.append(el("p", { class: "loading-line", text: tr("Loading…") })); return; }
  const d = df.data;
  if (!d.open_all) { host.append(el("p", { class: "rv-empty", id: "df-empty", text: tr("No differences. Colibri and Stock agree.") })); return; }

  const pickFilter = (key) => (ev) => { df.filters[key] = ev.target.value; df.page = 1; loadDiffs(true); };
  const nSel = df.sel.size, off = df.busy || df.asking ? true : null;
  host.append(el("div", { class: "df-bar" },
    el("label", { class: "df-f" }, el("span", { class: "lbl", text: tr("Brand") }),
      el("select", { id: "df-brand", onchange: pickFilter("brand"), disabled: df.busy },
        el("option", { value: "", text: tr("All brands") }),
        d.brands.map((b) => el("option", { value: b, selected: df.filters.brand === b ? true : null, text: b })))),
    el("label", { class: "df-f" }, el("span", { class: "lbl", text: tr("Field") }),
      el("select", { id: "df-field", onchange: pickFilter("field"), disabled: df.busy },
        el("option", { value: "", text: tr("All fields") }),
        Object.keys(DIFF_FIELD).filter((f) => d.open_by_field[f]).map((f) =>
          el("option", { value: f, selected: df.filters.field === f ? true : null, text: diffFieldWord(f) + " (" + d.open_by_field[f] + ")" })))),
    el("span", { class: "df-count", id: "df-count", text: nSel ? tr("{n} selected", { n: nSel }) : tr("{n} open", { n: d.total }) }),
    el("div", { class: "df-acts" }, nSel
      ? [el("button", { type: "button", class: "btn", id: "df-keep-sel", disabled: off, onclick: () => decideDiffs(false, { ids: [...df.sel] }), text: tr("Keep ours") }),
         el("button", { type: "button", class: "btn", id: "df-take-sel", disabled: off, onclick: () => decideDiffs(true, { ids: [...df.sel] }), text: tr("Take Colibri's") })]
      : [el("button", { type: "button", class: "btn", id: "df-keep-all", disabled: off || !d.total, onclick: () => decideDiffs(false, { all: true }), text: tr("Keep ours: all {n}", { n: d.total }) }),
         el("button", { type: "button", class: "btn", id: "df-take-all", disabled: off || !d.total, onclick: () => decideDiffs(true, { all: true }), text: tr("Take Colibri's: all {n}", { n: d.total }) })])));

  const allTicked = d.rows.length > 0 && d.rows.every((r) => df.sel.has(r.diff_id));
  // every line of the page at once: in the table's head, and over the blocks once the head is folded away
  const tickAll = (id) => el("input", { type: "checkbox", id, checked: allTicked ? true : null, disabled: off, "aria-label": tr("Select all on this page"),
    onchange: (ev) => { df.sel = ev.target.checked ? new Set(d.rows.map((r) => r.diff_id)) : new Set(); drawDiffs(); const n = $("#" + id); if (n && !touchDevice()) n.focus(); } });
  const val = (r, v) => el("span", { class: "dv-val" + (r.field === "design" ? "" : " num"), text: diffValue(r, v) });
  const body = el("tbody", { id: "df-rows" });
  for (const r of d.rows) {
    const tick = (ev) => { if (ev.target.checked) df.sel.add(r.diff_id); else df.sel.delete(r.diff_id); drawDiffs(); const n = $('#df-rows input[data-diff="' + r.diff_id + '"]'); if (n && !touchDevice()) n.focus(); };
    body.append(el("tr", { class: "drow", "data-diff": r.diff_id },
      el("td", { class: "dc" }, el("label", { class: "df-tick" }, el("input", { type: "checkbox", "data-diff": r.diff_id, checked: df.sel.has(r.diff_id) ? true : null, disabled: off,
        "aria-label": tr("Select line") + ": " + serialSaid(r.serial) + " · " + diffFieldWord(r.field), onchange: tick }))),
      // the service sends no model name here: the brand and the reference lead
      el("th", { scope: "row", class: "dp" }, pieceButton(r.piece_id, [r.brand, r.article].filter((x) => !blank(x)).join(" · ") || "—", serialSpan(r.serial))),
      el("td", { class: "df-fld", "data-label": tr("Field") }, el("span", { text: diffFieldWord(r.field) })),
      el("td", { class: "dv ours", "data-label": tr("Ours") }, val(r, r.ours)),
      el("td", { class: "dv col", "data-label": tr("Colibri") }, val(r, r.colibri)),
      el("td", { class: "since", "data-label": tr("Load date") }, el("span", { text: fmtDate(r.raised_at) })),
      el("td", { class: "da act" }, el("div", { class: "rv-answers", role: "group" },
        el("button", { type: "button", class: "btn df-keep", disabled: off, onclick: () => decideDiffs(false, { ids: [r.diff_id] }), text: tr("Keep ours") }),
        el("button", { type: "button", class: "btn df-take", disabled: off, onclick: () => decideDiffs(true, { ids: [r.diff_id] }), text: tr("Take Colibri's") })))));
  }
  host.append(el("div", { class: "tbl-wrap df-wrap" },
    el("label", { class: "df-allrow" }, tickAll("df-all-blocks"), el("span", { text: tr("Select all on this page") })),
    el("table", { class: "tbl diffs", id: "df-table" },
      el("thead", {}, el("tr", {},
        el("th", { scope: "col", class: "dc" }, el("label", { class: "df-tick" }, tickAll("df-all"))),
        el("th", { scope: "col", text: tr("Piece") }), el("th", { scope: "col", text: tr("Field") }),
        el("th", { scope: "col", text: tr("Ours") }), el("th", { scope: "col", text: tr("Colibri") }),
        el("th", { scope: "col", text: tr("Load date") }), el("th", { scope: "col", text: tr("Answer") }))),
      body)));
  const pages = dfPages(d), size = d.per_page || 100, page = Math.min(Number(d.page) || 1, pages);
  if (pages > 1) host.append(el("div", { class: "pager", id: "df-pager" },
    el("span", { class: "pg-count", text: tr("{a}–{b} of {n}", { a: (page - 1) * size + 1, b: Math.min(page * size, d.total), n: d.total }) }),
    el("button", { type: "button", class: "btn", id: "df-prev", disabled: page <= 1 || off ? true : null, onclick: () => dfTurn(page - 1), text: tr("Previous") }),
    el("span", { class: "pg-n", text: tr("Page {n} of {m}", { n: page, m: pages }) }),
    el("button", { type: "button", class: "btn", id: "df-next", disabled: page >= pages || off ? true : null, onclick: () => dfTurn(page + 1), text: tr("Next") })));
  if (keep) { const n = pieceOpener(keep); if (n) n.focus({ preventScroll: true }); }
  else if (!off && df.at) {                                        // what was pressed before the wait, unless the focus has moved on
    const n = document.getElementById(df.at);
    df.at = null;
    if (n && !touchDevice() && (here || a === document.body || !a)) n.focus({ preventScroll: true });
  }
}

// Every line the filters let through, on every page: [diff_id…] as the service has them now, or more than DF_MOST of them.
async function dfCollect(filters) {
  const ids = new Set();
  for (let page = 1, pages = 1; page <= pages; page++) {
    const d = await dfAsk(filters, page);
    pages = d.total > DF_MOST ? 1 : dfPages(d);
    if (d.total > DF_MOST) return { over: true };
    for (const r of d.rows) ids.add(r.diff_id);
  }
  return { ids: [...ids], over: ids.size > DF_MOST };
}
// What a decision did, by the service's own count. n: the lines it was asked for.
function dfSaid(take, r, n) {
  const done = Number(take ? r.taken : r.kept) || 0;
  const words = !done ? null : n === 1 ? tr(take ? "Updated from Colibri." : "Kept ours.") : tr(take ? "Updated from Colibri: {n}." : "Kept ours: {n}.", { n: done });
  return [words, r.skipped ? tr("{n} skipped: the piece has left stock.", { n: r.skipped }) : null].filter(Boolean).join(" ") || tr("Already decided elsewhere.");
}
// Keep ours or take Colibri's: for the lines named ({ids}) or for everything the filters let through, on every page ({all}).
// One line needs no question; several, or "all", ask first.
async function decideDiffs(take, what) {
  const df = S.df;
  if (!df || !df.data || df.busy || df.asking || S.locked) return;
  const data = df.data, shown = df.shown, many = !!what.all && data.total > data.rows.length;   // the filters of the lines on screen
  let ids = what.all ? data.rows.map((r) => r.diff_id) : what.ids;
  if (!ids.length) return;
  const gone = () => S.locked || S.df !== df;
  if (many) {                                                            // the lines first, so that the question has their number
    df.busy = true; dfHold(df);
    let got = null, err = null;
    try { got = await dfCollect(shown); } catch (e) { err = e.message; }
    if (gone()) return;
    df.busy = false; drawDiffs();
    if (!$("#df-host")) return;                                          // the person went to another screen meanwhile
    if (err || got.over) { toast(err || tr("At most 2 000 lines at once. Choose a brand or a field."), true); return; }
    ids = got.ids;
    if (!ids.length) { loadDiffs(); return; }                            // decided elsewhere, all of them
  }
  const n = ids.length;
  if (what.all || n > 1) {
    const title = what.all ? tr(take ? "Take Colibri's: all {n}?" : "Keep ours: all {n}?", { n })
      : tr(take ? "Take Colibri's value on {n} lines?" : "Keep ours on {n} lines?", { n });
    const body = [take ? tr("The pieces change at once. Their history keeps the old values.") : tr("Colibri will not raise these values again.")];
    if (what.all) {                                                        // what "all" is: the filters it goes by, and the pages
      body.unshift((shown.brand || tr("All brands")) + " · " + (shown.field ? diffFieldWord(shown.field) : tr("All fields")));
      if (many) body.push(tr("All pages, not only the lines on this one."));
    }
    // Taking Colibri's: each line, ours → Colibri's, when every line it touches is on the page (and not too many to read)
    const on = ids.map((id) => data.rows.find((r) => r.diff_id === id));
    const changes = take && n <= 10 && on.every(Boolean)
      ? on.map((r) => ({ label: serialSaid(r.serial) + " · " + diffFieldWord(r.field), was: diffValue(r, r.ours), becomes: diffValue(r, r.colibri) })) : null;
    const ok = await kitConfirm({ title, body, changes, ok: tr(take ? "Take Colibri's" : "Keep ours"), cancel: tr("Cancel"), lang: LANG });
    if (!ok || gone() || df.busy) return;
  }
  const was = what.all ? 1 : Number(data.page) || 1;
  dfSeq++; df.asking = false;                                            // a list still on its way is older than this answer
  df.filters = { brand: shown.brand || "", field: shown.field || "" }; df.page = was;
  df.busy = true; drawDiffs();
  try {
    const r = await api("diff_decide", { take, ids, shown });
    if (gone()) return;
    // The list that comes back is always page 1. From a later page that page is asked for again, or the last one there is now;
    // when it does not come, page 1 is shown and that is said.
    const page = Math.min(was, dfPages(r.list));
    let list = r.list, late = false;
    if (page > 1) { try { list = await dfAsk(shown, page); } catch (e) { late = true; } }
    if (gone()) return;
    dfSeq++;                                                             // so is one asked for while this was on its way (a trip to another tab)
    df.busy = false;
    const again = dfTake(df, list, shown);
    setDiffTab();
    if (again) await loadDiffs(); else drawDiffs();
    if (gone()) return;
    toast(dfSaid(take, r, n) + (late ? " " + tr("Page {n} did not load; page 1 is shown.", { n: page }) : ""), late);
    if (!touchDevice() && $("#df-host")) { const next = $("#df-rows .df-keep") || $("#df-host .err-panel .btn") || $("#tab-colibri"); if (next) next.focus(); }
    if (take && r.taken) {                                               // a price, size or design moved
      if (typeof loadList === "function") loadList();
      if (S.pc && typeof loadPiece === "function") loadPiece(S.pc.id);
    }
  } catch (e) {
    if (gone()) return;
    df.busy = false;
    toast(e.message, true);
    loadDiffs();
  }
}

/* ===========================================================================
   Stock — Colibri differences (spec 2026-11-27, one register).
   A Colibri load never changes a piece we hold. What it says differently about
   price, size, barcode or design waits here as open lines. With the manage right
   each line offers "Keep ours" (the same Colibri value is not raised again) or
   "Take Colibri's" (the piece changes and its history says so): one line, the
   ticked lines on the page, or everything the filters let through, on every page.
   100 lines a page, as the service cuts them. The tab carries the open count.
   S.df = { data | null, err, filters: { brand, field }, shown, page, sel: Set<diff_id>, busy }
   shown: the filters that `data` answers. The rows, the count in "all" and what "all" sends go by
   these, never by a filter that was just chosen and whose answer is still on its way.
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
  "{a}–{b} of {n}": "{a}–{b} из {n}",
  "Take Colibri's value on {n} lines?": "Взять значение Colibri в {n} строках?",
  "The pieces change at once. Their history keeps the old values.": "Изделия изменятся сразу. Прежние значения останутся в истории.",
  "Colibri will not raise these values again.": "Colibri больше не поднимет эти значения.",
  "Kept ours.": "Оставили наше.",
  "Updated from Colibri.": "Обновлено из Colibri.",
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

let dfSeq = 0, dfDraws = 0;
function dfState() { return S.df || (S.df = { data: null, err: null, filters: { brand: "", field: "" }, shown: {}, page: 1, sel: new Set(), busy: false }); }
function dfFilters(df) { const f = {}; if (df.filters.brand) f.brand = df.filters.brand; if (df.filters.field) f.field = df.filters.field; return f; }
function setDiffTab() { setTabCount("colibri", "Colibri", S.diffCount); }
const dfPages = (data) => Math.max(1, Math.ceil(data.total / (data.per_page || 100)));
// The service's answer to the filters `asked`. → true: the caller asks again, with the filters and the page as they now are
function dfTake(df, data, asked) {
  df.data = data; df.shown = asked; df.err = null; S.diffCount = data.open_all;
  df.page = Number(data.page) || 1;
  const shown = new Set(data.rows.map((r) => r.diff_id));
  df.sel = new Set([...df.sel].filter((id) => shown.has(id)));
  // a filter whose last line went: back to everything rather than an empty table behind a stale filter
  let reset = false;
  if (df.filters.brand && !data.brands.includes(df.filters.brand)) { df.filters.brand = ""; reset = true; }
  if (df.filters.field && !data.open_by_field[df.filters.field]) { df.filters.field = ""; reset = true; }
  if (reset) { df.page = 1; return data.open_all > 0; }
  // the last lines of the last page went: the page that is the last now
  if (df.page > dfPages(data)) { df.page = dfPages(data); return true; }
  return false;
}
function dfAsk(filters, page) { return api("diffs", { filters: page > 1 ? Object.assign({ page }, filters) : filters }); }

// asked: a person chose a filter or a page, so a failure is said. The lines on screen then stay, and the filters and the
// page number go back to theirs.
async function loadDiffs(asked) {
  if (S.locked || !S.rights.manage || S.training) return;
  const df = dfState();
  const seq = ++dfSeq, filters = dfFilters(df);
  try {
    const data = await dfAsk(filters, df.page);
    if (S.locked || S.df !== df || seq !== dfSeq) return;
    if (dfTake(df, data, filters)) return loadDiffs(asked);
  } catch (e) {
    if (S.locked || S.df !== df || seq !== dfSeq) return;
    if (!df.data) df.err = e.message;
    else {
      df.filters = { brand: df.shown.brand || "", field: df.shown.field || "" };
      df.page = Math.min(Number(df.data.page) || 1, dfPages(df.data));
      if (asked === true) toast(e.message, true);
    }
  }
  setDiffTab();
  drawDiffs();
}
// Another page: from its first line, the heading focused for the keyboard (the button that was pressed is drawn anew).
// Ticks belong to the page they were made on.
async function dfTurn(page) {
  const df = S.df;
  if (!df || df.busy) return;
  const was = df.data;
  df.page = page; df.sel = new Set();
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
  loadDiffs();
}

function drawDiffs() {
  const host = $("#df-host");
  if (!host || S.locked) return;
  const df = dfState();
  // a piece button with the keyboard focus (the one a piece's Back came back to) keeps it across the redraw
  const a = document.activeElement, keep = a && host.contains(a) ? a.getAttribute("data-piece") : null;
  host.innerHTML = "";
  host.setAttribute("data-draws", ++dfDraws);                    // lets the tests wait for a redraw
  if (df.err && !df.data) {
    host.append(errorPanel(tr("Could not load the differences."), df.err, loadDiffs));
    return;
  }
  if (!df.data) { host.append(el("p", { class: "loading-line", text: tr("Loading…") })); return; }
  const d = df.data;
  if (!d.open_all) { host.append(el("p", { class: "rv-empty", id: "df-empty", text: tr("No differences. Colibri and Stock agree.") })); return; }

  const pickFilter = (key) => (ev) => { df.filters[key] = ev.target.value; df.sel = new Set(); df.page = 1; loadDiffs(true); };
  const nSel = df.sel.size, off = df.busy ? true : null;
  host.append(el("div", { class: "df-bar" },
    el("label", { class: "df-f" }, el("span", { class: "lbl", text: tr("Brand") }),
      el("select", { id: "df-brand", onchange: pickFilter("brand"), disabled: off },
        el("option", { value: "", text: tr("All brands") }),
        d.brands.map((b) => el("option", { value: b, selected: df.filters.brand === b ? true : null, text: b })))),
    el("label", { class: "df-f" }, el("span", { class: "lbl", text: tr("Field") }),
      el("select", { id: "df-field", onchange: pickFilter("field"), disabled: off },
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
    el("button", { type: "button", class: "btn", id: "df-prev", disabled: page <= 1 || df.busy ? true : null, onclick: () => dfTurn(page - 1), text: tr("Previous") }),
    el("span", { class: "pg-n", text: tr("Page {n} of {m}", { n: page, m: pages }) }),
    el("button", { type: "button", class: "btn", id: "df-next", disabled: page >= pages || df.busy ? true : null, onclick: () => dfTurn(page + 1), text: tr("Next") })));
  if (keep) { const n = pieceOpener(keep); if (n) n.focus({ preventScroll: true }); }
}

// Keep ours or take Colibri's: for the lines named ({ids}) or for everything the filters let through, on every page ({all}).
// One line of "keep" needs no question; taking several, or "all", asks first.
async function decideDiffs(take, what) {
  const df = S.df;
  if (!df || !df.data || df.busy || S.locked) return;
  const n = what.all ? df.data.total : what.ids.length, shown = df.shown;     // the count and the filters of the lines on screen
  if (!n) return;
  if (what.all || (take && n > 1)) {
    const title = what.all ? tr(take ? "Take Colibri's: all {n}?" : "Keep ours: all {n}?", { n })
      : tr("Take Colibri's value on {n} lines?", { n });
    const body = [take ? tr("The pieces change at once. Their history keeps the old values.") : tr("Colibri will not raise these values again.")];
    if (what.all) {                                                        // what "all" is: the filters it goes by, and the pages
      const by = [shown.brand, shown.field ? diffFieldWord(shown.field) : null].filter(Boolean);
      if (by.length) body.unshift(by.join(" · "));
      if (n > df.data.rows.length) body.push(tr("All pages, not only the lines on this one."));
    }
    // Taking Colibri's: each line, ours → Colibri's, when every line it touches is on the page (and not too many to read)
    const on = what.all ? df.data.rows : what.ids.map((id) => df.data.rows.find((r) => r.diff_id === id));
    const changes = take && on.length === n && n <= 10 && on.every(Boolean)
      ? on.map((r) => ({ label: serialSaid(r.serial) + " · " + diffFieldWord(r.field), was: diffValue(r, r.ours), becomes: diffValue(r, r.colibri) })) : null;
    const ok = await kitConfirm({ title, body, changes, ok: tr(take ? "Take Colibri's" : "Keep ours"), cancel: tr("Cancel"), lang: LANG });
    if (!ok || S.locked || S.df !== df || df.busy) return;
  }
  const page = what.all ? 1 : Number(df.data.page) || 1;
  dfSeq++;                                                               // a list still on its way is older than this answer
  df.filters = { brand: shown.brand || "", field: shown.field || "" }; df.page = page;
  df.busy = true; drawDiffs();
  const req = what.all ? { take, filters: shown } : { take, ids: what.ids, shown };
  try {
    const r = await api("diff_decide", req);
    if (S.locked || S.df !== df) return;
    // the list that comes back is always page 1: from a later page that page is asked for again (failing that, page 1 is shown)
    const list = page > 1 ? await dfAsk(shown, page).catch(() => r.list) : r.list;
    if (S.locked || S.df !== df) return;
    df.busy = false;
    const again = dfTake(df, list, shown);
    setDiffTab();
    if (again) await loadDiffs(); else drawDiffs();
    if (S.locked || S.df !== df) return;
    toast(tr(take && r.taken ? "Updated from Colibri." : "Kept ours.") + (r.skipped ? " " + tr("{n} skipped: the piece has left stock.", { n: r.skipped }) : ""));
    if (!touchDevice() && $("#df-host")) { const next = $("#df-rows .df-keep") || $("#tab-colibri"); if (next) next.focus(); }
    if (take && r.taken) {                                               // a price, size or design moved
      if (typeof loadList === "function") loadList();
      if (S.pc && typeof loadPiece === "function") loadPiece(S.pc.id);
    }
  } catch (e) {
    if (S.locked || S.df !== df) return;
    df.busy = false;
    toast(e.message, true);
    loadDiffs();
  }
}

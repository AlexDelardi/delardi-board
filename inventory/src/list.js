/* ===========================================================================
   Stock — the pieces list (#/pieces): one row with the search, Brand, Category
   and More filters (listx.js), the chips of what is on, the pieces by state,
   the rows and the pager. Filters live in S.filters (and S.page) and nowhere
   else. renderList(main) draws the screen once; a filter change asks stock-api
   `list` again and redraws only what hangs on the answer, so the search box
   keeps its focus.
   A row is one <tr> at every width: a table row, and from 720 px down three
   lines (css/list.css): name / brand, reference, serial, size / state, price.
   ========================================================================= */
Object.assign(RU, {
  "Serial, reference, brand, model": "Серийный номер, артикул, бренд, модель",
  "All categories": "Все категории",
  "More filters": "Ещё фильтры",
  "Since": "С даты",
  "Estimated: the year this design last arrived. This piece has no arrival document.": "Оценка: год последнего поступления этой модели. У изделия нет документа поступления.",
  "estimated": "оценка",
  "No price yet": "Цены нет",
  "temporary number {n}": "временный номер {n}",
  "{n} without price": "{n} без цены",
  "Totals": "Итоги",
  "Totals by state": "Итоги по статусам",
  "Value, so'm": "Сумма, сум",
  "Under the filters that are on, except State.": "С учётом включённых фильтров, кроме статуса.",
  "Page {n} of {m}": "Страница {n} из {m}",
  "Previous": "Назад",
  "Next": "Далее",
  "No pieces match these filters.": "Нет изделий под эти фильтры.",
  "Change the search or take a filter off.": "Измените поиск или снимите фильтр.",
  "No pieces here yet.": "Изделий пока нет.",
  "Could not load the list.": "Не удалось загрузить список.",
});

const LIST_ICON = {
  search: '<svg viewBox="0 0 20 20" aria-hidden="true"><circle cx="8.5" cy="8.5" r="5.5"/><path d="M12.5 12.5 17 17"/></svg>',
  sliders: '<svg viewBox="0 0 20 20" aria-hidden="true"><path d="M3 5h14M3 10h14M3 15h14"/><path d="M7 3v4M13 8v4M9 13v4"/></svg>',
  x: '<svg viewBox="0 0 20 20" aria-hidden="true"><path d="m5 5 10 10M15 5 5 15"/></svg>',
};
const listIcon = (name) => el("span", { class: "lic", "aria-hidden": "true", html: LIST_ICON[name] });

// Category keys from the catalogue; anything not listed is shown humanised.
const CATEGORY_RU = {
  ring: "Кольцо", watch: "Часы", necklace: "Колье", earrings: "Серьги", bracelet: "Браслет", strap: "Ремешок",
  clasp: "Застёжка", bracelet_element: "Элемент браслета", cufflinks: "Запонки",
};
function categoryWord(key) {
  if (blank(key)) return "—";
  if (LANG === "ru" && CATEGORY_RU[key]) return CATEGORY_RU[key];
  const s = String(key).replace(/_/g, " ").trim();
  return s.charAt(0).toUpperCase() + s.slice(1);
}

const LIST_DEBOUNCE = 300;
let listSeq = 0;

// The filters as stock-api reads them (inventory/src/api/README.md, "Filters").
function listFilters() {
  const f = S.filters, out = { page: S.page };
  if (!blank(f.q)) out.q = f.q.trim().slice(0, 80);
  if (f.state) out.states = [f.state];
  if (f.brand) out.brand = f.brand;
  if (f.category) out.category = f.category;
  if (S.training && f.store) out.store = f.store;
  if (f.price_min !== null) out.price_min = f.price_min;
  if (f.price_max !== null) out.price_max = f.price_max;
  return listFiltersX(out);                        // listx.js: several values of a column, and the sort
}

// The mode changed: an answer still on its way belongs to the other mode and is not drawn.
function dropListAnswers() { listSeq++; }
async function loadList(clamped) {
  const seq = ++listSeq, key = listKey(), tKey = totalsKey(), moved = stockMoves;
  S.listBusy = true;
  if (S.listError) { S.listTry = { held: tryHeld($("#rows")) }; S.listError = null; drawResults(); }       // asked again after a failure: "Loading…"
  if (listOld()) { drawChips(); drawFilterFoot(); drawPagerCount(); drawTotals(S.list ? S.list.totals : []); }       // no old number while the answer is on its way
  try {
    const r = await api(act("list"), { filters: listFilters() });
    if (seq !== listSeq) return;                   // a newer request is on its way
    if (S.locked) { S.listBusy = false; return; }  // locked meanwhile: nothing is kept or drawn
    // A change moved the last row of the last page away: the page is past the end.
    // Clamp to the last page and ask once more (never twice).
    const size = Number(r.page_size) || 50, count = Number(r.count);
    if (!clamped && S.page > 1 && count > 0 && !(r.rows && r.rows.length)) {
      S.page = Math.max(1, Math.ceil(count / size));
      return loadList(true);
    }
    r.key = key; r.totalsKey = tKey;
    r.all = stockCount(r, moved === stockMoves);
    S.list = r; S.listError = null; S.listTry = null;
  } catch (e) {
    if (seq !== listSeq) return;
    if (S.locked) { S.listBusy = false; return; }
    S.listError = e.message;
  }
  S.listBusy = false;
  const held = S.listTry && S.listTry.held;
  S.listTry = null;
  drawResults();
  if (held) tryBack($("#rows"));
}
// The filters that decide how many pieces there are: the page and the order do not.
function listKey() { const f = listFilters(); delete f.page; delete f.sort; return JSON.stringify(f); }
// The totals by state do not depend on the state that is chosen.
function totalsKey() { const f = listFilters(); delete f.page; delete f.sort; delete f.states; return JSON.stringify(f); }
// The list on screen answers other filters than the ones that are on: its number is not theirs.
const listOld = () => !!S.list && S.list.key !== listKey();
// How many pieces there are in all, for "4 of 60 pieces". Nothing is asked for it: an answer without a filter says it (its
// totals count every state, also when State is chosen), and it is carried over to the answers that follow, until something
// is changed from this page (stockMoved): then only an answer asked for after the change says it again (fresh).
let stockMoves = 0;
function stockMoved() { stockMoves++; if (S.list) S.list.all = undefined; }
function stockCount(r, fresh) {
  const f = S.filters;
  if (f.q.trim() || f.brand || f.category || f.store || f.price_min !== null || f.price_max !== null || f.multi.brand.length || f.multi.store.length) return S.list ? S.list.all : undefined;
  return fresh ? (r.totals || []).reduce((n, t) => n + Number(t.pieces), 0) : undefined;
}
// A filter changed: back to page 1 and ask again.
function filtersChanged() {
  S.page = 1;
  syncFilterControls();
  loadList();
}

function renderList(main) {
  const f = S.filters;
  const facets = S.facets || { brands: [], categories: [] };
  const T = S.training;

  const q = el("input", { type: "search", id: "f-q", value: f.q, maxlength: "80", autocomplete: "off", spellcheck: "false",
    placeholder: tr("Serial, reference, brand, model"), "aria-label": tr("Search"),
    oninput: () => {
      clearTimeout(S.qTimer);
      S.qTimer = setTimeout(() => { if (q.value !== S.filters.q) { S.filters.q = q.value; filtersChanged(); } }, LIST_DEBOUNCE);
    } });
  const brand = el("select", { id: "f-brand", "aria-label": tr("Brand"), onchange: () => { if (singleChosen("brand", brand.value)) filtersChanged(); } },
    selOption("", tr("All brands"), f.brand), facets.brands.map((b) => selOption(b, b, f.brand)));

  main.append(el("section", { class: "screen" + (T ? " training" : ""), id: "screen-pieces" },
    el("h1", { class: "sr-only", text: tr("Pieces") }),
    el("div", { class: "ctl", role: "search" },
      el("div", { class: "ctl-q" }, listIcon("search"), q),
      brand, categorySelect("f-cat"),
      el("button", { type: "button", class: "btn", id: "f-more", "aria-haspopup": "dialog", "aria-label": tr("More filters"), onclick: openFilters },
        listIcon("sliders"), el("span", { class: "more-word", text: tr("More filters") }))),
    el("div", { class: "found" }, el("div", { class: "chips", id: "f-chips" }), T ? null : exportButton(),      // training pieces are never exported
      el("div", { id: "totals", role: "group", "aria-label": tr("Totals by state") })),
    el("div", { class: "tbl-wrap" },
      el("table", { class: "tbl pieces" },
        el("thead", {}, el("tr", { id: "list-head" })),          // listx.js: headings that sort, and the column checklists
        el("tbody", { id: "rows" }))),
    el("div", { class: "pager", id: "pager" })));

  drawListHead();
  syncMultiSelects();
  drawResults();
  syncFilterPanel();                               // listx.js: More filters is open and its lists have just arrived
  loadList();
}
const selOption = (value, text, cur) => el("option", { value, selected: value === cur ? true : null, text });
function categorySelect(id) {
  const cat = el("select", { id, "aria-label": tr("Category"), onchange: () => { S.filters.category = cat.value; filtersChanged(); } },
    selOption("", tr("All categories"), S.filters.category), ((S.facets || {}).categories || []).map((c) => selOption(c, categoryWord(c), S.filters.category)));
  return cat;
}

// The selects, the chips and the headings follow S.filters, whatever set it.
function syncFilterControls() {
  for (const id of ["#f-cat", "#fl-cat"]) { const s = $(id); if (s && s.value !== S.filters.category) s.value = S.filters.category; }
  syncMultiSelects();                              // "Several (n)" where a checklist has several values
  drawListHead();                                  // the ▾ of a filtered column is marked
  drawChips();
}

// Draws the box anew; the keyboard stays on the button it was on (key: the attribute that names it).
function redrawKept(box, key, draw) {
  const a = document.activeElement, at = a && box.contains(a) ? a.getAttribute(key) || a.id : null;
  box.innerHTML = "";
  draw();
  const n = at && [...box.querySelectorAll("button")].find((b) => (b.getAttribute(key) || b.id) === at);
  if (n) n.focus({ preventScroll: true });
}

function drawResults() {
  const rows = $("#rows");
  if (!rows) return;                               // the list is not on screen
  const L = S.list;
  drawTotals(L ? L.totals : []);
  drawChips();                                     // listx.js: with the number found
  drawFilterFoot();                                // listx.js: "Show 23 pieces"
  // a row with the keyboard focus (the one a piece's Back came back to) keeps it across the redraw
  const a = document.activeElement, keep = a && rows.contains(a) ? a.getAttribute("data-piece") : null;
  rows.innerHTML = "";
  const whole = (...kids) => rows.append(el("tr", { class: "empty" }, el("td", { colspan: String(listCols().length) }, ...kids)));
  if (S.listError) whole(errorPanel(tr("Could not load the list."), S.listError, () => loadList()));
  else if (!L || S.listTry) whole(tr("Loading…"));
  else if (L.rows.length) for (const p of L.rows) rows.append(pieceRow(p));
  else if (filtersOn()) {
    whole(el("p", { class: "h2", text: tr("No pieces match these filters.") }), el("p", { text: tr("Change the search or take a filter off.") }),
      el("button", { type: "button", class: "btn", id: "rows-clear", onclick: clearFilters, text: tr("Clear filters") }));
  } else whole(el("p", { class: "h2", text: tr("No pieces here yet.") }));
  if (keep) { const n = pieceOpener(keep); if (n) n.focus({ preventScroll: true }); }
  drawPager(L);
}

// When the piece arrived: the date of its arrival document; without one, the year its design last arrived, said to be an estimate.
// A piece in transit has not arrived, whatever is on file about its design. (The export keeps the service's columns as they are.)
const hasArrived = (p) => p.state !== "in_transit";
function arrivedCell(p) {
  if (!hasArrived(p)) return el("td", { class: "c-since", text: "—" });
  if (p.arrived) return el("td", { class: "c-since", text: fmtDate(p.arrived) });
  if (p.arrived_year) return el("td", { class: "c-since est", title: tr("Estimated: the year this design last arrived. This piece has no arrival document.") }, "≈ " + p.arrived_year, el("span", { class: "meta", text: tr("estimated") }));
  return el("td", { class: "c-since", text: "—" });
}
// The design's photo at the start of the row (stock-api `list`: thumb under photo_base), or a neutral placeholder.
// Not in training: made-up pieces have no design.
function rowThumb(p) {
  if (S.training) return null;
  const base = S.list && S.list.photo_base;
  const none = () => el("span", { class: "thumb none", "aria-hidden": "true" });
  if (blank(p.thumb) || !base) return none();
  // a file missing from the bucket: the placeholder, not a broken-image icon
  return el("img", { class: "thumb", src: base + p.thumb, loading: "lazy", alt: "", onerror: (e) => e.target.replaceWith(none()) });
}
// The second line of a narrow row: each fact stays whole and the line breaks between them.
const metaLine = (cls, bits) => el("div", { class: "meta " + cls }, bits.filter((x) => !blank(x)).map((x, i) => [i ? " · " : null, el("span", { text: x })]));
function pieceRow(p) {
  const open = () => openPiece(p.piece_id);
  // the design's name; without one the brand leads, then the reference
  const name = [p.model_name, p.brand, p.article].find((x) => !blank(x)) || "—";
  const known = [p.brand, p.article].filter((x) => !blank(x) && x !== name);
  // a piece uploaded in transit without its serial has a temporary number (T-000123), which the search finds
  const none = tr("No serial yet"), serial = blank(p.serial) ? "—" : p.serial;
  const store = S.training ? (blank(p.store) ? "—" : p.store) + (blank(p.to_store) ? "" : " → " + p.to_store) : null;
  const priced = !blank(p.price_uzs);
  const said = [name].concat(known, p.serial_pending ? [none, tr("temporary number {n}", { n: p.serial })] : tr("Serial") + " " + serial,
    blank(p.size) ? [] : tr("Size") + " " + p.size, store || [], stateWord(p.state), priced ? fmtMoney(p.price_uzs) : tr("No price yet"));
  return el("tr", { class: "prow", tabindex: "0", "data-id": p.piece_id, "data-piece": p.piece_id, "aria-label": said.join(", "),
    onclick: open,
    onkeydown: (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); open(); } } },
    el("td", { class: "c-piece" }, el("div", { class: "pcell" }, rowThumb(p), el("div", { class: "ptext" },
      el("div", { class: "item", text: name }),
      metaLine("at-table", known),
      metaLine("at-rows", known.concat(p.serial_pending ? none + ", " + p.serial : p.serial, p.size, store))))),
    el("td", { class: "c-size", text: blank(p.size) ? "—" : p.size }),
    p.serial_pending ? el("td", { class: "c-serial" }, none, el("span", { class: "meta", text: p.serial })) : el("td", { class: "c-serial", text: serial }),
    store === null ? null : el("td", { class: "c-store", text: store }),
    el("td", { class: "c-state" }, stateTag(p.state)),
    S.training ? el("td", { class: "c-since", text: fmtDate(p.state_since) }) : arrivedCell(p),
    // the unit is in the heading; the narrow rows have none, so there it stands by the number
    el("td", { class: "c-price r" }, priced ? [fmtUZS(p.price_uzs), el("span", { class: "unit", text: "\u00a0" + tr("so'm") })] : el("span", { class: "noprice", text: tr("No price yet") })));
}

// The pieces by state in one line, without money: each is a button that shows that state only, and pressed again all of them.
// The money is one tap away (Totals).
function drawTotals(totals) {
  const box = $("#totals");
  if (!box) return;
  const by = {};
  for (const t of totals || []) by[t.state] = t;
  const old = !!S.list && S.list.totalsKey !== totalsKey();   // other filters are on and their answer is not here: no number of the ones before stands under them
  redrawKept(box, "data-state", () => {
    for (const s of stateOrder().filter((x) => by[x])) {
      const on = S.filters.state === s && !S.filters.multi.state.length, w = stateWord(s);
      box.append(el("button", { type: "button", class: "tot", "data-state": s, "aria-pressed": on ? "true" : "false",
        onclick: () => { singleChosen("state", on ? "" : s); filtersChanged(); }, text: (old ? "…" : by[s].pieces) + " " + w.charAt(0).toLowerCase() + w.slice(1) }));
    }
    const unpriced = (totals || []).reduce((n, t) => n + Number(t.unpriced || 0), 0);
    if (unpriced && !old) box.append(el("span", { class: "sum-np", text: tr("{n} without price", { n: unpriced }) }));
    if ((totals || []).length) box.append(el("button", { type: "button", class: "btn quiet", id: "totals-open", "aria-haspopup": "dialog", disabled: old ? true : null, onclick: openTotals, text: tr("Totals") }));
  });
}
// S.totals: the open dialog, so that the lock, the Training switch and another screen can close it (closePanels in app.js).
S.totals = null;
function closeTotals() { if (S.totals) S.totals.close(false); }
function openTotals() {
  const f = S.filters, rows = stateOrder().map((s) => (S.list.totals || []).find((t) => t.state === s)).filter(Boolean);
  const narrowed = !!(f.q || f.brand || f.category || f.store || f.price_min !== null || f.price_max !== null || f.multi.brand.length || f.multi.store.length);
  const d = S.totals = kitDialog({ title: tr("Totals by state"), lang: LANG, onClose: () => { if (S.totals === d) S.totals = null; }, body: el("div", { id: "totals-box" },
    el("table", { class: "tbl" },
      el("thead", {}, el("tr", {}, el("th", { scope: "col", text: tr("State") }), el("th", { scope: "col", class: "r", text: tr("Pieces") }), el("th", { scope: "col", class: "r", text: tr("Value, so'm") }))),
      el("tbody", {}, rows.map((t) => el("tr", { "data-state": t.state },
        el("th", { scope: "row" }, stateTag(t.state), Number(t.unpriced) > 0 ? el("div", { class: "small", text: tr("{n} without price", { n: t.unpriced }) }) : null),
        el("td", { class: "r", text: String(t.pieces) }), el("td", { class: "r", text: fmtUZS(t.value) }))))),
    narrowed ? el("p", { class: "small", text: tr("Under the filters that are on, except State.") }) : null) });
}

const pagerCount = (L) => (!L ? "" : listOld() ? "…" : pl(Number(L.count), "piece"));
function drawPagerCount() { const n = $("#pager .pg-count"); if (n) n.textContent = pagerCount(S.list); }
function drawPager(L) {
  const box = $("#pager");
  if (!box) return;
  box.innerHTML = "";
  const count = L ? Number(L.count) : 0;
  box.hidden = !!L && !count;                      // nothing found: no pages to turn
  if (box.hidden) return;
  const size = L ? Number(L.page_size) || 50 : 50;
  const pages = Math.max(1, Math.ceil(count / size));
  const page = Math.min(S.page, pages);
  const to = (n) => { S.page = n; loadList(); };
  box.append(
    el("span", { class: "pg-count", text: pagerCount(L) }),
    el("button", { type: "button", class: "btn", id: "pg-prev", disabled: page <= 1 || !L ? true : null, onclick: () => to(page - 1), text: tr("Previous") }),
    el("span", { class: "pg-n", "aria-live": "polite", text: tr("Page {n} of {m}", { n: page, m: pages }) }),
    el("button", { type: "button", class: "btn", id: "pg-next", disabled: page >= pages || !L ? true : null, onclick: () => to(page + 1), text: tr("Next") }));
}

/* ===========================================================================
   The filters and the sort of the pieces list
   - More filters: a panel with State and Brand (several of each), Category,
     Store in Training, Price from / to and Sort by. What is chosen there holds
     at once, as in the row above the list; the button at its foot says how many
     pieces that shows and closes it.
   - Click a column heading to sort by it on the server; click again to reverse.
     An arrow and aria-sort show the current sort. Price and Arrived start with
     the largest; the others with A. Piece sorts by brand.
   - A ▾ beside Piece and State (and Store in Training) opens a checklist of
     that column's values with a count for each under the other filters, like
     Excel: search (long lists), Select all, Apply, Clear filter.
   - Several values at once live in S.filters.multi; the Brand select in the row
     then reads "Several (n)". One value is the filter's own value; all of them
     is no filter.
   - One chip a filter under the row, each with a button that takes it off, and
     "Clear filters", which takes every filter and the sort off. When nothing is
     found it stands under that sentence instead (list.js).
   The download carries the same filters and order (listFilters()).
   ========================================================================= */
Object.assign(RU, {
  "Sort by {col}": "Сортировать: {col}",
  "Filter {col}": "Фильтр: {col}",
  "Several ({n})": "Несколько ({n})",
  "Select all": "Выбрать все",
  "Apply": "Применить",
  "Clear filter": "Сбросить фильтр",
  "Clear filters": "Сбросить фильтры",
  "Search the values": "Поиск по значениям",
  "Loading the values…": "Загружаем значения…",
  "Could not load the values.": "Не удалось загрузить значения.",
  "No values under these filters.": "При этих фильтрах значений нет.",
  "Nothing matches.": "Ничего не найдено.",
  "Price from": "Цена от",
  "Price to": "Цена до",
  "Price from, so'm": "Цена от, сум",
  "Price to, so'm": "Цена до, сум",
  "Take off: {x}": "Снять: {x}",
  "{col}: {n} chosen": "{col}: выбрано {n}",
  "Show {n}": "Показать {n}",
  "Show the pieces": "Показать изделия",
  "Write a whole number.": "Введите целое число.",
  "Sort by": "Сортировка",
  "Brand, then reference": "Бренд, затем артикул",
  "{col}: A to Z": "{col}: от A до Z",
  "{col}: Z to A": "{col}: от Z до A",
  "{col}: newest first": "{col}: сначала новые",
  "{col}: oldest first": "{col}: сначала старые",
  "{col}: highest first": "{col}: по убыванию",
  "{col}: lowest first": "{col}: по возрастанию",
  "{col}: in stock first": "{col}: сначала в наличии",
  "{col}: in stock last": "{col}: в наличии в конце",
});

// [sort key, heading, class, first direction, checklist column or null, what it sorts by and its checklist holds when that is not the heading]
const LIST_COLS = [
  ["brand", "Piece", "c-piece", "asc", "brand", "Brand"],
  [null, "Size", "c-size", null, null],
  ["serial", "Serial", "c-serial", "asc", null],
  ["store", "Store", "c-store", "asc", "store"],          // Training only
  ["state", "State", "c-state", "asc", "state"],
  ["since", "Since", "c-since", "desc", null],
  ["price", "Price, so'm", "c-price r", "desc", null],
];
// The date column: when the piece arrived (its arrival document); in Training, when it entered its state.
const sinceWord = () => (S.training ? "Since" : "Arrived");
const listCols = () => LIST_COLS.filter((c) => S.training || c[0] !== "store")
  .map((c) => c[0] === "since" ? ["since", sinceWord(), c[2], c[3], c[4]] : c);
const colName = (c) => tr(c[5] || c[1]);
// Every order the list can be asked for, in words: [column, name, its first direction and the other one].
const AZ = [["asc", "{col}: A to Z"], ["desc", "{col}: Z to A"]];
const sortChoices = () => [["brand", "Brand", AZ], ["article", "Reference", AZ], ["serial", "Serial", AZ]].concat(S.training ? [["store", "Store", AZ]] : [],
  [["state", "State", [["asc", "{col}: in stock first"], ["desc", "{col}: in stock last"]]],
    ["since", sinceWord(), [["desc", "{col}: newest first"], ["asc", "{col}: oldest first"]]],
    ["price", "Price", [["desc", "{col}: highest first"], ["asc", "{col}: lowest first"]]]])
  .flatMap(([col, name, dirs]) => dirs.map(([dir, words]) => [col + "." + dir, tr(words, { col: tr(name) })]));
const MULTI_KEYS = ["brand", "state", "store"];    // checklist column = the single filter's key in S.filters
const blankMulti = () => ({ brand: [], state: [], store: [] });
const blankFilters = () => ({ q: "", state: "", brand: "", category: "", store: "", price_min: null, price_max: null, sort: "", multi: blankMulti() });
S.filters = blankFilters();
S.facet = null;

function sortState() {
  const [col, dir] = String(S.filters.sort || "").split(".");
  return col ? { col, dir: dir === "desc" ? "desc" : "asc" } : { col: null, dir: null };
}
function sortBy(col) {
  const def = LIST_COLS.find((c) => c[0] === col), now = sortState();
  S.filters.sort = col + "." + (now.col === col ? (now.dir === "asc" ? "desc" : "asc") : def[3]);
  toolsChanged();
}
// Something narrows the list (the sort does not)
const filtersOn = () => {
  const f = S.filters;
  return !!(f.q || f.state || f.brand || f.category || f.store || f.price_min !== null || f.price_max !== null || MULTI_KEYS.some((k) => f.multi[k].length));
};
function clearFilters() {
  clearTimeout(S.qTimer);
  S.filters = blankFilters();
  S.page = 1;
  for (const k of Object.keys(S.priceTimers)) clearTimeout(S.priceTimers[k]);
  if (S.fp) S.fp.typed = {};
  renderAll();                                     // every control is redrawn from the blank filters; the list is asked again
  if (S.fp) drawFilterPanel(); else { const b = $("#f-more"); if (b) b.focus({ preventScroll: true }); }   // the button that was pressed is gone
}
// What the list asks the server for beyond the single values: the lists and the sort.
function listFiltersX(out) {
  const f = S.filters, m = f.multi;
  if (m.state.length) out.states = m.state.slice();
  if (m.brand.length) out.brands = m.brand.slice();
  if (S.training && m.store.length) out.stores = m.store.slice();
  if (f.sort) out.sort = f.sort;
  return out;
}
// The sort or a checklist changed: the heading row and the selects are redrawn, the keyboard stays on the heading.
function toolsChanged() {
  const a = document.activeElement;
  const key = a && a.closest && a.closest("table.pieces thead")
    ? (a.dataset.sort ? '.th-sort[data-sort="' + a.dataset.sort + '"]' : a.dataset.facet ? '.th-filter[data-facet="' + a.dataset.facet + '"]' : null) : null;
  S.page = 1;
  syncFilterControls();
  if (key) { const b = document.querySelector("table.pieces thead " + key); if (b) b.focus(); }
  loadList();
}
function drawListHead() {
  const row = $("#list-head");
  if (!row) return;
  const { col: sc, dir } = sortState();
  row.innerHTML = "";
  for (const c of listCols()) {
    const [key, label, cls, , facet] = c, on = key !== null && sc === key, text = tr(label), name = colName(c);
    const filtered = !!(facet && (S.filters.multi[facet].length || S.filters[facet]));
    row.append(el("th", { scope: "col", class: cls + (on ? " sorted" : ""), "aria-sort": on ? (dir === "asc" ? "ascending" : "descending") : null },
      key === null ? text : el("div", { class: "th-in" },
        el("button", { type: "button", class: "th-sort", "data-sort": key, title: tr("Sort by {col}", { col: name }), onclick: () => sortBy(key) },
          text, el("span", { class: "arr", "aria-hidden": "true", text: on ? (dir === "asc" ? "↑" : "↓") : "↕" })),
        facet ? el("button", { type: "button", class: "th-filter" + (filtered ? " on" : ""), id: "th-f-" + facet, "data-facet": facet, "aria-haspopup": "dialog",
          "aria-expanded": S.facet && S.facet.col === facet ? "true" : "false", "aria-label": tr("Filter {col}", { col: name }), title: tr("Filter {col}", { col: name }),
          onclick: () => openFacet(facet) },
          el("span", { "aria-hidden": "true", text: "▾" })) : null)));
  }
}

/* ----------------------------------------------------------------- chips
   One a filter, with a button that takes it off, then "Clear filters" and the number found: "4 of 60 pieces". The search says
   itself in its box. The sort has a chip too: the narrow rows have no headings to show it. */
const colValues = (k) => (S.filters.multi[k].length ? S.filters.multi[k] : S.filters[k] ? [S.filters[k]] : []);
const colWords = { state: stateWord, brand: (v) => v, store: (v) => (((S.facets || {}).stores || []).find((x) => x.code === v) || { name: v }).name };
function chipList() {
  const f = S.filters, out = [], off = (k) => () => { S.filters[k] = ""; if (S.filters.multi[k]) S.filters.multi[k] = []; };
  for (const [k, name] of [["state", "State"], ["brand", "Brand"], ["store", "Store"]]) {
    const vs = colValues(k);
    if (vs.length) out.push([k, vs.length <= 3 ? vs.map(colWords[k]).join(", ") : tr("{col}: {n} chosen", { col: tr(name), n: vs.length }), off(k)]);
    if (k === "brand" && f.category) out.push(["category", categoryWord(f.category), off("category")]);
  }
  const lo = f.price_min, hi = f.price_max;
  if (lo !== null || hi !== null) {
    out.push(["price", lo !== null && hi !== null ? tr("Price") + " " + fmtUZS(lo) + " – " + fmtMoney(hi) : lo !== null ? tr("Price from") + " " + fmtMoney(lo) : tr("Price to") + " " + fmtMoney(hi),
      () => { S.filters.price_min = null; S.filters.price_max = null; }]);
  }
  if (f.sort) out.push(["sort", (sortChoices().find((x) => x[0] === f.sort) || [0, f.sort])[1], off("sort")]);
  return out;
}
// "4 of 60 pieces": a Russian noun after «из» has two forms only.
const foundWord = (n, all) => (LANG === "ru" ? n + " из " + all + " " + (all % 10 === 1 && all % 100 !== 11 ? "изделия" : "изделий") : n + " of " + pl(all, "piece"));
function drawChips() {
  const box = $("#f-chips"), L = S.list;
  if (!box) return;
  redrawKept(box, "data-chip", () => {
    const chips = chipList(), narrowed = filtersOn();
    for (const [key, text, off] of chips) {
      box.append(el("span", { class: "chip" }, el("span", { class: "chip-t", text }),
        el("button", { type: "button", "data-chip": key, "aria-label": tr("Take off: {x}", { x: text }), onclick: () => {
          clearTimeout(S.priceTimers.price_min); clearTimeout(S.priceTimers.price_max);
          off(); filtersChanged();
          const next = $("#f-chips button") || $("#f-more");
          if (next) next.focus({ preventScroll: true });
        } }, listIcon("x"))));
    }
    const below = narrowed && L && !S.listError && !S.listTry && !L.rows.length;      // nothing found: the button stands there
    if ((chips.length || narrowed) && !below) box.append(el("button", { type: "button", class: "btn quiet", id: "f-clear", onclick: clearFilters, text: tr("Clear filters") }));
    if (L && !S.listError) {
      const n = Number(L.count);
      box.append(el("span", { class: "found-n", id: "found-n", text: listOld() ? "…" : narrowed && L.all >= n ? foundWord(n, L.all) : pl(n, "piece") }));
    }
  });
}
// A select whose column has several values chosen shows "Several (n)"; choosing a single value there drops the several.
function syncMultiSelects() {
  for (const k of MULTI_KEYS) {
    const s = $("#f-" + k);
    if (!s) continue;
    const n = S.filters.multi[k].length;
    let o = s.querySelector('option[value="__multi"]');
    if (n && !o) { o = el("option", { value: "__multi" }); s.append(o); }
    if (!n && o) { o.remove(); o = null; }
    if (o) o.textContent = tr("Several ({n})", { n });
    const want = n ? "__multi" : S.filters[k];
    if (s.value !== want) s.value = want;
  }
}
// A select or a state in the line of counts set one value: that column's several go.
function singleChosen(key, value) {
  if (value === "__multi") return false;           // the "Several (n)" line itself: nothing changes
  S.filters[key] = value;
  S.filters.multi[key] = [];
  return true;
}

// Several ticks of a column set its filter: one is the filter's own value, several stay a list in the service's order, all is none.
const SENT_STATES = ["in_stock", "reserved", "booked_out", "in_transit", "in_transfer", "damaged", "not_received", "sold"];
function columnChosen(col, chosen, all) {
  const vals = all.filter((v) => chosen.has(v));
  if (col === "state") vals.sort((a, b) => SENT_STATES.indexOf(a) - SENT_STATES.indexOf(b));
  S.filters[col] = ""; S.filters.multi[col] = [];
  if (vals.length && vals.length < all.length) {
    if (vals.length === 1) S.filters[col] = vals[0]; else S.filters.multi[col] = vals;
  }
}

/* ------------------------------------------------------------- checklists */
function facetLabel(col, x) { return col === "state" ? stateWord(x.value) : col === "store" ? (x.label || x.value) : x.value; }
function facetChosen(col, values) {
  const m = S.filters.multi[col], one = S.filters[col], all = values.map((x) => x.value);
  if (m.length) return new Set(m);
  return new Set(one ? all.filter((v) => v === one) : all);
}
// The checklist is a panel on the kit's layer (ui/layer.js): Escape and a tap beside it close it, the focus stays in it and goes
// back to its button, and the lock and the Training switch close it with every other panel. It is drawn beside its heading and
// placed again when the window changes (the iPad turned), so what is ticked and not applied yet stays.
let facetSeq = 0;
async function openFacet(col) {
  closeFacet(true);
  const scrim = el("div", { class: "facet-scrim" }), pop = el("div", { id: "facet-pop", class: "facet-pop", role: "dialog", "aria-modal": "true" });
  const f = { col, loading: true, error: null, values: [], chosen: new Set(), q: "", seq: ++facetSeq, training: S.training };
  S.facet = f;
  document.body.append(el("div", { class: "facet-wrap" }, scrim, pop));
  { const b = $("#th-f-" + col); if (b) b.setAttribute("aria-expanded", "true"); }
  renderFacet();
  f.layer = kitLayer(pop.parentNode, { inside: pop, focus: pop, scrim, opener: $("#th-f-" + col), fallback: "#f-more",
    onClose: () => { if (S.facet === f) S.facet = null; const b = $("#th-f-" + col); if (b) b.setAttribute("aria-expanded", "false"); } });
  try {
    const filters = listFilters();
    delete filters.page; delete filters.sort;
    const r = await api(act("facet"), { filters, column: col });
    f.values = (r.values || []).filter((x) => !blank(x.value));
    f.chosen = facetChosen(col, f.values);
  } catch (e) { f.error = e.message; }
  if (S.facet !== f || S.locked || f.training !== S.training) return;   // closed, locked or switched meanwhile: nothing is drawn
  f.loading = false;
  renderFacet();
  const first = $("#facet-pop input[type=search], #facet-pop input[type=checkbox]");
  if (first) first.focus();
}
// quiet: the focus is left where it is
function closeFacet(quiet) { if (S.facet) S.facet.layer.close(!quiet); }
function applyFacet(col, chosen, all) {
  columnChosen(col, chosen, all);
  closeFacet();
  toolsChanged();
}
function renderFacet() {
  const f = S.facet, pop = $("#facet-pop");
  if (!f || !pop) return;
  const def = LIST_COLS.find((c) => c[4] === f.col);
  pop.setAttribute("aria-label", tr("Filter {col}", { col: colName(def) }));
  // redraw in place, keeping the keyboard on the same box
  const redraw = () => {
    const a = document.activeElement, row = a && a.closest ? a.closest(".fp-row") : null;
    const key = !row ? null : row.classList.contains("fp-all") ? ".fp-all input" : '.fp-row[data-value="' + CSS.escape(row.dataset.value || "") + '"] input';
    renderFacet();
    if (key) { const n = document.querySelector("#facet-pop " + key); if (n) n.focus(); }
  };
  pop.innerHTML = "";
  if (f.loading) pop.append(el("p", { class: "small fp-msg", role: "status", text: tr("Loading the values…") }));
  else if (f.error) pop.append(errorPanel(tr("Could not load the values."), f.error, () => openFacet(f.col)));
  else if (!f.values.length) pop.append(el("p", { class: "small fp-msg", text: tr("No values under these filters.") }));
  else {
    const q = f.q.trim().toLowerCase();
    const shown = f.values.filter((x) => !q || facetLabel(f.col, x).toLowerCase().includes(q) || String(x.value).toLowerCase().includes(q));
    const allOn = shown.length > 0 && shown.every((x) => f.chosen.has(x.value));
    if (f.values.length > 7) {
      pop.append(el("input", { type: "search", class: "fp-q", placeholder: tr("Search the values"), "aria-label": tr("Search the values"), value: f.q,
        oninput: (e) => { f.q = e.target.value; const pos = e.target.selectionStart; renderFacet();
          const n = document.querySelector("#facet-pop .fp-q"); if (n) { n.focus(); try { n.setSelectionRange(pos, pos); } catch (x) { /* not a text field */ } } } }));
    }
    pop.append(
      el("label", { class: "fp-row fp-all" },
        el("input", { type: "checkbox", checked: allOn ? true : null,
          onchange: (e) => { shown.forEach((x) => (e.target.checked ? f.chosen.add(x.value) : f.chosen.delete(x.value))); redraw(); } }),
        el("span", { text: tr("Select all") })),
      el("div", { class: "fp-list", role: "group", "aria-label": colName(def) },
        shown.length ? shown.map((x) => el("label", { class: "fp-row", "data-value": x.value },
          el("input", { type: "checkbox", value: x.value, checked: f.chosen.has(x.value) ? true : null,
            onchange: (e) => { if (e.target.checked) f.chosen.add(x.value); else f.chosen.delete(x.value); redraw(); } }),
          el("span", { class: "fp-l", text: facetLabel(f.col, x) }),
          el("span", { class: "fp-n", text: String(x.count) })))
          : el("p", { class: "small fp-msg", text: tr("Nothing matches.") })),
      el("div", { class: "fp-actions" },
        el("button", { type: "button", class: "btn primary", "data-act": "fp-apply", disabled: f.chosen.size ? null : true,
          onclick: () => applyFacet(f.col, f.chosen, f.values.map((x) => x.value)), text: tr("Apply") }),
        el("button", { type: "button", class: "btn", "data-act": "fp-clear",
          onclick: () => applyFacet(f.col, new Set(), f.values.map((x) => x.value)), text: tr("Clear filter") })));
  }
  placeFacet();
}
// Under its heading, whole on the screen: its place follows the heading when the window changes. Without a heading to stand
// under (the narrow rows have none) it is in the middle.
function placeFacet() {
  const f = S.facet, pop = $("#facet-pop");
  if (!f || !pop) return;
  const btn = $("#th-f-" + f.col), r = btn && btn.getClientRects().length ? btn.getBoundingClientRect() : null;
  const w = pop.offsetWidth, h = pop.offsetHeight, W = document.documentElement.clientWidth, H = window.innerHeight;
  pop.style.left = Math.max(8, Math.min(r ? r.left : (W - w) / 2, W - w - 8)) + "px";
  pop.style.top = Math.max(8, Math.min(r ? r.bottom + 4 : (H - h) / 2, H - h - 8)) + "px";
}
window.addEventListener("resize", placeFacet);

/* ----------------------------------------------------------- more filters
   A panel on the kit's layer, at the right; the whole screen on a phone. S.fp: what it holds beside S.filters while it is
   open: the ticks as they were set (all of a column is no filter, but the ticks stay), and the prices as typed. */
S.fp = null;
function openFilters() {
  if (S.fp) return;
  const scrim = el("div", { class: "panel-scrim" }), box = el("div", { class: "panel fl-panel", role: "dialog", "aria-modal": "true", "aria-labelledby": "fl-title" });
  const wrap = el("div", { class: "panel-wrap", id: "filters-panel" }, scrim, box);
  const fp = S.fp = { typed: {}, chosen: {}, facets: null };
  document.body.append(wrap);
  drawFilterPanel();
  fp.layer = kitLayer(wrap, { inside: box, scrim, opener: $("#f-more"), onClose: () => { if (S.fp === fp) S.fp = null; } });
}
// The list was drawn again: brands, categories and stores that have arrived since go into the open panel.
function syncFilterPanel() { if (S.fp && S.fp.facets !== S.facets) drawFilterPanel(); }
function drawFilterPanel() {
  const fp = S.fp, box = $("#filters-panel .panel"), a = document.activeElement, at = a && box.contains(a) ? a.id : null;
  const facets = fp.facets = S.facets;
  for (const k of MULTI_KEYS) fp.chosen[k] = new Set(colValues(k));
  const values = { state: stateOrder().map((s) => [s, stateWord(s)]), brand: ((facets || {}).brands || []).map((b) => [b, b]), store: ((facets || {}).stores || []).map((x) => [x.code, x.name]) };
  const ticks = (col, label) => {
    const list = el("div", { class: "fl-ticks" + (values[col].length > 16 ? " long" : "") }, values[col].map(([v, text]) => el("label", { class: "fp-row", "data-value": v },
      el("input", { type: "checkbox", id: "fl-" + col + "-" + v, value: v, checked: fp.chosen[col].has(v) ? true : null, onchange: (e) => {
        if (e.target.checked) fp.chosen[col].add(v); else fp.chosen[col].delete(v);
        columnChosen(col, fp.chosen[col], values[col].map((x) => x[0]));
        filtersChanged();
      } }),
      el("span", { class: "fp-l", text }), col === "state" ? el("span", { class: "fp-n" }) : null)));
    return el("fieldset", { class: "fl-sec", id: "fl-" + col }, el("legend", { class: "lbl", text: tr(label) }),
      values[col].length > 7 && col !== "state" ? el("input", { type: "search", class: "fp-q", placeholder: tr("Search the values"), "aria-label": tr("Search the values"), autocomplete: "off",
        oninput: (e) => { const q = e.target.value.trim().toLowerCase(); for (const r of list.children) r.hidden = !!q && !r.textContent.toLowerCase().includes(q); } }) : null,
      list);
  };
  const field = (label, control, more) => el("label", { class: "fl-field" }, el("span", { class: "lbl", text: tr(label) }), control, more || null);
  const sort = el("select", { id: "fl-sort", onchange: () => { S.filters.sort = sort.value; filtersChanged(); } },
    selOption("", tr("Brand, then reference"), S.filters.sort), sortChoices().map(([v, text]) => selOption(v, text, S.filters.sort)));
  box.replaceChildren(
    el("div", { class: "fl-head" }, el("h2", { class: "h2", id: "fl-title", text: tr("More filters") }),
      el("button", { type: "button", class: "fl-x", id: "fl-x", "aria-label": tr("Close"), onclick: () => fp.layer.close() }, listIcon("x"))),
    el("div", { class: "fl-body" },
      ticks("state", "State"),
      ticks("brand", "Brand"),
      S.training ? ticks("store", "Store") : null,
      field("Category", categorySelect("fl-cat")),
      el("div", { class: "fl-pair" }, priceField(field, "f-min", "price_min", "Price from, so'm"), priceField(field, "f-max", "price_max", "Price to, so'm")),
      field("Sort by", sort)),
    el("div", { class: "fl-foot" },
      el("button", { type: "button", class: "btn", id: "fl-clear", onclick: clearFilters, text: tr("Clear filters") }),
      el("button", { type: "button", class: "btn primary", id: "fl-show", onclick: showFiltered })));
  drawFilterFoot();
  const back = at && document.getElementById(at);
  if (back) back.focus({ preventScroll: true });
}
// A price asks 300 ms after the last key, or when the field is left. What is not a number is marked and asks nothing.
function priceField(field, id, key, label) {
  const fp = S.fp, typed = fp.typed;
  const input = figureBox({ id, class: "price", "aria-describedby": id + "-err" }, key in typed ? typed[key] : S.filters[key] === null ? "" : String(S.filters[key]),
    (t) => { typed[key] = t; clearTimeout(S.priceTimers[key]); S.priceTimers[key] = setTimeout(apply, LIST_DEBOUNCE); });
  const err = el("span", { class: "form-err", id: id + "-err", hidden: true, text: tr("Write a whole number.") });
  const apply = () => {
    clearTimeout(S.priceTimers[key]);
    if (fp.typed !== typed) return;                // Clear filters: the field that is taken away says once more that it changed
    const r = readAmount(input.value);
    markInvalid(input, r.invalid);
    err.hidden = !r.invalid;
    if (r.invalid || r.value === S.filters[key]) return;
    S.filters[key] = r.value;
    filtersChanged();
  };
  input.addEventListener("change", apply);
  return field(label, input, err);
}
// What the answer says: the pieces of each state under the other filters, and how many the button shows.
function drawFilterFoot() {
  const b = $("#fl-show"), L = S.list;
  if (!b) return;
  b.textContent = L && !S.listError && !S.listTry && !listOld() ? tr("Show {n}", { n: pl(Number(L.count), "piece") }) : tr("Show the pieces");
  for (const r of document.querySelectorAll("#fl-state .fp-row")) {
    const t = L && (L.totals || []).find((x) => x.state === r.dataset.value);
    r.querySelector(".fp-n").textContent = L ? String(t ? t.pieces : 0) : "";
  }
}
// A price typed a moment ago is taken first (a tap on a button does not leave the field on an iPad); one that is not a number keeps the panel open.
function showFiltered() {
  for (const id of ["#f-min", "#f-max"]) $(id).dispatchEvent(new Event("change"));
  const bad = $('#filters-panel [aria-invalid="true"]');
  if (bad) { bad.focus(); return; }
  S.fp.layer.close();
}

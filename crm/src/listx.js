/* ===========================================================================
   The list, Step 1b (API v11)
   - Click a column header to sort by it on the server; click again to
     reverse. An arrow and aria-sort show the current sort.
   - A ▾ beside Status, ABC, Segment, Lifecycle and Owner opens a checklist
     of that column's values with a count for each under the other filters,
     like Excel: search, select all, Apply, Clear. Several values at once.
     The filter bar's selects stay in step ("Several (n)").
   - A "Last contact" column, and a filter for clients not contacted in 30,
     60 or 90 days (or never).
   - "My clients" for a login linked to a sales rep label: a shortcut, on by
     default once per session.
   - A column that is folded away has its sorts in the panel's Sort and its
     checklist as a button there; on a phone that is all of them.
   ========================================================================= */
Object.assign(RU, {
  "Sort by {col}": "Сортировать: {col}",
  "Filter {col}": "Фильтр: {col}",
  "Several owners": "Несколько ответственных",
  "Several statuses": "Несколько статусов",
  "Several ({n})": "Несколько ({n})",
  "Select all": "Выбрать все",
  "Apply": "Применить",
  "Clear filter": "Сбросить фильтр",
  "Search the values": "Поиск по значениям",
  "Loading the values…": "Загружаем значения…",
  "No values under these filters.": "При этих фильтрах значений нет.",
  "Nothing matches.": "Ничего не найдено.",
  "{n} chosen": "выбрано: {n}",
  "Not contacted": "Без контакта",
  "Any time": "Неважно",
  "30+ days": "30+ дней",
  "60+ days": "60+ дней",
  "90+ days": "90+ дней",
  "not contacted in {n} days": "без контакта {n} дн.",
  "{col}: {vals}": "{col}: {vals}",
  "{n}+ days": "{n}+ дней",
  "Name A–Z": "По имени, А–Я",
  "Most recent contact": "Недавний контакт",
  "Longest since contact": "Давно без контакта",
  "By {col}, {dir}": "По столбцу «{col}», {dir}",
  "ascending": "по возрастанию",
  "descending": "по убыванию",
  "my clients": "мои клиенты",
});

/* -------------------------------------------------------------- the columns */
// key, heading, cell class, first direction, checklist column
const LIST_COLS = [
  ["name", "Client", "col-ref", "asc", null],
  ["status", "Status", "col-review", "asc", "status"],
  ["abc", "ABC", "col-abc", "asc", "abc"],
  ["segment", "Segment", "col-seg", "asc", "segment"],
  ["lifecycle", "Lifecycle", "col-life", "asc", "lifecycle"],
  ["owner", "Owner", "col-owner", "asc", "owner"],
  ["last", "Last purchase", "col-last num", "desc", null],
  ["contact", "Last contact", "col-contact num", "desc", null],
  ["spend", "Lifetime spend", "col-spend num", "desc", null],
];
const FACETS = ["abc", "segment", "lifecycle", "owner"];
// The select in the filter bar that each checklist stays in step with.
const FACET_SELECT = { status: "status", abc: "abc_class", lifecycle: "lifecycle_status", owner: "owner" };
const SELECT_FACET = { status: "status", abc_class: "abc", lifecycle_status: "lifecycle", owner: "owner" };
const LEGACY_SORT = { spend: "spend.desc", spend_asc: "spend.asc", recent: "last.desc", oldest: "last.asc", id: "id.asc" };
SORTS.push(["name.asc", "Name A–Z"], ["contact.desc", "Most recent contact"], ["contact.asc", "Longest since contact"]);
FILTER_KEYS.push("contact");
// Not contacted in N days, or never.
const CONTACT_FILTER = [["", "Any time"], ["30", "30+ days"], ["60", "60+ days"], ["90", "90+ days"]];
Object.assign(S, { facet: null });

function sortState() {
  const s = LEGACY_SORT[S.f.sort] || S.f.sort || "spend.desc";
  const [col, dir] = String(s).split(".");
  return { col, dir: dir === "asc" ? "asc" : "desc" };
}
function sortKeyFor(col, dir) {
  const k = col + "." + dir;
  return Object.keys(LEGACY_SORT).find((x) => LEGACY_SORT[x] === k) || k;
}
function sortBy(col) {
  const def = LIST_COLS.find((c) => c[0] === col);
  const now = sortState();
  const dir = now.col === col ? (now.dir === "asc" ? "desc" : "asc") : (def ? def[3] : "desc");
  setFilter({ sort: sortKeyFor(col, dir) });
}
// The columns that fold away, in the order they go, with the width of the window from which each has its place: all of them
// from 1280 px, without Status, Segment and Lifecycle from 1024, Client, Last purchase and Lifetime spend from 721; to 720 a client is a block with no headings at all. A table that is still wider than its frame, or leaves the name
// less than 200 px, gives up the next one by itself (fitList): the length of the sums and the words decides, not the edge alone.
// S.gone and the classes gone-<column> on <html> say which ones went: the styles show their values under the name (.fo) and
// their checklists in the panel, and Sort offers what their headings would.
const FOLDS = [["status", 1280], ["segment", 1280], ["lifecycle", 1280], ["contact", 1024], ["abc", 1024], ["owner", 1024], ["last", 721]];
S.gone = new Set();
function fitList() {
  const root = document.documentElement, w = window.innerWidth, was = [...S.gone].join();
  const go = (cols) => { S.gone = new Set(cols); for (const [c] of FOLDS) root.classList.toggle("gone-" + c, S.gone.has(c)); };
  go(FOLDS.filter(([, from]) => w < from).map(([c]) => c));
  const table = $("#list-host table.clients"), box = table && table.parentElement;
  const tight = () => table.offsetWidth > box.clientWidth || table.tHead.rows[0].cells[0].offsetWidth < 200;
  if (table && !isPhone() && box.clientWidth) for (const [c] of FOLDS) if (!S.gone.has(c) && tight()) go([...S.gone, c]);
  if ([...S.gone].join() !== was) refreshSelects();
}
window.addEventListener("resize", fitList);
if (document.fonts && document.fonts.ready) document.fonts.ready.then(fitList);
function sortOptions() {
  const list = SORTS.map(([v, t]) => [v, tr(t)]);
  const by = (col, dir) => {
    const def = LIST_COLS.find((c) => c[0] === col), key = sortKeyFor(col, dir);
    if (!list.some((o) => o[0] === key)) list.push([key, tr("By {col}, {dir}", { col: def ? tr(def[1]) : col, dir: tr(dir === "asc" ? "ascending" : "descending") })]);
  };
  for (const col of [isPhone() ? "name" : null, "status", "abc", "owner", "segment", "lifecycle"]) if (col === "name" || S.gone.has(col)) { by(col, "asc"); by(col, "desc"); }
  const { col, dir } = sortState();
  by(col, dir);
  return list;
}
// A select that stands for a column with several values chosen shows "Several (n)".
function withMulti(key, options) {
  const col = SELECT_FACET[key];
  const n = col ? (S.f.multi[col] || []).length : 0;
  return n ? options.concat([["__multi", tr("Several ({n})", { n })]]) : options;
}
function selectValue(key) {
  const col = SELECT_FACET[key];
  return col && (S.f.multi[col] || []).length ? "__multi" : S.f[key];
}
// The selects are drawn once; their options follow the sort and the checklists.
function refreshSelects() {
  document.querySelectorAll("select[data-key]").forEach((s) => {
    const k = s.dataset.key;
    let opts = null;
    if (k === "sort") opts = sortOptions();
    else if (SELECT_FACET[k]) opts = withMulti(k, [...s.options].filter((o) => o.value !== "__multi").map((o) => [o.value, o.textContent]));
    if (opts) { s.innerHTML = ""; opts.forEach(([v, t]) => s.appendChild(el("option", { value: v, text: t }))); }
    s.value = selectValue(k);
  });
  document.querySelectorAll(".facet-btn").forEach((b) => { b.querySelector(".fb-l").textContent = facetValue(b.dataset.facetBtn); });
}
// Picking one value in a select clears that column's checklist, and back.
function multiPatch(patch) {
  const out = { ...patch };
  for (const [k, col] of Object.entries(SELECT_FACET)) {
    if (!(k in out)) continue;
    if (out[k] === "__multi") { delete out[k]; continue; }
    if (!("multi" in patch) && (S.f.multi[col] || []).length) out.multi = { ...(out.multi || S.f.multi), [col]: [] };
  }
  return out;
}
function activeFilterCount() {
  const m = S.f.multi || {};
  const multiOnly = ["segment"].filter((c) => (m[c] || []).length).length;
  const multiSel = Object.keys(SELECT_FACET).filter((k) => !S.f[k] && (m[SELECT_FACET[k]] || []).length).length;
  return FILTER_KEYS.filter((k) => S.f[k]).length + multiOnly + multiSel + (S.f.drill ? 1 : 0);
}
// What the list asks the server for, beyond the single-value filters.
function listParamsX(f, p) {
  const m = f.multi || {};
  if ((m.status || []).length) { p.statuses = m.status.slice(); delete p.status; }
  if ((m.abc || []).length) { p.abc_classes = m.abc.slice(); delete p.abc_class; }
  if ((m.lifecycle || []).length) { p.lifecycles = m.lifecycle.slice(); delete p.lifecycle_status; }
  if ((m.segment || []).length) { p.segments = m.segment.slice(); delete p.rfm_segment; }
  if ((m.owner || []).length) { p.owners = m.owner.slice(); delete p.client_owner; }
  if (f.contact) p.not_contacted = Number(f.contact);
  if (/\./.test(f.sort || "")) {
    const [col, dir] = f.sort.split(".");
    p.order_by = col; p.dir = dir; delete p.sort;
  }
  return p;
}
// v14: what is switched on, as one list — the filter bar shows these as pills
// instead of nine selects standing by in case they are wanted. One entry per
// thing in force, each able to take itself off.
function activeFilterPills() {
  const f = S.f, m = f.multi || {}, out = [];
  const clearSel = (k) => () => setFilter({ [k]: "" });
  const clearMulti = (col) => () => setFilter({ multi: { ...S.f.multi, [col]: [] } });
  // the single-value selects
  if (f.status) out.push({ label: tr("Status"), value: tr((STATUS_OPTIONS.find((o) => o[0] === f.status) || ["", f.status])[1]), clear: clearSel("status") });
  if (f.owner) out.push({ label: tr("Owner"), value: (ownerOptions().find((o) => o[0] === f.owner) || ["", f.owner])[1], clear: clearSel("owner") });
  if (f.type) out.push({ label: tr("Records"), value: tr((TYPES.find((t) => t[0] === f.type) || ["", f.type])[1]), clear: clearSel("type") });
  if (f.abc_class) out.push({ label: "ABC", value: f.abc_class, clear: clearSel("abc_class") });
  if (f.lifecycle_status) out.push({ label: tr("Lifecycle"), value: tr(f.lifecycle_status), clear: clearSel("lifecycle_status") });
  // the column checklists, where more than one value is chosen
  for (const col of ["status", ...FACETS]) {
    const v = m[col] || [];
    if (!v.length) continue;
    const def = LIST_COLS.find((c) => c[0] === col);
    out.push({ label: col === "abc" ? "ABC" : tr(def[1]), value: v.map((x) => facetLabel(col, x)).join(", "), clear: clearMulti(col) });
  }
  if (f.contact) out.push({ label: tr("Not contacted"), value: tr("{n}+ days", { n: f.contact }), clear: clearSel("contact") });
  if (f.drill && f.drill.label) {
    out.push({ label: tr("From insights"), value: f.drill.label,
      clear: () => { S.f.drill = null; S.f.offset = 0; renderToolbarValues(); loadList(); } });
  }
  return out;
}

function describeFiltersX() {
  const f = S.f, m = f.multi || {}, parts = [];
  for (const col of FACETS) {
    const v = m[col] || [];
    if (!v.length) continue;
    const def = LIST_COLS.find((c) => c[0] === col);
    parts.push(tr("{col}: {vals}", { col: tr(def[1]).toLowerCase(), vals: v.map((x) => facetLabel(col, x)).join(", ") }));
  }
  if (f.contact) parts.push(tr("not contacted in {n} days", { n: f.contact }));
  return parts;
}

/* ----------------------------------------------------------- the list table */
function listHeader() {
  const { col: sc, dir } = sortState();
  return el("tr", {}, LIST_COLS.map(([key, label, cls, , facet]) => {
    const on = sc === key;
    const text = key === "abc" ? "ABC" : tr(label) + (key === "spend" ? ", " + SUM_UNIT() : "");
    const m = facet ? (S.f.multi[facet] || []) : [];
    const selKey = facet && FACET_SELECT[facet];
    const filtered = !!(m.length || (selKey && S.f[selKey]) || (facet === "segment" && S.f.quick === "cannot"));
    return el("th", { scope: "col", class: [cls, on ? "sorted" : ""].join(" ").trim() || null, "aria-sort": on ? (dir === "asc" ? "ascending" : "descending") : null }, [
      el("div", { class: "th-in" }, [
        el("button", { type: "button", class: "th-sort", "data-sort": key, title: tr("Sort by {col}", { col: text }),
          onclick: () => sortBy(key) }, [text, el("span", { class: "arr", "aria-hidden": "true", text: on ? (dir === "asc" ? "↑" : "↓") : "↕" })]),
        facet ? el("button", { type: "button", class: "th-filter" + (filtered ? " on" : ""), "data-facet": facet, "aria-haspopup": "dialog",
          "aria-expanded": S.facet && S.facet.col === facet ? "true" : "false", "aria-label": tr("Filter {col}", { col: text }), title: tr("Filter {col}", { col: text }),
          onclick: (ev) => { ev.stopPropagation(); toggleFacet(facet, ev.currentTarget); } }, [el("span", { "aria-hidden": "true", text: "▾" })]) : null,
      ]),
    ]);
  }));
}
// Sorting or filtering from a header redraws the table; the keyboard stays on
// the same header button.
function headFocusKey() {
  const a = document.activeElement;
  if (!a || !a.closest || !a.closest("table.clients thead")) return null;
  return a.dataset.sort ? '[data-sort="' + a.dataset.sort + '"]' : a.dataset.facet ? '.th-filter[data-facet="' + a.dataset.facet + '"]' : null;
}
function restoreHeadFocus(sel) {
  if (!sel) return;
  const b = document.querySelector("table.clients thead " + sel);
  if (b) b.focus();
}
// Segment, Lifecycle and ABC have no select in the filter bar; where such a column is folded away (narrower screens, an
// iPad held upright) its button in the panel opens the same checklist. The styles show each one with its column gone.
function facetValue(col) {
  const n = (S.f.multi[col] || []).length, k = FACET_SELECT[col], v = k ? S.f[k] : "";
  return n ? tr("{n} chosen", { n }) : v ? facetLabel(col, v) : col === "segment" && S.f.quick === "cannot" ? trv("Cannot lose") : tr("All");
}
function segmentField() {
  const out = document.createDocumentFragment();
  for (const [col, label, cls] of [["status", tr("Several statuses"), "status-field"], ["segment", tr("Segment"), "seg-field"], ["lifecycle", tr("Lifecycle"), "life-field"], ["abc", "ABC", "abc-field"], ["owner", tr("Several owners"), "owner-field"]]) {
    out.append(el("div", { class: "field " + cls }, [el("span", { text: label }),
      el("button", { type: "button", class: "btn facet-btn", "data-facet-btn": col, "aria-haspopup": "dialog", "aria-label": tr("Filter {col}", { col: label }),
        onclick: (ev) => { ev.stopPropagation(); toggleFacet(col, ev.currentTarget); } }, [el("span", { class: "fb-l", text: facetValue(col) }), el("span", { "aria-hidden": "true", text: "▾" })])]));
  }
  return out;
}
function contactCell(r) {
  return el("td", { class: "col-contact num" + (r.last_contact_on ? "" : " muted"), title: r.last_contact_on ? [channelLabel(r.last_contact_channel), who(r.last_contact_by)].filter(Boolean).join(" · ") : null,
    text: r.last_contact_on ? fmtDate(r.last_contact_on) : tr("never") });
}

/* ------------------------------------------------------------ the checklist */
function facetLabel(col, v) {
  if (col === "status") return tr((STATUS[v] || { label: v }).label);
  if (col === "owner") {
    const r = ((S.ref && S.ref.sales_reps) || []).find((x) => x.label === v);
    return r && !r.active ? tr("{label} (left)", { label: who(v) }) : who(v);
  }
  if (col === "abc") return v;
  return trv(v);
}
// What is chosen now, in the checklist's values.
function facetChosen(col, values) {
  const m = S.f.multi[col] || [];
  if (m.length) return new Set(m);
  const k = FACET_SELECT[col], v = k ? S.f[k] : "";
  const all = values.map((x) => x.value);
  if (col === "segment" && S.f.quick === "cannot") return new Set(all.filter((x) => x === "Cannot lose"));
  if (!v) return new Set(all);
  if (col === "status" && v === "done") return new Set(all.filter((x) => x === "clean" || x === "checked"));
  if (col === "owner") {
    const reps = (S.ref && S.ref.sales_reps) || [];
    if (v === "__unassigned") return new Set(all.filter(isShared));
    if (v === "__assignable") return new Set(all.filter((x) => reps.some((r) => r.label === x && r.active) && !isShared(x)));
    if (v === "__orphaned") return new Set(all.filter((x) => reps.some((r) => r.label === x && !r.active)));
  }
  return new Set(all.filter((x) => x === v));
}
async function loadFacet(col) {
  const p = listParams();
  for (const k of ["sort", "order_by", "dir", "limit", "offset"]) delete p[k];
  const r = await call("facets", { ...p, column: col });
  return (r.values || []).filter((x) => !blank(x.value));
}
function toggleFacet(col, anchor) {
  if (S.facet && S.facet.col === col) { closeFacet(); return; }
  openFacet(col, anchor);
}
function facetLayer(f) {
  f.layer = kitLayer($("#facet-wrap"), { inside: $("#facet-pop"), scrim: $("#facet-wrap .box-scrim"), remove: false, fallback: () => shownAnchor(f) || f.back(),
    canClose: () => { closeFacet(); return false; }, onClose: () => { if (S.facet === f) closeFacet(true); } });
  facetStep(f);
}
// From the bottom of a phone the checklist is a step of the history, as the panel it lies over: Back closes it alone.
function facetStep(f) {
  if (!!f.step === isPhone()) return;
  f.step = isPhone();
  if (f.step) pushOverlay("facet"); else popOverlay("facet");
}
MQ_PHONE.addEventListener("change", () => { if (S.facet && !S.filterPanel) facetStep(S.facet); });      // with the panel under it: redrawFilters
async function openFacet(col, anchor) {
  const f = { col, anchor, back: opener(), step: !!(S.facet && S.facet.step), values: [], chosen: new Set(), q: "" };
  closeFacet(true, true);                            // one that was open leaves its step to this one
  S.facet = f;
  renderFacet();
  facetLayer(f);
  readFacet(f);
}
async function readFacet(f) {
  Object.assign(f, { loading: true, error: null });
  renderFacet();
  try {
    f.values = await loadFacet(f.col);
    f.chosen = facetChosen(f.col, f.values);
  } catch (e) { f.error = e.message; }
  if (S.facet !== f) return;
  f.loading = false;
  renderFacet();
  const first = $("#facet-pop input[type=search], #facet-pop input[type=checkbox], #facet-pop .err-box button");
  if (first) first.focus();
}
// quiet: the focus is left alone. noStep: its step of the history is gone already, or goes with the panel's.
function closeFacet(quiet, noStep) {
  const f = S.facet;
  S.facet = null;
  if (f && f.layer) f.layer.close(false);
  const wrap = $("#facet-wrap");
  if (wrap) { wrap.remove(); toastPlace(); }
  document.querySelectorAll(".th-filter[aria-expanded=true]").forEach((b) => b.setAttribute("aria-expanded", "false"));
  if (!quiet && f && f.anchor) {
    const again = shownAnchor(f) || f.back();
    if (again) again.focus();
  }
  if (f && f.step && !noStep) popOverlay("facet");
}
// One value goes to the filter bar's select when it has one; several stay a
// checklist; all of them is no filter at all.
function applyFacet(col, chosen, all) {
  const vals = [...chosen];
  const selKey = FACET_SELECT[col];
  const multi = { ...S.f.multi, [col]: [] };
  const patch = {};
  if (selKey) patch[selKey] = "";
  if (col === "segment" && S.f.quick === "cannot") patch.quick = "";
  if (vals.length && vals.length < all.length) {
    const one = vals.length === 1 ? vals[0] : null;
    if (one && col === "owner" && isShared(one)) patch.owner = "__unassigned";
    else if (one && selKey && (col !== "lifecycle" || LIFECYCLES.includes(one))) patch[selKey] = one;
    else multi[col] = vals;
  }
  patch.multi = multi;
  setFilter(patch);
}
function facetBody(f, done) {
  const def = LIST_COLS.find((c) => c[0] === f.col);
  const title = f.col === "abc" ? "ABC" : tr(def[1]);
  if (f.loading) return [el("p", { class: "muted fp-msg", text: tr("Loading the values…") })];
  if (f.error) return [stateBox("error", f.error, { label: tr("Try again"), run: () => readFacet(f) })];
  if (!f.values.length) return [el("p", { class: "muted fp-msg", text: tr("No values under these filters.") })];
  const q = f.q.trim().toLowerCase();
  const shown = f.values.filter((x) => !q || facetLabel(f.col, x.value).toLowerCase().includes(q) || String(x.value).toLowerCase().includes(q));
  const allOn = shown.length > 0 && shown.every((x) => f.chosen.has(x.value));
  const redraw = renderFacet, kids = [];
  if (f.values.length > 7) {
    kids.push(el("input", { type: "search", class: "fp-q", placeholder: tr("Search the values"), "aria-label": tr("Search the values"), value: f.q,
      oninput: (e) => { f.q = e.target.value; redraw(); } }));
  }
  kids.push(el("label", { class: "fp-row fp-all" }, [
    el("input", { type: "checkbox", checked: allOn ? true : null, onchange: (e) => { shown.forEach((x) => (e.target.checked ? f.chosen.add(x.value) : f.chosen.delete(x.value))); redraw(); } }),
    el("span", { text: tr("Select all") })]));
  kids.push(el("div", { class: "fp-list", role: "group", "aria-label": title }, shown.length ? shown.map((x) => el("label", { class: "fp-row", "data-value": x.value }, [
    el("input", { type: "checkbox", value: x.value, checked: f.chosen.has(x.value) ? true : null,
      onchange: (e) => { if (e.target.checked) f.chosen.add(x.value); else f.chosen.delete(x.value); redraw(); } }),
    el("span", { class: "fp-l", text: facetLabel(f.col, x.value) }),
    el("span", { class: "fp-n", text: String(x.count) }),
  ])) : [el("p", { class: "muted fp-msg", text: tr("Nothing matches.") })]));
  kids.push(el("div", { class: "fp-actions" }, [
    el("button", { type: "button", class: "btn sm primary", "data-act": "fp-apply", disabled: f.chosen.size ? null : true,
      onclick: () => { applyFacet(f.col, f.chosen, f.values.map((x) => x.value)); done(); }, text: tr("Apply") }),
    el("button", { type: "button", class: "btn sm subtle", "data-act": "fp-clear",
      onclick: () => { applyFacet(f.col, new Set(f.values.map((x) => x.value)), f.values.map((x) => x.value)); done(); }, text: tr("Clear filter") }),
  ]));
  return kids;
}
// The button that opened the checklist, or the column's other one after the list redrew or the window turned: in the open
// panel its button there, else its heading; with none in sight, the panel's close or the button of the panel it has moved into.
function shownAnchor(f) {
  const seen = (n) => !!n && n.isConnected && n.getClientRects().length > 0;
  return (S.filterPanel ? [f.anchor, $('#filters [data-facet-btn="' + f.col + '"]'), $("#filters .close")]
    : [f.anchor, $('.th-filter[data-facet="' + f.col + '"]'), $(".filters-toggle")]).find(seen) || null;
}
// Drawn again in its place: the keyboard stays on the same box or in the search, with its cursor, and the list where it was.
function renderFacet() {
  const f = S.facet;
  if (!f) return;
  let pop = $("#facet-pop");
  const a = pop && pop.contains(document.activeElement) ? document.activeElement : null, row = a && a.closest(".fp-row"), list = pop && pop.querySelector(".fp-list");
  const key = !a ? null : a.classList.contains("fp-q") ? ".fp-q" : !row ? null : row.classList.contains("fp-all") ? ".fp-all input" : '.fp-row[data-value="' + CSS.escape(row.dataset.value || "") + '"] input';
  const caret = key === ".fp-q" ? [a.selectionStart, a.selectionEnd] : null, down = list ? list.scrollTop : 0;
  if (!pop) {
    pop = el("div", { id: "facet-pop", class: "facet-pop", role: "dialog", "aria-modal": "true" });
    document.body.appendChild(el("div", { id: "facet-wrap", class: "box-wrap" }, [el("div", { class: "box-scrim" }), pop]));
    toastPlace();                                    // the lines that stay make room for it, and it for them
  }
  const def = LIST_COLS.find((c) => c[0] === f.col);
  const title = f.col === "abc" ? "ABC" : tr(def[1]);
  pop.setAttribute("aria-label", tr("Filter {col}", { col: title }));
  pop.innerHTML = "";
  pop.append(el("div", { class: "fp-head" }, [el("h2", { class: "h2", text: title }),
    el("button", { class: "btn subtle close", type: "button", "aria-label": tr("Close"), onclick: () => closeFacet(), text: "×" })]),
    ...facetBody(f, () => closeFacet()));
  const btn = shownAnchor(f);
  if (btn && btn.matches(".th-filter, .facet-btn")) btn.setAttribute("aria-expanded", "true");
  placeUnder(pop, btn);
  if (down && pop.querySelector(".fp-list")) pop.querySelector(".fp-list").scrollTop = down;
  const n = key && pop.querySelector(key);
  if (n) n.focus({ preventScroll: true });
  if (n && caret) n.setSelectionRange(...caret);
}
// A small box under the button that opened it, inside the window; over it when there is more room there. On a phone the
// styles put it at the bottom of the window, as every other box (css/forms.css). Clear of the lines that stay (freeHeight, app.js):
// where neither side of the button has the room, it takes the window's height above them.
function placeUnder(box, at) {
  if (!at || isPhone()) { box.removeAttribute("style"); return; }
  const r = at.getBoundingClientRect(), w = box.offsetWidth, h = freeHeight(), below = h - r.bottom - 16, above = Math.min(r.top, h) - 16, up = below < 280 && above > below, room = up ? above : below;
  const set = (p) => Object.assign(box.style, { left: Math.max(8, Math.min(r.left, document.documentElement.clientWidth - w - 8)) + "px", bottom: "auto", ...p });
  if (room < 240) set({ top: "8px", maxHeight: h - 16 + "px" });
  else if (up) set({ top: "auto", bottom: window.innerHeight - r.top + 4 + "px", maxHeight: room + "px" });
  else set({ top: r.bottom + 4 + "px", maxHeight: room + "px" });
}
// The window made lower by a phone's keyboard, turned or scrolled, or a line that stays: what is open is put in its place
// again, never drawn anew, so what is typed in it stays.
function placeBoxes() {
  if (S.facet) placeUnder($("#facet-pop"), shownAnchor(S.facet));
  placeFilters();
}
window.addEventListener("resize", placeBoxes);
window.addEventListener("scroll", placeBoxes, { passive: true });

/* -------------------------------------------------------------- my clients */
// A login linked to a sales rep label opens on its own clients, once per
// session; the shortcut stays for switching back.
function myClientsDefault() {
  const rep = S.ref && S.ref.my_rep;
  if (!rep || !S.session) return false;
  const tag = String(S.session.token || "").slice(0, 12);
  let seen = null;
  try { seen = sessionStorage.getItem("crm_mine_default"); } catch (e) { /* storage blocked */ }
  if (seen === tag) return false;
  try { sessionStorage.setItem("crm_mine_default", tag); } catch (e) { /* storage blocked */ }
  if (S.f.quick || S.f.q || S.f.drill || activeFilterCount()) return false;
  S.f.quick = "mine";
  return true;
}

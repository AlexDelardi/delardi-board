/* ===========================================================================
   The filter panel of the list: the sort, the groups with their live counts, the
   price range, "Clear filters" and "Show N". It stands on openPanel (floor.js). The filters themselves
   (their address and what is asked of the service) are app.js.
   ========================================================================= */
Object.assign(RU, {
  "Show {n}": "Показать: {n}",
  "Updating…": "Обновляем…",
  "Could not count. Retry": "Не удалось посчитать. Повторить",
  "Price, so'm": "Цена, сум",
  "from": "от",
  "to": "до",
  "Stone type": "Вид камня",
  "Unspecified": "Не указано",
  "Only models with key details still TBC": "Только модели, где не хватает ключевых данных",
});

const V2_GROUP_ORDER = ["availability", "category", "types", "sizes", "brands", "collections", "materials", "stone_presence", "stone_types", "movements", "case_diameters_mm", "genders"];
const V2_GROUP_LABEL = { availability: "Stock", category: "Category", types: "Retail category", sizes: "Size", brands: "Brands", collections: "Collection", materials: "Metal", stone_presence: "Stones", stone_types: "Stone type", movements: "Movement", case_diameters_mm: "Case size, mm", genders: "Gender" };
/* ------------------------------------------------------------ filter sheet */
// However the panel goes. Closing is an edit too: the token goes up, so an answer still on its way is ignored.
function sheetClosed() {
  S.sheetSeq = (S.sheetSeq || 0) + 1; S.sheetState = null; S.sheetEls = null; S.sheetAt = null;
  S.sheet = null; S.sheetF = null; clearTimeout(S.sheetT);
}
// "Show N": the panel goes and the list opens on its filters; the focus is on Filters again when the list is drawn.
function applySheet() {
  const h = listHashV2(S.sheet);
  S.panel.close(false, "page");
  Promise.resolve(layerClosed(h)).then(() => { const b = $("#scope-filters"); if (b && !S.panel && document.activeElement === document.body) b.focus({ preventScroll: true }); });
}

function v2FacetLabel(key, value, meta) {
  if (key === "availability") return availName(value);
  if (key === "stone_presence") return nmL(PRESENCE_NAMES, value);
  if (key === "category") return catName(value);
  if (key === "types") return typeName(value, true);
  if (key === "genders") return tr(GENDERS[value] || value);
  if (key === "materials") return nm(METAL_NAMES, value);
  if (key === "stone_types") return nm(STONE_NAMES, value);
  if (key === "movements") return nm(MOVEMENT_NAMES, value);
  if (key === "collections") return value && value.collection ? value.collection : String(value);
  if (key === "sizes") return meta && meta.value ? meta.value : tr("Size");
  if (key === "case_diameters_mm") return value === "unspecified" ? tr("Unspecified") : (value + " " + (LANG === "ru" ? "мм" : "mm"));
  return String(value);
}
function v2IsSelected(o, key, value) {
  if (key === "availability") return o.availability === value;
  if (key === "stone_presence") return o.stone_presence === value;
  if (key === "category") return o.category === value;
  if (key === "collections") return o.collections.some((c) => c.brand === value.brand && c.collection === value.collection);
  if (key === "case_diameters_mm") return value === "unspecified" ? o.case_unspecified : o.case_diameters_mm.includes(value);
  return (o[key] || []).includes(value);
}
function v2Toggle(o, key, value) {
  if (key === "availability") { o.availability = value; o.availSet = true; o.availChosen = true; return; }
  if (key === "stone_presence") { o.stone_presence = o.stone_presence === value ? null : value; return; }
  if (key === "category") { o.category = o.category === value ? null : value; return; }
  if (key === "collections") {
    const has = o.collections.some((c) => c.brand === value.brand && c.collection === value.collection);
    o.collections = has ? o.collections.filter((c) => !(c.brand === value.brand && c.collection === value.collection)) : [...o.collections, value];
    return;
  }
  if (key === "case_diameters_mm") {
    if (value === "unspecified") { o.case_unspecified = !o.case_unspecified; return; }
    o.case_diameters_mm = o.case_diameters_mm.includes(value) ? o.case_diameters_mm.filter((x) => x !== value) : [...o.case_diameters_mm, value];
    return;
  }
  const arr = o[key] || [];
  o[key] = arr.includes(value) ? arr.filter((x) => x !== value) : [...arr, value];
}

// The filter sheet (U1-3, slice 6.0). Every edit (a chip, a price keystroke, the tick, Clear filters, opening the sheet)
// raises the request token at once, so an answer on its way is ignored whether it succeeded or failed; the counts are
// asked again after one pause, the same for every edit. An answer updates the counts, the chips and the button in place:
// the price fields, the focus, the caret and the sheet's scroll are never rebuilt. The button is off ("Updating…") from
// the first keystroke or tap of an edit until the count for that edit is in; after a failed or unreadable count it reads
// "Could not count. Retry" and a tap asks again without applying.
const SHEET_DELAY = 300;
// group: the part of the panel it opens at, "brand" or "category" (the shortcuts above the grid); none: from its top.
const SHEET_GROUP = { brand: "brands", category: "category" };
function openFilters(group) {
  searchNow();   // a search still waiting goes first: the panel opens on it, and closing the panel keeps it
  S.sheet = toV2(S.list.f); S.sheetF = null; S.sheetTotal = null; S.sheetTyped = {}; S.sheetState = "busy"; S.sheetAt = SHEET_GROUP[group] || null;
  S.sheetBox = el("div", { class: "panel sheet", role: "dialog", "aria-modal": "true" });
  renderSheetV2();
  openPanel(S.sheetBox, { opener: "#scope-" + (SHEET_GROUP[group] ? group : "filters"), closed: sheetClosed });
  sheetEdited(true);
}
// The groups come with the first count: the panel then goes to the one asked for, its chosen option (else its first) in
// focus, unless the person has begun with something else meanwhile.
function sheetGoTo(groups) {
  const g = groups.get(S.sheetAt), box = S.sheetEls.scroll, act = document.activeElement;
  S.sheetAt = null;
  if (!g || !g.isConnected || box.scrollTop > 0 || (box.contains(act) && act !== box)) return;
  (g.querySelector(".chip[aria-pressed=true]") || g.querySelector(".chip")).focus({ preventScroll: true });
  box.scrollTop = g.offsetTop - box.offsetTop;
}
function sheetEdited(now) {
  if (!S.sheet) return;
  if (!now) S.sheetAt = null;
  S.sheetSeq = (S.sheetSeq || 0) + 1; S.sheetState = "busy";
  clearTimeout(S.sheetT); S.sheetT = setTimeout(fetchFacets, now ? 0 : SHEET_DELAY);
  syncSheetV2();
}
async function fetchFacets() {
  if (!S.sheet) return;
  const token = S.sheetSeq;
  let d = null;
  try { d = await call("facets", v2Req(S.sheet, { limit: 1, offset: 0 })); } catch (e) { d = null; }
  if (token !== S.sheetSeq || !S.sheet) return;   // an edit came after this request: its answer, good or bad, is not the sheet's
  // An answer that cannot be read is a failed count, never a zero.
  if (!d || typeof d !== "object" || typeof d.total !== "number" || !Number.isFinite(d.total)) { S.sheetState = "error"; syncSheetV2(); return; }
  S.sheetF = d; S.sheetTotal = d.total; S.sheetState = "ready";
  for (const fct of d.facets || []) if (fct.key === "sizes") for (const op of fct.options || []) if (op.metadata && op.metadata.value) S.sizeLabels[op.value] = op.metadata.value;
  if (d.normalised_filters) {
    // The server's normal form of the filters, written into the filters in place. Kept as the page's own: the sort,
    // whether the availability was chosen, and the prices as typed.
    const o = S.sheet, n = d.normalised_filters, e = emptyV2();
    for (const k of Object.keys(e)) {
      if (["sort", "availSet", "availChosen", "price_min_uzs", "price_max_uzs"].includes(k)) continue;
      o[k] = k in n && n[k] != null ? n[k] : e[k];
    }
  }
  syncSheetV2();
}
const sheetAmt = (v) => { const n = Number(String(v).replace(/[^\d]/g, "")); return Number.isFinite(n) && n > 0 ? n : null; };
// Puts the given nodes into the parent in this order. What goes is taken out first and what is new is put in; a node
// that stays is not moved (moving a node in focus sends the focus to the page). Should the order itself change, the
// others are moved around the node holding the focus, never that node.
function placeKids(parent, kids) {
  const want = new Set(kids);
  for (const c of [...parent.children]) if (!want.has(c)) c.remove();
  const act = document.activeElement;
  kids.forEach((k, i) => {
    const at = parent.children[i];
    if (at === k) return;
    if (k.parentNode !== parent) { parent.insertBefore(k, at || null); return; }
    if (act && k.contains(act)) { while (parent.children[i] !== k) parent.appendChild(parent.children[i]); return; }
    parent.insertBefore(k, at);
  });
}
function renderSheetV2() {
  const o = S.sheet;
  if (!o) return;
  const grp = (label, kids) => el("div", { class: "grp" }, [el("div", { class: "lbl", text: label }), kids]);
  const groups = [];
  // Sort, first. Not a filter: it changes no count.
  const sortRow = el("div", { class: "chiprow" }, sortsShown().map(([k, l]) => {
    const c = el("button", { class: "chip", type: "button", "aria-pressed": "false", onclick: () => { if (S.sheet) { S.sheet.sort = k; S.sheetAt = null; syncSheetV2(); } } }, [tr(l)]);
    c.dataset.sort = k; return c;
  }));
  groups.push(grp(tr("Sort"), sortRow));
  const facetHost = el("div", { class: "facet-groups" });
  facetHost._g = new Map();
  groups.push(facetHost);
  const typed = S.sheetTyped || (S.sheetTyped = {});
  const price = (k, ph) => el("input", { type: "text", inputmode: "numeric", placeholder: tr(ph), value: typed[k] != null ? typed[k] : (o[k] || ""), "aria-label": tr("Price, so'm") + " " + tr(ph),
    oninput: (e) => { if (!S.sheet) return; S.sheetTyped[k] = e.target.value; S.sheet[k] = sheetAmt(e.target.value); sheetEdited(); } });
  const pmin = price("price_min_uzs", "from"), pmax = price("price_max_uzs", "to");
  groups.push(grp(tr("Price, so'm"), el("div", { class: "range" }, [pmin, el("span", { text: "–" }), pmax])));
  let tick = null;
  if (canManage()) {
    tick = el("input", { type: "checkbox", checked: o.incomplete ? "checked" : null, onchange: (e) => { if (!S.sheet) return; S.sheet.incomplete = e.target.checked; sheetEdited(); } });
    groups.push(el("div", { class: "grp" }, [el("label", { class: "check" }, [tick, tr("Only models with key details still TBC")])]));
  }
  const clearAll = () => {
    const c = S.sheet; if (!c) return;
    S.sheet = { ...emptyV2(), availability: defaultAvail(""), sort: c.sort };      // the search goes too, as in every tool; Show applies it
    S.sheetTyped = {}; pmin.value = ""; pmax.value = "";
    sheetEdited();
  };
  const goBtn = el("button", { class: "btn primary", type: "button", onclick: () => {
    if (!S.sheet) return;
    if (S.sheetState === "error") { sheetEdited(true); return; }   // Retry: asks again, applies nothing
    if (S.sheetState !== "ready") return;                           // off while a count runs
    if (S.sheet.availChosen) chooseAvail(S.sheet.availability);
    applySheet();
  } });
  const said = el("span", { class: "sr-only", role: "status", "aria-live": "polite" });   // the button's words, said politely
  const scroll = el("div", { class: "scroll" }, groups);
  S.sheetBox.setAttribute("aria-label", tr("Filters"));
  S.sheetBox.replaceChildren(panelHead(tr("Filters")), scroll,
    el("footer", {}, [el("button", { class: "btn", type: "button", onclick: clearAll, text: tr("Clear filters") }), goBtn, said]));
  S.sheetEls = { sortRow, facetHost, tick, goBtn, said, scroll };
  syncSheetV2();
}
// How many designs "Show N" opens. The client's list of everything leaves the sold-out ones out (list.js forView): their
// number comes with the same answer. The numbers on the options cannot be put right the same way, and are staff's only.
function sheetCount(o) {
  if (!S.client || foldsOn() || o.availability !== "all") return S.sheetTotal;   // folds: the service left them out (offered)
  const stock = ((S.sheetF && S.sheetF.facets) || []).find((f) => f.key === "availability"), out = stock && (stock.options || []).find((op) => op.value === "out");
  return Math.max(0, S.sheetTotal - (out ? out.count : 0));
}
// Brings the open sheet up to date in place: the facet groups and their chips (kept by option, so a chip in focus stays),
// the sort, the tick and the button. The price fields are left as typed.
function syncSheetV2() {
  const o = S.sheet, els = S.sheetEls;
  if (!o || !els) return;
  for (const c of els.sortRow.children) c.setAttribute("aria-pressed", o.sort === c.dataset.sort ? "true" : "false");
  if (els.tick && els.tick.checked !== !!o.incomplete) els.tick.checked = !!o.incomplete;
  const facets = (S.sheetF && S.sheetF.facets) || [];
  const byKey = {}; for (const f of facets) byKey[f.key] = f;
  const host = els.facetHost, want = [];
  for (const key of V2_GROUP_ORDER) {
    const f = byKey[key];
    if (!f || !f.applicable || !(f.options || []).length) continue;
    // An option with nothing behind it is not offered, and a group left with none goes with it.
    // A chosen option stays, even at 0, so it can be taken off.
    // Sold out is not the client's (app.js isAvail).
    const shown = f.options.filter((op) => (op.count > 0 || v2IsSelected(o, key, op.value)) && !(S.client && key === "availability" && op.value === "out"));
    if (!shown.length) continue;
    let g = host._g.get(key);
    if (!g) {
      g = el("div", { class: "grp" }, [el("div", { class: "lbl", text: tr(V2_GROUP_LABEL[key] || key) }), el("div", { class: "chiprow" })]);
      g._c = new Map(); host._g.set(key, g);
    }
    const row = g.lastChild;
    placeKids(row, shown.map((op) => {
      const id = JSON.stringify(op.value);
      let c = g._c.get(id);
      if (!c) {
        const value = op.value;
        c = el("button", { class: "chip", type: "button", onclick: () => { if (!S.sheet) return; v2Toggle(S.sheet, key, value); sheetEdited(); } }, [el("span", {}), S.client ? null : el("span", { class: "cnt" })]);
        g._c.set(id, c);
      }
      const on = v2IsSelected(o, key, op.value);
      c.setAttribute("aria-pressed", on ? "true" : "false");
      if (op.disabled && !on) c.setAttribute("aria-disabled", "true"); else c.removeAttribute("aria-disabled");
      const label = v2FacetLabel(key, op.value, op.metadata);
      if (c.firstChild.textContent !== label) c.firstChild.textContent = label;
      const cnt = $(".cnt", c);
      if (cnt && cnt.textContent !== String(op.count)) cnt.textContent = String(op.count);
      return c;
    }));
    want.push(g);
  }
  placeKids(host, want);
  if (S.sheetAt && S.sheetState === "ready") sheetGoTo(host._g);
  const b = els.goBtn, st = S.sheetState || "busy";
  b.dataset.state = st;
  const text = st === "busy" ? tr("Updating…") : st === "error" ? tr("Could not count. Retry") : tr("Show {n}", { n: sheetCount(o) });
  if (b.textContent !== text) b.textContent = text;
  if (els.said.textContent !== text) els.said.textContent = text;
  if (st === "busy") b.setAttribute("aria-disabled", "true"); else b.removeAttribute("aria-disabled");
}

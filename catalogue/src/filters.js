/* ===========================================================================
   The filter panel of the list: the groups with their live counts, the price
   range, the sort on a phone, "Clear all" and "Show N". The filters themselves
   (their address and what is asked of the service) are app.js.
   ========================================================================= */
Object.assign(RU, {
  "Show {n}": "Показать: {n}",
  "Updating…": "Обновление…",
  "Could not count. Retry": "Не удалось посчитать. Повторить",
  "Price, so'm": "Цена, сум",
  "from": "от",
  "to": "до",
  "Only models with key details still TBC": "Только модели, где не хватает ключевых данных",
});

const V2_GROUP_ORDER = ["availability", "category", "types", "sizes", "brands", "collections", "materials", "stone_presence", "stone_types", "movements", "case_diameters_mm", "genders"];
const V2_GROUP_LABEL = { availability: "Stock", category: "Category", types: "Retail category", sizes: "Size", brands: "Brands", collections: "Collection", materials: "Metal", stone_presence: "Stones", stone_types: "Stone type", movements: "Movement", case_diameters_mm: "Case size, mm", genders: "Gender" };
/* ------------------------------------------------------------ filter sheet */
function closeSheet(silent, navHash) {
  // closing is an edit too: the token goes up, so an answer still on its way is ignored
  S.sheetSeq = (S.sheetSeq || 0) + 1; S.sheetState = null; S.sheetEls = null;
  S.sheet = null; S.sheetF = null; clearTimeout(S.sheetT); $("#layer").innerHTML = "";
  layerClosed(navHash);
  if (!silent) { const b = $(".listbar .btn"); if (b) b.focus(); }
}
document.addEventListener("keydown", (e) => { if (e.key === "Escape" && S.sheet && !document.querySelector("#kit-menu")) closeSheet(); });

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

// The filter sheet (U1-3, slice 6.0). Every edit (a chip, a price keystroke, the tick, Clear all, opening the sheet)
// raises the request token at once, so an answer on its way is ignored whether it succeeded or failed; the counts are
// asked again after one pause, the same for every edit. An answer updates the counts, the chips and the button in place:
// the price fields, the focus, the caret and the sheet's scroll are never rebuilt. The button is off ("Updating…") from
// the first keystroke or tap of an edit until the count for that edit is in; after a failed or unreadable count it reads
// "Could not count. Retry" and a tap asks again without applying.
const SHEET_DELAY = 300;
function openSheetV2(f) {
  // busy from the first frame: a sheet closed by the back gesture may have left its last state ("error") behind
  S.sheet = toV2(f); S.sheetF = null; S.sheetTotal = null; S.sheetTyped = {}; S.sheetState = "busy";
  layerOpened(); renderSheetV2(); sheetEdited(true);
}
function sheetEdited(now) {
  if (!S.sheet) return;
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
  const layer = $("#layer");
  layer.innerHTML = ""; S.sheetEls = null;
  if (!o) return;
  const grp = (label, kids) => el("div", { class: "grp" }, [el("div", { class: "lbl", text: label }), kids]);
  const groups = [];
  // Sort (phone only), first. Not a filter: it changes no count.
  const sortRow = el("div", { class: "chiprow" }, sortsShown().map(([k, l]) => {
    const c = el("button", { class: "chip", type: "button", "aria-pressed": "false", onclick: () => { if (S.sheet) { S.sheet.sort = k; syncSheetV2(); } } }, [tr(l)]);
    c.dataset.sort = k; return c;
  }));
  groups.push(el("div", { class: "phone-only" }, [grp(tr("Sort"), sortRow)]));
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
    S.sheet = { ...emptyV2(), availability: defaultAvail(c.q), q: c.q, sort: c.sort };
    S.sheetTyped = {}; pmin.value = ""; pmax.value = "";
    sheetEdited();
  };
  const goBtn = el("button", { class: "btn primary", type: "button", onclick: () => {
    if (!S.sheet) return;
    if (S.sheetState === "error") { sheetEdited(true); return; }   // Retry: asks again, applies nothing
    if (S.sheetState !== "ready") return;                           // off while a count runs
    if (S.sheet.availChosen) chooseAvail(S.sheet.availability);
    const h = listHashV2(S.sheet); closeSheet(true, h);
  } });
  const said = el("span", { class: "sr-only", role: "status", "aria-live": "polite" });   // the button's words, said politely
  const sheet = el("div", { class: "sheet", role: "dialog", "aria-modal": "true", "aria-label": tr("Filters") }, [
    el("header", {}, [el("h2", { text: tr("Filters") }), el("button", { class: "btn", type: "button", onclick: () => closeSheet(), text: tr("Close") })]),
    el("div", { class: "scroll" }, groups),
    el("footer", {}, [el("button", { class: "btn", type: "button", onclick: clearAll, text: tr("Clear all") }), goBtn, said]),
  ]);
  layer.append(el("div", { class: "sheet-scrim", onclick: () => closeSheet() }), sheet);
  S.sheetEls = { sortRow, facetHost, tick, goBtn, said };
  syncSheetV2();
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
    const shown = f.options.filter((op) => op.count > 0 || v2IsSelected(o, key, op.value));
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
        c = el("button", { class: "chip", type: "button", onclick: () => { if (!S.sheet) return; v2Toggle(S.sheet, key, value); sheetEdited(); } }, [v2FacetLabel(key, op.value, op.metadata), el("span", { class: "cnt" })]);
        g._c.set(id, c);
      }
      const on = v2IsSelected(o, key, op.value);
      c.setAttribute("aria-pressed", on ? "true" : "false");
      if (op.disabled && !on) c.setAttribute("aria-disabled", "true"); else c.removeAttribute("aria-disabled");
      const label = v2FacetLabel(key, op.value, op.metadata);
      if (c.firstChild.textContent !== label) c.firstChild.textContent = label;
      if (c.lastChild.textContent !== String(op.count)) c.lastChild.textContent = String(op.count);
      return c;
    }));
    want.push(g);
  }
  placeKids(host, want);
  const b = els.goBtn, st = S.sheetState || "busy";
  b.dataset.state = st;
  const text = st === "busy" ? tr("Updating…") : st === "error" ? tr("Could not count. Retry") : tr("Show {n}", { n: S.sheetTotal });
  if (b.textContent !== text) b.textContent = text;
  if (els.said.textContent !== text) els.said.textContent = text;
  if (st === "busy") b.setAttribute("aria-disabled", "true"); else b.removeAttribute("aria-disabled");
}

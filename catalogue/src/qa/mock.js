// A stand-in for catalogue-api: invented models, invented references and
// invented prices, so the checks run offline. Nothing here is real stock.
const crypto = require("crypto");
let V2 = true;                  // the server's filter engine is on; setV2(false) answers filter_version 1 (the setting off)
function setV2(v) { V2 = !!v; }
let GONE = [];                 // designs the list by ids no longer returns (hidden after the filter was built)
function setGone(ids) { GONE = ids || []; }
// The filter sheet's count answers as the checks direct them (U1-3). Held, each facets call waits until a check lets it
// go, in any order; it then answers as the server would ("ok"), fails ("fail": a 500), comes back unreadable
// ("unreadable": 200 with a body that is not JSON) or never comes ("offline"). `edit` changes the answer before it goes
// (a total to tell answers apart, filters the server tidied). failFacets(n, how) spoils the next n calls without holding.
const HOLD = { on: false, waiting: [], spoil: [] };
function holdFacets(on) { HOLD.on = !!on; if (!on) for (const w of HOLD.waiting.splice(0)) w.go({ how: "ok" }); }
function facetsWaiting() { return HOLD.waiting.map((w) => w.body); }
function releaseFacets(i, how = "ok", edit) {
  const w = HOLD.waiting.splice(i, 1)[0];
  if (!w) throw new Error("releaseFacets: no facets call waiting at " + i);
  w.go({ how, edit });
}
function failFacets(n, how = "fail") { HOLD.spoil = Array(n).fill(how); }
function facetsGate(body) {
  if (body.action !== "facets") return Promise.resolve({ how: "ok" });
  if (HOLD.spoil.length) return Promise.resolve({ how: HOLD.spoil.shift() });
  if (!HOLD.on) return Promise.resolve({ how: "ok" });
  return new Promise((go) => HOLD.waiting.push({ body, go }));
}
// Held pieces (22 Dec 2026). setHeld("new"): the invented HD designs are there and the service is the one that knows them
// (capabilities.held_reasons; `held` on every row, the reasons only when asked). setHeld("old"): the same designs behind a
// service from before, which says nothing of them. setHeld(false): neither. A service from before refuses held_reasons in the
// filter calls (400), as catalogue-api's filter-v2.ts does with every key it does not know.
let HELD = false;
// Reserved and Marketing (25 Dec 2026). setPieces(true), after setHeld("new"): the service is catalogue-api v25, which knows
// the pieces one by one (piece_states), the three labels as filters and set_piece_state. The pieces are made from the counts of
// each HD colour, plus one in stock where the colour is; set_piece_state changes a piece and the counts with it.
// o.change: v27, which says piece_change: a reservation can be changed.
let PIECES = false, REFUSE = null, CAN_RESERVE = true, CAN_SELL = false, CAN_CHANGE = false, changes = 0;
const { nameOf: crmName } = require("./crm");
const mayReserve = (on) => { CAN_RESERVE = on; };   // the tick taken off while the page is open
const uid = (n) => "00000000-0000-4000-8000-" + String(n).padStart(12, "0");
function setPieces(on, o = {}) {
  CAN_RESERVE = o.can !== false; CAN_SELL = o.sell; CAN_CHANGE = !!o.change; REFUSE = null; PIECES = false;   // sell undefined: catalogue-api v25, which does not say
  if (!on) return;
  let n = 0;
  PIECES = MODELS.filter((m) => m.model_id.startsWith("HD")).flatMap((m) => (m.colours || [{ ...m, variant_id: m.model_id }]).flatMap((c) => {
    const of = (state, k, over) => Array.from({ length: k || 0 }, () => { n++; return { piece_id: uid(n), model_id: m.model_id, variant_id: c.variant_id, serial: "HS-" + n, size: "5" + (n % 9), state, since: "s0", until: null, client: null, note: null, ...over }; });
    return [...of("in_stock", c.in_stock ? o.many || 1 : 0), ...of("reserved", c.qty_reserved, { until: "2099-01-05", client: "DLD-0007", client_name: "Zz Pieces Client", note: "Zz on approval" }), ...of("booked_out", c.qty_booked_out, { note: "Zz photo shoot" }), ...of("damaged", c.qty_damaged)];
  }));
}
const pieceAt = (serial) => PIECES.find((p) => p.serial === serial);
const refusePiece = (answer) => { REFUSE = answer; };   // the next change gets this answer: [status, words], or "lost": it is made and its answer is not
function setPieceState(b) {
  if (REFUSE && REFUSE !== "lost") { const [st, error] = REFUSE; REFUSE = null; return [st, { error }]; }
  const p = PIECES.find((x) => x.piece_id === b.piece_id);
  if (!CAN_RESERVE) return [409, { error: "Your account cannot reserve or lend pieces." }];
  if (!p) return [409, { error: "The piece was not found." }];
  if (p.state !== b.from || p.since !== b.since) return [409, { error: "The piece has changed meanwhile. Look again." }];
  if (b.from === "reserved" && b.state === "reserved" && !CAN_CHANGE) return [409, { error: "That change is not made in the Catalogue." }];
  if (b.client && !/^(DLD-000|PRS-900)\d$/i.test(b.client)) return [409, { error: "No client with that reference." }];
  Object.assign(p, { since: "s" + ++changes, state: b.state, until: b.until || null, client: b.client || null, client_name: b.client ? crmName(b.client) || "Zz Pieces Client" : undefined, note: b.note || null });
  const m = MODELS.find((x) => x.model_id === p.model_id), count = (rows, st) => rows.filter((x) => x.state === st).length;
  for (const c of [m, ...(m.colours || [])]) {
    const rows = PIECES.filter((x) => (c === m ? x.model_id === m.model_id : x.variant_id === c.variant_id));
    Object.assign(c, { in_stock: count(rows, "in_stock") > 0, qty_reserved: count(rows, "reserved"), qty_booked_out: count(rows, "booked_out"), qty_damaged: count(rows, "damaged") });
  }
  m.avail_rank = m.in_stock ? 0 : m.to_order ? 2 : 3;
  if (REFUSE === "lost") { REFUSE = null; return [500, { error: "Something went wrong on the server." }]; }
  return [200, { ok: true }];
}
const LABEL_QTY = { reserved: "qty_reserved", marketing: "qty_booked_out", damaged: "qty_damaged" };
function setHeld(mode) {
  HELD = mode || false;
  for (let i = MODELS.length - 1; i >= 0; i--) if (MODELS[i].model_id.startsWith("HD")) MODELS.splice(i, 1);
  if (HELD) MODELS.push(...heldModels());
  PIECES = false; REFUSE = null; CAN_RESERVE = true;
}
function heldModels() {
  const base = MODELS.find((m) => m.model_id === "ZZ0002");
  const hd = (id, over) => {
    const m = { ...base, model_id: id, article: id, model_name: "Held " + id, brand: "Aurelle", to_order: false, price_min_uzs: 30_000_000, price_max_uzs: 30_000_000,
      latest_arrival_year: 2025, arrival_years: [2025], qty_damaged: 0, qty_reserved: 0, qty_booked_out: 0, ...over };
    m.avail_rank = m.in_stock ? 0 : m.to_order ? 2 : 3;
    m.list_price_min_uzs = m.price_min_uzs; m.list_price_max_uzs = m.price_max_uzs;
    m._search = [m.model_id, m.brand, m.collection, m.model_name].join(" ").toLowerCase();
    return m;
  };
  const c = (id, code, over) => ({ variant_id: id + "-" + code, colour_code: code, in_stock: false, qty_transit: 0, to_order: false, qty_damaged: 0, qty_reserved: 0, qty_booked_out: 0, ...over });
  return [
    hd("HD0001", { qty_damaged: 1 }), hd("HD0002", { qty_reserved: 2 }), hd("HD0003", { qty_booked_out: 1 }),
    // two colours: nothing in yellow, one damaged and one reserved in white; the design opens on the white
    hd("HD0004", { variant_count: 2, qty_damaged: 1, qty_reserved: 1, colours: [c("HD0004", "YG", {}), c("HD0004", "WG", { qty_damaged: 1, qty_reserved: 1 })] }),
    // in stock in white, the yellow damaged; and a design to order with a damaged piece
    hd("HD0005", { variant_count: 2, in_stock: true, qty_stock: 1, size_keys: ["54"], qty_damaged: 1, colours: [c("HD0005", "WG", { in_stock: true }), c("HD0005", "YG", { qty_damaged: 1 })] }),
    hd("HD0006", { to_order: true, order_price_min_uzs: 9_000_000, order_price_max_uzs: 9_000_000, qty_damaged: 1 }),
  ];
}
// One card per design (24 Dec 2026). setFolds("on"): the invented F designs are there and the service folds them. "off": the
// same references with the switch off. false: none of them. FA: a ring in ten carats, white, three of them also yellow; FB: earrings
// in two golds; FC: straps, two of them with one colour name; FD: a pair of references both sold out.
let FOLDS = false;
const FOLD_OF = {};
function setFolds(mode) {
  FOLDS = mode || false;
  for (let i = MODELS.length - 1; i >= 0; i--) if (/^F[A-D]9/.test(MODELS[i].model_id)) MODELS.splice(i, 1);
  for (const k of Object.keys(FOLD_OF)) delete FOLD_OF[k];
  if (!FOLDS) return;
  const base = MODELS.find((m) => m.model_id === "ZZ0002");
  const add = (no, tail, label, st, price, over) => {
    const id = no + "#" + tail, inn = st === "in", gold = { WG: "white_gold", YG: "yellow_gold", PG: "rose_gold" }[label.gold];
    const m = { ...base, model_id: id, article: id, model_name: "Fold " + no, brand: "Castellane", collection: "Soleil", in_stock: inn, qty_stock: inn ? 1 : 0, qty_transit: st === "transit" ? 1 : 0,
      to_order: st === "order", qty_damaged: 0, qty_reserved: st === "held" ? 1 : 0, qty_booked_out: 0, price_min_uzs: price, price_max_uzs: price, order_price_min_uzs: st === "order" ? price : null, order_price_max_uzs: st === "order" ? price : null,
      latest_arrival_year: 2026, arrival_years: [2026], metal_keys: gold ? [gold] : ["rubber"], size_keys: [], list_price_min_uzs: price, list_price_max_uzs: price,
      avail_rank: inn ? 0 : st === "transit" ? 1 : st === "order" ? 2 : 3, _code: label.gold || null, _carat: label.carat || null, ...over };
    m._search = [id, m.brand, m.collection, m.model_name].join(" ").toLowerCase();
    MODELS.push(m);
    FOLD_OF[id] = { fold_id: no.charCodeAt(1), design_no: no, label };
  };
  const ct = (n) => ({ by_carat: true, carat: n });
  [0.1, 0.15, 0.2, 0.25, 0.3, 0.4, 0.5, 0.7, 1, 2].forEach((c, i) => add("FA901", "." + String(i).padStart(2, "0") + ".3W", { gold: "WG", ...ct(c) }, ["in", "in", "order", "in", "transit", "in", "in", "held", "out", "in"][i], (i + 1) * 10_000_000));
  [0.25, 0.5, 0.6].forEach((c, i) => add("FA901", "." + (20 + i) + ".3Y", { gold: "YG", ...ct(c) }, "in", (i + 4) * 11_000_000));
  add("FA901", ".06.2W", { gold: "WG", ...ct(0.5), grade: "VS" }, "in", 99_000_000);
  add("FB902", "W", { gold: "WG" }, "in", 15_000_000, { retail_category: "earrings" }); add("FB902", "Y", { gold: "YG" }, "in", 14_000_000, { retail_category: "earrings" });
  add("FB902", "P", { gold: "PG" }, "out", 9_000_000, { retail_category: "earrings" });
  const strap = { category: "accessory", retail_category: "strap", stone_keys: [] };
  [["black rubber", "чёрный каучук"], ["white rubber", "белый каучук"], ["white rubber", "белый каучук"], ["ice blue rubber", "голубой каучук"]].forEach(([s, ru], i) => add("FC903", "100.0" + i, { strap: s, strap_ru: ru }, "in", 5_000_000, strap));
  add("FD904", "W", { gold: "WG" }, "out", 20_000_000); add("FD904", "Y", { gold: "YG" }, "out", 21_000_000);
}
const foldId = (m) => (FOLDS === "on" && FOLD_OF[m.model_id] ? "fold " + FOLD_OF[m.model_id].fold_id : m.model_id);
const soldOut = (m) => m.avail_rank === 3 && !heldNow(m);
function foldFor(m, b) {
  const f = FOLD_OF[m.model_id];
  if (FOLDS !== "on" || !b || b.folds !== true || !f) return {};
  const sisters = MODELS.filter((x) => FOLD_OF[x.model_id] && FOLD_OF[x.model_id].fold_id === f.fold_id);
  return { fold: { fold_id: f.fold_id, design_no: f.design_no, versions: sisters.map((x) => heldOut({ model_id: x.model_id, article: x.article, variant_id: x.model_id, colour_code: x._code, in_stock: x.in_stock, qty_transit: x.qty_transit,
    to_order: x.to_order, price_min_uzs: x.list_price_min_uzs, price_max_uzs: x.list_price_max_uzs, qty_damaged: x.qty_damaged, qty_reserved: x.qty_reserved, qty_booked_out: x.qty_booked_out, ...FOLD_OF[x.model_id].label }, b)) } };
}
const HELD_QTY = ["qty_damaged", "qty_reserved", "qty_booked_out"];
const heldNow = (m) => !m.in_stock && !(m.qty_transit > 0) && !m.to_order && HELD_QTY.some((k) => m[k] > 0);
// one design or colour as the service sends it (catalogue-api heldOut)
function heldOut(m, b) {
  const o = { ...m };
  for (const k of HELD_QTY) delete o[k];
  if (HELD === "new") { o.held = heldNow(m); if (b && b.held_reasons === true) for (const k of HELD_QTY) o[k] = m[k] || 0; }
  if (Array.isArray(m.colours)) o.colours = m.colours.map((c) => heldOut(c, b));
  return o;
}
const BRANDS = ["Aurelle", "Castellane", "Montvert", "Orsino", "Valmont & Fils"];
const COLLS = { Aurelle: ["Étoile", "Rivière"], Castellane: ["Nuit", "Soleil"], Montvert: ["Alpine", "Glacier"], Orsino: ["Corsa"], "Valmont & Fils": ["Héritage", "Atelier"] };
const TYPES = [["jewellery", "ring"], ["jewellery", "earrings"], ["jewellery", "necklace"], ["jewellery", "bracelet"], ["watch", "watch"], ["accessory", "strap"]];
const MATS = ["white gold 750 (18K)", "rose gold 750 (18K)", "yellow gold 750 (18K)", "stainless steel", "titanium"];

function build() {
  const models = [];
  let n = 0;
  for (const b of BRANDS) {
    for (let i = 0; i < 18; i++) {
      n++;
      const [category, rc] = TYPES[n % TYPES.length];
      const coll = i % 5 === 4 ? null : COLLS[b][i % COLLS[b].length];
      const inStock = n % 4 !== 0;
      const ringSize = ["52", "53", "54", "55"][n % 4];
      const price = (5 + ((n * 37) % 190)) * 1_000_000;
      const multi = n % 6 === 0 || n % 6 === 2;
      models.push({
        model_id: `Q${String(n).padStart(4, "0")}`, article: `Q-${String(n).padStart(4, "0")}`, brand: b, category, retail_category: rc,
        subcategory: null, collection: coll, model_name: i % 4 === 3 ? null : `${coll || "Signature"} ${["Uno", "Duo", "Trio", "Grand"][i % 4]}`,
        gender: ["women", "men", "unisex"][n % 3], material: MATS[n % MATS.length], name_en: null, name_ru: null,
        in_stock: inStock, qty_stock: inStock ? 1 + (n % 3) : 0, qty_transit: n % 8 === 0 && !multi ? 2 : 0, price_min_uzs: price, price_max_uzs: multi ? price + 12_000_000 : price,
        latest_arrival_year: 2022 + (n % 5), variant_count: multi ? 3 : 1, completeness: 40 + (n % 60),
        missing_crucial: n % 7 === 0 ? ["collection"] : [], has_unconfirmed: n % 2 === 0, image_key: null,
        colours: multi ? [{ variant_id: `Q${n}-WG`, colour_code: "WG", in_stock: true }, { variant_id: `Q${n}-YG`, colour_code: "YG", in_stock: true }, { variant_id: `Q${n}-PG`, colour_code: "PG", in_stock: false }] : null,
        _search: "", arrival_years: [2022 + (n % 5)], brand_raw: [b],
        metal_keys: [["white_gold"], ["rose_gold"], ["yellow_gold"], ["steel"], ["titanium"]][n % 5],
        stone_keys: category !== "jewellery" ? [] : (rc === "necklace" && n % 4 === 2) ? [] : (n % 4 === 1 ? ["diamond", "sapphire"] : ["diamond"]),
        movement: category === "watch" ? ["automatic", "quartz", "manual"][Math.floor(n / 6) % 3] : null,
        case_mm: category === "watch" ? 36 + (n % 10) : null,
        size_keys: rc === "ring" && inStock ? [ringSize] : [],
        is_new: false, to_order: false, order_price_min_uzs: null, order_price_max_uzs: null, order_sizes: null,
      });
    }
  }
  // Invented designs that can be ordered (the database's to_order mark). ZZ0001: no pieces, with an order price;
  // ZZ0002: no pieces, no order price; ZZ0003: a piece in stock and also orderable; ZZ0004: two colours, only the first orderable.
  const zz = (id, over) => {
    const m = { ...models[0], model_id: id, article: id, brand: "Aurelle", category: "jewellery", retail_category: "ring", subcategory: null, collection: "Rivière",
      model_name: "Zed " + id, gender: "women", material: MATS[0], in_stock: false, qty_stock: 0, qty_transit: 0, price_min_uzs: null, price_max_uzs: null,
      latest_arrival_year: null, variant_count: 1, completeness: 90, missing_crucial: [], has_unconfirmed: false, image_key: null, colours: null,
      arrival_years: [], brand_raw: ["Aurelle"], metal_keys: ["white_gold"], stone_keys: ["diamond"], movement: null, case_mm: null, size_keys: [],
      to_order: true, order_price_min_uzs: null, order_price_max_uzs: null, order_sizes: null, ...over };
    models.push(m);
  };
  zz("ZZ0001", { order_price_min_uzs: 8_000_000, order_price_max_uzs: 8_000_000, order_sizes: "50-60" });
  zz("ZZ0002", {});
  zz("ZZ0003", { in_stock: true, qty_stock: 1, price_min_uzs: 20_000_000, price_max_uzs: 20_000_000, size_keys: ["54"], latest_arrival_year: 2026, arrival_years: [2026],
    order_price_min_uzs: 9_000_000, order_price_max_uzs: 9_000_000, order_sizes: "52-56" });
  zz("ZZ0004", { variant_count: 2, order_price_min_uzs: 12_000_000, order_price_max_uzs: 12_000_000,
    colours: [{ variant_id: "ZZ0004-WG", colour_code: "WG", in_stock: false, qty_transit: 0, to_order: true, order_price_uzs: 12_000_000, order_sizes: "14-18" },
      { variant_id: "ZZ0004-YG", colour_code: "YG", in_stock: false, qty_transit: 0, to_order: false, order_price_uzs: null, order_sizes: null }] });
  // ZZ0005: shipped (in transit) and also orderable
  zz("ZZ0005", { qty_transit: 2, order_price_min_uzs: 8_000_000, order_price_max_uzs: 8_000_000, order_sizes: "50-60" });
  // A new brand whose first order is still on its way (3 Dec 2026): nothing in the boutique, two designs in transit.
  zz("NV0001", { brand: "Nordvik", brand_raw: ["Nordvik"], collection: "Fjord", to_order: false, qty_transit: 1, is_new: true });
  zz("NV0002", { brand: "Nordvik", brand_raw: ["Nordvik"], collection: "Fjord", to_order: false, qty_transit: 2, is_new: true });
  for (const m of models) m.avail_rank = m.in_stock ? 0 : m.qty_transit > 0 ? 1 : m.to_order ? 2 : 3;
  // the price a design is listed and sorted by (cat_models.list_price_*): its order price when it can only be ordered
  for (const m of models) { const o = m.avail_rank === 2; m.list_price_min_uzs = o ? m.order_price_min_uzs : m.price_min_uzs; m.list_price_max_uzs = o ? m.order_price_max_uzs : m.price_max_uzs; }
  for (const m of models) m._search = [m.model_id, m.article, m.brand, m.collection, m.model_name, m.material, m.retail_category, m.category, `SN${m.model_id}`].join(" ").toLowerCase();
  return models;
}
const MODELS = build();
const REPORTS = [];
const PHOTO_BASE = "https://hugduzqwyqwryicfzipu.supabase.co/storage/v1/object/public/catalogue-photos/";
for (const m of MODELS) if (m.colours && m.retail_category === "ring") m.image_key = `${m.model_id}/${m.colours[0].variant_id}/1-400.webp`;

function reference() {
  const g = (keyf) => {
    const map = new Map(), seen = new Set();   // a fold counts once
    for (const m of [...MODELS].sort((a, b) => a.avail_rank - b.avail_rank)) { const k = keyf(m); if (k === null || seen.has(k + foldId(m))) continue; seen.add(k + foldId(m)); const v = map.get(k) || { models: 0, in_stock: 0 }; v.models++; if (m.in_stock) v.in_stock++; map.set(k, v); }
    return map;
  };
  return {
    // in_transit and to_order count designs, as in_stock does (cat_reference, 3 Dec 2026)
    brands: [...g((m) => m.brand)].map(([brand, v]) => ({ brand, ...v,
      in_transit: MODELS.filter((m) => m.brand === brand && m.qty_transit > 0).length,
      to_order: MODELS.filter((m) => m.brand === brand && m.to_order).length })).sort((a, b) => a.brand.localeCompare(b.brand)),
    categories: [...g((m) => m.category + "|" + m.retail_category)].map(([k, v]) => ({ category: k.split("|")[0], retail_category: k.split("|")[1], ...v })),
    collections: [...g((m) => (m.collection ? m.brand + "|" + m.collection : null))].map(([k, v]) => ({ brand: k.split("|")[0], collection: k.split("|")[1], ...v })),
    metals: ["white_gold", "rose_gold", "yellow_gold", "steel", "titanium"].map((k) => ({ key: k, models: MODELS.filter((m) => m.metal_keys.includes(k)).length, in_stock: MODELS.filter((m) => m.in_stock && m.metal_keys.includes(k)).length })),
    stones: ["diamond", "sapphire"].map((k) => ({ key: k, models: MODELS.filter((m) => m.stone_keys.includes(k)).length, in_stock: MODELS.filter((m) => m.in_stock && m.stone_keys.includes(k)).length })),
    movements: ["automatic", "quartz", "manual"].map((k) => ({ key: k, models: MODELS.filter((m) => m.movement === k).length, in_stock: MODELS.filter((m) => m.in_stock && m.movement === k).length })).filter((x) => x.models),
    sizes: (() => {
      const map = new Map();
      for (const m of MODELS) for (const s of m.size_keys || []) { const k = m.retail_category + "|" + s; const v = map.get(k) || { models: 0, in_stock: 0 }; v.models++; if (m.in_stock) v.in_stock++; map.set(k, v); }
      return [...map].map(([k, v]) => ({ cat: k.split("|")[0], size: k.split("|")[1], ...v }));
    })(),
    case_mm: { min: 36, max: 45, models: MODELS.filter((m) => m.case_mm).length },
    expected: [],
    // the database still sends run; the page no longer reads it
    run: { id: 1, run_at: "2026-10-24T06:27:59Z", source_built: "2026-10-23 Colibri Stock Report", counts: {} },
    photo_base: PHOTO_BASE, can_manage: true, open_reports: REPORTS.filter((r) => r.status === "open").length,
    capabilities: { filter_version: V2 ? 2 : 1, ...(HELD === "new" ? { held_reasons: true, ...(PIECES ? { piece_states: true, ...(CAN_CHANGE ? { piece_change: true } : {}) } : {}) } : {}), ...(FOLDS ? { folds: FOLDS === "on" } : {}) },
  };
}

/* --------------------------------------------------------- v2 filtering (mock)
   A model-level stand-in for the server's variant-consistent matcher — enough to
   drive the UI (facet counts, chips, hydration, pills), not a copy of its logic. */
const szKey = (s) => "sz_" + crypto.createHash("md5").update("ring|" + s).digest("hex");
// "order" matches any marked design (with or without pieces); "out" is sold out and not marked.
const availMatch = (m, a) => (a === "boutique" ? m.in_stock : a === "transit" ? !m.in_stock && m.qty_transit > 0 : a === "order" ? m.to_order
  : LABEL_QTY[a] ? [m, ...MODELS.filter((x) => foldId(x) === foldId(m))].some((x) => x[LABEL_QTY[a]] > 0)
  : a === "held" ? heldNow(m) : !m.in_stock && !m.qty_transit && !m.to_order && !(HELD === "new" && heldNow(m))
    && !(foldId(m) !== m.model_id && MODELS.some((x) => foldId(x) === foldId(m) && !soldOut(x))));   // a fold: only when nothing of it can be had
const presenceOf = (m) => ((m.stone_keys || []).length ? "with_stones" : m.category === "jewellery" ? "without_stones" : "unspecified");
const sizesOf = (m) => (m.retail_category === "ring" ? (m.size_keys || []).map(szKey) : []);
const caseOf = (m) => (m.category === "watch" ? (m.case_mm != null ? m.case_mm : "unspecified") : null);
function normF(b) {
  const f = b.filters || {};
  const o = {
    availability: ["all", "boutique", "transit", "order", "out", ...(HELD === "new" ? ["held"] : []), ...(PIECES ? Object.keys(LABEL_QTY) : [])].includes(f.availability) ? f.availability : "all",
    category: ["watch", "jewellery", "accessory"].includes(f.category) ? f.category : null,
    types: arr(f.types), brands: arr(f.brands), collections: arr(f.collections).filter((c) => c && typeof c === "object"),
    materials: arr(f.materials), stone_types: arr(f.stone_types), movements: arr(f.movements),
    sizes: arr(f.sizes), genders: arr(f.genders), case_diameters_mm: arr(f.case_diameters_mm).map(Number),
    case_unspecified: !!f.case_unspecified,
    stone_presence: ["with_stones", "without_stones", "unspecified"].includes(f.stone_presence) ? f.stone_presence : null,
    price_min_uzs: f.price_min_uzs == null ? null : f.price_min_uzs, price_max_uzs: f.price_max_uzs == null ? null : f.price_max_uzs,
    q: String(f.q || "").trim(), incomplete: !!f.incomplete,
  };
  const watchCtx = (!o.category || o.category === "watch") && (!o.types.length || o.types.includes("watch"));
  const jewelCtx = (!o.category || o.category === "jewellery") && (!o.types.length || o.types.some((t) => ["ring", "necklace", "bracelet"].includes(t)));
  if (!watchCtx) { o.movements = []; o.case_diameters_mm = []; o.case_unspecified = false; }
  if (!jewelCtx) o.sizes = [];
  o.collections = o.collections.filter((c) => !o.brands.length || o.brands.includes(c.brand));
  o.types = o.category ? o.types.filter((t) => TYPES.some(([cat, rc]) => rc === t && cat === o.category)) : o.types;
  return o;
}
function matchV2(m, F, skip) {
  const on = (k) => skip !== k;
  if (on("availability") && F.availability !== "all" && !availMatch(m, F.availability)) return false;
  if (on("category") && F.category && m.category !== F.category) return false;
  if (on("types") && F.types.length && !F.types.includes(m.retail_category)) return false;
  if (on("brands") && F.brands.length && !F.brands.includes(m.brand)) return false;
  if (on("collections") && F.collections.length && !F.collections.some((c) => c.brand === m.brand && c.collection === m.collection)) return false;
  if (on("genders") && F.genders.length && !F.genders.includes(m.gender)) return false;
  if (on("materials") && F.materials.length && !(m.metal_keys || []).some((k) => F.materials.includes(k))) return false;
  if (on("stone_types") && F.stone_types.length && !(m.stone_keys || []).some((k) => F.stone_types.includes(k))) return false;
  if (on("stone_presence") && F.stone_presence && presenceOf(m) !== F.stone_presence) return false;
  if (on("movements") && F.movements.length && !F.movements.includes(m.movement)) return false;
  if (on("case_diameters_mm") && (F.case_diameters_mm.length || F.case_unspecified)) {
    const c = caseOf(m);
    const okNum = F.case_diameters_mm.length && c !== "unspecified" && c != null && F.case_diameters_mm.includes(c);
    const okUns = F.case_unspecified && c === "unspecified";
    if (!(okNum || okUns)) return false;
  }
  if (on("sizes") && F.sizes.length && !sizesOf(m).some((s) => F.sizes.includes(s))) return false;
  if (F.price_min_uzs != null && !(m.list_price_max_uzs >= F.price_min_uzs)) return false;
  if (F.price_max_uzs != null && !(m.list_price_min_uzs <= F.price_max_uzs)) return false;
  if (F.incomplete && !(m.missing_crucial || []).length) return false;
  if (F.q) { const ws = F.q.toLowerCase().split(/\s+/).filter(Boolean); if (!ws.every((w) => m._search.includes(w))) return false; }
  return true;
}
const V2CMP = {
  newest: (x, y) => (x.avail_rank - y.avail_rank) || (y.qty_transit - x.qty_transit) || (y.latest_arrival_year - x.latest_arrival_year) || x.brand.localeCompare(y.brand) || x.model_id.localeCompare(y.model_id),
  brand: (x, y) => x.brand.localeCompare(y.brand) || x.model_id.localeCompare(y.model_id),
  price_asc: (x, y) => (x.list_price_min_uzs ?? Infinity) === (y.list_price_min_uzs ?? Infinity) ? 0 : (x.list_price_min_uzs ?? Infinity) < (y.list_price_min_uzs ?? Infinity) ? -1 : 1,
  price_desc: (x, y) => (y.list_price_max_uzs ?? -1) - (x.list_price_max_uzs ?? -1),
  reference: (x, y) => x.model_id.localeCompare(y.model_id), completeness: (x, y) => x.completeness - y.completeness,
};
// what the service counts: a design once when asked; a sold-out reference not at all for the client's page (offered)
const gidOf = (m, b) => (b.folds === true ? foldId(m) : m.model_id);
const foldPool = (b) => MODELS.filter((m) => !(b.offered === true && soldOut(m)));
function v2list(b) {
  const F = normF(b);
  const all = foldPool(b).filter((m) => matchV2(m, F, null)), by = new Map();
  if (b.folds === true) all.sort((x, y) => x.avail_rank - y.avail_rank || soldOut(x) - soldOut(y) || !x.image_key - !y.image_key || (x.list_price_min_uzs ?? 1e15) - (y.list_price_min_uzs ?? 1e15));   // the version a design's card opens (cat_filter_v2, ranked)
  for (const m of all) by.set(gidOf(m, b), [...(by.get(gidOf(m, b)) || []), m]);
  const r = (b.folds === true ? [...by.values()].map((x) => x[0]) : all).sort(V2CMP[b.sort] || V2CMP.newest);
  const limit = Math.min(200, b.limit || 60), offset = b.offset || 0;
  return {
    filter_version: 2, total: r.length, limit, offset, adjustments: [], revision: "0".repeat(32), normalised_filters: F,
    rows: r.slice(offset, offset + limit).map((m) => ({
      model_id: m.model_id, ...(b.folds === true ? { matched_models: by.get(gidOf(m, b)).map((x) => x.model_id) } : {}), matched_variant_ids: m.colours ? m.colours.map((c) => c.variant_id) : [m.model_id],
      preferred_variant_id: m.colours ? (m.colours.find((c) => c[LABEL_QTY[F.availability]] > 0) || m.colours[0]).variant_id : m.model_id, eligible_attributes: {}, eligible_availability: { boutique: !!m.in_stock, transit: m.qty_transit > 0, order: !!m.to_order },
    })),
  };
}
function v2facets(b) {
  const F = normF(b);
  const base = (skip) => foldPool(b).filter((m) => matchV2(m, F, skip)), tally = (ms) => new Set(ms.map((m) => gidOf(m, b))).size;
  const watchCtx = (!F.category || F.category === "watch") && (!F.types.length || F.types.includes("watch"));
  const jewelCtx = (!F.category || F.category === "jewellery") && (!F.types.length || F.types.some((t) => ["ring", "necklace", "bracelet"].includes(t)));
  const uniq = (xs) => [...new Set(xs)];
  const group = (key, mode, applicable, defs) => {
    const pool = base(key);
    return { key, mode, applicable, options: defs.map((d) => {
      const count = tally(pool.filter(d.match));
      return { value: d.value, count, selected: !!d.selected, disabled: count === 0 && !d.selected, metadata: d.metadata || null };
    }) };
  };
  const brands = uniq(MODELS.map((m) => m.brand)).sort();
  const colls = []; const seen = new Set();
  for (const m of MODELS) if (m.collection) { const k = m.brand + "|" + m.collection; if (!seen.has(k)) { seen.add(k); colls.push({ brand: m.brand, collection: m.collection }); } }
  const types = uniq(MODELS.map((m) => m.retail_category));
  const mats = uniq([].concat(...MODELS.map((m) => m.metal_keys || [])));
  const stones = uniq([].concat(...MODELS.map((m) => m.stone_keys || [])));
  const cases = uniq(MODELS.filter((m) => m.category === "watch" && m.case_mm != null).map((m) => m.case_mm)).sort((a, b2) => a - b2);
  const sizeVals = []; const sseen = new Set();
  for (const m of MODELS) for (const s of sizesOf(m)) if (!sseen.has(s)) { sseen.add(s); sizeVals.push({ sz: s, label: (m.size_keys || [])[sizesOf(m).indexOf(s)] }); }
  const facets = [
    group("availability", "single", true, ["all", "boutique", "transit", "order", "out", ...((b.held_reasons === true && b.piece_states !== true) || F.availability === "held" ? ["held"] : []), ...(b.piece_states === true ? Object.keys(LABEL_QTY) : [])].map((v) => ({ value: v, selected: F.availability === v, match: (m) => v === "all" || availMatch(m, v) }))),
    group("category", "single", true, ["jewellery", "watch", "accessory"].map((v) => ({ value: v, selected: F.category === v, match: (m) => m.category === v }))),
    group("types", "multi", true, types.filter((t) => !F.category || TYPES.some(([cat, rc]) => rc === t && cat === F.category)).map((v) => ({ value: v, selected: F.types.includes(v), match: (m) => m.retail_category === v }))),
    group("sizes", "multi", jewelCtx, sizeVals.map((s) => ({ value: s.sz, selected: F.sizes.includes(s.sz), match: (m) => sizesOf(m).includes(s.sz), metadata: { kind: "ring_size", value: s.label, product_type: "ring", system: "unspecified", unit: null, provenance: ["boutique"] } }))),
    group("brands", "multi", true, brands.map((v) => ({ value: v, selected: F.brands.includes(v), match: (m) => m.brand === v }))),
    group("collections", "multi", true, colls.filter((c) => !F.brands.length || F.brands.includes(c.brand)).map((c) => ({ value: c, selected: F.collections.some((x) => x.brand === c.brand && x.collection === c.collection), match: (m) => m.brand === c.brand && m.collection === c.collection }))),
    group("materials", "multi", true, mats.map((v) => ({ value: v, selected: F.materials.includes(v), match: (m) => (m.metal_keys || []).includes(v) }))),
    group("stone_presence", "single", true, ["with_stones", "without_stones", "unspecified"].map((v) => ({ value: v, selected: F.stone_presence === v, match: (m) => presenceOf(m) === v }))),
    group("stone_types", "multi", true, stones.map((v) => ({ value: v, selected: F.stone_types.includes(v), match: (m) => (m.stone_keys || []).includes(v) }))),
    group("movements", "multi", watchCtx, ["automatic", "quartz", "manual"].map((v) => ({ value: v, selected: F.movements.includes(v), match: (m) => m.movement === v }))),
    group("case_diameters_mm", "multi", watchCtx, [{ value: "unspecified", selected: F.case_unspecified, match: (m) => caseOf(m) === "unspecified" }].concat(cases.map((v) => ({ value: v, selected: F.case_diameters_mm.includes(v), match: (m) => caseOf(m) === v })))),
    group("genders", "multi", true, ["women", "men", "unisex"].map((v) => ({ value: v, selected: F.genders.includes(v), match: (m) => m.gender === v }))),
  ];
  return { filter_version: 2, total: tally(base(null)), facets, adjustments: [], revision: "0".repeat(32), normalised_filters: F };
}
const arr = (v) => (v === undefined || v === null ? [] : Array.isArray(v) ? v : [v]);
const strip = ({ _search, _code, _carat, arrival_years, brand_raw, list_price_min_uzs, list_price_max_uzs, ...m }, b) => ({ ...heldOut(m, b), ...foldFor(m, b) });
function list(b) {
  let r = MODELS.slice();
  const brands = arr(b.brands); if (brands.length) r = r.filter((m) => brands.includes(m.brand));
  if (b.category) r = r.filter((m) => m.category === b.category);
  const rc = arr(b.retail_categories); if (rc.length) r = r.filter((m) => rc.includes(m.retail_category));
  const cs = arr(b.collections); if (cs.length) r = r.filter((m) => cs.includes(m.collection));
  const gs = arr(b.genders); if (gs.length) r = r.filter((m) => gs.includes(m.gender));
  if (b.stock === "in") r = r.filter((m) => m.in_stock || m.qty_transit > 0);
  if (b.stock === "out") r = r.filter((m) => !m.in_stock && !m.qty_transit && !m.to_order);
  if (b.stock === "order") r = r.filter((m) => m.to_order);
  if (b.stock === "transit") r = r.filter((m) => m.qty_transit > 0);
  if (b.incomplete) r = r.filter((m) => m.missing_crucial.length);
  if (b.price_min) r = r.filter((m) => m.list_price_max_uzs >= b.price_min);
  if (b.price_max) r = r.filter((m) => m.list_price_min_uzs <= b.price_max);
  const ms = arr(b.metals); if (ms.length) r = r.filter((m) => m.metal_keys.some((k) => ms.includes(k)));
  const ss = arr(b.stones); if (ss.length) r = r.filter((m) => m.stone_keys.some((k) => ss.includes(k)));
  if (b.no_stones) r = r.filter((m) => !m.stone_keys.length);
  const mv = arr(b.movements); if (mv.length) r = r.filter((m) => mv.includes(m.movement));
  if (b.case_min) r = r.filter((m) => m.case_mm && m.case_mm >= b.case_min);
  if (b.case_max) r = r.filter((m) => m.case_mm && m.case_mm <= b.case_max);
  const sz = arr(b.sizes); if (sz.length) r = r.filter((m) => (m.size_keys || []).some((k) => sz.includes(k)));
  const ids = arr(b.ids).slice(0, 40); /* as catalogue-api: at most 40 ids are read */ if (ids.length) r = r.filter((m) => ids.includes(m.model_id) && !GONE.includes(m.model_id));
  for (const w of String(b.q || "").toLowerCase().split(/\s+/).filter(Boolean)) r = r.filter((m) => m._search.includes(w));
  const s = b.sort || "newest";
  const cmp = {
    newest: (x, y) => (x.avail_rank - y.avail_rank) || (y.qty_transit - x.qty_transit) || (y.latest_arrival_year - x.latest_arrival_year) || x.brand.localeCompare(y.brand) || x.model_id.localeCompare(y.model_id),
    brand: (x, y) => x.brand.localeCompare(y.brand) || x.model_id.localeCompare(y.model_id),
    price_asc: (x, y) => (x.list_price_min_uzs ?? Infinity) === (y.list_price_min_uzs ?? Infinity) ? 0 : (x.list_price_min_uzs ?? Infinity) < (y.list_price_min_uzs ?? Infinity) ? -1 : 1,
  price_desc: (x, y) => (y.list_price_max_uzs ?? -1) - (x.list_price_max_uzs ?? -1),
    reference: (x, y) => x.model_id.localeCompare(y.model_id), completeness: (x, y) => x.completeness - y.completeness,
  }[s];
  r.sort(cmp);
  const limit = Math.min(200, b.limit || 60), offset = b.offset || 0;
  return { total: r.length, offset, limit, rows: r.slice(offset, offset + limit).map((m) => strip(m, b)) };
}
const EXPECTED = {
  jewellery: [["subcategory", "identity"], ["gender", "identity"], ["collection", "identity"], ["model_name", "identity"], ["name_en", "identity"], ["extra", "floor"],
    ["metal", "metal"], ["metal_colour", "metal"], ["fineness", "metal"], ["total_weight_g", "metal"], ["stones", "stones"], ["total_stone_carat", "stones"],
    ["setting", "stones"], ["ring_size", "size"], ["dimensions", "size"], ["motif_story_en", "story"], ["motif_story_ru", "story"], ["brand_icon", "story"], ["occasion", "story"]],
  watch: [["subcategory", "identity"], ["gender", "identity"], ["collection", "identity"], ["model_name", "identity"], ["case_material", "watch_case"],
    ["case_diameter_mm", "watch_case"], ["water_resistance_m", "watch_case"], ["movement_type", "movement"], ["calibre", "movement"], ["power_reserve_h", "movement"],
    ["dial_colour_finish", "dial_strap"], ["strap_material_colour", "dial_strap"]],
  accessory: [["subcategory", "identity"], ["case_material", "identity"], ["dimensions", "size"]],
};
function attrsOf(m, first) {
  const a = (v, flag = "confirmed") => ({ value: String(v), num: null, flag });
  if (!first) { const o = { gender: a(m.gender, "colibri_only") }; if ((m.stone_keys || []).length) o.stones = a("Бриллианты", "colibri_only"); return o; }
  const out = { gender: a(m.gender), model_name: a(m.model_name || "Signature"), description_en: a("An invented piece used only by the checks."), receipt_name: a("Изделие " + m.article) };
  if (m.collection) out.collection = a(m.collection);
  if (m.category === "jewellery") {
    Object.assign(out, { metal: a("gold"), metal_colour: a("white"), fineness: a("750 (18K)"),
      motif_story_en: a("A made-up story about light."), motif_story_ru: a("Выдуманная история о свете."),
      brand_icon: a("yes"), occasion: a("everyday, gift"), total_weight_g: a("5.1", "conflict"),
      extra: { ...a("Polished by hand in the workshop."), ru: "Отполировано вручную в мастерской." } });
    // Stones follow stone_keys: a stoneless piece has no stone but the word "none".
    if ((m.stone_keys || []).length) Object.assign(out, { stones: a("diamonds"), total_stone_carat: a("0.55"), setting: a("pavé", "unconfirmed") });
    else out.stones = a("none");   // as the database may say it: still a piece with no stones
  } else if (m.category === "watch") {
    Object.assign(out, { case_material: a("titanium"), case_diameter_mm: a(m.case_mm), movement_type: a(m.movement), water_resistance_m: a("100"), dial_colour_finish: a("blue sunburst") });
  } else {
    out.case_material = a("rubber");
  }
  return out;
}
function model(b) {
  const m = MODELS.find((x) => x.model_id === b.model_id);
  if (!m) return [404, { error: "That model is not in the catalogue." }];
  const vs = (m.colours || [{ variant_id: m.model_id, colour_code: m._code || null, in_stock: m.in_stock, to_order: m.to_order, order_price_uzs: m.order_price_min_uzs, order_sizes: m.order_sizes }]).map((c, i) => ({
    to_order: !!c.to_order, order_price_uzs: c.order_price_uzs == null ? null : c.order_price_uzs, order_sizes: c.order_sizes || null,
    variant_id: c.variant_id, colour_code: c.colour_code, colour_name_en: c.colour_code ? { WG: "White gold", YG: "Yellow gold", PG: "Rose gold" }[c.colour_code] : null,
    colour_name_ru: null, material: m.material, in_stock: c.in_stock, qty_stock: c.in_stock ? 1 : 0, price_uzs: m.price_min_uzs == null ? null : m.price_min_uzs + i * 1_000_000, arrival_years: m.arrival_years,
    description_ru: "Описание из Colibri.", description_en: null, found_online: i === 0, confidence: i === 0 ? "high" : null, sources: i === 0 ? ["https://www.example.com/piece"] : [],
    conflicts: null, notes: null, sort_order: i + 1,
    ...(HELD === "new" ? heldOut({ in_stock: c.in_stock, qty_transit: m.qty_transit, to_order: c.to_order, ...Object.fromEntries(HELD_QTY.map((k) => [k, (m.colours ? c : m)[k]])) }, b) : {}),
    pieces: c.in_stock ? [{ serial: "SN" + m.model_id + i, size: m.retail_category === "ring" ? (m.size_keys[0] || "54") : null, price_uzs: m.price_min_uzs + i * 1_000_000 }] : [],
    qty_transit: m.qty_transit || 0,
    transit: m.qty_transit ? [1, 2].map((k) => ({ serial: "TR" + m.model_id + k, size: m.retail_category === "ring" ? "14" : null, shipment: "VES26-0641", shipped_on: "2026-10-14" })) : [],
    attributes: attrsOf(m, i === 0),
    ...(PIECES && b.piece_states === true ? { piece_states: PIECES.filter((p) => p.variant_id === c.variant_id).map(({ model_id: _m, variant_id: _v, client_name, ...p }) => (
      p.state === "in_stock" || p.state === "damaged" ? { piece_id: p.piece_id, serial: p.serial, size: p.size, state: p.state, since: p.since } : { ...p, ...(client_name && !floorLogin ? { client_name } : {}) })) } : {}),
  }));
  const fold = foldFor(m, b).fold;
  if (FOLD_OF[m.model_id]) { const at = vs[0].attributes; if (at.total_stone_carat) { if (m._carat) at.total_stone_carat.value = String(m._carat); else delete at.total_stone_carat; } if (fold) { delete at.setting; delete at.collection; } }
  const linked = MODELS.filter((x) => x.brand === m.brand && x.collection === m.collection && x.model_id !== m.model_id).slice(0, 4).map((x) => ({ kind: "same_collection", ...strip(x, b) }));
  const expected = EXPECTED[m.category].map(([key, section]) => ({ key, section, crucial: ["collection", "model_name", "metal", "case_material"].includes(key) }));
  const photos = m.image_key ? vs.slice(0, 2).flatMap((x, j) => [1, 2].map((o) => ({ variant_id: x.variant_id, ord: o, path_full: `${m.model_id}/${x.variant_id}/${o}-1200.webp`, path_thumb: `${m.model_id}/${x.variant_id}/${o}-400.webp`, width: 1200, height: 1200 }))) : [];
  // Who bought it: purchases for the first ring with colours (invented names), across its colours.
  const firstRing = MODELS.find((x) => x.retail_category === "ring" && x.colours && x.in_stock);
  const buyers = m.model_id === "FA901#.00.3W" ? [{ id: 21, sold_at: "2026-09-01", client_id: "CL-TEST-1", client_name: "Zz Test Client One", related_party: false, seller: "Seller A.", variant_id: m.model_id, size: "54", serial: "SER-F-1", qty: 1, net_uzs: 10000000, ticket_id: null, ticket_no: null }]
   : m === firstRing ? [
    { id: 8, sold_at: "2026-10-10", client_id: "CL-TEST-1", client_name: "Zz Test Client One", related_party: false, seller: "Seller A.", variant_id: vs[0].variant_id, size: "54", serial: "SER-T-1", qty: -1, net_uzs: -31000000, ticket_id: "00000000-0000-4000-8000-000000000002", ticket_no: "T-101", refund: true },
    { id: 7, sold_at: "2026-10-03", client_id: "CL-TEST-1", client_name: "Zz Test Client One", related_party: false, seller: "Seller A.", variant_id: vs[0].variant_id, size: "54", serial: "SER-T-1", qty: 1, net_uzs: 31000000, ticket_id: "00000000-0000-4000-8000-000000000001", ticket_no: "T-100" },
    { id: 6, sold_at: "2026-02-14", client_id: "CL-TEST-2", client_name: "Zz Test Owner Family", related_party: true, seller: null, variant_id: vs[vs.length - 1].variant_id, size: null, serial: null, qty: 2, net_uzs: 50000000, ticket_id: null, ticket_no: null },
    ...[5, 4, 3, 2, 1].map((k) => ({ id: k, sold_at: `2025-0${k}-01`, client_id: "CL-OLD-" + k, client_name: "Zz Older Client " + k, related_party: false, seller: "Seller B.", variant_id: vs[0].variant_id, size: null, serial: null, qty: 1, net_uzs: 20000000, ticket_id: null, ticket_no: null })),
  ] : [];
  const sold = floorLogin ? { buyers_count: buyers.filter((b) => !b.refund).reduce((n, b) => n + b.qty, 0) } : { buyers };
  if (fold) {
    const others = m.model_id.startsWith("FA901") && m.model_id !== "FA901#.00.3W" ? [] : m.model_id === "FA901#.00.3W" ? [{ id: 22, sold_at: "2026-10-01", client_id: "CL-TEST-2", client_name: "Zz Other Version Buyer", related_party: false, seller: "Seller B.", variant_id: "FA901#.06.3W", size: "53", serial: "SER-F-2", qty: 1, net_uzs: 70000000, ticket_id: null, ticket_no: null }] : [];
    Object.assign(sold, floorLogin ? { fold_buyers_count: others.length } : { fold_buyers: others });
  }
  return [200, { model: strip(m, b), ...(PIECES && b.piece_states === true ? { can_reserve: CAN_RESERVE, ...(CAN_SELL === undefined ? {} : { can_sell: CAN_SELL }) } : {}), ...(fold ? { borrow: { setting: { value: "lent setting", num: null, flag: "confirmed" }, collection: { value: "Soleil", num: null, flag: "confirmed" } } } : {}), variants: vs, expected, linked, reports: [], photos, ...sold, photo_base: PHOTO_BASE }];
}
// The floor login ("5678") has no client access: it gets "Sold N times" only.
let floorLogin = false;

// A session for a passcode's person, as the home page's sign-in would have made it: the tests start the page from one.
// "1234" is the catalogue owner; "5678" is a floor login (catalogue access, but not the owner); "0000" is a login
// without catalogue access, whose session the API refuses with 403.
function signIn(pass) {
  floorLogin = pass === "5678";
  const expires_at = new Date(Date.now() + 8 * 3600e3).toISOString();
  if (pass === "0000") return { token: "n".repeat(64), name: "Nobody", expires_at, can_manage: false };
  return { token: "t".repeat(64), name: pass === "5678" ? "Floor" : "Tester", expires_at, can_manage: pass !== "5678" };
}
function handle(b, log) {
  log.push(b);
  if (b.token === "n".repeat(64)) return [403, { error: "This account does not have access to the catalogue." }];
  if (b.token !== "t".repeat(64)) return [401, { error: "That session is not valid. Enter your passcode again." }];
  if (b.filter_version === 2 || b.action === "facets") {
    if (b.held_reasons !== undefined && HELD !== "new") return [400, { error: "held_reasons" }];
    if (b.piece_states !== undefined && !PIECES) return [400, { error: "Invalid piece_states." }];
    if (LABEL_QTY[(b.filters || {}).availability] && b.piece_states !== true) return [400, { error: "Invalid availability." }];
    if (!FOLDS && (b.folds !== undefined || b.offered !== undefined)) return [400, { error: "Invalid folds." }];   // a service from before
    if (!V2) return [503, { error: "Something went wrong on the server." }];
    return [200, b.action === "facets" ? v2facets(b) : v2list(b)];
  }
  if (b.action === "reference") return [200, reference()];
  if (b.action === "list") return [200, list(b)];
  if (b.action === "model") return model(b);
  if (b.action === "set_piece_state") return PIECES ? setPieceState(b) : [400, { error: "Unknown action: set_piece_state" }];
  // cat_clear_new: the catalogue owner takes the "new design" mark off
  if (b.action === "clear_new") {
    if (floorLogin) return [403, { error: "Only the catalogue owner can clear the new mark." }];
    const m = MODELS.find((x) => x.model_id === b.model_id);
    if (!m) return [404, { error: "That model is not in the catalogue." }];
    m.is_new = false;
    return [200, { ok: true, model_id: m.model_id, is_new: false }];
  }
  if (b.action === "report_create") {
    if (!String(b.message || "").trim()) return [400, { error: "Say what is wrong." }];
    const r = { id: REPORTS.length + 1, model_id: b.model_id, variant_id: b.variant_id || null, field_key: b.field_key || null, message: b.message,
      reported_by: "Tester", created_at: new Date().toISOString(), status: "open", closed_by: null, closed_at: null };
    REPORTS.push(r); return [200, { ok: true, id: r.id }];
  }
  if (b.action === "reports_list") {
    const st = b.status || "open";
    return [200, { rows: REPORTS.filter((r) => r.status === st).map((r) => ({ ...r, model: strip(MODELS.find((m) => m.model_id === r.model_id)) })) }];
  }
  if (b.action === "report_close") {
    const r = REPORTS.find((x) => x.id === b.id); if (!r) return [404, { error: "That report is not on file." }];
    r.status = b.status; r.closed_by = b.status === "open" ? null : "Tester"; return [200, { ok: true }];
  }
  return [400, { error: "Unknown action: " + b.action }];
}

/* ------------------------------------------------------------- the assistant
   A stand-in for assistant-api (ask.js): nothing is asked of any model, every answer is one a check has put here. setAsk(false),
   as it starts: the service is switched off. setAsk(true): on, for staff; setAsk(true, [status, body]): what `status` answers.
   nextAsk(...answers): what the next questions get, in order: an object is laid over the plain answer, [status, body] is a refusal.
   holdAsk(true): questions wait until askGo(i) lets one go. Every call is written down in ASKED. */
let ASK = { on: false, status: null }, askQueue = [], askN = 0;
const ASKED = [], askHeld = { on: false, waiting: [] };
function setAsk(on, status) { ASK = { on: !!on, status: status || null }; askQueue = []; holdAsk(false); ASKED.length = 0; }
const nextAsk = (...answers) => { askQueue.push(...answers); };
function holdAsk(on) { askHeld.on = !!on; if (!on) for (const go of askHeld.waiting.splice(0)) go(); }
const askWaiting = () => askHeld.waiting.length;
function askGo(i = 0) { const go = askHeld.waiting.splice(i, 1)[0]; if (!go) throw new Error("askGo: no question waiting at " + i); go(); }
const askGate = (b) => (b.action === "ask" && askHeld.on ? new Promise((go) => askHeld.waiting.push(go)) : Promise.resolve());
function handleAsk(b) {
  ASKED.push(b);
  if (b.token !== "t".repeat(64)) return [401, { error: "That session is not valid.", code: "session" }];
  if (b.action === "status") return ASK.status || [200, { on: ASK.on, left: ASK.on ? 40 : 0 }];
  if (!ASK.on) return [503, { error: "Off.", code: "off" }];
  if (b.action === "feedback") return typeof b.helpful === "boolean" && b.id ? [200, { ok: true }] : [400, { error: "Invalid feedback." }];
  if (b.action !== "ask") return [400, { error: "Unknown action." }];
  if (typeof b.question !== "string" || !b.question.trim() || b.question.length > 500 || !["en", "ru"].includes(b.lang)) return [400, { error: "Invalid question." }];
  const next = askQueue.shift();
  if (Array.isArray(next)) return next;
  askN++;
  return [200, { id: "zz-answer-" + askN, conversation: b.conversation || "zz-talk-" + askN, text: "Zz answer " + askN + ".", client_text: null, cards: [], more: null, status: "ok", facts: [], at: "2026-12-28T09:05:00Z", left: 39, ...next }];
}
module.exports = { setAsk, nextAsk, holdAsk, askWaiting, askGo, askGate, handleAsk, ASKED, handle, signIn, MODELS, setV2, setGone, setHeld, setPieces, mayReserve, pieceAt, refusePiece, setFolds, FOLD_OF, holdFacets, facetsWaiting, releaseFacets, failFacets, facetsGate };

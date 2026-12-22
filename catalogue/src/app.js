
/* ===========================================================================
   Delardi Catalogue — the page
   There is deliberately NO database key in this file. Every read goes through
   the catalogue-api edge function, which needs the shared session from the home
   page's sign-in, and only for someone who has been given
   catalogue access (board_users.can_view_catalogue). The catalogue is
   read-only; the one write, reporting an error, arrives in part 4.

   Part 2 (24 Oct 2026): the start screen, the four ways in (brand, category,
   retail category, collection), the reference list with its search, filters
   and sort.
   Part 3 (24 Oct 2026): the model page (model.js) and the list filters on
   metal, stone, movement and case size.
   Part 4 (24 Oct 2026): client view, report an error and the owner's review,
   the idle lock, no-connection handling, back closing panels (floor.js).
   ========================================================================= */
const API = "https://hugduzqwyqwryicfzipu.supabase.co/functions/v1/catalogue-api";
const MONO_NAVY = "__MONO_NAVY__";
const SESSION_KEY = "cat_session";
const RECENT_KEY = "cat_recent";          // model references only, never names or prices
const HIDE_KEY = "cat_hide_amounts";
const LANG_KEY = "delardi_lang";          // shared with the landing page
const PAGE = 60;
// The most ids the API's list call reads in one request (catalogue-api: listOf(body.ids, …, 40)).
const CARD_IDS_MAX = 40;
const RECENT_MAX = 12;

/* ---------------------------------------------------------------- language
   English is written in the code; Russian comes from this table, keyed by the
   English. Anything missing simply shows in English. */
const RU = {
  // a design the stock upload created (cat_models.is_new), until the catalogue owner marks its details complete
  "New — details incomplete": "Новая — данные не заполнены",
  "Details complete": "Данные заполнены",
  "Marked complete: {m}.": "Отмечено как заполненное: {m}.",
  "Who bought it": "Кто купил",
  "Sold once": "Продано 1 раз",
  "Sold {n} times": "Продано {n} раз",
  "all colours": "все цвета",
  "Names are shown to people with access to clients.": "Имена видны тем, у кого есть доступ к клиентам.",
  "size {s}": "размер {s}",
  "{n} pcs": "{n} шт.",
  "Unknown client": "Клиент не указан",
  "Related party": "Связанное лицо",
  "This colour": "Этот цвет",
  "Return": "Возврат",
  "Ticket {n}": "Чек {n}",
  "No recorded sales yet.": "Продаж пока нет.",
  "Show fewer": "Свернуть",
  "Show all {n}": "Показать все {n}",
  "Catalogue": "Каталог",
  "Switch between light and dark": "Светлая или тёмная тема",
  "Hide amounts": "Скрыть цены",
  "Show amounts": "Показать цены",
  "Amounts hidden.": "Цены скрыты.",
  "Amounts shown.": "Цены показаны.",
  "Could not load this piece.": "Не удалось загрузить это изделие.",
  "Nothing in stock here.": "Здесь сейчас ничего нет в наличии.",
  "See every model": "Показать все модели",
  "Locked.": "Заблокировано.",
  "This account does not have access to the catalogue.": "У этой учётной записи нет доступа к каталогу.",
  "That session is not valid. Enter your passcode again.": "Сеанс недействителен. Введите код ещё раз.",
  "Your session has expired. Enter your passcode again.": "Сеанс истёк. Введите код ещё раз.",
  "That model is not in the catalogue.": "Такой модели нет в каталоге.",
  "No connection. Check the Wi-Fi and try again.": "Нет связи. Проверьте Wi-Fi и попробуйте ещё раз.",
  "No connection — the catalogue will catch up when it is back.": "Нет связи — каталог обновится, когда она появится.",
  "Request failed ({n})": "Запрос не выполнен ({n})",
  // start
  "Find a piece": "Найти изделие",
  "Search by reference, serial, name, collection, stone, metal…": "Поиск по артикулу, серийному номеру, названию, коллекции, камню, металлу…",
  "Search": "Найти",
  "Brands": "Бренды",
  "Category": "Категория",
  "Retail category": "Тип изделия",
  "Collections": "Коллекции",
  "Collection": "Коллекция",
  "{n} brands": "Брендов: {n}",
  "{n} collections": "Коллекций: {n}",
  "{n} categories": "Категорий: {n}",
  "{n} types": "Типов: {n}",
  "Rings, earrings, necklaces, watches…": "Кольца, серьги, колье, часы…",
  "All watches": "Все часы",
  "Opened recently": "Недавно открытые",
  "Clear": "Очистить",
  "New arrivals": "Новые поступления",
  "See all": "Смотреть все",
  "Everything in stock": "Всё в наличии",
  // tiles and list
  "Home": "Главная",
  "{s} in stock · {t} models": "В наличии: {s} · моделей: {t}",
  "{s} in stock": "В наличии: {s}",
  "Photo coming soon": "Фото скоро",
  "In stock": "В наличии",
  "Sold out": "Нет в наличии",
  "In transit": "В пути",
  "To order": "Под заказ",
  "to order": "под заказ",
  "Damaged": "Повреждено",
  "Reserved": "В резерве",
  "Booked out": "Выдано",
  "Held": "Не в продаже",
  "On request": "По запросу",
  "Price on request": "Цена по запросу",
  "Recommended price {p}": "Рекомендованная цена {p}",
  "Sizes to order: {s}": "Размеры под заказ: {s}",
  "Can also be ordered": "Также можно заказать",
  "sizes {s}": "размеры {s}",
  "{n} in transit": "{n} в пути",
  "{n} to order": "{n} под заказ",
  "Shipped {date}": "Отправлено {date}",
  "Price when it arrives": "Цена после поступления",
  "All": "Все",
  "Filters": "Фильтры",
  "Sort": "Сортировка",
  "Newest arrivals": "Сначала новые",
  "Brand A–Z": "Бренд А–Я",
  "Price: low to high": "Цена: по возрастанию",
  "Price: high to low": "Цена: по убыванию",
  "Reference": "Артикул",
  "Least complete first": "Сначала неполные",
  "Search in this list": "Поиск в этом списке",
  "{n} models": "Моделей: {n}",
  "Showing {a} of {n}": "Показано {a} из {n}",
  "Show more": "Показать ещё",
  "Could not read every filter of the old link. Open it again in a moment.": "Не все фильтры старой ссылки удалось прочитать. Откройте её ещё раз чуть позже.",
  "The catalogue list is being updated.": "Список каталога обновляется.",
  "Please try again in a few minutes, or tell the administrator.": "Попробуйте через несколько минут или сообщите администратору.",
  "Not carried over from the old link: {x}": "Не перенесено из старой ссылки: {x}",
  "Nothing matches.": "Ничего не найдено.",
  "Try fewer words, or take a filter off.": "Попробуйте меньше слов или снимите фильтр.",
  "Clear all": "Сбросить всё",
  "Show {n}": "Показать: {n}",
  "Updating…": "Обновление…",
  "Could not count. Retry": "Не удалось посчитать. Повторить",
  "Gender": "Пол",
  "Price, UZS": "Цена, сум",
  "from": "от",
  "to": "до",
  "Only models with key details still TBC": "Только модели, где не хватает ключевых данных",
  "Key details TBC": "Ключевые данные уточняются",
  "Ref.": "Арт.",
  "from {p}": "от {p}",
  "All brands": "Все бренды",
  "Women": "Женское", "Men": "Мужское", "Unisex": "Унисекс",
  "Stock": "Наличие",
  "Size": "Размер",
  "Size {s}": "Размер {s}",
  "Back to list": "Назад к списку",
  "Close": "Закрыть",
  "Search: “{q}”": "Поиск: «{q}»",
  "price from {p}": "цена от {p}",
  "price to {p}": "цена до {p}",
  "TBC": "Уточняется",
  // model placeholder
  "Model": "Модель",
  "Model name and number": "Модель и артикул",
  "Material": "Материал",
  "Price": "Цена",
  "Sizes in stock": "Размеры в наличии",
  "Colours": "Цвета",
  "The full model page — specifications, stones, the advisor's notes and matching pieces — comes in the next part.":
    "Полная страница модели — характеристики, камни, заметки для консультанта и парные изделия — появится в следующей части.",
  "Matching pieces": "Парные изделия",
  "pieces": "шт.",
  "Back": "Назад",
};
const CATS = {
  jewellery: { en: "Jewellery", ru: "Украшения" },
  watch: { en: "Watches", ru: "Часы" },
  accessory: { en: "Accessories", ru: "Аксессуары" },
};
const CAT_ORDER = ["jewellery", "watch", "accessory"];
const TYPES = {
  ring:             { en: ["Ring", "Rings"], ru: ["Кольцо", "Кольца"], cat: "jewellery" },
  earrings:         { en: ["Earrings", "Earrings"], ru: ["Серьги", "Серьги"], cat: "jewellery" },
  necklace:         { en: ["Necklace", "Necklaces"], ru: ["Колье", "Колье"], cat: "jewellery" },
  bracelet:         { en: ["Bracelet", "Bracelets"], ru: ["Браслет", "Браслеты"], cat: "jewellery" },
  cufflinks:        { en: ["Cufflinks", "Cufflinks"], ru: ["Запонки", "Запонки"], cat: "jewellery" },
  watch:            { en: ["Watch", "Watches"], ru: ["Часы", "Часы"], cat: "watch" },
  strap:            { en: ["Strap", "Straps"], ru: ["Ремешок", "Ремешки"], cat: "accessory" },
  clasp:            { en: ["Clasp", "Clasps"], ru: ["Застёжка", "Застёжки"], cat: "accessory" },
  bracelet_element: { en: ["Bracelet element", "Bracelet elements"], ru: ["Элемент браслета", "Элементы браслетов"], cat: "accessory" },
};
const TYPE_ORDER = Object.keys(TYPES);
const GENDERS = { women: "Women", men: "Men", unisex: "Unisex" };
const COLOUR_NAMES = { WG: ["White gold", "Белое золото"], YG: ["Yellow gold", "Жёлтое золото"], PG: ["Rose gold", "Розовое золото"], RG: ["Rose gold", "Розовое золото"] };
const SORTS = [["newest", "Newest arrivals"], ["brand", "Brand A–Z"], ["price_asc", "Price: low to high"], ["price_desc", "Price: high to low"], ["reference", "Reference"], ["completeness", "Least complete first"]];

// "Least complete first" and "only models with details still TBC" are data clean-up tools: the catalogue owner's, not the floor's.
const canManage = () => !!(S.session && S.session.can_manage) && !S.client;
const sortsShown = () => SORTS.filter(([k]) => k !== "completeness" || canManage());

function initialLang() {
  try { const v = localStorage.getItem(LANG_KEY); if (v === "en" || v === "ru") return v; } catch (e) { /* blocked */ }
  return /^ru\b/i.test(navigator.language || "") ? "ru" : "en";
}
let LANG = initialLang();
const LOC = () => (LANG === "ru" ? "ru-RU" : "en-GB");
function tr(s, vars) {
  let out = (LANG === "ru" && Object.prototype.hasOwnProperty.call(RU, s)) ? RU[s] : s;
  if (vars) out = out.replace(/\{(\w+)\}/g, (m, k) => (k in vars ? String(vars[k]) : m));
  return out;
}
const catName = (c) => (CATS[c] ? CATS[c][LANG] : c);
const typeName = (t, plural) => (TYPES[t] ? TYPES[t][LANG][plural ? 1 : 0] : t);
function setLang(l) {
  LANG = l;
  try { localStorage.setItem(LANG_KEY, l); } catch (e) { /* ignore */ }
  document.documentElement.lang = l;
  render();
  if (S.sheet) renderSheetV2();   // the sheet's words change: the one time an open sheet is drawn again
}

/* ------------------------------------------------------------------ state */
const S = {
  session: null,
  locked: true,
  ref: null,               // reference: brands, categories, collections
  list: null,              // { key, rows, total, loading, error }
  recent: null,            // rows for the start screen
  arrivals: null,
  model: null,             // { id, data, error }
  hide: false,
  offline: false,
  sheet: null,             // a copy of the filters being edited
};

/* ---------------------------------------------------------------- helpers */
const $ = (sel, root) => (root || document).querySelector(sel);
function el(tag, props = {}, kids = []) {
  const n = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (k === "class") { if (v) n.className = v; }
    else if (k === "text") n.textContent = v;
    else if (k === "value") n.value = v;
    else if (k.startsWith("on")) n.addEventListener(k.slice(2).toLowerCase(), v);
    else if (v !== null && v !== undefined && v !== false) n.setAttribute(k, v === true ? "" : v);
  }
  for (const kid of [].concat(kids)) {
    if (kid === null || kid === undefined || kid === false) continue;
    n.appendChild(typeof kid === "string" ? document.createTextNode(kid) : kid);
  }
  return n;
}
function svg(path, extra) {
  const ns = "http://www.w3.org/2000/svg";
  const s = document.createElementNS(ns, "svg");
  s.setAttribute("viewBox", "0 0 24 24"); s.setAttribute("fill", "none"); s.setAttribute("stroke", "currentColor");
  s.setAttribute("stroke-width", "1.8"); s.setAttribute("stroke-linecap", "round"); s.setAttribute("stroke-linejoin", "round");
  s.setAttribute("aria-hidden", "true");
  if (extra) s.setAttribute("class", extra);
  for (const d of [].concat(path)) { const p = document.createElementNS(ns, "path"); p.setAttribute("d", d); s.appendChild(p); }
  return s;
}
const ICON = {
  search: ["M11 18a7 7 0 1 0 0-14 7 7 0 0 0 0 14z", "M20 20l-4-4"],
  eye: ["M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z", "M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6z"],
  eyeOff: ["M3 3l18 18", "M10.6 6.1A10.6 10.6 0 0 1 12 6c6.4 0 10 6 10 6a17 17 0 0 1-3.2 3.9", "M6.6 6.6C3.7 8.4 2 12 2 12s3.6 6 10 6a9.7 9.7 0 0 0 5.4-1.6", "M9.9 9.9a3 3 0 0 0 4.2 4.2"],
  moon: ["M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z"],
  filter: ["M4 6h16", "M7 12h10", "M10 18h4"],
};
function store(key, val) {
  try {
    if (val === undefined) return localStorage.getItem(key);
    if (val === null) localStorage.removeItem(key); else localStorage.setItem(key, val);
  } catch (e) { return null; }
  return null;
}
function toast(msg) {
  const t = $("#toast");
  // the kit's undo bar (ui/undo.js) sits where the toast shows: while it is up, the toast goes above it
  const bar = document.querySelector(".kit-undo");
  t.style.bottom = bar ? Math.ceil(window.innerHeight - bar.getBoundingClientRect().top + 8) + "px" : "";
  t.textContent = msg; t.classList.add("show");
  clearTimeout(toast._t); toast._t = setTimeout(() => t.classList.remove("show"), 2400);
}
const cap = (s) => (s ? String(s).charAt(0).toUpperCase() + String(s).slice(1) : s);
function fmtUZS(n) {
  if (n === null || n === undefined || n === "") return null;
  if (S.hide) return "•••";
  return Number(n).toLocaleString(LOC(), { maximumFractionDigits: 0 }).replace(/,/g, " ") + (LANG === "ru" ? " сум" : " UZS");
}
// Like fmtUZS but always shows the number (for filter pills), ignoring the hide-amounts toggle.
const fmtAmt = (n) => Number(n).toLocaleString(LOC(), { maximumFractionDigits: 0 }).replace(/,/g, " ") + (LANG === "ru" ? " сум" : " UZS");
// What a design is on a card and in the page header, first match wins: in stock, in transit, to order (marked, with nothing
// in stock or on its way), held (its only pieces are damaged, reserved or booked out) or sold out.
// The same fields come on a colour (variant), so the design page asks it of a colour too.
const availOf = (m) => (m.in_stock ? "in" : m.qty_transit > 0 ? "transit" : m.to_order ? "order" : heldState(m) || "out");
// The one word for each, on the card, the design page, a colour's chip and the selection.
const STOCK_WORD = { in: "In stock", transit: "In transit", order: "To order", damaged: "Damaged", reserved: "Reserved", booked: "Booked out", held: "Held", request: "On request", out: "Sold out" };
// Held pieces (22 Dec 2026). The service says `held`; why (the three counts) it says only to a page that asks, and the page
// asks out of client view only (call). In client view a held design is "On request", whatever is known of it. "Held" is the
// neutral word for staff while the reason is not there yet (client view just left). A service from before says neither: "Sold out".
const HELD_COUNTS = [["qty_damaged", "damaged"], ["qty_reserved", "reserved"], ["qty_booked_out", "booked"]];
const heldOn = () => !!(S.ref && S.ref.capabilities && S.ref.capabilities.held_reasons);
const isHeld = (m) => !!m.held || HELD_COUNTS.some(([k]) => m[k] > 0);
const heldState = (m) => (!isHeld(m) ? null : S.client ? "request" : (HELD_COUNTS.find(([k]) => m[k] > 0) || [null, "held"])[1]);
// The colour a design opens on: the one asked for, else the first in stock, on its way, to order, held, or the first.
const colourShown = (variants, want) => variants.find((x) => x.variant_id === want) || variants.find((x) => x.in_stock) || variants.find((x) => x.qty_transit > 0)
  || variants.find((x) => x.to_order) || variants.find(isHeld) || variants[0];
// Takes the reasons out of an answer, or of what the page keeps: client view holds none, not even in memory.
function dropReasons(x) {
  if (!x || typeof x !== "object") return x;
  for (const [k] of HELD_COUNTS) if (k in x) delete x[k];
  for (const v of Object.values(x)) dropReasons(v);
  return x;
}
// A design to order shows its order price, or "Price on request" when it has none; the eye hides both like any price.
function orderPriceLine(min, max) {
  if (S.hide) return "•••";
  if (!min && !max) return tr("Price on request");
  // an order price is a recommended price, not a shelf price (owner, 3 Dec 2026): it always says so
  return tr("Recommended price {p}", { p: !min || !max || min === max ? fmtUZS(min || max) : tr("from {p}", { p: fmtUZS(min) }) });
}
function priceLine(m) {
  if (!m.price_min_uzs && !m.price_max_uzs) return "";
  if (S.hide) return "•••";
  if (m.price_min_uzs === m.price_max_uzs || !m.price_max_uzs) return fmtUZS(m.price_min_uzs || m.price_max_uzs);
  return tr("from {p}", { p: fmtUZS(m.price_min_uzs) });
}
const mono = () => MONO_NAVY;
// The name a model is known by on the floor: its model name, else its collection, else its type.
function modelTitle(m) {
  return m.model_name || m.collection || typeName(m.retail_category) || m.article;
}
function modelSub(m) {
  const bits = [];
  if (m.collection && m.model_name && !String(m.model_name).toLowerCase().includes(String(m.collection).toLowerCase())) bits.push(m.collection);
  bits.push(typeName(m.retail_category));
  return bits.join(" · ");
}

/* --------------------------------------------------------------------- api */
async function call(action, payload = {}) {
  const body = { action, ...payload };
  if (S.session) body.token = S.session.token;
  // why a piece is held: asked by staff's page only, and only of a service that knows the question
  const hasReasons = heldOn() && (action === "model" || action === "facets" || (action === "list" && !payload.filter_version));
  if (hasReasons && !S.client) body.held_reasons = true;
  let res;
  try {
    res = await fetch(API, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  } catch (e) {
    setOffline(true);
    throw new Error(tr("No connection. Check the Wi-Fi and try again."));
  }
  setOffline(false);
  let data = {};
  try { data = await res.json(); } catch (e) { /* empty */ }
  if (!res.ok) {
    if (res.status === 401 || res.status === 403) lockDown();
    const err = new Error(data.error ? tr(data.error) : tr("Request failed ({n})", { n: res.status }));
    err.status = res.status;
    throw err;
  }
  // the view changed while the answer was on its way: client view takes no reason; staff's page asks again for it
  if (S.client) return dropReasons(data);
  if (hasReasons && !body.held_reasons && !S.locked) return call(action, payload);
  return data;
}
function setOffline(v) {
  if (S.offline === v) return;
  S.offline = v;
  const host = $("#net");
  host.innerHTML = "";
  if (v) host.appendChild(el("div", { class: "netbar", role: "status", text: tr("No connection — the catalogue will catch up when it is back.") }));
}
window.addEventListener("online", () => { if (S.offline && !S.locked) route(); });

/* ------------------------------------------------------------------ routes
   Everything the screen shows is in the address, so the iPad's back button
   and a shared link both land on the same view:
     #/                          start
     #/brands  #/categories  #/types  #/collections[?brand=…]
     #/list?brand=…&type=…&avail=…&q=…   the reference list (filtersFromV2; older forms: fromOldAddress)
     #/model/<reference>         a model                                   */
function parseHash() {
  const h = location.hash.replace(/^#/, "") || "/";
  const [path, qs] = h.split("?");
  const parts = path.split("/").filter(Boolean).map((p) => { try { return decodeURIComponent(p); } catch (e) { return p; } });
  const params = new URLSearchParams(qs || "");
  return { view: parts[0] || "start", arg: parts[1] || null, params };
}
// The availability a list shows when its address names none (owner, 2 Dec 2026): what is in the boutique, so the
// Catalogue opens on the floor. A choice the person makes (the All / In stock switch, the Stock chips, taking the
// pill off) holds for the session; a search with text looks in everything, so a reference not in stock is found.
const AVAIL_KEY = "cat_avail";
const AVAILS = ["all", "boutique", "transit", "order", "out", "held"];
const isAvail = (v) => AVAILS.includes(v) && (v !== "held" || heldOn());   // "held": only with a service that knows it
// a staff member's "Held" does not become the client's list
function availPref() { try { const v = sessionStorage.getItem(AVAIL_KEY); return isAvail(v) && !(v === "held" && S.client) ? v : null; } catch (e) { return null; } }
function chooseAvail(v) { if (!isAvail(v)) return; try { sessionStorage.setItem(AVAIL_KEY, v); } catch (e) { /* private mode: the default stays */ } }
const defaultAvail = (q) => (q ? "all" : availPref() || "boutique");
// Every list link the page builds: the address of a list, from a full filter object or the loose one a tile gives.
function listHash(f) { return listHashV2(f); }

// Old addresses. Links and bookmarks made before the page had one list engine say some filters another way:
//   stock=in|transit|order|out|all   -> avail=boutique|transit|order|out|all ("in" was the boutique or in transit;
//                                       it now opens what is in the boutique, and In transit is its own filter)
//   collection=<name>                -> coll=<brand>::<name>, for each brand that has it (among the brands named)
//   nostones=1                       -> stonep=without_stones
//   size=<label> (52, M…)            -> the typed sizes with that label, asked from the filter's own options
//   cmin= / cmax= (case, mm)         -> the case sizes on file within that range, asked the same way
// brand, category, type, gender, metal, stone, movement, q, pmin, pmax, incomplete and sort are written as before.
// The list opens on the translated filters and the address is rewritten in the new form. A part that finds no
// equivalent (a size or a collection that is no longer there) is named in a toast instead of being dropped unseen.
const OLD_STOCK = { in: "boutique", transit: "transit", order: "order", out: "out", all: "all" };
function isOldAddress(params) {
  return ["stock", "collection", "nostones", "cmin", "cmax"].some((k) => params.has(k)) || params.getAll("size").some((x) => !SZ_RE.test(x));
}
async function fromOldAddress(params) {
  const p = new URLSearchParams(params);
  const lost = [];
  if (!p.has("avail") && OLD_STOCK[p.get("stock")]) p.set("avail", OLD_STOCK[p.get("stock")]);
  if (!p.has("stonep") && p.get("nostones") === "1" && !p.getAll("stone").length) p.set("stonep", "without_stones");
  const brands = p.getAll("brand");
  for (const name of p.getAll("collection")) {
    const owners = ((S.ref && S.ref.collections) || []).filter((c) => c.collection === name && (!brands.length || brands.includes(c.brand))).map((c) => c.brand);
    const of = owners.length ? owners : brands.length === 1 ? brands : [];
    for (const b of of) p.append("coll", b + "::" + name);
    if (!of.length) lost.push(name);
  }
  const o = filtersFromV2(p);
  const labels = params.getAll("size").map((x) => String(x).trim()).filter((x) => x && !SZ_RE.test(x));
  const num = (v) => { const n = Number(String(v || "").replace(",", ".")); return Number.isFinite(n) && n > 0 ? n : null; };
  const lo = num(params.get("cmin")), hi = num(params.get("cmax"));
  const mm = LANG === "ru" ? "мм" : "mm";
  const caseWord = tr("Case size, mm") + ": " + (lo ? "≥ " + lo + " " + mm : "") + (lo && hi ? ", " : "") + (hi ? "≤ " + hi + " " + mm : "");
  if (labels.length || lo || hi) {
    try {
      const d = await call("facets", v2Req(o, { limit: 1, offset: 0 }));
      const opts = (key) => ((d.facets || []).find((x) => x.key === key) || { options: [] }).options || [];
      for (const l of labels) {
        const hits = opts("sizes").filter((op) => op.metadata && String(op.metadata.value).trim() === l);
        for (const op of hits) { S.sizeLabels[op.value] = op.metadata.value; if (!o.sizes.includes(op.value)) o.sizes.push(op.value); }
        if (!hits.length) lost.push(tr("Size {s}", { s: l }));
      }
      if (lo || hi) {
        const within = opts("case_diameters_mm").map((op) => op.value).filter((v) => typeof v === "number" && (!lo || v >= lo) && (!hi || v <= hi));
        o.case_diameters_mm = [...new Set(o.case_diameters_mm.concat(within))].slice(0, 100);
        if (!within.length) lost.push(caseWord);
      }
    } catch (e) {
      // the question failed, which says nothing about the size: the old address is kept, so the next opening asks again
      return { o, lost: [], failed: true };
    }
  }
  return { o, lost, failed: false };
}
const go = (hash) => { if (location.hash === hash) route(); else location.hash = hash; };
// Returning to a list restores where it was: the scroll position is saved on the
// list we are leaving, and put back when we land on it again (browser back, the
// model page's Back button, or a filter pill).
window.addEventListener("hashchange", () => {
  if (S.curView === "list" && S.list) S.list.scrollY = window.scrollY;
  S.histDepth = (S.histDepth || 0) + 1;
  S.layerPushed = false; closeAllLayers();
  if (clientMark() && !(history.state && history.state.catClient)) { try { history.replaceState(clientMark(), "", location.href); } catch (e) { /* ignore */ } }
  route();
});
// Opened from another tool's page (ui/back.js): the way back to it, for the Back button of the page the person landed
// on. None in client view (the client is not taken out of the catalogue) and none once the person has moved on inside
// the catalogue: that step has its own history entry, and the normal Back applies.
const xtBack = () => (S.client || S.locked ? null : kitBackHere());
// A link to another tool's page from a model's page: the page it opens offers "Back to model".
const xtLink = (a) => kitBackLink(a, { from: TOOL_ID, thing: "model", lang: () => LANG });
// The Back button of a page that was opened from another tool and has none of its own (the list); null otherwise.
function xtBackButton() {
  if (!xtBack()) return null;
  return el("button", { class: "mp-back xt", type: "button", id: "xt-back", onclick: () => { kitBackGo(LANG); } }, [svg(["M10 19l-7-7 7-7", "M3 12h18"]), kitBackLabel(LANG)]);
}
// The model page's Back button: step back through the in-app history when there is
// any (so the list comes back exactly as it was), otherwise fall back to a sensible list.
function goBack(fallbackHash) {
  if (S.histDepth > 0) { try { history.back(); return; } catch (e) { /* ignore */ } }
  go(fallbackHash || "#/");
}

// A page change starts a request and the person can move on before it answers. Each request therefore remembers what it
// was for (the object it will fill, the sign-in it was made under) and, when the answer comes, is dropped unless that is
// still what the page holds. What is guarded: after a newer request of the same kind (model A, then model B) or a
// sign-out, the older answer is dropped: it neither replaces the view, nor lands in "recently opened", nor moves the
// scroll. What is not: leaving for a page of another kind does not cancel a model request (model A, then the list):
// A's late answer still fills A's slot and records A in "recently opened" (A was opened), but does not repaint or
// scroll the list, because the page no longer shows A.
async function route() {
  if (S.locked) return render();
  const r = parseHash();
  const sess = S.session;
  const live = () => !S.locked && S.session === sess;
  const stillHere = () => { const c = parseHash(); return c.view === r.view && c.arg === r.arg; };
  if (r.view === "list") {
    // The list needs the server's filter engine (filter_version 2). If the server says it is off, the list area
    // says so (renderList); the reference is asked once more first, in case it has been turned on since.
    if (!v2on()) {
      const mine = S.list = { key: "off", off: true, f: emptyV2(), rows: null, ids: [], total: 0 };
      try { await loadRef(); } catch (e) { /* the message stays */ }
      if (!live() || S.list !== mine) return;
      if (!stillHere()) return;
    }
    if (v2on()) {
      let o;
      if (isOldAddress(r.params)) {
        const at = location.hash;
        const t = await fromOldAddress(r.params);
        if (!live() || location.hash !== at) return;
        o = t.o;
        if (!t.failed) { try { history.replaceState(history.state, "", listHashV2(o)); } catch (e) { /* ignore */ } }
        else toast(tr("Could not read every filter of the old link. Open it again in a moment."));
        if (t.lost.length) toast(tr("Not carried over from the old link: {x}", { x: t.lost.join(", ") }));
      } else o = filtersFromV2(r.params);
      const key = JSON.stringify(v2Req(o));
      if (!S.list || S.list.key !== key) {
        const mine = S.list = { key, f: o, rows: null, ids: [], total: 0, loading: true };
        render();
        try {
          const d = await v2List(o, 0, PAGE);
          if (!live() || S.list !== mine) return;
          mine.rows = d.rows; mine.ids = d.ids; mine.total = d.total; mine.pref = d.pref;
        } catch (e) { if (live() && S.list === mine) mine.error = e.message; }
        if (!live() || S.list !== mine) return;
        mine.loading = false;
        if (!stillHere()) return;
      }
    }
  } else if (r.view === "model" && r.arg) {
    if (!S.model || S.model.id !== r.arg) {
      const mine = S.model = { id: r.arg, data: null };
      render();
      let d = null, err = null;
      try { d = await call("model", { model_id: r.arg }); } catch (e) { err = e; }
      if (!live() || S.model !== mine) return;
      if (err) mine.error = err.message; else { mine.data = d; rememberModel(r.arg); }
      if (!stillHere()) return;
    }
  } else if (r.view === "start") {
    loadStart();
  } else if (r.view === "reports") {
    const st = ["open", "fixed", "rejected"].includes(r.params.get("status")) ? r.params.get("status") : "open";
    if (!S.reports || S.reports.status !== st) { loadReports(st); return; }
  }
  render();
  if (r.view === "list" && S.list) window.scrollTo(0, S.list.keepScroll ? window.scrollY : (S.list.scrollY || 0));
  else window.scrollTo(0, 0);
  if (S.list) S.list.keepScroll = false;
  S.curView = r.view;
}

/* --------------------------------------------------------- recently opened */
function recentIds() {
  try { const a = JSON.parse(store(RECENT_KEY) || "[]"); return Array.isArray(a) ? a.filter((x) => typeof x === "string").slice(0, RECENT_MAX) : []; }
  catch (e) { return []; }
}
function rememberModel(id) {
  const ids = [id, ...recentIds().filter((x) => x !== id)].slice(0, RECENT_MAX);
  store(RECENT_KEY, JSON.stringify(ids));
  S.recent = null;
}
async function loadStart() {
  const ids = recentIds();
  if (ids.length && !S.recent) {
    S.recent = { rows: null };
    call("list", { ids, limit: RECENT_MAX, sort: "reference" }).then((d) => {
      const byId = new Map(d.rows.map((m) => [m.model_id, m]));
      S.recent = { rows: ids.map((i) => byId.get(i)).filter(Boolean) };
      if (parseHash().view === "start") render();
    }).catch(() => { S.recent = { rows: [] }; });
  }
  if (!S.arrivals && v2on()) {
    S.arrivals = { rows: null };
    // the first of the list "See all" opens: in the boutique, newest first
    v2List({ ...emptyV2(), availability: "boutique" }, 0, 8).then((d) => {
      S.arrivals = { rows: d.rows };
      if (parseHash().view === "start") render();
    }).catch(() => { S.arrivals = { rows: [] }; });
  }
}

/* ------------------------------------------------------------------ render */
const TOOL_ID = "catalogue";
const toolName = (full) => kitToolName(TOOL_ID, LANG, full);
function render() {
  document.documentElement.lang = LANG;
  document.title = "Delardi " + toolName(true);
  const app = $("#app");
  app.innerHTML = "";
  app.className = S.locked ? "gated" : "";
  if (S.locked || !kitDlgOpen()) app.setAttribute("aria-hidden", S.locked ? "true" : "false");   // an open kit dialog keeps it hidden
  // the kit's bar, and under it the client band; pinned together
  app.appendChild(el("div", { class: "top" }, [renderHeader(), clientBand()]));
  document.documentElement.classList.toggle("client", !!S.client && !S.locked);
  const main = el("main", { id: "main" });
  app.appendChild(main);
  if (S.offlineBoot) { app.className = ""; main.append(...renderOffline()); return; }
  if (S.locked) { main.appendChild(renderStartShell()); renderGate(); return; }
  const r = parseHash();
  const add = main.append.bind(main);
  main.append = (...kids) => add(...kids.filter(Boolean));
  if (r.view === "brands") main.append(...renderBrands());
  else if (r.view === "categories") main.append(...renderCategories());
  else if (r.view === "cat") main.append(...renderCatSub(r.arg));
  else if (r.view === "types") main.append(...renderCategories());   // the old "Retail category" way in: Category opens the same kinds
  else if (r.view === "collections") main.append(...renderCollections(r.params.get("brand")));
  else if (r.view === "list") main.append(...renderList().filter(Boolean));
  else if (r.view === "model") main.append(...renderModel());
  else if (r.view === "reports") main.append(...renderReports());
  else if (r.view === "selection") main.append(...renderSelection());
  else main.append(...renderStart());
  // the open sheet is brought up to date in place, never drawn again: its focus, caret, keyboard and scroll stay
  // (a list that arrives after Filters opened, the connection coming back, Show more). The language drawn again only.
  if (S.sheet) { if (S.sheetEls && S.sheetEls.goBtn.isConnected) syncSheetV2(); else renderSheetV2(); }
  if (S.report) renderReport();
  if (S.selSheet) renderSheetOptions();
  syncSticky();
}

// The kit's top bar and menu (ui/shell.js kitHeader). The switches: the selection, client view and hide amounts (in
// the bar from 600 px, in the menu on a phone). Client view is the kit's client bar: language and the way out only.
// Locked (or no connection at start): language only.
function renderHeader() {
  return kitHeader({
    tool: TOOL_ID, lang: LANG,
    mode: S.locked ? "signedout" : S.client ? "client" : "normal",
    person: S.session && !S.locked ? S.session.name : null,
    titleHref: "#/",
    sections: S.locked ? [] : catSections(),
    switches: () => [selectionHeaderButton(), clientButton(), amountsButton()],
    onLang: (l) => { if (l !== LANG) setLang(l); },
    onLock: lockNow,
    onLeaveClient: () => setClient(false),
    leaveClientLabel: tr("Leave client view"), leaveClientShort: tr("Leave"),
  });
}
// The menu's "This tool": the catalogue's ways in, as on the start screen; the reports for the catalogue's owner.
function catSections() {
  const view = parseHash().view;
  const cur = { start: "", brands: "brands", categories: "categories", cat: "categories", types: "categories", collections: "collections", selection: "selection", reports: "reports" }[view];
  const list = [["", "Home"], ["brands", "Brands"], ["categories", "Category"], ["collections", "Collections"], ["selection", "Selection"]];
  if (S.ref && S.ref.can_manage) list.push(["reports", "Error reports"]);
  return list.map(([k, label]) => ({ label: tr(label), href: "#/" + k, current: cur === k }));
}
// The switches are asked for twice (bar and menu): each call builds new nodes, with no id. The label shows in the
// menu, and in the bar from 1100 px (sw-lbl) or never (sw-lbl-menu).
function amountsButton() {
  const label = tr(S.hide ? "Show amounts" : "Hide amounts");
  return el("button", { class: "kit-hbtn", type: "button", "aria-pressed": S.hide ? "true" : "false", title: label, "aria-label": label,
    onclick: () => { S.hide = !S.hide; store(HIDE_KEY, S.hide ? "1" : null); toast(tr(S.hide ? "Amounts hidden." : "Amounts shown.")); render(); },
  }, [svg(S.hide ? ICON.eyeOff : ICON.eye), el("span", { class: "sw-lbl-menu", text: label })]);
}
function crumbs(items) {
  const kids = [];
  items.forEach((it, i) => {
    if (i) kids.push(el("span", { class: "sep", text: "›" }));
    kids.push(it.href ? el("a", { href: it.href, text: it.text }) : el("span", { text: it.text }));
  });
  return el("nav", { class: "crumbs", "aria-label": "Breadcrumbs" }, kids);
}

/* ------------------------------------------------------------------- start */
function searchBox(initial) {
  const input = el("input", { type: "search", id: "q-start", value: initial || "", placeholder: tr("Search by reference, serial, name, collection, stone, metal…"), "aria-label": tr("Find a piece"), autocomplete: "off", enterkeyhint: "search" });
  const form = el("form", { class: "bigsearch", role: "search", onsubmit: (e) => {
    e.preventDefault();
    const q = input.value.trim();
    go(listHash({ q }));
  } }, [svg(ICON.search, "ico"), input, el("button", { class: "go", type: "submit", text: tr("Search") })]);
  return form;
}
function renderStartShell() {
  return el("div", { class: "hero" }, [el("img", { class: "mono", src: mono(), alt: "" }), el("h1", { text: tr("Find a piece") })]);
}
function renderStart() {
  const ref = S.ref || {};
  const brands = ref.brands || [];
  const inStock = brands.reduce((a, b) => a + b.in_stock, 0);
  const collections = ref.collections || [];
  const entry = el("div", { class: "entry" }, [
    el("a", { href: "#/brands" }, [el("div", { class: "k", text: tr("Brands") }), el("div", { class: "n", text: tr("{n} brands", { n: brands.filter(brandShown).length }) }), el("div", { class: "c", text: brands.filter(brandShown).slice(0, 4).map((b) => b.brand).join(" · ") + (brands.filter(brandShown).length > 4 ? " …" : "") })]),
    el("a", { href: "#/categories" }, [el("div", { class: "k", text: tr("Category") }), el("div", { class: "n", text: tr("{n} categories", { n: Object.values(catCounts()).filter((c) => c.in_stock > 0).length }) }), el("div", { class: "c", text: CAT_ORDER.filter((c) => (catCounts()[c] || {}).in_stock > 0).map(catName).join(" · ") })]),
    el("a", { href: "#/collections" }, [el("div", { class: "k", text: tr("Collections") }), el("div", { class: "n", text: tr("{n} collections", { n: collections.filter((c) => c.in_stock > 0).length }) }), el("div", { class: "c", text: collections.filter((c) => c.in_stock).slice(0, 3).map((c) => c.collection).join(" · ") + " …" })]),
    selectionEntry(),
  ]);
  const out = [
    el("div", { class: "hero" }, [el("img", { class: "mono", src: mono(), alt: "" }), el("h1", { text: tr("Find a piece") }),
      S.client ? null : el("p", { text: tr("{s} in stock · {t} models", { s: inStock, t: brands.reduce((a, b) => a + b.models, 0) }) }),
      reportsLink() ? el("p", {}, [reportsLink()]) : null]),
    searchBox(""),
    entry,
  ];
  if (S.recent && S.recent.rows && S.recent.rows.length) {
    out.push(el("div", { class: "section-h" }, [el("h2", { text: tr("Opened recently") }),
      el("button", { class: "linkbtn", type: "button", onclick: () => { store(RECENT_KEY, null); S.recent = null; render(); }, text: tr("Clear") })]));
    out.push(el("div", { class: "cards", style: "margin-bottom:30px" }, S.recent.rows.slice(0, 8).map(card)));
  }
  // New arrivals are the head of the list; with the list off (filter_version 1) there is nothing to head
  if (v2on()) {
    out.push(el("div", { class: "section-h" }, [el("h2", { text: tr("New arrivals") }), el("a", { href: listHash({ availability: "boutique" }), text: tr("See all") })]));
    if (!S.arrivals || !S.arrivals.rows) out.push(el("div", { class: "cards" }, Array.from({ length: 4 }, () => el("div", { class: "skel" }))));
    else out.push(el("div", { class: "cards" }, S.arrivals.rows.map(card)));
  }
  return out;
}

/* ------------------------------------------------------------------- tiles */
// v9 (26 Oct 2026): brand logos, one-colour navy PNGs in catalogue/brands/ (light in the dark theme).
// 3 Dec 2026: Akillis, Franck Muller and Vhernier, made the same way from the brands' own vector logos.
const BRAND_LOGOS = ["Akillis", "Bulgari", "Chimento", "Chronoswiss", "Cyrus", "Dinh Van", "Fabio Collection", "Franck Muller", "Genius", "Gerald Charles",
  "Girard-Perregaux", "Hublot", "Leo Pizzo", "Messika", "Palmiero", "Stephen Webster", "Vhernier"];
const logoSlug = (b) => b.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
const brandLogo = (b) => (BRAND_LOGOS.includes(b) ? "brands/" + logoSlug(b) + ".png" : null);
// v14 (9 Nov 2026): generic category-tile illustrations (navy+gold on cream,
// one cohesive set) in catalogue/cat-tiles/. Keyed by category, kind of piece
// and watch movement; a tile without one falls back to the serif word.
const TILE_DIR = "cat-tiles/";
const CAT_IMG = { watch: "cat-watches", jewellery: "cat-jewellery", accessory: "cat-accessories" };
const TYPE_IMG = { ring: "type-ring", earrings: "type-earrings", necklace: "type-necklace", bracelet: "type-bracelet", cufflinks: "type-cufflinks", strap: "type-strap", clasp: "type-clasp", bracelet_element: "type-bracelet-element", watch: "cat-watches" };
const MOVE_IMG = { automatic: "move-automatic", quartz: "move-quartz", manual: "move-manual" };
const catImg = (k) => (CAT_IMG[k] ? TILE_DIR + CAT_IMG[k] + ".webp" : null);
const typeImg = (k) => (TYPE_IMG[k] ? TILE_DIR + TYPE_IMG[k] + ".webp" : null);
const moveImg = (k) => (MOVE_IMG[k] ? TILE_DIR + MOVE_IMG[k] + ".webp" : null);
function tile(href, name, meta, opts = {}) {
  const art = opts.img
    ? [el("img", { class: "catimg", src: opts.img, alt: opts.word || name, loading: "lazy" })]
    : opts.logo
    ? [el("img", { class: "logo", src: opts.logo, alt: opts.word || name, loading: "lazy" })]
    : opts.word ? [el("div", { class: "word", text: opts.word })] : [el("img", { src: mono(), alt: "" })];
  return el("a", { class: "tile" + (opts.dim ? " dim" : "") + (opts.logo ? " has-logo" : "") + (opts.img ? " has-img" : ""), href }, [
    el("div", { class: "art" }, art),
    el("div", { class: "body" }, [el("div", { class: "name", text: name }), S.client ? null : el("div", { class: "meta", text: meta })]),
  ]);
}
const stockMeta = (s, t) => tr("{s} in stock · {t} models", { s, t });
function pageHead(title, sub, trail) {
  return [crumbs([{ text: tr("Home"), href: "#/" }, ...(trail || []), { text: title }]),
    el("h1", { class: "page", text: title }), sub ? el("p", { class: "page-sub", text: sub }) : null, el("hr", { class: "hair" })];
}
// A tile is a way in to what is on the floor: a brand, kind or collection with nothing in stock has none.
// Its sold-out models are still found by search, and in a list set to "All".
function tilesOrNone(tiles) {
  return tiles.length ? el("div", { class: "tiles" }, tiles) : el("div", { class: "empty" }, [el("div", { class: "serif", text: tr("Nothing in stock here.") }), el("p", {}, [el("a", { class: "btn", href: listHash({ availability: "all" }), text: tr("See every model") })])]);
}
// A brand is a way in as soon as the floor can talk about it (owner, 3 Dec 2026): it has pieces in the boutique, pieces
// on their way, or designs that can be ordered. A new brand whose first order is still travelling gets its tile, so the
// team can learn it before the goods arrive. in_transit and to_order count designs, as in_stock does (cat_reference).
const brandShown = (b) => b.in_stock > 0 || b.in_transit > 0 || b.to_order > 0;
function brandMeta(b) {
  const parts = [tr("{s} in stock", { s: b.in_stock })];
  if (b.in_transit > 0) parts.push(tr("{n} in transit", { n: b.in_transit }));
  if (b.to_order > 0) parts.push(tr("{n} to order", { n: b.to_order }));
  parts.push(tr("{n} models", { n: b.models }));
  return parts.join(" · ");
}
// The tile opens the brand's list where there is something to see: the boutique's default, or, for a brand with nothing
// in the boutique yet, its pieces in transit (else its designs to order) instead of an empty "In stock" list.
function brandHref(b) {
  if (b.in_stock > 0) return listHash({ brands: [b.brand] });
  return listHash({ brands: [b.brand], availability: b.in_transit > 0 ? "transit" : "order" });
}
function renderBrands() {
  const brands = (S.ref && S.ref.brands) || [];
  return [...pageHead(tr("Brands"), null),
    tilesOrNone(brands.filter(brandShown).map((b) => tile(brandHref(b), b.brand, brandMeta(b), { word: b.brand, logo: brandLogo(b.brand) })))];
}
function catCounts() {
  const by = {};
  for (const c of (S.ref && S.ref.categories) || []) {
    const k = c.category; by[k] = by[k] || { models: 0, in_stock: 0 };
    by[k].models += c.models; by[k].in_stock += c.in_stock;
  }
  return by;
}
// The retail categories that exist within a category (ring, necklace…), in order.
function catTypes(c) {
  const cats = (S.ref && S.ref.categories) || [];
  return TYPE_ORDER.filter((t) => cats.some((x) => x.category === c && x.retail_category === t));
}
// Watches are one kind of piece, so they split by movement instead (v13). The
// movement facet is global, but movement is only set on watches, so it is the
// watch split. Shown in a fixed order, only those actually present.
const MOVE_ORDER = ["automatic", "quartz", "manual"];
function watchMoves() {
  const mv = (S.ref && S.ref.movements) || [];
  return MOVE_ORDER.map((k) => mv.find((x) => x.key === k)).filter(Boolean);
}
// A category opens a sub-page when it has more than one kind of piece, or — for
// watches — more than one movement to split by.
function catOpensSub(c) {
  return catTypes(c).length > 1 || (c === "watch" && watchMoves().length >= 2);
}
function renderCategories() {
  const by = catCounts();
  const href = (c) => (catOpensSub(c) ? "#/cat/" + encodeURIComponent(c) : listHash({ category: c }));
  return [...pageHead(tr("Category"), null),
    tilesOrNone(CAT_ORDER.filter((c) => by[c] && by[c].in_stock > 0).map((c) => tile(href(c), catName(c), stockMeta(by[c].in_stock, by[c].models), { word: catName(c), img: catImg(c) })))];
}
// A category's sub-page: a tile per kind of piece (Rings, Necklaces…) — or, for
// watches, a tile per movement (Automatic / Quartz / Hand-wound) with an "All
// watches" tile first so the ones with no movement on file stay reachable.
function renderCatSub(cat) {
  if (!CATS[cat]) return renderCategories();
  const head = [...pageHead(catName(cat), null, [{ text: tr("Category"), href: "#/categories" }])];
  if (cat === "watch") {
    const by = catCounts().watch || { models: 0, in_stock: 0 };
    const tiles = (by.in_stock > 0 ? [tile(listHash({ category: "watch" }), tr("All watches"), stockMeta(by.in_stock, by.models), { word: tr("All watches"), img: catImg("watch") })] : [])
      .concat(watchMoves().filter((x) => x.in_stock > 0).map((x) => tile(listHash({ category: "watch", movements: [x.key] }),
        nm(MOVEMENT_NAMES, x.key), stockMeta(x.in_stock, x.models), { word: nm(MOVEMENT_NAMES, x.key), img: moveImg(x.key) })));
    return [...head, tilesOrNone(tiles)];
  }
  const cats = (S.ref && S.ref.categories) || [];
  const rows = TYPE_ORDER.map((t) => cats.find((x) => x.category === cat && x.retail_category === t)).filter((x) => x && x.in_stock > 0);
  return [...head, tilesOrNone(rows.map((x) => tile(listHash({ category: cat, types: [x.retail_category] }),
    typeName(x.retail_category, true), stockMeta(x.in_stock, x.models), { word: typeName(x.retail_category, true), img: typeImg(x.retail_category) })))];
}
function renderCollections(brandSel) {
  const all = ((S.ref && S.ref.collections) || []).filter((c) => c.in_stock > 0);
  const brands = [...new Set(all.map((c) => c.brand))];
  const chips = el("div", { class: "chiprow" }, [
    el("a", { class: "chip", href: "#/collections", "aria-pressed": brandSel ? "false" : "true", text: tr("All brands") }),
    ...brands.map((b) => el("a", { class: "chip", href: "#/collections?brand=" + encodeURIComponent(b), "aria-pressed": brandSel === b ? "true" : "false" },
      [b, el("span", { class: "cnt", text: String(all.filter((c) => c.brand === b).length) })])),
  ]);
  const out = [...pageHead(tr("Collections"), null), chips];
  for (const b of brands) {
    if (brandSel && b !== brandSel) continue;
    const rows = all.filter((c) => c.brand === b).sort((x, y) => x.collection.localeCompare(y.collection));
    out.push(el("h2", { class: "group-h" }, [b, el("span", { class: "c", text: tr("{n} collections", { n: rows.length }) })]));
    out.push(el("div", { class: "tiles" }, rows.map((c) => tile(listHash({ brands: [b], collections: [c.collection] }), c.collection, stockMeta(c.in_stock, c.models), { word: c.collection }))));
  }
  return out;
}

/* -------------------------------------------------------------------- list */
function card(m) {
  // v8 (26 Oct 2026): a model shipped by the brand but not in Colibri yet is "in transit", not sold out.
  const avail = availOf(m);
  const out = avail === "out";
  const dots = (m.colours && m.colours.length > 1) ? el("div", { class: "dots", "aria-label": tr("Colours") }, m.colours.map((c) => {
    const code = (c.colour_code || "").toUpperCase();
    const name = COLOUR_NAMES[code] ? COLOUR_NAMES[code][LANG === "ru" ? 1 : 0] : (c.colour_code || "");
    return el("span", { class: "dot " + (COLOUR_NAMES[code] ? code : "other") + (availOf(c) === "out" ? " out" : ""), title: name });
  })) : null;
  const tbc = m.missing_crucial && m.missing_crucial.length;
  const link = el("a", { class: "card" + (out ? " out" : ""), href: "#/model/" + encodeURIComponent(m.model_id) }, [
    photoBox(m),
    tbc && !S.client ? el("span", { class: "flagmark", title: tr("Key details TBC"), text: tr("TBC") }) : null,
    el("div", { class: "b" }, [
      newMark(m),
      el("div", { class: "brandname", text: m.brand }),
      el("div", { class: "nm", text: modelTitle(m) }),
      el("div", { class: "mat", text: [modelSub(m), cardMaterial(m)].filter(Boolean).join(" · ") }),
      el("div", { class: "ref", text: tr("Ref.") + " " + m.article }),
      dots,
      el("div", { class: "row" }, [
        avail === "order"
          ? el("span", { class: "price", "data-order-price": "1", text: orderPriceLine(m.order_price_min_uzs, m.order_price_max_uzs) })
          : el("span", { class: "price", text: priceLine(m) }),
        el("span", { class: "stock " + avail, text: tr(STOCK_WORD[avail]) }),
      ]),
    ]),
  ]);
  // the pick button is a neighbour of the link, not inside it: a button within a link is neither valid nor reachable by keyboard
  return el("div", { class: "card-wrap" }, [link, cartCardButton(m)]);
}
// A design the stock upload created is marked until its details are complete. Not in client view.
function newMark(m) {
  return m && m.is_new && !S.client ? el("span", { class: "tag info newmark", text: tr("New — details incomplete") }) : null;
}
// The design page: the mark, and for the catalogue owner the button that takes it off (catalogue-api clear_new).
function newBlock(m) {
  const mk = newMark(m);
  if (!mk) return null;
  return el("div", { class: "mp-new" }, [mk,
    canManage() ? el("button", { type: "button", class: "btn", id: "clear-new", onclick: (e) => clearNew(m, e.currentTarget), text: tr("Details complete") }) : null]);
}
async function clearNew(m, btn) {
  if (btn) btn.disabled = true;
  try {
    await call("clear_new", { model_id: m.model_id });
  } catch (e) {
    if (btn) btn.disabled = false;
    toast(e.message);
    return;
  }
  // every copy of the model the page holds loses the mark
  const off = (x) => { if (x && x.model_id === m.model_id) x.is_new = false; };
  off(m);
  if (S.model && S.model.data) off(S.model.data.model);
  for (const box of [S.list, S.recent, S.arrivals]) if (box && Array.isArray(box.rows)) box.rows.forEach(off);
  toast(tr("Marked complete: {m}.", { m: m.article || m.model_id }));
  render();
}
// One short material for a card: the metals found for the model, else what Colibri says.
function cardMaterial(m) {
  const keys = (m.metal_keys || []).filter((k) => m.category === "accessory" || !["rubber", "leather"].includes(k));
  if (keys.length) return keys.slice(0, 2).map((k, i) => (i ? nm(METAL_NAMES, k).toLowerCase() : nm(METAL_NAMES, k))).join(", ");
  return cap(m.material);
}
// v6 (25 Oct 2026): the first photo of the model, from the website, when there is one.
function photoUrl(path) {
  const base = (S.ref && S.ref.photo_base) || (S.model && S.model.data && S.model.data.photo_base) || "";
  return base && path ? base + path.split("/").map(encodeURIComponent).join("/") : null;
}
function photoBox(m) {
  const url = photoUrl(m.image_key);
  if (!url) return el("div", { class: "ph" }, [el("img", { src: mono(), alt: "" }), el("span", { text: tr("Photo coming soon") })]);
  return el("div", { class: "ph photo" }, [el("img", { src: url, alt: modelTitle(m), loading: "lazy", decoding: "async" })]);
}
function renderList() {
  const L = S.list || { f: emptyV2(), rows: null, ids: [], total: 0 };
  const f = L.f;
  // The server's filter engine is off (filter_version 1): no list, and a plain word on what to do.
  if (L.off) {
    return [crumbs([{ text: tr("Home"), href: "#/" }, { text: tr("Catalogue") }]), el("h1", { class: "page", text: tr("Catalogue") }),
      el("div", { class: "empty", id: "list-off", role: "status" }, [el("div", { class: "serif", text: tr("The catalogue list is being updated.") }),
        el("div", { text: tr("Please try again in a few minutes, or tell the administrator.") })])];
  }
  const title = listTitleV2(f);
  const set = (patch) => {
    // a stock choice is the person's: it goes in the address and holds for the session
    if ("availability" in patch) { patch = { ...patch, availSet: true }; chooseAvail(patch.availability); }
    S.list.keepScroll = true; go(listHash({ ...f, ...patch }));
  };
  // Search in place: the address follows without filling the history.
  const q = el("input", { type: "search", value: f.q, placeholder: tr("Search in this list"), "aria-label": tr("Search in this list"), autocomplete: "off", enterkeyhint: "search",
    oninput: (e) => {
      clearTimeout(renderList._t);
      const v = e.target.value;
      renderList._t = setTimeout(() => {
        const h = listHash({ ...f, q: v.trim() });
        try { history.replaceState(history.state, "", h); } catch (err) { /* ignore */ }
        const pos = e.target.selectionStart;
        route().then(() => { const n = $("#q-list"); if (n) { n.focus(); try { n.setSelectionRange(pos, pos); } catch (err) { /* ignore */ } } });
      }, 380);
    } });
  q.id = "q-list";
  const n = activeFilterCountV2(f);
  const sort = el("select", { class: "btn hide-phone", "aria-label": tr("Sort"), onchange: (e) => set({ sort: e.target.value }) },
    sortsShown().map(([k, label]) => el("option", { value: k, selected: f.sort === k ? "selected" : null, text: tr(label) })));
  const seg = el("div", { class: "seg", role: "group", "aria-label": tr("Stock") }, [["all", "All"], ["boutique", "In stock"]].map(([k, label]) =>
    el("button", { type: "button", "aria-pressed": f.availability === k ? "true" : "false", onclick: () => set({ availability: k }), text: tr(label) })));
  const bar = el("div", { class: "listbar" }, [
    el("div", { class: "search" }, [svg(ICON.search), q]),
    seg,
    el("button", { class: "btn", type: "button", onclick: () => openSheetV2(f) }, [svg(ICON.filter), tr("Filters"), n ? el("span", { class: "badge", text: String(n) }) : null]),
    sort,
  ]);
  const pills = el("div", { class: "pills" }, pillsForV2(f, set));
  const out = [
    xtBackButton(),
    crumbs([{ text: tr("Home"), href: "#/" }, { text: title }]),
    el("h1", { class: "page", text: title }),
    bar,
  ];
  if (L.error) { out.push(el("div", { class: "empty" }, [el("div", { class: "serif", text: L.error }), S.offline ? retryButton() : null])); return out; }
  // What is still to load is counted in designs asked for (the ids), not in cards drawn: a design that left the
  // Catalogue after the filter was built has no card, and is taken off the total in both lines rather than promised.
  const asked = L.rows ? L.ids.length : 0;
  const shownTotal = L.rows ? L.total - (asked - L.rows.length) : 0;
  out.push(el("div", { class: "count-line" }, [L.rows ? el("span", { text: tr("{n} models", { n: shownTotal }) }) : el("span", { text: "…" }), pills]));
  if (!L.rows) { out.push(el("div", { class: "cards" }, Array.from({ length: 8 }, () => el("div", { class: "skel" })))); return out; }
  if (!L.rows.length) {
    out.push(el("div", { class: "empty" }, [el("div", { class: "serif", text: tr("Nothing matches.") }), el("div", { text: tr("Try fewer words, or take a filter off.") }),
      n || f.q ? el("p", {}, [el("a", { class: "btn", href: listHash({ availability: f.availability, availSet: f.availSet }), text: tr("Clear all") })]) : null]));
    return out;
  }
  out.push(el("div", { class: "cards" }, L.rows.map(card)));
  if (asked < L.total) {
    const more = el("button", { class: "btn", type: "button", onclick: async () => {
      more.disabled = true; more.textContent = "…";
      try {
        const d = await v2List(f, L.ids.length, PAGE);
        L.ids = L.ids.concat(d.ids); L.rows = L.rows.concat(d.rows); L.total = d.total; L.pref = Object.assign(L.pref || {}, d.pref);
        if (!d.ids.length) L.total = L.ids.length;   // the server has no more: nothing is promised
      } catch (e) { toast(e.message); }
      const y = window.scrollY; render(); window.scrollTo(0, y);
    } }, [tr("Show more")]);
    out.push(el("div", { class: "more" }, [el("span", { class: "count-line", style: "margin:0 14px 0 0", text: tr("Showing {a} of {n}", { a: L.rows.length, n: shownTotal }) }), more]));
  }
  return out;
}
/* ------------------------------------------------------------ filter sheet */
function closeSheet(silent, navHash) {
  // closing is an edit too: the token goes up, so an answer still on its way is ignored
  S.sheetSeq = (S.sheetSeq || 0) + 1; S.sheetState = null; S.sheetEls = null;
  S.sheet = null; S.sheetF = null; clearTimeout(S.sheetT); $("#layer").innerHTML = "";
  layerClosed(navHash);
  if (!silent) { const b = $(".listbar .btn"); if (b) b.focus(); }
}
document.addEventListener("keydown", (e) => { if (e.key === "Escape" && S.sheet && !document.querySelector("#kit-menu")) closeSheet(); });

/* -------------------------------------------------------------------- gate */
// A locked page hands over to the home page's sign-in (ui/hub.js). The tool has no passcode of its own.
function renderGate() { kitHubGate(TOOL_ID); }
function lockDown() {
  S.session = null; store(SESSION_KEY, null);
  S.locked = true; S.ref = null; S.list = null; S.model = null; S.recent = null; S.arrivals = null; S.sheet = null;
  S.report = null; S.reports = null; S.client = false; store(CLIENT_KEY, null);
  { const pr = $("#print"); if (pr) pr.innerHTML = ""; }   // a sheet made and not yet closed must not print from the lock screen
  sheetDrop(S.selSheet);                                  // a PDF made for the sheet, or still being made, goes with it
  S.selSheet = null; S.cartData = {}; S.cartDisc = {};   // the selection itself stays: it is references only, like "opened recently"
  kitMenuClose();
  if (S.layerPushed) { S.layerPushed = false; try { history.back(); } catch (e) { /* ignore */ } }
  $("#layer").innerHTML = "";
  render();
}
// The person pressed Lock: the hand-over to the home page carries no place (the idle lock and a 401 keep it).
function lockNow() { kitHubNoPlace(); lockDown(); toast(tr("Locked.")); }
async function loadRef() { S.ref = await call("reference"); }

/* ------------------------------------------------------------------- theme */
// One look in every tool: the catalogue is light, whatever the device or an old choice says.
function applyTheme() {
  document.documentElement.setAttribute("data-theme", "light");
  document.documentElement.classList.remove("sysdark");
}

/* ============================================================ the list's filters
   The list is filtered on the server (catalogue-api filter_version 2, its setting
   CATALOGUE_FILTER_V2_ENABLED); this is the page's only list engine:
     * matching is variant-consistent, done on the server;
     * the filter sheet shows live counts from the `facets` action, ruled-out
       options greyed, groups that do not apply hidden;
     * availability is all / boutique ("In stock") / transit / order / out / held
       (offered to staff only; "On request" in client view), beside
       stone presence (with/without/unspecified), discrete case diameters and typed sizes.
   The filtered `list` returns matches as model ids only, so the cards are fetched
   through the plain `list` by ids (v2List).
   v2on() says whether the server has the engine on. When it has not, the list area says
   so (route, renderList) and the rest of the page works as usual. */
function v2on() { return !!(S.ref && S.ref.capabilities && S.ref.capabilities.filter_version === 2); }
const AVAIL_NAMES = { all: ["All", "Все"], boutique: ["In stock", "В наличии"], transit: ["In transit", "В пути"], order: ["To order", "Под заказ"], out: ["Sold out", "Нет в наличии"],
  held: ["Held (damaged, reserved, booked out)", "Не в продаже (повреждено, в резерве, выдано)"] };
const availName = (v) => (v === "held" && S.client ? tr("On request") : nmL(AVAIL_NAMES, v));
const PRESENCE_NAMES = { with_stones: ["With stones", "С камнями"], without_stones: ["No stones", "Без камней"], unspecified: ["Unspecified", "Не указано"] };
const nmL = (map, k) => (map[k] ? map[k][LANG === "ru" ? 1 : 0] : k);
const V2_GROUP_ORDER = ["availability", "category", "types", "sizes", "brands", "collections", "materials", "stone_presence", "stone_types", "movements", "case_diameters_mm", "genders"];
const V2_GROUP_LABEL = { availability: "Stock", category: "Category", types: "Retail category", sizes: "Size", brands: "Brands", collections: "Collection", materials: "Metal", stone_presence: "Stones", stone_types: "Stone type", movements: "Movement", case_diameters_mm: "Case size, mm", genders: "Gender" };
const SZ_RE = /^sz_[a-f0-9]{32}$/;
S.sizeLabels = S.sizeLabels || {};
function sizeLabel(sz) { return S.sizeLabels[sz] || tr("Size"); }

function emptyV2() {
  return { availability: "all", availSet: false, category: null, types: [], brands: [], collections: [], materials: [],
    stone_presence: null, stone_types: [], movements: [], case_diameters_mm: [], case_unspecified: false,
    sizes: [], genders: [], price_min_uzs: null, price_max_uzs: null, incomplete: false, q: "", sort: "newest" };
}
// Accept the loose objects tiles and facts build (brands/category/types/collections by name/
// movements/metals/stones/genders/availability/q/sort) as well as a full filter object, and normalise.
function toV2(f) {
  const o = emptyV2();
  if (!f) return o;
  o.q = f.q || ""; o.sort = SORTS.some(([k]) => k === f.sort) ? f.sort : "newest";
  o.brands = (f.brands || []).slice();
  o.category = CATS[f.category] ? f.category : null;
  o.types = (f.types || []).filter((t) => TYPES[t]);
  o.genders = (f.genders || []).filter((g) => GENDERS[g]);
  o.materials = (f.materials || f.metals || []).filter((x) => typeof METAL_NAMES !== "undefined" && METAL_NAMES[x]);
  o.stone_types = (f.stone_types || f.stones || []).filter((x) => typeof STONE_NAMES !== "undefined" && STONE_NAMES[x]);
  o.movements = (f.movements || []).filter((x) => typeof MOVEMENT_NAMES !== "undefined" && MOVEMENT_NAMES[x]);
  o.sizes = (f.sizes || []).filter((s) => SZ_RE.test(s));
  o.case_diameters_mm = (f.case_diameters_mm || []).map(Number).filter((n) => n >= 10 && n <= 70);
  o.case_unspecified = !!f.case_unspecified;
  o.incomplete = !!f.incomplete;
  o.price_min_uzs = f.price_min_uzs != null ? f.price_min_uzs : null;
  o.price_max_uzs = f.price_max_uzs != null ? f.price_max_uzs : null;
  if (isAvail(f.availability)) o.availability = f.availability;
  // named by the caller, or chosen: written in the address; else left to the default
  o.availSet = f.availSet !== undefined ? !!f.availSet : f.availability !== undefined;
  if (["with_stones", "without_stones", "unspecified"].includes(f.stone_presence)) o.stone_presence = f.stone_presence;
  o.collections = (f.collections || []).map((c) => (c && typeof c === "object" ? { brand: c.brand, collection: c.collection }
    : (o.brands.length === 1 ? { brand: o.brands[0], collection: String(c) } : null))).filter(Boolean);
  return o;
}
function listHashV2(f) {
  const o = toV2(f);
  const p = new URLSearchParams();
  for (const b of o.brands) p.append("brand", b);
  if (o.category) p.set("category", o.category);
  for (const t of o.types) p.append("type", t);
  for (const c of o.collections) p.append("coll", c.brand + "::" + c.collection);
  for (const g of o.genders) p.append("gender", g);
  for (const x of o.materials) p.append("metal", x);
  for (const x of o.stone_types) p.append("stone", x);
  for (const x of o.movements) p.append("movement", x);
  for (const x of o.sizes) p.append("size", x);
  for (const n of o.case_diameters_mm) p.append("case", n);
  if (o.case_unspecified) p.set("casex", "1");
  if (o.availSet) p.set("avail", o.availability);
  if (o.stone_presence) p.set("stonep", o.stone_presence);
  if (o.q) p.set("q", o.q);
  if (o.price_min_uzs) p.set("pmin", o.price_min_uzs);
  if (o.price_max_uzs) p.set("pmax", o.price_max_uzs);
  if (o.incomplete) p.set("incomplete", "1");
  if (o.sort && o.sort !== "newest") p.set("sort", o.sort);
  const s = p.toString();
  return "#/list" + (s ? "?" + s : "");
}
function filtersFromV2(params) {
  const o = emptyV2();
  o.brands = params.getAll("brand");
  o.category = CATS[params.get("category")] ? params.get("category") : null;
  o.types = params.getAll("type").filter((t) => TYPES[t]);
  o.collections = params.getAll("coll").map((s) => { const i = String(s).indexOf("::"); return i < 0 ? null : { brand: s.slice(0, i), collection: s.slice(i + 2) }; }).filter((c) => c && c.brand && c.collection);
  o.genders = params.getAll("gender").filter((g) => GENDERS[g]);
  o.materials = params.getAll("metal").filter((x) => typeof METAL_NAMES !== "undefined" && METAL_NAMES[x]);
  o.stone_types = params.getAll("stone").filter((x) => typeof STONE_NAMES !== "undefined" && STONE_NAMES[x]);
  o.movements = params.getAll("movement").filter((x) => typeof MOVEMENT_NAMES !== "undefined" && MOVEMENT_NAMES[x]);
  o.sizes = params.getAll("size").filter((s) => SZ_RE.test(s));
  o.case_diameters_mm = params.getAll("case").map(Number).filter((n) => n >= 10 && n <= 70);
  o.case_unspecified = params.get("casex") === "1";
  o.availSet = isAvail(params.get("avail"));
  o.availability = o.availSet ? params.get("avail") : defaultAvail(params.get("q"));
  o.stone_presence = ["with_stones", "without_stones", "unspecified"].includes(params.get("stonep")) ? params.get("stonep") : null;
  o.q = params.get("q") || "";
  const num = (v) => { const n = Number(String(v || "").replace(/[^\d]/g, "")); return Number.isFinite(n) && n > 0 ? Math.round(n) : null; };
  o.price_min_uzs = num(params.get("pmin")); o.price_max_uzs = num(params.get("pmax"));
  // a reversed from/to is put right
  if (o.price_min_uzs && o.price_max_uzs && o.price_min_uzs > o.price_max_uzs) { const t = o.price_min_uzs; o.price_min_uzs = o.price_max_uzs; o.price_max_uzs = t; }
  o.incomplete = params.get("incomplete") === "1";
  o.sort = SORTS.some(([k]) => k === params.get("sort")) ? params.get("sort") : "newest";
  return o;
}
function v2FilterBody(o) {
  const f = {};
  if (o.types.length) f.types = o.types;
  if (o.brands.length) f.brands = o.brands;
  if (o.materials.length) f.materials = o.materials;
  if (o.stone_types.length) f.stone_types = o.stone_types;
  if (o.movements.length) f.movements = o.movements;
  if (o.sizes.length) f.sizes = o.sizes;
  if (o.genders.length) f.genders = o.genders;
  if (o.category) f.category = o.category;
  if (o.collections.length) f.collections = o.collections;
  if (o.availability && o.availability !== "all") f.availability = o.availability;
  if (o.stone_presence) f.stone_presence = o.stone_presence;
  if (o.case_diameters_mm.length) f.case_diameters_mm = o.case_diameters_mm;
  if (o.case_unspecified) f.case_unspecified = true;
  if (o.price_min_uzs != null) f.price_min_uzs = o.price_min_uzs;
  if (o.price_max_uzs != null) f.price_max_uzs = o.price_max_uzs;
  if (o.q) f.q = o.q;
  if (o.incomplete) f.incomplete = true;
  return f;
}
const v2Req = (o, extra) => ({ filter_version: 2, filters: v2FilterBody(o), sort: o.sort || "newest", ...extra });
// The filtered list gives the matching ids; their cards come from the plain list by ids, kept in match order.
async function v2List(o, offset, limit) {
  const d = await call("list", v2Req(o, { limit, offset }));
  const rows = d.rows || [];
  const ids = rows.map((r) => r.model_id);
  const pref = {}; for (const r of rows) pref[r.model_id] = r.preferred_variant_id || null;
  // The cards come from the list call by ids, which takes at most CARD_IDS_MAX ids at a time: a page is fetched in
  // batches, so every design of the page gets its card, in the order the filter gave.
  const by = new Map();
  const batches = [];
  for (let i = 0; i < ids.length; i += CARD_IDS_MAX) batches.push(ids.slice(i, i + CARD_IDS_MAX));
  const answers = await Promise.all(batches.map((part) => call("list", { ids: part, limit: part.length, sort: "reference" })));
  for (const h of answers) for (const m of h.rows || []) by.set(m.model_id, m);
  const disp = ids.map((i) => by.get(i)).filter(Boolean);
  return { rows: disp, ids, total: d.total || 0, pref };
}
function activeFilterCountV2(o) {
  return o.brands.length + (o.category ? 1 : 0) + o.types.length + o.collections.length + o.genders.length +
    (o.availability !== "all" ? 1 : 0) + o.materials.length + (o.stone_presence ? 1 : 0) + o.stone_types.length +
    o.movements.length + o.case_diameters_mm.length + (o.case_unspecified ? 1 : 0) + o.sizes.length +
    (o.price_min_uzs ? 1 : 0) + (o.price_max_uzs ? 1 : 0) + (o.incomplete ? 1 : 0);
}
function listTitleV2(o) {
  if (o.collections.length === 1) return o.collections[0].collection;
  if (o.brands.length === 1 && !o.types.length && !o.category) return o.brands[0];
  if (o.types.length === 1) return (o.brands.length === 1 ? o.brands[0] + " · " : "") + typeName(o.types[0], true);
  if (o.category) return (o.brands.length === 1 ? o.brands[0] + " · " : "") + catName(o.category);
  if (o.q) return tr("Search: “{q}”", { q: o.q });
  if (o.availability === "boutique") return tr("Everything in stock");
  if (o.availability === "transit") return tr("In transit");
  if (o.availability === "order") return tr("To order");
  if (o.availability === "held") return tr(S.client ? "On request" : "Held");
  return tr("Catalogue");
}
function pillsForV2(o, set) {
  const p = [];
  const pill = (label, patch) => p.push(el("button", { class: "chip", type: "button", "aria-pressed": "true", onclick: () => set(patch) }, [label, el("span", { class: "x", "aria-hidden": "true", text: "×" })]));
  o.brands.forEach((b) => pill(b, { brands: o.brands.filter((x) => x !== b), collections: o.collections.filter((c) => c.brand !== b) }));
  if (o.category) pill(catName(o.category), { category: null });
  o.types.forEach((t) => pill(typeName(t, true), { types: o.types.filter((x) => x !== t) }));
  o.collections.forEach((c) => pill(c.collection, { collections: o.collections.filter((x) => !(x.brand === c.brand && x.collection === c.collection)) }));
  o.genders.forEach((g) => pill(tr(GENDERS[g]), { genders: o.genders.filter((x) => x !== g) }));
  if (o.availability !== "all") pill(availName(o.availability), { availability: "all" });
  if (o.stone_presence) pill(nmL(PRESENCE_NAMES, o.stone_presence), { stone_presence: null });
  o.materials.forEach((x) => pill(nm(METAL_NAMES, x), { materials: o.materials.filter((y) => y !== x) }));
  o.stone_types.forEach((x) => pill(nm(STONE_NAMES, x), { stone_types: o.stone_types.filter((y) => y !== x) }));
  o.movements.forEach((x) => pill(nm(MOVEMENT_NAMES, x), { movements: o.movements.filter((y) => y !== x) }));
  o.case_diameters_mm.forEach((n) => pill(n + " " + (LANG === "ru" ? "мм" : "mm"), { case_diameters_mm: o.case_diameters_mm.filter((y) => y !== n) }));
  if (o.case_unspecified) pill(tr("Case size, mm") + ": " + tr("Unspecified"), { case_unspecified: false });
  o.sizes.forEach((s) => pill(tr("Size {s}", { s: sizeLabel(s) }), { sizes: o.sizes.filter((y) => y !== s) }));
  if (o.price_min_uzs) pill(tr("price from {p}", { p: fmtAmt(o.price_min_uzs) }), { price_min_uzs: null });
  if (o.price_max_uzs) pill(tr("price to {p}", { p: fmtAmt(o.price_max_uzs) }), { price_max_uzs: null });
  if (o.incomplete) pill(tr("Key details TBC"), { incomplete: false });
  if (o.q) pill("“" + o.q + "”", { q: "" });
  return p;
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
  const price = (k, ph) => el("input", { type: "text", inputmode: "numeric", placeholder: tr(ph), value: typed[k] != null ? typed[k] : (o[k] || ""), "aria-label": tr("Price, UZS") + " " + tr(ph),
    oninput: (e) => { if (!S.sheet) return; S.sheetTyped[k] = e.target.value; S.sheet[k] = sheetAmt(e.target.value); sheetEdited(); } });
  const pmin = price("price_min_uzs", "from"), pmax = price("price_max_uzs", "to");
  groups.push(grp(tr("Price, UZS"), el("div", { class: "range" }, [pmin, el("span", { text: "–" }), pmax])));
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

/* -------------------------------------------------------------------- init */
(async function boot() {
  kitBackHere();   // ui/back.js: opened from another tool's page? Read before anything changes the address or the history
  applyTheme();
  document.documentElement.lang = LANG;
  S.hide = store(HIDE_KEY) === "1";
  S.client = store(CLIENT_KEY) === "1";
  kitHubAdopt(TOOL_ID, SESSION_KEY, { local: true, idleKey: IDLE_KEY, active: activeNow });   // the home page's sign-in, taken as this tool's own (ui/hub.js)
  try {
    const raw = store(SESSION_KEY);
    const s = raw ? JSON.parse(raw) : null;
    if (s && s.token && new Date(s.expires_at).getTime() > Date.now()) S.session = s;
  } catch (e) { /* ignore */ }
  // An iPad or phone left unused past the idle lock asks again, even if the page was closed in between.
  if (S.session && idleExpired()) {
    S.session = null; store(SESSION_KEY, null); store(IDLE_KEY, null); store(CLIENT_KEY, null); S.client = false;
  }
  if (S.session) {
    try { await loadRef(); S.locked = false; }
    catch (e) {
      // Refused: the home page's sign-in again. No answer at all: keep the session and wait for the connection.
      if (e.status) { S.session = null; store(SESSION_KEY, null); } else S.offlineBoot = true;
    }
  }
  if (S.locked) render(); else { activeNow(); clientHold(); route(); }
})();

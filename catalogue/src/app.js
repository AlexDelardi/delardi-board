
/* ===========================================================================
   Delardi Catalogue — the page
   There is deliberately NO database key in this file. Every read goes through
   the catalogue-api edge function, which needs a session token issued only in
   exchange for a personal passcode, and only to someone who has been given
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
const LOGO_WORDMARK = "__WORDMARK__";
const MONO_NAVY = "__MONO_NAVY__";
const SESSION_KEY = "cat_session";
const RECENT_KEY = "cat_recent";          // model references only, never names or prices
const HIDE_KEY = "cat_hide_amounts";
const LANG_KEY = "delardi_lang";          // shared with the landing page
const PAGE = 60;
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
  "Watches & jewellery": "Часы и украшения",
  "All tools": "Все инструменты",
  "Switch between light and dark": "Светлая или тёмная тема",
  "Hide amounts": "Скрыть цены",
  "Show amounts": "Показать цены",
  "Amounts hidden.": "Цены скрыты.",
  "Amounts shown.": "Цены показаны.",
  "Lock": "Заблокировать",
  "Menu": "Меню",
  "Could not load this piece.": "Не удалось загрузить это изделие.",
  "Nothing in stock here.": "Здесь сейчас ничего нет в наличии.",
  "See every model": "Показать все модели",
  "Locked.": "Заблокировано.",
  "Unlock": "Вход",
  "The catalogue is for the Delardi team. Enter your personal passcode to open it.": "Каталог — для команды Delardi. Введите свой личный код доступа.",
  "Your passcode": "Ваш код доступа",
  "Open the catalogue": "Открыть каталог",
  "Checking…": "Проверяем…",
  "Enter your passcode.": "Введите код доступа.",
  "Nothing loads until your passcode is accepted. A Board or CRM passcode opens the catalogue only if you have been given catalogue access.":
    "Данные загружаются только после проверки кода. Код от доски или CRM подходит, только если вам дан доступ к каталогу.",
  "That passcode is not right.": "Неверный код доступа.",
  "This account does not have access to the catalogue.": "У этой учётной записи нет доступа к каталогу.",
  "That session is not valid. Enter your passcode again.": "Сеанс недействителен. Введите код ещё раз.",
  "Your session has expired. Enter your passcode again.": "Сеанс истёк. Введите код ещё раз.",
  "Enter your passcode to open the catalogue.": "Введите код доступа.",
  "Too many failed attempts. Try again in an hour.": "Слишком много неудачных попыток. Попробуйте через час.",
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
  "Data as of {date}": "Данные на {date}",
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
  "Nothing matches.": "Ничего не найдено.",
  "Try fewer words, or take a filter off.": "Попробуйте меньше слов или снимите фильтр.",
  "Clear all": "Сбросить всё",
  "Show {n}": "Показать: {n}",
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
  "Done": "Готово",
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
}

/* ------------------------------------------------------------------ state */
const S = {
  session: null,
  locked: true,
  ref: null,               // reference: brands, categories, collections, last load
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
  lock: ["M6 11h12v9H6z", "M8.5 11V8a3.5 3.5 0 0 1 7 0v3"],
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
// What a design is on a card and in the page header: in stock, in transit, to order (marked, with nothing in stock or on its way) or sold out.
// The same fields come on a colour (variant), so the design page asks it of a colour too.
const availOf = (m) => (m.in_stock ? "in" : m.qty_transit > 0 ? "transit" : m.to_order ? "order" : "out");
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
  if (S.session && action !== "unlock") body.token = S.session.token;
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
    if ((res.status === 401 || res.status === 403) && action !== "unlock") lockDown(data.error);
    const err = new Error(data.error ? tr(data.error) : tr("Request failed ({n})", { n: res.status }));
    err.status = res.status;
    throw err;
  }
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
     #/list?brand=…&type=…&q=…   the reference list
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
// Kept as the v2 word ("boutique"); v1 says "in" (in the boutique or in transit, as its In stock always has).
const AVAIL_KEY = "cat_avail";
const AVAIL_V1 = { all: "all", boutique: "in", transit: "transit", order: "order", out: "out" };
const AVAIL_V2 = { all: "all", in: "boutique", transit: "transit", order: "order", out: "out" };
function availPref() { try { const v = sessionStorage.getItem(AVAIL_KEY); return AVAIL_V1[v] ? v : null; } catch (e) { return null; } }
function chooseAvail(v) { if (!AVAIL_V1[v]) return; try { sessionStorage.setItem(AVAIL_KEY, v); } catch (e) { /* private mode: the default stays */ } }
const defaultAvail = (q) => (q ? "all" : availPref() || "boutique");
const STOCK_WORD = { in: "In stock", transit: "In transit", order: "To order", out: "Sold out" };
function listHash(f) {
  if (v2on()) return listHashV2(f);
  const p = new URLSearchParams();
  for (const b of f.brands || []) p.append("brand", b);
  if (f.category) p.set("category", f.category);
  for (const t of f.types || []) p.append("type", t);
  for (const c of f.collections || []) p.append("collection", c);
  for (const g of f.genders || []) p.append("gender", g);
  // an availability chosen (or named by the caller) goes in the address, "all" too; one left to the default does not
  if (f.stock && f.stockSet !== false) p.set("stock", f.stock);
  if (f.q) p.set("q", f.q);
  if (f.pmin) p.set("pmin", f.pmin);
  if (f.pmax) p.set("pmax", f.pmax);
  if (f.incomplete) p.set("incomplete", "1");
  for (const x of f.metals || []) p.append("metal", x);
  for (const x of f.stones || []) p.append("stone", x);
  if (f.noStones) p.set("nostones", "1");
  for (const x of f.movements || []) p.append("movement", x);
  if (f.cmin) p.set("cmin", f.cmin);
  if (f.cmax) p.set("cmax", f.cmax);
  for (const x of f.sizes || []) p.append("size", x);
  if (f.sort && f.sort !== "newest") p.set("sort", f.sort);
  const s = p.toString();
  return "#/list" + (s ? "?" + s : "");
}
function filtersFrom(params) {
  const num = (v) => { const n = Number(String(v || "").replace(/[^\d.,]/g, "").replace(",", ".")); return Number.isFinite(n) && n > 0 ? n : null; };
  // Price is full UZS — the same units the cards show. Tolerate a reversed from/to.
  const pr = [num(params.get("pmin")), num(params.get("pmax"))];
  if (pr[0] && pr[1] && pr[0] > pr[1]) { const t = pr[0]; pr[0] = pr[1]; pr[1] = t; }
  return {
    brands: params.getAll("brand"),
    category: CATS[params.get("category")] ? params.get("category") : null,
    types: params.getAll("type").filter((t) => TYPES[t]),
    collections: params.getAll("collection"),
    genders: params.getAll("gender").filter((g) => GENDERS[g]),
    stock: ["in", "out", "transit", "order", "all"].includes(params.get("stock")) ? params.get("stock") : AVAIL_V1[defaultAvail(params.get("q"))],
    stockSet: ["in", "out", "transit", "order", "all"].includes(params.get("stock")),
    q: params.get("q") || "",
    pmin: pr[0],
    pmax: pr[1],
    incomplete: params.get("incomplete") === "1",
    metals: params.getAll("metal").filter((x) => METAL_NAMES[x]),
    stones: params.getAll("stone").filter((x) => STONE_NAMES[x]),
    noStones: params.get("nostones") === "1",
    movements: params.getAll("movement").filter((x) => MOVEMENT_NAMES[x]),
    cmin: num(params.get("cmin")),
    cmax: num(params.get("cmax")),
    sizes: params.getAll("size").map((s) => String(s).trim()).filter(Boolean).slice(0, 20),
    sort: SORTS.some(([k]) => k === params.get("sort")) ? params.get("sort") : "newest",
  };
}
function apiFilters(f) {
  return {
    brands: f.brands, category: f.category, retail_categories: f.types, collections: f.collections, genders: f.genders,
    stock: f.stock, q: f.q || undefined, sort: f.sort, incomplete: f.incomplete || undefined,
    price_min: f.pmin ? Math.round(f.pmin) : undefined, price_max: f.pmax ? Math.round(f.pmax) : undefined,
    metals: f.metals && f.metals.length ? f.metals : undefined, stones: f.stones && f.stones.length ? f.stones : undefined,
    no_stones: f.noStones || undefined, movements: f.movements && f.movements.length ? f.movements : undefined,
    case_min: f.cmin || undefined, case_max: f.cmax || undefined,
    sizes: f.sizes && f.sizes.length ? f.sizes : undefined,
  };
}
const go = (hash) => { if (location.hash === hash) route(); else location.hash = hash; };
// Returning to a list restores where it was: the scroll position is saved on the
// list we are leaving, and put back when we land on it again (browser back, the
// model page's Back button, or a filter pill).
window.addEventListener("hashchange", () => {
  if (S.curView === "list" && S.list) S.list.scrollY = window.scrollY;
  S.histDepth = (S.histDepth || 0) + 1;
  S.layerPushed = false; closeAllLayers(); route();
});
// The model page's Back button: step back through the in-app history when there is
// any (so the list comes back exactly as it was), otherwise fall back to a sensible list.
function goBack(fallbackHash) {
  if (S.histDepth > 0) { try { history.back(); return; } catch (e) { /* ignore */ } }
  go(fallbackHash || "#/");
}

async function route() {
  if (S.locked) return render();
  const r = parseHash();
  if (r.view === "list") {
    if (v2on()) {
      const o = filtersFromV2(r.params);
      const key = "v2:" + JSON.stringify(v2Req(o));
      if (!S.list || S.list.key !== key) {
        S.list = { key, f: o, v2: true, rows: null, ids: [], total: 0, loading: true };
        render();
        try {
          const d = await v2List(o, 0, PAGE);
          if (S.list.key !== key) return;
          S.list.rows = d.rows; S.list.ids = d.ids; S.list.total = d.total; S.list.pref = d.pref;
        } catch (e) { if (S.list.key === key) S.list.error = e.message; }
        if (S.list.key === key) S.list.loading = false;
      }
    } else {
      const f = filtersFrom(r.params);
      const key = JSON.stringify(apiFilters(f));
      if (!S.list || S.list.key !== key) {
        S.list = { key, f, rows: null, total: 0, loading: true };
        render();
        try {
          const d = await call("list", { ...apiFilters(f), limit: PAGE, offset: 0 });
          if (S.list.key !== key) return;
          S.list.rows = d.rows; S.list.total = d.total;
        } catch (e) { if (S.list.key === key) S.list.error = e.message; }
        if (S.list.key === key) S.list.loading = false;
      }
    }
  } else if (r.view === "model" && r.arg) {
    if (!S.model || S.model.id !== r.arg) {
      S.model = { id: r.arg, data: null };
      render();
      try { S.model.data = await call("model", { model_id: r.arg }); rememberModel(r.arg); }
      catch (e) { S.model.error = e.message; }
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
  if (!S.arrivals) {
    S.arrivals = { rows: null };
    call("list", { stock: "in", sort: "newest", limit: 8 }).then((d) => {
      S.arrivals = { rows: d.rows };
      if (parseHash().view === "start") render();
    }).catch(() => { S.arrivals = { rows: [] }; });
  }
}

/* ------------------------------------------------------------------ render */
function render() {
  document.documentElement.lang = LANG;
  document.title = "Delardi " + tr("Catalogue");
  const app = $("#app");
  app.innerHTML = "";
  app.className = S.locked ? "gated" : "";
  app.setAttribute("aria-hidden", S.locked ? "true" : "false");
  const header = renderHeader();
  const band = clientBand();
  if (band) header.appendChild(band);
  app.appendChild(header);
  document.documentElement.classList.toggle("client", !!S.client && !S.locked);
  const main = el("main", { id: "main" });
  app.appendChild(main);
  if (S.offlineBoot) { removeGate(); app.className = ""; main.append(...renderOffline()); return; }
  if (S.locked) { main.appendChild(renderStartShell()); renderGate(S.gateMsg); return; }
  removeGate();
  const r = parseHash();
  const add = main.append.bind(main);
  main.append = (...kids) => add(...kids.filter(Boolean));
  if (r.view === "brands") main.append(...renderBrands());
  else if (r.view === "categories") main.append(...renderCategories());
  else if (r.view === "cat") main.append(...renderCatSub(r.arg));
  else if (r.view === "types") main.append(...renderCategories());   // the old "Retail category" way in: Category opens the same kinds
  else if (r.view === "collections") main.append(...renderCollections(r.params.get("brand")));
  else if (r.view === "list") main.append(...renderList());
  else if (r.view === "model") main.append(...renderModel());
  else if (r.view === "reports") main.append(...renderReports());
  else if (r.view === "selection") main.append(...renderSelection());
  else main.append(...renderStart());
  if (S.sheet) { if (S.sheetV2) renderSheetV2(); else renderSheet(); }
  if (S.report) renderReport();
  if (S.selSheet) renderSheetOptions();
  syncSticky();
}

// Guideline v2: on a phone the header is one slim navy row: the mark, the selection and a menu button. Everything
// else (client view, the eye, the language, the lock, the other tools) opens under it.
const PHONE_MQ = window.matchMedia("(max-width: 599px)");
const isPhone = () => PHONE_MQ.matches;
PHONE_MQ.addEventListener("change", () => { S.menuOpen = false; render(); });
document.addEventListener("keydown", (ev) => { if (ev.key === "Escape" && S.menuOpen) { S.menuOpen = false; render(); const b = $("#menu-btn"); if (b) b.focus(); } });
function renderHeader() {
  const phone = isPhone();
  const hideBtn = el("button", {
    class: "hbtn", type: "button", "aria-pressed": S.hide ? "true" : "false",
    title: tr(S.hide ? "Show amounts" : "Hide amounts"), "aria-label": tr(S.hide ? "Show amounts" : "Hide amounts"),
    onclick: () => { S.hide = !S.hide; store(HIDE_KEY, S.hide ? "1" : null); toast(tr(S.hide ? "Amounts hidden." : "Amounts shown.")); render(); },
  }, [svg(S.hide ? ICON.eyeOff : ICON.eye), phone ? el("span", { text: tr(S.hide ? "Show amounts" : "Hide amounts") }) : null]);
  const lock = S.locked ? null : el("button", { class: "hbtn", type: "button", title: tr("Lock"), "aria-label": tr("Lock"), onclick: () => { lockDown(); toast(tr("Locked.")); } }, [svg(ICON.lock), phone ? el("span", { text: tr("Lock") }) : null]);
  // the same switcher as in every tool; not while the screen is turned to a client
  const tools = S.client || S.locked ? null : kitToolsMenu("catalogue", LANG);
  const controls = [S.locked ? null : clientButton(), S.locked ? null : hideBtn, langSwitch(), lock, tools];
  const open = phone && S.menuOpen && !S.locked;
  const menuBtn = phone && !S.locked ? el("button", { class: "hbtn menu-btn", id: "menu-btn", type: "button", "aria-label": tr("Menu"), "aria-expanded": open ? "true" : "false", "aria-controls": "head-menu",
    onclick: () => { S.menuOpen = !S.menuOpen; render(); const b = $("#menu-btn"); if (b && !S.menuOpen) b.focus(); } }, [el("span", { class: "menu-bars", "aria-hidden": "true" })]) : null;
  // on a phone the tools lead the list, then the screen's own switches, the language and the lock
  const menu = open ? kitPhoneMenu([tools, S.locked ? null : clientButton(), S.locked ? null : hideBtn, langSwitch(), lock], LANG, () => { S.menuOpen = false; render(); const b = $("#menu-btn"); if (b) b.focus(); }) : null;
  // a choice in the menu closes it; opening the tool switcher inside it does not
  if (menu) menu.addEventListener("click", (ev) => { if (ev.target.closest("button, a") && !ev.target.closest(".kit-tool-wrap > button")) S.menuOpen = false; }, true);
  return el("header", { class: "top" }, [
    el("div", { class: "top-row" }, [
      el("a", { class: "brand", href: "#/", "aria-label": tr("Home") }, [
        el("img", { class: "mark", src: LOGO_WORDMARK, alt: "Delardi" }),
        el("span", { class: "rule" }),
        el("div", { class: "words" }, [el("div", { class: "title", text: tr("Catalogue") }), el("div", { class: "sub", text: tr("Watches & jewellery") })]),
      ]),
      el("span", { class: "spacer" }),
      S.locked ? null : selectionHeaderButton(),
      ...(phone && !S.locked ? [menuBtn] : controls),
    ]),
    menu,
  ]);
}
function langSwitch() {
  return el("div", { class: "lang", role: "group", "aria-label": "Language" }, ["en", "ru"].map((l) =>
    el("button", { type: "button", "aria-pressed": LANG === l ? "true" : "false", onclick: () => setLang(l), text: l.toUpperCase() })));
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
  out.push(el("div", { class: "section-h" }, [el("h2", { text: tr("New arrivals") }), el("a", { href: listHash({ stock: "in" }), text: tr("See all") })]));
  if (!S.arrivals || !S.arrivals.rows) out.push(el("div", { class: "cards" }, Array.from({ length: 4 }, () => el("div", { class: "skel" }))));
  else out.push(el("div", { class: "cards" }, S.arrivals.rows.map(card)));
  if (ref.run) {
    // source_built is a label such as "2026-11-18 Colibri Stock Report": take its date; else when the load ran.
    const built = /^\d{4}-\d{2}-\d{2}/.exec(String(ref.run.source_built || ""));
    const d = built ? new Date(built[0] + "T00:00:00") : new Date(ref.run.run_at);
    if (!isNaN(d)) out.push(el("p", { class: "foot-note", text: tr("Data as of {date}", { date: d.toLocaleDateString(LOC(), { day: "numeric", month: "long", year: "numeric" }) }) }));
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
  return tiles.length ? el("div", { class: "tiles" }, tiles) : el("div", { class: "empty" }, [el("div", { class: "serif", text: tr("Nothing in stock here.") }), el("p", {}, [el("a", { class: "btn", href: listHash({ stock: "all" }), text: tr("See every model") })])]);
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
  return listHash({ brands: [b.brand], stock: b.in_transit > 0 ? "transit" : "order", stockSet: true });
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
const CARD_STOCK = { in: "In stock", transit: "In transit", order: "To order", out: "Sold out" };
function card(m) {
  // v8 (26 Oct 2026): a model shipped by the brand but not in Colibri yet is "in transit", not sold out.
  const avail = availOf(m);
  const out = avail === "out";
  const dots = (m.colours && m.colours.length > 1) ? el("div", { class: "dots", "aria-label": tr("Colours") }, m.colours.map((c) => {
    const code = (c.colour_code || "").toUpperCase();
    const name = COLOUR_NAMES[code] ? COLOUR_NAMES[code][LANG === "ru" ? 1 : 0] : (c.colour_code || "");
    return el("span", { class: "dot " + (COLOUR_NAMES[code] ? code : "other") + (c.in_stock || c.qty_transit > 0 || c.to_order ? "" : " out"), title: name });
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
        el("span", { class: "stock " + avail, text: tr(CARD_STOCK[avail]) }),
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
function activeFilterCount(f) {
  return f.brands.length + (f.category ? 1 : 0) + f.types.length + f.collections.length + f.genders.length +
    (f.pmin ? 1 : 0) + (f.pmax ? 1 : 0) + (f.incomplete ? 1 : 0) + (f.metals || []).length + (f.stones || []).length +
    (f.noStones ? 1 : 0) + (f.movements || []).length + (f.cmin ? 1 : 0) + (f.cmax ? 1 : 0) + (f.sizes || []).length;
}
function listTitle(f) {
  if (f.collections.length === 1) return f.collections[0];
  if (f.brands.length === 1 && !f.types.length && !f.category) return f.brands[0];
  if (f.types.length === 1) return (f.brands.length === 1 ? f.brands[0] + " · " : "") + typeName(f.types[0], true);
  if (f.category) return (f.brands.length === 1 ? f.brands[0] + " · " : "") + catName(f.category);
  if (f.q) return tr("Search: “{q}”", { q: f.q });
  if (f.stock === "in") return tr("Everything in stock");
  if (f.stock === "transit") return tr("In transit");
  if (f.stock === "order") return tr("To order");
  return tr("Catalogue");
}
function renderList() {
  const v2 = !!(S.list ? S.list.v2 : v2on());
  const L = S.list || { f: v2 ? emptyV2() : filtersFrom(new URLSearchParams()), rows: null, total: 0 };
  const f = L.f;
  const title = v2 ? listTitleV2(f) : listTitle(f);
  const set = (patch) => {
    // a stock choice is the person's: it goes in the address and holds for the session
    if ("stock" in patch || "availability" in patch) {
      patch = { ...patch, stockSet: true, availSet: true };
      chooseAvail("availability" in patch ? patch.availability : AVAIL_V2[patch.stock]);
    }
    S.list.keepScroll = true; go(listHash({ ...f, ...patch }));
  };
  // Search in place: the address follows without filling the history.
  const q = el("input", { type: "search", value: f.q, placeholder: tr("Search in this list"), "aria-label": tr("Search in this list"), autocomplete: "off", enterkeyhint: "search",
    oninput: (e) => {
      clearTimeout(renderList._t);
      const v = e.target.value;
      renderList._t = setTimeout(() => {
        const h = listHash({ ...f, q: v.trim() });
        try { history.replaceState(null, "", h); } catch (err) { /* ignore */ }
        const pos = e.target.selectionStart;
        route().then(() => { const n = $("#q-list"); if (n) { n.focus(); try { n.setSelectionRange(pos, pos); } catch (err) { /* ignore */ } } });
      }, 380);
    } });
  q.id = "q-list";
  const n = v2 ? activeFilterCountV2(f) : activeFilterCount(f);
  const sort = el("select", { class: "btn hide-phone", "aria-label": tr("Sort"), onchange: (e) => set({ sort: e.target.value }) },
    sortsShown().map(([k, label]) => el("option", { value: k, selected: f.sort === k ? "selected" : null, text: tr(label) })));
  const seg = v2
    ? el("div", { class: "seg", role: "group", "aria-label": tr("Stock") }, [["all", "All"], ["boutique", "In stock"]].map(([k, label]) =>
        el("button", { type: "button", "aria-pressed": f.availability === k ? "true" : "false", onclick: () => set({ availability: k }), text: tr(label) })))
    : el("div", { class: "seg", role: "group", "aria-label": tr("Stock") }, [["all", "All"], ["in", "In stock"]].map(([k, label]) =>
        el("button", { type: "button", "aria-pressed": f.stock === k ? "true" : "false", onclick: () => set({ stock: k }), text: tr(label) })));
  const bar = el("div", { class: "listbar" }, [
    el("div", { class: "search" }, [svg(ICON.search), q]),
    seg,
    el("button", { class: "btn", type: "button", onclick: () => (v2 ? openSheetV2(f) : openSheet(f)) }, [svg(ICON.filter), tr("Filters"), n ? el("span", { class: "badge", text: String(n) }) : null]),
    sort,
  ]);
  const pills = el("div", { class: "pills" }, v2 ? pillsForV2(f, set) : pillsFor(f, set));
  const out = [
    crumbs([{ text: tr("Home"), href: "#/" }, { text: title }]),
    el("h1", { class: "page", text: title }),
    bar,
  ];
  if (L.error) { out.push(el("div", { class: "empty" }, [el("div", { class: "serif", text: L.error }), S.offline ? retryButton() : null])); return out; }
  out.push(el("div", { class: "count-line" }, [L.rows ? el("span", { text: tr("{n} models", { n: L.total }) }) : el("span", { text: "…" }), pills]));
  if (!L.rows) { out.push(el("div", { class: "cards" }, Array.from({ length: 8 }, () => el("div", { class: "skel" })))); return out; }
  if (!L.rows.length) {
    out.push(el("div", { class: "empty" }, [el("div", { class: "serif", text: tr("Nothing matches.") }), el("div", { text: tr("Try fewer words, or take a filter off.") }),
      n || f.q ? el("p", {}, [el("a", { class: "btn", href: listHash(v2 ? { availability: f.availability, availSet: f.availSet } : { stock: f.stock, stockSet: f.stockSet }), text: tr("Clear all") })]) : null]));
    return out;
  }
  out.push(el("div", { class: "cards" }, L.rows.map(card)));
  if (L.rows.length < L.total) {
    const more = el("button", { class: "btn", type: "button", onclick: async () => {
      more.disabled = true; more.textContent = "…";
      try {
        if (v2) {
          const d = await v2List(f, L.ids.length, PAGE);
          L.ids = L.ids.concat(d.ids); L.rows = L.rows.concat(d.rows); L.total = d.total;
        } else {
          const d = await call("list", { ...apiFilters(f), limit: PAGE, offset: L.rows.length });
          L.rows = L.rows.concat(d.rows); L.total = d.total;
        }
      } catch (e) { toast(e.message); }
      const y = window.scrollY; render(); window.scrollTo(0, y);
    } }, [tr("Show more")]);
    out.push(el("div", { class: "more" }, [el("span", { class: "count-line", style: "margin:0 14px 0 0", text: tr("Showing {a} of {n}", { a: L.rows.length, n: L.total }) }), more]));
  }
  return out;
}
function pillsFor(f, set) {
  const p = [];
  const pill = (label, patch) => p.push(el("button", { class: "chip", type: "button", "aria-pressed": "true", onclick: () => set(patch) }, [label, el("span", { class: "x", "aria-hidden": "true", text: "×" })]));
  if (f.stock && f.stock !== "all") pill(tr(STOCK_WORD[f.stock]), { stock: "all" });
  f.brands.forEach((b) => pill(b, { brands: f.brands.filter((x) => x !== b), collections: [] }));
  if (f.category) pill(catName(f.category), { category: null });
  f.types.forEach((t) => pill(typeName(t, true), { types: f.types.filter((x) => x !== t) }));
  f.collections.forEach((c) => pill(c, { collections: f.collections.filter((x) => x !== c) }));
  f.genders.forEach((g) => pill(tr(GENDERS[g]), { genders: f.genders.filter((x) => x !== g) }));
  if (f.pmin) pill(tr("price from {p}", { p: fmtAmt(f.pmin) }), { pmin: null });
  if (f.pmax) pill(tr("price to {p}", { p: fmtAmt(f.pmax) }), { pmax: null });
  if (f.incomplete) pill(tr("Key details TBC"), { incomplete: false });
  (f.metals || []).forEach((x) => pill(nm(METAL_NAMES, x), { metals: f.metals.filter((y) => y !== x) }));
  (f.stones || []).forEach((x) => pill(nm(STONE_NAMES, x), { stones: f.stones.filter((y) => y !== x) }));
  if (f.noStones) pill(tr("No stones"), { noStones: false });
  (f.movements || []).forEach((x) => pill(nm(MOVEMENT_NAMES, x), { movements: f.movements.filter((y) => y !== x) }));
  if (f.cmin) pill("≥ " + f.cmin + " " + (LANG === "ru" ? "мм" : "mm"), { cmin: null });
  if (f.cmax) pill("≤ " + f.cmax + " " + (LANG === "ru" ? "мм" : "mm"), { cmax: null });
  (f.sizes || []).forEach((x) => pill(tr("Size {s}", { s: x }), { sizes: f.sizes.filter((y) => y !== x) }));
  if (f.q) pill("“" + f.q + "”", { q: "" });
  return p;
}

/* ------------------------------------------------------------ filter sheet */
// Sizes sort by their number when they have one (14,5 · 52 · 52-54), words last (M, S, U).
function sizeSort(a, b) {
  const na = parseFloat(String(a).replace(",", ".")), nb = parseFloat(String(b).replace(",", "."));
  const an = !Number.isNaN(na), bn = !Number.isNaN(nb);
  if (an && bn) return na - nb || String(a).localeCompare(String(b));
  if (an !== bn) return an ? -1 : 1;
  return String(a).localeCompare(String(b));
}
function openSheet(f) { S.sheet = JSON.parse(JSON.stringify(f)); layerOpened(); renderSheet(); }
function closeSheet(silent, navHash) {
  S.sheet = null; S.sheetV2 = false; S.sheetF = null; clearTimeout(S.sheetT); $("#layer").innerHTML = "";
  layerClosed(navHash);
  if (!silent) { const b = $(".listbar .btn"); if (b) b.focus(); }
}
function renderSheet() {
  const f = S.sheet;
  const layer = $("#layer");
  layer.innerHTML = "";
  if (!f) return;
  const toggle = (arr, v) => (arr.includes(v) ? arr.filter((x) => x !== v) : [...arr, v]);
  const chip = (label, on, onclick, cnt) => el("button", { class: "chip", type: "button", "aria-pressed": on ? "true" : "false", onclick }, [label, cnt !== undefined ? el("span", { class: "cnt", text: String(cnt) }) : null]);
  const ref = S.ref || {};
  const grp = (label, kids) => el("div", { class: "grp" }, [el("div", { class: "lbl", text: label }), kids]);
  const rerender = () => { const y = $(".sheet .scroll") ? $(".sheet .scroll").scrollTop : 0; renderSheet(); const s = $(".sheet .scroll"); if (s) s.scrollTop = y; };
  const cats = ref.categories || [];
  const typesAvail = TYPE_ORDER.filter((t) => cats.some((c) => c.retail_category === t && (!f.category || c.category === f.category)));
  const colls = (ref.collections || []).filter((c) => f.brands.length && f.brands.includes(c.brand));
  const by = catCounts();
  // Sizes, per category: once a category or kind of piece is chosen, offer the sizes
  // that kind has in stock. Watches are left out — their size is the case diameter.
  const sizeCats = (f.types.length ? f.types : (f.category ? catTypes(f.category) : [])).filter((t) => t !== "watch");
  const sizeMap = new Map();
  for (const sz of ref.sizes || []) if (sizeCats.includes(sz.cat) && sz.in_stock > 0) sizeMap.set(sz.size, (sizeMap.get(sz.size) || 0) + sz.in_stock);
  const sizeOpts = [...sizeMap.entries()].sort((a, b) => sizeSort(a[0], b[0]));
  // Watch filters only where watches can be in the list.
  const showWatch = !f.category ? (!f.types.length || f.types.includes("watch")) : f.category === "watch";
  const cmin = el("input", { type: "number", inputmode: "decimal", min: "0", placeholder: tr("from"), value: f.cmin || "", "aria-label": tr("Case size, mm") + " " + tr("from"), oninput: (e) => { f.cmin = Number(e.target.value) || null; } });
  const cmax = el("input", { type: "number", inputmode: "decimal", min: "0", placeholder: tr("to"), value: f.cmax || "", "aria-label": tr("Case size, mm") + " " + tr("to"), oninput: (e) => { f.cmax = Number(e.target.value) || null; } });
  // Full UZS, as shown on the cards. Text input (not number) so grouped entry like "46 000 000" is accepted.
  const parseAmt = (v) => { const n = Number(String(v).replace(/[^\d]/g, "")); return Number.isFinite(n) && n > 0 ? n : null; };
  const pmin = el("input", { type: "text", inputmode: "numeric", placeholder: tr("from"), value: f.pmin || "", "aria-label": tr("Price, UZS") + " " + tr("from"), oninput: (e) => { f.pmin = parseAmt(e.target.value); } });
  const pmax = el("input", { type: "text", inputmode: "numeric", placeholder: tr("to"), value: f.pmax || "", "aria-label": tr("Price, UZS") + " " + tr("to"), oninput: (e) => { f.pmax = parseAmt(e.target.value); } });
  const sheet = el("div", { class: "sheet", role: "dialog", "aria-modal": "true", "aria-label": tr("Filters") }, [
    el("header", {}, [el("h2", { text: tr("Filters") }), el("button", { class: "btn", type: "button", onclick: () => closeSheet(), text: tr("Close") })]),
    el("div", { class: "scroll" }, [
      el("div", { class: "phone-only" }, [grp(tr("Sort"), el("div", { class: "chiprow" }, SORTS.map(([k, l]) => chip(tr(l), f.sort === k, () => { f.sort = k; rerender(); }))))]),
      grp(tr("Stock"), el("div", { class: "chiprow" }, [["all", "All"], ["in", "In stock"], ["transit", "In transit"], ["order", "To order"], ["out", "Sold out"]].map(([k, l]) => chip(tr(l), f.stock === k, () => { f.stock = k; f.stockSet = true; f.availChosen = true; rerender(); })))),
      grp(tr("Category"), el("div", { class: "chiprow" }, CAT_ORDER.filter((c) => by[c]).map((c) => chip(catName(c), f.category === c, () => {
        f.category = f.category === c ? null : c;
        f.types = f.types.filter((t) => !f.category || TYPES[t].cat === f.category); rerender();
      }, by[c].in_stock)))),
      grp(tr("Retail category"), el("div", { class: "chiprow" }, typesAvail.map((t) => chip(typeName(t, true), f.types.includes(t), () => { f.types = toggle(f.types, t); rerender(); },
        cats.filter((c) => c.retail_category === t).reduce((a, c) => a + c.in_stock, 0))))),
      sizeOpts.length ? grp(tr("Size"), el("div", { class: "chiprow" }, sizeOpts.map(([sz, cnt]) => chip(sz, f.sizes.includes(sz), () => { f.sizes = toggle(f.sizes, sz); rerender(); }, cnt)))) : null,
      grp(tr("Brands"), el("div", { class: "chiprow" }, (ref.brands || []).map((b) => chip(b.brand, f.brands.includes(b.brand), () => {
        f.brands = toggle(f.brands, b.brand);
        f.collections = f.collections.filter((c) => (ref.collections || []).some((x) => x.collection === c && f.brands.includes(x.brand))); rerender();
      }, b.in_stock)))),
      colls.length ? grp(tr("Collection"), el("div", { class: "chiprow" }, colls.map((c) => chip(c.collection, f.collections.includes(c.collection), () => { f.collections = toggle(f.collections, c.collection); rerender(); }, c.in_stock)))) : null,
      (ref.metals || []).length ? grp(tr("Metal"), el("div", { class: "chiprow" }, ref.metals.filter((x) => METAL_NAMES[x.key] && x.in_stock).map((x) =>
        chip(nm(METAL_NAMES, x.key), f.metals.includes(x.key), () => { f.metals = toggle(f.metals, x.key); rerender(); }, x.in_stock)))) : null,
      (ref.stones || []).length ? grp(tr("Stones"), el("div", { class: "chiprow" }, [
        ...ref.stones.filter((x) => STONE_NAMES[x.key] && x.in_stock).map((x) => chip(nm(STONE_NAMES, x.key), f.stones.includes(x.key), () => { f.stones = toggle(f.stones, x.key); f.noStones = false; rerender(); }, x.in_stock)),
        chip(tr("No stones"), f.noStones, () => { f.noStones = !f.noStones; if (f.noStones) f.stones = []; rerender(); }),
      ])) : null,
      showWatch ? grp(tr("Movement"), el("div", { class: "chiprow" }, (ref.movements || []).map((x) =>
        chip(nm(MOVEMENT_NAMES, x.key), f.movements.includes(x.key), () => { f.movements = toggle(f.movements, x.key); rerender(); }, x.in_stock)))) : null,
      showWatch ? grp(tr("Case size, mm"), el("div", { class: "range" }, [cmin, el("span", { text: "–" }), cmax])) : null,
      grp(tr("Gender"), el("div", { class: "chiprow" }, Object.entries(GENDERS).map(([k, l]) => chip(tr(l), f.genders.includes(k), () => { f.genders = toggle(f.genders, k); rerender(); })))),
      grp(tr("Price, UZS"), el("div", { class: "range" }, [pmin, el("span", { text: "–" }), pmax])),
      !canManage() ? null : el("div", { class: "grp" }, [el("label", { class: "check" }, [el("input", { type: "checkbox", checked: f.incomplete ? "checked" : null, onchange: (e) => { f.incomplete = e.target.checked; } }), tr("Only models with key details still TBC")])]),
    ]),
    el("footer", {}, [
      el("button", { class: "btn", type: "button", onclick: () => { S.sheet = { ...filtersFrom(new URLSearchParams()), q: f.q, sort: f.sort }; rerender(); }, text: tr("Clear all") }),
      el("button", { class: "btn primary", type: "button", onclick: () => { if (S.sheet.availChosen) chooseAvail(AVAIL_V2[S.sheet.stock]); const h = listHash(S.sheet); closeSheet(true, h); }, text: tr("Done") }),
    ]),
  ]);
  layer.append(el("div", { class: "sheet-scrim", onclick: () => closeSheet() }), sheet);
}
document.addEventListener("keydown", (e) => { if (e.key === "Escape" && S.sheet) closeSheet(); });

/* -------------------------------------------------------------------- gate */
function removeGate() { const g = $("#gate"); if (g) g.remove(); }
function renderGate(message) {
  if (kitHubGate("catalogue")) return;               // signing in is the home page's job (ui/hub.js)
  removeGate();
  const err = el("div", { class: "err", role: "alert", style: message ? "" : "display:none", text: message ? tr(message) : "" });
  const pass = el("input", { id: "gate-pass", type: "password", autocomplete: "current-password", inputmode: "text" });
  const btn = el("button", { class: "btn primary go", type: "submit", text: tr("Open the catalogue") });
  const submit = async (e) => {
    e.preventDefault();
    const code = pass.value;
    if (!code) { err.textContent = tr("Enter your passcode."); err.style.display = "block"; return; }
    btn.disabled = true; btn.textContent = tr("Checking…");
    try {
      const s = await call("unlock", { passcode: code });
      S.session = s; store(SESSION_KEY, JSON.stringify(s)); S.gateMsg = null; S.lastActive = 0; store(IDLE_KEY, null);
      await loadRef();
      S.locked = false;
      activeNow();
      route();
    } catch (ex) {
      err.textContent = ex.message; err.style.display = "block";
      btn.disabled = false; btn.textContent = tr("Open the catalogue");
      pass.value = ""; pass.focus();
    }
  };
  const card = el("form", { class: "gate-card", onsubmit: submit }, [
    el("div", { class: "gate-mast" }, [el("img", { src: LOGO_WORDMARK, alt: "Delardi" }),
      el("div", { class: "gate-tools" }, [langSwitch(), el("a", { class: "gate-home", href: "../", text: tr("All tools") })])]),
    el("h2", { text: tr("Catalogue") }),
    el("p", { class: "lead", text: tr("The catalogue is for the Delardi team. Enter your personal passcode to open it.") }),
    err,
    el("label", { for: "gate-pass" }, [el("span", { text: tr("Your passcode") }), pass]),
    btn,
    el("p", { class: "gate-foot", text: tr("Nothing loads until your passcode is accepted. A Board or CRM passcode opens the catalogue only if you have been given catalogue access.") }),
  ]);
  document.body.appendChild(el("div", { class: "gate", id: "gate", role: "dialog", "aria-modal": "true", "aria-label": tr("Unlock") }, [card]));
  setTimeout(() => pass.focus(), 60);
}
function lockDown(message) {
  S.session = null; store(SESSION_KEY, null);
  S.locked = true; S.ref = null; S.list = null; S.model = null; S.recent = null; S.arrivals = null; S.sheet = null;
  S.report = null; S.reports = null; S.client = false; store(CLIENT_KEY, null);
  { const pr = $("#print"); if (pr) pr.innerHTML = ""; }   // a sheet made and not yet closed must not print from the lock screen
  S.selSheet = null; S.cartData = {}; S.cartDisc = {}; S.menuOpen = false;   // the selection itself stays: it is references only, like "opened recently"
  if (S.layerPushed) { S.layerPushed = false; try { history.back(); } catch (e) { /* ignore */ } }
  S.gateMsg = message || null;
  $("#layer").innerHTML = "";
  render();
}
async function loadRef() { S.ref = await call("reference"); }

/* ------------------------------------------------------------------- theme */
// One look in every tool: the catalogue is light, whatever the device or an old choice says.
function applyTheme() {
  document.documentElement.setAttribute("data-theme", "light");
  document.documentElement.classList.remove("sysdark");
}

/* ===================================================================== v2 filtering
   Server-driven filtering (catalogue-api filter_version 2). Live ONLY when the
   reference says capabilities.filter_version === 2 (the CATALOGUE_FILTER_V2_ENABLED
   flag). While it is 1, none of this runs and the page behaves exactly as before.
   Three differences matter here:
     * matching is variant-consistent, done on the server;
     * the filter sheet shows live counts from the `facets` action, ruled-out
       options greyed, groups that do not apply hidden;
     * availability (all/boutique/transit/order/out), stone presence (with/without/
       unspecified), discrete case diameters and typed sizes replace the v1 stock
       toggle, no-stones box, case range and plain sizes.
   The v2 `list` returns matches as model ids only, so the display rows are hydrated
   through the v1 `list` (ids=…), reusing every card unchanged. */
function v2on() { return !!(S.ref && S.ref.capabilities && S.ref.capabilities.filter_version === 2); }
const AVAIL_NAMES = { all: ["All", "Все"], boutique: ["In stock", "В наличии"], transit: ["In transit", "В пути"], order: ["To order", "Под заказ"], out: ["Sold out", "Нет в наличии"] };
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
// Accept the loose objects tiles build (brands/category/types/collections/movements/
// stock/metals/stones/sizes/q/pmin/pmax/sort) as well as a full v2 object, and normalise.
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
  o.price_min_uzs = f.price_min_uzs != null ? f.price_min_uzs : (f.pmin ? Math.round(f.pmin) : null);
  o.price_max_uzs = f.price_max_uzs != null ? f.price_max_uzs : (f.pmax ? Math.round(f.pmax) : null);
  if (["all", "boutique", "transit", "order", "out"].includes(f.availability)) o.availability = f.availability;
  else if (f.stock === "in") o.availability = "boutique";
  else if (f.stock === "out") o.availability = "out";
  else if (f.stock === "transit") o.availability = "transit";
  else if (f.stock === "order") o.availability = "order";
  else if (f.stock === "all") o.availability = "all";
  // named by the caller, or chosen: written in the address; else left to the default
  o.availSet = f.availSet !== undefined ? !!f.availSet : f.stockSet !== undefined ? !!f.stockSet : (f.availability !== undefined || f.stock !== undefined);
  if (["with_stones", "without_stones", "unspecified"].includes(f.stone_presence)) o.stone_presence = f.stone_presence;
  else if (f.noStones) o.stone_presence = "without_stones";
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
  o.availSet = ["all", "boutique", "transit", "order", "out"].includes(params.get("avail"));
  o.availability = o.availSet ? params.get("avail") : defaultAvail(params.get("q"));
  o.stone_presence = ["with_stones", "without_stones", "unspecified"].includes(params.get("stonep")) ? params.get("stonep") : null;
  o.q = params.get("q") || "";
  const num = (v) => { const n = Number(String(v || "").replace(/[^\d]/g, "")); return Number.isFinite(n) && n > 0 ? Math.round(n) : null; };
  o.price_min_uzs = num(params.get("pmin")); o.price_max_uzs = num(params.get("pmax"));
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
// v2 list → match ids → hydrate display rows through the v1 list, kept in match order.
async function v2List(o, offset, limit) {
  const d = await call("list", v2Req(o, { limit, offset }));
  const rows = d.rows || [];
  const ids = rows.map((r) => r.model_id);
  const pref = {}; for (const r of rows) pref[r.model_id] = r.preferred_variant_id || null;
  let disp = [];
  if (ids.length) {
    const h = await call("list", { ids, limit: ids.length, sort: "reference" });
    const by = new Map((h.rows || []).map((m) => [m.model_id, m]));
    disp = ids.map((i) => by.get(i)).filter(Boolean);
  }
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
  if (o.availability !== "all") pill(nmL(AVAIL_NAMES, o.availability), { availability: "all" });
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
  if (key === "availability") return nmL(AVAIL_NAMES, value);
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

/* ------------------------------------------------------- v2 filter sheet */
function openSheetV2(f) { S.sheet = toV2(f); S.sheetV2 = true; S.sheetF = null; S.sheetTotal = null; S.sheetSeq = (S.sheetSeq || 0); layerOpened(); fetchFacets(); renderSheetV2(); }
async function fetchFacets() {
  if (!S.sheet) return;
  const token = ++S.sheetSeq;
  try {
    const d = await call("facets", v2Req(S.sheet, { limit: 1, offset: 0 }));
    if (token !== S.sheetSeq || !S.sheet) return;
    S.sheetF = d; S.sheetTotal = d.total || 0;
    for (const fct of d.facets || []) if (fct.key === "sizes") for (const op of fct.options) if (op.metadata && op.metadata.value) S.sizeLabels[op.value] = op.metadata.value;
    if (d.normalised_filters) {
      // the server's normal form of the filters; whether the availability was chosen is the page's own to keep
      const { sort, availSet, availChosen } = S.sheet; const o = emptyV2(); const n = d.normalised_filters;
      for (const k of Object.keys(o)) if (k in n && n[k] != null) o[k] = n[k];
      Object.assign(o, { sort, availSet: !!availSet, availChosen: !!availChosen }); S.sheet = o;
    }
    renderSheetV2();
  } catch (e) { /* keep the last good facets */ }
}
function queueFacets() { renderSheetV2(); clearTimeout(S.sheetT); S.sheetT = setTimeout(fetchFacets, 200); }
function renderSheetV2() {
  const o = S.sheet;
  const layer = $("#layer");
  layer.innerHTML = "";
  if (!o) return;
  const grp = (label, kids) => el("div", { class: "grp" }, [el("div", { class: "lbl", text: label }), kids]);
  const chip = (label, on, onclick, cnt, disabled) => el("button", { class: "chip", type: "button", "aria-pressed": on ? "true" : "false", "aria-disabled": disabled ? "true" : null, onclick }, [label, cnt !== undefined ? el("span", { class: "cnt", text: String(cnt) }) : null]);
  const facets = (S.sheetF && S.sheetF.facets) || [];
  const byKey = {}; for (const f of facets) byKey[f.key] = f;
  const groups = [];
  // Sort (phone only), first, like v1.
  groups.push(el("div", { class: "phone-only" }, [grp(tr("Sort"), el("div", { class: "chiprow" }, sortsShown().map(([k, l]) => chip(tr(l), o.sort === k, () => { o.sort = k; renderSheetV2(); }))))]));
  for (const key of V2_GROUP_ORDER) {
    const f = byKey[key];
    if (!f || !f.applicable || !f.options.length) continue;
    // An option with nothing behind it is not offered, and a group left with none goes with it.
    // A chosen option stays, even at 0, so it can be taken off.
    const shown = f.options.filter((op) => op.count > 0 || v2IsSelected(o, key, op.value));
    if (!shown.length) continue;
    const row = el("div", { class: "chiprow" }, shown.map((op) => {
      const on = v2IsSelected(o, key, op.value);
      return chip(v2FacetLabel(key, op.value, op.metadata), on, () => { v2Toggle(o, key, op.value); queueFacets(); }, op.count, op.disabled && !on);
    }));
    groups.push(grp(tr(V2_GROUP_LABEL[key] || key), row));
  }
  const parseAmt = (v) => { const n = Number(String(v).replace(/[^\d]/g, "")); return Number.isFinite(n) && n > 0 ? n : null; };
  const pmin = el("input", { type: "text", inputmode: "numeric", placeholder: tr("from"), value: o.price_min_uzs || "", "aria-label": tr("Price, UZS") + " " + tr("from"), oninput: (e) => { o.price_min_uzs = parseAmt(e.target.value); clearTimeout(S.sheetT); S.sheetT = setTimeout(fetchFacets, 350); } });
  const pmax = el("input", { type: "text", inputmode: "numeric", placeholder: tr("to"), value: o.price_max_uzs || "", "aria-label": tr("Price, UZS") + " " + tr("to"), oninput: (e) => { o.price_max_uzs = parseAmt(e.target.value); clearTimeout(S.sheetT); S.sheetT = setTimeout(fetchFacets, 350); } });
  groups.push(grp(tr("Price, UZS"), el("div", { class: "range" }, [pmin, el("span", { text: "–" }), pmax])));
  if (canManage()) groups.push(el("div", { class: "grp" }, [el("label", { class: "check" }, [el("input", { type: "checkbox", checked: o.incomplete ? "checked" : null, onchange: (e) => { o.incomplete = e.target.checked; queueFacets(); } }), tr("Only models with key details still TBC")])]));
  const doneLabel = S.sheetTotal == null ? tr("Done") : tr("Show {n}", { n: S.sheetTotal });
  const sheet = el("div", { class: "sheet", role: "dialog", "aria-modal": "true", "aria-label": tr("Filters") }, [
    el("header", {}, [el("h2", { text: tr("Filters") }), el("button", { class: "btn", type: "button", onclick: () => closeSheet(), text: tr("Close") })]),
    el("div", { class: "scroll" }, groups),
    el("footer", {}, [
      el("button", { class: "btn", type: "button", onclick: () => { S.sheet = { ...emptyV2(), availability: defaultAvail(o.q), q: o.q, sort: o.sort }; queueFacets(); }, text: tr("Clear all") }),
      el("button", { class: "btn primary", type: "button", onclick: () => { if (S.sheet.availChosen) chooseAvail(S.sheet.availability); const h = listHashV2(S.sheet); closeSheet(true, h); }, text: doneLabel }),
    ]),
  ]);
  layer.append(el("div", { class: "sheet-scrim", onclick: () => closeSheet() }), sheet);
}

/* -------------------------------------------------------------------- init */
(async function boot() {
  applyTheme();
  document.documentElement.lang = LANG;
  S.hide = store(HIDE_KEY) === "1";
  S.client = store(CLIENT_KEY) === "1";
  kitHubAdopt("catalogue", SESSION_KEY, { local: true, idleKey: IDLE_KEY, active: activeNow });   // the home page's sign-in, taken as this tool's own (ui/hub.js)
  try {
    const raw = store(SESSION_KEY);
    const s = raw ? JSON.parse(raw) : null;
    if (s && s.token && new Date(s.expires_at).getTime() > Date.now()) S.session = s;
  } catch (e) { /* ignore */ }
  // An iPad or phone left unused past the idle lock asks again, even if the page was closed in between.
  if (S.session && idleExpired()) {
    S.session = null; store(SESSION_KEY, null); store(IDLE_KEY, null); store(CLIENT_KEY, null); S.client = false;
    S.gateMsg = tr("Locked after {n} minutes without use.", { n: IDLE_MIN });
  }
  if (S.session) {
    try { await loadRef(); S.locked = false; }
    catch (e) {
      // Refused: the passcode again. No answer at all: keep the session and wait for the connection.
      if (e.status) { S.session = null; store(SESSION_KEY, null); } else S.offlineBoot = true;
    }
  }
  if (S.locked) render(); else { activeNow(); route(); }
})();

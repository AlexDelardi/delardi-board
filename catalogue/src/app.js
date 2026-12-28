
/* ===========================================================================
   Delardi Catalogue — the page
   There is deliberately NO database key in this file. Every read goes through
   the catalogue-api edge function, which needs the shared session from the home
   page's sign-in, and only for someone who has been given
   catalogue access (board_users.can_view_catalogue). The catalogue is
   read-only; the one write, reporting an error, arrives in part 4.

   This file holds what every part shares: the language, the state, the helpers,
   the calls to the service, the addresses and routes, the render and the bar,
   the lock, and the list's filters as the address and the service know them.
   The parts, put after it by build.py:
     list.js       the start screen, the ways in, the list and its cards
     filters.js    the list's filter panel
     model.js      the design page
     crmclients.js Find client, for a reservation
     ask.js        "Ask": the button and the panel of the assistant
     floor.js      client view, error reports, the idle lock, no connection
     selection.js  the selection, its message, its link and the printed sheet
     sheet.js      the panel of the selection's sheet (the PDF for the client)
     pdf.js        that sheet as a PDF file
   The styles are in css/, one file per part.
   ========================================================================= */
const API = "https://hugduzqwyqwryicfzipu.supabase.co/functions/v1/catalogue-api";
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
   English. Anything missing simply shows in English. Here: only the words that
   more than one file uses. A word of one file is added in that file
   (Object.assign(RU, …) at its head). */
const RU = {
  "Hide amounts": "Скрыть цены",
  "Show amounts": "Показать цены",
  "Amounts hidden.": "Цены скрыты.",
  "Amounts shown.": "Цены показаны.",
  "Locked.": "Заблокировано.",
  "This account does not have access to the catalogue.": "У этой учётной записи нет доступа к каталогу.",
  "That session is not valid. Enter your passcode again.": "Сеанс недействителен. Введите код доступа ещё раз.",
  "Your session has expired. Enter your passcode again.": "Сеанс истёк. Введите код доступа ещё раз.",
  "That model is not in the catalogue.": "Такой модели нет в каталоге.",
  "No connection. Check the Wi-Fi and try again.": "Нет связи. Проверьте Wi-Fi и попробуйте ещё раз.",
  "The server did not answer. Try again.": "Сервер не ответил. Попробуйте ещё раз.",
  "Something went wrong on the server.": "Ошибка на сервере.",
  "No connection. The catalogue will catch up when it is back.": "Нет связи. Каталог обновится, когда она появится.",
  "Request failed ({n})": "Запрос не выполнен ({n})",
  "Brands": "Бренды",
  "Category": "Категория",
  "Retail category": "Тип изделия",
  "Collections": "Коллекции",
  "Collection": "Коллекция",
  "See all": "Смотреть все",
  "Home": "Главная",
  "Photo coming soon": "Фото скоро",
  "In stock": "В наличии",
  "Sold out": "Нет в наличии",
  "In transit": "В пути",
  "To order": "Под заказ",
  "Damaged": "Повреждено",
  "Reserved": "В резерве",
  "Marketing": "Маркетинг",
  "Held": "Не в продаже",
  "On request": "По запросу",
  "Price on request": "Цена по запросу",
  "Recommended price {p}": "Рекомендованная цена {p}",
  "{n} in transit": "{n} в пути",
  "All": "Все",
  "Filters": "Фильтры",
  "Sort": "Сортировка",
  "Newest arrivals": "Сначала новые",
  "Brand A–Z": "Бренд А–Я",
  "Price: low to high": "Цена: по возрастанию",
  "Price: high to low": "Цена: по убыванию",
  "Reference": "Артикул",
  "Least complete first": "Сначала неполные",
  "Could not read every filter of the old link. Open it again in a moment.": "Не все фильтры старой ссылки удалось прочитать. Откройте её ещё раз чуть позже.",
  "Not carried over from the old link: {x}": "Не перенесено из старой ссылки: {x}",
  "Clear filters": "Сбросить фильтры",
  "Gender": "Пол",
  "Ref.": "Арт.",
  "from {p}": "от {p}",
  "Women": "Женское", "Men": "Мужское", "Unisex": "Унисекс",
  "Stock": "Наличие",
  "Size": "Размер",
  "Size {s}": "Размер {s}",
  "Close": "Закрыть",
  "TBC": "Уточняется",
  "Material": "Материал",
  "Colours": "Цвета",
  "Try again": "Повторить",
  "Could not load this page.": "Не удалось загрузить страницу.",
  "Loading…": "Загружаем…",
  "With a client": "С клиентом",
  "Colour {n}": "Цвет {n}",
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
const sortsShown = () => SORTS.filter(([k]) => (k !== "completeness" || canManage()) && !(k === "reference" && S.client));
// The order an address or a tile asks for. A client is not shown references or what is incomplete: those two give the usual order there.
const sortFor = (k) => (SORTS.some(([x]) => x === k) && !(S.client && (k === "reference" || k === "completeness")) ? k : "newest");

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
// One of a thing in English ("1 collection"). In Russian the number stands after the word («Коллекций: 1»), which fits any number.
const ONE = { "{n} collections": "{n} collection", "{n} models": "{n} model", "{n} brands": "{n} brand", "{n} pieces": "{n} piece", "{s} in stock · {t} models": "{s} in stock · {t} model" };
const trN = (s, n, vars) => tr(LANG === "en" && n === 1 && ONE[s] ? ONE[s] : s, { n, ...vars });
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
  person: ["M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8z", "M4 21a8 8 0 0 1 16 0"],
  close: ["M6 6l12 12", "M18 6L6 18"],
  // the two stock states with an icon (guideline v4, "Stock state"), as in the Inventory
  lock: ["M5 11h14v9H5z", "M8.5 11V7.7a3.5 3.5 0 0 1 7 0V11"],
  truck: ["M2.5 6h12v11h-12z", "M14.5 9.6h4.2l3 3.6V17h-7.2", "M4.7 18.2a1.9 1.9 0 1 0 3.8 0 1.9 1.9 0 1 0-3.8 0z", "M15.5 18.2a1.9 1.9 0 1 0 3.8 0 1.9 1.9 0 1 0-3.8 0z"],
  filter: ["M4 6h16", "M7 12h10", "M10 18h4"],
};
function store(key, val) {
  try {
    if (val === undefined) return localStorage.getItem(key);
    if (val === null) localStorage.removeItem(key); else localStorage.setItem(key, val);
  } catch (e) { return null; }
  return null;
}
// A notice goes by itself after 3 seconds. An error (isErr) stays until it is closed, until the next notice takes its
// place, or until the page is locked.
const TOAST_MS = 3000;
function toast(msg, isErr) {
  const t = $("#toast");
  // the kit's undo bar (ui/undo.js) sits where the toast shows: while it is up, the toast goes above it
  const bar = document.querySelector(".kit-undo");
  t.style.bottom = bar ? Math.ceil(window.innerHeight - bar.getBoundingClientRect().top + 8) + "px" : "";
  t.replaceChildren(el("span", { class: "toast-text", text: msg }));
  if (isErr) t.append(el("button", { type: "button", class: "toast-x", "aria-label": tr("Close"), onclick: hideToast }, [svg(ICON.close)]));
  t.classList.toggle("err", !!isErr);
  t.classList.add("show");
  clearTimeout(toast._t); if (!isErr) toast._t = setTimeout(hideToast, TOAST_MS);
}
// Emptied, not only faded out: nothing in it can take the focus, or be read by the next person.
function hideToast() {
  const t = $("#toast");
  clearTimeout(toast._t);
  t.classList.remove("show");
  t.replaceChildren();
}
// A notice for staff that comes when its answer does: by then the screen may be the client's.
const staffToast = (msg, isErr) => { if (!S.client) toast(msg, isErr); };
// What went wrong. An error keeps the sentence itself (said: the sentence, its figures), not its translation: it is put into
// words where it is shown, in the language on screen. Without one it is an answer that nobody can read: no answer.
const NO_ANSWER = "The server did not answer. Try again.";
const failure = (said, more) => Object.assign(new Error(tr(...said)), { said }, more);
const saidOf = (e) => e.said || [NO_ANSWER], whyText = (e) => tr(...saidOf(e));
// The error panel (guideline v4): what failed, what is known about it, and a way on.
function errorPanel(title, text, retry) {
  return el("div", { class: "err-panel", role: "alert" }, [el("p", { class: "err-h", text: title }), text && text !== title ? el("p", { class: "err-t", text }) : null,
    retry ? el("button", { class: "btn", type: "button", onclick: retry, text: tr("Try again") }) : null]);
}
// A save that failed, as { title, text } for that panel. Cut by the time limit it may have arrived all the same: nobody is
// told that it was not saved (lost: what is said then, and what to do). Put into words where it is shown, in the language on screen.
const saveFailed = (e, title, lost) => (e.slow ? { title: lost[0], text: [lost[1]] } : { title, text: saidOf(e) });
const failedWords = (f) => tr(f.title) + " " + tr(...f.text);
const cap = (s) => (s ? String(s).charAt(0).toUpperCase() + String(s).slice(1) : s);
function fmtUZS(n) {
  if (n === null || n === undefined || n === "") return null;
  if (S.hide) return "•••";
  return oneLine(fmtAmt(n));
}
// A price on the page is not broken inside its number or before so'm. What leaves the page (the message, the PDF, the
// printed sheet) is written with fmtAmt alone, in the same characters as ever.
const oneLine = (s) => String(s).replace(/(\d) (?=\d|so'm|сум)/g, "$1\u00a0");
// Like fmtUZS but always shows the number (for filter pills), ignoring the hide-amounts toggle.
const fmtAmt = (n) => Number(n).toLocaleString(LOC(), { maximumFractionDigits: 0 }).replace(/,/g, " ") + (LANG === "ru" ? " сум" : " so'm");
// What a design is on a card and in the page header, first match wins: in stock, in transit, to order (marked, with nothing
// in stock or on its way), held (its only pieces are damaged, reserved or lent to marketing) or sold out.
// The same fields come on a colour (variant), so the design page asks it of a colour too.
const availOf = (m) => (m.in_stock ? "in" : m.qty_transit > 0 ? "transit" : m.to_order ? "order" : heldState(m) || "out");
// The one word for each, on the card, the design page, a colour's chip and the selection.
const STOCK_WORD = { in: "In stock", transit: "In transit", order: "To order", damaged: "Damaged", reserved: "Reserved", booked: "Marketing", held: "Held", request: "On request", out: "Sold out" };
// Held pieces (22 Dec 2026). The service says `held`; why (the three counts) it says only to a page that asks, and the page
// asks out of client view only (call). In client view a held design is "On request", whatever is known of it. "Held" is the
// neutral word for staff while the reason is not there yet (client view just left). A service from before says neither: "Sold out".
const HELD_COUNTS = [["qty_damaged", "damaged"], ["qty_reserved", "reserved"], ["qty_booked_out", "booked"]];
const heldOn = () => !!(S.ref && S.ref.capabilities && S.ref.capabilities.held_reasons);
// The labels piece by piece, and the three of them as filters (25 Dec 2026, pieces.js): with a service that knows them.
const piecesOn = () => !!(S.ref && S.ref.capabilities && S.ref.capabilities.piece_states);
const isHeld = (m) => !!m.held || HELD_COUNTS.some(([k]) => m[k] > 0);
// In client view a sold-out design or colour that is opened reads "On request" too, exactly as a held one: no price stands without a
// word, and nothing tells the two apart (the grid leaves sold-out designs out altogether: list.js forView).
const stateShown = (m) => { const a = availOf(m); return S.client && a === "out" ? "request" : a; };
const heldState = (m) => (!isHeld(m) ? null : S.client ? "request" : (HELD_COUNTS.find(([k]) => m[k] > 0) || [null, "held"])[1]);
// The word as it is shown: Reserved and In transit with an icon before it, the rest a word alone.
const STOCK_ICON = { reserved: ICON.lock, transit: ICON.truck };
function stockWord(state) {
  return el("span", { class: "stock " + state }, [STOCK_ICON[state] ? svg(STOCK_ICON[state], "stock-ic") : null, el("span", { text: tr(STOCK_WORD[state]) })]);
}
// The colour a design opens on: the one asked for, else the first in stock, on its way, to order, held, or the first.
const colourShown = (variants, want) => variants.find((x) => x.variant_id === want) || variants.find((x) => x.in_stock) || variants.find((x) => x.qty_transit > 0)
  || variants.find((x) => x.to_order) || variants.find(isHeld) || variants[0];
// Takes the reasons out of an answer, or of what the page keeps: client view holds none, not even in memory.
function dropReasons(x) {
  if (!x || typeof x !== "object") return x;
  for (const [k] of HELD_COUNTS) if (k in x) delete x[k];
  if (Array.isArray(x.piece_states)) delete x.piece_states;   // a colour's pieces; the word itself stays among the service's capabilities
  delete x.can_reserve; delete x.can_sell;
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
// The name a model is known by on the floor: its model name, else its collection, else its type.
function modelTitle(m) {
  return m.model_name || m.collection || typeName(m.retail_category) || m.article;
}

// "18 Nov 2026", «18 ноя 2026»: the kit's months, and always the boutique's day (Tashkent, five hours ahead all year),
// whatever the device says; a plain day is that day. With its time: "18 Nov 2026, 01:30".
const inTashkent = (at) => new Date(new Date(at).getTime() + 5 * 3600e3);          // read it with getUTC…
const boutiqueDay = (iso) => { const s = String(iso), d = inTashkent(s); return s.length === 10 || isNaN(d) ? s : d.toISOString().slice(0, 10); };
function fmtDate(iso) {
  if (!iso) return "—";
  const [y, m, d] = boutiqueDay(iso).split("-").map(Number);
  return y && m && d ? d + " " + KIT_MONTHS[LANG][m - 1] + " " + y : String(iso);
}
const fmtDateTime = (iso) => (!iso || isNaN(new Date(iso)) ? fmtDate(iso) : fmtDate(iso) + ", " + inTashkent(iso).toISOString().slice(11, 16));

/* --------------------------------------------------------------------- api */
// 20 s; window.__API_TIMEOUT_MS is a test-only override that can only shorten it.
function apiLimit() {
  const ms = Number(window.__API_TIMEOUT_MS);
  return ms > 0 && ms < 20000 ? ms : 20000;
}
// A request that hangs is cut after apiLimit (times: how often that is waited for, answerReport in floor.js): no answer (status 0,
// slow). That says nothing about the line, so the band stays off; and a save may have arrived all the same (saveFailed). An
// answer that breaks off midway is none either; only of a save it says enough: the service took it.
const SAVES = ["report_create", "report_close", "set_piece_state", "clear_new"];
async function call(action, payload = {}, times = 1) {
  const body = { action, ...payload }, session = S.session;
  if (session) body.token = session.token;
  // why a piece is held: asked by staff's page only, and only of a service that knows the question
  const hasReasons = heldOn() && (action === "model" || action === "facets" || (action === "list" && !payload.filter_version));
  if (hasReasons && !S.client) body.held_reasons = true;
  // the pieces with their labels, and the labels as filters: the same rule
  const byPiece = piecesOn() && (action === "model" || action === "facets" || (action === "list" && LABELS.includes((payload.filters || {}).availability)));
  if (byPiece && !S.client) body.piece_states = true;
  if (foldsOn() && (action === "model" || (action === "list" && !payload.filter_version))) body.folds = true;   // with each design its versions (the filtered list: v2Req)
  const ctl = new AbortController(), timer = setTimeout(() => ctl.abort(), apiLimit() * times);
  let res, data = {}, whole = true;
  try {
    res = await fetch(API, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body), signal: ctl.signal });
    // the timer stays on while the body is read
    try { data = await res.json(); } catch (e) { if (ctl.signal.aborted) throw e; whole = false; }
  } catch (e) {
    const slow = ctl.signal.aborted;
    if (!slow) setOffline(true);
    throw failure([slow ? NO_ANSWER : "No connection. Check the Wi-Fi and try again."], { status: 0, slow });
  } finally { clearTimeout(timer); }
  setOffline(false);
  if (!res.ok) {
    // refused for a session that has left since: whoever is here now stays
    if ((res.status === 401 || res.status === 403) && S.session === session) lockDown();
    // raw: the sentence as the service sent it (startWords)
    throw failure(data.error ? [data.error] : ["Request failed ({n})", { n: res.status }], { status: res.status, raw: data.error });
  }
  if (!whole && !SAVES.includes(action)) throw failure([NO_ANSWER], { status: 0, slow: true });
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
  if (v && !S.locked) host.appendChild(el("div", { class: "netbar", role: "status", text: tr("No connection. The catalogue will catch up when it is back.") }));
}
// The browser says that the line is back: the band goes, and what this page could not read is asked for again.
window.addEventListener("online", () => {
  if (S.locked) return;
  const was = S.offline;
  setOffline(false);
  if (dropFailed() || was) route();
});
// What failed is let go, so that the next opening asks for it again (route). True: there was something.
function dropFailed() {
  let any = false;
  for (const k of ["list", "model", "recent", "arrivals", "reports"]) if (S[k] && ((S[k].error && !S[k].gone) || S[k].fillError)) { S[k] = null; any = true; }
  return any;
}

/* ------------------------------------------------------------------ routes
   Everything the screen shows is in the address, so the iPad's back button
   and a shared link both land on the same view:
     #/                          start
     #/brands  #/categories  #/types  #/collections[?brand=…]
     #/list?brand=…&type=…&avail=…&q=…   the reference list (filtersFromV2; older forms: fromOldAddress)
     #/model/<reference>         a model                                   */
function parseHash() {
  const h = realHash(location.hash).replace(/^#/, "") || "/";
  const [path, qs] = h.split("?");
  const parts = path.split("/").filter(Boolean).map((p) => { try { return decodeURIComponent(p); } catch (e) { return p; } });
  const params = new URLSearchParams(qs || "");
  return { view: parts[0] || "start", arg: parts[1] || null, params };
}
// In client view the address bar is the client's to read too. An address that would say a reference (a design, a colour, a
// selection sent by a colleague, a search the staff typed) or a filter of the staff's stands there as #/c/<n>: the n-th of the addresses kept for this
// tab. parseHash reads it as what it stands for, so everything else goes by the real address, in client view as out of it.
const ADDR_KEY = "cat_addr";
let addrKept = null;
function addrs() {
  if (!addrKept) { try { const a = JSON.parse(sessionStorage.getItem(ADDR_KEY) || "[]"); addrKept = Array.isArray(a) ? a.map(String) : []; } catch (e) { addrKept = []; } }
  return addrKept;
}
function realHash(hash) {
  const n = /^#\/c\/(\d+)$/.exec(hash);
  return n ? addrs()[n[1] - 1] || "#/" : hash;   // not kept here (another tab): the start page
}
const tellsStaff = (hash) => {
  if (/^#\/model\/|^#\/selection\?.|[?&](avail=(held|out|damaged|reserved|marketing)|stock=out|incomplete=|sort=(reference|completeness))/.test(hash)) return true;
  const q = new URLSearchParams(hash.split("?")[1] || "").get("q");
  return !!q && !saysQ(q);
};
function shownHash(hash) {
  if (!S.client || !tellsStaff(hash)) return hash;
  const a = addrs();
  let i = a.indexOf(hash);
  if (i < 0) { i = a.push(hash) - 1; try { sessionStorage.setItem(ADDR_KEY, JSON.stringify(a)); } catch (e) { /* private mode: kept while the page is open */ } }
  return "#/c/" + (i + 1);
}
// The address of the page on screen, as it may stand in the bar now. For the steps the page adds to the history.
const addrHere = () => shownHash(realHash(location.hash)) || location.href;
function keepAddress() {
  if (location.hash && addrHere() !== location.hash) { try { history.replaceState(history.state, "", addrHere()); } catch (e) { /* ignore */ } }
}
// The availability a list shows when its address names none (owner, 2 Dec 2026): what is in the boutique, so the
// Catalogue opens on the floor. A choice the person makes (the All / In stock switch, the Stock chips, taking the
// pill off) holds for the session; a search with text looks in everything, so a reference not in stock is found.
const AVAIL_KEY = "cat_avail";
const LABELS = ["reserved", "marketing", "damaged"];   // every design with such a piece, whatever else of it is in stock
const AVAILS = ["all", "boutique", "transit", "order", "out", "held", ...LABELS];
const isAvail = (v) => AVAILS.includes(v) && (v !== "held" || heldOn()) && (!LABELS.includes(v) || piecesOn()) && !(S.client && (v === "out" || LABELS.includes(v)));   // "held", the labels: only with a service that knows them; "out", the labels: never the client's list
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
// In client view the step is written to the history by hand, marked as client view's own: a step the browser makes itself is
// told by "popstate" before it can be marked, is taken for one from before client view and held (clientHold), and Back then
// never leaves the page. A tap on a link goes the same way.
function go(hash) {
  const h = shownHash(hash), old = location.href;
  if (location.hash === h) return route();
  if (!clientMark()) { location.hash = h; return; }
  try { history.pushState(clientMark(1), "", h); } catch (e) { location.hash = h; return; }
  stepped(old, location.href);
}
document.addEventListener("click", (e) => {
  const a = clientMark() && !e.defaultPrevented && !e.button && !e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey && e.target.closest ? e.target.closest('a[href^="#/"]') : null;
  if (a) { e.preventDefault(); go(a.getAttribute("href")); }
});
// Returning to a list restores where it was: the scroll position is saved on the
// list we are leaving, and put back when we land on it again (browser back, the
// model page's Back button, or a filter pill).
window.addEventListener("hashchange", (e) => stepped(e.oldURL, e.newURL));
function stepped(oldURL, newURL) {
  // the same page under its other address (the step client view added, taken off or walked over): nothing to draw
  const of = (url) => realHash(String(url).includes("#") ? "#" + String(url).split("#").slice(1).join("#") : "");
  if (oldURL !== newURL && of(oldURL) === of(newURL)) return keepAddress();
  if (S.curView === "list" && S.list) S.list.scrollY = window.scrollY;
  S.histDepth = (S.histDepth || 0) + 1;
  if ($(".toast-x")) hideToast();   // an error belongs to the page it happened on
  S.layerPushed = false; closeAllLayers();
  if (clientMark() && !(history.state && history.state.catClient)) { try { history.replaceState(clientMark(), "", addrHere()); } catch (e) { /* ignore */ } }
  route();
}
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
  // in client view: only over steps made in it, not over its own first one (the step's number stands in the history)
  if (S.client ? history.state && history.state.n > 0 : S.histDepth > 0) { try { history.back(); return; } catch (e) { /* ignore */ } }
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
  S.versionSeq = (S.versionSeq || 0) + 1;   // a version still on its way (openVersion) is not wanted any more
  pieceUnask();
  if (S.locked) return render();
  keepAddress();
  if (S.client && parseHash().view === "reports") {   // the error reports are the owner's: in client view their address is the start page
    S.reports = null;
    try { history.replaceState(history.state, "", "#/"); } catch (e) { /* render draws the start page all the same */ }
  }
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
        else staffToast(tr("Could not read every filter of the old link. Open it again in a moment."));
        if (t.lost.length) staffToast(tr("Not carried over from the old link: {x}", { x: t.lost.join(", ") }));
      } else o = filtersFromV2(r.params);
      const key = JSON.stringify(v2Req(o));
      if (!S.list || S.list.key !== key) {
        const mine = S.list = { key, f: o, rows: null, ids: [], total: 0, loading: true };
        render();
        try {
          const d = await v2List(o, 0, PAGE);
          if (!live() || S.list !== mine) return;
          mine.rows = d.rows; mine.ids = d.ids; mine.total = d.total; mine.pref = d.pref; mine.soldGone = d.soldGone;
        } catch (e) { if (live() && S.list === mine) mine.error = e; }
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
      if (err) { mine.error = err; mine.gone = err.status === 404; } else { mine.data = d; rememberModel(r.arg); }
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
  // of one design the version seen last
  const m = S.model && S.model.id === id && S.model.data && S.model.data.model, sisters = ((m && m.fold && m.fold.versions) || []).map((v) => v.model_id);
  const ids = [id, ...recentIds().filter((x) => x !== id && !sisters.includes(x))].slice(0, RECENT_MAX);
  store(RECENT_KEY, JSON.stringify(ids));
  S.recent = null;
}
async function loadStart() {
  // a list that failed is said on the page (renderStart) and asked for again when the page is opened again
  const failed = (key, mine) => (e) => { if (S[key] !== mine) return; mine.error = e; if (parseHash().view === "start") render(); };
  for (const key of ["recent", "arrivals"]) if (S[key] && S[key].error) S[key] = null;
  const ids = recentIds();
  if (ids.length && !S.recent) {
    S.recent = { rows: null };
    call("list", { ids, limit: RECENT_MAX, sort: "reference" }).then((d) => {
      const byId = new Map(d.rows.map((m) => [m.model_id, m]));
      S.recent = { rows: onePerDesign(ids.map((i) => byId.get(i)).filter(Boolean)) };
      if (parseHash().view === "start") render();
    }).catch(failed("recent", S.recent));
  }
  if (!S.arrivals && v2on()) {
    S.arrivals = { rows: null };
    // the first of the list "See all" opens: in the boutique, newest first
    v2List({ ...emptyV2(), availability: "boutique" }, 0, 8).then((d) => {
      S.arrivals = { rows: d.rows };
      if (parseHash().view === "start") render();
    }).catch(failed("arrivals", S.arrivals));
  }
}

/* ------------------------------------------------------------------ render */
const TOOL_ID = "catalogue";
const toolName = (full) => kitToolName(TOOL_ID, LANG, full);
function render() {
  document.documentElement.lang = LANG;
  document.title = "Delardi " + toolName(true);
  const app = $("#app"), refocus = listFocus() || pieceFocus();
  app.innerHTML = "";
  const closed = startPage(), gated = S.locked && !closed;
  app.className = gated ? "gated" : "";
  if (gated || !kitLayerOpen()) app.setAttribute("aria-hidden", gated ? "true" : "false");   // an open panel or kit dialog keeps it hidden
  app.appendChild(el("div", { class: "top" }, [renderHeader()]));   // the kit's bar, pinned
  document.documentElement.classList.toggle("client", !!S.client && !gated);
  const main = el("main", { id: "main" });
  app.appendChild(main);
  if (closed) { main.append(renderStartFailed()); syncSticky(); return; }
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
  else if (r.view === "reports" && !S.client) main.append(...renderReports());
  else if (r.view === "selection") main.append(...renderSelection());
  else main.append(...renderStart());
  // the open sheet is brought up to date in place, never drawn again: its focus, caret, keyboard and scroll stay
  // (a list that arrives after Filters opened, the connection coming back, Show more). The language drawn again only.
  if (S.sheet) { if (S.sheetEls && S.sheetEls.goBtn.isConnected) syncSheetV2(); else renderSheetV2(); }
  if (S.report) renderReport();
  if (S.piece) renderPieceForm();
  if (S.selSheet) renderSheetOptions();
  renderAsk();
  syncSticky();
  if (refocus) refocus();
}

// The kit's top bar and menu (ui/shell.js kitHeader). The bar holds nothing of the tool's own (guideline v4, G15): the
// selection, client view and hide amounts are in the menu, at every size. Client view is also one tap away above the grid
// (renderList). Client view has the kit's client bar: language and the way out only.
// Locked: language only. A start that failed (startPage): the same bars, with nothing of the tool's own in the menu.
function renderHeader() {
  const closed = startPage();
  return kitHeader({
    tool: TOOL_ID, lang: LANG,
    mode: S.locked && !closed ? "signedout" : S.client ? "client" : "normal",
    person: S.session && (closed || !S.locked) ? S.session.name : null,
    titleHref: closed ? null : "#/",
    sections: S.locked ? [] : catSections(),
    menuSwitches: () => (closed ? [] : [...askMenu(), { label: tr("With a client"), nodes: [selectionMenuLink(), clientMenuButton(), amountsButton()] }]),
    onLang: (l) => { if (l !== LANG) setLang(l); },
    onLock: lockNow,
    onLeaveClient: () => setClient(false),
    leaveClientLabel: tr("Leave client view"), leaveClientShort: tr("Leave"),
  });
}
// The menu's "This tool": the catalogue's ways in, as on the start screen; the reports for the catalogue's owner. The
// selection is not here: it stands once, with its count, under "With a client" (selectionMenuLink).
function catSections() {
  const { view, params } = parseHash();
  const cur = view === "list" && params.get("avail") === "order" ? "order" : { start: "", brands: "brands", categories: "categories", cat: "categories", types: "categories", collections: "collections", reports: "reports" }[view];
  const list = [["", "Home"], ["brands", "Brands"], ["categories", "Category"], ["collections", "Collections"]];
  if (((S.ref && S.ref.brands) || []).some((b) => b.to_order > 0)) list.push(["order", "To order"]);
  if (S.ref && S.ref.can_manage) list.push(["reports", "Error reports"]);
  return list.map(([k, label]) => ({ label: tr(label), href: k === "order" ? listHash({ availability: "order" }) : "#/" + k, current: cur === k }));
}
// The menu asks for its switches each time it is drawn: each call builds new nodes, with no id.
function amountsButton() {
  const label = tr(S.hide ? "Show amounts" : "Hide amounts");
  return el("button", { class: "kit-hbtn", type: "button", "aria-pressed": S.hide ? "true" : "false", title: label, "aria-label": label,
    onclick: () => { S.hide = !S.hide; store(HIDE_KEY, S.hide ? "1" : null); toast(tr(S.hide ? "Amounts hidden." : "Amounts shown.")); render(); },
  }, [svg(S.hide ? ICON.eyeOff : ICON.eye), el("span", { text: label })]);
}
function crumbs(items) {
  const kids = [];
  items.forEach((it, i) => {
    if (i) kids.push(el("span", { class: "sep", text: "›" }));
    kids.push(it.href ? el("a", { href: it.href, text: it.text }) : el("span", { text: it.text }));
  });
  return el("nav", { class: "crumbs", "aria-label": tr("Breadcrumbs") }, kids);
}

function pageHead(title, sub, trail) {
  return [crumbs([{ text: tr("Home"), href: "#/" }, ...(trail || []), { text: title }]),
    el("h1", { class: "page", text: title }), sub ? el("p", { class: "page-sub", text: sub }) : null, el("hr", { class: "hair" })];
}
// v6 (25 Oct 2026): the first photo of the model, from the website, when there is one.
function photoUrl(path) {
  const base = (S.ref && S.ref.photo_base) || (S.model && S.model.data && S.model.data.photo_base) || "";
  return base && path ? base + path.split("/").map(encodeURIComponent).join("/") : null;
}
/* -------------------------------------------------------------------- gate */
// A locked page hands over to the home page's sign-in (ui/hub.js). The tool has no passcode of its own.
function renderGate() { kitHubGate(TOOL_ID); }
function lockDown() {
  crmClients.drop();                                      // the CRM's session, and a client on screen
  S.session = null; store(SESSION_KEY, null);
  S.locked = true; S.startErr = null; S.startBusy = false; S.ref = null; S.list = null; S.model = null; S.recent = null; S.arrivals = null; S.sheet = null;
  S.report = null; S.reports = null; S.client = false; store(CLIENT_KEY, null);
  askDrop(); S.ask.on = null;                             // the conversation, and an answer on its way
  printClear();   // a sheet made and not yet closed must not print from the lock screen
  hideToast();                                            // an error that was waiting to be closed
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

/* --------------------------------------------------------------- the start
   The brands, the counts and the rights (`reference`), then the page the address names. Refused (401, or 403: no right to the
   Catalogue): call() has locked, and the home page takes over. Anything else (no line, an error of the service, no answer
   in 20 seconds, an answer that is not one) says nothing about the person: they stay signed in, and the page says why and
   offers Try again under the bar, with the menu and Lock in reach (startPage). Client view stays on: the client's bar, a
   plain sentence, the address and Back as in the open page. Without a line it opens by itself when the line is back. */
const startPage = () => S.locked && !!S.session && (!!S.startErr || !!S.startBusy);
const START_SLOW = { status: 0, slow: true };
// The time limit of a request (apiLimit), for the start as a whole. An answer after that is not taken.
function startInTime(asked) {
  let t = 0;
  return Promise.race([asked, new Promise((ok, no) => { t = setTimeout(() => no(START_SLOW), apiLimit()); })]).finally(() => clearTimeout(t));
}
// The reason, in the language on screen: the service's own sentence (staff's page only), else what happened.
const startWords = (e) => (S.client && e.status ? tr("Could not load this page.") : e.raw ? tr(e.raw) : e.status ? tr("Request failed ({n})", { n: e.status })
  : tr(e.slow ? NO_ANSWER : "No connection. Check the Wi-Fi and try again."));
let starting = false;
async function start() {
  if (starting) return;                            // Try again pressed twice asks once
  starting = true;
  const again = !!S.startErr, session = S.session, gone = () => S.session !== session || kitHubLeaving;   // locked, or on the way to the home page
  if (again) { S.startErr = null; S.startBusy = true; render(); }             // at the very first the page is empty until it knows who is there
  try {
    const ref = await startInTime(call("reference"));
    if (!ref || !Array.isArray(ref.brands)) throw START_SLOW;
    if (gone()) return;
    S.ref = ref; S.startBusy = false; S.locked = false;
  } catch (e) {
    if (gone()) return;                            // refused: call() has handed over
    S.startErr = e; S.startBusy = false;
    clientHold(); keepAddress();                   // the client's address and Back, as in the open page
    render();
    if (again && document.activeElement === document.body) $("#start-again").focus();
    return;
  } finally { starting = false; }
  activeNow(); clientHold(); route(); askStatus();
}
const renderStartFailed = () => el("section", { id: "screen-start" }, [el("h1", { class: "page", text: toolName(true) }),
  S.startErr ? el("div", { class: "notice start-err", role: "alert", id: "start-err" }, [el("p", { text: startWords(S.startErr) }),
    el("button", { class: "btn", type: "button", id: "start-again", onclick: start, text: tr("Try again") })])
    : el("p", { class: "loading", role: "status", "aria-busy": "true", text: tr("Loading…") })]);

/* ------------------------------------------------------------------- theme */
// One look in every tool: the catalogue is light, whatever the device or an old choice says.
function applyTheme() {
  document.documentElement.setAttribute("data-theme", "light");
}

/* ============================================================ the list's filters
   The list is filtered on the server (catalogue-api filter_version 2, its setting
   CATALOGUE_FILTER_V2_ENABLED); this is the page's only list engine:
     * matching is variant-consistent, done on the server;
     * the filter sheet shows live counts from the `facets` action, ruled-out
       options greyed, groups that do not apply hidden;
     * availability is all / boutique ("In stock") / transit / order / out and,
       for staff, reserved / marketing / damaged (a service from before: held, "On request" in client view), beside
       stone presence (with/without/unspecified), discrete case diameters and typed sizes.
   The filtered `list` returns matches as model ids only, so the cards are fetched
   through the plain `list` by ids (v2List).
   v2on() says whether the server has the engine on. When it has not, the list area says
   so (route, renderList) and the rest of the page works as usual. */
function v2on() { return !!(S.ref && S.ref.capabilities && S.ref.capabilities.filter_version === 2); }
const AVAIL_NAMES = { all: ["All", "Все"], boutique: ["In stock", "В наличии"], transit: ["In transit", "В пути"], order: ["To order", "Под заказ"], out: ["Sold out", "Нет в наличии"],
  reserved: ["Reserved", "В резерве"], marketing: ["Marketing", "Маркетинг"], damaged: ["Damaged", "Повреждено"],
  held: ["Held (damaged, reserved, marketing)", "Не в продаже (повреждено, в резерве, маркетинг)"] };
const availName = (v) => (v === "held" && S.client ? tr("On request") : nmL(AVAIL_NAMES, v));
const PRESENCE_NAMES = { with_stones: ["With stones", "С камнями"], without_stones: ["No stones", "Без камней"], unspecified: ["Unspecified", "Не указано"] };
const nmL = (map, k) => (map[k] ? map[k][LANG === "ru" ? 1 : 0] : k);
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
  o.q = f.q || ""; o.sort = sortFor(f.sort);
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
  o.incomplete = !!f.incomplete && !S.client;   // what is still to complete is the staff's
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
  return shownHash("#/list" + (s ? "?" + s : ""));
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
  o.incomplete = params.get("incomplete") === "1" && !S.client;
  o.sort = sortFor(params.get("sort"));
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
const v2Req = (o, extra) => ({ filter_version: 2, filters: v2FilterBody(o), sort: o.sort || "newest",
  ...(foldsOn() ? { folds: true, ...(S.client ? { offered: true } : {}) } : {}), ...extra });   // one row per design; the client's without what is sold out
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
  for (const r of rows) if (r.matched_models && by.has(r.model_id)) by.get(r.model_id).matched = r.matched_models;
  const disp = ids.map((i) => by.get(i)).filter(Boolean);
  // sold-out designs the filter still counts but that have left the Catalogue: no card came for them
  const none = (r) => { const a = r.eligible_availability; return !!a && !a.boutique && !a.transit && !a.order; };
  const soldGone = rows.filter((r) => !by.has(r.model_id) && none(r)).length;
  return { rows: disp, ids, total: d.total || 0, pref, soldGone };
}
/* -------------------------------------------------------------------- init */
(function boot() {
  kitBackHere();   // ui/back.js: opened from another tool's page? Read before anything changes the address or the history
  applyTheme();
  document.documentElement.lang = LANG;
  S.hide = store(HIDE_KEY) === "1";
  S.client = store(CLIENT_KEY) === "1";
  kitHubAdopt(TOOL_ID, SESSION_KEY, { local: true, crmKey: "sales_crm_session", idleKey: IDLE_KEY, active: activeNow });   // the home page's sign-in, taken as this tool's own (ui/hub.js)
  try {
    const raw = store(SESSION_KEY);
    const s = raw ? JSON.parse(raw) : null;
    if (s && s.token && new Date(s.expires_at).getTime() > Date.now()) S.session = s;
  } catch (e) { /* ignore */ }
  // An iPad or phone left unused past the idle lock asks again, even if the page was closed in between.
  if (S.session && idleExpired()) {
    S.session = null; store(SESSION_KEY, null); store(IDLE_KEY, null); store(CLIENT_KEY, null); S.client = false;
  }
  if (S.session) crmClients.restore(); else crmClients.drop();   // the CRM's session, for Find client (crmclients.js)
  if (S.session) start(); else render();
})();

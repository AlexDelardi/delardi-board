/* ===========================================================================
   Delardi Stock — every piece, its state and its history (spec 2026-11-16)
   There is deliberately NO database key in this file. Every read and every
   write goes through the stock-api edge function (inventory/src/api/README.md),
   which needs the shared session from the home page's sign-in, and only for
   someone who has been given the view-stock right. Until there is a session
   the page holds nothing.

   Globals other modules build on: S, api(), tr() with RU, el(), toast(),
   go(), ROUTES, fmtDate(), fmtUZS(), fmtMoney(),
   STATE_WORDS, stateTag(), openPiece(). Patterns copied from registry/src/app.js
   (no tool imports another's code).
   ========================================================================= */
const API = "https://hugduzqwyqwryicfzipu.supabase.co/functions/v1/stock-api";
const SESSION_KEY = "stock_session";      // sessionStorage: gone when the tab closes
const ACTIVE_KEY = "stock_last_active";   // sessionStorage: last touch, for the idle lock
const LANG_KEY = "delardi_lang";          // shared with the landing page
const TRAIN_KEY = "stock_training";       // sessionStorage: "1" while Training mode is on
const IDLE_MIN = 15;                      // touch devices only, as the till

/* ---------------------------------------------------------------- language
   English is written in the code; Russian comes from this table, keyed by the
   English. Anything missing from the table simply shows in English. Each source
   file adds its own words (Object.assign(RU, …) at its top); here are the shell's and those of several screens. */
const RU = {
  // shell
  "Locked.": "Заблокировано.",
  "Pieces": "Изделия",
  "Review": "Проверка",
  // server messages (inventory/src/api/README.md)
  "This account does not have access to Stock.": "У этой учётной записи нет доступа к складу.",
  "Your account cannot look up stock.": "Ваша учётная запись не может просматривать склад.",
  "Your account cannot change stock.": "Ваша учётная запись не может менять склад.",
  "That session is not valid. Enter your passcode again.": "Сеанс недействителен. Введите код доступа ещё раз.",
  "Your session has expired. Enter your passcode again.": "Сеанс истёк. Введите код доступа ещё раз.",
  "No piece with that reference.": "Изделия с таким номером нет.",
  "No client with that reference.": "Клиента с таким номером нет.",
  "Something went wrong on the server.": "Ошибка на сервере.",
  "No connection. Check the Wi-Fi and try again.": "Нет связи. Проверьте Wi-Fi и попробуйте ещё раз.",
  "The server did not answer. Try again.": "Сервер не ответил. Попробуйте ещё раз.",
  "Request failed ({n})": "Ошибка запроса ({n})",
  // money
  "so'm": "сум",
  // dialogs
  "Cancel": "Отмена",
  "Close": "Закрыть",
  // training mode
  "TRAINING": "ОБУЧЕНИЕ",
  "made-up pieces in two made-up stores: nothing here touches real stock": "вымышленные изделия в двух вымышленных магазинах: реальный склад не затрагивается",
  "Reset training data": "Сбросить учебные данные",
  "Reset the training data?": "Сбросить учебные данные?",
  "Every training piece goes back to how it started. Real stock is not touched.": "Все учебные изделия вернутся в исходное состояние. Реальный склад не затрагивается.",
  "Reset": "Сбросить",
  "Training data is reset.": "Учебные данные сброшены.",
  // review placeholder (used only if review.js is not built in)
  "Open review items come here.": "Здесь будут открытые вопросы на проверку.",
  // on more than one screen: a word that only one screen shows stands in that screen's own file
  "Loading…": "Загружаем…",
  "Search": "Поиск",
  "State": "Статус",
  "Brand": "Бренд",
  "All brands": "Все бренды",
  "Category": "Категория",
  "Serial": "Серийный №",
  "Size": "Размер",
  "Price": "Цена",
  "Try again": "Повторить",
  "Store": "Магазин",
  "Piece": "Изделие",
  "Reference": "Артикул",
  "Barcode": "Штрихкод",
  "Collection": "Коллекция",
  "Metal": "Металл",
  "Stones": "Камни",
  "Note": "Заметка",
  "Damaged": "Повреждено",
  "Optional": "необязательно",
  "Colibri": "Colibri",
  "Arrived": "Поступило",
  "No serial yet": "Серийного номера пока нет",
  "Remove": "Удалить",
  "File: {f}": "Файл: {f}",
  "Supplier": "Поставщик",
  "Contract": "Договор",
  "Supplier invoice": "Инвойс поставщика",
  "Invoice date": "Дата инвойса",
  "Arrival date": "Дата прихода",
  "Currency": "Валюта",
  "Customs declaration": "Таможенная декларация",
  "HS code": "Код ТН ВЭД",
  "ИКПУ": "ИКПУ",
  "Sold": "Продано",
  "Marketing": "Маркетинг",
  "Design": "Модель",
  "Import": "Импорт",
  // the day of a date in words
  "Sunday": "Воскресенье", "Monday": "Понедельник", "Tuesday": "Вторник", "Wednesday": "Среда", "Thursday": "Четверг", "Friday": "Пятница", "Saturday": "Суббота",
};
// Counted nouns: English one/many; Russian one/few/many.
const PL = {
  piece: { en: ["piece", "pieces"], ru: ["изделие", "изделия", "изделий"] },
  row: { en: ["row", "rows"], ru: ["строку", "строки", "строк"] },          // as the thing loaded: «Загрузить 21 строку?»
};
function initialLang() {
  try {
    const v = localStorage.getItem(LANG_KEY);
    if (v === "en" || v === "ru") return v;
  } catch (e) { /* storage blocked */ }
  return /^ru\b/i.test(navigator.language || "") ? "ru" : "en";
}
let LANG = initialLang();
function tr(s, vars) {
  let out = (LANG === "ru" && Object.prototype.hasOwnProperty.call(RU, s)) ? RU[s] : s;
  // A value that is missing prints as the dash the page uses for empty cells, never as the word "null".
  if (vars) out = out.replace(/\{(\w+)\}/g, (m, k) => (k in vars ? (vars[k] === null || vars[k] === undefined ? "—" : String(vars[k])) : m));
  return out;
}
function pl(n, key) {
  const f = PL[key][LANG];
  if (LANG === "ru") {
    const a = Math.abs(n) % 10, b = Math.abs(n) % 100;
    const i = a === 1 && b !== 11 ? 0 : a >= 2 && a <= 4 && (b < 12 || b > 14) ? 1 : 2;
    return n + " " + f[i];
  }
  return n + " " + (n === 1 ? f[0] : f[1]);
}
function setLang(l) {
  LANG = l;
  try { localStorage.setItem(LANG_KEY, l); } catch (e) { /* ignore */ }
  document.documentElement.lang = l;
  renderAll();
  if (S.locked) renderGate();
}

/* ------------------------------------------------------------------ states
   The seven piece states and their words (G18). Training has five: the four a person
   sets, and "in transfer" between two stores. */
const STATE_ORDER = ["in_stock", "reserved", "booked_out", "in_transit", "damaged", "not_received", "sold"];
const TRAIN_STATE_ORDER = ["in_stock", "reserved", "booked_out", "damaged", "in_transfer"];
const stateOrder = () => (S.training ? TRAIN_STATE_ORDER : STATE_ORDER);
const STATE_WORDS = {
  in_stock: { en: "In stock", ru: "В наличии" },
  reserved: { en: "Reserved", ru: "В резерве" },
  booked_out: { en: "Marketing", ru: "Маркетинг" },
  in_transit: { en: "In transit", ru: "В пути" },
  damaged: { en: "Damaged", ru: "Повреждено" },
  not_received: { en: "Not received", ru: "Не получено" },
  sold: { en: "Sold", ru: "Продано" },
  in_transfer: { en: "In transfer", ru: "В перемещении" },
};
// A state is a word, never a box (guideline v4, "Stock state"): In stock and the other plain ones in slate, the two exceptions
// with an icon before the word (a lock, a truck), and what cannot be sold in the alert colour.
const STATE_ICON = {
  reserved: '<svg viewBox="0 0 20 20" aria-hidden="true"><path d="M4 9h12v8H4zM7 9V6.5a3 3 0 0 1 6 0V9"/></svg>',
  in_transit: '<svg viewBox="0 0 20 20" aria-hidden="true"><path d="M2 5h10v9H2zM12 8h3.5L18 11v3h-6"/><circle cx="5.5" cy="15" r="1.6"/><circle cx="14.5" cy="15" r="1.6"/></svg>',
};
const STATE_BAD = ["damaged", "not_received"];
function stateWord(state) {
  const w = STATE_WORDS[state];
  return w ? w[LANG === "ru" ? "ru" : "en"] : String(state || "—");
}
function stateTag(state) {
  const icon = STATE_ICON[state];
  return el("span", { class: "state" + (icon ? " held" : STATE_BAD.includes(state) ? " bad" : ""), "data-state": state },
    icon ? el("span", { class: "state-ic", html: icon }) : null, el("span", { text: stateWord(state) }));
}

/* -------------------------------------------------------------------- state
   Filters live here and nowhere else (not in the URL, not in storage). */
const S = {
  token: null, name: null, expires_at: null, rights: { view: false, manage: false, edit: false, crm: false, cost: false },
  locked: true,
  editor: false,                     // Editor mode on the piece page (editor.js): off at every load, never stored
  training: false,                   // Training mode: made-up pieces through the train_* actions, nothing real
  facets: null,                      // { brands, categories } (+ stores in training)
  filters: { q: "", state: "", brand: "", category: "", store: "", price_min: null, price_max: null },
  page: 1,
  list: null, listBusy: false, listError: null,
  listTry: null,                     // the list is asked for again after a failure (list.js): "Loading…" stands in place of the rows
  priceTimers: {},                   // pending price-input debounces, cleared by lockDown
  pc: null,                          // the piece on its page (piece.js)
  pieceFrom: null,                   // where the piece on its page was opened from: { id, hash, y } (showPiece), for Back
  routeName: null,                   // the screen drawn last (renderAll)
  rv: null,                          // the review queue (review.js): { items, ans, errs, err }
  reviewCount: null,                 // open reviews, for the tab label
  df: null,                          // Colibri differences (diffs.js)
  diffCount: null,                   // open differences, for the tab label
};

/* ----------------------------------------------------------------- helpers */
function $(sel, root) { return (root || document).querySelector(sel); }
// el(tag, attrs, ...children): children may be strings, nodes or arrays of them.
function el(tag, attrs, ...kids) {
  const n = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (k === "class") { if (v) n.className = v; }
    else if (k === "text") n.textContent = v;
    else if (k === "value") n.value = v;
    else if (k === "html") n.innerHTML = v;        // fixed markup from this file only, never data
    else if (k.startsWith("on") && typeof v === "function") n.addEventListener(k.slice(2).toLowerCase(), v);
    else if (v !== null && v !== undefined && v !== false) n.setAttribute(k, v === true ? "" : v);
  }
  const add = (kid) => {
    if (kid === null || kid === undefined || kid === false) return;
    if (Array.isArray(kid)) { kid.forEach(add); return; }
    n.appendChild(typeof kid === "string" || typeof kid === "number" ? document.createTextNode(String(kid)) : kid);
  };
  kids.forEach(add);
  return n;
}
function blank(v) { return v === null || v === undefined || String(v).trim() === ""; }
// Whole so'm, grouped by thousands with a space that does not break, a true minus. (What is typed has plain spaces: figureText.)
function fmtUZS(n) {
  if (n === null || n === undefined || n === "" || isNaN(Number(n))) return "—";
  const x = Math.round(Number(n));
  return (x < 0 ? "\u2212" : "") + String(Math.abs(x)).replace(/\B(?=(\d{3})+(?!\d))/g, "\u00a0");
}
// "31 500 000 so'm" / "31 500 000 сум"
function fmtMoney(n) {
  const s = fmtUZS(n);
  return s === "—" ? s : s + "\u00a0" + tr("so'm");
}
// Typed text → whole so'm. Grouping by spaces, dots or commas is fine; a trailing
// decimal part is dropped; a minus sign or letters make it invalid.
// → { value: number | null (empty), invalid: boolean }
function readAmount(s) {
  const t = String(s === null || s === undefined ? "" : s).trim();
  if (!t) return { value: null, invalid: false };
  if (/[-−–]/.test(t) || /[^\d\s.,  ]/.test(t)) return { value: null, invalid: true };
  const d = t.replace(/[.,]\d{1,2}$/, "").replace(/\D/g, "").replace(/^0+(?=\d)/, "");
  if (!d || d.length > 15) return { value: null, invalid: true };
  return { value: Number(d), invalid: false };
}
// A box for a sum: its thousands stand apart, on file and while it is typed, and the cursor stays behind the digit it was
// behind. Only a text of digits and spaces is touched; anything else stays as typed, so what is read from it is the same as
// without the spaces. put(text): what the box holds now, after every change.
const figureText = (t) => (/^[\d\s]*$/.test(t) ? t.replace(/\s/g, "").replace(/\B(?=(\d{3})+(?!\d))/g, " ") : t);
const figureBare = (t) => (/^[\d\s]*$/.test(t) ? t.replace(/\s/g, "") : t);
function figureBox(attrs, value, put) {
  let was = figureText(value);
  const n = el("input", Object.assign({ type: "text", inputmode: "numeric", autocomplete: "off", value: was }, attrs));
  const typed = (how) => { figureSpaces(n, was, how); was = n.value; put(was); };
  n.addEventListener("input", (e) => { if (e.isComposing) put(n.value); else typed(e.inputType); });
  n.addEventListener("compositionend", () => typed());
  return n;
}
function figureSpaces(n, was, how) {
  const text = n.value;
  if (!/^[\d\s]*$/.test(text)) return;
  let d = figureBare(text), at = figureBare(text.slice(0, n.selectionStart)).length;
  // only a space was deleted: the digit beyond it goes, or the key would do nothing
  if (text.length < was.length && d === figureBare(was)) {
    if (how === "deleteContentBackward" && at) { d = d.slice(0, at - 1) + d.slice(at); at--; }
    if (how === "deleteContentForward") d = d.slice(0, at) + d.slice(at + 1);
  }
  const out = figureText(d);
  if (out === text) return;
  n.value = out;
  if (document.activeElement !== n) return;        // Safari would bring the focus along with the cursor
  let k = 0;
  for (let left = at; left > 0; k++) if (out[k] !== " ") left--;
  n.setSelectionRange(k, k);
}
function markInvalid(input, bad) {
  if (!input) return;
  if (bad) input.setAttribute("aria-invalid", "true"); else input.removeAttribute("aria-invalid");
}
// Dates on screens: "16 Nov 2026" / "16 ноя 2026", always the boutique's day (Tashkent).
// Month names come from fixed lists, not from Intl, whose Russian short months carry a dot.
const MONTHS = {
  en: ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"],
  ru: ["янв", "фев", "мар", "апр", "мая", "июн", "июл", "авг", "сен", "окт", "ноя", "дек"],
};
const TZ = "Asia/Tashkent";
function tashkentDay(iso) {
  const d = new Date(iso);
  if (isNaN(d.getTime())) return null;
  const parts = {};
  for (const p of new Intl.DateTimeFormat("en-GB", { timeZone: TZ, year: "numeric", month: "numeric", day: "numeric" }).formatToParts(d)) parts[p.type] = p.value;
  return { y: Number(parts.year), m: Number(parts.month), d: Number(parts.day) };
}
function fmtDate(iso) {
  if (blank(iso)) return "—";
  const t = tashkentDay(iso);
  if (!t) return "—";
  return t.d + " " + MONTHS[LANG === "ru" ? "ru" : "en"][t.m - 1] + " " + t.y;
}
// "Friday, 20 Nov 2026" for what a date box holds ("2026-11-20"); nothing for an empty or half-typed one
const DAY_NAMES = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
function dayWords(s) {
  const d = /^[1-9]\d{3}-\d{2}-\d{2}$/.test(s) ? new Date(s + "T00:00:00Z") : null;
  return d && !isNaN(d.getTime()) ? tr(DAY_NAMES[d.getUTCDay()]) + ", " + fmtDate(s) : "";
}
function fmtDateNum(iso) {
  const t = blank(iso) ? null : tashkentDay(iso);
  if (!t) return "—";
  return String(t.d).padStart(2, "0") + "." + String(t.m).padStart(2, "0") + "." + t.y;
}
// "14:05" in Tashkent time, so it agrees with fmtDate around midnight
function fmtTime(iso) {
  const d = new Date(iso);
  if (isNaN(d.getTime())) return "—";
  return d.toLocaleTimeString("en-GB", { timeZone: TZ, hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
}
// A notice goes by itself after 3 seconds. An error stays until it is closed (its button), until the next error takes its
// place, or until the page is locked. A notice that comes while an error waits to be read stands over it (#toast-over).
const TOAST_MS = 3000;
const errorUp = () => $("#toast").matches(".err.show");
function toast(msg, isErr) {
  const t = $("#toast");
  if (!isErr && errorUp()) { toastOver(msg); return; }
  hideOver();
  t.replaceChildren(el("span", { class: "toast-text", text: msg }), ...(isErr ? [toastClose()] : []));
  t.classList.toggle("err", !!isErr);
  t.classList.add("show");
  clearTimeout(toast._t);
  if (!isErr) toast._t = setTimeout(hideToast, TOAST_MS);
}
function toastOver(msg) {
  const o = $("#toast-over"), r = $("#toast").getBoundingClientRect();
  o.textContent = msg;
  o.style.bottom = Math.round(window.innerHeight - r.top + 8) + "px";
  o.style.setProperty("--under", Math.round(r.bottom + 8) + "px");      // a phone with a question open has both at the top (css/base.css)
  o.classList.add("show");
  clearTimeout(toastOver._t);
  toastOver._t = setTimeout(hideOver, TOAST_MS);
}
function hideOver() { clearTimeout(toastOver._t); $("#toast-over").classList.remove("show"); }
function toastClose() {
  let from = null;                                 // what had the focus before the button: it gets it back
  return el("button", { type: "button", class: "toast-x", "aria-label": tr("Close"), onfocus: (e) => { from = e.relatedTarget; },
    onclick: (e) => { const held = document.activeElement === e.currentTarget; hideToast(); if (held) kitLayerRefocus(from, from && from.id); } },
    el("span", { "aria-hidden": "true", html: '<svg viewBox="0 0 20 20" width="20" height="20"><path d="m5 5 10 10M15 5 5 15"/></svg>' }));
}
function hideToast() {
  const t = $("#toast"), x = $(".toast-x", t);
  clearTimeout(toast._t);
  t.classList.remove("show");
  if (x) x.remove();                               // faded out, not taken out of the page: nothing in it may take the focus
}
// The error panel (guideline v4): what failed, what is known about it, and a way on. more: its id, and the button's (retryId).
function errorPanel(title, text, retry, more) {
  const m = more || {};
  return el("div", { class: "err-panel", role: "alert", id: m.id },
    el("p", { class: "err-h", text: title }), blank(text) ? null : el("p", { class: "err-t", text }),
    retry ? el("button", { type: "button", class: "btn", id: m.retryId, onclick: () => retry(), text: tr("Try again") }) : null);
}
// Try again makes way for "Loading…" while it asks. tryHeld: the keyboard was on it; tryBack: it failed again, so the keyboard
// goes back to it, unless the person has moved on.
const tryHeld = (host) => { const a = document.activeElement; return !!a && !!host && host.contains(a) && !!a.closest(".err-panel"); };
function tryBack(host) { const b = host && host.querySelector(".err-panel .btn"); if (b && document.activeElement === document.body) b.focus({ preventScroll: true }); }
function sstore(key, val) {
  try {
    if (val === undefined) return sessionStorage.getItem(key);
    if (val === null) sessionStorage.removeItem(key); else sessionStorage.setItem(key, String(val));
  } catch (e) { /* storage blocked: the session lives in memory only */ }
  return null;
}
const touchDevice = () => window.matchMedia("(pointer: coarse)").matches;

/* --------------------------------------------------------------------- api */
// 20 s, or a call's own `base` (photo_add: 60 s); window.__API_TIMEOUT_MS is a test-only override that can only shorten it.
function apiLimit(base = 20000) {
  const ms = Number(window.__API_TIMEOUT_MS);
  return ms > 0 && ms < base ? ms : base;
}

// The calls that change nothing (so do an import's check and a look at its waiting rows). After any other the number of pieces "in all" is not known until the whole list is seen again.
const API_READS = /^(train_)?(ping|facets|facet|list|piece|reviews|designs|design_decide|diffs|export|origin|cost|photos|edit_options)$/;
// opts.limit: a longer (or shorter) time limit in ms for this call.
async function api(action, body, opts) {
  const payload = Object.assign({ action }, body || {});
  if (S.token) payload.token = S.token;
  // A request that hangs is cut after 20 s, or opts.limit (window.__API_TIMEOUT_MS: test-only override),
  // so a busy form can always be released.
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), apiLimit(opts && opts.limit > 0 ? opts.limit : undefined));
  let res, data = {};
  try {
    res = await fetch(API, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload), signal: ctl.signal });
    // the timer stays on while the body is read
    try { data = await res.json(); } catch (e) { if (ctl.signal.aborted) throw e; /* empty body */ }
  } catch (e) {
    const err = new Error(ctl.signal.aborted ? tr("The server did not answer. Try again.") : tr("No connection. Check the Wi-Fi and try again."));
    err.status = 0; err.slow = ctl.signal.aborted;
    throw err;
  } finally {
    clearTimeout(timer);
    if (!API_READS.test(action) && payload.apply !== false && !payload.check_only) stockMoved();     // list.js; also after an error: nobody knows then
  }
  if (!res.ok) {
    // A lost session locks the page; the page hands over to the home page's sign-in and the filters on screen are gone with it.
    if (res.status === 401) lockDown();
    const err = new Error(data.error ? tr(data.error) : tr("Request failed ({n})", { n: res.status }));
    err.status = res.status;
    err.raw = data.error || "";            // the server's sentence as sent, before any translation
    throw err;
  }
  return data;
}

// The action for the mode the page is in: in Training every read and change goes to its train_* twin.
function act(name) { return S.training ? "train_" + name : name; }

/* ------------------------------------------------------------------ routes
   #/pieces (default)  #/review  #/import (manage right)  #/piece/<id> (piece.js; also in Training)
   Each name maps to a function (main, arg) that fills <main>. */
const ROUTES = {
  pieces: (main) => renderList(main),                                      // list.js
  import: (main) => (S.rights.manage ? (importLoadWaiting(), renderImport(main)) : renderList(main)),            // import.js: manage right only
  review: (main) => (typeof renderReview === "function" ? renderReview(main) : renderReviewPlaceholder(main)),   // review.js (Task 5)
  colibri: (main) => (S.rights.manage ? renderDiffs(main) : renderList(main)),                                    // diffs.js: manage right only
  piece: (main, id) => renderPiecePage(main, id),                                                                 // piece.js: the piece page
};
function route() {
  const m = /^#\/([a-z]+)(?:\/([^/?#]+))?/.exec(location.hash || "");
  // Training has the pieces screen and the piece page only; a piece page names its piece
  if (!m || !ROUTES[m[1]] || (S.training && m[1] !== "piece") || (m[1] === "piece" && !m[2])) return { name: "pieces", arg: null };
  let arg = null;
  if (m[2]) { try { arg = decodeURIComponent(m[2]); } catch (e) { arg = m[2]; } }
  if (m[1] === "piece") arg = arg.toLowerCase();            // an upper-case UUID is the same piece (openers carry lower case)
  return { name: m[1], arg };
}
function go(r) {
  const h = r.startsWith("#") ? r : "#" + (r.startsWith("/") ? r : "/" + r);
  if (location.hash === h) renderAll(); else location.hash = h;
}
// The piece page comes up at the top with its heading focused (piece.js); going back from it to the screen it was opened
// from puts that screen's scroll back and the focus on what opened it (the row, the serial). The browser does not
// restore the scroll itself: the page is drawn anew on every move. This holds for every route: the list, Review and
// Colibri also start at the top after the browser's Back between them.
if ("scrollRestoration" in history) history.scrollRestoration = "manual";
// A typed address or a bookmark while Editor mode holds typing: the piece's address is put back and the question asked;
// Leave goes on to the address, Stay keeps the piece and the typing. (Every other way out asks before it moves.)
let typedTo = null;
function leavingTyped() {
  const pc = S.pc;
  if (!pc || !editorDirty()) return false;
  const r = route();
  if (r.name === "piece" && r.arg === pc.id) return false;
  const first = typedTo === null;
  typedTo = location.hash;
  history.replaceState(pc.state || null, "", "#/piece/" + encodeURIComponent(pc.id));
  if (!first) return true;                                     // the question is already open: it decides for the latest address
  kitUnsavedAsk(LANG).then((ok) => {
    const to = typedTo;
    typedTo = null;
    if (!ok || S.locked || S.pc !== pc) return;
    dropTyping();
    history.replaceState(null, "", to);
    afterMove();
  });
  return true;
}
window.addEventListener("hashchange", () => {
  if (S.locked || leavingTyped()) return;
  afterMove();
});
// What is open over the screen that is left (a panel, a checklist, the totals, a question) goes with it, without asking.
function afterMove() {
  const was = S.routeName;
  closePanels();
  renderAll();
  if (S.routeName === "piece") { if (was !== "piece" || (S.pc && S.pc.focusHead)) window.scrollTo(0, 0); }   // a piece just opened
  else if (was === "piece") backFromPiece();
}
function backFromPiece() {
  const f = S.pieceFrom;
  if (!f || location.hash !== f.hash) { window.scrollTo(0, 0); return; }
  const n = pieceOpener(f.id);
  if (n) n.focus({ preventScroll: true });
  window.scrollTo(0, f.y);
}
// What opens a piece carries data-piece="<id>" (the list's rows, the Review and Colibri rows, the import preview's serial).
const pieceOpener = (id) => document.querySelector('#main [data-piece="' + (window.CSS && CSS.escape ? CSS.escape(id) : id) + '"]');

function renderReviewPlaceholder(main) {
  main.append(el("section", { class: "screen", id: "screen-review" },
    el("div", { class: "screen-head" }, el("h1", { class: "title", text: tr("Review") })),
    el("p", { class: "notice", text: tr("Open review items come here.") })));
}

/* ------------------------------------------------------------- the piece
   openPiece(id) goes to the piece's page, #/piece/<id> (piece.js), and writes where it was opened from (the address, the
   scroll) into that page's own history entry ({ pcFrom: { hash, y } }), so the page's Back comes back to it as it was,
   also when the browser's Back and Forward have moved between several pieces. */
async function openPiece(id) {
  if (blank(id) || S.locked) return;
  if (editorDirty() && !(await kitUnsavedAsk(LANG))) return;   // another piece drops what was typed in this one
  if (S.locked) return;
  dropTyping();
  const h = "#/piece/" + encodeURIComponent(id);
  if (location.hash === h) { if (typeof showPiece === "function") showPiece(id); return; }   // the piece on screen: asked again
  const from = { hash: location.hash, y: window.scrollY };
  location.hash = h;
  try { history.replaceState({ pcFrom: from }, "", h); } catch (e) { /* no state: Back goes to the list */ }
}

/* ------------------------------------------------------- unsaved typing
   Editor mode with something typed and not submitted (editor.js editorDirty): ui/unsaved.js asks before every way
   out (the page's Back, the browser's Back, a tab, the logo, the menu). On Leave the piece goes with it. */
function dropTyping() {
  if (editorDirty()) closePiece();
}
// A tab: straight on with nothing typed, else after the question.
function tabGo(e) {
  if (!editorDirty() || e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
  e.preventDefault();
  const href = e.currentTarget.getAttribute("href");
  kitUnsavedAsk(LANG).then((ok) => { if (ok) { dropTyping(); location.hash = href; } });
}

/* ------------------------------------------------------------------ header */
// The kit's top bar and menu (ui/shell.js kitHeader); the tabs sit under it, and the menu repeats them as this tool's
// sections. What stays pinned is the kit's rule (.kit-top in ui/kit.css, kitPin in ui/shell.js). Only the header
// is redrawn, so the list and its filters stay.
const PHONE_MQ = window.matchMedia("(max-width: 599px)");
const isPhone = () => PHONE_MQ.matches;
const TOOL_ID = "inventory";
const toolName = (full) => kitToolName(TOOL_ID, LANG, full);
function redrawHeader() {
  const h = document.querySelector("#app > .top");
  if (!h || S.locked) return;
  for (const n of document.querySelectorAll("#app > #train-bar, #app > #train-band")) n.remove();   // on a phone they may sit after the header
  keepToggle(() => h.replaceWith(...renderHeader()));
}
PHONE_MQ.addEventListener("change", () => redrawHeader());
// The Training switch is built again with the header: when it had the focus, the new one gets it.
function keepToggle(draw) {
  const had = !!document.activeElement && document.activeElement.id === "train-toggle";
  draw();
  const b = had && $("#train-toggle");
  if (b) b.focus({ preventScroll: true });
}
// A tab's word and its count, "Review 5": the number stands 6 px after the word (css/base.css) and is left out at 0.
const tabText = (label, n) => [label, n > 0 ? " " : null, n > 0 ? el("span", { class: "n", text: String(n) }) : null];
function setTabCount(name, label, n) {
  const t = $("#tab-" + name);
  if (t) t.replaceChildren(...tabText(tr(label), n).filter(Boolean));
}
function renderHeader() {
  const r = route().name, phone = isPhone(), closed = startPage();   // nothing of the tool beside a start that failed: no tabs, no Training
  const tabs = closed ? [] : [["pieces", "Pieces", 0, true], ["review", "Review", S.reviewCount, !S.training],
    ["colibri", "Colibri", S.diffCount, S.rights.manage && !S.training], ["import", "Import", 0, S.rights.manage && !S.training]]
    .filter((t) => t[3]).map(([name, label, n]) => ({ name, href: "#/" + name, label: tr(label), count: n, current: r === name }));
  // Training: a band under the tabs. On a phone the switch has a row of its own under the tabs: off, it scrolls away with
  // the page; on, it is pinned with the tabs, so that what stays on screen says it is training. The tabs are one row then
  // (only Pieces is left), so the two take at most 90 px. The band comes after it and scrolls away.
  const band = S.training && !closed ? el("div", { class: "band training-band", id: "train-band", role: "note" },
    el("span", { class: "lbl", text: tr("TRAINING") }),
    el("span", { class: "tb-text", text: tr("made-up pieces in two made-up stores: nothing here touches real stock") }),
    S.rights.manage ? el("button", { type: "button", class: "btn", id: "train-reset", onclick: resetTraining, text: tr("Reset training data") }) : null) : null;
  // not tr(): "Training" is also a ticket source word
  const toggle = S.token && !closed ? el("button", { class: "btn train-toggle", type: "button", id: "train-toggle", "aria-pressed": S.training ? "true" : "false",
    onclick: () => setTraining(!S.training), text: LANG === "ru" ? "Обучение" : "Training" }) : null;
  const top = el("div", { class: "top kit-top" },
    kitHeader({ tool: TOOL_ID, lang: LANG, person: S.token ? S.name : null, sections: tabs.map(({ href, label, current }) => ({ href, label, current })),   // without the counts, which review.js and diffs.js keep up to date on the tabs only
      onLang: (l) => { if (LANG !== l) setLang(l); }, onLock: lockNow, beforeLeave: () => { dropTyping(); return true; } }),
    closed ? null : el("nav", { class: "kit-tabs", "aria-label": toolName(true) },
      tabs.map((t) => el("a", { class: "kit-tab", href: t.href, id: "tab-" + t.name, "aria-current": t.current ? "page" : null, onclick: tabGo }, tabText(t.label, t.count))),
      toggle && !phone ? el("span", { class: "kit-tabs-side" }, toggle) : null),
    phone ? null : band);
  if (!phone) return [top];
  const bar = toggle && el("div", { class: "train-bar", id: "train-bar" }, toggle);
  if (bar && S.training) { top.append(bar); return [top, band]; }
  return [top, bar, band].filter(Boolean);
}

/* ----------------------------------------------------------------- training
   The switch changes which actions the page calls (act()), nothing else. Anything on screen from the
   other mode is dropped first: filters, the list, the open piece, and any answer still on its way. */
let modeSeq = 0;
async function setTraining(on) {
  if (S.locked || S.training === on) return;
  if (editorDirty() && (!(await kitUnsavedAsk(LANG)) || S.locked || S.training === on)) return;   // the open piece goes with the switch
  const seq = ++modeSeq;
  if (typeof closePiece === "function") closePiece();
  closePanels();
  hideToast(); hideOver();                         // an error of the other mode
  clearTimeout(S.qTimer);
  for (const k of Object.keys(S.priceTimers)) clearTimeout(S.priceTimers[k]);
  S.priceTimers = {};
  S.training = on;
  sstore(TRAIN_KEY, on ? "1" : null);
  if (route().name !== "pieces" || (location.hash && !/^#\/pieces/.test(location.hash))) history.replaceState(null, "", "#/pieces");   // both modes start on the pieces
  S.filters = blankFilters();                      // listx.js: no filter, no sort, no checklist crosses the switch
  S.page = 1; S.list = null; S.listError = null; S.listBusy = false;
  if (typeof dropListAnswers === "function") dropListAnswers();
  S.facets = { brands: [], categories: [], stores: [] };
  keepToggle(renderAll);                           // the band and the empty list at once; the selects fill when the facets arrive
  try { await loadFacets(); } catch (e) { return; }   // 401: the gate is up
  if (seq !== modeSeq || S.locked) return;
  keepToggle(renderAll);
}
async function resetTraining() {
  if (!S.training || S.locked) return;
  const ok = await kitConfirm({ title: tr("Reset the training data?"),
    body: tr("Every training piece goes back to how it started. Real stock is not touched."), ok: tr("Reset"), cancel: tr("Cancel"), lang: LANG });
  if (!ok || !S.training || S.locked) return;
  try {
    await api("train_reset");
    if (S.locked || !S.training) return;
    if (typeof closePiece === "function") closePiece();
    if (route().name === "piece") { history.replaceState(null, "", "#/pieces"); renderAll(); }   // the piece may be gone: the list
    toast(tr("Training data is reset."));
    if (typeof loadList === "function") loadList();
  } catch (e) { if (!S.locked) toast(e.message, true); }
}

// The lock, the Training switch and another screen (afterMove): everything open over the page goes, without asking. The menu,
// a confirm and every panel on kitLayer (More filters, a column's checklist) are the kit's to close; the totals (list.js)
// stand in a kitDialog of our own, which the kit leaves to us.
function closePanels() {
  kitMenuClose();
  closeTotals();
}

/* -------------------------------------------------------------------- gate */
function renderGate() {
  if (!S.locked || startPage()) return;
  if (kitHubGate(TOOL_ID)) return;                // signing in is the home page's job (ui/hub.js); the tool has no passcode of its own
  // Without the home page's hand-over (tests only) the page is still not usable while locked.
  const app = $("#app");
  app.setAttribute("aria-hidden", "true");
  app.inert = true;                                // Tab cannot reach the header
  if (document.activeElement && app.contains(document.activeElement)) document.activeElement.blur();
}
// Drop the token and hand over to the home page's sign-in.
function lockDown() {
  if (!S.facets) $("#app").innerHTML = "";         // never opened, or not opened yet (startPage): nothing behind the gate
  S.token = null;
  sstore(SESSION_KEY, null);
  sstore(ACTIVE_KEY, null);
  S.locked = true;
  S.startErr = null; S.startBusy = false;
  S.editor = false;                                // the next login starts with Editor mode off
  clearTimeout(S.qTimer);
  for (const k of Object.keys(S.priceTimers)) clearTimeout(S.priceTimers[k]);
  S.priceTimers = {};
  // Nothing from the session stays in memory (the page is on its way to the home page, so the filters go too).
  S.imp = null;                                    // import.js: no file, preview or pending Load crosses a lock
  { const h = $("#screen-import"); if (h) h.innerHTML = ""; }                    // nor stays on screen
  S.rv = null; S.sd = null; S.reviewCount = null;
  S.df = null; S.diffCount = null;
  { const h = $("#df-host"); if (h) h.innerHTML = ""; }
  for (const id of ["#rv-host", "#sd-host"]) { const h = $(id); if (h) h.innerHTML = ""; }
  if (typeof setReviewTab === "function") setReviewTab();      // review.js: no queue is left on screen
  S.list = null; S.listError = null; S.listBusy = false; S.facets = null;
  { const h = $("#screen-pieces"); if (h) h.innerHTML = ""; }                    // nor its prices
  // What is open over the page is closed and taken out of it before anything is redrawn; the piece page is emptied (its
  // address stays, for the way back after signing in). So no detail of a piece stays on screen, nor in an error left open.
  closePanels();
  if (typeof closePiece === "function") closePiece();          // piece.js
  hideToast(); hideOver(); $("#toast").textContent = $("#toast-over").textContent = "";
  renderGate();
}
// The person pressed Lock: the hand-over to the home page carries no place (the idle lock and a 401 keep it).
function lockNow() { kitHubNoPlace(); lockDown(); toast(tr("Locked.")); }

/* --------------------------------------------------------------- idle lock
   Touch devices only: an iPad left on the counter for 15 minutes is sent to
   the home page's sign-in; the page is left, so the filters on screen are not kept. */
let lastActive = Date.now(), lastSaved = 0;
function markActive() {
  lastActive = Date.now();
  if (!S.locked && lastActive - lastSaved > 20000) { lastSaved = lastActive; sstore(ACTIVE_KEY, lastActive); }
}
function activeNow() { lastActive = lastSaved = Date.now(); sstore(ACTIVE_KEY, lastActive); }
["pointerdown", "keydown", "touchstart", "wheel", "input"].forEach((ev) =>
  window.addEventListener(ev, markActive, { passive: true, capture: true }));
function idleCheck() {
  if (S.locked || !S.token || !touchDevice()) return;
  if (Date.now() - lastActive >= IDLE_MIN * 60000) lockDown();
}
setInterval(idleCheck, 30000);
document.addEventListener("visibilitychange", () => {
  if (document.visibilityState === "hidden") { if (!S.locked) sstore(ACTIVE_KEY, lastActive); return; }
  idleCheck();
});
window.addEventListener("pageshow", (e) => { if (e.persisted) idleCheck(); });

// Brands and categories for the filter selects (once per sign-in).
async function loadFacets() {
  const training = S.training;
  try {
    const f = await api(act("facets"));
    if (training !== S.training) return;           // the mode changed meanwhile: these are the other mode's
    S.facets = f;
  } catch (e) { if (e.status === 401) throw e; S.facets = { brands: [], categories: [], stores: [] }; toast(e.message, true); }
}

/* --------------------------------------------------------------- the start
   Who is signed in and their rights (`ping`), the filters' choices, then the screen the address names. Refused (401; 403: no
   right to Inventory): the home page takes over. Anything else (no line, an error of the service, no answer in 20 seconds,
   an answer that is not one) says nothing about the person: they stay signed in, and the page says why and offers Try
   again under the bar, with the menu and Lock in reach (startPage). */
const startPage = () => S.locked && (!!S.startErr || S.startBusy);
// The reason, in the language on screen: the service's own sentence, else what happened.
const startWords = (e) => (e.raw ? tr(e.raw) : e.status ? tr("Request failed ({n})", { n: e.status })
  : tr(e.slow ? "The server did not answer. Try again." : "No connection. Check the Wi-Fi and try again."));
let starting = false;
async function start() {
  if (starting) return;                            // Try again pressed twice asks once
  starting = true;
  const again = !!S.startErr, token = S.token, gone = () => S.token !== token || kitHubLeaving;   // locked, or on the way to the home page
  if (again) { S.startErr = null; S.startBusy = true; renderAll(); }          // at the very first the page is empty until it knows who is there
  try {
    const p = await api("ping");
    if (!p || !p.rights) throw { status: 0, slow: true };
    if (gone()) return;
    S.name = p.name; S.rights = p.rights; S.startBusy = false; S.locked = false; activeNow();
  } catch (e) {
    if (gone()) return;                            // a 401 too: api() has handed over
    if (e.status === 403) { lockDown(); return; }
    S.startErr = e; S.startBusy = false;
    renderAll();
    if (again && document.activeElement === document.body) $("#start-again").focus();
    return;
  } finally { starting = false; }
  try { await loadFacets(); } catch (e) { return; }   // 401: the gate is up
  if (gone()) return;
  loadReviews(); loadSame();
  loadDiffs();
  renderAll();
}
function renderStart(main) {
  main.append(el("section", { class: "screen", id: "screen-start" }, el("h1", { class: "title", text: toolName(true) }),
    S.startErr ? el("div", { class: "notice start-err", role: "alert", id: "start-err" }, el("p", { text: startWords(S.startErr) }),
      el("button", { type: "button", class: "btn", id: "start-again", onclick: start, text: tr("Try again") }))
      : el("p", { class: "loading", role: "status", "aria-busy": "true", text: tr("Loading…") })));
}

/* -------------------------------------------------------------------- init */
function renderAll() {
  const app = $("#app"), closed = startPage();
  document.documentElement.lang = LANG;
  document.title = "Delardi " + toolName(true);
  if (S.locked && !S.facets && !closed) return;    // nothing behind the gate before a passcode
  const r = route();
  app.innerHTML = "";
  // under an open panel or dialog the page stays shut as the kit left it: a redraw does not pull it from under what is typed there
  if ((!S.locked || closed) && !kitLayerOpen()) { app.setAttribute("aria-hidden", "false"); app.inert = false; }
  if (r.name !== "piece" && S.pc) closePiece();              // the piece page was left
  const main = el("main", { id: "main" });
  app.append(...renderHeader(), main);
  if (closed) { renderStart(main); return; }
  S.routeName = r.name;
  ROUTES[r.name](main, r.arg);
}
function restoreSession() {
  kitHubAdopt(TOOL_ID, SESSION_KEY, { idleKey: ACTIVE_KEY, active: activeNow });          // the home page's sign-in, taken as this tool's own (ui/hub.js)
  // The mode is the tab's, not the login's: it is read before anything that can send the page to the
  // gate (no saved session, an expired one, the idle lock), so signing in again comes back to the same mode.
  S.training = sstore(TRAIN_KEY) === "1";
  try {
    const s = JSON.parse(sstore(SESSION_KEY) || "null");
    if (!s || !s.token || new Date(s.expires_at).getTime() <= Date.now()) return false;
    const last = Number(sstore(ACTIVE_KEY) || 0);
    if (touchDevice() && last && Date.now() - last >= IDLE_MIN * 60000) { sstore(SESSION_KEY, null); return false; }
    S.token = s.token; S.name = s.name; S.expires_at = s.expires_at; S.rights = s.rights || S.rights;
    return true;
  } catch (e) { return false; }
}

(function boot() {
  kitBackHere();   // ui/back.js: opened from another tool's page? Read before anything changes the address or the history
  document.documentElement.lang = LANG;
  kitUnsaved(editorDirty);
  kitUnsavedBack({ lang: () => LANG, onLeave: dropTyping });
  // Start on the screen the address names (a return from the home page's sign-in brings the person back to it). Only an
  // address that names no screen at all falls back to the pieces list; a screen the person lacks the right for is
  // handled by route() / ROUTES as always, so this does not look at rights.
  { const m = /^#\/([a-z]+)/.exec(location.hash); if (location.hash && !(m && Object.prototype.hasOwnProperty.call(ROUTES, m[1]))) history.replaceState(null, "", "#/pieces"); }
  // a refresh starts afresh: the screen a piece was opened from is not kept (its filters are gone), so Back goes to the list
  if (history.state && history.state.pcFrom) history.replaceState(null, "", location.href);
  if (restoreSession()) { start(); return; }
  $("#app").innerHTML = "";                        // nothing behind the gate
  renderAll();
  renderGate();
})();

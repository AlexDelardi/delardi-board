/* ===========================================================================
   Delardi Sales — the till (POS, spec 2026-11-15)
   There is deliberately NO database key in this file. Every read and every
   write goes through the sales-api edge function, which needs the shared session
   from the home page's sign-in, and only for someone who has been given Sales
   rights. Until there is a session the page holds nothing.

   Globals other modules build on: S, api(), tr() with RU, el(), toast(),
   go(), ROUTES, modal(), fmtUZS(), lineNet(), saleTotal().
   ========================================================================= */
const API = "https://hugduzqwyqwryicfzipu.supabase.co/functions/v1/sales-api";
const LOGO_WORDMARK = "__WORDMARK__";
const LOGO_MONO = "__MONO_NAVY__";
const SESSION_KEY = "sales_session";      // sessionStorage: gone when the tab closes
const ACTIVE_KEY = "sales_last_active";   // sessionStorage: last touch, for the idle lock
const LANG_KEY = "delardi_lang";          // shared with the landing page
const IDLE_MIN = 15;                      // touch devices only (global constraints)
const PHOTO_BASE = API.replace("/functions/v1/sales-api", "/storage/v1/object/public/catalogue-photos/");
const MAX_DISCOUNT = 99.9999;             // ops_ticket_lines.discount_pct is numeric(6,4)
const MAX_LINES = 50;
const MAX_PAYMENTS = 10;

/* ---------------------------------------------------------------- language
   English is written in the code; Russian comes from this table, keyed by the
   English. Anything missing from the table simply shows in English. */
const RU = {
  // shell
  "Leave the till?": "Уйти из кассы?",
  "The sale on screen will be lost.": "Продажа на экране будет потеряна.",
  "Leave": "Уйти",
  "Stay": "Остаться",
  "Locked.": "Заблокировано.",
  "New sale": "Новая продажа",
  "Tickets": "Чеки",
  "Admin": "Управление",
  "The sale in progress is kept: {n}.": "Текущая продажа сохранена: {n}.",
  "TRAINING": "ОБУЧЕНИЕ",
  "practice mode: nothing posted here is a real sale": "продажи здесь не настоящие",
  // server messages
  "This account does not have access to Sales.": "У этой учётной записи нет доступа к продажам.",
  "That session is not valid. Enter your passcode again.": "Сеанс недействителен. Введите код доступа ещё раз.",
  "Your session has expired. Enter your passcode again.": "Сеанс истёк. Введите код доступа ещё раз.",
  "Your account cannot look up sales.": "Ваша учётная запись не может просматривать продажи.",
  "Your account cannot make sales.": "Ваша учётная запись не может проводить продажи.",
  "Your account cannot void sales.": "Ваша учётная запись не может аннулировать продажи.",
  "Your account cannot manage the till.": "Ваша учётная запись не может управлять кассой.",
  "Your account cannot attach clients — use Walk-in.": "Ваша учётная запись не может указывать клиента — выберите «Без карты клиента».",
  "the till was switched to live — reload": "Касса переключена в боевой режим — страница обновлена, проверьте продажу.",
  "the till was switched to training — reload": "Касса переключена в режим обучения — страница обновлена, проверьте продажу.",
  "Reload the page: it did not say which mode it shows.": "Обновите страницу: она не сообщила, в каком режиме работает.",
  "No sale with that reference.": "Продажи с таким номером нет.",
  "Add at least one piece.": "Добавьте хотя бы одно изделие.",
  "Something went wrong on the server.": "Ошибка на сервере.",
  "No connection. Check the Wi-Fi and try again.": "Нет связи. Проверьте Wi-Fi и попробуйте ещё раз.",
  "The server did not answer. Try again.": "Сервер не ответил. Попробуйте ещё раз.",
  "No answer came.": "Ответ не пришёл.",
  "Try again": "Повторить",
  "A sale was sent, and it is not known yet whether it was posted. Keep this page open and press Try again: the till then checks it.":
    "Продажа отправлена, но пока неизвестно, проведена ли она. Не закрывайте эту страницу и нажмите «Повторить»: касса это проверит.",
  "A sale that was not posted is kept in this tab. Keep this page open and press Try again.":
    "В этой вкладке сохранена непроведённая продажа. Не закрывайте эту страницу и нажмите «Повторить».",
  "Request failed ({n})": "Запрос не выполнен ({n})",
  // client slot (client.js)
  "Client": "Клиент",
  // dialogs
  "Cancel": "Отмена",
  "Close": "Закрыть",
};
// Counted nouns: English one/many; Russian one/few/many.
const PL = {
  piece: { en: ["piece", "pieces"], ru: ["изделие", "изделия", "изделий"] },
  line: { en: ["line", "lines"], ru: ["строка", "строки", "строк"] },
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
  if (vars) out = out.replace(/\{(\w+)\}/g, (m, k) => (k in vars ? String(vars[k]) : m));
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

/* ------------------------------------------------ the server's refusals in Russian
   sales-api and the database refuse in English, some with a serial, a number, a price or a name inside. serverText()
   gives the sentence for the screen: in English as sent, in Russian from RU above when the whole sentence is there, else
   by the patterns below with the value kept ({1}, {2}; a function when it needs a word or a grouped number). It is for
   the eye only: what decides Posted / Refused / Unknown is e.raw, the sentence as sent (outcome.js knownRefusal).
   qa/test.js reads every refusal from the service, the pos_* functions and crm_client_add and fails when one of them has
   no Russian here: add the Russian together with the refusal. */
Object.assign(RU, {
  "Enter your passcode again.": "Введите код доступа ещё раз.",
  "Your account cannot add clients. Choose a client on file, or Walk-in.": "Ваша учётная запись не может добавлять клиентов. Выберите клиента из базы или «Без карты клиента».",
  "A discount above 10% needs a reason. Write why on the sale.": "Для скидки больше 10% нужна причина. Напишите её в продаже.",
  "Only the administrator can post a discount above 40%. Suspend the sale, or lower the discount.":
    "Скидку больше 40% может провести только администратор. Отложите продажу или уменьшите скидку.",
  "The discount reason must be text.": "Причина скидки должна быть текстом.",
  "no lines": "Добавьте хотя бы одно изделие.",
  "no lines: a line has no piece": "В продаже есть строка без изделия. Уберите её и добавьте изделие снова.",
  "piece listed twice": "Одно изделие указано в продаже дважды.",
  "piece not found": "Изделие не найдено на Складе.",
  "choose a client or walk-in": "Выберите клиента или «Без карты клиента».",
  "choose a seller": "Выберите продавца.",
  "Choose a seller from the list.": "Выберите продавца из списка.",
  "No sales rep with that name.": "Продавца с таким именем нет.",
  "price must be positive": "Цена должна быть больше нуля.",
  "price must be positive whole so'm": "Цена должна быть больше нуля, в целых сумах.",
  "a line total does not match its price and discount": "Сумма строки не совпадает с её ценой и скидкой.",
  "Colibri receipt number is too long": "Номер чека Colibri слишком длинный.",
  "Colibri receipt number is needed": "Нужен номер чека Colibri.",
  "payment method must be cash, card or transfer": "Способ оплаты: наличные, карта или перевод.",
  "The new client's details are not readable. Fill in the form again.": "Данные нового клиента не удалось прочитать. Заполните форму ещё раз.",
  "That is not a phone number.": "Это не номер телефона.",
  "Keep the note under 500 characters.": "Заметка — не длиннее 500 символов.",
  "That date of birth is outside the plausible range.": "Такая дата рождения невозможна.",
  "Choose a current sales rep or the shared list.": "Выберите действующего продавца или общий список.",
  "Five sales are already suspended. Resume or cancel one of them first.": "Уже отложено пять продаж. Сначала продолжите или отмените одну из них.",
  "only sales from this tool can be voided": "Здесь можно аннулировать только продажи этой кассы.",
  "already void": "Чек уже аннулирован.",
  "give a reason": "Напишите причину аннулирования.",
  "Test sales are shown only while the till is in training.": "Тестовые продажи показываются, только пока касса в режиме обучения.",
  "No sale with that line.": "Продажи с такой строкой нет.",
  "Say which mode: training or live.": "Укажите режим: обучение или боевой.",
  "Say which numbers are the main ones: till or colibri.": "Укажите, какие номера основные: кассы или Colibri.",
  "Open the tools from the Delardi tools page.": "Откройте инструменты со страницы инструментов Delardi.",
  "That is not a valid client reference.": "Это не номер клиента.",
  "No record with that reference.": "Записи с таким номером нет.",
});
const BAD_REQUEST_RU = "Касса отправила неверные данные{1}. Сообщите администратору.";
// what a request holds, by the service's own name for it (only the ones a person knows by a word)
const SENT_WORDS = { price_uzs: "цена", discount_pct: "скидка", net_uzs: "сумма строки", amount: "сумма платежа", payments: "оплата", "a payment": "оплата",
  sale: "продажа", "a line": "строка продажи", walk_in: "клиент", new_client: "новый клиент", from: "дата", to: "дата", page: "страница списка", source: "источник",
  status: "статус", mode: "режим кассы", expect_mode: "режим кассы", "main number": "основная нумерация",
  piece: "изделие", "suspended sale": "отложенная продажа", "sale line": "строка продажи" };
const badRequest = (what) => BAD_REQUEST_RU.replace("{1}", Object.prototype.hasOwnProperty.call(SENT_WORDS, what) ? " (" + SENT_WORDS[what] + ")" : "");
const NEW_CLIENT_WORDS = { name: "Имя", phone: "Телефон", gender: "Пол", dob: "Дата рождения", owner: "Ответственный", "how met": "Как познакомились", note: "Заметка" };
const SERVER_RU = [
  // the pieces and their prices
  [/^piece (.+) is not in stock$/, "Изделия {1} нет в наличии."],
  [/^piece (.+) is in suspended sale (\d+)$/, "Изделие {1} уже в отложенной продаже №{2}."],
  [/^piece (.+) is twice in the sale$/, "Изделие {1} указано в продаже дважды."],
  [/^piece (.+) could not be marked sold$/, "Изделие {1} не удалось отметить проданным."],
  [/^Piece (.+) has no price in Inventory\. It cannot be sold until it has one\.$/, "У изделия {1} нет цены на Складе. Его нельзя продать, пока цены нет."],
  [/^The price of piece (.+) is (.+) so'm in Inventory\. Remove the piece and add it again\.$/, "Цена изделия {1} на Складе\u00a0— {2} сум. Уберите изделие и добавьте его снова."],
  [/^price of (.+) must be a whole positive number$/, "Цена изделия {1} должна быть больше нуля, в целых сумах."],
  [/^discount of (.+) must be between 0 and 99\.9999$/, "Скидка на изделие {1} должна быть от 0 до 99,9999%."],
  [/^discount must be 0 to 100/, "Скидка должна быть от 0 до 99,9999%, не больше четырёх знаков после запятой."],
  [/^The discount reason is too long: at most (\d+) characters\.$/, "Причина скидки — не длиннее {1} символов."],
  [/^A sale can hold at most (\d+) pieces\.$/, "В продаже может быть не больше {1} изделий."],
  // the seller, the client, the mode, the suspended sale, the ticket
  [/^(?:choose a seller: |seller )(.+) is not a current sales rep$/, (m) => "Выберите продавца: " + who(m[1]) + " сейчас не в списке продавцов."],
  [/^choose a client or walk-in: client (.+) not found$/, "Выберите клиента или «Без карты клиента»: клиент {1} не найден."],
  [/^suspended sale (\d+) no longer exists$/, "Отложенной продажи №{1} больше нет."],
  [/^suspended sale (\d+) belongs to the other mode$/, "Отложенная продажа №{1} относится к другому режиму кассы."],
  [/^suspended sale (\d+) not found$/, "Отложенная продажа №{1} не найдена."],
  [/^ticket (line )?\S+ not found$/, "Чек не найден."],
  [/^Colibri receipt (.+) is already on sale (.+)$/, "Чек Colibri {1} уже указан в продаже {2}."],
  [/^Colibri receipt (.+) is already in the register, loaded from Colibri$/, "Чек Colibri {1} уже есть в списке чеков: он загружен из Colibri."],
  // the payments
  [/^payments (-?\d+) do not match total (-?\d+)$/, (m) => "Сумма оплат " + fmtUZS(m[1]) + " не совпадает с итогом " + fmtUZS(m[2]) + "."],
  [/^A sale can take at most (\d+) payments\.$/, "В продаже может быть не больше {1} платежей."],
  [/^unknown payment method/, "Неизвестный способ оплаты. Выберите наличные, карту или перевод."],
  [/^card payments? needs? a card type$/, "Для оплаты картой выберите тип карты."],
  [/^(payment amount must be a positive whole sum|a payment must be a whole positive amount)$/, "Сумма платежа должна быть больше нуля, в целых сумах."],
  // the new client
  [/^Already on file: (.+)\. (?:Choose that client for this sale|Open that record), or say it is a different person\.$/, "Уже есть в базе: {1}. Выберите этого клиента для продажи или укажите, что это другой человек."],
  [/^The new client's (.+) is too long\.$/, (m) => "Новый клиент: «" + (NEW_CLIENT_WORDS[m[1]] || "Данные") + "» — слишком длинный текст."],
  [/^The new client's (.+) must be text\.$/, (m) => "Новый клиент: «" + (NEW_CLIENT_WORDS[m[1]] || "Данные") + "» — нужен текст."],
  // a request the service cannot read: the page is older than the service, or broken
  [/^That is not a valid (.+?)(?: reference)?\.$/, (m) => badRequest(m[1])],
  [/^(.+) must be (?:a number|an object|true or false|a list|text|a date as YYYY-MM-DD|one of .*|[a-z]+ or [a-z]+)\.?$/, (m) => badRequest(m[1])],
  [/^(?:Unknown action|Use POST\.|Body must be )/, () => badRequest("")],
];
function serverText(raw) {
  const s = String(raw === null || raw === undefined ? "" : raw);
  if (LANG !== "ru") return s;
  if (Object.prototype.hasOwnProperty.call(RU, s)) return RU[s];
  for (const [re, ru] of SERVER_RU) {
    const m = re.exec(s);
    if (m) return typeof ru === "function" ? ru(m) : ru.replace(/\{(\d)\}/g, (x, i) => m[Number(i)]);
  }
  return s;
}

/* -------------------------------------------------------------------- state */
function newSale() {
  // discount_reason: one text per sale, needed when a line is above 10% (wave 4.2a)
  // new_client: the "+ New client" form held with the sale until it is posted (wave 4.2b), or null
  // held_new: a resumed sale holds a new client this person cannot add ({ name } or { name: null }): the page does not
  // have the form and never sends it; the database keeps it with the suspended sale (wave 4.2b)
  return { draft_id: null, client_id: null, client_name: null, walk_in: false, new_client: null, held_new: null, seller: "", lines: [], payments: [], fiscal_ref: "", colibri_no: "", discount_reason: "" };
}
const S = {
  token: null, name: null, expires_at: null, rights: { view: false, post: false, void: false, manage: false, crm: false },
  mode: null, ref: null,             // ref: the `reference` answer (sellers, cash notice, address)
  locked: true,
  startErr: null, startBusy: false,  // the till could not open (startPage): why, or it is being asked again
  refusedWaiting: false,          // a refused sale waits behind the kept one (outcome.js takeRefused); boot says so
  sale: newSale(),
  lastPct: null,                     // the discount % last typed on any line
  lastPosted: null,                  // the `post` answer, for the receipt if the ticket cannot be read
  search: { q: "", pieces: null, open: false, busy: false },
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
// Whole so'm for the screen, as in the other tools: a true minus, and a space that does not break between the thousands.
// (The receipt's figures are the service's own text.)
function fmtUZS(n) {
  if (n === null || n === undefined || n === "" || isNaN(Number(n))) return "—";
  const x = Math.round(Number(n));
  return (x < 0 ? "\u2212" : "") + String(Math.abs(x)).replace(/\B(?=(\d{3})+(?!\d))/g, "\u00a0");
}
// Typed text → whole so'm. Grouping by spaces, no-break spaces, dots or commas is
// fine ("31 500 000", "31.500.000"); a trailing decimal part (".00", ",5") is
// dropped, since amounts are whole so'm; a minus sign makes it invalid.
// → { value: number | null (empty), invalid: boolean }
function readAmount(s) {
  const t = String(s === null || s === undefined ? "" : s).trim();
  if (!t) return { value: null, invalid: false };
  if (/[-−–]/.test(t)) return { value: null, invalid: true };
  const d = t.replace(/[.,]\d{1,2}$/, "").replace(/\D/g, "").replace(/^0+(?=\d)/, "");
  if (!d) return { value: null, invalid: true };
  return { value: Number(d.length > 14 ? d.slice(0, 14) : d), invalid: false };   // numeric(14,0)
}
// A field whose text was not accepted is marked (red border, aria-invalid).
function markInvalid(input, bad) {
  if (!input) return;
  if (bad) input.setAttribute("aria-invalid", "true"); else input.removeAttribute("aria-invalid");
}
// Dates on screens: "16 Nov 2026" / "16 ноя 2026" (the receipt's own date comes with its text, from the service).
// Always the boutique's day (Tashkent). Month names come from fixed lists, not from
// Intl, whose Russian short months carry a trailing dot.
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
  const t = tashkentDay(iso);
  if (!t) return "—";
  return t.d + " " + MONTHS[LANG === "ru" ? "ru" : "en"][t.m - 1] + " " + t.y;
}
// "14:05" in Tashkent time, so it agrees with fmtDate around midnight
function fmtTime(iso) {
  const d = new Date(iso);
  if (isNaN(d.getTime())) return "—";
  return d.toLocaleTimeString("en-GB", { timeZone: TZ, hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
}
// "15 Nov 2026, 14:05"
const fmtStamp = (iso) => fmtDate(iso) + ", " + fmtTime(iso);
// A notice goes by itself after 3 seconds. An error (isErr) stays until it is closed (its button), until another error
// takes its place, or until the page is locked: a notice that comes meanwhile stands over it (.toast-note, inside its box,
// so that it is wherever the error is) and does not take it away.
// about (optional): what was being done and to what. A notice about the same thing says that it has worked now, so it takes
// the place of its error ("It is not known whether…"); an error about anything else stays.
const TOAST_MS = 3000;
function toast(msg, isErr, about) {
  const t = $("#toast");
  if (!isErr && t.matches(".err.show") && !(about && about === toast._about)) {
    const old = $(".toast-note", t), note = el("div", { class: "toast-note", "aria-atomic": "false", text: msg });
    if (old) old.replaceWith(note); else t.append(note);
    clearTimeout(toast._t);
    toast._t = setTimeout(() => note.remove(), TOAST_MS);
    return;
  }
  toast._about = isErr && about ? about : null;
  t.replaceChildren(el("span", { class: "toast-text", text: msg }), ...(isErr ? [toastClose()] : []));
  t.classList.toggle("err", !!isErr);
  t.classList.add("show");
  clearTimeout(toast._t);
  if (!isErr) toast._t = setTimeout(hideToast, TOAST_MS);
}
function toastClose() {
  let from = null;                                 // what had the focus before the button: it gets it back
  return el("button", { type: "button", class: "toast-x", "aria-label": tr("Close"), onfocus: (e) => { from = e.relatedTarget; },
    onclick: (e) => { const held = document.activeElement === e.currentTarget, note = $("#toast .toast-note"); hideToast(); if (note) toast(note.textContent); if (held) kitLayerRefocus(from, from && from.id); } },
    el("span", { "aria-hidden": "true", html: '<svg viewBox="0 0 20 20" width="20" height="20"><path d="m5 5 10 10M15 5 5 15"/></svg>' }));
}
function hideToast() {
  const t = $("#toast"), x = $(".toast-x", t), note = $(".toast-note", t);
  clearTimeout(toast._t);
  t.classList.remove("show");
  if (note) note.remove();
  if (x) x.remove();                               // faded out, not taken out of the page: nothing in it may take the focus
}
/* The page of a screen (guideline v4): frames on white.
   screenBox(id, wide, ...kids) is the <section> of a screen: wide (true) takes the whole window, 24 px at each side;
   otherwise at most 1040 px. frame(title, opts, ...kids) is one frame in it: opts = { id, class, level (the heading's
   tag, h2), aside (what stands at the right of the heading) }; no title: no heading.
   errorPanel(title, text, extra) stands across the top of a screen: what failed, why, and what follows from it or the way
   on (extra: nodes under the text, or { id, class, kids }). It is an alert: say it once, when it appears. */
function screenBox(id, wide, ...kids) {
  return el("section", { class: "screen" + (wide ? " wide" : ""), id }, kids);
}
function frame(title, opts, ...kids) {
  const o = opts || {}, h = blank(title) ? null : el(o.level || "h2", { class: "h2", text: title });
  return el("section", { class: "frame" + (o.class ? " " + o.class : ""), id: o.id },
    h && o.aside ? el("div", { class: "phead" }, h, el("div", { class: "aside" }, o.aside)) : h, kids);
}
// A search field with its magnifier.
function searchBox(q) {
  return el("span", { class: "q-box" }, el("span", { class: "glass", "aria-hidden": "true", html: '<svg width="18" height="18" viewBox="0 0 18 18"><circle cx="7.5" cy="7.5" r="5.5" fill="none" stroke="currentColor" stroke-width="1.6"></circle><path d="M11.6 11.6 16 16" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"></path></svg>' }), q);
}
function errorPanel(title, text, extra) {
  const o = extra && !Array.isArray(extra) && !(extra instanceof Node) ? extra : { kids: extra };
  return el("div", { class: "err-panel" + (o.class ? " " + o.class : ""), role: "alert", id: o.id },
    el("p", { class: "err-h", text: title }), blank(text) ? null : el("p", { class: "err-t", text }), o.kids);
}
// The way on in an error panel about something that could not be read.
const tryAgain = (id, run) => el("button", { type: "button", class: "btn", id, onclick: () => run() }, tr("Try again"));
function sstore(key, val) {
  try {
    if (val === undefined) return sessionStorage.getItem(key);
    if (val === null) sessionStorage.removeItem(key); else sessionStorage.setItem(key, String(val));
  } catch (e) { /* storage blocked: the session lives in memory only */ }
  return null;
}
const touchDevice = () => window.matchMedia("(pointer: coarse)").matches;

/* ------------------------------------------------------------------- money
   Line net = round(price × (1 − discount/100)), half away from zero, whole
   so'm — exactly as the database rounds numeric. Worked in integers: the
   discount has at most four decimals (numeric(6,4)), so it is a whole number
   of millionths of the price; BigInt keeps 14-digit prices exact. */
function pctMillionths(pct) {
  const p = Math.min(Math.max(Number(pct) || 0, 0), MAX_DISCOUNT);
  return BigInt(Math.round(p * 10000));                    // ten-thousandths of a percent
}
// Which ticket numbers are the main ones: Colibri's receipt numbers, or the till's own (D-000001). Set in Admin.
const colibriMain = () => !!(S.ref && S.ref.main_ticket_no === "colibri");
// The number a ticket goes by: the one it was posted under (a till sale posted while Colibri numbers were main
// carries its Colibri number), else its own.
const shownNo = (t) => (t && (t.display_no || t.ticket_no)) || "";
function lineNet(line) {
  if (line.price_uzs === null || line.price_uzs === undefined) return null;
  // a line brought to an exact total ("Set total") carries it; the database checks it against the discount
  if (line.net_uzs !== null && line.net_uzs !== undefined) return Number(line.net_uzs);
  const num = BigInt(Math.round(line.price_uzs)) * (1000000n - pctMillionths(line.discount_pct));
  const neg = num < 0n, a = neg ? -num : num;
  let q = a / 1000000n;
  if ((a % 1000000n) * 2n >= 1000000n) q += 1n;           // half away from zero
  return Number(neg ? -q : q);
}
// Net of a stored ticket's lines: Number() because the API may send numerics as strings; refunds count negative.
function docTotal(lines) {
  return (lines || []).reduce((a, l) => a + (l.kind === "refund" ? -Number(l.net) : Number(l.net)), 0);
}
function saleTotal(sale) {
  return (sale || S.sale).lines.reduce((t, l) => t + (lineNet(l) || 0), 0);
}
function paidTotal(sale) {
  return (sale || S.sale).payments.reduce((t, p) => t + (p.amount || 0), 0);
}

/* --------------------------------------------------------------------- api */
// 20 s for every request but the posting (POSTING), which has its own 30 seconds and its own words (attempt.js, pay.js).
// window.__API_TIMEOUT_MS is a test-only override that can only shorten it.
function apiLimit() {
  const ms = Number(window.__API_TIMEOUT_MS);
  return ms > 0 && ms < 20000 ? ms : 20000;
}
const POSTING = /^post(_once|_check)?$/;
// One request and its whole answer, { res, data }. limit: it is cut after that many ms, and an answer that comes later is
// not taken; 0: none. Without an answer: an error with status 0 (slow: the time was up).
async function sendRequest(url, payload, limit) {
  const ctl = new AbortController(), timer = limit ? setTimeout(() => ctl.abort(), limit) : 0;
  try {
    const res = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload), signal: ctl.signal });
    let data = {};
    // an empty body, or no JSON, is an empty answer; one that broke off on its way is none (the timer runs until it is read)
    try { data = await res.json(); } catch (e) { if (limit && !(e instanceof SyntaxError)) throw e; }
    return { res, data };
  } catch (e) {
    const slow = ctl.signal.aborted, err = new Error(tr(slow ? "The server did not answer. Try again." : "No connection. Check the Wi-Fi and try again."));
    err.status = 0; err.slow = slow;
    throw err;
  } finally { clearTimeout(timer); }
}
// Suspend, Void, Cancel of a suspended sale: without an answer, or with a server that failed on the way (408, 5xx), nobody
// knows whether it was done. Then the words say so and where to look, never that nothing happened. A refusal (any other
// status) is the service's own word that it was not done.
const notKnown = (e) => !e.status || e.status === 408 || e.status >= 500;
const notKnownText = (e, look) => (e.status ? tr("The server answered with an error ({n}).", { n: e.status }) : tr("No answer came.")) + " " + look;
async function api(action, body) {
  const payload = Object.assign({ action }, body || {});
  if (S.token) payload.token = S.token;
  const { res, data } = await sendRequest(API, payload, POSTING.test(action) ? 0 : apiLimit());
  if (!res.ok) {
    // A lost session locks the page; the sale on screen is kept. Only for the session this page still holds: a late 401
    // to a request from before a lock or another sign-in says nothing about the session now (UX-03 F2).
    if (res.status === 401 && (payload.token || null) === S.token) lockDown();
    // The till was switched on another device: show the mode it is in now, and read the settings again.
    const sw = res.status === 409 && /^the till was switched to (training|live) — reload$/.exec(data.error || "");
    if (sw) {
      syncMode(sw[1]);
      try { await loadReference(); } catch (e) { /* the message still shows */ }
    }
    const err = new Error(data.error ? serverText(data.error) : tr("Request failed ({n})", { n: res.status }));
    err.status = res.status;
    err.raw = data.error || "";            // the server's sentence as sent, before any translation
    throw err;
  }
  // The mode in these two answers is the ticket's, not the till's now (attempt.js): a test ticket found while the till is
  // Live must not put the page back into training.
  if (action === "post_once" || action === "post_check") return data;
  if (data && (data.mode === "training" || data.mode === "live")) syncMode(data.mode);
  return data;
}
// Every answer that says which mode the till is in keeps the page (and the TRAINING banner) in step.
function syncMode(mode) {
  if (S.mode === mode) return;
  S.mode = mode;
  if (S.locked) return;
  if (route().name === "admin") { renderAll(); return; }
  redrawHeader();
  redrawOutcome();                                 // U1-1: a sale with unknown status says what the new mode allows
}

/* ----------------------------------------------------------------- dialogs
   modal(id, title, body, foot, cls, ask) → { host, close, leave }: a sheet over the page (not inside #app, so a
   redraw of the page leaves it open). It stands on the kit's controller (ui/layer.js kitLayer): the focus goes in, stays
   in, and goes back to what opened it; Escape, the scrim and its close button leave it. ask (optional) is asked first: a
   Promise of true / false. close() never asks (after a save). Lock closes every sheet without asking.
   Called again with the id of an open sheet, it draws that sheet afresh and keeps it (and the focus) where it was.
   closeModal(id) closes one from elsewhere. Never take a sheet out of the page by hand: the kit would not know.
   A yes / no question is the kit's kitConfirm() (ui/confirm.js). */
const modals = new Map();                          // id → the open sheet
function closeModal(id) { const m = modals.get(id); if (m) m.close(); }
// Draws what stands inside host afresh; the control that had the focus gets it back (by its id, its data-id, or a radio button's name and value), with its
// caret; when it is gone, box does (the sheet itself), so the keyboard is never left outside.
function drawInside(host, draw, box) {
  const at = document.activeElement, held = at && at !== host && host.contains(at);
  const by = (k) => "[" + k + '="' + CSS.escape(at.getAttribute(k)) + '"]';
  const sel = !held ? null : at.id ? "#" + CSS.escape(at.id) : at.hasAttribute("data-id") ? by("data-id") : at.type === "radio" ? by("name") + by("value") : null;
  let caret = null;
  if (held) { try { caret = at.selectionStart; } catch (e) { /* not a text field */ } }
  draw();
  if (!held || host.contains(document.activeElement)) return;
  const n = sel && host.querySelector(sel);
  if (n) n.focus();
  if (!n || document.activeElement !== n) { const b = box ? box() : host; if (!b.hasAttribute("tabindex")) b.tabIndex = -1; b.focus(); }
  else if (typeof caret === "number") { try { n.setSelectionRange(caret, caret); } catch (e) { /* ignore */ } }
}
function modal(id, title, body, foot, cls, ask) {
  const inside = [
    el("div", { class: "modal-head" },
      el("h3", { id: id + "-title", text: title }),
      el("button", { class: "btn subtle close", type: "button", id: id + "-close", "aria-label": tr("Close"), onclick: () => closing(), text: "×" })),
    el("div", { class: "modal-body" }, body),
    foot ? el("div", { class: "modal-foot" }, foot) : null].filter(Boolean);
  const closing = () => { const m = modals.get(id); if (m) m.leave(); };
  const open = modals.get(id);
  if (open && open.host.isConnected) {
    open.ask = ask;
    drawInside(open.box, () => open.box.replaceChildren(...inside));
    return open;
  }
  const scrim = el("div", { class: "modal-scrim" });
  const box = el("section", { class: "modal" + (cls ? " " + cls : ""), role: "dialog", "aria-modal": "true", "aria-labelledby": id + "-title" }, inside);
  const m = { box, ask, host: el("div", { id, class: "modal-wrap" + (cls ? " " + cls : "") }, scrim, box) };
  document.body.appendChild(m.host);
  modals.set(id, m);
  // The focus goes to the sheet itself: its title is read, and no keyboard opens on an iPad; a field that should have it is
  // given it by the caller. A sheet that a late answer opens under an open question or Help waits there, shut, and takes
  // its place on the controller once that is closed.
  let layer = null;
  const gone = () => { if (modals.get(id) === m) modals.delete(id); };
  m.close = () => { if (layer) layer.close(); else { m.host.remove(); gone(); } };
  m.leave = () => (layer ? layer.leave("page") : m.close());
  kitDlgAfter(() => { if (m.host.isConnected) layer = kitLayer(m.host, { inside: box, focus: box, scrim, canClose: () => (m.ask ? m.ask() : true), onClose: gone }); });
  return m;
}

/* ------------------------------------------------------------------ routes
   #/sale  #/sell/<serial>  #/pay  #/review  #/receipt/<ticket_id>  #/tickets  #/ticket/<ticket_id>  #/admin
   Each name maps to a function (main, arg) that fills <main>. */
const ROUTES = {
  sale: (main) => renderSale(main),
  sell: (main) => renderSale(main),                // sell.js: a piece from the Catalogue; the address becomes #/sale
  pay: (main) => renderPay(main),
  review: (main) => renderReview(main),            // pay.js: the review before Post (wave 4.2a)
  receipt: (main, id) => renderReceipt(main, id),
  tickets: (main) => renderTickets(main),          // tickets.js
  ticket: (main, id) => renderTicket(main, id),     // tickets.js
  admin: (main) => renderAdmin(main),               // admin.js
};
function route() {
  const m = /^#\/([a-z]+)(?:\/([^/?#]+))?/.exec(location.hash || "");
  if (!m || !ROUTES[m[1]]) return { name: "sale", arg: null };
  let arg = null;
  try { arg = m[2] ? decodeURIComponent(m[2]) : null; } catch (e) { /* a damaged address: the screen says that there is no such thing */ }
  return { name: m[1], arg };
}
function go(r) {
  const h = r.startsWith("#") ? r : "#" + (r.startsWith("/") ? r : "/" + r);
  if (location.hash === h) renderAll(); else location.hash = h;
}
window.addEventListener("hashchange", () => { if (!S.locked) renderAll(); });

/* ------------------------------------------------------------- the client
   renderClientSlot(container) — the client on a sale — is client.js's. */

/* ------------------------------------------------------- unsaved typing
   Only the Set the total sheet with a changed value is unsaved typing (sale.js setTotalDirty): ui/unsaved.js asks
   before every way out while it is. The sale on screen is not: it keeps the till's own question (beforeLeave). */
function dropTyping() {
  if (setTotalDirty()) setTotalSheet.drop();
}
// A tab: straight on with nothing typed, else after the question.
function tabGo(e) {
  const href = e.currentTarget.getAttribute("href");
  const frozen = leavingFrozen(href);
  if ((!setTotalDirty() && !frozen) || e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
  e.preventDefault();
  (frozen ? askLeaveFrozen() : kitUnsavedAsk(LANG)).then((ok) => { if (ok) { dropTyping(); location.hash = href; } });
}
// U1-1: leaving the review of a sale whose outcome is unknown asks first (Check Tickets is the way to look; New sale
// leads back to the same review, so it does not ask).
function leavingFrozen(href) {
  if (!S.attempt || S.locked || route().name !== "review" || !href) return false;
  const h = href.startsWith("#") ? href : (() => { try { const u = new URL(href, location.href); return u.pathname === location.pathname ? u.hash : null; } catch (e) { return null; } })();
  return h !== null && h !== "" && !/^#\/(review|sale|pay)\b/.test(h);
}
function askLeaveFrozen() {
  return kitConfirm({ title: tr("Leave the review?"), body: tr("This sale's status is unknown. It stays frozen and comes back under New sale."),
    ok: tr("Leave"), cancel: tr("Stay"), lang: LANG });
}

/* ------------------------------------------------------------------ header */
// Leaving the till drops the sale on screen: with lines on it, ask first. The kit asks this before it follows a link or
// locks (ui/shell.js kitHeader's beforeLeave). No address is Lock, which sets the sale aside and restores it after
// sign-in; an address in this page (same path, a section's hash route) stays in the till. Only the wordmark and the
// other tools leave it, so only they ask.
// The unsaved question (ui/unsaved.js) was answered Leave before this, or nothing was typed: the typed total is dropped
// only once the way out goes on, so Stay on the till's own question keeps it.
function beforeLeave(href) {
  const go = () => { dropTyping(); return true; };
  if (S.locked || !href || (!S.sale.lines.length && !S.attempt && !S.sale.trip)) return Promise.resolve(go());
  let same = false;
  try { same = new URL(href, location.href).pathname === location.pathname; } catch (e) {}
  if (!same && !S.sale.lines.length && !S.attempt) { sellLeft = true; return Promise.resolve(go()); }   // no piece on it: as any other
  if (same) return leavingFrozen(href) ? askLeaveFrozen().then((ok) => (ok ? go() : false)) : Promise.resolve(go());
  // U1-1: a sale with unknown status is kept in this tab only
  if (S.attempt) return kitConfirm({ title: tr("Leave the till?"), ok: tr("Leave"), cancel: tr("Stay"), lang: LANG,
    body: tr("A sale with unknown status is kept in this tab. If the tab is closed it is lost: check Tickets before entering it again.") })
    .then((ok) => { if (!ok) return false; ocLeaveConfirmed(); return go(); });
  return kitConfirm({ title: tr("Leave the till?"), body: tr("The sale on screen will be lost."), ok: tr("Leave"), cancel: tr("Stay"), lang: LANG })
    .then((ok) => { if (!ok) return false; sellLeft = true; dropBack(); return go(); });
}
// The kit's top bar and menu (ui/shell.js kitHeader); the tabs and the TRAINING band sit under it, in the same sticky
// block. The menu repeats the tabs as this tool's sections. What stays pinned is the kit's rule (.kit-top in
// ui/kit.css, kitPin in ui/shell.js). Only the header is redrawn, so a sale in progress is untouched.
const TOOL_ID = "registry";
const toolName = (full) => kitToolName(TOOL_ID, LANG, full);
function redrawHeader() {
  const h = document.querySelector("#app > .top");
  if (!h || S.locked) return;
  h.replaceWith(renderHeader());
}
function renderHeader() {
  const r = route().name, closed = startPage();    // nothing of the till beside a start that failed: no tabs
  const tabs = closed ? [] : [["sale", "#/sale", "New sale", S.rights.post], ["tickets", "#/tickets", "Tickets", S.rights.view], ["admin", "#/admin", "Admin", S.rights.manage]]
    .filter((t) => t[3]).map(([name, href, label]) => ({ href, label: tr(label),
      current: r === name || (name === "sale" && (r === "sell" || r === "pay" || r === "review" || r === "receipt")) || (name === "tickets" && r === "ticket") }));
  return el("div", { class: "top kit-top" },
    kitHeader({ tool: TOOL_ID, lang: LANG, person: S.token ? S.name : null, sections: tabs,
      onLang: (l) => { if (LANG !== l) setLang(l); }, onLock: lockNow, beforeLeave }),
    closed ? null : el("nav", { class: "kit-tabs", "aria-label": toolName(true) },
      tabs.map((t) => el("a", { class: "kit-tab", href: t.href, "aria-current": t.current ? "page" : null, onclick: tabGo, text: t.label }))),
    S.mode === "training" ? el("div", { class: "band training-band", role: "note" },
      el("span", { class: "lbl", text: tr("TRAINING") }), el("span", { text: tr("practice mode: nothing posted here is a real sale") })) : null);
}

/* ------------------------------------------------------ the sale across a sign-in
   With the single sign-in the page leaves for the home page when it locks (Lock, 15 idle minutes, the 8 hours) and
   comes back after signing in. The sale on screen is set aside in this tab for that trip and is put back once the till is open again in the same mode.
   The same for "View in CRM" during a sale (wave 4.2b, client.js crmLink): the CRM's card opens in this tab, and Back
   (or any way back to the till in this tab) brings the sale back. */
const KEPT_KEY = "sales_kept_sale";       // sessionStorage: this tab only, gone when it closes
let keptOf = null;                        // the sale this page set aside (sell.js: the copy of one that is over goes)
function keepSale() {
  // a sale that came back is kept for its account (comeback.js). When the tab cannot write its latest changes, the copy
  // before them stays and the person has been told: never here, where the next seller to sign in would get it
  if (S.back) { saveBack(); if (S.back) { sstore(KEPT_KEY, null); return; } }
  if (!S.sale.lines.length && !S.sale.payments.length && !S.sale.client_id && !S.sale.new_client && !S.sale.held_new) return;
  sstore(KEPT_KEY, JSON.stringify({ mode: S.mode, by: S.sale.made_by || S.name, back: sellKeep(), sale: S.sale, lastPct: S.lastPct }));
  keptOf = S.sale;
}
function takeKeptSale() {
  let k = null;
  try { k = JSON.parse(sstore(KEPT_KEY) || "null"); } catch (e) { k = null; }
  sstore(KEPT_KEY, null);
  if (!k || !k.sale || !Array.isArray(k.sale.lines) || k.mode !== S.mode) return 0;
  S.sale = Object.assign(newSale(), k.sale);
  if (k.by) S.sale.made_by = k.by;                 // sell.js: whose sale it is
  sellKept(k);                                    // sell.js: its way back; and it may be suspended by now
  S.lastPct = k.lastPct === undefined ? null : k.lastPct;
  return S.sale.lines.length;
}

/* -------------------------------------------------------------------- gate */
function renderGate() {
  if (!S.locked || startPage()) return;
  keepSale();                                     // the page is about to leave for the home page's sign-in
  if (kitHubGate(TOOL_ID)) return;                // signing in is the home page's job (ui/hub.js); the tool has no passcode of its own
  // Without the home page's hand-over (tests only) the page is still not usable while locked.
  const app = $("#app");
  app.setAttribute("aria-hidden", "true");
  app.inert = true;                                // Tab cannot reach the header
  if (document.activeElement && app.contains(document.activeElement)) document.activeElement.blur();
}
// Drop the token and hand over to the home page's sign-in. The sale on screen is set aside (keepSale).
function lockDown() {
  if (!S.ref) $("#app").innerHTML = "";            // never opened (startPage): nothing behind the gate
  S.token = null;
  crmDrop();
  sstore(SESSION_KEY, null);
  sstore(ACTIVE_KEY, null);
  S.locked = true;
  S.startErr = null; S.startBusy = false;
  S.search.open = false;
  payMenuOpen = false;                             // pay.js: the Card menu is shut after the unlock
  // The kit's menu (ui/shell.js) is closed and taken out of the page before anything is redrawn, and with it, without
  // asking, everything that is open on the kit's layer: the sheets, the client panel, the new-client form. They stand on
  // <body>, outside the gated #app: nothing the seller typed or looked up stays on screen. The two after it drop what the
  // panel and the form hold (S.cp, S.add, the search timer) when nothing of them was open.
  kitMenuClose();
  closeAddClient(true);
  closeClientPanel();
  modals.forEach((m) => m.close());                // one that still waited under an open question (modal)
  document.querySelectorAll("#addwrap, .modal-wrap, .panel-wrap").forEach((n) => n.remove());
  hideToast(); $("#toast").textContent = "";       // an error stays until it is closed: it may name a client
  renderGate();
}
// The person pressed Lock: the hand-over to the home page carries no place (the idle lock and a 401 keep it).
function lockNow() { kitHubNoPlace(); lockDown(); toast(tr("Locked.")); }

/* --------------------------------------------------------------- idle lock
   Touch devices only: an iPad left on the counter for 15 minutes is sent to the
   home page's sign-in (lockDown). The sale on screen is kept. Every device, this one
   included, is also covered after 30 idle minutes by ui/hub.js, which sets the sale aside too. */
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
// A page brought back whole from the browser's cache (Back from the CRM's card) still has its sale: what was set aside for
// the trip is dropped, so a later reload cannot bring back a sale that was posted or changed since. Only a sale of the
// Catalogue's button is taken from the tab: the page that set it aside was the later one, and may have added a piece. A page on which the till
// never opened (startPage) has no sale: what the tab keeps is all there is of it, and stays.
window.addEventListener("pageshow", (e) => { 
  if (!e.persisted) return;
  if (S.ref && !S.locked && !S.attempt && !S.back && sellNewer()) { takeKeptSale(); renderAll(); }
  else if (S.ref) sstore(KEPT_KEY, null);
  idleCheck();
});

async function loadReference() { takeReference(await api("reference")); }
function takeReference(r) {
  // the owner list for the add-client form comes from crm-api's reference
  S.ref = Object.assign(r, crmRefFields()); S.rights = r.rights || S.rights; syncMode(r.mode);
}

/* --------------------------------------------------------------- the start
   The rights and the till's settings (`reference`), then what the tab keeps of a sale, then the screen the address names.
   Refused (401; 403: no right to the till): the home page takes over. Anything else (no line, an error of the service, no
   answer in 20 seconds, an answer that is not one) says nothing about the person: they stay signed in, and the page says
   why and offers Try again under the bar, with the menu and Lock in reach (startPage). Until the answer is here nothing the
   tab keeps of a sale is taken or written, so Try again gives back exactly what a reload does; the page only says that there
   is one, and closing the tab asks (tabHolds, outcome.js). */
const startPage = () => S.locked && (!!S.startErr || S.startBusy);
const START_SLOW = { status: 0, slow: true };      // as after the 20 seconds (sendRequest): an answer that is not one
// The reason, in the language on screen: the service's own sentence, else what happened.
const startWords = (e) => (e.raw ? serverText(e.raw) : e.status ? tr("Request failed ({n})", { n: e.status })
  : tr(e.slow ? "The server did not answer. Try again." : "No connection. Check the Wi-Fi and try again."));
let starting = false;
async function start() {
  if (starting) return;                            // Try again pressed twice asks once
  starting = true;
  const again = !!S.startErr, token = S.token, gone = () => S.token !== token || kitHubLeaving;   // locked, or on the way to the home page
  if (again) { S.startErr = null; S.startBusy = true; renderAll(); }          // at the very first the page is empty until it knows who is there
  let r = null;
  try {
    r = await api("reference");
    if (!r || !r.rights || !r.mode) throw START_SLOW;
  } catch (e) {
    if (gone()) return;                            // a 401 too: api() has handed over
    if (e.status === 403) { lockDown(); return; }
    S.startErr = e; S.startBusy = false;
    renderAll();
    if (again && document.activeElement === document.body) $("#start-again").focus();
    return;
  } finally { starting = false; }
  if (gone()) return;
  S.startBusy = false;
  takeReference(r); S.locked = false; activeNow(); loadDrafts();
  const kept = outcomeBoot(takeKeptSale);          // U1-1: a sale sent and not known (or handed off) comes back from the tab, with the rights just read
  renderAll();
  // one toast: the kept sale, and a refused sale that waits behind it (takeRefused), so neither overwrites the other
  const said = [backWarning() || (kept ? tr("The sale in progress is kept: {n}.", { n: pl(kept, "piece") }) : ""),
    S.refusedWaiting ? tr("Another sale refused when the session ended is still kept in this tab. It comes back at a sign-in with no other sale on screen.") : ""].filter(Boolean);
  const waits = S.refusedWaiting;
  S.refusedWaiting = false;
  if (said.length) toast(said.join(" "), waits || !!backWarning());   // a sale that is not on screen: said until it is closed
  sellFromAddress(waits ? said.join(" ") : "");    // sell.js: "Sell this" in the Catalogue opened this page
}
function renderStart(main) {
  const holds = tabHolds();                        // a sale the tab keeps, which this page does not show (outcome.js)
  main.append(screenBox("screen-start", false, el("div", { class: "screen-head" }, el("h1", { class: "title", text: toolName(true) })),
    S.startErr ? el("div", { class: "notice start-err", role: "alert", id: "start-err" }, el("div", {}, el("p", { text: startWords(S.startErr) }),
      holds ? el("p", { id: "start-sale", text: tr(holds === "sent" ? "A sale was sent, and it is not known yet whether it was posted. Keep this page open and press Try again: the till then checks it."
        : "A sale that was not posted is kept in this tab. Keep this page open and press Try again.") }) : null),
      el("button", { type: "button", class: "btn", id: "start-again", onclick: start, text: tr("Try again") }))
      : el("p", { class: "loading", role: "status", "aria-busy": "true", text: tr("Loading…") })));
}

/* -------------------------------------------------------------------- init */
let shownScreen = null;
function renderAll() {
  const app = $("#app"), closed = startPage();
  document.documentElement.lang = LANG;
  document.title = "Delardi " + toolName(true);
  if (S.locked && !S.ref && !closed) return;       // nothing behind the gate before a passcode
  const r = route();
  app.innerHTML = "";
  if ((!S.locked || closed) && !kitLayerOpen()) { app.setAttribute("aria-hidden", "false"); app.inert = false; }
  const main = el("main", { id: "main" });
  app.append(renderHeader(), main);
  if (closed) { renderStart(main); return; }
  // another screen starts at its top (a long sale left half-way down opened the review half-way down); back from a
  // ticket the list stays where it was
  if (shownScreen && shownScreen !== r.name && !(shownScreen === "ticket" && r.name === "tickets")) window.scrollTo(0, 0);
  shownScreen = r.name;
  ROUTES[r.name](main, r.arg);
  saveBack();                                      // comeback.js
}
function restoreSession() {
  // the home page's sign-in, taken as this tool's own (ui/hub.js). With the hub on and no shared session the page is
  // already leaving for the home page: the tab's own token is not used, and the kept sale is not taken (it must be
  // there when the person comes back).
  const adopted = kitHubAdopt(TOOL_ID, SESSION_KEY, { crmKey: CRM_KEY, idleKey: ACTIVE_KEY, active: activeNow, leaving: keepSale });
  if (kitHubOn() && !adopted) return false;
  try {
    const s = JSON.parse(sstore(SESSION_KEY) || "null");
    if (!s || !s.token || new Date(s.expires_at).getTime() <= Date.now()) return false;
    const last = Number(sstore(ACTIVE_KEY) || 0);
    if (touchDevice() && last && Date.now() - last >= IDLE_MIN * 60000) { sstore(SESSION_KEY, null); return false; }
    S.token = s.token; S.name = s.name; S.expires_at = s.expires_at; S.rights = s.rights || S.rights;
    crmRestore();
    return true;
  } catch (e) { return false; }
}

(function boot() {
  kitBackHere();   // ui/back.js: opened from another tool's page? Read before anything changes the address or the history
  sellSteps();      // sell.js: the way back to the design, before the address changes
  document.documentElement.lang = LANG;
  kitUnsaved(setTotalDirty);
  kitUnsavedBack({ lang: () => LANG, onLeave: dropTyping });
  sellCountGuards();   // sell.js: after the line above
  if (restoreSession()) { start(); return; }
  $("#app").innerHTML = "";                        // nothing behind the gate
  renderAll();
  renderGate();
})();

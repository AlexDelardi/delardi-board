/* ===========================================================================
   Delardi Performance — the page shell: language, helpers, the service, header, hand-over to the sign-in, the start.
   What every screen stands on: dates.js (running, over, ahead), address.js (the screens and their periods), docs.js (the
   documents and their age), saving.js (typed and saved, the messages), redraw.js (drawing without taking anything away).
   The screens: month.js (with tickets.js), year.js, brands.js, incentive.js, inputs.js, my.js, managers.js, rules.js. All are inlined by
   build.py ahead of the init marker. The page talks to perf-api only. Nothing is kept once the page is locked (the home
   page's sign-in takes over): the documents are dropped.
   ========================================================================= */
const API = "https://hugduzqwyqwryicfzipu.supabase.co/functions/v1/perf-api";
// Seasonal decoration (ui/season.js), at the end of the title's row: a fir sprig on the month, a snowflake pair on the year,
// the brands and the incentive, nothing on the other tabs; on a phone the sprig steps aside for the snowflakes.
const seasonMark = (screen) => (MONEY_TABS.includes(screen) ? seasonMarkEl(screen === "month" && !isPhone() ? "sprig" : "flake") : null);
const SESSION_KEY = "perf_session";       // sessionStorage: gone when the tab closes
const ACTIVE_KEY = "perf_last_active";    // sessionStorage: last touch, for the idle lock
const LANG_KEY = "delardi_lang";          // shared with the landing page
const CUR_KEY = "perf_currency";          // localStorage: amounts shown in so'm or in US dollars
const USD_RATE = 12000;                   // the internal rate; the dollar view always uses it
const MONTH_KEY = "perf_month";           // sessionStorage: the month on screen
const YEAR_KEY = "perf_year";             // sessionStorage: the year on the Year screen
const BRAND_MODE_KEY = "perf_brand_mode"; // sessionStorage: Brands shows the month or the year
const IN_MONTH_KEY = "perf_in_month";     // sessionStorage: the month chosen on Inputs, and the month it was chosen in
const IDLE_MIN = 15;                      // touch devices only

/* ---------------------------------------------------------------- language
   English is written in the code; Russian comes from this table, keyed by the
   English. Anything missing from the table simply shows in English. */
const RU = {
  "Performance": "Показатели",
  "Currency": "Валюта",
  "Locked.": "Заблокировано.",
  "This account does not have access to Performance.": "У этой учётной записи нет доступа к показателям.",
  "This account cannot edit Performance.": "У этой учётной записи нет права изменять показатели.",
  "That session is not valid. Enter your passcode again.": "Сеанс недействителен. Введите код доступа ещё раз.",
  "Your session has expired. Enter your passcode again.": "Сеанс истёк. Введите код доступа ещё раз.",
  "Something went wrong on the server.": "Ошибка на сервере.",
  "No connection. Check the Wi-Fi and try again.": "Нет связи. Проверьте Wi-Fi и попробуйте ещё раз.",
  "The server did not answer. Try again.": "Сервер не ответил. Попробуйте ещё раз.",
  "Request failed ({n})": "Запрос не выполнен ({n})",
  "so'm": "сум", "US dollars": "Доллары США",
  "Yes": "Да", "Cancel": "Отмена", "Close": "Закрыть",
  "Month": "Месяц", "Incentive": "Мотивация", "Inputs": "Вводные", "My performance": "Мои результаты",
  "Previous month": "Предыдущий месяц", "Next month": "Следующий месяц", "Previous year": "Предыдущий год", "Next year": "Следующий год",
  "Loading the month…": "Загружаем месяц…",
  "Try again": "Повторить", "Loading…": "Загружаем…",
  "Sunday": "Воскресенье", "Monday": "Понедельник", "Tuesday": "Вторник", "Wednesday": "Среда", "Thursday": "Четверг", "Friday": "Пятница", "Saturday": "Суббота",
  "There are no sales on file yet.": "Продаж в базе пока нет.",
  "Figures at {t}": "Данные на {t}", "Refresh": "Обновить", "Refreshing…": "Обновляем…",
  "The figures below are from {t}.": "Цифры ниже получены в {t}.",
  "Still saving…": "Ещё сохраняем…",
};
const PL = {
  ticket: { en: ["ticket", "tickets"], ru: ["чек", "чека", "чеков"] },
  day: { en: ["day", "days"], ru: ["день", "дня", "дней"] },
  month: { en: ["month", "months"], ru: ["месяц", "месяца", "месяцев"] },
};
function initialCur() {
  try { if (localStorage.getItem(CUR_KEY) === "usd") return "usd"; } catch (e) { /* storage blocked */ }
  return "uzs";
}
let CUR = initialCur();
function setCur(c) {
  CUR = c === "usd" ? "usd" : "uzs";
  try { localStorage.setItem(CUR_KEY, CUR); } catch (e) { /* ignore */ }
  renderAll();
}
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

/* -------------------------------------------------------------------- state */
const S = {
  token: null, name: null, expires_at: null,
  canEdit: false,                    // the right to save a month's targets and mark tickets (ping.can_edit); without it those controls are not drawn
  oldService: false,                 // the service answering is the one from before the target split (its ping has no `tabs`)
  tabs: { view: false, my: false, managers: false },   // what the person may see (ping.tabs): every screen, "My performance", the Managers tab
  my: null,                          // my.js: the "My performance" document and what is chosen on it
  mgr: null,                         // managers.js: the month's scorecards and the card being edited
  locked: true,
  ready: false,                      // the person and their rights are known: the screens can be drawn
  startErr: null,                    // why the page could not open (no connection, an error of the service)
  screen: "month",                   // the screen that is open (address.js)
  span: null,                        // { first, last }: months that have tickets
  month: null,                       // "YYYY-MM" on screen
  monthDoc: null, yearDoc: null, brandDoc: null, inDoc: null, rulesDoc: null,   // docs.js: one document per screen
  get doc() { return this.monthDoc ? this.monthDoc.doc : null; },               // the month on screen (perf_month)
  get busy() { return !!this.monthDoc && this.monthDoc.busy; },
  form: null,                        // inputs.js: the form being edited
  pay: null,                         // incentive.js: counts and "Paid" being typed, per person
  year: null,                        // the year on the Year screen
  brandMode: "month",                // Brands: "month" or "year"
  inMonth: null, inSince: null,      // Inputs has its own month, and the month it was chosen in (inputs.js inDecide)
  ruleForm: null,                    // rules.js: the rule being typed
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
const NBSP = "\u00a0";
function blank(v) { return v === null || v === undefined || String(v).trim() === ""; }
// Whole so'm, grouped by thousands with the space that does not break: a sum stands on one line.
function fmtUZS(n) {
  if (n === null || n === undefined || n === "" || isNaN(Number(n))) return "—";
  const x = Math.round(Number(n));
  return (x < 0 ? "−" : "") + String(Math.abs(x)).replace(/\B(?=(\d{3})+(?!\d))/g, NBSP);
}
// The same with its unit, "31 500 000 so'm"; and as it stands in a box, where figures are typed and copied: with a plain space.
const soms = (n) => (num(n) === null ? "—" : fmtUZS(n) + NBSP + tr("so'm"));
const boxUZS = (n) => (num(n) === null ? "" : fmtUZS(n).replace(/\u00a0/g, " "));
// An amount held in so'm, as a whole number in the currency on screen: rounded once, a half away from zero, so that a sum taken
// back is the same figure as the sum. A difference is the difference in so'm, rounded once too, never of two rounded figures.
const wholeOf = (x) => (x < 0 ? -Math.round(-x) || 0 : Math.round(x));
function inCur(n) { return wholeOf(CUR === "usd" ? Number(n) / USD_RATE : Number(n)); }
// The bare figure for a table cell: "31 500 000" in so'm, "2 625" in dollars.
function fmtAmt(n) {
  if (n === null || n === undefined || n === "" || isNaN(Number(n))) return "—";
  return fmtUZS(inCur(n));
}
const curUnit = () => (CUR === "usd" ? "$" : tr("so'm"));
// "31 500 000 so'm" / "31 500 000 сум" / "$2 625"
function fmtMoney(n) {
  const s = fmtAmt(n);
  if (s === "—") return s;
  return CUR === "usd" ? (s.startsWith("−") ? "−$" + s.slice(1) : "$" + s) : s + NBSP + tr("so'm");
}
// The same amount in the other currency, for the small line under a headline.
function fmtOther(n) {
  if (n === null || n === undefined || n === "" || isNaN(Number(n))) return "—";
  return CUR === "usd" ? soms(n) : fmtUSD(n);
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
// "14:05" in Tashkent time, so it agrees with fmtDate around midnight
function fmtTime(iso) {
  const d = new Date(iso);
  if (isNaN(d.getTime())) return "—";
  return d.toLocaleTimeString("en-GB", { timeZone: TZ, hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
}
// "17 Oct 2031, 14:05"
const fmtWhen = (iso) => fmtDate(iso) + ", " + fmtTime(iso);
// A day as it stands in its box ("2031-10-12") in words: "Sunday, 12 Oct 2031". Empty for none, and while the year is still being typed.
function dayWords(s) {
  if (!/^20\d\d-\d\d-\d\d$/.test(s || "")) return "";
  return tr(["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"][new Date(s + "T00:00:00Z").getUTCDay()]) + ", " + fmtDate(s);
}
function sstore(key, val) {
  try {
    if (val === undefined) return sessionStorage.getItem(key);
    if (val === null) sessionStorage.removeItem(key); else sessionStorage.setItem(key, String(val));
  } catch (e) { /* storage blocked: the session lives in memory only */ }
  return null;
}
const touchDevice = () => window.matchMedia("(pointer: coarse)").matches;

/* --------------------------------------------------------------------- api */
// 20 s; window.__API_TIMEOUT_MS is a test-only override that can only shorten it.
function apiLimit() {
  const ms = Number(window.__API_TIMEOUT_MS);
  return ms > 0 && ms < 20000 ? ms : 20000;
}

const NO_EDIT = "This account cannot edit Performance.";
const NO_ACCESS = "This account does not have access to Performance.";
const NO_MY = "This account does not have access to My performance.";
const NO_MANAGERS = "This account does not have access to the managers' KPIs.";
// What ping says the person may do and see. A service that does not send `tabs` yet: every screen, as before.
function takeRights(p) {
  const t = p.tabs || { view: true };
  // The service from before the target split (no `tabs` in its answer) would pass on an empty list of people, which the
  // database reads as "empty the split". While it is the one answering, Inputs does not save (inputs.js saveInputs).
  S.oldService = !p.tabs;
  S.canEdit = p.can_edit === true;
  S.tabs = { view: t.view === true, my: t.my === true, managers: t.managers === true };
  // a right that is gone takes what it showed out of memory: the scorecards, or every figure of the other screens
  if (!S.tabs.managers) { mgrSeq++; S.mgr = null; }
  if (!S.tabs.view) { if (tkSheet) tkSheet.drop(); dropDocs(); }
}
function dropDocs() {
  S.span = null; S.form = null; S.pay = null; S.ruleForm = null; S.inMonth = null;
  S.monthDoc = null; S.yearDoc = null; S.brandDoc = null; S.inDoc = null; S.rulesDoc = null;
}
// Reads the person's rights again (ping) and redraws. Refused (403: neither right is left): the page is locked and the
// home page takes over, as in the other tools. Any other failed ping changes nothing.
async function refreshRights() {
  try {
    const p = await api("ping"), had = S.tabs.view;
    if (S.locked) return;
    takeRights(p);
    if (S.ready && S.tabs.view && !had) { start(); return; }        // it is back: the months are asked for first
    if (S.ready) { S.screen = route().name; addressPut(); renderAll(); }
  } catch (e) {
    if (e.status === 403 && !S.locked) lockDown();
  }
}

async function api(action, body) {
  const payload = Object.assign({ action }, body || {});
  if (S.token) payload.token = S.token;
  // A request that hangs is cut after 20 s (window.__API_TIMEOUT_MS: test-only override),
  // so a busy panel can always be released.
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), apiLimit());
  let res, data = {};
  try {
    res = await fetch(API, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload), signal: ctl.signal });
    // the timer stays on while the body is read
    try { data = await res.json(); } catch (e) { if (ctl.signal.aborted) throw e; /* empty body */ }
  } catch (e) {
    const words = ctl.signal.aborted ? "The server did not answer. Try again." : "No connection. Check the Wi-Fi and try again.";
    const err = new Error(tr(words));
    err.status = 0; err.raw = words;
    throw err;
  } finally {
    clearTimeout(timer);
  }
  if (!res.ok) {
    // A lost session locks the page and hands over to the home page's sign-in (the filters on screen go with the page).
    if (res.status === 401) lockDown();
    // A right was taken away while the page was open (edit, "My performance", the managers' right, or Performance itself):
    // ask again who we are, so the controls or the tabs go; with nothing left the page hands over to the home page (refreshRights).
    if (res.status === 403 && action !== "ping" && (data.error === NO_EDIT || data.error === NO_MY || data.error === NO_MANAGERS || data.error === NO_ACCESS)) refreshRights();
    const err = new Error(data.error ? tr(data.error) : tr("Request failed ({n})", { n: res.status }));
    err.status = res.status;
    err.raw = data.error || "";            // the sentence in English, before any translation: kept so it can be drawn in either language
    throw err;
  }
  return data;
}

/* ----------------------------------------------------------------- numbers */
const MONTHS_LONG = {
  en: ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"],
  ru: ["Январь", "Февраль", "Март", "Апрель", "Май", "Июнь", "Июль", "Август", "Сентябрь", "Октябрь", "Ноябрь", "Декабрь"],
};
// "2026-10" or "2026-10-01" → "October 2026" / "Oct 26"
function monthName(m, short) {
  const y = Number(String(m).slice(0, 4)), k = Number(String(m).slice(5, 7)) - 1;
  if (short) return MONTHS[LANG === "ru" ? "ru" : "en"][k].replace(/^мая$/, "май") + " " + y;
  return MONTHS_LONG[LANG === "ru" ? "ru" : "en"][k] + " " + y;
}
function addMonths(m, n) {
  const d = new Date(Date.UTC(Number(m.slice(0, 4)), Number(m.slice(5, 7)) - 1 + n, 1));
  return d.getUTCFullYear() + "-" + String(d.getUTCMonth() + 1).padStart(2, "0");
}
const num = (v) => (v === null || v === undefined || v === "" || isNaN(Number(v)) ? null : Number(v));
const planOf = (v) => num(v) || null;        // a store plan typed as 0 is no plan
// "5.6%" from 0.0555; "—" when there is nothing to show
// "4.6", "−1.2", "4,6": so many decimals, the house's minus, the page's own point
const fixed = (n, digits) => n.toFixed(digits).replace(/^-(?=[0.]*$)/, "").replace("-", "−").replace(".", LANG === "ru" ? "," : ".");
function fmtPct(v, digits) {
  const n = num(v);
  return n === null ? "—" : fixed(n * 100, digits === undefined ? 1 : digits) + "%";
}
// How much of a target is reached: "84.6%". Cut to one decimal and never rounded up: 84.96% is not 85%, one so'm short is
// not 100%. Worked out from the two sums where both are known (exactly), else from the share the service sends, where a
// hair makes up for the fractions a computer cannot hold.
function fmtReached(net, plan, share) {
  const n = num(net), p = num(plan), both = n !== null && p > 0;
  if (!both && num(share) === null) return "—";
  const cut = Math.floor(both ? n * 1000 / p : num(share) * 1000 + 1e-9) / 10;
  return (cut < 0 ? "−" : "") + Math.abs(cut).toFixed(1).replace(".", LANG === "ru" ? "," : ".") + "%";
}
function fmtNum(v, digits) {
  const n = num(v);
  if (n === null) return "—";
  return digits ? fixed(n, digits) : fmtUZS(n);
}
// "$79 252" at the internal rate
function fmtUSD(uzs) {
  const n = num(uzs);
  return n === null ? "—" : (wholeOf(n / USD_RATE) < 0 ? "−" : "") + "$" + fmtUZS(Math.abs(n) / USD_RATE);
}
// "+12.4%" / "−8.0%" against a reference; "—" when the reference is zero or missing
function fmtChange(cur, ref) {
  const a = num(cur), b = num(ref);
  if (a === null || b === null || b === 0) return "—";
  const d = (a - b) / Math.abs(b);
  return (d > 0 ? "+" : d < 0 ? "−" : "") + fmtPct(Math.abs(d));
}
// A signed whole number as it stands, and a signed amount in the currency on screen.
const signedRaw = (n) => (n > 0 ? "+" : n < 0 ? "−" : "") + fmtUZS(Math.abs(n));
const signed = (n) => signedRaw(inCur(n));
// The same with its unit: "+10 000 000 so'm", "−$833".
const signedMoney = (n) => { const x = inCur(n); return CUR === "usd" ? (x > 0 ? "+$" : x < 0 ? "−$" : "$") + fmtUZS(Math.abs(x)) : signedRaw(x) + NBSP + tr("so'm"); };

/* ------------------------------------------------------------------ header */
// so'm or dollars, in the menu (guideline v4), on the tabs whose sums follow it: the inputs are always in so'm, "My performance"
// shows both, a manager's card has its own currency and the rules show no money. New buttons each time kitHeader asks.
const MONEY_TABS = ["month", "year", "brands", "incentive"];
const curButtons = () => [["uzs", tr("so'm"), "so'm"], ["usd", "$", "US dollars"]].map(([c, text, name]) =>
  el("button", { type: "button", class: "kit-hbtn", "data-cur": c, "aria-label": tr(name), "aria-pressed": CUR === c ? "true" : "false", onclick: () => { if (CUR !== c) setCur(c); }, text }));
// The kit's top bar and menu (ui/shell.js kitHeader); the tabs sit under it and wrap, and the menu repeats them as this
// tool's sections. The period of a screen stands beside its title (parts.js pageTop).
const PHONE_MQ = window.matchMedia("(max-width: 599px)");
const isPhone = () => PHONE_MQ.matches;
const TOOL_ID = "performance";
const toolName = (full) => kitToolName(TOOL_ID, LANG, full);
PHONE_MQ.addEventListener("change", () => { if (!S.locked) renderAll(); });
function renderHeader() {
  const r = S.screen;
  const tabs = [["month", "Month"], ["year", "Year"], ["brands", "Brands"], ["incentive", "Incentive"], ["inputs", "Inputs"], ["managers", "Managers"], ["my", "My performance"]]
    .filter(([name]) => S.ready && routeOpen(name))
    .map(([name, label]) => ({ name, href: "#/" + name, label: tr(label), current: r === name || (name === "inputs" && r === "rules") }));
  const nav = tabs.length ? el("nav", { class: "kit-tabs", "aria-label": toolName(true) },
    tabs.map((t) => el("a", { class: "kit-tab", href: t.href, id: "tab-" + t.name, "aria-current": t.current ? "page" : null, onclick: tabGo, text: t.label }))) : null;
  return el("div", { class: "top kit-top" },
    kitHeader({ tool: TOOL_ID, lang: LANG, person: S.token ? S.name : null, sections: tabs.map(({ href, label, current }) => ({ href, label, current })),
      menuSwitches: () => (S.ready && MONEY_TABS.includes(r) ? [{ label: tr("Currency"), nodes: curButtons() }] : []),
      onLang: (l) => { if (LANG !== l) setLang(l); }, onLock: lockNow, beforeLeave: kitLeave }),
    nav);
}
// The page could not open: the person stays signed in, with the reason and Try again; pressed, the line that it works.
function renderStart(main) {
  main.append(el("section", { class: "screen", id: "screen-start" }, pageTop({ title: toolName(true) }), S.startErr ? errorBox("start-err", tr(S.startErr), start, "start-again") : loadingBox("start-loading", tr("Loading…"))));
}

/* -------------------------------------------------------------------- gate */
// Who is signed in and what they may see, the months there are, and then the screen the address names. Without an answer
// nothing is thrown away: the reason and Try again (renderStart). A session that has ended, or no right left: the sign-in.
// One at a time: Try again pressed twice asks once.
let starting = false;
async function start() {
  if (starting) return;
  starting = true;
  const again = !!S.startErr || S.ready;           // at the very first the page is empty until it knows who is there
  S.startErr = null; S.ready = false;
  if (again) renderAll();
  try {
    const p = await api("ping");
    S.name = p.name; takeRights(p); activeNow();
    S.span = null; S.my = null;
    // "My performance" alone: nothing of the other screens is asked for (the service would refuse it)
    if (S.tabs.view) {
      S.span = spanOf(await api("span"));
      const saved = sstore(MONTH_KEY), y = Number(sstore(YEAR_KEY));
      S.month = S.span ? (monthIn(saved, S.span.first, lastMonth()) ? saved : S.span.last) : null;
      S.year = !S.span ? null : y >= firstYear() && y <= lastYear() ? y : Number(S.span.last.slice(0, 4));
      S.brandMode = sstore(BRAND_MODE_KEY) === "year" ? "year" : "month";
    }
  } catch (e) {
    if (S.locked) return;                          // the session has ended: api() has handed over
    if (e.status === 403) { lockDown(); return; }
    S.startErr = e.raw || e.message;
    renderAll();
    return;
  } finally {
    starting = false;
  }
  if (S.locked) return;
  S.ready = true;
  arrive();
}
function renderGate() {
  if (!S.locked) return;
  kitHubGate(TOOL_ID);                              // signing in is the home page's job (ui/hub.js); the tool has no passcode of its own
}
// Drop the token and hand over to the home page's sign-in. Nothing of the month stays in memory or on screen.
function lockDown() {
  S.token = null;
  sstore(SESSION_KEY, null);
  sstore(ACTIVE_KEY, null);
  S.locked = true; S.canEdit = false; S.tabs = { view: false, my: false, managers: false };
  mySeq++; S.my = null; mgrSeq++; S.mgr = null;
  S.ready = false; S.startErr = null;
  dropDocs(); sstore(IN_MONTH_KEY, null);          // the next person's Inputs open by their own rule
  saveNow = null; wayOut++;
  foldsOpen.clear();
  kitMenuClose();                                  // the menu, and every box over the page
  document.querySelectorAll("#toast-stay").forEach((n) => n.remove());
  $("#app").innerHTML = "";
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

/* -------------------------------------------------------------------- init */
function restoreSession() {
  kitHubAdopt(TOOL_ID, SESSION_KEY, { idleKey: ACTIVE_KEY, active: activeNow });          // the home page's sign-in, taken as this tool's own (ui/hub.js)
  try {
    const s = JSON.parse(sstore(SESSION_KEY) || "null");
    if (!s || !s.token || new Date(s.expires_at).getTime() <= Date.now()) return false;
    const last = Number(sstore(ACTIVE_KEY) || 0);
    if (touchDevice() && last && Date.now() - last >= IDLE_MIN * 60000) { sstore(SESSION_KEY, null); return false; }
    S.token = s.token; S.name = s.name; S.expires_at = s.expires_at;
    return true;
  } catch (e) { return false; }
}

(function boot() {
  document.documentElement.lang = LANG;
  kitUnsaved(typingDirty);
  kitUnsavedBack({ lang: () => LANG, onLeave: dropTyping });
  if (restoreSession()) { S.locked = false; start(); return; }
  document.title = "Delardi " + toolName(true);
  renderGate();
})();

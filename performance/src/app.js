/* ===========================================================================
   Delardi Performance — the page shell: language, helpers, the service, header, hand-over to the sign-in, the start.
   What every screen stands on: dates.js (running, over, ahead), address.js (the screens and their periods), docs.js (the
   documents and their age), saving.js (typed and saved, the messages), redraw.js (drawing without taking anything away).
   The screens: month.js, year.js, brands.js, incentive.js, inputs.js, my.js, managers.js, rules.js. All are inlined by
   build.py ahead of the init marker. The page talks to perf-api only. Nothing is kept once the page is locked (the home
   page's sign-in takes over): the documents are dropped.
   ========================================================================= */
const API = "https://hugduzqwyqwryicfzipu.supabase.co/functions/v1/perf-api";
// Seasonal decoration (ui/season.js): a fir sprig on the month, a snowflake pair on the year, the brands and the
// incentive, nothing on Inputs; on a phone the sprig steps aside for the snowflakes.
function seasonMark(routeName) {
  if (routeName === "inputs" || routeName === "my" || routeName === "managers" || routeName === "rules") return null;
  return seasonMarkEl(routeName === "month" && !window.matchMedia("(max-width: 599px)").matches ? "sprig" : "flake");
}
const SESSION_KEY = "perf_session";       // sessionStorage: gone when the tab closes
const ACTIVE_KEY = "perf_last_active";    // sessionStorage: last touch, for the idle lock
const LANG_KEY = "delardi_lang";          // shared with the landing page
const CUR_KEY = "perf_currency";          // localStorage: amounts shown in so'm or in US dollars
const USD_RATE = 12000;                   // the internal rate; the dollar view always uses it
const MONTH_KEY = "perf_month";           // sessionStorage: the month on screen
const YEAR_KEY = "perf_year";             // sessionStorage: the year on the Year screen
const BRAND_MODE_KEY = "perf_brand_mode"; // sessionStorage: Brands shows the month or the year
const IN_MONTH_KEY = "perf_in_month";     // sessionStorage: the month chosen on Inputs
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
  "Request failed ({n})": "Ошибка запроса ({n})",
  "so'm": "сум",
  "Yes": "Да", "Cancel": "Отмена", "Close": "Закрыть",
  "Month": "Месяц", "Incentive": "Мотивация", "Inputs": "Вводные", "My performance": "Мои результаты",
  "Previous month": "Предыдущий месяц", "Next month": "Следующий месяц", "Previous year": "Предыдущий год", "Next year": "Следующий год",
  "Loading the month…": "Загружаю месяц…",
  "Try again": "Повторить",
  "There are no sales on file yet.": "Продаж в базе пока нет.",
  "Figures at {t}": "Данные на {t}", "Refresh": "Обновить", "Refreshing…": "Обновляю…",
  "The figures below are from {t}.": "Цифры ниже — на {t}.",
  "Still saving…": "Ещё сохраняю…",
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
  inMonth: null,                     // Inputs has its own month (inputs.js inDecide)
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
function blank(v) { return v === null || v === undefined || String(v).trim() === ""; }
// Whole so'm, grouped by thousands with a plain space.
function fmtUZS(n) {
  if (n === null || n === undefined || n === "" || isNaN(Number(n))) return "—";
  const x = Math.round(Number(n));
  return (x < 0 ? "-" : "") + String(Math.abs(x)).replace(/\B(?=(\d{3})+(?!\d))/g, " ");
}
// An amount held in so'm, as a whole number in the currency on screen.
function inCur(n) { return CUR === "usd" ? Math.round(Number(n) / USD_RATE) : Math.round(Number(n)); }
// The bare figure for a table cell: "31 500 000" in so'm, "2 625" in dollars.
function fmtAmt(n) {
  if (n === null || n === undefined || n === "" || isNaN(Number(n))) return "—";
  return fmtUZS(inCur(n));
}
const curUnit = () => (CUR === "usd" ? "USD" : tr("so'm"));
// "31 500 000 so'm" / "31 500 000 сум" / "$2 625"
function fmtMoney(n) {
  const s = fmtAmt(n);
  if (s === "—") return s;
  return CUR === "usd" ? (s.startsWith("-") ? "-$" + s.slice(1) : "$" + s) : s + " " + tr("so'm");
}
// The same amount in the other currency, for the small line under a headline.
function fmtOther(n) {
  if (n === null || n === undefined || n === "" || isNaN(Number(n))) return "—";
  return CUR === "usd" ? fmtUZS(n) + " " + tr("so'm") : fmtUSD(n);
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
  if (!S.tabs.managers) { mgrSeq++; S.mgr = null; }         // the right is gone: nothing of the scorecards stays in memory
}
// Reads the person's rights again (ping) and redraws. Refused (403: neither right is left): the page is locked and the
// home page takes over, as in the other tools. Any other failed ping changes nothing.
async function refreshRights() {
  try {
    const p = await api("ping");
    if (S.locked) return;
    takeRights(p);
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
// "5.6%" from 0.0555; "—" when there is nothing to show
function fmtPct(v, digits) {
  const n = num(v);
  return n === null ? "—" : (n * 100).toFixed(digits === undefined ? 1 : digits).replace(".", LANG === "ru" ? "," : ".") + "%";
}
// How much of a target is reached: "84.6%". Cut to one decimal and never rounded up: 84.96% is not 85%, one so'm short is
// not 100%. Worked out from the two sums where both are known, else from the share the service sends.
function fmtReached(net, plan, share) {
  const n = num(net), p = num(plan), v = n !== null && p > 0 ? n / p : num(share);
  if (v === null) return "—";
  const cut = Math.floor(v * 1000 + 1e-6) / 10;    // the hair makes up for the fractions a computer cannot hold
  return (cut < 0 ? "−" : "") + Math.abs(cut).toFixed(1).replace(".", LANG === "ru" ? "," : ".") + "%";
}
function fmtNum(v, digits) {
  const n = num(v);
  if (n === null) return "—";
  return digits ? n.toFixed(digits).replace(".", LANG === "ru" ? "," : ".") : fmtUZS(n);
}
// "$79 252" at the internal rate
function fmtUSD(uzs) {
  const n = num(uzs);
  return n === null ? "—" : (n < 0 ? "-" : "") + "$" + fmtUZS(Math.abs(n) / USD_RATE);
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

/* ----------------------------------------------------------------- dialogs
   modal(id, title, body, foot): a sheet over the page (not inside #app, so a
   redraw of the page leaves it open). Escape, the scrim and its close button close it. A yes / no question is the kit's kitConfirm()
   (ui/confirm.js). */
function modal(id, title, body, foot, cls, ask) {
  const old = document.getElementById(id);
  if (old) old.remove();
  // what had the focus gets it back when the sheet closes (the kit's dialog pattern, ui/dialog.js)
  const opener = document.activeElement, openerId = opener && opener.id ? opener.id : "";
  const close = () => {
    document.removeEventListener("keydown", onKey, true);
    const h = document.getElementById(id);
    if (!h) return;
    h.remove();
    if (!kitDlgOpen()) kitLayerRefocus(opener, openerId);
  };
  // ask (optional): the scrim, the close button and Escape ask it first (a Promise of true / false)
  const leave = () => { Promise.resolve(ask ? ask() : true).then((ok) => { if (ok) close(); }); };
  // Escape closes the sheet like its close button: straight out with nothing typed, else after the unsaved question.
  // While a kit dialog is open over the sheet (that question itself) the key is the dialog's; an open list of choices
  // keeps the key for itself, as on the Managers form.
  function onKey(e) {
    if (!host.isConnected) { document.removeEventListener("keydown", onKey, true); return; }   // the page was locked: the sheet is gone
    if (e.key !== "Escape" || e.defaultPrevented || kitDlgOpen() || (e.target && e.target.tagName === "SELECT")) return;
    e.preventDefault();
    leave();
  }
  const host = el("div", { id, class: "modal-wrap" + (cls ? " " + cls : "") },
    el("div", { class: "modal-scrim", onclick: leave }),
    el("section", { class: "modal" + (cls ? " " + cls : ""), role: "dialog", "aria-modal": "true", "aria-labelledby": id + "-title", tabindex: "-1" },
      el("div", { class: "modal-head" },
        el("h3", { id: id + "-title", text: title }),
        el("button", { class: "btn subtle close", type: "button", id: id + "-close", "aria-label": tr("Close"), onclick: leave, text: "×" })),
      el("div", { class: "modal-body" }, body),
      foot ? el("div", { class: "modal-foot" }, foot) : null));
  document.body.appendChild(host);
  document.addEventListener("keydown", onKey, true);
  host.querySelector(".modal").focus({ preventScroll: true });   // the focus goes into the sheet, so the keyboard starts there
  return { host, close, leave };
}

/* ------------------------------------------------------------------ header */
// The currency switch: the tool's own switch in the kit's bar (from 600 px) and in its menu (on a phone). kitHeader
// asks for it twice, so each call builds new nodes, with no id.
function curSwitch() {
  if (!S.token || !S.ready) return null;
  return el("span", { class: "kit-lang kit-cur", role: "group", "aria-label": tr("Currency") }, [["uzs", "UZS"], ["usd", "USD"]].map(([c, label]) =>
    el("button", { type: "button", class: "kit-hbtn", "data-cur": c, "aria-pressed": CUR === c ? "true" : "false", onclick: () => { if (CUR !== c) setCur(c); }, text: label })));
}
// The kit's top bar and menu (ui/shell.js kitHeader), with the currency switch as the tool's own switch; the tabs sit
// under it, and the menu repeats them as this tool's sections. The tab row wraps. On a phone the period picker
// moves under the tabs, outside the pinned part.
const PHONE_MQ = window.matchMedia("(max-width: 599px)");
const isPhone = () => PHONE_MQ.matches;
const TOOL_ID = "performance";
const toolName = (full) => kitToolName(TOOL_ID, LANG, full);
PHONE_MQ.addEventListener("change", () => { if (!S.locked) renderAll(); });
// The drawing width of a chart: a phone's own width, so labels keep their size instead of shrinking with the picture.
const chartW = (wide) => (isPhone() ? 340 : wide);
function renderHeader() {
  const r = S.screen, phone = isPhone();
  const tabs = [["month", "Month"], ["year", "Year"], ["brands", "Brands"], ["incentive", "Incentive"], ["inputs", "Inputs"], ["managers", "Managers"], ["my", "My performance"]]
    .filter(([name]) => S.ready && routeOpen(name))
    .map(([name, label]) => ({ name, href: "#/" + name, label: tr(label), current: r === name || (name === "inputs" && r === "rules") }));
  // each screen shows the picker for the period it is about
  // ("My performance" has its own month list on the screen: only the months that person has a target for)
  const period = r === "my" || r === "rules" ? [] : r === "managers" ? [mgrMonthPicker()] : [r === "brands" && S.token && S.span ? brandModeSwitch() : null,
    r === "year" || (r === "brands" && S.brandMode === "year") ? yearPicker() : r === "inputs" ? inMonthPicker() : monthPicker()];
  const nav = el("nav", { class: "kit-tabs", "aria-label": toolName(true) },
    tabs.map((t) => el("a", { class: "kit-tab", href: t.href, id: "tab-" + t.name, "aria-current": t.current ? "page" : null, onclick: tabGo, text: t.label })),
    phone || !period.some(Boolean) ? null : el("div", { class: "kit-tabs-side" }, period));
  const top = el("div", { class: "top kit-top" },
    kitHeader({ tool: TOOL_ID, lang: LANG, person: S.token ? S.name : null, sections: tabs.map(({ href, label, current }) => ({ href, label, current })),
      switches: () => [r === "inputs" || r === "my" || r === "managers" || r === "rules" ? null : curSwitch()].filter(Boolean),   // the inputs are always in so'm; "My performance" shows both; a manager's card has its own currency; the rules show no money
      onLang: (l) => { if (LANG !== l) setLang(l); }, onLock: lockNow, beforeLeave: () => saveEnds().then((ok) => { if (ok) dropTyping(); return ok; }) }),
    tabs.length ? nav : null);
  const bar = phone && period.some(Boolean) ? el("div", { class: "period-bar", id: "period-bar" }, period) : null;
  return [top, bar].filter(Boolean);
}
// The page could not open: the person stays signed in, with the reason and Try again.
function renderStart(main) {
  if (S.startErr) main.append(el("section", { class: "screen", id: "screen-start" }, el("h1", { class: "title", text: toolName(true) }),
    el("p", { class: "notice", role: "alert", id: "start-err" }, tr(S.startErr) + " ", el("button", { type: "button", class: "btn", id: "start-again", onclick: start, text: tr("Try again") }))));
}

/* -------------------------------------------------------------------- gate */
// Who is signed in and what they may see, the months there are, and then the screen the address names. Without an answer
// nothing is thrown away: the reason and Try again (renderStart). A session that has ended, or no right left: the sign-in.
async function start() {
  S.startErr = null; S.ready = false;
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
  S.span = null; S.form = null; S.pay = null; S.ruleForm = null; S.inMonth = null;
  S.monthDoc = null; S.yearDoc = null; S.brandDoc = null; S.inDoc = null; S.rulesDoc = null;
  saveNow = null; wayOut++;
  kitMenuClose();
  document.querySelectorAll(".modal-wrap, .chart-tip, #toast-stay").forEach((n) => n.remove());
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

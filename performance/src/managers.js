/* ===========================================================================
   Managers: one scorecard per manager per month (action managers → perf_managers).
   Only for a holder of the managers' right (S.tabs.managers): for anyone else the
   tab is not drawn, the address falls back and nothing is asked for; the service
   and the database refuse them whatever the page does.
   A card is made of lines the administrator types in: sell-out against the store
   target (bands), the month's discount under a ceiling, and a yes / no KPI counted
   from the tickets or typed by hand. Every amount, threshold and name is data on
   the card; nothing of a scheme is in this file. A card with no lines stands for
   "KPIs not yet confirmed".
   The card is edited in a form that takes the screen; saving asks first (the
   kit's confirm lists what changes), and the unsaved-typing guard covers the form.
   ========================================================================= */
Object.assign(RU, {
  "Target": "Цель",
  "Managers": "Руководители",
  "This account does not have access to the managers' KPIs.": "У этой учётной записи нет доступа к KPI руководителей.",
  "Loading the cards…": "Загружаю карточки…",
  "No cards for this month yet.": "На этот месяц карточек пока нет.",
  "This month is still running. The figures are so far.": "Месяц ещё идёт. Цифры — на сегодня.",
  "Add a card": "Добавить карточку", "Person": "Сотрудник", "Choose a person": "Выберите сотрудника",
  "Everyone has a card this month.": "В этом месяце карточка есть у всех.",
  "Edit card": "Изменить карточку", "Delete card": "Удалить карточку",
  "KPIs not yet confirmed.": "KPI пока не согласованы.",
  "Line": "Показатель", "Actual": "Факт", "Result": "Результат", "Payout": "Выплата",
  "Subtotal": "Сумма по строкам",
  "The whole month is counted.": "Засчитан весь месяц.",
  "Counted from {from}: {days} of {n} days": "Засчитано с {from}: {days} из {n} дн.",
  "Counted to {to}: {days} of {n} days": "Засчитано по {to}: {days} из {n} дн.",
  "Counted from {from} to {to}: {days} of {n} days": "Засчитано с {from} по {to}: {days} из {n} дн.",
  "Sell-out": "Выполнение плана продаж", "Discount ratio": "Доля скидок", "KPI of the month": "KPI месяца",
  "Net retail sales against the store target, whole month": "Чистые розничные продажи к плану магазина, за весь месяц",
  "The month's retail discount, whole month": "Розничная скидка за месяц, за весь месяц",
  "Clients won back, from the tickets": "Возвращённые клиенты, по чекам",
  "New clients, from the tickets": "Новые клиенты, по чекам",
  "Typed by hand": "Вводится вручную",
  "{p} of target": "{p} от плана", "{a} of {b}": "{a} из {b}",
  "from {p}: {v}": "от {p}: {v}", "up to {p}": "не выше {p}",
  "Band from {p}": "Ступень от {p}", "Under the first band": "Ниже первой ступени", "No store target set": "План магазина не задан",
  "Met": "Выполнено", "Not met": "Не выполнено", "No sales yet": "Продаж пока нет", "Not typed yet": "Пока не введено",
  "Note": "Примечание",
  "Delete the card of {name} for {month}?": "Удалить карточку: {name}, {month}?",
  "The card and its lines are removed.": "Карточка и её строки будут удалены.",
  "Card deleted.": "Карточка удалена.",
  // the database's own sentences a person can meet (two people editing at once)
  "This person already has a card for this month.": "У этого сотрудника уже есть карточка на этот месяц.",
  "This card has changed since the page was opened. Open the month again.": "Карточка изменилась с момента открытия страницы. Откройте месяц заново.",
  "That card was not found. Open the month again.": "Карточка не найдена. Откройте месяц заново.",
  "That person is switched off.": "Этот сотрудник отключён.",
  // the form
  "Edit card: {name}": "Карточка: {name}", "New card: {name}": "Новая карточка: {name}",
  "The card": "Карточка",
  "Currency of the amounts": "Валюта сумм", "For example USD.": "Например, USD.",
  "First day counted": "Первый засчитанный день", "Last day counted": "Последний засчитанный день",
  "Leave empty to count from the 1st. A later day scales the total by days.": "Оставьте пустым, чтобы считать с 1-го числа. При более поздней дате итог уменьшается по дням.",
  "Leave empty to count to the end of the month.": "Оставьте пустым, чтобы считать до конца месяца.",
  "Paid": "Выплачено", "What was paid for this month. Leave empty until it is paid.": "Сколько выплачено за этот месяц. Оставьте пустым до выплаты.",
  "Stores measured": "Магазины в расчёте",
  "Lines": "Строки",
  "A card saved with no lines shows \"KPIs not yet confirmed\".": "Карточка без строк показывается как «KPI пока не согласованы».",
  "Line {n}": "Строка {n}", "Kind of line": "Вид строки",
  "Sell-out against the store target": "Выполнение плана магазина", "Discount ratio under a ceiling": "Доля скидок не выше порога", "KPI of the month, yes or no": "KPI месяца, да или нет",
  "Name": "Название", "Name in Russian": "Название по-русски", "Optional.": "Необязательно.", "Name of the KPI": "Название KPI",
  "Pays the amount of the highest band reached. Measured on the whole month.": "Выплачивается сумма самой высокой достигнутой ступени. Считается за весь месяц.",
  "From, % of target": "От, % плана", "Pays": "Выплата", "Add a band": "Добавить ступень", "Remove band": "Убрать ступень", "Band {n}": "Ступень {n}",
  "Amount paid": "Сумма выплаты",
  "Highest discount, %": "Скидка не выше, %", "Pays in full at this discount or under it. Nothing above.": "Выплачивается полностью при этой скидке или ниже. Выше — ничего.",
  "Pays in full when the count reaches the target. Otherwise nothing.": "Выплачивается полностью, когда количество достигает цели. Иначе — ничего.",
  "How it is counted": "Как считается",
  "From": "С", "To": "По", "Leave empty for the whole month.": "Оставьте пустым — весь месяц.",
  "Count so far": "Количество на сегодня", "Type the count yourself. Empty: not known yet.": "Введите количество сами. Пусто — пока неизвестно.",
  "Remove line": "Убрать строку", "Add a line": "Добавить строку", "A card can have at most 8 lines.": "В карточке не больше 8 строк.",
  "Save card": "Сохранить карточку",
  "{name} has no card last month.": "В прошлом месяце карточки не было: {name}.",
  "Copied from {m}. Check the dates, then save.": "Скопировано из месяца {m}. Проверьте даты и сохраните.",
  "Check the fields marked.": "Проверьте отмеченные поля.",
  "Save the card of {name}?": "Сохранить карточку: {name}?", "Add a card for {name}?": "Добавить карточку: {name}?",
  "The payout is worked out again at once.": "Выплата пересчитается сразу.",
  "Card": "Карточка", "removed": "убрана", "start of the month": "начало месяца", "end of the month": "конец месяца",
  "{v} when {p} or under": "{v} при {p} или ниже", "{v} for {n}": "{v} за {n}", "counted so far: {n}": "на сегодня: {n}",
  "whole month": "весь месяц",
});

const MGR_MAX_LINES = 8, MGR_MAX_BANDS = 6;

/* S.mgr: { month: "YYYY-MM", doc, err, busy, form }. A newer request wins: an answer for a month no longer chosen is dropped. */
let mgrSeq = 0;
function mgrToday() { const t = tashkentDay(new Date().toISOString()); return t.y + "-" + String(t.m).padStart(2, "0"); }
// The months to choose from: from the first month with tickets to one month ahead, like Inputs.
function mgrRange() {
  const now = mgrToday();
  if (!S.span) return { first: now, last: addMonths(now, 1) };
  return { first: S.span.first < now ? S.span.first : now, last: inputsLast() };
}
function mgrState() {
  if (!S.mgr) {
    const r = mgrRange(), now = mgrToday();
    S.mgr = { month: now >= r.first && now <= r.last ? now : (S.span ? S.span.last : now), doc: null, err: null, busy: false, form: null };
  }
  return S.mgr;
}
async function mgrLoad() {
  if (S.locked || !S.tabs.managers) return;
  const st = mgrState(), seq = ++mgrSeq, m = st.month;
  st.busy = true; st.err = null;
  if (route().name === "managers") renderAll();
  try {
    const d = await api("managers", { month: m });
    if (seq !== mgrSeq || S.locked || S.mgr !== st) return;
    st.doc = d;
  } catch (e) {
    if (seq !== mgrSeq || S.locked || S.mgr !== st) return;
    st.err = e.message; st.doc = null;
  }
  st.busy = false;
  if (route().name === "managers") renderAll();
}
// The tab was opened: the cards are asked for again (the sales behind them move during the month).
function mgrOpen() { if (S.tabs.managers) { mgrState().form = null; mgrLoad(); } }
function mgrSetMonth(m) {
  const st = mgrState(), r = mgrRange();
  if (S.locked || !m || m === st.month || m < r.first || m > r.last) return;
  if (typingDirty()) { leaveThen(() => mgrSetMonth(m)); const s = $("#mgr-month-select"); if (s) s.value = st.month; return; }
  st.month = m; st.doc = null; st.form = null;
  mgrLoad();
}
function mgrMonthPicker() {
  if (!S.tabs.managers) return null;
  const st = mgrState(), r = mgrRange(), months = [];
  for (let m = r.last; m >= r.first; m = addMonths(m, -1)) months.push(m);
  const sel = el("select", { id: "mgr-month-select", "aria-label": tr("Month"), onchange: () => mgrSetMonth(sel.value) },
    months.map((m) => el("option", { value: m, selected: m === st.month ? true : null, text: monthName(m) })));
  return el("div", { class: "month-picker" },
    el("button", { type: "button", class: "btn", id: "mgr-month-prev", "aria-label": tr("Previous month"), disabled: st.month <= r.first ? true : null, onclick: () => mgrSetMonth(addMonths(st.month, -1)), text: "‹" }),
    sel,
    el("button", { type: "button", class: "btn", id: "mgr-month-next", "aria-label": tr("Next month"), disabled: st.month >= r.last ? true : null, onclick: () => mgrSetMonth(addMonths(st.month, 1)), text: "›" }));
}

/* ----------------------------------------------------------------- words */
const mgrDec = (s) => (LANG === "ru" ? String(s).replace(".", ",") : String(s));
// An amount in the card's own currency: "USD 410".
const mgrMoney = (n, cur) => (num(n) === null ? "—" : cur + " " + fmtUZS(n));
// A percentage held as a number of per cent (4.76), and one held as a ratio (0.85), as typed: no padding zeros.
const mgrPct = (p) => (num(p) === null ? "—" : mgrDec(Math.round(Number(p) * 100) / 100) + "%");
const mgrRatio = (r) => (num(r) === null ? "—" : mgrPct(Number(r) * 100));
const MGR_KIND = { sellout: "Sell-out", discount: "Discount ratio", kpi: "KPI of the month" };
const MGR_COUNT = { recaptured: "Clients won back, from the tickets", new: "New clients, from the tickets", manual: "Typed by hand" };
// A line's name: the one typed (Russian when there is one and the page is in Russian), else the kind's own.
function mgrLineName(l) { return (LANG === "ru" && l.label_ru) || l.label || tr(MGR_KIND[l.kind] || "Line"); }
// One line of a card in a sentence, for the confirm: what it pays and when.
function mgrLineSummary(l, cur) {
  const c = l.config || {}, name = l.label && l.label_ru ? l.label + " / " + l.label_ru : mgrLineName(l);
  if (l.kind === "sellout") return name + ": " + (c.bands || []).map((b) => tr("from {p}: {v}", { p: mgrRatio(b.from), v: mgrMoney(b.pays, cur) })).join("; ");
  if (l.kind === "discount") return name + ": " + tr("{v} when {p} or under", { v: mgrMoney(c.amount, cur), p: mgrPct(c.max_pct) });
  return name + ": " + tr("{v} for {n}", { v: mgrMoney(c.amount, cur), n: fmtNum(c.target) }) + " · " + tr(MGR_COUNT[c.count] || "")
    + " · " + (c.from || c.to ? (c.from ? fmtDate(c.from) : tr("start of the month")) + " – " + (c.to ? fmtDate(c.to) : tr("end of the month")) : tr("whole month"))
    + (c.count === "manual" && num(c.actual_manual) !== null ? " · " + tr("counted so far: {n}", { n: fmtNum(c.actual_manual) }) : "");
}

/* ------------------------------------------------------------------ the form
   S.mgr.form holds what is typed, as text: { card_id, person_id, name, currency, start, end, stores, note, paid,
   lines: [{ kind, label, label_ru, amount, max_pct, bands: [{ from, pays }], target, count, from, to, actual }], was, busy, err, said }.
   "was" is the form as it was opened, to tell whether anything is typed. */
const mgrText = (v) => (v === null || v === undefined ? "" : String(v));
const mgrBlankLine = (kind) => ({ kind, label: "", label_ru: "", amount: "", max_pct: "", bands: [{ from: "", pays: "" }], target: "", count: "recaptured", from: "", to: "", actual: "" });
function mgrLineForm(l) {
  const c = l.config || {}, f = mgrBlankLine(l.kind);
  f.label = mgrText(l.label); f.label_ru = mgrText(l.label_ru);
  if (l.kind === "sellout") f.bands = (c.bands || []).map((b) => ({ from: mgrText(Math.round(Number(b.from) * 10000) / 100), pays: mgrText(b.pays) }));
  else f.amount = mgrText(c.amount);
  if (l.kind === "discount") f.max_pct = mgrText(c.max_pct);
  if (l.kind === "kpi") { f.target = mgrText(c.target); f.count = c.count || "recaptured"; f.from = mgrText(c.from); f.to = mgrText(c.to); f.actual = mgrText(c.actual_manual); }
  return f;
}
const mgrKey = (f) => JSON.stringify([f.currency, f.start, f.end, f.stores, f.note, f.paid, f.lines]);
function mgrFormOf(card, person) {
  const st = mgrState(), one = st.doc && st.doc.stores && st.doc.stores.length ? [st.doc.stores[0].store_id] : [1];
  const f = card
    ? { card_id: card.card_id, person_id: card.person_id, name: card.name, currency: card.currency || "USD", start: mgrText(card.start_date), end: mgrText(card.end_date),
        stores: (card.stores || one).slice(), note: mgrText(card.note), paid: num(card.paid) === null ? "" : String(Math.round(num(card.paid))), lines: (card.lines || []).map(mgrLineForm) }
    : { card_id: null, person_id: person.person_id, name: person.name, currency: "USD", start: "", end: "", stores: one, note: "", paid: "", lines: [] };
  f.was = mgrKey(f); f.busy = false; f.err = null; f.said = null; f.fresh = !card;
  return f;
}
// Something is typed in the form and not saved (ui/unsaved.js asks before every way out while it is).
function mgrDirty() {
  const f = S.mgr && S.mgr.form;
  return !!f && S.tabs.managers && route().name === "managers" && mgrKey(f) !== f.was;
}
function mgrFocus(id) { const n = document.getElementById(id); if (n) n.focus(); }
function mgrEdit(card, person) {
  const st = mgrState();
  if (st.busy || S.locked) return;
  st.form = mgrFormOf(card, person);
  renderAll();
  mgrFocus("mgr-f-currency");
}
function mgrCloseForm() {
  const st = mgrState(), f = st.form;
  if (!f) return;
  st.form = null;
  renderAll();
  mgrFocus(f.card_id ? "mgr-edit-" + f.card_id : "mgr-add");
}
// Cancel, and Escape: straight out with nothing typed, else after the unsaved question.
function mgrCancel() {
  const f = S.mgr && S.mgr.form;
  if (!f || f.busy) return;
  if (!mgrDirty()) { mgrCloseForm(); return; }
  kitUnsavedAsk(LANG).then((ok) => { if (ok && S.mgr && S.mgr.form === f) mgrCloseForm(); });
}
// The form is drawn again after a line or a band is added or taken away; the focus goes to what follows.
function mgrRedraw(focusId) { const f = S.mgr && S.mgr.form; if (f) { f.err = null; f.said = null; } renderAll(); if (focusId) mgrFocus(focusId); }

// "Copy last month": the lines, the currency and the stores of this person's card of the month before. The dates of a
// KPI, a count typed by hand, the days counted and "Paid" belong to that month and are not carried.
async function mgrCopyPrev() {
  const st = mgrState(), f = st.form;
  if (!f || f.busy || S.locked) return;
  const prev = addMonths(st.month, -1);
  f.busy = true; f.err = null; f.said = null;
  renderAll();
  try {
    const d = await api("managers", { month: prev });
    if (S.locked || !S.mgr || S.mgr.form !== f) return;
    f.busy = false;
    const card = (d.cards || []).find((c) => c.person_id === f.person_id);
    if (!card) { f.err = tr("{name} has no card last month.", { name: f.name }); renderAll(); mgrFocus("mgr-copy"); return; }
    f.currency = card.currency || f.currency;
    const known = (st.doc.stores || []).map((s) => s.store_id), stores = (card.stores || []).filter((s) => known.includes(s));
    if (stores.length) f.stores = stores;
    f.lines = (card.lines || []).map((l) => { const x = mgrLineForm(l); x.from = ""; x.to = ""; x.actual = ""; return x; });
    f.start = ""; f.end = ""; f.paid = "";
    f.said = tr("Copied from {m}. Check the dates, then save.", { m: monthName(prev) });
    renderAll();
    mgrFocus("mgr-copy");
  } catch (e) {
    if (S.locked || !S.mgr || S.mgr.form !== f) return;
    f.busy = false; f.err = e.message;
    renderAll();
  }
}

// Typed text → a number with at most `decimals` decimals (a comma or a dot), zero or more. → { value | null, invalid }
function mgrReadNum(s, decimals, max) {
  const t = String(s === null || s === undefined ? "" : s).trim().replace(",", ".");
  if (!t) return { value: null, invalid: false };
  if (!new RegExp("^\\d{1,13}" + (decimals ? "(\\.\\d{1," + decimals + "})?" : "") + "$").test(t) || Number(t) > max) return { value: null, invalid: true };
  return { value: Number(t), invalid: false };
}
// The form → the card as the service takes it, and the ids of the boxes that cannot be read.
function mgrRead(f, month) {
  const bad = [], need = (id, r, required) => { if (r.invalid || (required && r.value === null)) bad.push(id); return r.value; };
  const inMonth = (d) => !d || (/^\d{4}-\d{2}-\d{2}$/.test(d) && d.slice(0, 7) === month);
  const card = { month, person_id: f.person_id, currency: f.currency.trim() || "USD", start_date: f.start || null, end_date: f.end || null,
    stores: f.stores.slice().sort((a, b) => a - b), note: f.note.trim() || null, paid: need("mgr-f-paid", readAmount(f.paid)), lines: [] };
  if (f.card_id) card.card_id = f.card_id;
  if (card.currency.length > 8) bad.push("mgr-f-currency");
  if (!inMonth(f.start)) bad.push("mgr-f-start");
  if (!inMonth(f.end)) bad.push("mgr-f-end");
  if (f.start && f.end && f.start > f.end) bad.push("mgr-f-start", "mgr-f-end");
  f.lines.forEach((l, i) => {
    const p = "mgr-l" + i + "-", label = l.label.trim() || null, label_ru = l.label_ru.trim() || null;
    let config;
    if (l.kind === "sellout") {
      let last = 0, paysLast = 0;
      config = { bands: l.bands.map((b, j) => {
        const from = need(p + "b" + j + "-from", mgrReadNum(b.from, 2, 1000), true), pays = need(p + "b" + j + "-pays", readAmount(b.pays), true);
        if (from !== null && from <= last) bad.push(p + "b" + j + "-from");          // above 0, and each band higher than the one before
        if (from !== null) last = from;
        if (pays !== null && pays < paysLast) bad.push(p + "b" + j + "-pays");       // a band never pays less than the band under it
        if (pays !== null) paysLast = pays;
        return { from: from === null ? null : Math.round(from * 100) / 10000, pays };
      }) };
    } else if (l.kind === "discount") {
      config = { amount: need(p + "amount", readAmount(l.amount), true), max_pct: need(p + "max", mgrReadNum(l.max_pct, 2, 100), true) };
    } else {
      if (!label) bad.push(p + "label");
      const target = need(p + "target", mgrReadNum(l.target, 0, 1000000), true);
      if (target !== null && target < 1) bad.push(p + "target");
      if (!inMonth(l.from)) bad.push(p + "from");
      if (!inMonth(l.to)) bad.push(p + "to");
      if (l.from && l.to && l.from > l.to) bad.push(p + "from", p + "to");
      config = { amount: need(p + "amount", readAmount(l.amount), true), target, count: l.count, from: l.from || null, to: l.to || null,
        actual_manual: l.count === "manual" ? need(p + "actual", mgrReadNum(l.actual, 0, 1000000)) : null };
    }
    card.lines.push({ kind: l.kind, label, label_ru, config });
  });
  return { card, bad };
}
// A card on file in the same shape, to tell what a save changes.
function mgrStored(c) {
  return { currency: c.currency, start_date: c.start_date || null, end_date: c.end_date || null, stores: (c.stores || []).slice().sort((a, b) => a - b), note: c.note || null,
    paid: num(c.paid), lines: (c.lines || []).map((l) => { const k = l.config || {};
      return { kind: l.kind, label: l.label || null, label_ru: l.label_ru || null,
        config: l.kind === "sellout" ? { bands: (k.bands || []).map((b) => ({ from: Number(b.from), pays: Number(b.pays) })) }
          : l.kind === "discount" ? { amount: Number(k.amount), max_pct: Number(k.max_pct) }
          : { amount: Number(k.amount), target: Number(k.target), count: k.count, from: k.from || null, to: k.to || null, actual_manual: k.count === "manual" ? num(k.actual_manual) : null } }; }) };
}
// What the save changes, for the confirm: one row per field of the card and per line.
function mgrChanges(old, card, doc) {
  const rows = [], cur = card.currency, day = (d, none) => (d ? fmtDate(d) : tr(none));
  const storeNames = (ids) => ids.map((id) => ((doc.stores || []).find((s) => s.store_id === id) || {}).name || String(id)).join(", ");
  if (!old) rows.push({ label: tr("Card"), becomes: card.lines.length ? monthName(card.month) : tr("KPIs not yet confirmed.") });
  const o = old || { currency: "USD", start_date: null, end_date: null, stores: card.stores, note: null, paid: null, lines: [] };
  if (o.currency !== cur) rows.push({ label: tr("Currency of the amounts"), was: old ? o.currency : "", becomes: cur });
  if (o.start_date !== card.start_date) rows.push({ label: tr("First day counted"), was: day(o.start_date, "start of the month"), becomes: day(card.start_date, "start of the month") });
  if (o.end_date !== card.end_date) rows.push({ label: tr("Last day counted"), was: day(o.end_date, "end of the month"), becomes: day(card.end_date, "end of the month") });
  if (JSON.stringify(o.stores) !== JSON.stringify(card.stores)) rows.push({ label: tr("Stores measured"), was: storeNames(o.stores), becomes: storeNames(card.stores) });
  for (let i = 0; i < Math.max(o.lines.length, card.lines.length); i++) {
    const a = o.lines[i], b = card.lines[i];
    if (JSON.stringify(a || null) === JSON.stringify(b || null)) continue;
    rows.push({ label: tr("Line {n}", { n: i + 1 }), was: a ? mgrLineSummary(a, o.currency) : "", becomes: b ? mgrLineSummary(b, cur) : tr("removed") });
  }
  if (o.paid !== card.paid) rows.push({ label: tr("Paid"), was: old ? mgrMoney(o.paid, o.currency) : "", becomes: mgrMoney(card.paid, cur) });
  if (o.note !== card.note) rows.push({ label: tr("Note"), was: o.note || (old ? "—" : ""), becomes: card.note || "—" });
  return rows;
}
async function mgrSave() {
  const st = mgrState(), f = st.form, month = st.month;
  if (!f || f.busy || S.locked || !st.doc) return;
  const { card, bad } = mgrRead(f, month);
  if (bad.length) {
    f.err = tr("Check the fields marked."); f.said = null;
    renderAll();
    bad.forEach((id, k) => { const n = document.getElementById(id); markInvalid(n, true); if (n && !k) n.focus(); });
    return;
  }
  const onFile = f.card_id ? (st.doc.cards || []).find((c) => c.card_id === f.card_id) : null;
  const changes = mgrChanges(onFile ? mgrStored(onFile) : null, card, st.doc);
  if (!changes.length) { f.err = null; renderAll(); toast(tr("Nothing has changed.")); return; }
  // money: the kit's confirm lists what changes before anything is sent
  const yes = await kitConfirm({ title: tr(onFile ? "Save the card of {name}?" : "Add a card for {name}?", { name: f.name }), body: tr("The payout is worked out again at once."),
    changes, ok: tr("Save card"), lang: LANG });
  if (!yes || S.locked || !S.tabs.managers || !S.mgr || S.mgr.form !== f || f.busy || st.month !== month) return;
  f.busy = true; f.err = null; f.said = null;
  renderAll();
  try {
    const d = await api("save_manager_card", { card });
    if (S.locked || S.mgr !== st || st.form !== f) return;
    mgrSeq++; st.doc = d; st.busy = false; st.err = null; st.form = null;
    renderAll();
    const saved = (d.cards || []).find((c) => c.person_id === f.person_id);
    mgrFocus(saved ? "mgr-edit-" + saved.card_id : "mgr-add");
    toast(tr("Saved."));
  } catch (e) {
    if (S.locked || S.mgr !== st || st.form !== f) return;
    f.busy = false; f.err = e.message;
    renderAll();
  }
}
async function mgrDelete(card) {
  const st = mgrState(), month = st.month;
  if (st.busy || S.locked) return;
  const yes = await kitConfirm({ title: tr("Delete the card of {name} for {month}?", { name: card.name, month: monthName(month) }), body: tr("The card and its lines are removed."),
    ok: tr("Delete card"), danger: true, lang: LANG });
  if (!yes || S.locked || !S.tabs.managers || S.mgr !== st || st.month !== month || st.busy || st.form) return;
  st.busy = true;
  renderAll();
  try {
    const d = await api("delete_manager_card", { card_id: card.card_id });
    if (S.locked || S.mgr !== st) return;
    mgrSeq++; st.doc = d; st.busy = false; st.err = null;
    renderAll();
    mgrFocus("mgr-add-person");
    toast(tr("Card deleted."));
  } catch (e) {
    if (S.locked || S.mgr !== st) return;
    st.busy = false;
    renderAll();
    toast(e.message, true);
  }
}

function mgrFormEl(st) {
  const f = st.form, off = f.busy ? true : null, first = st.month + "-01", lastDay = st.month + "-" + String(new Date(Date.UTC(Number(st.month.slice(0, 4)), Number(st.month.slice(5, 7)), 0)).getUTCDate()).padStart(2, "0");
  const hint = (id, text) => el("span", { class: "small mgr-hint", id, text: tr(text) });
  // one labelled box: what is typed goes straight into the form's state; a hint, when there is one, is read with the box
  const box = (id, label, obj, key, attrs, hintText, cls) => el("label", { class: "field" + (cls ? " " + cls : ""), for: id }, el("span", { class: "lbl", text: tr(label) }),
    el("input", Object.assign({ type: "text", id, autocomplete: "off", value: obj[key], disabled: off, "aria-describedby": hintText ? id + "-hint" : null,
      oninput: (e) => { obj[key] = e.target.value; markInvalid(e.target, false); } }, attrs || {})),
    hintText ? hint(id + "-hint", hintText) : null);
  const amount = { inputmode: "numeric", class: "mgr-num", maxlength: "16" }, pct = { inputmode: "decimal", class: "mgr-num", maxlength: "7" }, whole = { inputmode: "numeric", class: "mgr-num", maxlength: "7" };
  const date = { type: "date", min: first, max: lastDay };
  const stores = (st.doc.stores || []).length > 1 ? el("fieldset", { class: "mgr-stores", id: "mgr-f-stores" }, el("legend", { class: "lbl", text: tr("Stores measured") }),
    st.doc.stores.map((s) => el("label", { class: "mgr-tick" }, el("input", { type: "checkbox", value: String(s.store_id), checked: f.stores.includes(s.store_id) ? true : null, disabled: off,
      onchange: (e) => { f.stores = e.target.checked ? f.stores.concat(s.store_id) : f.stores.filter((x) => x !== s.store_id);
        if (!f.stores.length) { f.stores = [s.store_id]; e.target.checked = true; } } }), " ", s.name))) : null;

  const lineEl = (l, i) => {
    const p = "mgr-l" + i + "-";
    const kind = el("select", { id: p + "kind", disabled: off, onchange: () => { l.kind = kind.value; mgrRedraw(p + "kind"); } },
      [["sellout", "Sell-out against the store target"], ["discount", "Discount ratio under a ceiling"], ["kpi", "KPI of the month, yes or no"]].map(([v, t]) => el("option", { value: v, selected: l.kind === v ? true : null, text: tr(t) })));
    const parts = [el("div", { class: "mgr-grid" },
      el("label", { class: "field", for: p + "kind" }, el("span", { class: "lbl", text: tr("Kind of line") }), kind),
      box(p + "label", l.kind === "kpi" ? "Name of the KPI" : "Name", l, "label", { maxlength: "80", placeholder: l.kind === "kpi" ? null : tr(MGR_KIND[l.kind]) }, l.kind === "kpi" ? null : "Optional."),
      box(p + "label-ru", "Name in Russian", l, "label_ru", { maxlength: "80" }, "Optional."))];
    if (l.kind === "sellout") {
      parts.push(el("p", { class: "small mgr-how", text: tr("Pays the amount of the highest band reached. Measured on the whole month.") }),
        el("div", { class: "mgr-bands" }, l.bands.map((b, j) => el("div", { class: "mgr-band", role: "group", "aria-label": tr("Band {n}", { n: j + 1 }) },
          box(p + "b" + j + "-from", "From, % of target", b, "from", pct), box(p + "b" + j + "-pays", "Pays", b, "pays", amount),
          el("button", { type: "button", class: "btn mgr-band-remove", "aria-label": tr("Remove band") + " " + (j + 1), disabled: off || l.bands.length < 2 ? true : null,
            onclick: () => { l.bands.splice(j, 1); mgrRedraw(p + "band-add"); }, text: tr("Remove") })))),
        el("button", { type: "button", class: "btn", id: p + "band-add", disabled: off || l.bands.length >= MGR_MAX_BANDS ? true : null,
          onclick: () => { l.bands.push({ from: "", pays: "" }); mgrRedraw(p + "b" + (l.bands.length - 1) + "-from"); }, text: tr("Add a band") }));
    } else if (l.kind === "discount") {
      parts.push(el("div", { class: "mgr-grid" }, box(p + "amount", "Amount paid", l, "amount", amount),
        box(p + "max", "Highest discount, %", l, "max_pct", pct, "Pays in full at this discount or under it. Nothing above.")));
    } else {
      const count = el("select", { id: p + "count", disabled: off, onchange: () => { l.count = count.value; mgrRedraw(p + "count"); } },
        Object.keys(MGR_COUNT).map((v) => el("option", { value: v, selected: l.count === v ? true : null, text: tr(MGR_COUNT[v]) })));
      parts.push(el("div", { class: "mgr-grid" }, box(p + "amount", "Amount paid", l, "amount", amount),
        box(p + "target", "Target", l, "target", whole, "Pays in full when the count reaches the target. Otherwise nothing."),
        el("label", { class: "field", for: p + "count" }, el("span", { class: "lbl", text: tr("How it is counted") }), count),
        l.count === "manual" ? box(p + "actual", "Count so far", l, "actual", whole, "Type the count yourself. Empty: not known yet.") : null,
        box(p + "from", "From", l, "from", date, "Leave empty for the whole month."), box(p + "to", "To", l, "to", date, "Leave empty for the whole month.")));
    }
    parts.push(el("button", { type: "button", class: "btn mgr-line-remove", id: p + "remove", "aria-label": tr("Remove line") + " " + (i + 1), disabled: off,
      onclick: () => { f.lines.splice(i, 1); mgrRedraw("mgr-line-add"); }, text: tr("Remove line") }));
    return el("fieldset", { class: "mgr-line", "data-line": String(i) }, el("legend", { class: "in-sub", text: tr("Line {n}", { n: i + 1 }) }), parts);
  };

  const full = f.lines.length >= MGR_MAX_LINES;
  return el("form", { id: "mgr-form", class: "mgr-form", novalidate: true, onsubmit: (ev) => { ev.preventDefault(); mgrSave(); },
    // Escape leaves the form like Cancel (an open list of choices keeps the key for itself)
    onkeydown: (ev) => { if (ev.key === "Escape" && !ev.defaultPrevented && ev.target.tagName !== "SELECT") { ev.preventDefault(); mgrCancel(); } } },
    el("h2", { class: "sec-title", text: tr("The card") }),
    el("div", { class: "mgr-grid" },
      box("mgr-f-currency", "Currency of the amounts", f, "currency", { maxlength: "8", spellcheck: "false", autocapitalize: "characters" }, "For example USD."),
      box("mgr-f-start", "First day counted", f, "start", date, "Leave empty to count from the 1st. A later day scales the total by days."),
      box("mgr-f-end", "Last day counted", f, "end", date, "Leave empty to count to the end of the month."),
      box("mgr-f-paid", "Paid", f, "paid", amount, "What was paid for this month. Leave empty until it is paid."),
      box("mgr-f-note", "Note", f, "note", { maxlength: "500" }, null, "mgr-wide")),
    stores,
    el("h2", { class: "sec-title", text: tr("Lines") }),
    el("p", { class: "small", id: "mgr-lines-how", text: tr("A card saved with no lines shows \"KPIs not yet confirmed\".") }),
    f.lines.map(lineEl),
    el("div", { class: "in-actions" },
      el("button", { type: "button", class: "btn", id: "mgr-line-add", disabled: off || full ? true : null,
        onclick: () => { f.lines.push(mgrBlankLine(f.lines.some((x) => x.kind === "sellout") ? (f.lines.some((x) => x.kind === "discount") ? "kpi" : "discount") : "sellout")); mgrRedraw("mgr-l" + (f.lines.length - 1) + "-kind"); }, text: tr("Add a line") }),
      el("button", { type: "button", class: "btn", id: "mgr-copy", disabled: off, onclick: mgrCopyPrev, text: tr("Copy last month") }),
      full ? el("span", { class: "small", text: tr("A card can have at most 8 lines.") }) : null),
    el("p", { class: "small", id: "mgr-said", role: "status", hidden: f.said ? null : true, text: f.said || "" }),
    el("p", { class: "form-err", id: "mgr-err", role: "alert", hidden: f.err ? null : true, text: f.err || "" }),
    el("div", { class: "in-actions mgr-save-row" },
      el("button", { type: "submit", class: "btn primary", id: "mgr-save", disabled: off, text: f.busy ? tr("Saving…") : tr("Save card") }),
      el("button", { type: "button", class: "btn", id: "mgr-cancel", disabled: off, onclick: mgrCancel, text: tr("Cancel") })));
}

/* ------------------------------------------------------------------ a card */
function mgrCardEl(c, st) {
  const cur = c.currency, off = st.busy ? true : null;
  const box = el("article", { class: "mgr-card", id: "mgr-card-" + c.card_id, "data-person": c.person_id }, el("h2", { class: "sec-title", text: c.name }));
  const actions = el("div", { class: "in-actions" },
    el("button", { type: "button", class: "btn", id: "mgr-edit-" + c.card_id, "aria-label": tr("Edit card") + ": " + c.name, disabled: off, onclick: () => mgrEdit(c), text: tr("Edit card") }),
    el("button", { type: "button", class: "btn", id: "mgr-delete-" + c.card_id, "aria-label": tr("Delete card") + ": " + c.name, disabled: off, onclick: () => mgrDelete(c), text: tr("Delete card") }));
  if (c.placeholder) {
    box.append(el("p", { class: "notice mgr-none", text: tr("KPIs not yet confirmed.") }));
    if (c.note) box.append(el("p", { class: "small mgr-note", text: tr("Note") + ": " + c.note }));
    box.append(actions);
    return box;
  }
  const two = (main, sub) => [el("span", { class: "num", text: main }), sub ? el("span", { class: "small mgr-sub", text: sub }) : null];
  const row = (l) => {
    const k = l.config || {};
    let what, actual, target, result;
    if (l.kind === "sellout") {
      what = tr("Net retail sales against the store target, whole month");
      actual = l.result === "no_target" ? two(fmtUZS(l.actual) + " " + tr("so'm")) : two(tr("{p} of target", { p: mgrRatio(l.attainment) }), tr("{a} of {b}", { a: fmtUZS(l.actual), b: fmtUZS(l.target) + " " + tr("so'm") }));
      target = (k.bands || []).map((b) => el("span", { class: "mgr-bandline num", text: tr("from {p}: {v}", { p: mgrRatio(b.from), v: mgrMoney(b.pays, cur) }) }));
      result = l.result === "band" ? tr("Band from {p}", { p: mgrRatio(l.band && l.band.from) }) : l.result === "not" ? tr("Under the first band") : tr("No store target set");
    } else if (l.kind === "discount") {
      what = tr("The month's retail discount, whole month");
      actual = two(num(l.actual) === null ? "—" : mgrDec(Number(l.actual).toFixed(2)) + "%");
      target = two(tr("up to {p}", { p: mgrPct(l.target) }));
      result = l.result === "met" ? tr("Met") : l.result === "not" ? tr("Not met") : tr("No sales yet");
    } else {
      what = tr(MGR_COUNT[k.count] || "") + " · " + fmtDate(l.from) + " – " + fmtDate(l.to);
      actual = two(num(l.actual) === null ? "—" : fmtNum(l.actual));
      target = two(fmtNum(l.target));
      result = l.result === "met" ? tr("Met") : l.result === "not" ? tr("Not met") : tr("Not typed yet");
    }
    const good = l.result === "met" || l.result === "band";
    return el("tr", { "data-kind": l.kind, "data-result": l.result },
      el("th", { scope: "row" }, el("span", { class: "mgr-name", text: mgrLineName(l) }), el("span", { class: "small mgr-sub", text: what })),
      el("td", { class: "r", "data-label": tr("Actual") }, el("span", { class: "mgr-cell" }, actual)),
      el("td", { class: "r", "data-label": tr("Target") }, el("span", { class: "mgr-cell" }, target)),
      el("td", { "data-label": tr("Result") }, el("span", { class: "tag" + (good ? " act" : ""), text: result })),
      el("td", { class: "r num", "data-label": tr("Payout"), text: mgrMoney(l.payout, cur) }));
  };
  const p = c.proration || {}, part = Number(p.days) < Number(p.days_in_month);
  const vars = { from: fmtDate(p.from), to: fmtDate(p.to), days: p.days, n: p.days_in_month };
  const counted = !part ? tr("The whole month is counted.")
    : c.start_date && c.end_date ? tr("Counted from {from} to {to}: {days} of {n} days", vars)
    : c.end_date ? tr("Counted to {to}: {days} of {n} days", vars) : tr("Counted from {from}: {days} of {n} days", vars);
  const sum = (cls, label, value) => el("div", { class: "mgr-sumrow " + cls }, el("span", { class: "lbl", text: tr(label) }), el("span", { class: "num", text: value }));
  box.append(
    el("div", { class: "table-wrap" }, el("table", { class: "tbl mgr-lines" },
      el("thead", {}, el("tr", {}, el("th", { scope: "col", text: tr("Line") }), el("th", { scope: "col", class: "r", text: tr("Actual") }), el("th", { scope: "col", class: "r", text: tr("Target") }),
        el("th", { scope: "col", text: tr("Result") }), el("th", { scope: "col", class: "r", text: tr("Payout") }))),
      el("tbody", {}, c.lines.map(row)))),
    el("div", { class: "mgr-sum" },
      sum("mgr-subtotal", "Subtotal", mgrMoney(c.subtotal, cur)),
      el("p", { class: "mgr-counted" + (part ? " part" : ""), text: counted }),
      sum("mgr-total", "Total", mgrMoney(c.total, cur)),
      sum("mgr-paid", "Paid", mgrMoney(c.paid, cur)),
      sum("mgr-diff", "Difference", num(c.difference) === null ? "—" : cur + " " + signedRaw(Number(c.difference)))),
    ...(c.note ? [el("p", { class: "small mgr-note", text: tr("Note") + ": " + c.note })] : []),
    actions);
  return box;
}

function renderManagers(main) {
  const st = mgrState(), d = st.doc;
  const sec = el("section", { class: "screen mgr", id: "screen-managers" },
    el("h1", { class: "title", id: "mgr-title", text: (st.form ? tr(st.form.card_id ? "Edit card: {name}" : "New card: {name}", { name: st.form.name }) : tr("Managers")) + " · " + monthName(st.month) }));
  main.append(sec);
  // nothing asked for yet (the tab was reached without the address changing): ask once this drawing is done
  if (!d && !st.busy && !st.err) { st.busy = true; queueMicrotask(mgrLoad); }
  if (st.err) {
    sec.append(el("p", { class: "notice", role: "alert", id: "mgr-load-err" }, st.err + " ",
      el("button", { type: "button", class: "btn", id: "mgr-retry", onclick: mgrLoad, text: tr("Try again") })));
    return;
  }
  if (!d) { sec.append(el("p", { class: "small", role: "status", id: "mgr-loading", text: tr("Loading the cards…") })); return; }
  if (st.form) { sec.append(mgrFormEl(st)); return; }

  if (!d.month_over) sec.append(el("p", { class: "small", id: "mgr-running", text: tr("This month is still running. The figures are so far.") }));
  const cards = d.cards || [];
  if (!cards.length) sec.append(el("p", { class: "notice", id: "mgr-empty", text: tr("No cards for this month yet.") }));
  sec.append(el("div", { class: "mgr-cards", id: "mgr-cards" }, cards.map((c) => mgrCardEl(c, st))));

  // "Add a card": a person who has none this month
  const free = (d.people || []).filter((p) => !cards.some((c) => c.person_id === p.person_id));
  const who = el("select", { id: "mgr-add-person", disabled: st.busy || !free.length ? true : null },
    el("option", { value: "", text: tr("Choose a person") }), free.map((p) => el("option", { value: p.person_id, text: p.name })));
  sec.append(el("form", { class: "mgr-add", id: "mgr-add-form", novalidate: true, onsubmit: (ev) => { ev.preventDefault();
      const p = free.find((x) => x.person_id === who.value);
      if (!p) { markInvalid(who, true); who.focus(); return; }
      mgrEdit(null, p); } },
    el("label", { class: "field", for: "mgr-add-person" }, el("span", { class: "lbl", text: tr("Person") }), who),
    el("button", { type: "submit", class: "btn", id: "mgr-add", disabled: st.busy || !free.length ? true : null, text: tr("Add a card") }),
    free.length ? null : el("span", { class: "small", text: tr("Everyone has a card this month.") })));
  who.addEventListener("change", () => markInvalid(who, false));
}

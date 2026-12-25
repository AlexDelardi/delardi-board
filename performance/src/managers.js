/* ===========================================================================
   Managers: one scorecard per manager per month (action managers → perf_managers).
   Only for a holder of the managers' right (S.tabs.managers): for anyone else the
   tab is not drawn, the address falls back and nothing is asked for; the service
   and the database refuse them whatever the page does.
   A card has one Bonus (the full amount if every KPI is met) and lines, each one
   rule of a fixed list with a weight: the share of the bonus it carries. The
   weights add up to 100%. Store target completion pays in up to three brackets
   (from a % of the plan, a % of the line); the other rules pay the line in full
   when met. Every amount, target and name is data on the card; nothing of a
   scheme is in this file. A card with no lines stands for "KPIs not yet confirmed".
   The card is edited in a form that takes the screen; saving asks first (the
   kit's confirm lists what changes), and the unsaved-typing guard covers the form.
   ========================================================================= */
Object.assign(RU, {
  "The card of {name} is not deleted.": "Карточка не удалена: {name}.",
  "Target": "Цель",
  "Managers": "Руководители",
  "This account does not have access to the managers' KPIs.": "У этой учётной записи нет доступа к KPI руководителей.",
  "Loading the cards…": "Загружаем карточки…",
  "No cards for this month yet.": "На этот месяц карточек пока нет.",
  "This month is still running. The figures are so far.": "Месяц ещё идёт. Цифры на сегодня.",
  "This month has not begun yet.": "Месяц ещё не начался.", "Not begun yet": "Ещё не начался",
  "Add a card": "Добавить карточку", "Person": "Сотрудник", "Choose a person": "Выберите сотрудника",
  "Everyone has a card this month.": "В этом месяце карточка есть у всех.",
  "Edit card": "Изменить карточку", "Delete card": "Удалить карточку",
  "KPIs not yet confirmed.": "KPI пока не согласованы.",
  "Line": "Показатель", "Actual": "Факт", "Result": "Результат",
  "Share of the bonus": "Доля бонуса", "Estimate": "Оценка",
  "{w} of the bonus": "{w} бонуса",
  "Subtotal": "Сумма по строкам",
  "Estimate so far": "Оценка на сегодня",
  "If every line is met": "Если всё выполнено",
  "The whole month is counted.": "Засчитан весь месяц.",
  "Counted from {from}: {days} of {n} days": "Засчитано с {from}: {days} из {n} дн.",
  "Counted to {to}: {days} of {n} days": "Засчитано по {to}: {days} из {n} дн.",
  "Counted from {from} to {to}: {days} of {n} days": "Засчитано с {from} по {to}: {days} из {n} дн.",
  // the rules
  "Store target completion": "Выполнение плана магазина", "Discount ratio": "Доля скидки", "Recaptured clients": "Возвращённые клиенты",
  "New buying clients": "Новые покупатели", "Manual KPI": "KPI вручную",
  "Net retail sales against the store plan, whole month": "Чистые розничные продажи к плану магазина, за весь месяц",
  "The month's retail discount, whole month": "Розничная скидка за месяц, за весь месяц",
  "Clients back after more than 250 days": "Клиенты, вернувшиеся после 250+ дней",
  "Clients on their first ticket": "Клиенты с первым чеком",
  "Typed by hand": "Вводится вручную",
  "{p} of plan": "{p} от плана", "{a} of {b}": "{a} из {b}",
  "from {p}: pays {q}": "от {p}: выплата {q}", "up to {p}": "не выше {p}",
  "Reached {p}: pays {q}": "Достигнуто {p}: выплата {q}", "Under the first bracket": "Ниже первой ступени", "No store target set": "План магазина не задан",
  "Met": "Выполнено", "Not met": "Не выполнено", "No sales yet": "Продаж пока нет", "Not typed yet": "Пока не введено",
  "Note": "Примечание", "Bonus": "Бонус",
  "Delete the card of {name} for {month}?": "Удалить карточку: {name}, {month}?",
  "The card and its lines are removed.": "Карточка и её строки будут удалены.",
  "The card and its lines are removed, with the record that {v} was paid.": "Карточка и её строки будут удалены вместе с записью о выплате: {v}.", "Only the record goes: the payment itself is not reversed.": "Удаляется только запись, сама выплата не отменяется.",
  "Card deleted.": "Карточка удалена.",
  // the database's own sentences a person can meet (two people editing at once)
  "This person already has a card for this month.": "У этого сотрудника уже есть карточка на этот месяц.",
  "This card has changed since the page was opened. Open the month again.": "Карточка изменилась с момента открытия страницы. Откройте месяц заново.",
  "That card was not found. Open the month again.": "Карточка не найдена. Откройте месяц заново.",
  "That person is switched off.": "Этот сотрудник отключён.",
  // what it refuses a card for: the page looks first, so these are met when the rules there have moved on
  "The card must be an object.": "Карточку не удалось прочитать.", "Say which month the card is for.": "Укажите, за какой месяц карточка.",
  "Choose the person the card is for.": "Выберите, для кого карточка.", "That person was not found.": "Этот сотрудник не найден.",
  "The currency and the note must be text.": "Валюта и примечание должны быть текстом.", "The currency is too long.": "Слишком длинное обозначение валюты.",
  "The days counted must be inside the month.": "Засчитанные дни должны быть внутри месяца.", "The first day counted cannot be after the last.": "Первый засчитанный день не может быть позже последнего.",
  "Choose at least one store.": "Выберите хотя бы один магазин.", "That store was not found.": "Этот магазин не найден.",
  "The note can be at most 500 characters.": "Примечание может быть не длиннее 500 знаков.", "The lines must be a list.": "Строки карточки не удалось прочитать.",
  "Type the bonus: the full amount if every KPI is met.": "Введите бонус: полную сумму, если выполнены все KPI.",
  "The weights must add up to 100%. Now they add up to {p}%.": "Веса должны в сумме давать 100%. Сейчас получается {p}%.",
  "Line {n}: {why}": "Строка {n}: {why}",
  "it must be an object.": "её не удалось прочитать.", "choose a rule.": "выберите правило.", "the name must be text.": "название должно быть текстом.", "the name can be at most 80 characters.": "название может быть не длиннее 80 знаков.",
  "give the line a weight above 0%.": "вес должен быть больше 0%.", "its settings are missing.": "не хватает настроек.", "add at least one step.": "добавьте хотя бы одну ступень.", "at most 3 steps.": "не больше 3 ступеней.",
  "a step must be an object.": "ступень не удалось прочитать.", "each step starts above 0% of the plan.": "каждая ступень начинается выше 0% плана.", "each step pays above 0% of the line.": "каждая ступень платит больше 0% строки.",
  "the steps must go up, each starting higher than the one before.": "ступени должны идти вверх: каждая начинается выше предыдущей.", "a step cannot pay less than the step under it.": "ступень не может платить меньше предыдущей.",
  "say the highest discount that still pays.": "укажите наибольшую скидку, при которой есть выплата.", "the target must be 1 or more.": "цель должна быть не меньше 1.", "give the manual KPI a name.": "дайте название KPI, который вводится вручную.",
  "the dates must be inside the month.": "даты должны быть внутри месяца.", "the first day cannot be after the last.": "первый день не может быть позже последнего.",
  // the form
  "Edit card: {name}": "Карточка: {name}", "New card: {name}": "Новая карточка: {name}",
  "The card": "Карточка",
  "Currency of the amounts": "Валюта сумм", "For example USD.": "Например, USD.",
  "The full amount if every KPI is met.": "Полная сумма, если выполнены все KPI.",
  "First day counted": "Первый засчитанный день", "Last day counted": "Последний засчитанный день",
  "Leave empty to count from the 1st. A later day scales the total by days.": "Оставьте пустым, чтобы считать с 1-го числа. При более поздней дате итог уменьшается по дням.",
  "Leave empty to count to the end of the month.": "Оставьте пустым, чтобы считать до конца месяца.",
  "Paid": "Выплачено", "What was paid for this month. Leave empty until it is paid.": "Сколько выплачено за этот месяц. Оставьте пустым до выплаты.",
  "Stores measured": "Магазины в расчёте",
  "Lines": "Строки",
  "A card saved with no lines shows \"KPIs not yet confirmed\".": "Карточка без строк показывается как «KPI пока не согласованы».",
  "Line {n}": "Строка {n}", "Rule": "Правило", "Weight, % of the bonus": "Вес, % бонуса",
  "Name": "Название", "Name in Russian": "Название по-русски", "Optional.": "Необязательно.", "Name of the KPI": "Название KPI",
  "The highest bracket reached pays its % of this line. Measured on the whole month against the store plan.": "Самая высокая достигнутая ступень платит свой % от этой строки. Считается за весь месяц к плану магазина.",
  "From, % of plan": "От, % плана", "Pays, % of this line": "Выплата, % строки", "Add a bracket": "Добавить ступень", "Remove bracket": "Убрать ступень", "Bracket {n}": "Ступень {n}",
  "Highest discount, %": "Скидка не выше, %", "Pays this line in full at this discount or under it. Nothing above.": "Строка выплачивается полностью при этой скидке или ниже. Если скидка выше, выплаты нет.",
  "Target, clients": "Цель, клиентов",
  "Clients back after more than 250 days without a ticket. Pays this line in full when the count reaches the target.": "Клиенты, вернувшиеся после более чем 250 дней без чека. Строка выплачивается полностью, когда количество достигает цели.",
  "Clients on their first ticket. Pays this line in full when the count reaches the target.": "Клиенты с первым чеком. Строка выплачивается полностью, когда количество достигает цели.",
  "Type the result yourself. Pays this line in full when it reaches the target.": "Введите результат сами. Строка выплачивается полностью, когда он достигает цели.",
  "From": "С", "To": "По", "Leave empty for the whole month.": "Оставьте пустым, чтобы считать весь месяц.",
  "Result so far": "Результат на сегодня", "Empty: not known yet.": "Оставьте пустым, если пока неизвестно.",
  "Weights add up to {p}.": "Веса в сумме дают {p}.",
  "Save is off until the weights add up to exactly 100%.": "Сохранить нельзя, пока веса не дадут ровно 100%.",
  "Remove line": "Убрать строку", "Add a line": "Добавить строку", "A card can have at most 8 lines.": "В карточке не больше 8 строк.",
  "Save card": "Сохранить карточку",
  "{name} has no card last month.": "В прошлом месяце карточки не было: {name}.",
  "Copied from {m}. Check the dates, then save.": "Скопировано: {m}. Проверьте даты и сохраните.",
  // the undo bar
  "Copied from {m}.": "Скопировано: {m}.", "Line {n} is removed: {name}.": "Строка {n} убрана: {name}.",
  "This form is closed or is being saved. Nothing was put back.": "Форма закрыта или сохраняется. Ничего не возвращено.",
  // an answer that was lost, or somebody who was quicker
  "What you typed is still here. Save lists what it changes on that card, Cancel leaves the card as it is.": "Введённое осталось в форме. «Сохранить карточку» покажет, что изменится в той карточке, «Отмена» оставит её как есть.",
  "This card has been changed meanwhile.": "Карточку тем временем изменили.",
  "This card has changed since you opened it:": "Карточку изменили, пока она была у вас открыта:",
  "Save changes it like this:": "Сохранение изменит её так:",
  "This card has been deleted meanwhile. What you typed is still here. Save adds it as a new card.": "Карточку тем временем удалили. Введённое осталось в форме. «Сохранить карточку» добавит её как новую.",
  "This card was already deleted.": "Эта карточка уже была удалена.",
  "No answer came.": "Ответ не пришёл.", "It is not certain that the card of {name} is deleted.": "Неизвестно, удалена ли карточка: {name}.",
  "Check the fields marked.": "Проверьте отмеченные поля.",
  "Save the card of {name}?": "Сохранить карточку: {name}?", "Add a card for {name}?": "Добавить карточку: {name}?",
  "The payout is worked out again at once.": "Выплата пересчитается сразу.",
  "Card": "Карточка", "removed": "убрана", "start of the month": "начало месяца", "end of the month": "конец месяца",
  "pays at {p} or under": "выплата при {p} или ниже", "target {n}": "цель {n}", "result typed: {n}": "введено: {n}",
  "whole month": "весь месяц",
});

const MGR_MAX_LINES = 8, MGR_MAX_STEPS = 3;

/* S.mgr: { month: "YYYY-MM", doc, at (when it was read), err, busy, form }. A newer request wins: an answer for a month no longer
   chosen is dropped. Read again and it does not come: the cards that stood there stay, with why and from when they are. */
let mgrSeq = 0;
// The months to choose from: from the first month with tickets to one month ahead, like Inputs.
function mgrRange() {
  const now = thisMonth();
  if (!S.span) return { first: now, last: addMonths(now, 1) };
  return { first: S.span.first < now ? S.span.first : now, last: inputsLast() };
}
function mgrState() {
  if (!S.mgr) {
    const r = mgrRange(), now = thisMonth();
    S.mgr = { month: now >= r.first && now <= r.last ? now : (S.span ? S.span.last : now), doc: null, err: null, busy: false, form: null };
  }
  return S.mgr;
}
async function mgrLoad() {
  if (S.locked || !S.tabs.managers) return;
  const st = mgrState(), seq = ++mgrSeq, m = st.month;
  st.busy = true; st.err = null;
  redrawFor(["managers"]);
  try {
    const d = await api("managers", { month: m });
    if (seq !== mgrSeq || S.locked || S.mgr !== st) return;
    st.doc = d; st.at = Date.now();
  } catch (e) {
    if (seq !== mgrSeq || S.locked || S.mgr !== st) return;
    st.err = e.raw || e.message;
  }
  st.busy = false;
  redrawFor(["managers"]);
}
// The page comes back into sight: cards older than ten minutes are read again, as the figures of the other screens are
// (docs.js). Not under a form: that is looked after when it is saved (mgrSave).
document.addEventListener("visibilitychange", () => {
  const st = S.mgr;
  if (document.visibilityState === "visible" && !S.locked && S.ready && S.screen === "managers" && st && st.doc && !st.busy && !st.form && (st.err || Date.now() - st.at >= DOC_AGE)) mgrLoad();
});
// The tab was opened: the cards are asked for again (the sales behind them move during the month).
function mgrOpen() { if (S.tabs.managers) { mgrState().form = null; mgrLoad(); } }
function mgrSetMonth(m) {
  const st = mgrState(), r = mgrRange();
  if (S.locked || !m || m === st.month || m < r.first || m > r.last) return;
  if (periodGo(() => mgrSetMonth(m))) return;
  st.month = m; st.doc = null; st.form = null;
  addressPut(true);
  mgrLoad();
}
function mgrMonthPicker() {
  if (!S.tabs.managers) return null;
  const st = mgrState(), r = mgrRange();
  return periodPicker("mgr-month", { value: st.month, list: monthsDown(r.first, r.last), set: mgrSetMonth, text: (m) => monthName(m) });
}

/* ----------------------------------------------------------------- words */
const mgrDec = (s) => (LANG === "ru" ? String(s).replace(".", ",") : String(s));
// A month inside a title or a sentence: "October 2031", "октябрь 2031".
const mgrMonth = (m) => (LANG === "ru" ? monthName(m).toLowerCase() : monthName(m));
// What a form has to say: a sentence in English (translated when it is drawn), or a function that makes the line, so that a
// change of language is followed. The service puts the line or the sum into some of its sentences.
function mgrSay(m) {
  if (!m || typeof m === "function") return m ? m() : "";
  const line = /^Line (\d+): (.+)$/.exec(m), sum = /^(The weights must add up to 100%\. Now they add up to )([\d.]+)%\.$/.exec(m);
  return line ? tr("Line {n}: {why}", { n: line[1], why: tr(line[2]) }) : sum ? tr(sum[1] + "{p}%.", { p: mgrDec(sum[2]) }) : tr(m);
}
// An amount in the card's own currency: "$410", "−$119", and any other by its letters, "EUR 600". plus: a difference, "+$20".
function mgrMoney(n, cur, plus) {
  if (num(n) === null) return "—";
  const s = plus ? signedRaw(num(n)) : fmtUZS(n);
  return /^(usd|\$)$/i.test(cur) ? s.replace(/^([+−]?)/, "$1$$") : cur + NBSP + s;
}
// A percentage held as a number of per cent (4.76), and one held as a ratio (0.85), as typed: no padding zeros.
const mgrPct = (p) => (num(p) === null ? "—" : mgrDec(Math.round(Number(p) * 100) / 100) + "%");
// The fixed list of rules, in the order of the dropdown.
const MGR_RULES = [["store_target", "Store target completion"], ["discount", "Discount ratio"], ["recaptured", "Recaptured clients"], ["new_clients", "New buying clients"], ["manual", "Manual KPI"]];
const MGR_RULE = Object.fromEntries(MGR_RULES);
const MGR_WHAT = { store_target: "Net retail sales against the store plan, whole month", discount: "The month's retail discount, whole month",
  recaptured: "Clients back after more than 250 days", new_clients: "Clients on their first ticket", manual: "Typed by hand" };
// A line's name: the one typed (Russian when there is one and the page is in Russian), else the rule's own.
function mgrLineName(l) { return (LANG === "ru" && l.label_ru) || l.label || tr(MGR_RULE[l.kind] || "Line"); }
const mgrDays = (c) => (c.from || c.to ? (c.from ? fmtDate(c.from) : tr("start of the month")) + " – " + (c.to ? fmtDate(c.to) : tr("end of the month")) : tr("whole month"));
// One line of a card in a sentence, for the confirm: its weight, and what it pays when.
function mgrLineSummary(l) {
  const c = l.config || {}, name = (l.label && l.label_ru ? l.label + " / " + l.label_ru : mgrLineName(l)) + " · " + tr("{w} of the bonus", { w: mgrPct(l.weight_pct) });
  if (l.kind === "store_target") return name + ": " + (c.steps || []).map((b) => tr("from {p}: pays {q}", { p: mgrPct(b.from_pct), q: mgrPct(b.pays_pct) })).join("; ");
  if (l.kind === "discount") return name + ": " + tr("pays at {p} or under", { p: mgrPct(c.max_pct) });
  if (l.kind === "manual") return name + ": " + tr("target {n}", { n: fmtNum(c.target) }) + (num(c.actual_manual) !== null ? " · " + tr("result typed: {n}", { n: fmtNum(c.actual_manual) }) : "");
  return name + ": " + tr("target {n}", { n: fmtNum(c.target) }) + " · " + mgrDays(c);
}

/* ------------------------------------------------------------------ the form
   S.mgr.form holds what is typed, as text: { card_id, person_id, name, currency, bonus, start, end, stores, note, paid,
   lines: [{ kind, label, label_ru, weight, steps: [{ from, pays }], max_pct, target, from, to, actual }], hand, was, busy, err, said }.
   "was" is the form as it was opened, to tell whether anything is typed. "hand": a weight was typed, saved or copied,
   so adding or removing a line no longer spreads the weights equally. */
const mgrText = (v) => (v === null || v === undefined ? "" : String(v));
const mgrBlankLine = (kind) => ({ kind, label: "", label_ru: "", weight: "", steps: [{ from: "100", pays: "100" }], max_pct: "", target: "", from: "", to: "", actual: "" });
function mgrLineForm(l) {
  const c = l.config || {}, f = mgrBlankLine(l.kind);
  f.label = mgrText(l.label); f.label_ru = mgrText(l.label_ru); f.weight = mgrDec(mgrText(num(l.weight_pct)));
  if (l.kind === "store_target") f.steps = (c.steps || []).map((b) => ({ from: mgrDec(mgrText(num(b.from_pct))), pays: mgrDec(mgrText(num(b.pays_pct))) }));
  if (l.kind === "discount") f.max_pct = mgrDec(mgrText(num(c.max_pct)));
  if (l.kind !== "store_target" && l.kind !== "discount") f.target = mgrText(c.target);
  if (l.kind === "recaptured" || l.kind === "new_clients") { f.from = mgrText(c.from); f.to = mgrText(c.to); }
  if (l.kind === "manual") f.actual = mgrText(c.actual_manual);
  return f;
}
// 100% spread equally over n lines, to two decimals; the last line takes what is left.
function mgrSpread(lines) {
  const n = lines.length, each = Math.floor(10000 / n);
  lines.forEach((l, k) => { l.weight = mgrDec(String((k < n - 1 ? each : 10000 - each * (n - 1)) / 100)); });
}
// The weights as typed, in hundredths of a per cent; an unreadable one counts as nothing.
function mgrWeightSum(f) {
  return f.lines.reduce((a, l) => { const r = mgrReadNum(l.weight, 2, 100); return a + (r.value === null ? 0 : Math.round(r.value * 100)); }, 0);
}
// A sum as it stands in its box, "12 500 000": grouped when the form opens and each time the box is left. The same sum
// typed another way is no change. What cannot be read stays as typed.
const mgrGroup = (s) => { const a = readAmount(s); return a.value === null ? mgrText(s) : boxUZS(a.value); };
// The parts of the form by their values: a weight or a count written another way ("6,5" for "6.5", "40.0" for "40") is no change either.
const MGR_PARTS = ["currency", "bonus", "start", "end", "stores", "note", "paid", "lines"];
const mgrVal = (s) => { const r = mgrReadNum(s, 2, 1e13); return r.value === null ? mgrText(s) : r.value; };
const mgrLineVal = (l) => Object.assign({}, l, { weight: mgrVal(l.weight), max_pct: mgrVal(l.max_pct), target: mgrVal(l.target), actual: mgrVal(l.actual), steps: l.steps.map((b) => [mgrVal(b.from), mgrVal(b.pays)]) });
const mgrPart = (f, k) => JSON.stringify(k === "lines" ? f.lines.map(mgrLineVal) : k === "bonus" || k === "paid" ? mgrGroup(f[k]) : f[k]);
const mgrKey = (f) => MGR_PARTS.map((k) => mgrPart(f, k)).join();
function mgrFormOf(card, person) {
  const st = mgrState(), one = st.doc && st.doc.stores && st.doc.stores.length ? [st.doc.stores[0].store_id] : [1];
  const whole = boxUZS;
  const f = card
    ? { card_id: card.card_id, person_id: card.person_id, name: card.name, currency: card.currency || "USD", bonus: whole(card.bonus), start: mgrText(card.start_date), end: mgrText(card.end_date),
        stores: (card.stores || one).slice(), note: mgrText(card.note), paid: whole(card.paid), lines: (card.lines || []).map(mgrLineForm) }
    : { card_id: null, person_id: person.person_id, name: person.name, currency: "USD", bonus: "", start: "", end: "", stores: one, note: "", paid: "", lines: [] };
  f.hand = f.lines.length > 0;
  f.was = mgrKey(f); f.busy = false; f.err = null; f.said = null; f.fresh = !card;
  return f;
}
// Something is typed in the form and not saved (ui/unsaved.js asks before every way out while it is).
function mgrDirty() {
  const f = S.mgr && S.mgr.form;
  return !!f && !f.saving && S.tabs.managers && S.screen === "managers" && mgrKey(f) !== f.was;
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
  kitUndoClear();                       // the chance to bring a line back ends with the form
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
// Escape leaves the form like Cancel, wherever the focus is. An open menu, a question, a sheet and an open list of choices
// keep the key for themselves.
document.addEventListener("keydown", (e) => {
  if (e.key !== "Escape" || e.defaultPrevented || S.locked || S.screen !== "managers" || !S.mgr || !S.mgr.form || kitLayerOpen() || document.getElementById("kit-menu")
    || (e.target && e.target.localName === "select")) return;
  e.preventDefault();
  mgrCancel();
});
// The form is drawn again after a line or a bracket is added or taken away; the focus goes to what follows.
function mgrRedraw(focusId) { const f = S.mgr && S.mgr.form; if (f) { dropWhy(f); f.said = null; } renderAll(); if (focusId) mgrFocus(focusId); }
// Why Save is off, or null: with at least one line the weights must total exactly 100%.
const mgrBlock = (f) => (f.lines.length && mgrWeightSum(f) !== 10000 ? "Save is off until the weights add up to exactly 100%." : null);
// "Weights add up to …", under the lines.
function mgrSumLine(f) {
  const sum = mgrWeightSum(f);
  return el("p", { class: "mgr-total-line" + (sum !== 10000 ? " off" : ""), id: "mgr-wsum", "aria-live": "polite", hidden: f.lines.length ? null : true,
    text: tr("Weights add up to {p}.", { p: mgrDec(String(sum / 100)) + "%" }) });
}
// A weight was typed: the total and the Save button follow at once, without drawing the form again.
function mgrRefreshWeights() {
  const f = S.mgr && S.mgr.form;
  if (!f) return;
  const old = $("#mgr-wsum"); if (old) old.replaceWith(mgrSumLine(f));
  const why = mgrBlock(f), btn = $("#mgr-save"), note = $("#mgr-save-why");
  if (btn) btn.disabled = f.busy || !!why;
  if (note) { note.textContent = why ? tr(why) : ""; note.hidden = !why; }
}

// What a press takes away from the form can be brought back for a quarter of a minute (the kit's undo bar).
function mgrUndo(f, text, back) {
  kitUndo({ text: oneStop(text), lang: LANG, undo: () => {
    if (S.locked || !S.mgr || S.mgr.form !== f || f.busy) throw new Error(tr("This form is closed or is being saved. Nothing was put back."));
    back();
    mgrRedraw();
  } });
}
function mgrRemoveLine(f, i) {
  const gone = f.lines.splice(i, 1)[0], respread = () => { if (!f.hand && f.lines.length) mgrSpread(f.lines); };
  respread();
  mgrRedraw("mgr-line-add");
  mgrUndo(f, tr("Line {n} is removed: {name}.", { n: i + 1, name: mgrLineName(gone) }), () => {
    if (f.lines.length >= MGR_MAX_LINES) throw new Error(tr("A card can have at most 8 lines."));
    f.lines.splice(Math.min(i, f.lines.length), 0, gone);
    respread();
  });
}

// "Copy last month": the bonus, the lines with their weights, the currency and the stores of this person's card of the
// month before. The dates of a count, a result typed by hand, the days counted and "Paid" belong to that month and are
// not carried. Over a form that held something the copy can be undone.
async function mgrCopyPrev() {
  const st = mgrState(), f = st.form;
  if (!f || f.busy || S.locked) return;
  const prev = addMonths(st.month, -1);
  f.busy = true; dropWhy(f); f.said = null;
  renderAll();
  try {
    const d = await api("managers", { month: prev });
    if (S.locked || !S.mgr || S.mgr.form !== f) return;
    f.busy = false;
    const card = (d.cards || []).find((c) => c.person_id === f.person_id);
    if (!card) { setWhy(f, () => oneStop(tr("{name} has no card last month.", { name: f.name }))); renderAll(); mgrFocus("mgr-copy"); return; }
    const { currency, bonus, paid, start, end, stores: ticks, lines, hand } = f, before = { currency, bonus, paid, start, end, stores: ticks, lines, hand };
    const held = mgrKey(Object.assign({}, f, { note: "" })) !== mgrFormOf(null, f).was;
    f.currency = card.currency || f.currency;
    if (num(card.bonus) !== null) f.bonus = boxUZS(card.bonus);
    const known = (st.doc.stores || []).map((s) => s.store_id), stores = (card.stores || []).filter((s) => known.includes(s));
    if (stores.length) f.stores = stores;
    f.lines = (card.lines || []).map((l) => { const x = mgrLineForm(l); x.from = ""; x.to = ""; x.actual = ""; return x; });
    f.hand = f.lines.length > 0;
    f.start = ""; f.end = ""; f.paid = "";
    f.said = () => tr("Copied from {m}. Check the dates, then save.", { m: mgrMonth(prev) });
    renderAll();
    mgrFocus("mgr-copy");
    if (held) mgrUndo(f, tr("Copied from {m}.", { m: mgrMonth(prev) }), () => { Object.assign(f, before); });
  } catch (e) {
    if (S.locked || !S.mgr || S.mgr.form !== f) return;
    f.busy = false; setWhy(f, e.raw || e.message);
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
    stores: f.stores.slice().sort((a, b) => a - b), note: f.note.trim() || null, bonus: need("mgr-f-bonus", readAmount(f.bonus), f.lines.length > 0),
    paid: need("mgr-f-paid", readAmount(f.paid)), lines: [] };
  if (f.card_id) card.card_id = f.card_id;
  if (card.currency.length > 8) bad.push("mgr-f-currency");
  if (!inMonth(f.start)) bad.push("mgr-f-start");
  if (!inMonth(f.end)) bad.push("mgr-f-end");
  if (f.start && f.end && f.start > f.end) bad.push("mgr-f-start", "mgr-f-end");
  f.lines.forEach((l, i) => {
    const p = "mgr-l" + i + "-", label = l.label.trim() || null, label_ru = l.label_ru.trim() || null;
    const weight = need(p + "weight", mgrReadNum(l.weight, 2, 100), true);
    if (weight === 0) bad.push(p + "weight");
    let config;
    if (l.kind === "store_target") {
      let last = 0, paysLast = 0;
      config = { steps: l.steps.map((b, j) => {
        const from = need(p + "s" + j + "-from", mgrReadNum(b.from, 2, 1000), true), pays = need(p + "s" + j + "-pays", mgrReadNum(b.pays, 2, 100), true);
        if (from !== null && from <= last) bad.push(p + "s" + j + "-from");          // above 0, and each bracket higher than the one before
        if (from !== null) last = from;
        if (pays !== null && (pays === 0 || pays < paysLast)) bad.push(p + "s" + j + "-pays");   // above 0, never less than the bracket under it
        if (pays !== null) paysLast = pays;
        return { from_pct: from, pays_pct: pays };
      }) };
    } else if (l.kind === "discount") {
      config = { max_pct: need(p + "max", mgrReadNum(l.max_pct, 2, 100), true) };
    } else {
      const target = need(p + "target", mgrReadNum(l.target, 0, 1000000), true);
      if (target !== null && target < 1) bad.push(p + "target");
      if (l.kind === "manual") {
        if (!label) bad.push(p + "label");
        config = { target, actual_manual: need(p + "actual", mgrReadNum(l.actual, 0, 1000000)) };
      } else {
        if (!inMonth(l.from)) bad.push(p + "from");
        if (!inMonth(l.to)) bad.push(p + "to");
        if (l.from && l.to && l.from > l.to) bad.push(p + "from", p + "to");
        config = { target, from: l.from || null, to: l.to || null };
      }
    }
    card.lines.push({ kind: l.kind, label, label_ru, weight_pct: weight, config });
  });
  return { card, bad };
}
// A card on file in the same shape, to tell what a save changes.
function mgrStored(c) {
  return { currency: c.currency, start_date: c.start_date || null, end_date: c.end_date || null, stores: (c.stores || []).slice().sort((a, b) => a - b), note: c.note || null,
    bonus: num(c.bonus), paid: num(c.paid), lines: (c.lines || []).map((l) => { const k = l.config || {};
      return { kind: l.kind, label: l.label || null, label_ru: l.label_ru || null, weight_pct: num(l.weight_pct),
        config: l.kind === "store_target" ? { steps: (k.steps || []).map((b) => ({ from_pct: num(b.from_pct), pays_pct: num(b.pays_pct) })) }
          : l.kind === "discount" ? { max_pct: num(k.max_pct) }
          : l.kind === "manual" ? { target: num(k.target), actual_manual: num(k.actual_manual) }
          : { target: num(k.target), from: k.from || null, to: k.to || null } }; }) };
}
// What the save changes, for the confirm: one row per field of the card and per line.
function mgrChanges(old, card, doc) {
  const rows = [], cur = card.currency, day = (d, none) => (d ? fmtDate(d) : tr(none));
  const storeNames = (ids) => ids.map((id) => ((doc.stores || []).find((s) => s.store_id === id) || {}).name || String(id)).join(", ");
  if (!old) rows.push({ label: tr("Card"), becomes: card.lines.length ? monthName(card.month) : tr("KPIs not yet confirmed.") });
  const o = old || { currency: "USD", start_date: null, end_date: null, stores: card.stores, note: null, bonus: null, paid: null, lines: [] };
  if (o.currency !== cur) rows.push({ label: tr("Currency of the amounts"), was: old ? o.currency : "", becomes: cur });
  if (o.bonus !== card.bonus) rows.push({ label: tr("Bonus"), was: old ? mgrMoney(o.bonus, o.currency) : "", becomes: mgrMoney(card.bonus, cur) });
  if (o.start_date !== card.start_date) rows.push({ label: tr("First day counted"), was: day(o.start_date, "start of the month"), becomes: day(card.start_date, "start of the month") });
  if (o.end_date !== card.end_date) rows.push({ label: tr("Last day counted"), was: day(o.end_date, "end of the month"), becomes: day(card.end_date, "end of the month") });
  if (JSON.stringify(o.stores) !== JSON.stringify(card.stores)) rows.push({ label: tr("Stores measured"), was: storeNames(o.stores), becomes: storeNames(card.stores) });
  for (let i = 0; i < Math.max(o.lines.length, card.lines.length); i++) {
    const a = o.lines[i], b = card.lines[i];
    if (JSON.stringify(a || null) === JSON.stringify(b || null)) continue;
    rows.push({ label: tr("Line {n}", { n: i + 1 }), was: a ? mgrLineSummary(a) : "", becomes: b ? mgrLineSummary(b) : tr("removed") });
  }
  if (o.paid !== card.paid) rows.push({ label: tr("Paid"), was: old ? mgrMoney(o.paid, o.currency) : "", becomes: mgrMoney(card.paid, cur) });
  if (o.note !== card.note) rows.push({ label: tr("Note"), was: o.note || (old ? "—" : ""), becomes: card.note || "—" });
  return rows;
}
async function mgrSave() {
  const st = mgrState(), f = st.form, month = st.month;
  if (!f || f.busy || S.locked || !st.doc) return;
  const why = mgrBlock(f);
  if (why) { setWhy(f, why); f.said = null; renderAll(); return; }
  const { card, bad } = mgrRead(f, month);
  if (bad.length) {
    f.said = null; renderAll();
    setWhy(f, "Check the fields marked.", bad.map((id) => document.getElementById(id)));
    mgrFocus(bad[0]);
    return;
  }
  const known = f.card_id ? (st.doc.cards || []).find((c) => c.card_id === f.card_id) : null;
  if (known && !mgrChanges(mgrStored(known), card, st.doc).length) { setWhy(f); renderAll(); toast(tr("Nothing has changed.")); return; }
  // Somebody else may have been at this card since it was opened: the month is read before the question, so that it lists
  // what is on file now, and nothing of theirs goes without a word.
  const mine = () => !S.locked && S.tabs.managers && S.mgr === st && st.form === f && st.month === month;
  f.busy = f.reading = true; setWhy(f); f.said = null;
  renderAll();
  let d = null, not = null;
  try { d = await api("managers", { month }); } catch (e) { not = e; }
  f.busy = f.reading = false;
  if (S.locked || S.mgr !== st || st.form !== f) return;
  if (not) { f.err = whyNot(not); mgrRefused(not); return; }
  const on = mgrMeet(st, d, f, card);
  if (!on) return;
  const news = known ? mgrChanges(mgrStored(known), Object.assign(mgrStored(on), { month }), d) : [];
  const now = mgrRead(f, month).card, block = mgrBlock(f);
  if (block) { f.err = block; renderAll(); focusWhy($("#mgr-err")); return; }
  renderAll();                                     // the form is in use again, and the boxes nobody typed in show what is on file
  const changes = mgrChanges(f.card_id ? mgrStored(on) : null, now, d);
  // somebody else has saved the very same: nothing of this form is left to change
  if (!changes.length) { mgrSaved(st, d, f, "This is already on file. Nothing was sent."); return; }
  const soon = tr("The payout is worked out again at once.");
  // money: the kit's confirm lists what changes before anything is sent
  const yes = await kitConfirm({ title: tr(f.card_id ? "Save the card of {name}?" : "Add a card for {name}?", { name: f.name }), changes, ok: tr("Save card"), lang: LANG,
    body: news.length ? [soon, el("div", { class: "mgr-since" }, el("p", { class: "kit-calm", text: tr("This card has changed since you opened it:") }), kitChanges(news)), tr("Save changes it like this:")] : soon });
  if (!yes || !mine() || f.busy) return;
  saveRun(f, { action: "save_manager_card", body: { card: now }, took: (x) => mgrSaved(st, x, f),
    failed: (e) => { if (MGR_QUICKER.includes(e.raw)) mgrCatchUp(st, f, now); else mgrRefused(e); } });
}
// The service says so when somebody was quicker, and only then; whatever else it refuses a card for is said as it stands.
const MGR_QUICKER = ["This person already has a card for this month.", "This card has changed since the page was opened. Open the month again.", "That card was not found. Open the month again."];
function mgrRefused(e) { refused(e); if (e.status !== 403) focusWhy($("#mgr-err")); }
function mgrTake(st, d) { mgrSeq++; st.doc = d; st.at = Date.now(); st.busy = false; st.err = null; st.form = null; kitUndoClear(); }
function mgrSaved(st, d, f, words) {
  mgrTake(st, d);
  const saved = (d.cards || []).find((c) => c.person_id === f.person_id);
  renderAll();
  mgrFocus(saved ? "mgr-edit-" + saved.card_id : "mgr-add");
  toast(tr(words || "Saved."));
}
/* The month was read again under the form: before the question of Save, or because the service refused the card (the answer to
   an earlier Save was lost, or somebody else was quicker). The card stands there as typed: then it was saved. The form's card is
   gone, or there is one where there was none: that is said, the typing stays, and the form is that card's from now on, so the
   next Save lists what it changes on it, or adds one. Only changed: what nobody typed in the form follows the file.
   → the card to ask about (an empty object for a new one), or null when there is nothing to ask now. quick: it was refused. */
function mgrMeet(st, d, f, card, quick) {
  const on = (d.cards || []).find((c) => c.person_id === f.person_id), was = f.card_id ? (st.doc.cards || []).find((c) => c.card_id === f.card_id) : null;
  if (on && !mgrChanges(mgrStored(on), card, d).length) { mgrSaved(st, d, f); return null; }
  st.doc = d; st.at = Date.now();
  const told = !on === !f.card_id && !quick, why = f.card_id ? "This card has been changed meanwhile." : "This person already has a card for this month.";
  if (on && f.card_id) mgrFollow(f, was ? mgrFormOf(was) : f, mgrFormOf(on));
  f.card_id = on ? on.card_id : null;
  f.was = mgrFormOf(on || null, f).was;
  if (told) return on || {};
  f.err = on ? () => tr(why) + " " + tr("What you typed is still here. Save lists what it changes on that card, Cancel leaves the card as it is.")
    : "This card has been deleted meanwhile. What you typed is still here. Save adds it as a new card.";
  renderAll();
  focusWhy($("#mgr-err"));
  return null;
}
// A box left as it was opened follows the file; the lines, which share the bonus out between them, all together.
function mgrFollow(f, was, now) {
  for (const k of MGR_PARTS) if (mgrPart(f, k) === mgrPart(was, k)) f[k] = now[k];
}
async function mgrCatchUp(st, f, card) {
  const said = f.err;
  f.busy = true; f.err = null;
  renderAll();
  let d = null;
  try { d = await api("managers", { month: card.month }); } catch (e) { /* the service's own sentence is said */ }
  if (S.locked || S.mgr !== st || st.form !== f) return;
  f.busy = false; f.err = said;
  if (d) { mgrMeet(st, d, f, card, true); return; }
  renderAll();
  focusWhy($("#mgr-err"));
}
async function mgrDelete(shown) {
  const st = mgrState(), month = st.month;
  if (st.busy || S.locked) return;
  const seq = ++mgrSeq;
  // The month is read before the question, as before a save: somebody may have written down a payment on the card since.
  st.busy = true;
  renderAll();
  let d = null, no = null;
  try { d = await api("managers", { month }); } catch (e) { no = e; }
  if (S.locked || S.mgr !== st || seq !== mgrSeq) return;                  // another month chosen meanwhile is loading: it is left alone
  st.busy = false;
  if (d) { st.doc = d; st.at = Date.now(); st.err = null; }
  redrawFor(["managers"]);
  const not = oneStop(tr("The card of {name} is not deleted.", { name: shown.name }));
  if (no) { mgrFocus("mgr-delete-" + shown.card_id); toastStay(not + " " + tr(no.raw || no.message)); return; }
  if (S.screen !== "managers") { toast(not); return; }        // gone to another screen meanwhile: no question over what is done there
  mgrFocus("mgr-delete-" + shown.card_id);
  const card = (d.cards || []).find((c) => c.card_id === shown.card_id);
  if (!card) { mgrFocus("mgr-add-person"); toast(tr("This card was already deleted.")); return; }
  const yes = await kitConfirm({ title: tr("Delete the card of {name} for {month}?", { name: card.name, month: mgrMonth(month) }), body: num(card.paid) ? el("p", { class: "kit-calm" },
      figures(tr("The card and its lines are removed, with the record that {v} was paid.", { v: mgrMoney(card.paid, card.currency) }) + " " + tr("Only the record goes: the payment itself is not reversed."))) : tr("The card and its lines are removed."),
    ok: tr("Delete card"), danger: true, lang: LANG });
  if (!yes || S.locked || !S.tabs.managers || S.mgr !== st || st.month !== month || st.busy || st.form) return;
  const gone = (d) => { mgrTake(st, d); renderAll(); mgrFocus("mgr-add-person"); };
  saveRun(st, { action: "delete_manager_card", body: { card_id: card.card_id }, took: (d) => { gone(d); toast(tr("Card deleted.")); },
    // Not deleted, already deleted by somebody else, or deleted with the answer lost: only the month itself can tell. It is read again.
    failed: async (e) => {
      const why = e.raw || e.message, seq = ++mgrSeq, not = () => toastStay(oneStop(tr("The card of {name} is not deleted.", { name: card.name })) + " " + tr(why));
      st.err = null;
      if (e.status === 403) { renderAll(); not(); return; }
      st.busy = true;
      renderAll();
      let d = null, failed = null;
      try { d = await api("managers", { month }); } catch (x) { failed = x.raw || x.message; }
      if (S.locked || S.mgr !== st) return;
      const on = d && (d.cards || []).some((c) => c.card_id === card.card_id);
      if (seq === mgrSeq) {                         // another month chosen meanwhile is loading: it is left alone
        if (d && !on) gone(d);
        else { st.busy = false; st.err = failed; if (d) { st.doc = d; st.at = Date.now(); } else st.doc = null; renderAll(); }
      }
      if (on) not();
      else if (e.status === 409 || e.status === 404) toast(tr("This card was already deleted."));
      else if (d) toast(tr("Card deleted."));
      else toastStay((e.status ? tr(why) : tr("No answer came.")) + " " + oneStop(tr("It is not certain that the card of {name} is deleted.", { name: card.name })));
    } });
}

function mgrFormEl(st) {
  const f = st.form, off = f.busy ? true : null, first = st.month + "-01", lastDay = st.month + "-" + String(new Date(Date.UTC(Number(st.month.slice(0, 4)), Number(st.month.slice(5, 7)), 0)).getUTCDate()).padStart(2, "0");
  // one labelled box: what is typed goes straight into the form's state; a hint, when there is one, is read with the box. A day has
  // the day in words before its hint: the browser writes it in its own order, and 05/11 can be read two ways
  const box = (id, label, obj, key, attrs, hintText, cls, after) => {
    const day = attrs && attrs.type === "date" ? el("span", { class: "small mgr-day", id: id + "-words", text: dayWords(obj[key]) }) : null;
    const hint = hintText ? el("span", { class: "small mgr-hint", id: id + "-hint", text: tr(hintText) }) : null;
    return el("label", { class: "field" + (cls ? " " + cls : ""), for: id }, el("span", { class: "lbl", text: tr(label) }),
      boxFor(el("input", Object.assign({ type: "text", id, autocomplete: "off", value: obj[key], disabled: off, "aria-describedby": [day && id + "-words", hint && id + "-hint"].filter(Boolean).join(" ") || null,
        oninput: (e) => { obj[key] = e.target.value; if (day) day.textContent = dayWords(obj[key]); if (after) after(); } }, attrs || {})), obj, key),
      day ? el("span", { class: "mgr-under" }, day, hint) : hint);
  };
  const pct = { inputmode: "decimal", class: "mgr-num", maxlength: "7" }, whole = { inputmode: "numeric", class: "mgr-num", maxlength: "7" };
  const amount = (key) => ({ inputmode: "numeric", class: "mgr-num", maxlength: "19", onchange: (e) => { f[key] = e.target.value = mgrGroup(e.target.value); } });
  const date = { type: "date", min: first, max: lastDay };
  const stores = (st.doc.stores || []).length > 1 ? el("fieldset", { class: "mgr-stores", id: "mgr-f-stores" }, el("legend", { class: "lbl", text: tr("Stores measured") }),
    st.doc.stores.map((s) => el("label", { class: "mgr-tick" }, el("input", { type: "checkbox", value: String(s.store_id), checked: f.stores.includes(s.store_id) ? true : null, disabled: off,
      onchange: (e) => { f.stores = e.target.checked ? f.stores.concat(s.store_id) : f.stores.filter((x) => x !== s.store_id);
        if (!f.stores.length) { f.stores = [s.store_id]; e.target.checked = true; } } }), " ", s.name))) : null;
  const weightTyped = () => { f.hand = true; mgrRefreshWeights(); };

  const lineEl = (l, i) => {
    const p = "mgr-l" + i + "-", manual = l.kind === "manual";
    const kind = el("select", { id: p + "kind", disabled: off, onchange: () => { l.kind = kind.value; if (!l.steps.length) l.steps = [{ from: "100", pays: "100" }]; mgrRedraw(p + "kind"); } },
      MGR_RULES.map(([v, t]) => el("option", { value: v, selected: l.kind === v ? true : null, text: tr(t) })));
    const grid = (...kids) => el("div", { class: "mgr-grid" }, kids);
    const parts = [grid(
      el("label", { class: "field bare mgr-kind", for: p + "kind" }, el("span", { class: "lbl", text: tr("Rule") }), kind),
      box(p + "weight", "Weight, % of the bonus", l, "weight", pct, null, "bare", weightTyped),
      box(p + "label", manual ? "Name of the KPI" : "Name", l, "label", { maxlength: "80", placeholder: manual ? null : tr(MGR_RULE[l.kind]) }, manual ? null : "Optional."),
      box(p + "label-ru", "Name in Russian", l, "label_ru", { maxlength: "80" }, "Optional."))];
    if (l.kind === "store_target") {
      parts.push(el("p", { class: "small mgr-how", text: tr("The highest bracket reached pays its % of this line. Measured on the whole month against the store plan.") }),
        el("div", { class: "mgr-bands" }, l.steps.map((b, j) => el("div", { class: "mgr-band", role: "group", "aria-label": tr("Bracket {n}", { n: j + 1 }) },
          box(p + "s" + j + "-from", "From, % of plan", b, "from", pct), box(p + "s" + j + "-pays", "Pays, % of this line", b, "pays", pct),
          el("button", { type: "button", class: "btn quiet mgr-band-remove", "aria-label": tr("Remove bracket") + " " + (j + 1), disabled: off || l.steps.length < 2 ? true : null,
            onclick: () => { l.steps.splice(j, 1); mgrRedraw(p + "step-add"); }, text: tr("Remove") })))),
        el("button", { type: "button", class: "btn mgr-band-add", id: p + "step-add", disabled: off || l.steps.length >= MGR_MAX_STEPS ? true : null,
          onclick: () => { l.steps.push({ from: "", pays: "" }); mgrRedraw(p + "s" + (l.steps.length - 1) + "-from"); }, text: tr("Add a bracket") }));
    } else if (l.kind === "discount") {
      parts.push(grid(box(p + "max", "Highest discount, %", l, "max_pct", pct, "Pays this line in full at this discount or under it. Nothing above.", "mgr-wide")));
    } else if (manual) {
      parts.push(grid(box(p + "target", "Target", l, "target", whole, "Type the result yourself. Pays this line in full when it reaches the target."),
        box(p + "actual", "Result so far", l, "actual", whole, "Empty: not known yet.")));
    } else {
      parts.push(grid(box(p + "target", "Target, clients", l, "target", whole, l.kind === "recaptured" ? "Clients back after more than 250 days without a ticket. Pays this line in full when the count reaches the target."
          : "Clients on their first ticket. Pays this line in full when the count reaches the target.", "mgr-wide"),
        box(p + "from", "From", l, "from", date, "Leave empty for the whole month."), box(p + "to", "To", l, "to", date, "Leave empty for the whole month.")));
    }
    parts.push(el("div", { class: "mgr-line-end" }, el("button", { type: "button", class: "btn quiet mgr-line-remove", id: p + "remove", "aria-label": tr("Remove line") + " " + (i + 1), disabled: off,
      onclick: () => mgrRemoveLine(f, i), text: tr("Remove line") })));
    const box1 = frame(el("h3", { class: "h2", id: p + "h", text: tr("Line {n}", { n: i + 1 }) }), null, parts, "mgr-line");
    box1.setAttribute("role", "group"); box1.setAttribute("aria-labelledby", p + "h"); box1.setAttribute("data-line", String(i));
    return box1;
  };
  // A new line: the first rule not on the card yet. Weights spread equally until one is typed; after that the new
  // line takes what is left of 100%.
  const addLine = () => {
    const kind = (MGR_RULES.find(([k]) => k !== "manual" && !f.lines.some((x) => x.kind === k)) || ["manual"])[0], l = mgrBlankLine(kind);
    const left = 10000 - mgrWeightSum(f);
    f.lines.push(l);
    if (!f.hand) mgrSpread(f.lines); else if (left > 0) l.weight = mgrDec(String(left / 100));
    mgrRedraw("mgr-l" + (f.lines.length - 1) + "-kind");
  };

  const full = f.lines.length >= MGR_MAX_LINES, why = mgrBlock(f);
  return whyIn(el("form", { id: "mgr-form", class: "mgr-form", novalidate: true, onsubmit: (ev) => { ev.preventDefault(); mgrSave(); } },
    frame(tr("The card"), null, [el("div", { class: "mgr-grid three" },
      box("mgr-f-currency", "Currency of the amounts", f, "currency", { maxlength: "8", spellcheck: "false", autocapitalize: "characters" }, "For example USD."),
      box("mgr-f-bonus", "Bonus", f, "bonus", amount("bonus"), "The full amount if every KPI is met."),
      box("mgr-f-paid", "Paid", f, "paid", amount("paid"), "What was paid for this month. Leave empty until it is paid."),
      box("mgr-f-start", "First day counted", f, "start", date, "Leave empty to count from the 1st. A later day scales the total by days."),
      box("mgr-f-end", "Last day counted", f, "end", date, "Leave empty to count to the end of the month."),
      el("label", { class: "field mgr-wide bare", for: "mgr-f-note" }, el("span", { class: "lbl", text: tr("Note") }), noteArea("mgr-f-note", f.note, (v) => { f.note = v; }, () => { if (!$("#mgr-save").disabled) mgrSave(); }, off))),
    stores], "mgr-head"),
    el("div", { class: "mgr-lines-head" }, el("h2", { class: "h2", text: tr("Lines") }),
      el("p", { class: "note", id: "mgr-lines-how", text: tr("A card saved with no lines shows \"KPIs not yet confirmed\".") })),
    f.lines.length ? el("div", { class: "mgr-lineset" }, f.lines.map(lineEl)) : null,
    frame(null, null, [
      mgrSumLine(f),
      el("div", { class: "mgr-acts" },
        el("button", { type: "button", class: "btn", id: "mgr-line-add", disabled: off || full ? true : null, onclick: addLine, text: tr("Add a line") }),
        el("button", { type: "button", class: "btn", id: "mgr-copy", disabled: off, onclick: mgrCopyPrev, text: tr("Copy last month") }),
        full ? el("span", { class: "small", text: tr("A card can have at most 8 lines.") }) : null),
      el("p", { class: "small", id: "mgr-said", role: "status", hidden: f.said ? null : true, text: mgrSay(f.said) }),
      el("p", { class: "form-err", id: "mgr-err", role: "alert", tabindex: "-1", hidden: f.err ? null : true, text: mgrSay(f.err) }),
      el("div", { class: "mgr-acts mgr-save-row" },
        el("button", { type: "submit", class: "btn primary", id: "mgr-save", disabled: off || why ? true : null, text: tr(f.reading ? "Checking…" : f.busy ? "Saving…" : "Save card") }),
        el("button", { type: "button", class: "btn", id: "mgr-cancel", disabled: off, onclick: mgrCancel, text: tr("Cancel") }),
        el("span", { class: "small", id: "mgr-save-why", hidden: why ? null : true, text: why ? tr(why) : "" }))], "mgr-end")), f, mgrSay);
}

/* ------------------------------------------------------------------ a card */
// Each block of a card in a frame: the lines as a table (blocks where it does not fit), then what is counted and the
// buttons at the left, the sums at the right. In a month that has not begun nothing is judged and nothing is estimated.
function mgrCardEl(c, st) {
  const cur = c.currency, off = st.busy ? true : null, over = !!(st.doc && st.doc.month_over), ahead = !over && monthState(st.month) === "ahead";
  const p = c.proration || {}, part = Number(p.days) < Number(p.days_in_month);
  const vars = { from: fmtDate(p.from), to: fmtDate(p.to), days: p.days, n: p.days_in_month };
  const counted = !part ? null : c.start_date && c.end_date ? "Counted from {from} to {to}: {days} of {n} days" : c.end_date ? "Counted to {to}: {days} of {n} days" : "Counted from {from}: {days} of {n} days";
  const actions = el("div", { class: "mgr-acts" },
    el("button", { type: "button", class: "btn", id: "mgr-edit-" + c.card_id, "aria-label": tr("Edit card") + ": " + c.name, disabled: off, onclick: () => mgrEdit(c), text: tr("Edit card") }),
    el("button", { type: "button", class: "btn", id: "mgr-delete-" + c.card_id, "aria-label": tr("Delete card") + ": " + c.name, disabled: off, onclick: () => mgrDelete(c), text: tr("Delete card") }));
  const note = c.note ? el("p", { class: "note mgr-note", text: tr("Note") + ": " + c.note }) : null;
  const card = (kids) => { const n = frame(c.name, num(c.bonus) !== null ? el("span", { class: "aside" }, figures(tr("Bonus") + " " + mgrMoney(c.bonus, cur))) : null, kids, "mgr-card", "mgr-card-" + c.card_id);
    n.setAttribute("data-person", c.person_id); return n; };
  if (c.placeholder) {
    return card([el("p", { class: "notice mgr-none", text: tr("KPIs not yet confirmed.") }),
      counted ? el("p", { class: "note mgr-counted" }, figures(tr(counted, vars))) : null,
      num(c.paid) !== null ? el("p", { class: "note mgr-paid" }, figures(tr("Paid") + ": " + mgrMoney(c.paid, cur))) : null, note, actions]);
  }
  const two = (main, sub, cls) => [el("span", { class: "num" + (cls ? " " + cls : "") }, figures(main)), sub ? el("span", { class: "small mgr-sub" }, figures(sub)) : null];
  const cell = (kids) => ({ kids: el("span", { class: "mgr-cell" }, kids) });
  const sum = (v) => (ahead && !num(v) ? "—" : mgrMoney(v, cur));
  const row = (l) => {
    let what = tr(MGR_WHAT[l.kind] || ""), actual, target, result;
    if (l.kind === "store_target") {
      actual = l.result === "no_target" ? two(soms(l.actual)) : two(tr("{p} of plan", { p: fmtReached(l.actual, l.target, l.attainment) }), tr("{a} of {b}", { a: fmtUZS(l.actual), b: soms(l.target) }));
      target = ((l.config || {}).steps || []).map((b) => el("span", { class: "mgr-bandline num", text: tr("from {p}: pays {q}", { p: mgrPct(b.from_pct), q: mgrPct(b.pays_pct) }) }));
      result = l.result === "step" ? tr("Reached {p}: pays {q}", { p: mgrPct(l.step && l.step.from_pct), q: mgrPct(l.step && l.step.pays_pct) }).replace(/ (?=\d)/g, "\u00a0")      // two lines at most: a figure stays with its word
        : l.result === "not" ? tr("Under the first bracket") : tr("No store target set");
    } else if (l.kind === "discount") {
      actual = two(num(l.actual) === null ? "—" : fmtNum(l.actual, 2) + "%");
      target = two(tr("up to {p}", { p: mgrPct(l.target) }));
      result = l.result === "met" ? tr("Met") : l.result === "not" ? tr("Not met") : tr("No sales yet");
    } else {
      if (l.kind !== "manual") what += " · " + fmtDate(l.from) + " – " + fmtDate(l.to);
      actual = two(num(l.actual) === null ? "—" : fmtNum(l.actual));
      target = two(fmtNum(l.target));
      result = l.result === "met" ? tr("Met") : l.result === "not" ? tr("Not met") : tr("Not typed yet");
    }
    if (ahead && l.kind !== "manual") { actual = two("—"); if (l.result !== "no_target") result = tr("Not begun yet"); }
    const good = !ahead && (l.result === "met" || l.result === "step");
    return { attrs: { "data-kind": l.kind, "data-result": l.result }, cells: [
      [el("span", { class: "mgr-name", text: mgrLineName(l) }), el("span", { class: "small mgr-sub", text: what })],
      cell(target), cell(actual), chip(result, good ? "act" : null),
      cell(two(mgrMoney(l.share, cur), tr("{w} of the bonus", { w: mgrPct(l.weight_pct) }), "mgr-money")), cell(two(sum(l.payout), null, "mgr-money"))] };
  };
  const line = (cls, label, value) => el("div", { class: cls }, el("dt", { text: label }), el("dd", { text: value }));
  const [from, days] = counted ? tr(counted, vars).split(": ") : [];
  return card([
    kitTable({ cls: "mgr-lines", fold: 900, paper: true, more: MGR_BLOCKS, cols: [{ label: tr("Line") }, { label: tr("Target"), r: true }, { label: tr("Actual"), r: true }, { label: tr("Result") }, { label: tr("Share of the bonus"), r: true }, { label: tr("Estimate"), r: true }], rows: c.lines.map(row) }),
    el("div", { class: "mgr-foot" },
      el("div", { class: "mgr-foot-l" }, part ? null : el("p", { class: "note mgr-counted", text: tr("The whole month is counted.") }), note, actions),
      el("dl", { class: "sums mgr-sum" },
        line("mgr-subtotal", tr("Subtotal"), sum(c.subtotal)),
        part ? line("mgr-part", from, days) : null,
        line("main mgr-total", tr(over ? "Total" : "Estimate so far"), sum(c.total)),
        line("mgr-max", tr("If every line is met"), mgrMoney(c.max_total, cur)),
        line("mgr-paid", tr("Paid"), mgrMoney(c.paid, cur)),
        line("mgr-diff", tr("Difference"), mgrMoney(c.difference, cur, true))))]);
}
// A line as a block: each figure at the left under its name, two beside each other on every phone, all five where there is room.
// The names of one line of figures end at one height, and so the figures begin at one, whatever name takes two lines (subgrid).
const MGR_BLOCKS = [" tr { gap: 10px 12px; }", " td { display: grid; grid-row: span 2; grid-template-rows: subgrid; row-gap: 0; justify-items: start; }", " td::before { align-self: end; }", " td .mgr-cell { align-items: flex-start; text-align: left; }", " .tag { align-self: flex-start; }", " .mgr-cell :is(.num, .small) { white-space: normal; }"].map((x) => ":where(.v4) .tbl.mgr-lines" + x).join("\n")
  + "\n@container kit-frame (min-width: 640px) { :where(.v4) .tbl.mgr-lines tr { grid-template-columns: 6fr 6fr 6fr 5fr 4fr; gap: 0 12px; } :where(.v4) .tbl.mgr-lines td::before { display: flex; align-items: flex-end; min-height: 2.6em; } }";

function renderManagers(main) {
  const st = mgrState(), d = st.doc, begun = monthState(st.month) !== "ahead";
  const sec = el("section", { class: "screen mgr", id: "screen-managers" },
    pageTop({ id: "mgr-title", title: (st.form ? tr(st.form.card_id ? "Edit card: {name}" : "New card: {name}", { name: st.form.name }) : tr("Managers")) + " · " + mgrMonth(st.month), tools: mgrMonthPicker(),
      meta: d && !st.form && !d.month_over ? el("span", { id: "mgr-running", text: tr(begun ? "This month is still running. The figures are so far." : "This month has not begun yet.") }) : null }));
  main.append(sec);
  // nothing asked for yet (the tab was reached without the address changing): ask once this drawing is done
  if (!d && !st.busy && !st.err) { st.busy = true; queueMicrotask(mgrLoad); }
  if (st.err) sec.append(errorBox("mgr-load-err", tr(st.err) + (d ? " " + tr("The figures below are from {t}.", { t: fmtTime(new Date(st.at).toISOString()) }) : ""), mgrLoad, "mgr-retry"));
  if (st.err && !d) return;
  if (!d) { sec.append(loadingBox("mgr-loading", tr("Loading the cards…"))); return; }
  if (st.form) { sec.append(mgrFormEl(st)); noteGrow($("#mgr-f-note")); return; }

  // "Add a card": a person who has none this month
  const cards = d.cards || [], free = (d.people || []).filter((p) => !cards.some((c) => c.person_id === p.person_id));
  const who = el("select", { id: "mgr-add-person", disabled: st.busy || !free.length ? true : null },
    el("option", { value: "", text: tr("Choose a person") }), free.map((p) => el("option", { value: p.person_id, text: p.name })));
  who.addEventListener("change", () => markInvalid(who, false));
  const add = frame(tr("Add a card"), null, el("form", { class: "mgr-add", id: "mgr-add-form", novalidate: true, onsubmit: (ev) => { ev.preventDefault();
      const p = free.find((x) => x.person_id === who.value);
      if (!p) { markInvalid(who, true); who.focus(); return; }
      mgrEdit(null, p); } },
    el("label", { class: "field", for: "mgr-add-person" }, el("span", { class: "lbl", text: tr("Person") }), who),
    el("button", { type: "submit", class: "btn", id: "mgr-add", disabled: st.busy || !free.length ? true : null, text: tr("Add a card") }),
    free.length ? null : el("p", { class: "note", text: tr("Everyone has a card this month.") })));

  // the cards with lines, by name; under them, side by side, those without and "Add a card"
  if (!cards.length) sec.append(emptyBox(tr("No cards for this month yet."), null, null, "mgr-empty"));
  sec.append(el("div", { class: "mgr-cards", id: "mgr-cards" }, cards.filter((c) => !c.placeholder).map((c) => mgrCardEl(c, st)),
    el("div", { class: "mgr-small" }, cards.filter((c) => c.placeholder).map((c) => mgrCardEl(c, st)), add)));
}

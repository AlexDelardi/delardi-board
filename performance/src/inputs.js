/* ===========================================================================
   The month's inputs: the store target, visits, rate, and the target split:
   who carries which share of the store target, whether commission applies to
   them and whether they are eligible for the motivation programmes. Under the
   split, read-only, the programmes of the scheme in force that month.
   The server works the personal targets out again from the shares, refuses a
   split that does not add up to exactly 100%, logs every change and answers
   with the month recomputed. Programme counts and "Paid" are on the Incentive
   screen (incentive.js).
   ========================================================================= */
Object.assign(RU, {
  "The big ticket bonus is not in this estimate: it depends on the receipts.": "Бонус за чек в эту оценку не входит: он зависит от чеков.",
  "Inputs for {m}": "Вводные за {m}", "Inputs are always typed in so'm": "Вводные всегда вводятся в сумах", "The month": "Месяц",
  "Store target, so'm": "План магазина, сум", "Planned tickets": "Плановое число чеков", "of which large tickets": "из них крупных", "Planned value of large tickets, so'm": "Плановая сумма крупных чеков, сум",
  "Visits to the boutique": "Визиты в бутик", "USD rate for the month": "Курс USD на месяц", "Note": "Заметка",
  "empty = 12 000": "пусто = 12 000",
  "Planned tickets are needed for the bridge from plan.": "Плановое число чеков нужно для разбора отклонения от плана.",
  "Seller": "Продавец", "Commission applies": "Комиссия начисляется", "Paid, so'm": "Выплачено, сум",
  "Remove": "Убрать",
  "Saved.": "Сохранено.",
  "Check the figures marked.": "Проверьте отмеченные значения.",
  "{name} removed from the split.": "{name}: убрано из распределения.", "Row removed from the split.": "Строка убрана из распределения.",
  "The split has changed since. Add the person again.": "Распределение с тех пор изменилось. Добавьте сотрудника заново.",
  "The tool is being updated. Nothing was saved. Try again in a few minutes.": "Инструмент обновляется. Ничего не сохранено. Повторите через несколько минут.",
  "Last saved by {who}, {when}": "Последнее сохранение: {who}, {when}",
  "Nothing typed in for this month yet": "За этот месяц пока ничего не введено",
  "Changed targets are listed before they are saved.": "Перед сохранением появится список изменений в планах.",
  "The rate is how many so'm one dollar costs: from 1 000 to 100 000.": "Курс: сколько сум стоит один доллар, от 1 000 до 100 000.",
  "Saving…": "Сохраняем…", "No": "Нет",
  "A figure cannot be below zero.": "Значение не может быть меньше нуля.",
  "The rate must be above zero.": "Курс должен быть больше нуля.",
  "Planned large tickets cannot be more than planned tickets.": "Крупных чеков в плане не может быть больше, чем чеков всего.",
  "The planned value of large tickets cannot be more than the plan.": "Плановая сумма крупных чеков не может превышать план.",
  "Appointments cannot be more than visits.": "Визитов по записи не может быть больше, чем визитов всего.",
  /* the target split */
  "Target split": "Распределение плана",
  "The store target is shared out between people. Type a share or a personal target: the other one follows.": "План магазина делится между сотрудниками. Введите долю или личный план: второе значение посчитается само.",
  "Person": "Сотрудник", "Share, %": "Доля, %", "Share": "Доля", "Personal target, so'm": "Личный план, сум", "Eligible for programmes": "Участвует в программах",
  "Choose…": "Выберите…",
  "Add a person": "Добавить сотрудника", "Copy last month": "Скопировать прошлый месяц", "Change the split": "Изменить распределение",
  "Nobody has a target this month yet.": "В этом месяце план пока никому не назначен.",
  "Shares add up to {p}.": "Доли в сумме дают {p}.",
  "Shares add up to {p}. {q} of the store target is not given to anyone.": "Доли в сумме дают {p}. {q} плана магазина никому не назначено.",
  "Shares add up to {p}. That is {q} more than the store target.": "Доли в сумме дают {p}. Это на {q} больше плана магазина.",
  "Save is off until the shares add up to exactly 100%.": "Сохранить нельзя, пока доли не дадут ровно 100%.",
  "Shares must add up to 100%.": "Доли должны давать в сумме 100%.",
  "Choose a person in every row.": "Выберите сотрудника в каждой строке.",
  "Set the store target before splitting it between people.": "Сначала введите план магазина, затем делите его между сотрудниками.",
  "The store target cannot be cleared while it is split between people.": "Нельзя убрать план магазина, пока он распределён между сотрудниками.",
  "The store target is too small to split this way.": "План магазина слишком мал для такого распределения.",
  "Choose each person from the list.": "Выберите каждого сотрудника из списка.",
  "A share is a number above 0 and up to 100, with at most two decimals.": "Доля: число больше 0 и не больше 100, не более двух знаков после запятой.",
  "A person can be in the split only once.": "Сотрудник может быть в распределении только один раз.",
  "That person is not on the list of salespeople.": "Этого сотрудника нет в списке продавцов.",
  "A person with programme counts or a paid amount saved for this month cannot leave the split. Clear them on the Incentive screen first.":
    "Сотрудника с введённым количеством по программам или выплатой за этот месяц нельзя убрать из распределения. Сначала очистите их на экране «Мотивация».",
  "The split was replaced by last month's.": "Распределение заменено прошлым месяцем.",
  "The month has changed since. Nothing was put back.": "Месяц с тех пор изменился. Ничего не возвращено.",
  "Everyone on the list is already in the split.": "Все сотрудники из списка уже в распределении.",
  "Nobody can be given a target yet. A person needs the Sells tick in Access. Ask the administrator.":
    "Назначить план пока некому. Сотруднику нужна отметка «Продаёт» в «Доступе». Обратитесь к администратору.",
  "Left out, not on the list of salespeople: {names}.": "Не перенесены, нет в списке продавцов: {names}.",
  "This month was saved with typed targets. The shares shown are worked out from them.": "Этот месяц сохранён с планами, введёнными вручную. Показанные доли посчитаны по ним.",
  "The personal target follows the share, to two decimals. The last person takes the rounding, so the targets add up to the store target.":
    "Личный план считается по доле с точностью до двух знаков. Округление достаётся последнему сотруднику, чтобы планы в сумме давали план магазина.",
  /* the preview */
  "What this split means": "Что означает это распределение",
  "Of target": "От плана", "Sales needed, so'm": "Нужные продажи, сум", "Commission, so'm": "Комиссия, сум",
  "Cost of the scheme at plan, so'm": "Стоимость схемы при выполнении плана, сум",
  "Commission here is before the store guardrail.": "Комиссия здесь показана до коэффициента магазина.",
  "Commission at plan": "Комиссия при 100% плана", "Programmes, at most": "Программы, не более", "Total, at most": "Итого, не более",
  "{n} eligible × {v}": "{n} участв. × {v}", "{p} of the store target": "{p} от плана магазина",
  "Before the store guardrail. Programmes are shown at their ceiling: what they pay depends on the tickets.": "Без учёта коэффициента магазина. Программы показаны по максимуму: фактическая выплата зависит от чеков.",
  "Commission does not apply to anyone in this split.": "В этом распределении комиссия никому не начисляется.",
  /* the programmes */
  "Motivation programmes": "Программы мотивации",
  "Every cap is per person. If two people each sell two watches, both are paid for two.": "Каждый лимит считается на одного человека. Если двое продали по двое часов, каждому платят за двое.",
  "Pays, so'm": "Выплата, сум", "Cap per month": "Лимит в месяц", "Condition": "Условие",
  "Most one person can earn on programmes in a month: {v}.": "Максимум по программам на одного человека в месяц: {v}.",
  "Read only.": "Только просмотр.",
  "Any watch": "Любые часы", "Any piece of jewellery": "Любое украшение", "Any piece in the category {c}": "Любое изделие категории {c}", ", except {b}": ", кроме {b}",
  "Each piece of {b}": "Каждое изделие {b}", "Two or more items on one receipt": "Два и более изделия в одном чеке",
  "First purchase of a new client": "Первая покупка нового клиента",
  "A client with no purchase for more than 250 days who buys again": "Клиент без покупок более 250 дней, который покупает снова",
  "Commission bands": "Ставки комиссии", "Personal target reached": "Выполнение личного плана", "Commission on own sales": "Комиссия с собственных продаж",
  "from {p}": "от {p}", "below {p}": "ниже {p}",
  "Store guardrail": "Коэффициент магазина", "Store target reached": "Выполнение плана магазина", "Commission is multiplied by": "Комиссия умножается на",
  "The guardrail changes commission only, never the programmes.": "Коэффициент магазина меняет только комиссию, программы не затрагивает.",
  "This scheme has no programmes.": "В этой схеме нет программ.",
  /* the confirm */
  "Save the targets for {m}?": "Сохранить планы за {m}?", "Save the inputs for {m}?": "Сохранить вводные за {m}?",
  "The personal targets and the incentive estimate follow at once.": "Личные планы и оценка мотивации пересчитаются сразу.",
  "Store target": "План магазина", "removed from the split": "убран из распределения", "yes": "да", "no": "нет",
  "Commission applies: {name}": "Комиссия начисляется: {name}", "Eligible for programmes: {name}": "Участвует в программах: {name}",
  "Target split: {name}": "Распределение: {name}",
  /* what somebody else's save does to the personal targets typed here */
  "The store target is now {v}, not {w}.": "План магазина теперь {v}, а не {w}.", "The store target is now {v}.": "План магазина теперь {v}.", "The store target is now empty.": "План магазина теперь не задан.",
  "The shares are now {list}.": "Доли теперь: {list}.", "Nobody is in the target split now.": "В распределении плана теперь никого нет.",
  "The month is now split by shares: {list}.": "Месяц теперь распределён по долям: {list}.",
  "The personal targets follow it.": "Личные планы меняются вслед за ним.", "That changes these personal targets:": "От этого меняются личные планы:",
  "on your screen {v}": "на вашем экране {v}", "not on your screen": "на вашем экране не было", "will be saved {v}": "будет сохранено {v}", "now {v}": "теперь {v}",
});

/* ------------------------------------------------------------ shares
   A share is held as hundredths of a percent (62.25% = 6225), so sums are exact. */
// Typed text → { value: hundredths | null (empty), invalid }. A comma or a dot; above 0, up to 100, two decimals at most.
function readShare(raw) {
  const t = String(raw === null || raw === undefined ? "" : raw).trim().replace(/\s/g, "").replace(/%$/, "").replace(",", ".");
  if (!t) return { value: null, invalid: false };
  if (!/^\d{1,3}(\.\d{1,2})?$/.test(t)) return { value: null, invalid: true };
  const v = Math.round(Number(t) * 100);
  return v > 0 && v <= 10000 ? { value: v, invalid: false } : { value: null, invalid: true };
}
// 6225 → "62.25" ("62,25" in Russian); 5000 → "50"
const shareText = (v100) => (v100 === null || v100 === undefined ? "" : String(v100 / 100).replace(".", LANG === "ru" ? "," : "."));
const sharePct = (v100) => shareText(v100) + "%";
// store target × share, to whole so'm (half up), as the database does it
const shareTarget = (store, v100) => Number((BigInt(Math.round(store)) * BigInt(v100) + 5000n) / 10000n);
// 100% spread equally over n rows, to two decimals; the last row takes what is left
const equalShares = (n) => Array.from({ length: n }, (_, k) => (k < n - 1 ? Math.floor(10000 / n) : 10000 - Math.floor(10000 / n) * (n - 1)));

// The store target as typed in the form.
const storeOf = (f) => planOf(readAmount(f.v.plan_uzs).value);

// The split as it stands in the form: the store target, each row's share and personal target, and the sum of the shares.
// When the shares total exactly 100% the last row takes the rounding, so the targets add up to the store target.
function splitCalc(f) {
  const store = storeOf(f);
  const rows = f.split.rows.map((r) => { const s = readShare(r.share); return { r, s100: s.value, bad: s.invalid, target: null }; });
  const sum = rows.reduce((a, x) => a + (x.s100 || 0), 0);
  if (store !== null) {
    const whole = rows.length > 0 && sum === 10000 && rows.every((x) => x.s100 !== null);
    let left = store;
    rows.forEach((x, k) => { if (x.s100 === null) return; x.target = whole && k === rows.length - 1 ? left : shareTarget(store, x.s100); left -= x.target; });
  }
  return { store, rows, sum };
}
// Why Save is off, or null: with at least one row the shares must total exactly 100%.
const splitBlock = (f, c) => (f.split.edit && c.rows.length && c.sum !== 10000 ? "Save is off until the shares add up to exactly 100%." : null);

const inPeople = () => (S.inDoc && S.inDoc.doc && S.inDoc.doc.inputs.people) || [];
// The name a row is shown under: the person's sales-rep name, else the name the row was saved with.
function personName(row) {
  const p = inPeople().find((x) => x.person_id === row.person_id);
  return p ? p.label : (row.name || "");
}

// The form is built once per month from the document and then lives in S.form, so a redraw (language) keeps what was typed.
function inputsForm(doc) {
  const d = doc || S.inDoc.doc, i = d.inputs, txt = boxUZS;
  // a month saved before the split by share holds typed targets: shown as they are until "Change the split"
  const legacy = i.sellers.length > 0 && i.sellers.some((s) => s.share_derived);
  const rowOf = (s) => ({ person_id: s.person_id || "", name: s.name || s.seller, share: shareText(num(s.share_pct) === null ? null : Math.round(num(s.share_pct) * 100)),
    target: boxUZS(s.plan_uzs), commission: s.commission !== false, eligible: s.eligible !== false });
  return {
    month: S.inMonth, busy: false, err: null, both: new Set(), kept: new Map(),
    v: { plan_uzs: txt(planOf(i.plan_uzs)), plan_tickets: txt(i.plan_tickets), plan_large_tickets: txt(i.plan_large_tickets), plan_large_uzs: txt(i.plan_large_uzs),
      visits: txt(i.visits), visits_appointment: txt(i.visits_appointment), fx: num(i.fx) === null ? "" : String(num(i.fx)), note: i.note || "" },
    // edit: the rows are in the form and are sent with Save. hand: a share was set on purpose (typed, saved or copied), so
    // a new row no longer spreads the shares equally. skipped: names "Copy last month" or "Change the split" left out.
    split: { legacy, edit: !legacy, rows: legacy ? [] : i.sellers.map(rowOf), hand: i.sellers.length > 0, skipped: [] },
  };
}

// What the form holds, to tell a change from what was loaded: a row added and left empty is not a change.
function inputsKey(f) {
  const rows = f.split.edit ? f.split.rows.filter((r) => r.person_id || !blank(r.share)).map((r) => { const s = readShare(r.share); return [r.person_id, s.invalid ? "?" + r.share : s.value, r.commission, r.eligible]; }) : null;
  // by value: the same figure typed with other spaces is no change, nor is a store target of 0 where there is none
  const v = Object.keys(f.v).map((k) => { if (k === "note") return f.v[k].trim(); if (k === "fx") { const t = rateText(f.v[k]); return t && Number(t) > 0 ? Number(t) : t; } const r = readAmount(f.v[k]); return r.invalid ? "?" + f.v[k] : k === "plan_uzs" ? planOf(r.value) : r.value; });
  return JSON.stringify([v, rows]);
}
const rateText = (t) => String(t).trim().replace(/\s/g, "").replace(",", ".");
// The month's inputs differ from what was loaded (a failed save leaves them so; a good one builds the form again).
function inputsDirty() {
  const f = S.form;
  return !!f && !f.saving && S.canEdit && S.screen === "inputs" && f.month === S.inMonth && inputsKey(f) !== f.orig;
}

/* The month was read again under what is typed (d; null: it could not be). A save writes every figure of the form, so what the
   person has not changed follows the file: a figure, the people with their shares (one thing: they add up to 100%), a tick. What
   both have changed, each another way, stays as typed and is remembered in f.both (the figure's name, "share:" and the person)
   until it is saved or is the same again: Save names it (inputsAsk). What only the file has changed is in f.kept (keptMark): a
   figure's name, or a tick or "share" with the person ("eligible:" and the person). */
function inMeet(f, d) {
  const was = S.inDoc && S.inDoc.key === f.month && S.inDoc.doc ? inputsForm() : null, both = f.both;
  if (d) takeDoc(f.month, d); else markOld("monthDoc", "yearDoc", "brandDoc", "rulesDoc", "inDoc");
  if (!d || !was) return;
  const now = inputsForm(d), fig = (x, k) => inputsKey({ v: { [k]: x.v[k] }, split: {} });
  f.orig = inputsKey(now);                         // before the form takes over parts of it
  if (f.orig !== inputsKey(was)) kitUndoClear();       // what the bar would bring back stood beside other figures
  for (const k of Object.keys(f.v)) {
    keptMark(f.kept, k, fig(f, k), fig(was, k), fig(now, k), f.v[k]);
    if (fig(f, k) === fig(now, k) || fig(f, k) === fig(was, k)) { f.v[k] = now.v[k]; both.delete(k); } else if (fig(now, k) !== fig(was, k)) both.add(k);
  }
  const rows = (x) => (x.split.edit ? x.split.rows.filter((r) => r.person_id || !blank(r.share)) : []), row = (x, id) => rows(x).find((r) => id && r.person_id === id);
  const share = (r) => (r ? readShare(r.share).value : null), shares = (x) => x.split.edit && JSON.stringify(rows(x).map((r) => [r.person_id, share(r)])), TICKS = ["commission", "eligible"];
  // a person they have added has both ticks on, unless it is said
  for (const n of rows(now)) { const r = row(f, n.person_id), w = row(was, n.person_id); if (r ? w : !w) TICKS.forEach((k) => (w ? keptMark(f.kept, k + ":" + n.person_id, r[k], w[k], n[k], w[k]) : keptMark(f.kept, k + ":" + n.person_id, true, true, n[k], null))); }
  const everybody = new Set([was, now, f].flatMap(rows).map((r) => r.person_id).filter(Boolean));
  const ticked = rows(f).flatMap((r) => { const w = row(was, r.person_id); return w ? TICKS.filter((k) => r[k] !== w[k]).map((k) => [r, k]) : []; });
  if (shares(f) === shares(was) && ticked.every(([r]) => row(now, r.person_id))) {
    Object.assign(f.split, now.split);             // the same object: Undo of the copy writes into it
    ticked.forEach(([r, k]) => { row(f, r.person_id)[k] = r[k]; });
    both.forEach((k) => { if (k.startsWith("share:")) both.delete(k); });
    everybody.forEach((id) => { const w = share(row(was, id)); keptMark(f.kept, "share:" + id, w, w, share(row(now, id)), { s100: w, name: personName(row(was, id) || row(now, id) || {}) }); });
  } else {
    rows(f).forEach((r) => { const w = row(was, r.person_id), n = row(now, r.person_id); r.typed = null; if (w && n) TICKS.forEach((k) => { if (r[k] === w[k]) r[k] = n[k]; }); });
    for (const id of everybody) {
      f.kept.delete("share:" + id);                // the shares are typed here: they all go as they are in the form
      const mine = share(row(f, id)), there = share(row(now, id));
      if (mine === there) both.delete("share:" + id); else if (there !== share(row(was, id))) both.add("share:" + id);
    }
  }
}

/* ------------------------------------------------- what both variants show */
// "Shares add up to …": one line under the split.
function sumLine(c) {
  const p = sharePct(c.sum), d = Math.abs(10000 - c.sum);
  const text = !c.rows.length ? tr("Nobody has a target this month yet.")
    : c.sum === 10000 ? tr("Shares add up to {p}.", { p })
      : c.sum < 10000 ? tr("Shares add up to {p}. {q} of the store target is not given to anyone.", { p, q: sharePct(d) })
        : tr("Shares add up to {p}. That is {q} more than the store target.", { p, q: sharePct(d) });
  return el("p", { class: "notice in-sum" + (c.rows.length && c.sum !== 10000 ? " off" : ""), id: "in-sum", "aria-live": "polite", text });
}
// The commission a person earns at an attainment of their own target: the highest band reached, on their own sales.
function bandRate(rules, att) {
  const b = (rules.bands || []).filter((x) => att >= num(x.from)).sort((x, y) => num(y.from) - num(x.from))[0];
  return b ? num(b.rate) : 0;
}
// Before Save: for each person with commission, the sales needed at 80 / 100 / 120% of their target and the commission
// there; then what the scheme costs at plan. people: [{ name, target, commission, eligible }], complete rows only.
function splitPreview(people, rules, store) {
  if (!rules || !people.length) return el("div", { id: "in-preview", hidden: true });
  const paid = people.filter((p) => p.commission), kids = [];
  if (!paid.length) kids.push(el("p", { class: "note", text: tr("Commission does not apply to anyone in this split.") }));
  else kids.push(el("div", { class: "in-people" }, paid.map((p) => {
    const t = kitTable({ cls: "in-preview", caption: p.name, fold: 330, more: incTwo("in-preview", true),
      cols: [{ label: tr("Of target") }, { label: tr("Sales needed, so'm"), r: 1 }, { label: tr("Rate"), r: 1 }, { label: tr("Commission, so'm"), r: 1 }],
      rows: [0.8, 1, 1.2].map((a) => { const sales = Math.round(p.target * a), rate = bandRate(rules, a);
        return { attrs: { "data-at": String(Math.round(a * 100)) }, cells: [fmtPct(a, 0), fmtUZS(sales), fmtPct(rate, 2), fmtUZS(Math.round(sales * rate))] }; }) });
    t.setAttribute("data-person", p.name);
    return el("div", { class: "in-who" }, el("h3", { class: "in-sub", text: p.name }), t); })),
  el("p", { class: "note", text: tr("Commission here is before the store guardrail.") }));
  if (store) {
    const comm = paid.reduce((a, p) => a + Math.round(p.target * bandRate(rules, 1)), 0), elig = people.filter((p) => p.eligible).length;
    const cap = num(rules.person_cap) !== null ? num(rules.person_cap) : progMost(rules);
    kids.push(el("h3", { class: "in-sub", text: tr("Cost of the scheme at plan, so'm") }),
      facts([
        fact("Commission at plan", fmtUZS(comm)),
        fact("Programmes, at most", fmtUZS(cap * elig), tr("{n} eligible × {v}", { n: elig, v: fmtUZS(cap) })),
        fact("Total, at most", fmtUZS(comm + cap * elig), tr("{p} of the store target", { p: fmtPct((comm + cap * elig) / store, 2) }))], "in-cost"),
      el("p", { class: "note", text: tr("Before the store guardrail. Programmes are shown at their ceiling: what they pay depends on the tickets.") }),
      bigRule(rules) ? el("p", { class: "note", id: "in-cost-big", text: tr("The big ticket bonus is not in this estimate: it depends on the receipts.") }) : null);
  }
  return frame(tr("What this split means"), null, kids, null, "in-preview");
}
// every programme at its cap
const progMost = (rules) => (rules.programmes || []).reduce((a, g) => a + num(g.pays) * num(g.max), 0);
// A programme's condition in plain words, from the kind of its rule.
function progCondition(p) {
  const r = p.rule || {}, list = (a) => (a || []).join(", ");
  if (r.kind === "multi_item") return tr("Two or more items on one receipt");
  if (r.kind === "lifecycle" && r.value === "new") return tr("First purchase of a new client");
  if (r.kind === "lifecycle" && r.value === "recaptured") return tr("A client with no purchase for more than 250 days who buys again");
  if (r.kind === "brand" && (r.brands || []).length) return tr("Each piece of {b}", { b: list(r.brands) });
  if (r.kind === "category") {
    const what = r.category === "watch" ? tr("Any watch") : r.category === "jewellery" ? tr("Any piece of jewellery") : tr("Any piece in the category {c}", { c: r.category || "" });
    return what + ((r.exclude_brands || []).length ? tr(", except {b}", { b: list(r.exclude_brands) }) : "");
  }
  return "—";
}
// The scheme in force that month, read-only: its programmes, the cap per person, the commission bands and the guardrail.
function schemeBlock(d) {
  if (!d.incentive) return [frame(tr("Motivation programmes"), null, el("p", { class: "note", id: "in-noscheme", text: tr("No incentive scheme is on file for this month.") }))];
  const sc = d.incentive.scheme, rules = sc.rules || {}, progs = rules.programmes || [], ru = LANG === "ru", cap = num(rules.person_cap);
  const named = el("span", { class: "aside" }, el("span", { id: "in-scheme", text: tr("Scheme") + ": " + sc.name + ", " + tr("in force from {m}", { m: incMonthFrom(sc.valid_from) }) + "." }), " " + tr("Read only."));
  const out = [frame(tr("Motivation programmes"), named, progs.length ? [
    el("p", { class: "note in-how", id: "in-caps", text: tr("Every cap is per person. If two people each sell two watches, both are paid for two.") }),
    kitTable({ cls: "in-programmes", id: "in-programmes", caption: tr("Motivation programmes"), fold: 560, more: ".tbl.in-programmes td.c-cond { grid-column: 1 / -1; }\n" + incTwo("in-programmes", true),
      cols: [{ label: tr("Programme") }, { label: tr("Pays, so'm"), r: 1 }, { label: tr("Cap per month"), r: 1 }, { label: tr("Condition"), cls: "c-cond" }],
      rows: progs.map((p) => ({ attrs: { "data-key": p.key }, cells: [(ru && p.label_ru) || p.label || p.key, fmtUZS(p.pays), fmtNum(p.max), progCondition(p)] })) }),
    el("p", { class: "note", id: "in-person-cap" }, figures(tr("Most one person can earn on programmes in a month: {v}.", { v: soms(cap === null ? progMost(rules) : cap)
      + (cap === null ? " (" + progs.map((p) => fmtNum(p.max) + " × " + fmtUZS(p.pays)).join(" + ") + ")" : "") }))),
  ] : el("p", { class: "note", text: tr("This scheme has no programmes.") }))];
  if (bigRule(rules)) out.push(frame(tr("Big ticket bonus"), null, bigWords(bigRule(rules)), null, "in-big"));
  const bands = (rules.bands || []).slice().sort((a, b) => num(a.from) - num(b.from)), from = (v) => tr("from {p}", { p: fmtPct(v, 0) }), two = [];
  if (bands.length) two.push(frame(tr("Commission bands"), null, kitTable({ cls: "in-rules", id: "in-bands", caption: tr("Commission bands"),
    cols: [{ label: tr("Personal target reached") }, { label: tr("Commission on own sales"), r: 1 }],
    rows: (num(bands[0].from) > 0 ? [[tr("below {p}", { p: fmtPct(bands[0].from, 0) }), fmtPct(0, 2)]] : []).concat(bands.map((b) => [from(b.from), fmtPct(b.rate, 2)])) })));
  const guard = Array.isArray(rules.guardrail) ? rules.guardrail.slice().sort((a, b) => num(a.from) - num(b.from)) : [];
  if (guard.length) two.push(frame(tr("Store guardrail"), null, [kitTable({ cls: "in-rules", id: "in-guard", caption: tr("Store guardrail"),
    cols: [{ label: tr("Store target reached") }, { label: tr("Commission is multiplied by"), r: 1 }], rows: guard.map((g) => [from(g.from), "×" + fmtNum(g.factor, 2)]) }),
    el("p", { class: "note", text: tr("The guardrail changes commission only, never the programmes.") })]));
  if (two.length === 2) { const p = pair(two[0], two[1]); p.classList.add("in-two"); out.push(p); } else out.push(...two);
  return out;
}
// The split as text: a month saved with typed targets while it has not been changed, and the whole of it for a person
// who can look but not change.
function splitText(d) {
  const i = d.inputs, yes = (v) => (v !== false ? tr("Yes") : tr("No")), legacy = i.sellers.some((s) => s.share_derived);
  if (!i.sellers.length) return [el("p", { class: "notice in-sum", id: "in-sum", text: tr("Nobody has a target this month yet.") })];
  const sum = i.sellers.reduce((a, s) => a + (num(s.share_pct) === null ? 0 : Math.round(num(s.share_pct) * 100)), 0);
  return [
    legacy ? el("p", { class: "note in-how", id: "in-legacy", text: tr("This month was saved with typed targets. The shares shown are worked out from them.") }) : null,
    kitTable({ cls: "in-split-text", id: "in-split", caption: tr("Target split"), fold: 620, paper: true, more: incTwo("in-split-text", true),
      cols: [{ label: tr("Person") }, { label: tr("Share"), r: 1 }, { label: tr("Personal target, so'm"), r: 1 }, { label: tr("Commission applies") }, { label: tr("Eligible for programmes") }],
      rows: i.sellers.map((s) => [s.name || s.seller, num(s.share_pct) === null ? "—" : sharePct(Math.round(num(s.share_pct) * 100)), num(s.plan_uzs) === null ? "—" : fmtUZS(s.plan_uzs), yes(s.commission), yes(s.eligible)]) }),
    legacy ? null : sumLine({ rows: i.sellers, sum }),
  ];
}
const savedPeople = (d) => d.inputs.sellers.filter((s) => num(s.plan_uzs) !== null).map((s) => ({ name: s.name || s.seller, target: num(s.plan_uzs), commission: s.commission !== false, eligible: s.eligible !== false }));
const formPeople = (c) => c.rows.filter((x) => x.r.person_id && x.target !== null).map((x) => ({ name: personName(x.r), target: x.target, commission: !!x.r.commission, eligible: !!x.r.eligible }));

/* ------------------------------------------------------------- the form */
// After a keystroke in the split or in the store target: the other box of each row, the sum line, the preview and Save
// follow, without drawing the form again (the box being typed in keeps the keyboard). skip: the personal-target box in use.
function refreshSplit(skip) {
  const f = S.form;
  if (!f || !f.split.edit || !$("#in-split")) return;
  const c = splitCalc(f), trs = document.querySelectorAll("#in-split tbody tr");
  c.rows.forEach((x, k) => {
    const row = trs[k]; if (!row) return;
    const sh = row.querySelector(".in-p-share"), tg = row.querySelector(".in-p-target");
    if (sh !== document.activeElement && sh.value !== x.r.share) sh.value = x.r.share;
    if (tg !== skip) { x.r.target = boxUZS(x.target); if (tg.value !== x.r.target) tg.value = x.r.target; }
  });
  const sum = $("#in-sum"); if (sum) sum.replaceWith(sumLine(c));
  const pv = $("#in-preview"), d = S.inDoc.doc;
  if (pv) pv.replaceWith(splitPreview(formPeople(c), d.incentive ? d.incentive.scheme.rules : null, c.store));
  const why = splitBlock(f, c), btn = $("#in-save"), note = $("#in-save-why");
  if (btn) btn.disabled = f.busy || !!why;
  if (note) { note.textContent = why ? tr(why) : ""; note.hidden = !why; }
}
// Remove: the row goes at once, with no question (nothing is saved until Save), and the kit's undo bar puts it back in
// its place for a few seconds. Undo is refused once the form is another one (a save, another month) or the person has
// been chosen again in another row.
function removeSplitRow(k) {
  const f = S.form, sp = f.split, gone = sp.rows.splice(k, 1)[0], name = personName(gone);
  renderAll();
  kitUndo({ text: name ? tr("{name} removed from the split.", { name }) : tr("Row removed from the split."), lang: LANG, undo: () => {
    if (S.form !== f || f.busy || (gone.person_id && sp.rows.some((r) => r.person_id === gone.person_id))) throw new Error(tr("The split has changed since. Add the person again."));
    sp.rows.splice(Math.min(k, sp.rows.length), 0, gone);
    renderAll();
  } });
}

// "Add a person": while no share was set on purpose, the shares are spread equally over the rows; after that a new row starts empty.
function addPerson() {
  const f = S.form;
  f.split.rows.push({ person_id: "", name: "", share: "", target: "", commission: true, eligible: true });
  if (!f.split.hand) equalShares(f.split.rows.length).forEach((v, k) => { f.split.rows[k].share = shareText(v); });
  renderAll();
  const sel = document.querySelectorAll("#in-split .in-p-person"); if (sel.length) sel[sel.length - 1].focus();
}
// Rows from saved rows (last month's, or this month's typed targets): people still on the list only; the others are named.
function fillSplit(from) {
  const f = S.form, people = inPeople();
  const found = from.map((s) => ({ s, p: people.find((x) => (s.person_id && x.person_id === s.person_id) || (!s.person_id && x.seller === s.seller)) }));
  f.split.rows = found.filter((x) => x.p).map(({ s, p }) => ({ person_id: p.person_id, name: p.label, share: shareText(num(s.share_pct) === null ? null : Math.round(num(s.share_pct) * 100)),
    target: "", commission: s.commission !== false, eligible: s.eligible !== false }));
  f.split.skipped = found.filter((x) => !x.p).map((x) => x.s.name || x.s.seller);
  f.split.edit = true; f.split.hand = true;
  renderAll();
}
// "Copy last month": at once, without a question (nothing is saved until Save). Where it replaces a split, the kit's undo
// bar gives back the people, the shares and the ticks as they stood.
function copyLastMonth(prev) {
  const f = S.form, sp = f.split, was = { ...sp }, rowsNow = () => JSON.stringify(JSON.parse(inputsKey(f))[1]), before = rowsNow();
  const held = sp.edit ? sp.rows.some((r) => r.person_id || !blank(r.share)) : S.inDoc.doc.inputs.sellers.length > 0;
  kitUndoClear();                                  // a row removed from the old split has no place in the new one
  fillSplit(prev);
  if (!held || rowsNow() === before) return;
  kitUndo({ text: tr("The split was replaced by last month's."), lang: LANG, undo: () => {
    if (S.form !== f || f.busy) throw new Error(tr("The month has changed since. Nothing was put back."));
    Object.assign(sp, was);
    renderAll();
  } });
}

// The month Inputs opens on: the one the address names or the person chose in this tab; else the running month until its
// target is saved, and from then on the month ahead. Which of the two it is stands in the running month's document.
// A month chosen, or found this way, holds while the month it was chosen in runs: with a new month the question is new.
function inChoose(m) { S.inMonth = m; S.inSince = thisMonth(); sstore(IN_MONTH_KEY, m + " " + S.inSince); }
// Inputs opened again: the month is asked for again. A save writes every figure of the form, so a form built on what was
// read before would put the older figures back over what somebody else has saved meanwhile.
function inDecide() {
  if (S.inMonth && S.inSince !== thisMonth()) S.inMonth = null;
  if (S.inMonth && S.inDoc && !S.inDoc.busy && !docOld(S.inDoc)) S.inDoc = null;      // an old one goes by itself (docs.js freshen)
  if (S.inMonth || !S.span) return;
  const [kept, since] = String(sstore(IN_MONTH_KEY) || "").split(" "), now = thisMonth() < S.span.first ? S.span.last : thisMonth();
  S.inSince = thisMonth();
  if (since === S.inSince && monthIn(kept, S.span.first, inputsLast())) S.inMonth = kept;
  else {
    const here = [S.monthDoc, S.inDoc].filter((x) => x && x.key === now), st = here.find((x) => x.doc);
    if (st) S.inMonth = planOf(st.doc.inputs.plan_uzs) === null ? now : addMonths(now, 1);
    else if (!here.length || (here[0] === S.monthDoc && !S.monthDoc.busy)) need("inDoc", now);
  }
  if (S.inMonth && S.screen === "inputs") addressPut();
}

function renderInputs(main) {
  const st = S.inMonth ? need("inDoc", S.inMonth) : null, i = st && st.doc ? st.doc.inputs : null;
  const sec = el("section", { class: "screen", id: "screen-inputs" }, pageTop({ title: S.inMonth ? tr("Inputs for {m}", { m: incMonth(S.inMonth) }) : tr("Inputs"),
    meta: S.inMonth ? [periodWords(S.inMonth), el("span", { id: "inputs-cur", text: tr("Inputs are always typed in so'm") }),
      i ? el("span", { id: "inputs-saved", text: i.updated_by ? tr("Last saved by {who}, {when}", { who: i.updated_by, when: fmtWhen(i.updated_at) }) : tr("Nothing typed in for this month yet") }) : null] : null,
    tools: inMonthPicker() }));
  main.append(sec);
  if (!S.inMonth) { if (S.span) pending(sec, S.inDoc || {}, "Loading the month…"); else monthPending(sec); return; }
  if (pending(sec, st, "Loading the month…")) return;
  // Without the edit right the figures are plain text: no field, no Save, nothing to add or remove.
  if (!S.canEdit) { sec.append(el("div", { id: "inputs-values", class: "in-body" }, readOnlyInputs(st.doc)), rulesLink("in-rules")); return; }
  if (!S.form || S.form.month !== S.inMonth) { S.form = inputsForm(); S.form.orig = inputsKey(S.form); }
  const f = S.form, d = st.doc, sp = f.split, prev = d.inputs.prev_sellers || [], rules = d.incentive ? d.incentive.scheme.rules : null;
  // the personal targets as the shares give them now (a redraw starts from the shares, never from a half-typed target)
  const c = splitCalc(f);
  c.rows.forEach((x) => { x.r.target = boxUZS(x.target); });
  const why = splitBlock(f, c), button = (id, run, words, off) => el("button", { type: "button", class: "btn", id, disabled: off || null, onclick: run, text: tr(words) });
  const copy = prev.length ? button("in-copy", () => copyLastMonth(prev), "Copy last month") : null;
  // the div inside the fieldset is needed: Chrome empties frames (container queries) that stand straight in a fieldset when two of them change at once
  const form = el("form", { id: "inputs-form", class: "in-body", novalidate: true, onsubmit: (ev) => { ev.preventDefault(); saveInputs(); } }, el("fieldset", { class: "whole", disabled: f.busy ? true : null }, el("div", {},
    monthFrame(f),
    sp.edit ? [splitFrame(f, c, copy, button), splitPreview(formPeople(c), rules, c.store)] : [
      frame(tr("Target split"), null, [splitText(d), el("p", { class: "in-actions" }, button("in-convert", () => fillSplit(d.inputs.sellers), "Change the split"), copy)]),
      splitPreview(savedPeople(d), rules, planOf(d.inputs.plan_uzs)),
    ],
    el("p", { class: "form-err", id: "in-err", role: "alert", tabindex: "-1", hidden: f.err ? null : true, text: said(f.err) }),
    el("div", { class: "in-save-row" },
      el("button", { type: "submit", class: "btn primary", id: "in-save", disabled: f.busy || why ? true : null, text: tr(f.reading ? "Checking…" : f.busy ? "Saving…" : "Save") }),
      el("span", { class: "small", id: "in-save-why", hidden: why ? null : true, text: why ? tr(why) : "" }),
      el("span", { class: "in-saved-note", id: "in-saved-note", role: "status" }, savedMonth === f.month ? savedFill() : null),
      el("span", { class: "small", id: "in-save-how", text: tr("Changed targets are listed before they are saved.") })))),
    schemeBlock(d));
  // the next edit takes the confirmation away
  form.addEventListener("input", () => showSaved(null));
  sec.append(whyIn(form, f), rulesLink("in-rules"));          // rules.js: the way to "Whose sale it is"
  noteGrow($("#in-note", form));
}

// The month's own figures, each under its name.
const IN_FIGURES = [["in-plan", "plan_uzs", "Store target, so'm"], ["in-plan-tickets", "plan_tickets", "Planned tickets", "Planned tickets are needed for the bridge from plan."], ["in-plan-large", "plan_large_tickets", "of which large tickets"],
  ["in-plan-large-uzs", "plan_large_uzs", "Planned value of large tickets, so'm"], ["in-visits", "visits", "Visits to the boutique"], ["in-appt", "visits_appointment", "of which by appointment"]];
const IN_NAMES = Object.fromEntries(IN_FIGURES.map(([, k, label]) => [k, label]).concat([["fx", "USD rate for the month"], ["note", "Note"]]));
function monthFrame(f) {
  const field = (id, label, node, hint) => el("label", { class: "field", for: id }, el("span", { class: "lbl", text: tr(label) }), node, hint ? el("span", { class: "small", text: tr(hint) }) : null);
  return frame(tr("The month"), null, el("div", { class: "in-grid" },
    IN_FIGURES.map(([id, key, label, hint]) => field(id, label, boxFor(figureBox({ id }, f.v[key], (v) => { f.v[key] = v; if (key === "plan_uzs") refreshSplit(); }), f.v, key), hint)),
    field("in-fx", "USD rate for the month", boxFor(el("input", { type: "text", inputmode: "decimal", id: "in-fx", class: "figure", autocomplete: "off", placeholder: tr("empty = 12 000"), value: f.v.fx, oninput: (e) => { f.v.fx = e.target.value; } }), f.v, "fx")),
    field("in-note", "Note", noteArea("in-note", f.v.note, (v) => { f.v.note = v; }, () => { if (!$("#in-save").disabled) saveInputs(); }))));
}
// A note grows with its words, so a long one is never cut. It is one line of text: Enter saves, as in the other boxes. (On a
// manager's card too, managers.js.)
function noteArea(id, value, put, save, off) {
  return el("textarea", { id, class: "note-box", rows: "1", maxlength: "500", autocomplete: "off", value, disabled: off || null,
    onkeydown: (e) => { if (e.key === "Enter" && !e.isComposing) { e.preventDefault(); save(); } },
    oninput: (e) => { const n = e.target; if (/[\r\n]/.test(n.value)) n.value = n.value.replace(/\s*[\r\n]+\s*/g, " "); put(n.value); noteGrow(n); } });
}
function noteGrow(n) {
  if (!n || CSS.supports("field-sizing", "content")) return;       // css/inputs.css does it where the browser can
  n.style.height = "0"; n.style.height = n.scrollHeight + 2 + "px";
}
window.addEventListener("resize", () => document.querySelectorAll(".note-box").forEach(noteGrow));

// The split being typed: a row per person, what the shares add up to, and what can be done with it.
function splitFrame(f, c, copy, button) {
  const sp = f.split, people = inPeople();
  // no more rows than people; the reason is given only when everyone is really chosen (an empty row speaks for itself)
  const full = people.length > 0 && sp.rows.length >= people.length, allIn = full && people.every((p) => sp.rows.some((r) => r.person_id === p.person_id));
  return frame(tr("Target split"), null, [
    el("p", { class: "note in-how", id: "in-split-how", text: tr("The store target is shared out between people. Type a share or a personal target: the other one follows.") }),
    people.length ? null : el("p", { class: "notice", id: "in-nobody", text: tr("Nobody can be given a target yet. A person needs the Sells tick in Access. Ask the administrator.") }),
    sp.rows.length ? splitRows(f, people) : null,
    sumLine(c),
    sp.skipped.length ? el("p", { class: "note", id: "in-skipped", text: tr("Left out, not on the list of salespeople: {names}.", { names: sp.skipped.join(", ") }) }) : null,
    el("p", { class: "in-actions" }, button("in-add", addPerson, "Add a person", !people.length || full), copy,
      allIn ? el("span", { class: "small", id: "in-full", text: tr("Everyone on the list is already in the split.") }) : null),
    sp.rows.length ? el("p", { class: "note", text: tr("The personal target follows the share, to two decimals. The last person takes the rounding, so the targets add up to the store target.") }) : null]);
}
function splitRows(f, people) {
  const sp = f.split, used = (k) => new Set(sp.rows.filter((_, j) => j !== k).map((r) => r.person_id).filter(Boolean));
  const who = (r, k) => {
    const taken = used(k), opts = people.filter((p) => !taken.has(p.person_id)).map((p) => ({ id: p.person_id, label: p.label }));
    // a person saved in this row who has since left the list stays choosable here, under the saved name
    if (r.person_id && !opts.some((o) => o.id === r.person_id)) opts.unshift({ id: r.person_id, label: r.name || "—" });
    return boxFor(el("select", { class: "in-p-person", "aria-label": tr("Person"), onchange: (e) => { r.person_id = e.target.value; r.name = personName(r); renderAll(); } },
      el("option", { value: "", text: tr("Choose…") }), opts.map((o) => el("option", { value: o.id, selected: o.id === r.person_id ? true : null, text: o.label }))), r, "person_id");
  };
  const share = (r) => boxFor(el("input", { type: "text", inputmode: "decimal", class: "figure in-p-share", autocomplete: "off", maxlength: "7", "aria-label": tr("Share, %"), value: r.share,
    oninput: (e) => { r.share = e.target.value; sp.hand = true; refreshSplit(); } }), r, "share");
  // a typed personal target sets the share (two decimals); leaving the box shows the target that share gives
  const target = (r) => {
    const n = figureBox({ class: "in-p-target", "aria-label": tr("Personal target, so'm") }, blank(r.typed) ? r.target : r.typed, (v) => {
      r.typed = v;
      const t = readAmount(v).value, store = storeOf(f);
      if (t !== null && store) { r.share = shareText(Math.round(t / store * 10000)); sp.hand = true; } else if (blank(v)) r.share = "";
      refreshSplit(n);
    }, () => { r.typed = null; refreshSplit(); });
    return n;
  };
  const tick = (r, key, cls, label) => el("label", { class: "in-tickbox" }, el("input", { type: "checkbox", class: cls, "aria-label": tr(label), checked: r[key] ? true : null, onchange: (e) => { r[key] = e.target.checked; refreshSplit(); } }));
  const t = kitTable({ cls: "in-split", id: "in-split", caption: tr("Target split"), fold: 800, more: IN_FOLD,
    cols: [{ label: tr("Person") }, { label: tr("Share, %"), r: 1 }, { label: tr("Personal target, so'm"), r: 1 }, { label: tr("Commission applies") }, { label: tr("Eligible for programmes") }, { label: tr("Remove"), sr: true }],
    rows: sp.rows.map((r, k) => ({ attrs: { "data-row": String(k) }, cells: [who(r, k), share(r), target(r), tick(r, "commission", "in-p-comm", "Commission applies"), tick(r, "eligible", "in-p-elig", "Eligible for programmes"),
      { cls: "act act-r", kids: el("button", { type: "button", class: "btn in-p-remove", "aria-label": tr("Remove") + (personName(r) ? ": " + personName(r) : ""), onclick: () => removeSplitRow(k), text: tr("Remove") }) }] })) });
  t.classList.add("fields");
  t.querySelectorAll("tbody th").forEach((n) => n.setAttribute("data-label", tr("Person")));
  return t;
}
// Folded: the person's list across the block under its label, then share and target, then the two ticks, side by side.
// Where the block is wide (an iPad held upright) all of a person stands in two lines.
const IN_FOLD = [[" tbody tr", "grid-template-columns: minmax(0, 5fr) minmax(0, 6fr);"], [".fields input.in-p-target", "padding-left: 8px; padding-right: 8px;"],
  [' tbody th[scope="row"]::before', "display: block; padding-bottom: 4px; color: #5B6478; content: attr(data-label); font: 700 12px/1.3 var(--sans); letter-spacing: .1em; text-transform: uppercase;"],
  [" .in-tickbox", "justify-content: flex-start;"]].map(([q, css]) => ".tbl.in-split" + q + " { " + css + " }").join("\n")
  + "\n@container kit-frame (min-width: 600px) {\n" + [[" tbody tr", "grid-template-columns: repeat(3, minmax(0, 3fr)) minmax(0, 4fr);"], [' tbody th[scope="row"]', "grid-column: span 2;"],
    [' tbody th[scope="row"]::before', "display: flex; align-items: flex-end; min-height: 2.6em;"], [" tbody td.act", "grid-column: span 2; align-self: end;"]].map(([q, css]) => ".tbl.in-split" + q + " { " + css + " }").join("\n") + "\n}";

// The month's inputs as values only, for a person who can look but not change. A refusal that arrived while the form was
// open (the right taken away) stays in the same error place.
function readOnlyInputs(d) {
  const f = inputsForm(), i = d.inputs, err = S.form && S.form.month === S.inMonth ? S.form.err : null;
  const plain = (label, value) => el("div", { class: "field" }, el("span", { class: "lbl", text: tr(label) }), el("span", { class: "in-value", text: blank(value) ? "—" : value }));
  return [
    frame(tr("The month"), null, el("div", { class: "in-grid" }, IN_FIGURES.map(([, key, label]) => plain(label, f.v[key])), plain("USD rate for the month", f.v.fx), plain("Note", f.v.note))),
    frame(tr("Target split"), null, splitText(d)),
    splitPreview(savedPeople(d), d.incentive ? d.incentive.scheme.rules : null, planOf(i.plan_uzs)),
    el("p", { class: "form-err", id: "in-err", role: "alert", tabindex: "-1", hidden: err ? null : true, text: said(err) }),
    schemeBlock(d),
  ];
}

// "Saved." by the Save button, or that there was nothing to save (words): kept here, not in the form, because the form is
// rebuilt after a save. It goes on the next edit, after 4 seconds, and with the month it was for.
let savedMonth = null, savedWords = null, savedTimer = null;
const savedFill = () => (savedWords ? [document.createTextNode(tr(savedWords))] : [el("span", { class: "in-tick", "aria-hidden": "true", text: "✓" }), document.createTextNode(" " + tr("Saved."))]);
function showSaved(month, words) {
  clearTimeout(savedTimer);
  savedMonth = month; savedWords = words || null;
  const n = $("#in-saved-note");
  if (n) { n.textContent = ""; if (month) n.append(...savedFill()); }
  if (month) savedTimer = setTimeout(() => showSaved(null), 4000);
}

// A share with the sum it stands for: "70%, 210 000 000 so'm".
const shareSum = (v100, uzs) => (v100 === null ? "—" : sharePct(v100) + (num(uzs) === null ? "" : ", " + soms(uzs)));
const savedShare = (s) => (num(s.share_pct) === null ? null : Math.round(num(s.share_pct) * 100));
// a row saved before the split had people in it is known by its name in the reports
const personOf = (s) => s.person_id || (inPeople().find((p) => p.seller === s.seller) || {}).person_id || s.seller;

/* The store target and the split as they stand on the screen: { store, rows: [{ id, name, s100, target }], mine, typed }. mine: the
   store target or the shares are typed here, not as they were on file when the form was built. typed: a month of typed targets. */
function splitStands(f) {
  const stand = (key) => { const [v, rows] = JSON.parse(key); return JSON.stringify([v[0], (rows || []).map((r) => r.slice(0, 2))]); };      // v[0]: plan_uzs
  return { store: storeOf(f), mine: stand(inputsKey(f)) !== stand(f.orig), typed: !f.split.edit,
    rows: f.split.edit ? splitCalc(f).rows.filter((x) => x.r.person_id).map((x) => ({ id: x.r.person_id, name: personName(x.r), s100: x.s100, target: x.target }))
      : S.inDoc.doc.inputs.sellers.map((s) => ({ id: personOf(s), name: s.name || s.seller, s100: savedShare(s), target: num(s.plan_uzs) })) };
}
/* The store target or the shares were taken from the file under what is typed (inMeet), so a personal target is another sum than the
   one that stood on the screen (was) when Save was pressed: { text: what was taken over, rows: whose target, there and now }, or null.
   Another store target alone moves everybody the same way: said without the list, unless the targets were typed ones until now. */
function targetsMoved(was, now, words) {
  const by = (x, p) => x.rows.find((r) => r.id === p.id), sum = (r) => (r ? r.target : null), say = [];
  const moved = now.rows.concat(was.rows.filter((p) => !by(now, p))).map((p) => [p.name, by(was, p), by(now, p)]).filter(([, a, b]) => sum(a) !== sum(b));
  if (!moved.length) return null;
  const others = JSON.stringify(was.rows.map((r) => [r.id, r.s100])) !== JSON.stringify(now.rows.map((r) => [r.id, r.s100])), turned = was.typed && !now.typed;
  if (was.store !== now.store) say.push(tr(now.store === null ? "The store target is now empty." : was.store === null ? "The store target is now {v}." : "The store target is now {v}, not {w}.", { v: soms(now.store), w: soms(was.store) }));
  if (others || turned) say.push(now.rows.length ? tr(turned ? "The month is now split by shares: {list}." : "The shares are now {list}.", { list: now.rows.map((r) => r.name + " " + sharePct(r.s100)).join(", ") }) : tr("Nobody is in the target split now."));
  const list = others || turned || was.mine;
  return { store: was.store !== now.store, shares: others || turned, text: say.concat(tr(list ? "That changes these personal targets:" : "The personal targets follow it.")).join(" "),
    rows: list ? moved.map(([label, a, b]) => ({ label, was: a ? tr("on your screen {v}", { v: soms(a.target) }) : tr("not on your screen"), becomes: b ? tr(words || "will be saved {v}", { v: soms(b.target) }) : tr("removed from the split") })) : [] };
}

// What a save of the store target or the split changes, for the confirm: one row per change, in the page's language. key: which
// figure or whose share it is, as in f.both.
function targetChanges(f, d, inputs) {
  const i = d.inputs, rows = [], yn = (v) => (v ? tr("yes") : tr("no"));
  if (planOf(i.plan_uzs) !== inputs.plan_uzs) rows.push({ key: "plan_uzs", label: tr("Store target"), was: soms(planOf(i.plan_uzs)), becomes: soms(inputs.plan_uzs) });
  if (!inputs.sellers) return rows;
  const c = splitCalc(f), before = i.sellers, s100 = savedShare, same = (s, x) => personOf(s) === x.r.person_id;
  c.rows.forEach((x) => {
    const name = personName(x.r), old = before.find((s) => same(s, x)), key = "share:" + x.r.person_id;
    if (!old) { rows.push({ key, label: tr("Target split: {name}", { name }), becomes: shareSum(x.s100, x.target) }); }
    else if (s100(old) !== x.s100) rows.push({ key, label: tr("Target split: {name}", { name }), was: shareSum(s100(old), old.plan_uzs), becomes: shareSum(x.s100, x.target) });
    const oc = old ? old.commission !== false : true, oe = old ? old.eligible !== false : true;
    if (oc !== !!x.r.commission) rows.push({ label: tr("Commission applies: {name}", { name }), was: old ? yn(oc) : "", becomes: yn(x.r.commission) });
    if (oe !== !!x.r.eligible) rows.push({ label: tr("Eligible for programmes: {name}", { name }), was: old ? yn(oe) : "", becomes: yn(x.r.eligible) });
  });
  before.filter((s) => !c.rows.some((x) => same(s, x))).forEach((s) => rows.push({ key: "share:" + s.person_id, label: tr("Target split: {name}", { name: s.name || s.seller }),
    was: shareSum(s100(s), s.plan_uzs), becomes: tr("removed from the split") }));
  return rows;
}

// What only somebody else has changed and this save keeps, for the question: the figures, the shares and the ticks, there and now. What
// is told with the personal targets it moves (targetsMoved) is not said twice.
function inputsKept(f, now, shown, moved) {
  const yn = (v) => tr(v ? "yes" : "no"), sum = (t) => soms(readAmount(t).value);
  return [...f.kept].map(([key, { held }]) => {
    const [tick, id] = key.split(":"), of = (x) => id && x.split.rows.find((r) => r.person_id === id), r = of(now);
    if (tick === "share") return moved && moved.shares ? null : { label: tr("Target split: {name}", { name: held.name }), was: held.s100 === null ? "" : sharePct(held.s100), becomes: r ? sharePct(readShare(r.share).value) : tr("removed from the split") };
    if (id) return r && of(f) ? { label: tr(tick === "commission" ? "Commission applies: {name}" : "Eligible for programmes: {name}", { name: personName(r) }), was: held === null ? "" : yn(held), becomes: yn(r[tick]) } : null;
    if (key === "plan_uzs") return moved && moved.store ? null : { label: tr("Store target"), was: sum(held), becomes: sum(now.v.plan_uzs) };
    return { label: tr(IN_NAMES[key]), was: shown({ v: { [key]: held } }, key), becomes: shown(now, key) };
  }).filter(Boolean);
}
// The question before the save (d: the month as it is on file now; stood: splitStands before it was read): what both have changed, whose
// personal target comes out otherwise than it stood on the screen, then what else changes in the store target and the split, which is
// money. Nothing of the first and the last: no question, unless it is a store target or shares typed here that make another sum. → true: save
function inputsAsk(f, d, inputs, stood) {
  const money = targetChanges(f, d, inputs), now = inputsForm(d);
  const shown = (x, k) => (k === "note" ? x.v[k].trim() : k === "fx" ? fmtNum(rateText(x.v[k]), Number(rateText(x.v[k])) % 1 ? 2 : 0) : fmtUZS(readAmount(x.v[k]).value)) || "—";
  const theirs = Object.keys(f.v).filter((k) => f.both.has(k)).map((k) => money.find((r) => r.key === k) || { label: tr(IN_NAMES[k]), was: shown(now, k), becomes: shown(f, k) })
    .concat(money.filter((r) => r.key !== "plan_uzs" && f.both.has(r.key)));
  const moved = targetsMoved(stood, splitStands(f));
  if (!money.length && !theirs.length && !(moved && stood.mine)) return true;
  const rest = money.filter((r) => !theirs.includes(r)), since = sinceBox(theirs, d.inputs, moved);
  return kitConfirm({ title: tr(money.length ? "Save the targets for {m}?" : "Save the inputs for {m}?", { m: incMonth(f.month) }), ok: tr("Save"), lang: LANG,
    body: [since, money.length ? tr("The personal targets and the incentive estimate follow at once.") + (rest.length && since ? " " + ownLine(since, theirs) : "") : null, rest.length ? el("div", { class: "in-changes" }, kitChanges(rest)) : null,
      keptBox(inputsKept(f, now, shown, moved), d.inputs, since)] });
}
// The form as it is sent, each box that cannot be read marked and the reason by Save: null then, and the first box at fault has the cursor.
function inputsRead(f) {
  const off = [], fail = (msg) => { setWhy(f, msg, off); const at = $('#inputs-form [aria-invalid="true"]'); if (at) at.focus(); return null; };
  // every figure is read the same way as in the other tools: spaces, dots and commas group; letters or a minus are refused
  let bad = false, badRate = false;
  const amount = (sel, raw) => { const r = readAmount(raw); if (r.invalid) { bad = true; off.push($(sel)); } return r.value; };
  const v = f.v;
  const inputs = {
    plan_uzs: planOf(amount("#in-plan", v.plan_uzs)), plan_tickets: amount("#in-plan-tickets", v.plan_tickets), plan_large_tickets: amount("#in-plan-large", v.plan_large_tickets),
    plan_large_uzs: amount("#in-plan-large-uzs", v.plan_large_uzs), visits: amount("#in-visits", v.visits), visits_appointment: amount("#in-appt", v.visits_appointment),
    note: v.note.trim() || null, fx: null,
  };
  // so'm for one dollar: "12,1" would be twelve so'm
  const fx = rateText(v.fx), rate = Number(fx);
  if (fx) { if (/^\d+(\.\d{1,2})?$/.test(fx) && rate >= 1000 && rate <= 100000) inputs.fx = rate; else { badRate = true; off.push($("#in-fx")); } }
  // the split is sent only when its rows are in the form: a month saved with typed targets keeps them until "Change the split"
  let noPerson = false;
  if (f.split.edit) {
    // a row added and left untouched (no person, no share) is not part of the split
    f.split.rows = f.split.rows.filter((r) => r.person_id || !blank(r.share));
    const c = splitCalc(f), drawn = () => document.querySelectorAll("#in-split tbody tr");
    if (drawn().length !== c.rows.length) renderAll();
    const trs = drawn();
    c.rows.forEach((x, k) => {
      const at = (cls) => off.push(trs[k] && trs[k].querySelector(cls));
      if (!x.r.person_id) { noPerson = true; at(".in-p-person"); }
      if (x.s100 === null) { bad = true; at(".in-p-share"); }
    });
    inputs.sellers = c.rows.map((x) => ({ person_id: x.r.person_id, share_pct: x.s100 === null ? null : x.s100 / 100, commission: !!x.r.commission, eligible: !!x.r.eligible }));
    if (!bad && !badRate && !noPerson && c.rows.length) {
      if (!(inputs.plan_uzs > 0)) { off.push($("#in-plan")); return fail("Set the store target before splitting it between people."); }
      if (c.sum !== 10000) return fail("Shares must add up to 100%.");
    }
  }
  if (bad) return fail("Check the figures marked.");
  if (badRate) return fail("The rate is how many so'm one dollar costs: from 1 000 to 100 000.");
  if (noPerson) return fail("Choose a person in every row.");
  setWhy(f);
  return inputs;
}
async function saveInputs() {
  const f = S.form;
  if (!f || f.busy || S.locked || !S.canEdit) return;
  // The page went live before the service: the old service does not know the split and would send the database an empty
  // one. Ask once more who is answering (the deploy may have happened since the page was opened); if it is still the old
  // service, nothing is sent.
  if (S.oldService) {
    await refreshRights();
    if (S.form !== f || f.busy || S.locked || !S.canEdit) return;
    if (S.oldService) { setWhy(f, "The tool is being updated. Nothing was saved. Try again in a few minutes."); return; }
  }
  if (!inputsRead(f)) return;
  const month = f.month;
  // nothing of the person's own to save: said, and nothing is sent
  const nothing = (words) => { S.form = null; showSaved(month, words); drawAt("#in-save"); if (saveWaits) toast(tr(words)); return null; };
  if (inputsKey(f) === f.orig) { nothing("Nothing has changed."); return; }
  showSaved(null);
  const look = monthLook(month, (d) => inputsKey(inputsForm(d)) === inputsKey(f));
  // not saved, and somebody else was there first: the targets on the screen are other sums from here on, so that is said with the reason
  const put = (d) => {
    const stood = splitStands(f), why = f.err;
    inMeet(f, d);
    const stand = splitStands(f), words = (m) => [m.text].concat(m.rows.map((r) => r.label + ": " + r.becomes + ".")).join(" ");
    if (d && targetsMoved(stood, stand)) f.err = () => said(why) + " " + words(targetsMoved(stood, stand, "now {v}"));
  };
  saveRun(f, { action: "save_month", month, look: Object.assign({}, look, { put }), meet: async (d) => {
    if (S.form !== f || !S.canEdit) return false;
    const stood = splitStands(f);
    inMeet(f, d);
    if (inputsKey(f) === f.orig) return nothing("This is already on file. Nothing was sent.");
    drawAt("#in-save");
    const inputs = inputsRead(f);                  // again: what is on file by now may not go with what is typed
    return inputs && (await inputsAsk(f, d, inputs, stood)) && S.form === f ? { month, inputs } : false;
  }, took: (d) => {
    if (S.form === f) S.form = null;               // built again from the month as saved
    takeDoc(month, d);                             // the targets feed the month, the year, the brands and the incentive
    kitUndoClear();                                // a row removed before this save is gone for good: the bar's chance ends with the form
    showSaved(month);                              // the note is kept outside the form, which is rebuilt
    drawAt("#in-save");
    if (saveWaits) toast(tr("Saved."));            // the person is on the way out: said on the page they go to
  }, failed: (e) => {
    renderAll();
    if (IN_REFUSED[e.raw]) setWhy(f, f.err, [$(IN_REFUSED[e.raw])]);         // what the service refuses one figure for is marked like the rest
    focusWhy($("#in-err"));
  } });
}
const IN_REFUSED = { "Planned large tickets cannot be more than planned tickets.": "#in-plan-large", "The planned value of large tickets cannot be more than the plan.": "#in-plan-large-uzs",
  "Appointments cannot be more than visits.": "#in-appt", "Set the store target before splitting it between people.": "#in-plan", "The store target cannot be cleared while it is split between people.": "#in-plan" };

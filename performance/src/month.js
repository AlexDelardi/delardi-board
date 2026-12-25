/* Delardi Performance — month.js
   The month: three cards (net sales against the plan with what is still to go, against last year, the average ticket), the
   thirteen months as a chart, the key figures beside the months, the year to date (on a phone closed until asked for), every
   figure by month (closed everywhere), the clients beside what was left out, the two bridges, and the tickets (tickets.js).
   Reads S.doc (perf_month).
   A month still running stands against the whole month last year, and the words say so. */
Object.assign(RU, {
  "Net sales": "Чистые продажи", "Net sales against plan": "Чистые продажи к плану",
  "Against last year": "К прошлому году",
  "No plan typed in for this month.": "План на этот месяц не введён.",
  "Type it in": "Ввести",
  "{p} of plan {v}": "{p} от плана {v}",
  "gap {v}": "отклонение {v}",
  "{v} so far, against all of {m} last year": "{v}: месяц ещё идёт, {m} прошлого года взят целиком",
  "last year {v}": "прошлый год {v}",
  "{t}, {n} last year": "{t}, в прошлом году {n}",
  "{t} so far": "пока {t}", "{t} so far, {n} in all of {m} last year": "пока {t}, за весь {m} прошлого года {n}",
  "No sales yet this month.": "В этом месяце продаж пока нет.",
  "No sales in the same month last year.": "В этом месяце прошлого года продаж не было.",
  "so far, against all of {m} last year": "месяц ещё идёт, {m} прошлого года взят целиком",
  "so far, against the plan of the whole month": "месяц ещё идёт, план взят на весь месяц",
  "{a} to {b}, {b} so far; last year all of {a} to {b}": "{a} – {b}, {b} ещё идёт; прошлый год: {a} – {b} целиком",
  "{a} so far; last year all of {a}": "{a} ещё идёт; прошлый год: весь {a}",
  "{a} to {b}, both years": "{a} – {b}, оба года", "{a}, both years": "{a}, оба года",
  "Key figures": "Основные показатели",
  "This month": "Этот месяц", "Last year": "Прошлый год", "Change": "Изменение", "Year to date": "С начала года", "This year": "Этот год",
  "Gross sales": "Продажи до скидок", "Discount": "Скидка", "Tickets": "Чеки", "Units": "Изделия", "Units per ticket (UPT)": "Изделий в чеке (UPT)",
  "Average ticket": "Средний чек", "Average ticket (NSPT)": "Средний чек (NSPT)", "Average item": "Средняя цена изделия", "Tickets with 2+ items": "Чеки с 2+ изделиями",
  "Large tickets": "Крупные чеки", "Large tickets, value": "Крупные чеки, сумма", "Base book, tickets": "Базовые чеки", "Base book, average": "Базовые чеки, средний",
  "Clients": "Клиенты", "Visits": "Визиты", "of which by appointment": "из них по записи", "Conversion": "Конверсия",
  "A large ticket is {v} or more (USD 10 000 at {fx}).": "Крупный чек: от {v} (10 000 USD по курсу {fx}).",
  "Clients by lifecycle": "Клиенты по статусу",
  "New": "Новые", "Returning": "Постоянные", "Recaptured": "Возвращённые", "No record": "Без карточки", "Refunds": "Возвраты", "Other receipts": "Прочие чеки",
  "Value": "Сумма", "Share": "Доля", "Total": "Итого",
  "Returning: bought again within 250 days. Recaptured: after more than 250 days.": "Постоянные: повторная покупка в течение 250 дней. Возвращённые: спустя более 250 дней.",
  "Month by month": "По месяцам", "Of plan": "К плану", "so far": "ещё идёт", "All figures by month": "Все показатели по месяцам",
  "Net sales by month": "Чистые продажи по месяцам",
  "Bridge from last year": "Разбор отклонения к прошлому году", "Bridge from plan": "Разбор отклонения от плана",
  "Type planned tickets in Inputs to see the bridge from plan.": "Введите плановое число чеков во «Вводных», чтобы увидеть разбор от плана.",
  "Left out of the retail basis": "Не входит в розничную базу", "Kind": "Вид",
  "Nothing was left out this month.": "В этом месяце ничего не исключено.",
  "Retail": "Розница", "Founder": "Учредитель", "Trade": "Опт", "Staff": "Сотрудник", "Cost-price transfer": "По себестоимости", "Other": "Другое",
});

const BASIS_WORD = { retail: "Retail", founder: "Founder", trade: "Trade", staff: "Staff", cost_transfer: "Cost-price transfer", other: "Other" };
const LIFE_WORD = { new: "New", returning: "Returning", recaptured: "Recaptured", no_record: "No record" };
const basisWord = (b) => tr(BASIS_WORD[b] || b);

// a month's name inside a sentence: "October", "октябрь"
const moName = (m) => { const s = monthName(m).split(" ")[0]; return LANG === "ru" ? s.toLowerCase() : s; };
/* One period against the same one last year, a figure a row: Key figures and Year to date. a, b: this period and last year's
   (there: false, the sales on file do not go back that far: a dash, not a zero); heads: the names of the two columns;
   none: begun and nothing sold yet, so nothing has changed either; funnel: the visits, typed for one month only. The second half stands under a thicker rule. */
const MO_KPI = [["Net sales", (p) => p.net, "money"], ["Gross sales", (p) => p.gross, "money"], ["Discount", (p) => (num(p.gross) ? p.gross - p.net : null), "money", (p) => p.discount_pct],
  ["Tickets", (p) => p.tickets, "count"], ["Units", (p) => p.units, "count"], ["Units per ticket (UPT)", (p) => p.upt, "ratio"], ["Average ticket (NSPT)", (p) => p.atv, "money"], ["Average item", (p) => p.asp, "money"],
  ["Tickets with 2+ items", (p) => p.multi_item_share, "share"], ["Large tickets", (p) => p.large.tickets, "count"], ["Large tickets, value", (p) => p.large.net, "money"],
  ["Base book, tickets", (p) => p.base.tickets, "count"], ["Base book, average", (p) => p.base.avg, "money"], ["Clients", (p) => p.clients, "count"]];
function moKpi(id, a, b, there, heads, none, funnel) {
  const known = there || !!num(b.net) || !!num(b.tickets);
  const show = { money: fmtAmt, count: (v) => fmtNum(v), ratio: (v) => fmtNum(v, 2), share: (v) => fmtPct(v) }, small = (t) => el("span", { class: "pct", text: t });
  const change = (x, y, kind) => {
    if (none || kind === "share" || num(x) === null || !num(y)) return "—";
    const d = kind === "ratio" ? Math.round((x - y) * 100) / 100 : kind === "money" ? inCur(x - y) : x - y;
    return [kind === "ratio" ? (d > 0 ? "+" : "") + fmtNum(d, 2) : signedRaw(d), " ", small(fmtChange(x, y))];
  };
  const rows = MO_KPI.map(([label, get, kind, share], i) => {
    const x = get(a), y = known ? get(b) : null, cell = (v, p) => (share && num(v) !== null ? [show[kind](v), " ", small(fmtPct(share(p)))] : show[kind](v));
    return { attrs: { "data-k": label, class: i === 8 ? "part" : null }, cells: [tr(label), cell(x, a), { kids: el("span", { class: "nb" }, cell(y, b)), cls: "was" }, { kids: change(x, y, kind), cls: "chg" }] };
  });
  if (funnel) rows.push(...[["Visits", fmtNum(funnel.visits)], ["Conversion", fmtPct(funnel.conversion)]].map(([label, v]) => ({ attrs: { "data-k": label }, cells: [tr(label), v, { text: "—", cls: "was" }, { text: "—", cls: "chg" }] })));
  return kitTable({ cls: "kpi", fold: 472, id, caption: tr(heads[0]), rows, cols: [{ label: tr("Key figures"), sr: true }, { label: tr(heads[0]), r: true }, { label: tr(heads[1]), r: true }, { label: tr("Change"), r: true }],
    // a phone's block: the figure and its change on one line, last year under it
    more: `.tbl.kpi tr { grid-template-columns: minmax(0, 1fr) auto; gap: 0 12px; padding: 10px 12px; }
      .tbl.kpi tr.part { border-top: 1px solid var(--sky); }
      .tbl.kpi tr.part > * { border-top: 0; }
      .tbl.kpi td:not(.chg) .pct { display: inline; }
      .tbl.kpi td { display: block; }
      .tbl.kpi td::before { display: none; }
      .tbl.kpi td.was { grid-area: 3 / 1; color: var(--slate); font-size: 13px; }
      .tbl.kpi td.was::before { content: attr(data-label) " "; display: inline; font: inherit; letter-spacing: 0; text-transform: none; }
      .tbl.kpi td.chg { grid-area: 2 / 2 / span 2; text-align: right; }` });
}
// What a table of moKpi adds up in the reader's head: last year and the change make this year, the discount and the net sales the gross.
const moKpiSums = (a, b, there, none) => MO_KPI.filter(([, , kind]) => kind === "money").map(([, get]) => [[none || !there || !num(get(b)) ? null : num(get(b)), num(get(a)) === null ? null : get(a) - get(b)], get(a)])
  .concat([a, there ? b : {}].map((p) => [[num(p.gross) ? p.gross - p.net : null, p.net], p.gross]));
// A phone's block for a table of a name and three figures: the name and the main figure on one line, the other two with their
// names under them. main: which column the main figure is; the other two go left and right in their order.
const moBlock = (cls, main) => { const t = ".tbl." + cls, big = t + " td:nth-child(" + (main || 2) + ")", rest = t + " td:not(:nth-child(" + (main || 2) + "))";
  return `${t} tr { grid-template-columns: minmax(0, 1fr) auto; gap: 0 12px; padding: 10px 12px; }
    ${t} th[scope="row"] { grid-column: 1; }
    ${t} td { display: block; text-align: right; }
    ${big} { grid-area: 1 / 2; align-self: end; }
    ${big}::before { display: none; }
    ${rest} { grid-row: 2; color: var(--slate); font-size: 13px; font-weight: 400; }
    ${rest}::before { content: attr(data-label) " "; display: inline; font: inherit; letter-spacing: 0; text-transform: none; }
    ${t} td:nth-child(${main === 3 ? 2 : 3}) { text-align: left; }`; };
// the plan and how much of it, month by month
function moMonths(trend) {
  return kitTable({ cls: "months", fold: 389, id: "months", caption: tr("Month by month"), cols: [{ label: tr("Month") }, { label: tr("Net sales"), r: true }, { label: tr("Plan"), r: true }, { label: tr("Of plan"), r: true }],
    rows: trend.map((t) => ({ attrs: { "data-month": t.key }, cells: [t.running ? [t.label, " ", el("span", { class: "small so-far", text: tr("so far") })] : t.label, fmtAmt(t.net), fmtAmt(t.plan), num(t.plan) && num(t.net) !== null ? fmtReached(t.net, t.plan) : "—"] })),
    more: moBlock("months") + " .tbl.months .so-far { display: inline; }" });
}

function renderMonth(main) {
  const sec = el("section", { class: "screen", id: "screen-month" }), st = S.month ? need("monthDoc", S.month) : null;
  main.append(sec);
  sec.append(pageTop({ title: S.month ? monthName(S.month) : tr("Performance"), meta: S.month ? [periodWords(S.month), unitWords()] : null, tools: [monthPicker(), freshBox(st)] }), ...[freshErr(st), S.month ? elsewhere("mo-elsewhere") : null].filter(Boolean));
  if (monthPending(sec)) return;
  const d = S.doc, c = d.cur, ly = d.ly, money = (v) => fmtMoney(v), r = { r: true };
  const running = monthState(S.month) === "running", m = moName(S.month), jan = moName(S.month.slice(0, 4) + "-01"), wasThere = addMonths(S.month, -12) >= S.span.first;
  const none = running && !num(c.tickets) && !num(c.net);          // begun, and nothing sold yet: that is no fall of 100%
  const asLastYear = running ? tr("so far, against all of {m} last year", { m }) : null;

  /* the cards */
  const gap = d.plan ? num(d.plan.gap) : null, toGo = running && gap < 0, lines = (...kids) => el("div", { class: "hl-lines", id: "hl-plan" }, kids);
  const small = (t) => el("span", { class: "small" }, figures(t));
  const planLines = d.plan ? lines(el("span", { class: "hl-go", id: toGo ? "hl-togo" : "hl-gap" }, toGo ? [el("span", { text: tr("To go") }), el("span", { class: "num nb", text: money(-gap) })] : el("span", { class: "num" }, figures(tr("gap {v}", { v: signedMoney(gap) })))),
    small(tr("{p} of plan {v}", { p: fmtReached(c.net, d.plan.plan, d.plan.attainment), v: money(d.plan.plan) })))
    : lines(small(tr("No plan typed in for this month.")), S.canEdit ? el("a", { class: "small", href: "#/inputs/" + S.month, text: tr("Type it in") }) : null);
  const diff = signedMoney(num(c.net) - num(ly.net));
  sec.append(headCards([
    headCard("hl-net", d.plan ? "Net sales against plan" : "Net sales", money(c.net), [planLines, fmtOther(c.net)], { wide: true, part: d.plan ? num(c.net) / num(d.plan.plan) : null }),
    none && num(ly.net) ? headCard("hl-ly", "Against last year", "—", [tr("No sales yet this month."), tr("last year {v}", { v: money(ly.net) }), fmtOther(ly.net)])
      : num(ly.net) ? headCard("hl-ly", "Against last year", fmtChange(c.net, ly.net), [running ? tr("{v} so far, against all of {m} last year", { v: diff, m }) : diff, tr("last year {v}", { v: money(ly.net) }), fmtOther(ly.net)])
      : headCard("hl-ly", "Against last year", "—", tr("No sales in the same month last year.")),
    headCard("hl-atv", "Average ticket", money(c.atv), [num(ly.tickets) ? tr(running ? "{t} so far, {n} in all of {m} last year" : "{t}, {n} last year", { t: pl(c.tickets, "ticket"), n: fmtNum(ly.tickets), m }) : running ? tr("{t} so far", { t: pl(c.tickets, "ticket") }) : pl(c.tickets, "ticket"),
      num(ly.atv) === null ? null : tr("last year {v}", { v: money(ly.atv) }), num(c.atv) === null ? null : fmtOther(c.atv)])]));

  /* thirteen months: the plan's column behind each, the running month an outline. Before the first sale on file there is no
     month: nothing is drawn, a dash in the tables; a month without sales is a zero. */
  const trend = d.trend.map((t) => { const key = String(t.month).slice(0, 7), on = key >= S.span.first || !!num(t.net) || !!num(t.tickets);
    return Object.assign({}, t, { key, label: monthName(key, true), running: monthState(key) === "running", plan: planOf(t.plan) }, on ? null : { net: null, tickets: null, atv: null, upt: null, discount_pct: null, conversion: null }); });
  sec.append(barChart({ id: "trend-chart", title: tr("Net sales by month"), sub: (a, b) => monthName(a.key, true) + " – " + monthName(b.key, true), money: true,
    main: tr("Net sales"), plan: trend.some((t) => num(t.plan) !== null) ? tr("Plan") : null, open: trend.some((t) => t.running) ? tr("{m} so far", { m: monthName(thisMonth()).split(" ")[0] }) : null,
    most: 12, left: (n, all) => tr("Showing the last {n} of {all} months. Every month is in the table below.", { n, all }),
    rows: trend.map((t) => ({ key: t.key, label: t.label.split(" ")[0], name: monthName(t.key), v: num(t.net), plan: num(t.plan), open: t.running, more: [[tr("Tickets"), fmtNum(t.tickets)]] })) }));

  /* the key figures beside the months; the year to date; every figure by month */
  const back = trend.slice().reverse(), first = S.month.slice(5) === "01", visits = num(d.funnel.visits_appointment);
  const ytdWords = tr(first ? (running ? "{a} so far; last year all of {a}" : "{a}, both years") : running ? "{a} to {b}, {b} so far; last year all of {a} to {b}" : "{a} to {b}, both years", { a: jan, b: m });
  const ytdNone = none && !num(d.ytd.tickets) && !num(d.ytd.net);
  const ytd = [moKpi("kpi-ytd", d.ytd, d.ytd_ly, wasThere, ["This year", "Last year"], ytdNone), roundedNote(moKpiSums(d.ytd, d.ytd_ly, wasThere, ytdNone))], later = (id, title, kids, own) => frame(null, null, folded(id, el("span", { class: "h2", text: tr(title) }), kids), "later", own);
  sec.append(pair(
    frame(tr("Key figures"), asLastYear, [moKpi("kpi", c, ly, wasThere, ["This month", "Last year"], none, d.funnel), roundedNote(moKpiSums(c, ly, wasThere, none)),
      el("p", { class: "note" }, figures(tr("A large ticket is {v} or more (USD 10 000 at {fx}).", { v: fmtUZS(d.large_from_uzs) + " " + tr("so'm"), fx: fmtUZS(d.fx) })
        + (visits !== null ? " " + tr("Visits") + ": " + tr("of which by appointment") + " " + visits + "." : "")))], null, "mo-kpi"),
    frame(tr("Month by month"), tr("Net sales") + " · " + unitWords(), moMonths(back), null, "mo-months"), true),
  isPhone() ? later("mo-ytd-all", "Year to date", [el("p", { class: "note", text: ytdWords }), ...ytd], "mo-ytd") : frame(tr("Year to date"), ytdWords, ytd, null, "mo-ytd"),
  later("mo-all-months", "All figures by month",
    kitTable({ cls: "every", fold: 785, level: true, paper: true, id: "trend", caption: tr("All figures by month"), cols: [{ label: tr("Month") }].concat(["Net sales", "Plan", "Tickets", "NSPT", "UPT", "Discount", "Conversion"].map((h) => ({ label: tr(h), r: true }))),
      rows: back.map((t) => ({ attrs: { "data-month": t.key }, cells: [t.label, fmtAmt(t.net), fmtAmt(t.plan), fmtNum(t.tickets), fmtAmt(t.atv), fmtNum(t.upt, 2), fmtPct(t.discount_pct), fmtPct(t.conversion, 0)] })) }), "mo-all"));

  /* the clients, and what is not retail. A receipt that is no sale (a refund) has no client status and is not counted as a
     ticket: it stands in a row of its own, so the rows add up to the month. */
  const life = Object.keys(LIFE_WORD).map((k) => [k, LIFE_WORD[k], c.lifecycle[k]]), rest = num(c.net) - life.reduce((a, [, , x]) => a + num(x.net), 0), share = (v) => (num(c.net) > 0 ? fmtPct(v / num(c.net)) : "—");
  sec.append(pair(
    frame(tr("Clients by lifecycle"), null, [kitTable({ cls: "life", fold: 376, more: moBlock("life", 3), id: "life", caption: tr("Clients by lifecycle"), cols: [{ label: tr("Lifecycle"), sr: true }, Object.assign({ label: tr("Tickets") }, r), Object.assign({ label: tr("Value") }, r), Object.assign({ label: tr("Share") }, r)],
      rows: life.map(([k, w, x]) => ({ attrs: { "data-k": k }, cells: [tr(w), fmtNum(x.tickets), fmtAmt(x.net), share(num(x.net))] }))
        .concat(Math.abs(rest) >= 1 ? [{ attrs: { "data-k": "rest" }, cells: [tr(rest < 0 ? "Refunds" : "Other receipts"), "—", fmtAmt(rest), share(rest)] }] : []),
      foot: { attrs: { id: "life-total" }, cells: [tr("Total"), fmtNum(c.tickets), fmtAmt(c.net), share(num(c.net))] } }),
    roundedNote([[life.map(([, , x]) => x.net).concat(Math.abs(rest) >= 1 ? [rest] : []), c.net]]),
    el("p", { class: "note", text: tr("Returning: bought again within 250 days. Recaptured: after more than 250 days.") })], null, "mo-life"),
    frame(tr("Left out of the retail basis"), null, [
      d.excluded.length ? kitTable({ cls: "left-out", fold: 284, id: "excluded", caption: tr("Left out of the retail basis"), cols: [{ label: tr("Kind"), sr: true }, Object.assign({ label: tr("Tickets") }, r), Object.assign({ label: tr("Value") }, r)],
        rows: d.excluded.map((x) => [basisWord(x.basis), fmtNum(x.tickets), fmtAmt(x.net)]) })
        : el("p", { class: "note", id: "excluded-none", text: tr("Nothing was left out this month.") }),
      rulesLink("mo-rules")], null, "mo-out")));                         // rules.js: the rules that leave a sale out or give it to another person

  /* the bridges, and the tickets */
  sec.append(pair(
    bridgeChart("bridge-ly", tr("Bridge from last year"), d.bridge.ly && !none ? asLastYear : null, { from: tr("Last year"), b: none ? null : d.bridge.ly, empty: tr(none && d.bridge.ly ? "No sales yet this month." : "No sales in the same month last year.") }),
    bridgeChart("bridge-plan", tr("Bridge from plan"), running && d.bridge.plan && !none ? tr("so far, against the plan of the whole month") : null, { from: tr("Plan"), b: none ? null : d.bridge.plan, empty: none && d.bridge.plan ? tr("No sales yet this month.") : d.plan ? tr("Type planned tickets in Inputs to see the bridge from plan.") : tr("No plan typed in for this month.") })),
  ticketsFrame(d));
}

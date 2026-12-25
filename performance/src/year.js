/* Delardi Performance — year.js
   The year: to date against the same months last year and against the plans typed in, the charts, and the months in a
   table. One document per year (perf_year). What has begun and what is over is decided by the boutique's day (dates.js),
   not by the service: until step 20270108 that counted a finished year only up to its last month with a ticket.
   Four things stay apart: a figure, a zero (a month without a sale), a month that has not begun, and a month from before
   the records; the last two are a dash in the table and nothing in a chart. */
Object.assign(RU, {
  "Year": "Год", "Loading the year…": "Загружаем год…", "Year to date, January to {m}": "С начала года, январь – {m}", "Year to date, January {y}": "С начала года, январь {y}", "The whole year": "Год целиком",
  "Net sales, year to date": "Чистые продажи с начала года", "Net sales, the year": "Чистые продажи за год", "{n} tickets": "чеков: {n}",
  "Against the same months last year": "К тем же месяцам прошлого года", "Against last year, whole": "К прошлому году целиком",
  "same months last year {v}": "те же месяцы прошлого года: {v}", "last year in full {v}": "прошлый год целиком: {v}",
  "{m} so far, against the whole month last year": "{m} ещё идёт, сравнение с целым месяцем прошлого года",
  "Against plan, planned months": "К плану, месяцы с планом", "plan to date {v}": "план на сегодня: {v}", "sales of those months {v}": "продажи этих месяцев: {v}", "plan of the year {v}": "план на год: {v}",
  "{m} counts with its whole plan": "{m}: план учтён за весь месяц", "{m} has no plan": "Нет плана: {m}", "{m} have no plan": "Нет плана: {m}",
  "{no}, so the plan line stays level there. The line of this year counts all sales.": "{no}. Линия плана в это время не растёт, а линия этого года включает все продажи.", "{no}, so the plan line ends with {m}.": "{no}. Последний месяц на линии плана: {m}.", "{no}, so there is no plan line.": "{no}. Поэтому линии плана нет.",
  "No plan typed in for this year.": "На этот год план не введён.", "No sales in the same months last year.": "В те же месяцы прошлого года продаж не было.", "No sales on file for last year.": "За прошлый год продаж в базе нет.",
  "No sales yet in {y}.": "В {y} году продаж пока нет.",
  "Net sales by month, this year and last": "Чистые продажи по месяцам, этот год и прошлый", "Cumulative net sales": "Чистые продажи накопительно",
  "Tickets by month": "Чеки по месяцам", "Average ticket by month": "Средний чек по месяцам",
  "Month by month": "По месяцам", "Bridge from last year": "Разбор отклонения к прошлому году", "{a} to {b}": "{a} – {b}", "Total: {p}": "Итого: {p}",
  "Large tickets, value": "Крупные чеки, сумма", "Total to date": "Итого с начала года", "Total, the year": "Итого за год",
  "NSPT is the average ticket, UPT the pieces in a ticket.": "NSPT: средний чек. UPT: изделий в чеке.",
});
// A month's name inside a sentence: "October", "октябрь"; with its year: "October 2031", "октябрь 2031".
const monthLow = (m, year) => { const s = year ? monthName(m) : monthName(m).split(" ")[0]; return LANG === "ru" ? s.toLowerCase() : s; };
// Months in words, one after another as a range: "January to March, September"
function monthsWords(list) {
  const runs = [];
  list.forEach((m) => { const r = runs[runs.length - 1]; if (r && addMonths(r[1], 1) === m) r[1] = m; else runs.push([m, m]); });
  return runs.map(([a, b]) => (a === b ? monthLow(a) : tr("{a} to {b}", { a: monthLow(a), b: monthLow(b) }))).join(", ");
}
// On paper three long names over short figures may be parted, or the sums of a year of eleven digits have no room (css/print.css)
const PARTED = { "Conversion": "Conver\u00adsion", "Конверсия": "Конвер\u00adсия", "Изменение": "Изме\u00adнение" };
const noPlanWords = (list) => tr(list.length > 1 ? "{m} have no plan" : "{m} has no plan", { m: monthsWords(list) });
// "Show the values" under a chart, with a table of the screen's own (charts.js makes the plain ones).
function valuesUnder(chart, id, table) { chart.append(folded(id + "-values", tr("Show the values"), table)); return chart; }

// Is there a record of this month? From the first ticket on file on, and before it only when the service sends a figure.
const onFile = (m, net, tickets) => m >= S.span.first || !!num(net) || !!num(tickets);
/* The year as the screen shows it. months: each with key, begun, inside (it counts in the period), and its figures, null
   where there is none; lyNet and planTo: last year's sales and the plan over the same months; planNet: the sales of the months
   with a plan (the service counts a month whose plan was typed as 0 among them, and that is no plan); noPlan: those without one. */
function yearFigures(d) {
  const over = yearState(S.year) === "over", none = !over && !num(d.cur.tickets) && !num(d.cur.net);
  const months = d.months.map((m) => {
    const key = String(m.month).slice(0, 7), state = monthState(key), begun = state !== "ahead" || !!num(m.net) || !!num(m.tickets), has = begun && onFile(key, m.net, m.tickets), had = onFile(addMonths(key, -12), m.ly_net, m.ly_tickets), v = (x) => (has ? num(x) : null);
    return { key, state, begun, inside: begun && (over || none || m.in_period), net: has ? num(m.net) || 0 : null, tickets: has ? num(m.tickets) || 0 : null, atv: v(m.atv), upt: v(m.upt), discount: v(m.discount_pct),
      large: has ? num(m.large_net) || 0 : null, conversion: v(m.conversion), plan: planOf(m.plan), lyNet: had ? num(m.ly_net) || 0 : null, lyTickets: had ? num(m.ly_tickets) || 0 : null, lyAtv: had ? num(m.ly_atv) : null };
  });
  const some = months.filter((m) => m.inside), inside = some.length ? some : months.slice(0, 1), add = (k) => inside.reduce((s, m) => s + (m[k] || 0), 0);
  // nothing sold yet: the service sends the sums of all twelve months, so those of the months begun are added up here
  return { over, none, months, inside, end: inside[inside.length - 1].key, running: inside.find((m) => m.state === "running") || null, lyNet: over ? num(d.ly_full.net) : none ? add("lyNet") : num(d.ly.net),
    planTo: none ? add("plan") : num(over ? d.plan.full : d.plan.to_date),
    planNet: none ? 0 : num(d.plan.net_planned_months) - d.months.reduce((s, m) => s + (m.in_period && num(m.plan) === 0 ? num(m.net) || 0 : 0), 0), noPlan: inside.filter((m) => m.plan === null).map((m) => m.key) };
}
function renderYear(main) {
  const sec = el("section", { class: "screen", id: "screen-year" });
  main.append(sec);
  if (!S.year) { monthPending(sec); return; }
  const st = need("yearDoc", String(S.year)), d = st.doc, f = d && yearFigures(d);
  sec.append(pageTop({ title: String(S.year), tools: [yearPicker(), freshBox(st)], meta: [
    f ? el("span", { id: "year-period", text: f.over ? tr("The whole year") : f.inside.length > 1 ? tr("Year to date, January to {m}", { m: monthLow(f.end, true) }) : tr("Year to date, January {y}", { y: S.year }) }) : null, unitWords()] }), ...[freshErr(st), elsewhere("yr-elsewhere")].filter(Boolean));
  if (pending(sec, st, "Loading the year…")) return;
  const c = d.cur, ms = f.months, running = f.running && !f.none ? monthName(f.running.key).split(" ")[0] : null, period = f.over ? tr("The whole year") : f.inside.length > 1 ? tr("{a} to {b}", { a: monthName(ms[0].key).split(" ")[0], b: monthLow(f.end) }) : monthName(f.end).split(" ")[0];
  const against = f.over ? "Against last year, whole" : "Against the same months last year", ahead = d.plan && num(d.plan.full);
  sec.append(headCards([
    headCard("yr-net", f.over ? "Net sales, the year" : "Net sales, year to date", fmtMoney(c.net), [fmtOther(c.net), tr("{n} tickets", { n: fmtNum(c.tickets) })]),
    f.planTo ? headCard("yr-plan", "Against plan, planned months", fmtReached(f.planNet, f.planTo),
        [tr(f.over ? "plan of the year {v}" : "plan to date {v}", { v: fmtMoney(f.planTo) }), tr("sales of those months {v}", { v: fmtMoney(f.planNet) }),
          f.running && f.running.plan !== null ? tr("{m} counts with its whole plan", { m: monthName(f.running.key).split(" ")[0] }) : null, f.noPlan.length ? noPlanWords(f.noPlan) : null])
      : headCard("yr-plan", "Against plan, planned months", "—", [ahead ? noPlanWords(f.noPlan) : tr("No plan typed in for this year."), ahead ? tr("plan of the year {v}", { v: fmtMoney(ahead) }) : null]),
    f.none ? headCard("yr-ly", against, "—", [tr("No sales yet in {y}.", { y: S.year }), num(d.ly_full.net) ? tr("last year in full {v}", { v: fmtMoney(d.ly_full.net) }) : null])
      : f.lyNet ? headCard("yr-ly", against, fmtChange(c.net, f.lyNet),
        [f.over ? null : tr("same months last year {v}", { v: fmtMoney(f.lyNet) }), tr("last year in full {v}", { v: fmtMoney(d.ly_full.net) }), running ? tr("{m} so far, against the whole month last year", { m: running }) : null])
        : headCard("yr-ly", against, "—", [tr(f.over ? "No sales on file for last year." : "No sales in the same months last year.")])]));

  // the charts. A month that is not there has no mark; one without a sale has a thin one.
  const base = (m) => ({ key: m.key, label: monthName(m.key, true).split(" ")[0], name: monthName(m.key), open: m.state === "running" });
  const both = { main: tr("This year"), second: tr("Last year"), open: ms.some((m) => m.state === "running") ? tr("{m} so far", { m: monthName(thisMonth()).split(" ")[0] }) : null };
  const bars = (id, title, now, last, more) => barChart(Object.assign({ id, title: tr(title), rows: ms.map((m) => Object.assign(base(m), { v: m[now], v2: m[last], more: id === "yr-chart-net" && m.plan !== null ? [[tr("Plan"), fmtMoney(m.plan)]] : [] })) }, both, more));
  /* cumulative: this year as far as it counts, last year from its first month on file, the plan from January to the last month
     that has one. A month between without a plan adds nothing, and the words under the title name it. */
  let sum = 0, sumLy = 0, sumPlan = 0;
  const bare = ms.map((m, i) => (m.plan === null ? i : -1)).filter((i) => i >= 0), planEnd = ms[0].plan === null ? -1 : ms.reduce((a, m, i) => (m.plan === null ? a : i), -1), cum = ms.map((m, i) => ({
    now: m.inside && m.net !== null ? (sum += m.net) : null, last: m.lyNet !== null ? (sumLy += m.lyNet) : null, plan: i <= planEnd ? (sumPlan += m.plan || 0) : null }));
  const gapSay = (text, list) => (list.length ? tr(text, { no: noPlanWords(list.map((i) => ms[i].key)), m: planEnd < 0 ? "" : monthLow(ms[planEnd].key) }) : null);
  const gapWords = bare.length === ms.length ? null : planEnd < 0 ? gapSay("{no}, so there is no plan line.", bare)
    : [gapSay("{no}, so the plan line stays level there. The line of this year counts all sales.", bare.filter((i) => i < planEnd)), gapSay("{no}, so the plan line ends with {m}.", bare.filter((i) => i > planEnd))].filter(Boolean).join(" ") || null;
  const lines = [["main", "This year", "now"], ["second", "Last year", "last"]].concat(planEnd < 0 ? [] : [["plan", "Plan", "plan"]]).filter(([, , k]) => cum.some((x) => x[k] !== null));
  const cumChart = valuesUnder(lineChart({ id: "yr-chart-cum", title: tr("Cumulative net sales"), sub: gapWords, money: true, rows: ms.map(base), series: lines.map(([kind, name, k]) => ({ kind, name: tr(name), values: cum.map((x) => x[k]) })) }), "yr-chart-cum",
    kitTable({ cls: "yr-cum", fold: 425, cols: [{ label: tr("Month") }].concat(lines.map(([, name]) => ({ label: tr(name), r: true }))), rows: ms.map((m, i) => ({ attrs: { "data-key": m.key }, cells: [monthName(m.key, true)].concat(lines.map(([, , k]) => fmtAmt(cum[i][k]))) })) }));
  sec.append(bars("yr-chart-net", "Net sales by month, this year and last", "net", "lyNet", { money: true }),
    pair(cumChart, bridgeChart("yr-bridge", tr("Bridge from last year"), period + ", " + curUnit(), { from: tr("Last year"), b: f.none ? null : d.bridge.ly, empty: tr(f.none ? "No sales yet in {y}." : f.over ? "No sales on file for last year." : "No sales in the same months last year.", { y: S.year }) })),
    pair(bars("yr-chart-tickets", "Tickets by month", "tickets", "lyTickets", { whole: true, values: true, height: 220 }), bars("yr-chart-atv", "Average ticket by month", "atv", "lyAtv", { money: true, values: true, height: 220 })));

  // the months. A month the Month screen cannot open is not a link.
  const own = (text, m) => (m.begun ? text : { text, cls: "none" });      // folded, a month not begun shows only last year and its plan
  const opens = (k) => monthIn(k, S.span.first, lastMonth()), fell = (m) => m.inside && m.lyNet && m.net !== null && !f.none && !(m.state === "running" && !m.net && !m.tickets);      // begun and nothing sold yet is no fall
  const head = [["Month"], ["Net sales", 1], ["Last year", 1], ["Change", 1], ["Plan", 1], ["Tickets", 1], ["NSPT", 1], ["UPT", 1], ["Discount", 1], ["Large tickets, value", 1], ["Conversion", 1]];
  sec.append(frame(tr("Month by month"), f.over ? "" : tr("Total: {p}", { p: LANG === "ru" ? period.toLowerCase() : period }), [kitTable({ cls: "yr-months", id: "yr-months", fold: 1000, level: true, paper: true, more: ".tbl.yr-months { font-size: 15px; }\n.tbl.yr-months th a { margin: -4px 0; }\n.tbl.yr-months :is(tbody, tfoot) th[scope=\"row\"], .tbl.yr-months td { padding: 0; }\n.tbl.yr-months tr.off td.none { display: none; }", caption: tr("Month by month"),
    cols: head.map(([label, r]) => ({ label: tr(label), r, head: PARTED[tr(label)] })),
    rows: ms.map((m) => ({ attrs: { class: m.begun ? null : "off", "data-month": m.key }, cells: [[opens(m.key) ? el("a", { href: "#/month/" + m.key, text: monthName(m.key, true) }) : monthName(m.key, true), m.state === "running" ? [" ", el("span", { class: "small so-far", text: tr("so far") })] : null],
      own(fmtAmt(m.net), m), fmtAmt(m.lyNet), own(fell(m) ? fmtChange(m.net, m.lyNet) : "—", m), fmtAmt(m.plan)]
      .concat([fmtNum(m.tickets), fmtAmt(m.atv), fmtNum(m.upt, 2), fmtPct(m.discount), fmtAmt(m.large), fmtPct(m.conversion, 0)].map((t) => own(t, m))) })),
    foot: { attrs: { id: "yr-total" }, cells: [tr(f.over ? "Total, the year" : "Total to date"), fmtAmt(c.net), f.inside.some((m) => m.lyNet !== null) ? fmtAmt(f.lyNet) : "—", f.lyNet && !f.none ? fmtChange(c.net, f.lyNet) : "—",
      f.planTo ? fmtAmt(f.planTo) : "—", fmtNum(c.tickets), fmtAmt(c.atv), fmtNum(c.upt, 2), fmtPct(c.discount_pct), fmtAmt(c.large.net), "—"] } }),
    roundedNote([[ms.map((m) => m.net || 0), c.net], [f.inside.map((m) => m.lyNet || 0), f.lyNet || 0], [f.inside.map((m) => m.plan || 0), f.planTo || 0], [ms.map((m) => m.large || 0), c.large.net]]),
    el("p", { class: "note", text: tr("NSPT is the average ticket, UPT the pieces in a ticket.") })], null, "yr-months-frame"));
}

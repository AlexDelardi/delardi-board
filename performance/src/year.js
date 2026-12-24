/* Delardi Performance — year.js
   The year: to date against the same months last year and against the plans typed in, four charts, and the months
   in a table. One document per year (perf_year). */
Object.assign(RU, {
  "Year": "Год", "Loading the year…": "Загружаем год…", "Year to date, January to {m}": "С начала года, январь – {m}", "The whole year": "Год целиком",
  "Net sales, year to date": "Чистые продажи с начала года", "Net sales, the year": "Чистые продажи за год", "{n} tickets": "чеков: {n}",
  "Against the same months last year": "К тем же месяцам прошлого года", "Against last year, whole": "К прошлому году целиком",
  "same months last year {v}": "те же месяцы прошлого года: {v}", "last year in full {v}": "прошлый год целиком: {v}",
  "Against plan, planned months": "К плану, месяцы с планом", "plan to date {v}": "план на сегодня: {v}", "sales of those months {v}": "продажи этих месяцев: {v}",
  "No plan typed in for this year.": "На этот год план не введён.", "No sales in the same months last year.": "В те же месяцы прошлого года продаж не было.",
  "Net sales by month, this year and last": "Чистые продажи по месяцам, этот год и прошлый", "Cumulative net sales": "Чистые продажи накопительно",
  "Tickets by month": "Чеки по месяцам", "Average ticket by month": "Средний чек по месяцам",
  "Month by month": "По месяцам", "Bridge from last year": "Разбор отклонения к прошлому году",
  "Large tickets, value": "Крупные чеки, сумма", "Base book": "Базовый поток", "vs last year": "к прошлому году", "Total to date": "Итого с начала года",
});
function renderYear(main) {
  const sec = el("section", { class: "screen", id: "screen-year" });
  main.append(sec);
  if (!S.year) { monthPending(sec); return; }
  const st = need("yearDoc", String(S.year)), over = yearState(S.year) === "over";       // the page's own day decides, not the service: December is not a whole year yet
  sec.append(pageTop({ title: String(S.year), tools: [yearPicker(), freshBox(st)], meta: [
    st.doc ? el("span", { id: "year-period", text: over ? tr("The whole year") : tr("Year to date, January to {m}", { m: monthName(st.doc.through) }) }) : null, unitWords()] }), ...[freshErr(st)].filter(Boolean));
  if (pending(sec, st, "Loading the year…")) return;
  const d = st.doc, c = d.cur, ly = d.ly, ms = d.months, mlab = (m) => monthName(m.month, true).split(" ")[0];
  sec.append(headCards([
    headCard("yr-net", over ? "Net sales, the year" : "Net sales, year to date", fmtMoney(c.net), [fmtOther(c.net), tr("{n} tickets", { n: fmtNum(c.tickets) })]),
    num(d.plan.to_date) ? headCard("yr-plan", "Against plan, planned months", fmtReached(d.plan.net_planned_months, d.plan.to_date, d.plan.attainment),
        [tr("plan to date {v}", { v: fmtMoney(d.plan.to_date) }), tr("sales of those months {v}", { v: fmtMoney(d.plan.net_planned_months) })])
      : headCard("yr-plan", "Against plan, planned months", "—", [tr("No plan typed in for this year.")]),
    num(ly.net) ? headCard("yr-ly", "Against the same months last year", fmtChange(c.net, ly.net),
        [tr("same months last year {v}", { v: fmtMoney(ly.net) }), tr("last year in full {v}", { v: fmtMoney(d.ly_full.net) })])
      : headCard("yr-ly", "Against the same months last year", "—", [tr("No sales in the same months last year.")])]));

  // charts: sales against last year, cumulative, tickets, average ticket
  let cum = 0, cumLy = 0, cumPlan = 0, anyPlan = false;
  const cumRows = ms.map((m) => {
    cumLy += num(m.ly_net) || 0;
    if (m.in_period) cum += num(m.net) || 0;
    if (num(m.plan) !== null) { cumPlan += num(m.plan); anyPlan = true; }
    return { cur: m.in_period ? cum : null, ly: cumLy, plan: anyPlan ? cumPlan : null };
  });
  // a month that has not come is not there; a month without sales is a zero
  const base = (m) => ({ key: String(m.month).slice(0, 7), label: mlab(m), name: monthName(m.month), open: monthState(m.month) === "running" }), open = yearState(S.year) === "running" ? tr("{m} so far", { m: monthName(thisMonth()).split(" ")[0] }) : null;
  const has = (m, v) => (m.in_period ? v : null), both = { main: tr("This year"), second: tr("Last year"), open };
  sec.append(barChart(Object.assign({ id: "yr-chart-net", title: tr("Net sales by month, this year and last"), money: true,
      rows: ms.map((m) => Object.assign(base(m), { v: has(m, num(m.net) || 0), v2: num(m.ly_net), more: num(m.plan) !== null ? [[tr("Plan"), fmtMoney(m.plan)]] : [] })) }, both)),
    lineChart({ id: "yr-chart-cum", title: tr("Cumulative net sales"), money: true, values: true, rows: ms.map(base),
      series: [{ kind: "main", name: tr("This year"), values: cumRows.map((r) => r.cur) }, { kind: "second", name: tr("Last year"), values: cumRows.map((r) => r.ly) }]
        .concat(anyPlan ? [{ kind: "plan", name: tr("Plan"), values: cumRows.map((r) => r.plan) }] : []) }),
    pair(barChart(Object.assign({ id: "yr-chart-tickets", title: tr("Tickets by month"), whole: true, values: true, height: 220, rows: ms.map((m) => Object.assign(base(m), { v: has(m, num(m.tickets) || 0), v2: num(m.ly_tickets) })) }, both)),
      barChart(Object.assign({ id: "yr-chart-atv", title: tr("Average ticket by month"), money: true, values: true, height: 220, rows: ms.map((m) => Object.assign(base(m), { v: has(m, num(m.atv)), v2: num(m.ly_atv) })) }, both))),
    bridgeChart("yr-bridge", tr("Bridge from last year"), null, { from: tr("Last year"), b: d.bridge.ly, empty: tr("No sales in the same months last year.") }));

  // the months
  const cell = (t) => el("td", { class: "r", text: t });
  sec.append(el("h2", { class: "section", text: tr("Month by month") }),
    el("div", { class: "table-wrap" }, el("table", { class: "tbl trend", id: "yr-months" },
      el("thead", {}, el("tr", {}, [["Month", ""], ["Net sales", "r"], ["Last year", "r"], ["Change", "r"], ["Plan", "r"], ["Tickets", "r"], ["NSPT", "r"], ["UPT", "r"], ["Discount", "r"], ["Large tickets, value", "r"], ["Conversion", "r"]]
        .map(([h, c2]) => el("th", { scope: "col", class: c2 || null, text: tr(h) })))),
      el("tbody", {}, ms.map((m) => el("tr", { class: m.in_period ? null : "off", "data-month": String(m.month).slice(0, 7) },
        el("th", { scope: "row" }, el("a", { href: "#/month/" + String(m.month).slice(0, 7), text: monthName(m.month, true) })),
        cell(fmtAmt(m.net)), cell(fmtAmt(m.ly_net)), cell(num(m.ly_net) ? fmtChange(m.net, m.ly_net) : "—"), cell(fmtAmt(m.plan)), cell(fmtNum(m.tickets)),
        cell(fmtAmt(m.atv)), cell(fmtNum(m.upt, 2)), cell(fmtPct(m.discount_pct)), cell(fmtAmt(m.large_net)), cell(fmtPct(m.conversion, 0))))),
      el("tfoot", {}, el("tr", { id: "yr-total" }, el("th", { scope: "row", text: tr("Total to date") }), cell(fmtAmt(c.net)), cell(fmtAmt(ly.net)), cell(num(ly.net) ? fmtChange(c.net, ly.net) : "—"),
        cell(fmtAmt(d.plan.to_date)), cell(fmtNum(c.tickets)), cell(fmtAmt(c.atv)), cell(fmtNum(c.upt, 2)), cell(fmtPct(c.discount_pct)), cell(fmtAmt(c.large.net)), cell("—"))))));
}

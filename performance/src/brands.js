/* Delardi Performance — brands.js
   Brands for the month on screen or for the year: sales, share, last year, what is on hand, and what arrived.
   Arrivals come from Colibri's arrival report, by the date of arrival. One document per period (perf_brands).
   A brand that sold nothing is a zero, its share too; a brand not sold last year has a dash there, and so has every share while
   nothing is sold at all. */
Object.assign(RU, {
  "Brands": "Бренды", "Brands, {p}": "Бренды, {p}", "Loading the brands…": "Загружаем бренды…", "Period": "Период",
  "Net sales by brand": "Чистые продажи по брендам", "Brand by brand": "По брендам", "Brand": "Бренд", "Share": "Доля", "Average item": "Средняя цена изделия",
  "On hand, units": "В наличии, шт.", "On hand, retail value": "В наличии, по розничной цене", "No sales in this period.": "За этот период продаж нет.",
  "All brands": "Все бренды", "Arrivals": "Поступления", "Arrived in {p}, units": "Поступило за {p}, шт.", "Arrivals by month, {y}, units": "Поступления по месяцам, {y}, шт.", "Nothing arrived in this period.": "За этот период поступлений не было.", "Arrived, retail value, USD": "Поступило, по розничной цене, USD",
  "Sold from them": "Из них продано", "Still on hand from them": "Из них в наличии", "Sold from them, %": "Продано из них, %",
  "Arrivals by year, units": "Поступления по годам, шт.", "Arrived": "Поступило", "Sold from them, units": "Из них продано, шт.",
  "From Colibri's arrival report, by date of arrival. Values are retail prices in USD as Colibri holds them. Sold from them counts sales up to the day the report was taken.":
    "По отчёту Colibri о поступлениях, по дате прихода. Суммы даны в розничных ценах в USD, как в Colibri. «Из них продано» считает продажи до даты отчёта.",
  "Arrivals by brand": "Поступления по брендам", "Total": "Итого",
  "No arrival figures are loaded yet.": "Данные о поступлениях ещё не загружены.",
  "What is on hand today, by year of arrival": "Что в наличии сегодня, по году поступления", "Arrival date not known": "Дата поступления неизвестна", "Year of arrival": "Год поступления",
  "Top brand": "Первый бренд", "{p} of sales": "{p} продаж", "Brands sold": "Брендов с продажами", "brands on hand today: {n}": "брендов в наличии сегодня: {n}", "retail value {v}": "по розничной цене: {v}",
  "On hand today": "В наличии сегодня", "and {n} on the way": "и ещё в пути: {n}",
  "{p}, last year the whole month": "{p}, за прошлый год взят весь месяц", "January to {m}, last year the same whole months": "январь – {m}, за прошлый год взяты те же месяцы целиком",
  "January {y}, last year the whole month": "январь {y}, за прошлый год взят весь месяц", "no sales yet in {y}, last year whole": "в {y} году продаж пока нет, прошлый год взят целиком",
  "{n} pieces": "изделий: {n}",
});
function brandModePut(m) { S.brandMode = m; sstore(BRAND_MODE_KEY, m); }
function brandModeSwitch() {
  return el("div", { class: "seg", id: "brand-mode", role: "group", "aria-label": tr("Period") }, [["month", "Month"], ["year", "Year"]].map(([m, label]) =>
    el("button", { type: "button", class: "btn", "data-mode": m, "aria-pressed": S.brandMode === m ? "true" : "false",
      onclick: () => { if (S.brandMode !== m) { brandModePut(m); addressPut(true); renderAll(); } }, text: tr(label) })));
}
// What the figures cover and what they stand against, for the line beside the title. none: not one sale yet in a running period.
function brandPeriod(byYear, d, none) {
  const p = byYear ? S.year : S.month, state = byYear ? yearState(p) : monthState(p);
  if (state !== "running") return periodWords(p);
  if (!byYear) return tr("{p}, last year the whole month", { p: periodWords(p) });
  if (!d) return null;
  return el("span", { id: "brand-period", text: none ? tr("no sales yet in {y}, last year whole", { y: p }) : String(d.through).slice(5, 7) === "01" ? tr("January {y}, last year the whole month", { y: p })
    : tr("January to {m}, last year the same whole months", { m: monthLow(d.through, true) }) });
}
function renderBrands(main) {
  const byYear = S.brandMode === "year", label = byYear ? String(S.year) : monthLow(S.month || "", true);
  const sec = el("section", { class: "screen", id: "screen-brands" });
  main.append(sec);
  if (!S.month) { monthPending(sec); return; }
  const st = need("brandDoc", (byYear ? "y" : "m") + (byYear ? S.year : S.month)), d = st.doc, t = d && d.total;
  const running = byYear ? yearState(S.year) === "running" : monthState(S.month) === "running", none = !!d && running && !num(t.net) && !num(t.units);
  sec.append(pageTop({ title: tr("Brands, {p}", { p: label }), tools: [brandModeSwitch(), byYear ? yearPicker() : monthPicker(), freshBox(st)], meta: [brandPeriod(byYear, d, none), unitWords()] }), ...[freshErr(st)].filter(Boolean));
  if (pending(sec, st, "Loading the brands…")) return;
  const sells = (b) => num(b.net) !== 0 || !!num(b.ly_net), sold = d.brands.filter(sells), top = d.brands.find((b) => num(b.net) > 0), had = (v) => num(v) || null;      // had: nothing last year is a dash
  const change = (a, b) => (none ? "—" : fmtChange(a, had(b))), adds = (list, k) => (list.some((b) => num(b[k]) !== null) ? list.reduce((s, b) => s + (num(b[k]) || 0), 0) : null);
  sec.append(headCards([
    headCard("br-top", "Top brand", top ? top.brand : "—", top ? [fmtMoney(top.net), tr("{p} of sales", { p: fmtPct(top.share, 0) })] : [tr("No sales in this period.")]),
    headCard("br-count", "Brands sold", fmtNum(d.brands.filter((b) => num(b.net) > 0).length), [tr("brands on hand today: {n}", { n: fmtNum(d.brands.filter((b) => num(b.stock_units) > 0).length) })]),
    headCard("br-stock", "On hand today", tr("{n} pieces", { n: fmtNum(t.stock_units) }), [tr("retail value {v}", { v: fmtMoney(t.stock_value) })].concat(num(t.incoming_units) > 0 ? [tr("and {n} on the way", { n: fmtNum(t.incoming_units) })] : []))]));

  // sales by brand: the first brands with sales now or last year, by name; what is left out is counted against the table below
  sec.append(sold.length ? lyingChart({ id: "br-chart", title: tr("Net sales by brand"), money: true, second: tr("Last year"), most: Math.min(14, sold.length), mostPhone: Math.min(6, sold.length),
      main: !running ? (byYear ? String(S.year) : monthName(S.month)) : byYear ? tr("{y} so far", { y: S.year }) : tr("{m} so far", { m: monthName(S.month).split(" ")[0] }),
      left: (n, all) => tr("Showing {n} of {all} brands. Every brand is in the table below.", { n, all }),
      rows: sold.concat(d.brands.filter((b) => !sells(b))).map((b) => ({ key: b.brand, name: b.brand, v: num(b.net) || 0, v2: had(b.ly_net), more: [[tr("Share"), fmtPct(b.share)]] })) })
    : frame(tr("Net sales by brand"), null, el("p", { class: "note", id: "br-none", text: tr("No sales in this period.") })));
  const cols = (list) => list.map(([text, r]) => ({ label: text, r }));
  sec.append(frame(tr("Brand by brand"), null, [kitTable({ cls: "br-table", id: "br-table", fold: 910, level: true, paper: true, more: ".tbl.br-table { font-size: 15px; }\n.tbl.br-table :is(tbody, tfoot) th[scope=\"row\"], .tbl.br-table td { padding: 0; }", caption: tr("Brand by brand"),
    cols: cols([["Brand"], ["Net sales", 1], ["Share", 1], ["Last year", 1], ["Change", 1], ["Units", 1], ["Average item", 1], ["Discount", 1], ["On hand, units", 1], ["On hand, retail value", 1]].map(([h, r]) => [tr(h), r])),
    rows: d.brands.map((b) => ({ attrs: { "data-brand": b.brand, class: num(b.net) ? null : "off" }, cells: [b.brand, fmtAmt(b.net), fmtPct(b.share), fmtAmt(had(b.ly_net)), change(b.net, b.ly_net),
      fmtNum(b.units), fmtAmt(b.asp), fmtPct(b.discount_pct), fmtNum(b.stock_units), fmtAmt(b.stock_value)] })),
    // the discount of all brands would need their prices before it, which are not sent
    foot: { attrs: { id: "br-total" }, cells: [tr("All brands"), fmtAmt(t.net), num(t.net) ? fmtPct(1) : "—", fmtAmt(had(t.ly_net)), change(t.net, t.ly_net),
      fmtNum(t.units), num(t.units) > 0 ? fmtAmt(num(t.net) / num(t.units)) : "—", "—", fmtNum(t.stock_units), fmtAmt(t.stock_value)] } }),
    roundedNote([["net", t.net], ["ly_net", t.ly_net], ["stock_value", t.stock_value]].map(([k, sum]) => [d.brands.map((b) => num(b[k]) || 0), num(sum) || 0]))], null, "br-table-frame"));

  // arrivals: by month and by year, then by brand beside what is still on hand
  const oh = d.on_hand_by_arrival, onHand = frame(tr("What is on hand today, by year of arrival"), null, kitTable({ cls: "onhand", id: "onhand-table", caption: tr("What is on hand today, by year of arrival"), cols: cols([[tr("Year of arrival")], [tr("Units"), 1]]),
    rows: oh.years.slice().sort((a, b) => b.year - a.year).map((y) => [String(y.year), fmtNum(y.units)]).concat([{ attrs: { id: "onhand-unknown" }, cells: [tr("Arrival date not known"), fmtNum(oh.unknown)] }]) }), null, "onhand-frame");
  if (!d.arrival_years.length) { sec.append(frame(tr("Arrivals"), null, el("p", { class: "note", id: "arr-none", text: tr("No arrival figures are loaded yet.") }), null, "arr-none-frame"), onHand); return; }
  const pieces = [["units", "Arrived"], ["sold_units", "Sold from them, units"], ["left_units", "Still on hand from them"], ["rrp_usd", "Arrived, retail value, USD"]];
  const ahead = (r) => r.state === "ahead" && !num(r.y.units);
  // one chart of arrivals. A row: { key, label, name, short (for the table), state (dates.js), y: the figures }; one that has not come is not there
  const arrivals = (id, title, what, rows, open) => valuesUnder(barChart({ id, title, whole: true, main: tr("Arrived"), second: tr("Sold from them, units"), height: 220, open: rows.some((r) => r.state === "running") ? open : null,
    rows: rows.map((r) => ({ key: r.key, label: r.label, name: r.name, open: r.state === "running", v: ahead(r) ? null : num(r.y.units) || 0, v2: ahead(r) ? null : num(r.y.sold_units) || 0,
      more: ahead(r) ? [] : [[tr("Still on hand from them"), fmtNum(r.y.left_units)], [tr("Arrived, retail value, USD"), "$" + fmtUZS(r.y.rrp_usd)]] })) }), id,
  kitTable({ cls: "arr-values", fold: 420, level: true, cols: cols([[tr(what)]].concat(pieces.map(([, h]) => [tr(h), 1]))), rows: rows.map((r) => ({ attrs: { "data-key": r.key }, cells: [r.short || r.name].concat(pieces.map(([k]) => (ahead(r) ? "—" : fmtNum(num(r.y[k]) || 0)))) })),
    foot: [tr("Total")].concat(pieces.map(([k]) => fmtNum(adds(rows.map((r) => r.y), k)))) }));
  const year = Number(String(d.from).slice(0, 4)), byMonth = (d.arrival_months || []).map((m) => ({ key: String(m.month).slice(0, 7), label: monthName(m.month, true).split(" ")[0], name: monthName(m.month), short: monthName(m.month, true), state: monthState(m.month), y: m }));
  sec.append(el("div", { class: "arr-head" }, el("h2", { class: "h2", text: tr("Arrivals") }),
      el("p", { class: "note", id: "arr-note", text: tr("From Colibri's arrival report, by date of arrival. Values are retail prices in USD as Colibri holds them. Sold from them counts sales up to the day the report was taken.") })),
    pair(arrivals("arr-chart-months", tr("Arrivals by month, {y}, units", { y: year }), "Month", byMonth, tr("{m} so far", { m: monthName(thisMonth()).split(" ")[0] })),
      arrivals("arr-chart", tr("Arrivals by year, units"), "Year", d.arrival_years.map((y) => ({ key: String(y.year), label: String(y.year), name: String(y.year), state: yearState(y.year), y })), tr("{y} so far", { y: thisYear() }))));
  const arr = d.brands.filter((b) => num(b.arr_units) > 0).sort((a, b) => (num(b.arr_rrp_usd) || 0) - (num(a.arr_rrp_usd) || 0)), part = (a, b) => fmtPct(num(b) ? num(a) / num(b) : null, 0);
  const both = pair(frame(tr("Arrivals by brand"), null, !arr.length ? el("p", { class: "note", id: "arr-empty", text: tr("Nothing arrived in this period.") })
    : kitTable({ cls: "arr-table", id: "arr-table", fold: 540, level: true, more: ".tbl.arr-table :is(tbody, tfoot) th[scope=\"row\"], .tbl.arr-table td { padding: 0; }", caption: tr("Arrivals by brand"),
      cols: cols([[tr("Brand")], [tr("Arrived in {p}, units", { p: label }), 1], [tr("Arrived, retail value, USD"), 1], [tr("Sold from them"), 1], [tr("Sold from them, %"), 1], [tr("Still on hand from them"), 1]]),
      rows: arr.map((b) => ({ attrs: { "data-brand": b.brand }, cells: [b.brand, fmtNum(b.arr_units), fmtUZS(b.arr_rrp_usd), fmtNum(b.arr_sold_units), part(b.arr_sold_units, b.arr_units), fmtNum(b.arr_left_units)] })),
      foot: { attrs: { id: "arr-total" }, cells: [tr("All brands"), fmtNum(t.arr_units), fmtUZS(t.arr_rrp_usd), fmtNum(adds(arr, "arr_sold_units")), part(adds(arr, "arr_sold_units"), t.arr_units), fmtNum(adds(arr, "arr_left_units"))] } }), null, "arr-table-frame"), onHand);
  both.classList.add("arr-pair");
  sec.append(both);
}

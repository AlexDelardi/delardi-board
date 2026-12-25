// The checks of the Year screen. Run through qa/test.js: node qa/test.js year
"use strict";
const { mock, check, norm, setup, noHScroll, cells, callsOf, shot, chooseLang, setCurrency } = require("./lib");
const { rich } = require("./fuller");

// what every screen of the new look keeps: each block in a frame, nothing wider than the frame it stands in
const framed = (page, sec) => page.evaluate((sec) => { const s = document.querySelector(sec), bad = [];
  s.querySelectorAll("details.fold").forEach((d) => { d.open = true; });
  for (const n of s.querySelectorAll("table, .chart-plot, .br-row")) if (!n.closest(".frame")) bad.push("no frame: " + (n.id || n.className));
  for (const f of s.querySelectorAll(".frame")) { const r = f.getBoundingClientRect(); for (const n of f.querySelectorAll("*")) { if (n.closest(".sr-only") || n.closest("svg")) continue; const q = n.getBoundingClientRect(); if (q.width && (q.right > r.right + 1 || q.left < r.left - 1)) { bad.push("wider than its frame: " + (n.id || n.className || n.localName) + " " + Math.round(q.right - r.right)); break; } } }
  if (document.documentElement.scrollWidth > innerWidth) bad.push("the page scrolls sideways");
  return bad.slice(0, 5).join("; "); }, sec);
const asTable = (page, id) => page.$eval(id + " thead", (n) => n.getClientRects().length > 0);

module.exports = Object.assign(async (run, browser) => {
  await run("year: a plan of 0 is no plan", async () => {
    // September sold 50 million and has a plan typed as 0 (sent as 0, and counted by perf_year.sql among the months with a plan)
    const sept = (d) => { const s = d.months.find((m) => m.month === "2031-09-01"); s.net = 50000000; s.tickets = 2; s.atv = 25000000; d.cur.net += 50000000; if (s.plan !== null) d.plan.net_planned_months += 50000000;
      d.plan.attainment = Math.round(d.plan.net_planned_months / d.plan.to_date * 10000) / 10000; return d; };
    mock.reset(); mock.inputs["2031-09"] = Object.assign(JSON.parse(JSON.stringify(mock.inputs["2031-10"])), { plan_uzs: 0, sellers: [] });
    const { ctx, page, errors } = await setup(browser, { width: 1280, height: 900 }, { hash: "#/year/2031", keepMock: true, patch: { year: sept }, wait: (p) => p.waitForSelector("#yr-plan") });
    const card = norm(await page.textContent("#yr-plan"));
    check("plan of 0: the year is measured on the months with a plan, and September is named among those without", card === "Against plan, planned months105.0%plan to date 200 000 000 so'msales of those months 210 000 000 so'mOctober counts with its whole planJanuary to September have no plan", card);
    check("plan of 0: a dash in the table", (await cells(page, '#yr-months tr[data-month="2031-09"]'))[0][4] === "—", (await cells(page, '#yr-months tr[data-month="2031-09"]'))[0].join("|"));
    await page.hover('#yr-chart-net g.bar[data-key="2031-09"]');
    check("plan of 0: the values of its bar have no plan", !/Plan/.test(await page.textContent("#yr-chart-net .chart-tip")), await page.textContent("#yr-chart-net .chart-tip"));
    await ctx.close();
    // the only plan of the year is a 0: a year without a plan
    mock.reset(); Object.assign(mock.inputs["2031-10"], { plan_uzs: 0, sellers: [] });
    const none = await setup(browser, { width: 1280, height: 900 }, { hash: "#/year/2031", keepMock: true, wait: (p) => p.waitForSelector("#yr-plan") });
    check("only a plan of 0: the year has no plan", /No plan typed in for this year\./.test(await none.page.textContent("#yr-plan")) && !/%/.test(await none.page.textContent("#yr-plan")) && errors.length + none.errors.length === 0, await none.page.textContent("#yr-plan"));
    await none.ctx.close();
  });
  await run("year", async () => {
    const { ctx, page, errors } = await setup(browser, { width: 1024, height: 768 }, { hash: "#/year" });
    await page.waitForSelector("#yr-net");
    check("year: opens on the latest year with its own picker", (await page.textContent("#screen-year .title")).trim() === "2031" && (await page.$$eval("#year-select option", (o) => o.map((x) => x.value))).join() === "2031,2030"
      && await page.$eval("#year-next", (b) => b.disabled) && !(await page.$("#month-select")) && callsOf("year").map((c) => c.year).join() === "2031");
    check("year: says which months are compared", (await page.textContent("#year-period")).trim() === "Year to date, January to October 2031");
    const hl = async (id) => norm(await page.textContent(id));
    check("year: net sales to date", (await hl("#yr-net")) === "Net sales, year to date230 000 000 so'm$19 1675 tickets", await hl("#yr-net"));
    check("year: against plan counts only the months that have a plan", (await hl("#yr-plan")) === "Against plan, planned months105.0%plan to date 200 000 000 so'msales of those months 210 000 000 so'mOctober counts with its whole planJanuary to September have no plan", await hl("#yr-plan"));
    check("year: against the same months last year", (await hl("#yr-ly")) === "Against the same months last year+21.1%same months last year 190 000 000 so'mlast year in full 190 000 000 so'mOctober so far, against the whole month last year", await hl("#yr-ly"));
    check("year: four charts, twelve points each", await page.evaluate(() => ["yr-chart-net", "yr-chart-cum", "yr-chart-tickets", "yr-chart-atv"].every((id) => document.querySelectorAll("#" + id + " g.bar").length === 12)));
    check("year: this year and last year beside each other, the running month an outline, a month to come not there, with a legend", await page.evaluate(() => { const g = (k) => document.querySelector('#yr-chart-net g.bar[data-key="' + k + '"]'), tall = (n) => (n ? Math.round(n.getBoundingClientRect().height) : -1);
      return tall(g("2031-10").querySelector(".main")) > 20 && tall(g("2031-10").querySelector(".second")) > 20 && g("2031-10").classList.contains("open") && !g("2031-09").classList.contains("open") && tall(g("2031-03").querySelector(".main")) === 2 && !g("2031-11").querySelector(".main")
        && [...document.querySelectorAll("#yr-chart-net-frame .legend > span")].map((n) => n.textContent).join() === "This year,October so far,Last year"; }));
    // the stand-in has a plan for October only, so no line for it here (with all plans: "year: months without a plan"), and last year's tickets begin in October
    check("year: the cumulative chart: this year stops at October, last year runs from its first month on file to December", await page.evaluate(() => {
      const c = document.querySelector("#yr-chart-cum"), at = (k) => c.querySelector("polyline." + k).getAttribute("points").split(" ").length;
      return c.querySelectorAll("polyline.line").length === 2 && at("main") === 10 && at("second") === 3 && [...document.querySelectorAll("#yr-chart-cum-frame .legend > span")].map((n) => n.textContent).join() === "This year,Last year"; }));
    await page.hover('#yr-chart-net g.bar[data-key="2031-10"]');
    check("year: a bar's values: the month, this year, last year and plan", norm(await page.textContent("#yr-chart-net .chart-tip")) === "October 2031This year210 000 000 so'mLast year190 000 000 so'mPlan200 000 000 so'm", norm(await page.textContent("#yr-chart-net .chart-tip")));
    await page.mouse.move(5, 5);
    await page.focus("#yr-chart-cum");
    for (let i = 0; i < 4; i++) await page.keyboard.press("ArrowLeft");
    check("year: the cumulative values, by keyboard", norm(await page.textContent("#yr-chart-cum .chart-tip")) === "June 2031This year20 000 000 so'mLast year—", norm(await page.textContent("#yr-chart-cum .chart-tip")));
    await page.evaluate(() => document.activeElement.blur());
    const rows = await cells(page, "#yr-months tbody tr");
    check("year: twelve months in the table with last year, plan and conversion", rows.length === 12 && rows[9].join("|") === "Oct 2031 so far|210 000 000|190 000 000|+10.5%|200 000 000|4|52 500 000|1.00|2.3%|130 000 000|25%" && rows[5].slice(0, 4).join("|") === "Jun 2031|20 000 000|—|—", rows[9].join("|"));
    check("year: the total line and the bridge", (await cells(page, "#yr-total"))[0].slice(0, 6).join("|") === "Total to date|230 000 000|190 000 000|+21.1%|200 000 000|5"
      && (await cells(page, "#yr-bridge .br-row")).map((r) => r[2]).join("|") === "190 000 000|+285 000 000|0|−245 000 000|230 000 000", (await cells(page, "#yr-bridge .br-row")).map((r) => r[2]).join("|"));
    check("year 1024: no sideways scroll", await noHScroll(page));
    await shot(page, "p05-year", true);
    // another year, then a month from the table
    await page.click("#year-prev");
    await page.waitForFunction(() => S.year === 2030 && S.yearDoc && S.yearDoc.doc && S.yearDoc.key === "2030");
    check("year: the previous year is asked and drawn", (await page.textContent("#screen-year .title")).trim() === "2030" && callsOf("year").pop().year === 2030 && /No plan typed in for this year/.test(await page.textContent("#yr-plan")));
    await page.click('#yr-months tr[data-month="2030-10"] a');
    await page.waitForFunction(() => S.month === "2030-10" && S.doc && !S.busy && document.querySelector("#screen-month"));
    check("year: a month in the table opens that month", (await page.textContent("#screen-month .title")).trim() === "October 2030");
    // a failed load can be retried; a correction makes the year load again
    mock.failNext = "year";
    await page.evaluate(() => { S.yearDoc = null; });
    await page.click("#tab-year"); await page.waitForSelector("#doc-err");
    await page.click("#doc-err button"); await page.waitForSelector("#yr-net");
    check("year: Try again loads it", (await page.textContent("#screen-year .title")).trim() === "2030");
    check("year: no script errors", errors.length === 0, errors.join(" | "));
    await ctx.close();
  });

  // Months that have not begun, months without a sale and months from before the records are three different things (F7, P8).
  await run("year: not begun, nothing sold, no records", async () => {
    const { ctx, page, errors } = await setup(browser, { width: 1280, height: 800 }, { hash: "#/year" });
    await page.waitForSelector("#yr-net");
    const rows = await cells(page, "#yr-months tbody tr");
    check("year: a month not begun has a dash for every figure of its own, and no percentage", [10, 11].every((i) => rows[i].slice(5).join() === "—,—,—,—,—,—" && rows[i][1] === "—" && rows[i][3] === "—"), rows[10].join("|"));
    check("year: a month of this year without a sale is a zero", rows[2][1] === "0" && rows[2][5] === "0", rows[2].join("|"));
    check("year: last year before the first ticket on file is a dash, from it on a figure", rows[8][2] === "—" && rows[9][2] === "190 000 000" && rows[10][2] === "0", rows.slice(8, 11).map((r) => r[2]).join());
    check("year: the chart draws nothing for last year before the records, a thin mark for a month of it without a sale", await page.evaluate(() => { const g = (k) => document.querySelector('#yr-chart-net g.bar[data-key="' + k + '"] .second'); return !g("2031-09") && Math.round(g("2031-11").getBoundingClientRect().height) === 2; }));
    check("year: no script errors (standing)", errors.length === 0, errors.join(" | "));
    await ctx.close();
  });

  await run("year: the links of the months", async () => {
    const { ctx, page } = await setup(browser, { width: 1280, height: 800 }, { hash: "#/year" });
    await page.waitForSelector("#yr-months");
    const links = await page.$$eval("#yr-months tbody tr", (rs) => rs.map((r) => (r.querySelector("a") ? r.querySelector("a").getAttribute("href") : "")));
    check("year: a month opens when the Month screen has it, and is plain words when not (P9)", links.slice(0, 10).every((h, i) => h === "#/month/2031-" + String(i + 1).padStart(2, "0")) && links[10] === "" && links[11] === "", links.join());
    for (const w of [1280, 390]) {
      await page.setViewportSize({ width: w, height: 800 }); await page.waitForTimeout(120);
      const r = await page.$$eval("#yr-months a", (as) => as.map((a) => { const b = a.getBoundingClientRect(), t = a.closest("tr").getBoundingClientRect(); return [Math.round(b.width), Math.round(b.height), b.top >= t.top - 1 && b.bottom <= t.bottom + 1]; }));
      check("year " + w + ": the month links are 44 px and stay in their row", r.length === 10 && r.every(([a, b, c]) => a >= 44 && b >= 44 && c), JSON.stringify(r[0]));
    }
    await page.click("#year-prev"); await page.waitForFunction(() => S.yearDoc && S.yearDoc.doc && S.yearDoc.key === "2030");
    check("year: before the first ticket on file there is nothing to open", (await page.$$eval("#yr-months a", (as) => as.map((a) => a.getAttribute("href")))).join() === "#/month/2030-10,#/month/2030-11,#/month/2030-12");
    await ctx.close();
  });

  await run("year: what is compared", async () => {
    const o = await setup(browser, { width: 1280, height: 800 }, { hash: "#/year" });
    await o.page.waitForSelector("#yr-ly");
    check("year: the running month stands against the whole month of last year, and the card says so", /October so far, against the whole month last year/.test(norm(await o.page.textContent("#yr-ly"))) && !/same days/i.test(await o.page.textContent("#screen-year")), norm(await o.page.textContent("#yr-ly")));
    check("year: the bridge names its months and its unit", norm(await o.page.textContent("#yr-bridge .aside")) === "January to October, so'm", norm(await o.page.textContent("#yr-bridge .phead")));
    await o.ctx.close();
    // December has sales, and the year is still running (P7); in January it is over
    const full = (d) => { d.through = d.year + "-12-01"; d.complete = true; d.months.forEach((m) => { m.in_period = true; }); return d; };
    for (const [now, over] of [["2031-12-18T08:00:00Z", false], ["2032-01-05T08:00:00Z", true]]) {
      const { ctx, page } = await setup(browser, { width: 1280, height: 800 }, { hash: "#/year/2031", now, patch: { year: full, span: (s) => Object.assign(s, { last: "2031-12-01" }) } });
      await page.waitForSelector("#yr-net");
      const t = norm(await page.textContent("#screen-year"));
      check("year: " + now.slice(0, 10) + (over ? ": the whole year" : ": still running, so not the whole year"), /The whole year/.test(t) === over && /Net sales, the year/.test(t) === over && /year to date/i.test(t) === !over && /December so far/.test(t) === !over && /Against last year, whole/.test(t) === over, t.slice(0, 400));
      const plan = async () => norm(await page.textContent("#yr-plan")), en = await plan();
      await chooseLang(page, "ru");
      const ru = await plan();
      check("year: " + now.slice(0, 10) + (over ? ": its plan is the plan of the year, not to date" : ": its plan is still to date"), over ? /plan of the year 200 000 000 so'm/.test(en) && /план на год: 200 000 000 сум/.test(ru) && !/to date|на сегодня/.test(en + ru) : /plan to date 200 000 000 so'm/.test(en) && /план на сегодня: 200 000 000 сум/.test(ru), en + " / " + ru);
      await ctx.close();
    }
  });

  // 1 January: the new year is offered, nothing is sold yet. The service then counts the year whole.
  await run("year: the first days of January", async () => {
    const jan = (d) => { if (d.year !== 2032) return d; d.through = "2032-12-01"; d.months.forEach((m, i) => { m.in_period = true; m.net = 0; m.tickets = 0; m.ly_net = 100000000 + i; m.plan = 300000000; });
      return Object.assign(d, { ly: Object.assign(d.ly, { net: 1200000066, tickets: 40 }), ly_full: { net: 1200000066, tickets: 40 }, plan: { to_date: 3600000000, full: 3600000000, net_planned_months: 0, attainment: 0 }, bridge: { ly: { from: 1200000066, to: 0, tickets: -1200000066, mix: 0, size: 0 } } }); };
    const { ctx, page, errors } = await setup(browser, { width: 1280, height: 800 }, { hash: "#/year/2032", now: "2032-01-02T08:00:00Z", patch: { year: jan, span: (s) => Object.assign(s, { last: "2031-12-01" }) } });
    await page.waitForSelector("#yr-net");
    const t = norm(await page.textContent("#screen-year"));
    check("January: nothing sold is not a fall of 100%", !/−100/.test(t) && norm(await page.textContent("#yr-ly")).startsWith("Against the same months last year—No sales yet in 2032."), norm(await page.textContent("#yr-ly")));
    check("January: only January counts", /Year to date, January 2032 · in so'm/.test(t) && /plan to date 300 000 000 so'm/.test(norm(await page.textContent("#yr-plan"))) && (await cells(page, "#yr-total"))[0].slice(0, 5).join("|") === "Total to date|0|100 000 000|—|300 000 000", (await cells(page, "#yr-total"))[0].join("|") + " / " + norm(await page.textContent("#yr-plan")));
    check("January: no bridge from a whole year to nothing", /No sales yet in 2032/.test(await page.textContent("#yr-bridge")) && !(await page.$("#yr-bridge .br-row")));
    check("January: the months not begun are a dash, never a zero", (await cells(page, "#yr-months tbody tr:nth-child(n+2)")).every((c) => c[1] === "—" && c[3] === "—" && c[5] === "—"), (await cells(page, "#yr-months tbody tr:nth-child(2)"))[0].join("|"));
    check("January: this year's line is one point, and it is drawn", (await page.$$eval("#yr-chart-cum circle.dot.main", (ds) => ds.filter((n) => getComputedStyle(n).visibility === "visible").length)) === 1);
    await chooseLang(page, "ru");
    check("January: in Russian too", /В 2032 году продаж пока нет\./.test(await page.textContent("#yr-ly")) && /С начала года, январь 2032/.test(await page.textContent("#year-period")), await page.textContent("#yr-ly"));
    check("January: no script errors", errors.length === 0, errors.join(" | "));
    await ctx.close();
    // the same with a service that says itself that the year is not complete, and in March with not one sale yet
    for (const [now, words, plan] of [["2032-01-01T03:00:00Z", /Year to date, January 2032/, "300 000 000"], ["2032-03-09T08:00:00Z", /Year to date, January to March 2032/, "900 000 000"]]) {
      const o = await setup(browser, { width: 1280, height: 800 }, { hash: "#/year/2032", now, patch: { year: (d) => Object.assign(jan(d), { complete: false }), span: (s) => Object.assign(s, { last: "2031-12-01" }) }, wait: (p) => p.waitForSelector("#yr-net") });
      const all = norm(await o.page.textContent("#screen-year")), foot = (await cells(o.page, "#yr-total"))[0];
      check("a year without a sale on " + now.slice(0, 10) + ": the year is not over, last year and the plan stop with the month", words.test(all) && !/The whole year|January to December|−100|Total, the year/.test(all) && foot[4] === plan && foot[3] === "—", foot.join("|") + " " + norm(await o.page.textContent(".meta")));
      await o.ctx.close();
    }
  });

  // The month that is still running says so in its row; one that has begun and sold nothing yet has not fallen by 100%
  await run("year: the row of the running month", async () => {
    const o = await setup(browser, { width: 1280, height: 800 }, { hash: "#/year", wait: (p) => p.waitForSelector("#yr-months") }), rows = await cells(o.page, "#yr-months tbody tr");
    check("year: the running month says so far, no other does", rows[9][0] === "Oct 2031 so far" && rows.filter((r) => /so far/.test(r[0])).length === 1 && (await o.page.$eval('#yr-months tr[data-month="2031-10"] a', (a) => a.textContent)) === "Oct 2031", rows[9][0]);
    await chooseLang(o.page, "ru"); check("year: the running month in Russian", (await cells(o.page, "#yr-months tbody tr"))[9][0] === "окт 2031 ещё идёт", (await cells(o.page, "#yr-months tbody tr"))[9][0]);
    await o.ctx.close();
    const q = await setup(browser, { width: 1280, height: 800 }, { hash: "#/year/2031", now: "2031-11-01T08:00:00Z", patch: { year: (d) => { d.months[10].in_period = true; d.months[10].ly_net = 95000000; d.months[10].ly_tickets = 3; return d; } }, wait: (p) => p.waitForSelector("#yr-months") }), nov = (await cells(q.page, "#yr-months tbody tr"))[10];
    check("year: the first of a month: nothing sold is a zero, and no change is given", nov.slice(0, 4).join("|") === "Nov 2031 so far|0|95 000 000|—", nov.join("|"));
    await q.ctx.close();
    const v = await setup(browser, { width: 1280, height: 800 }, { hash: "#/year/2031", now: "2031-12-03T08:00:00Z", patch: { year: (d) => { d.months[10].in_period = true; d.months[10].ly_net = 95000000; d.months[10].ly_tickets = 3; return d; } }, wait: (p) => p.waitForSelector("#yr-months") }), over = (await cells(v.page, "#yr-months tbody tr"))[10];
    check("year: a month over without a sale did fall", over.slice(0, 4).join("|") === "Nov 2031|0|95 000 000|−100.0%", over.join("|"));
    await v.ctx.close();
  });

  // An address with a year that is not in the list, as Month says it (P9)
  await run("year: a year that cannot be opened", async () => {
    const o = await setup(browser, { width: 1280, height: 800 }, { hash: "#/year/2035", wait: (p) => p.waitForSelector("#yr-net") }), p = o.page, line = async () => norm(await p.$eval("#yr-elsewhere", (n) => n.textContent).catch(() => "none"));
    check("an address with a year to come: the year in use, and a line that says so", (await line()) === "2035 has not begun yet. This is 2031." && (await p.evaluate(() => location.hash)) === "#/year/2031", await line());
    await chooseLang(p, "ru"); check("a year to come, in Russian", (await line()) === "2035 год ещё не начался. Показан 2031 год.", await line()); await chooseLang(p, "en");
    await p.click("#year-prev"); await p.waitForFunction(() => S.year === 2030 && S.yearDoc.doc);
    check("another year chosen: the line goes", (await line()) === "none", await line());
    await p.evaluate(() => { location.hash = "#/year/2020"; }); await p.waitForSelector("#yr-elsewhere", { timeout: 2000 }).catch(() => {});
    check("a year before the first sale says that", (await line()) === "There are no sales on file for 2020. This is 2030.", await line());
    await p.click("#tab-month"); await p.waitForSelector("#kpi"); await p.click("#tab-year"); await p.waitForSelector("#yr-net");
    check("opened again by its tab: the line is gone", (await line()) === "none" && o.errors.length === 0, await line() + o.errors.join());
    await o.ctx.close();
  });

  // Dollars are rounded one by one: where the months do not add up to the total, it is said
  await run("year: dollars that do not add up say so", async () => {
    const o = await setup(browser, { width: 1280, height: 800 }, { hash: "#/year", patch: { year: (d) => { d.months[2].net = 6000; d.months[3].net = 6000; d.cur.net += 12000; d.bridge.ly.to += 12000; d.bridge.ly.size += 12000; return d; } }, wait: (p) => p.waitForSelector("#yr-months") }), p = o.page;
    check("year: in so'm nothing is said about rounding", !(await p.$(".rounded")));
    await setCurrency(p, "usd"); const n = (s) => Number(s.replace(/ /g, "").replace("−", "-")) || 0, col = (await cells(p, "#yr-months tbody tr")).reduce((a, r) => a + n(r[1]), 0), foot = n((await cells(p, "#yr-total"))[0][1]);
    check("year: in dollars the line stands under the months when they miss the total", col - foot === 1 && norm(await p.$eval("#yr-months-frame .rounded", (x) => x.textContent).catch(() => "")) === "Rounded, so sums can differ by 1.", [col, foot].join());
    await o.ctx.close();
  });

  // A month without a plan between planned ones adds nothing: the plan line passes it level and goes on (Alex, 25 Dec 2026). It ends
  // with the last month planned, and there is none where the year itself begins without a plan.
  await run("year: months without a plan", async () => {
    const plans = (list) => (d) => { let td = 0, sold = 0; d.months.forEach((m, i) => { m.plan = list.includes(i + 1) ? 100000000 : null; if (m.plan && i < 10) { td += m.plan; sold += m.net; } }); d.plan = { to_date: td || null, full: list.length ? list.length * 1e8 : null, net_planned_months: td ? sold : null, attainment: td ? sold / td : null }; return d; };
    const at = async (list, lang) => { const o = await setup(browser, { width: 1280, height: 800 }, { hash: "#/year", patch: { year: plans(list) } }); await o.page.waitForSelector("#yr-chart-cum"); if (lang) await chooseLang(o.page, lang);
      const r = await o.page.evaluate(() => { const p = document.querySelector("#yr-chart-cum polyline.plan"); const c = document.querySelector("#yr-chart-cum"), at = (k) => c.querySelector("polyline." + k).getAttribute("points").split(" ").length;
      return { main: at("main"), values: document.querySelectorAll('#yr-chart-cum-values tr[data-key="2031-08"] td').length ? [...document.querySelectorAll('#yr-chart-cum-values tbody tr')].map((r) => r.lastElementChild.textContent.replace(/\s/g, " ")) : [], n: p ? p.getAttribute("points").split(" ").length : 0, head: document.querySelector("#yr-chart-cum-frame .phead").textContent, card: document.querySelector("#yr-plan").textContent, legend: document.querySelector("#yr-chart-cum-frame .legend").textContent }; });
      await o.ctx.close(); return r; };
    const all = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12];
    const sep = await at(all.filter((m) => m !== 9));
    check("plan: September without one is passed level, October to December go on, and it is named, on the card too", sep.n === 12 && /September has no plan, so the plan line stays level there\. The line of this year counts all sales\./.test(sep.head) && !/ends with/.test(sep.head) && /September has no plan/.test(sep.card)
      && sep.values.slice(7).join("|") === "800 000 000|800 000 000|900 000 000|1 000 000 000|1 100 000 000", JSON.stringify(sep));
    const ru = await at(all.filter((m) => m !== 9 && m !== 11 && m !== 12), "ru");
    check("plan: in Russian, months in small letters, one after another as a range", /Нет плана: сентябрь\. Линия плана в это время не растёт, а линия этого года включает все продажи\. Нет плана: ноябрь – декабрь\. Последний месяц на линии плана: октябрь\./.test(ru.head) && ru.n === 10 && /Нет плана: сентябрь(?!,)/.test(ru.card), JSON.stringify(ru));
    const two = await at([1, 2, 5, 6, 7, 9]);
    check("plan: two gaps and an open end: both are named, the line ends with the last month planned", two.n === 9 && /March to April, August have no plan, so the plan line stays level there\. The line of this year counts all sales\. October to December have no plan, so the plan line ends with September\./.test(two.head)
      && two.values.slice(1, 5).join("|") === "200 000 000|200 000 000|200 000 000|300 000 000" && two.values.slice(9).join("") === "———", JSON.stringify(two));
    const late = await at([10, 11, 12]);
    check("plan: only the last months planned gives no line, and says why", late.n === 0 && !/Plan/.test(late.legend) && /January to September have no plan, so there is no plan line\./.test(late.head), JSON.stringify(late));
    const none = await at([]);
    check("plan: no plan at all says it once, on the card", none.n === 0 && /No plan typed in for this year\./.test(none.card) && !/plan/i.test(none.head.replace(/Cumulative.*so'm/, "")), JSON.stringify(none));
    const whole = await at(all);
    check("plan: every month planned: this year to October, the plan to December, and nothing is said", whole.main === 10 && whole.n === 12 && whole.legend === "This yearLast yearPlan" && !/no plan/.test(whole.head + whole.card), JSON.stringify(whole));
  });

  await run("year: frames, order, table and blocks", async () => {
    const own = mock.handle; rich(mock, { scale: 12.3 });          // sums of eleven figures
    try {
      const { ctx, page, errors } = await setup(browser, { width: 1280, height: 800 }, { hash: "#/year", keepMock: true });
      await page.waitForSelector("#yr-months");
      check("year: the order: cards, sales, cumulative beside the bridge, tickets beside the average ticket, the months", (await page.$$eval("#screen-year .heads, #screen-year .frame", (ns) => ns.map((n) => n.id || n.className))).join() === "heads,yr-chart-net-frame,yr-chart-cum-frame,yr-bridge,yr-chart-tickets-frame,yr-chart-atv-frame,yr-months-frame"
        && await page.evaluate(() => { const y = (id) => Math.round(document.querySelector(id).getBoundingClientRect().top); return y("#yr-chart-cum-frame") === y("#yr-bridge") && y("#yr-chart-tickets-frame") === y("#yr-chart-atv-frame"); }));
      for (const lang of ["en", "ru"]) {
        await page.evaluate((l) => setLang(l), lang);
        for (const w of [1850, 1440, 1280, 1180, 1112, 1024, 834, 768, 600, 390, 360]) {
          await page.setViewportSize({ width: w, height: 800 }); await page.waitForTimeout(60);
          const bad = await framed(page, "#screen-year"), tbl = await asTable(page, "#yr-months");
          check("year " + lang + " " + w + ": every block in a frame, nothing past it; " + (w >= 1112 ? "a table" : "blocks"), !bad && tbl === (w >= 1112), bad || String(tbl));
        }
      }
      // folded: each figure of the table is there with its name
      check("year 360: every figure of a month stands in its block with its name", await page.evaluate(() => [...document.querySelectorAll("#yr-months tbody tr, #yr-total")].every((r) => { const all = [...r.querySelectorAll("td")], seen = all.filter((c) => c.getClientRects().length), off = r.className === "off";
        return all.length === 10 && seen.length === (off ? 2 : 10) && seen.every((c) => c.dataset.label) && all.every((c) => seen.includes(c) || c.textContent === "—"); })));
      check("year: small letters for a month inside a Russian sentence", /январь – октябрь 2031/.test(norm(await page.textContent("#year-period"))) && !/[а-я,–] (Январь|Октябрь|Сентябрь)/.test(await page.textContent("#screen-year")), norm(await page.textContent("#year-period")));
      check("year frames: no script errors", errors.length === 0, errors.join(" | "));
      await ctx.close();
    } finally { mock.handle = own; }
  });
}, { framed, asTable });

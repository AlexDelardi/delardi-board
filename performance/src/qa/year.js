// The checks of the Year screen. Run through qa/test.js: node qa/test.js year
"use strict";
const { mock, check, norm, setup, noHScroll, cells, callsOf, shot } = require("./lib");

module.exports = async (run, browser) => {
  await run("year", async () => {
    const { ctx, page, errors } = await setup(browser, { width: 1024, height: 768 }, { hash: "#/year" });
    await page.waitForSelector("#yr-net");
    check("year: opens on the latest year with its own picker", (await page.textContent("#screen-year .title")).trim() === "2031" && (await page.$$eval("#year-select option", (o) => o.map((x) => x.value))).join() === "2031,2030"
      && await page.$eval("#year-next", (b) => b.disabled) && !(await page.$("#month-select")) && callsOf("year").map((c) => c.year).join() === "2031");
    check("year: says which months are compared", (await page.textContent("#year-period")).trim() === "Year to date, January to October 2031");
    const hl = async (id) => norm(await page.textContent(id));
    check("year: net sales to date", (await hl("#yr-net")) === "Net sales, year to date230 000 000 so'm$19 1675 tickets", await hl("#yr-net"));
    check("year: against plan counts only the months that have a plan", (await hl("#yr-plan")) === "Against plan, planned months105.0%plan to date 200 000 000 so'msales of those months 210 000 000 so'm", await hl("#yr-plan"));
    check("year: against the same months last year", (await hl("#yr-ly")) === "Against the same months last year+21.1%same months last year 190 000 000 so'mlast year in full 190 000 000 so'm", await hl("#yr-ly"));
    check("year: four charts, twelve points each", await page.evaluate(() => ["yr-chart-net", "yr-chart-cum", "yr-chart-tickets", "yr-chart-atv"].every((id) => document.querySelectorAll("#" + id + " g.bar").length === 12)));
    check("year: this year and last year beside each other, the running month an outline, a month to come not there, with a legend", await page.evaluate(() => { const g = (k) => document.querySelector('#yr-chart-net g.bar[data-key="' + k + '"]'), tall = (n) => (n ? Math.round(n.getBoundingClientRect().height) : -1);
      return tall(g("2031-10").querySelector(".main")) > 20 && tall(g("2031-10").querySelector(".second")) > 20 && g("2031-10").classList.contains("open") && !g("2031-09").classList.contains("open") && tall(g("2031-03").querySelector(".main")) === 2 && !g("2031-11").querySelector(".main")
        && [...document.querySelectorAll("#yr-chart-net-frame .legend > span")].map((n) => n.textContent).join() === "This year,October so far,Last year"; }));
    check("year: the cumulative chart has this year, last year and plan, and this year stops at October", await page.evaluate(() => {
      const c = document.querySelector("#yr-chart-cum"), at = (k) => c.querySelector("polyline." + k).getAttribute("points").split(" ").length;
      return c.querySelectorAll("polyline.line").length === 3 && at("main") === 10 && at("second") === 12 && [...document.querySelectorAll("#yr-chart-cum-frame .legend > span")].map((n) => n.textContent).join() === "This year,Last year,Plan"; }));
    await page.hover('#yr-chart-net g.bar[data-key="2031-10"]');
    check("year: a bar's values: the month, this year, last year and plan", norm(await page.textContent("#yr-chart-net .chart-tip")) === "October 2031This year210 000 000 so'mLast year190 000 000 so'mPlan200 000 000 so'm", norm(await page.textContent("#yr-chart-net .chart-tip")));
    await page.mouse.move(5, 5);
    await page.focus("#yr-chart-cum");
    for (let i = 0; i < 4; i++) await page.keyboard.press("ArrowLeft");
    check("year: the cumulative values, by keyboard", norm(await page.textContent("#yr-chart-cum .chart-tip")) === "June 2031This year20 000 000 so'mLast year0 so'mPlan—", norm(await page.textContent("#yr-chart-cum .chart-tip")));
    await page.evaluate(() => document.activeElement.blur());
    const rows = await cells(page, "#yr-months tbody tr");
    check("year: twelve months in the table with last year, plan and conversion", rows.length === 12 && rows[9].join("|") === "Oct 2031|210 000 000|190 000 000|+10.5%|200 000 000|4|52 500 000|1.00|2.3%|130 000 000|25%" && rows[5].slice(0, 4).join("|") === "Jun 2031|20 000 000|0|—", rows[9].join("|"));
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
};

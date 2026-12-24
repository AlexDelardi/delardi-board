// The checks of the Brands screen. Run through qa/test.js: node qa/test.js brands
"use strict";
const { check, norm, setup, loaded, noHScroll, cells, callsOf, chooseLang, shot } = require("./lib");

module.exports = async (run, browser) => {
  // Seven tabs on one line, and under them the title with the Month/Year switch and the picker on one line too.
  await run("brands: one line of tabs on an iPad on its side", async () => {
    const { ctx, page, errors } = await setup(browser, { width: 1024, height: 768 }, { hash: "#/brands", pass: "boss" });
    for (const lang of ["en", "ru"]) {
      await page.evaluate((l) => setLang(l), lang);
      for (const w of [1024, 1112]) for (const mode of ["month", "year"]) {
        await page.setViewportSize({ width: w, height: w === 1024 ? 768 : 834 });
        await page.click('#brand-mode [data-mode="' + mode + '"]'); await page.waitForTimeout(100);
        const g = await page.evaluate(() => { const n = document.querySelector(".kit-tabs"), cs = [...n.querySelectorAll(".kit-tab"), ...document.querySelectorAll(".page-top button, .page-top select")]; scrollTo(0, 300);
          const o = { h: n.getBoundingClientRect().height, top: document.querySelector(".page-tools").getBoundingClientRect().height, tabs: n.querySelectorAll(".kit-tab").length, small: cs.filter((c) => { const r = c.getBoundingClientRect(); return r.width < 44 || r.height < 44; }).length, goes: document.documentElement.classList.contains("kit-bar-goes") }; scrollTo(0, 0); return o; });
        check("brands " + lang + " " + w + " " + mode + ": tabs, switch and picker on one line, 44 px each, the bar stays", g.h <= 54 && g.top <= 46 && g.tabs === 7 && g.small === 0 && !g.goes, JSON.stringify(g));
      }
    }
    check("brands one line: no script errors", errors.length === 0, errors.join(" | "));
    await ctx.close();
  });

  await run("brands", async () => {
    const { ctx, page, errors } = await setup(browser, { width: 1024, height: 768 }, { hash: "#/brands" });
    await page.waitForSelector("#br-table");
    const pressed = () => page.$$eval("#brand-mode button", (bs) => bs.map((b) => b.textContent.trim() + ":" + b.getAttribute("aria-pressed")).join("|"));
    check("brands: opens on the month, with the period switch and the month picker", (await page.textContent("#screen-brands .title")).trim() === "Brands, October 2031" && (await pressed()) === "Month:true|Year:false"
      && !!(await page.$("#month-select")) && callsOf("brands").pop().month === "2031-10");
    check("brands: headline: top brand, brands sold, on hand", norm(await page.textContent("#br-top")) === "Top brandZz Other150 000 000 so'm71% of sales" && norm(await page.textContent("#br-count")) === "Brands sold3of 4 on hand"
      && norm(await page.textContent("#br-stock")) === "On hand today21 piecesretail value 696 000 000 so'mand 2 on the way" && !(await page.$("#brand-period")), norm(await page.textContent("#br-stock")) + " / " + norm(await page.textContent("#br-top")) + " / " + norm(await page.textContent("#br-count")));
    const rows = await cells(page, "#br-table tbody tr");
    check("brands: every brand with sales, share, last year, units, discount and stock", rows.length === 4 && rows[0].join("|") === "Zz Other|150 000 000|71.4%|0|—|3|50 000 000|2.0%|4|96 000 000"
      && rows[1].slice(0, 5).join("|") === "Zz Brand|40 000 000|19.1%|190 000 000|−78.9%" && rows[3].slice(0, 3).join("|") === "Zz Sleeping House|0|0.0%", rows[0].join("|") + " // " + rows[1].join("|") + " // " + rows[3].join("|"));
    check("brands: the total line", (await cells(page, "#br-total"))[0].join("|") === "All brands|210 000 000|100.0%|190 000 000|+10.5%|5|—|—|21|696 000 000", (await cells(page, "#br-total"))[0].join("|"));
    check("brands: the chart shows brands that sold now or last year, largest first", (await page.$$eval("#br-chart .bar", (gs) => gs.map((g) => g.dataset.key))).join() === "Zz Other,Zz Brand,Zz Focus");
    await page.hover('#br-chart .bar[data-key="Zz Brand"]');
    check("brands: tooltip", norm(await page.textContent("#br-chart .chart-tip")) === "Zz BrandOctober so far40 000 000 so'mLast year190 000 000 so'mShare19.1%", norm(await page.textContent(".chart-tip")));
    await page.mouse.move(5, 5);
    check("arrivals: by month through the year and by year, with what sold from them", /by date of arrival/.test(await page.textContent("#arr-note")) && (await page.$$eval("#arr-chart g.bar", (gs) => gs.map((g) => g.dataset.key))).join() === "2030,2031"
      && (await page.$$("#arr-chart-months g.bar")).length === 12 && await page.evaluate(() => !!(document.querySelector('#arr-chart-months g.bar[data-key="2031-10"] .main').getBoundingClientRect().height > 20) && document.querySelector('#arr-chart-months g.bar[data-key="2031-09"] .main').getBoundingClientRect().height === 2 && !document.querySelector('#arr-chart-months g.bar[data-key="2031-11"] .main')));
    await page.hover('#arr-chart-months g.bar[data-key="2031-10"]');
    check("arrivals: a month's tooltip", norm(await page.textContent("#arr-chart-months .chart-tip")) === "October 2031Arrived18Sold from them, units4Still on hand from them14Arrived, retail value, USD$168 000", norm(await page.textContent(".chart-tip")));
    await page.mouse.move(5, 5);
    check("arrivals: by brand for the period on screen, largest value first", (await cells(page, "#arr-table thead tr"))[0][1] === "Arrived in October 2031, units"
      && (await cells(page, "#arr-table tbody tr")).map((r) => r.join("|")).join(" / ") === "Zz Brand|12|120 000|2|17%|10 / Zz Other|6|48 000|2|33%|4" && (await cells(page, "#arr-total"))[0].slice(0, 3).join("|") === "All brands|18|168 000",
      (await cells(page, "#arr-table tbody tr")).map((r) => r.join("|")).join(" / "));
    check("on hand by year of arrival, with the unknown ones named", (await cells(page, "#onhand-table tbody tr")).map((r) => r.join("|")).join(" / ") === "2030|4 / 2031|14 / Arrival date not known|3");
    check("brands 1024: no sideways scroll", await noHScroll(page));
    await shot(page, "p06-brands", true);
    // a month with no arrivals says so
    await page.click("#month-prev");
    await page.waitForFunction(() => S.brandDoc && S.brandDoc.doc && S.brandDoc.key === "m2031-09");
    check("arrivals: a month with none says so", /Nothing arrived in this period/.test(await page.textContent("#arr-table")) && /No sales in this period/.test(await page.textContent("#screen-brands")));
    await page.click("#month-next");
    await page.waitForFunction(() => S.brandDoc && S.brandDoc.doc && S.brandDoc.key === "m2031-10");
    // the year
    await page.click('#brand-mode button[data-mode="year"]');
    await page.waitForFunction(() => S.brandMode === "year" && S.brandDoc && S.brandDoc.doc && S.brandDoc.key === "y2031");
    check("brands: the year, with the year picker", (await page.textContent("#screen-brands .title")).trim() === "Brands, 2031" && !!(await page.$("#year-select")) && !(await page.$("#month-select")) && callsOf("brands").pop().year === 2031 && (await pressed()) === "Month:false|Year:true");
    check("brands: a year still running says last year is the same months", norm(await page.textContent("#brand-period")) === "January to October 2031; last year is the same months.", await page.textContent("#brand-period").catch(() => "none"));
    await page.click("#year-prev");
    await page.waitForFunction(() => S.brandDoc && S.brandDoc.doc && S.brandDoc.key === "y2030");
    check("brands: a whole year carries no such note", !(await page.$("#brand-period")));
    check("brands: a year with no sales says so and still shows stock and arrivals", /No sales in this period/.test(await page.textContent("#screen-brands")) && !(await page.$("#br-chart"))
      && (await cells(page, "#arr-table tbody tr")).map((r) => r.join("|")).join() === "Zz Brand|3|30 000|3|100%|0");
    await page.reload(); await loaded(page); await page.waitForSelector("#br-table");
    check("brands: the period choice survives a reload", (await pressed()) === "Month:false|Year:true");
    await chooseLang(page, "ru");
    await page.waitForFunction(() => /Бренды, 2030/.test(document.querySelector("#screen-brands .title").textContent));
    check("brands RU", /Поступления/.test(await page.textContent("#screen-brands")) && /по дате прихода/.test(await page.textContent("#arr-note")) && (await page.$$eval("#brand-mode button", (b) => b.map((x) => x.textContent.trim()))).join() === "Месяц,Год");
    check("brands: no script errors", errors.length === 0, errors.join(" | "));
    await ctx.close();
  });
};

// The checks of the Brands screen. Run through qa/test.js: node qa/test.js brands
"use strict";
const { mock, check, norm, setup, loaded, noHScroll, cells, callsOf, chooseLang, shot, setCurrency } = require("./lib");
const { rich } = require("./fuller");
const { framed, asTable } = require("./year");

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
    check("brands: headline: top brand, brands sold, on hand", norm(await page.textContent("#br-top")) === "Top brandZz Other150 000 000 so'm71% of sales" && norm(await page.textContent("#br-count")) === "Brands sold3brands on hand today: 4"
      && norm(await page.textContent("#br-stock")) === "On hand today21 piecesretail value 696 000 000 so'mand 2 on the way" && !(await page.$("#brand-period")), norm(await page.textContent("#br-stock")) + " / " + norm(await page.textContent("#br-top")) + " / " + norm(await page.textContent("#br-count")));
    const rows = await cells(page, "#br-table tbody tr");
    check("brands: every brand with sales, share, last year, units, discount and stock", rows.length === 4 && rows[0].join("|") === "Zz Other|150 000 000|71.4%|—|—|3|50 000 000|2.0%|4|96 000 000"
      && rows[1].slice(0, 5).join("|") === "Zz Brand|40 000 000|19.1%|190 000 000|−78.9%" && rows[3].slice(0, 3).join("|") === "Zz Sleeping House|0|0.0%", rows[0].join("|") + " // " + rows[1].join("|") + " // " + rows[3].join("|"));
    check("brands: the total line", (await cells(page, "#br-total"))[0].join("|") === "All brands|210 000 000|100.0%|190 000 000|+10.5%|5|42 000 000|—|21|696 000 000", (await cells(page, "#br-total"))[0].join("|"));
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
      && (await cells(page, "#arr-table tbody tr")).map((r) => r.join("|")).join(" / ") === "Zz Brand|12|120 000|2|17%|10 / Zz Other|6|48 000|2|33%|4" && (await cells(page, "#arr-total"))[0].join("|") === "All brands|18|168 000|4|22%|14",
      (await cells(page, "#arr-table tbody tr")).map((r) => r.join("|")).join(" / "));
    check("on hand by year of arrival, with the unknown ones named", (await cells(page, "#onhand-table tbody tr")).map((r) => r.join("|")).join(" / ") === "2031|14 / 2030|4 / Arrival date not known|3");
    check("brands 1024: no sideways scroll", await noHScroll(page));
    await shot(page, "p06-brands", true);
    // a month with no arrivals says so
    await page.click("#month-prev");
    await page.waitForFunction(() => S.brandDoc && S.brandDoc.doc && S.brandDoc.key === "m2031-09");
    check("arrivals: a month with none says so", /Nothing arrived in this period/.test(await page.textContent("#arr-table-frame")) && /No sales in this period/.test(await page.textContent("#screen-brands")));
    await page.click("#month-next");
    await page.waitForFunction(() => S.brandDoc && S.brandDoc.doc && S.brandDoc.key === "m2031-10");
    // the year
    await page.click('#brand-mode button[data-mode="year"]');
    await page.waitForFunction(() => S.brandMode === "year" && S.brandDoc && S.brandDoc.doc && S.brandDoc.key === "y2031");
    check("brands: the year, with the year picker", (await page.textContent("#screen-brands .title")).trim() === "Brands, 2031" && !!(await page.$("#year-select")) && !(await page.$("#month-select")) && callsOf("brands").pop().year === 2031 && (await pressed()) === "Month:false|Year:true");
    check("brands: a year still running says last year is the same months", norm(await page.textContent("#brand-period")) === "January to October 2031, last year the same whole months", await page.textContent("#brand-period").catch(() => "none"));
    await page.click("#year-prev");
    await page.waitForFunction(() => S.brandDoc && S.brandDoc.doc && S.brandDoc.key === "y2030");
    check("brands: a whole year carries no such note", !(await page.$("#brand-period")));
    { const sh = await cells(page, "#br-table tbody tr, #br-total"); check("brands: nothing sold at all: no share can be worked out, a dash", sh.length > 1 && sh.every((r) => r[2] === "—"), JSON.stringify(sh.map((r) => r.slice(0, 3)))); }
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

  await run("brands: a brand sold last year and not now, in the chart", async () => {
    const none = (d) => { const b = d.brands.find((x) => x.brand === "Zz Brand"); Object.assign(b, { net: 0, share: 0, units: 0, asp: null, discount_pct: null }); return d; };
    const { ctx, page, errors } = await setup(browser, { width: 1280, height: 800 }, { hash: "#/brands", patch: { brands: none } });
    await page.waitForSelector("#br-table"); await page.hover('#br-chart .bar[data-key="Zz Brand"]'); const tip = norm(await page.textContent("#br-chart .chart-tip"));
    check("brands: its tooltip has a share of nothing, as the table has", /^Zz Brand/.test(tip) && /Share0\.0%$/.test(tip) && errors.length === 0, tip + errors.join());
    await ctx.close();
  });

  // Nothing sold is a zero, sold last year or not is a figure or a dash; the chart says what it leaves out (P20).
  await run("brands: what sold, what did not, and what the chart leaves out", async () => {
    const own = mock.handle; rich(mock, { neg: true });
    try {
      const { ctx, page, errors } = await setup(browser, { width: 1280, height: 800 }, { hash: "#/brands", keepMock: true });
      await page.waitForSelector("#br-table");
      const rows = await cells(page, "#br-table tbody tr"), by = (n) => rows.find((r) => r[0] === n);
      check("brands: a brand not sold last year has a dash there, and no change", by("Zz Brisa")[3] === "—" && by("Zz Brisa")[4] === "—", by("Zz Brisa").join("|"));
      check("brands: a brand that sold nothing is a zero, with a share of nothing", by("Zz Ardent").slice(1, 8).join("|") === "0|0.0%|65 500 000|−100.0%|0|—|—" && by("Zz Ilva").slice(1, 8).join("|") === "0|0.0%|—|—|0|—|—", by("Zz Ardent").join("|") + " // " + by("Zz Ilva").join("|"));
      const total = (await cells(page, "#br-total"))[0];
      check("brands: the average item of all brands is their sales by their pieces", total[6] === String(Math.round(999400000 / 37)).replace(/\B(?=(\d{3})+$)/g, " ") && total[7] === "—", total.join("|"));
      const chart = () => page.evaluate(() => ({ rows: [...document.querySelectorAll("#br-chart .ly-row")].map((n) => [n.dataset.key, n.querySelector(".ly-name").textContent, n.querySelector(".ly-vals").children[1].textContent, !!n.querySelector(".ly-bar.second"), n.querySelector(".ly-name").scrollWidth <= n.querySelector(".ly-name").clientWidth + 1]), note: document.querySelector("#br-chart-frame > .note").textContent }));
      const wide = await chart();
      check("brands: the chart writes every name in full, a dash and no bar where last year has nothing", wide.rows.length === 14 && wide.rows.every((r) => r[0] === r[1] && r[4]) && wide.rows.find((r) => r[0] === "Zz Brisa").slice(2, 4).join() === "—,false" && wide.rows[0].slice(2, 4).join() === "198,true", JSON.stringify(wide.rows.slice(0, 7)));
      check("brands: the note counts every brand of the table", wide.note === "Showing 14 of 17 brands. Every brand is in the table below.", wide.note);
      check("brands: a brand with more returned than sold goes under the zero line", await page.evaluate(() => { const b = document.querySelector('#br-chart .ly-row[data-key="Zz Castellane"]'), z = document.querySelector('#br-chart .ly-row[data-key="Zz Aurelia Milano"] .main'); return !!b && b.querySelector(".main").getBoundingClientRect().right <= z.getBoundingClientRect().left + 1; }));
      check("brands: sold and on hand are two counts, not one of the other", norm(await page.textContent("#br-count")) === "Brands sold13brands on hand today: 17", norm(await page.textContent("#br-count")));
      await page.setViewportSize({ width: 390, height: 844 }); await page.waitForTimeout(150);
      const phone = await chart();
      check("brands on a phone: the first six and the same sentence", phone.rows.length === 6 && phone.note === "Showing 6 of 17 brands. Every brand is in the table below.", phone.rows.length + " " + phone.note);
      check("brands sold: no script errors", errors.length === 0, errors.join(" | "));
      await ctx.close();
    } finally { mock.handle = own; }
  });

  await run("brands: what is compared", async () => {
    const { ctx, page } = await setup(browser, { width: 1280, height: 800 }, { hash: "#/brands" });
    await page.waitForSelector("#br-table");
    const meta = async () => norm(await page.textContent("#screen-brands .meta"));
    check("brands: the running month says that last year is the whole month", (await meta()) === "so far, 1 to 17 Oct, last year the whole month · in so'm", await meta());
    await page.click('#brand-mode [data-mode="year"]'); await page.waitForSelector("#brand-period");
    check("brands: the running year names its months, and no full stop stands before the dot", (await meta()) === "January to October 2031, last year the same whole months · in so'm", await meta());
    await chooseLang(page, "ru");
    check("brands: in Russian, months in small letters", (await meta()) === "январь – октябрь 2031, за прошлый год взяты те же месяцы целиком · в сумах", await meta());
    await page.click('#brand-mode [data-mode="month"]'); await page.waitForFunction(() => S.brandDoc && S.brandDoc.doc && S.brandDoc.key[0] === "m");
    check("brands: the title and the head of the arrivals too", norm(await page.textContent("#screen-brands .title")) === "Бренды, октябрь 2031" && /за октябрь 2031, шт/.test(await page.textContent("#arr-table thead")) && !/same days|те же дни/i.test(await page.textContent("#screen-brands")), norm(await page.textContent("#screen-brands .title")));
    await page.click("#month-prev"); await page.waitForFunction(() => S.brandDoc && S.brandDoc.doc && S.brandDoc.key === "m2031-09");
    check("brands: a month that is over is the whole month", (await meta()) === "весь месяц · в сумах", await meta());
    await ctx.close();
    // 1 January, nothing sold yet: the service then sends the whole of last year
    const jan = (d) => { d.through = "2032-12-01"; d.brands.forEach((b, i) => { b.net = 0; b.share = null; b.units = 0; b.ly_net = i ? 0 : 500000000; }); d.total.net = 0; d.total.units = 0; d.total.ly_net = 500000000; return d; };
    const o = await setup(browser, { width: 1280, height: 800 }, { hash: "#/brands/2032", now: "2032-01-02T08:00:00Z", patch: { brands: jan, span: (s) => Object.assign(s, { last: "2031-12-01" }) } });
    await o.page.waitForSelector("#br-table");
    const t = norm(await o.page.textContent("#screen-brands"));
    check("January: no sale yet is said, and is not a fall of 100%", /no sales yet in 2032, last year whole/.test(t) && !/−100/.test(t) && !/December 2032/.test(norm(await o.page.textContent("#screen-brands .meta"))), norm(await o.page.textContent("#screen-brands .meta")) + " / " + (await cells(o.page, "#br-total"))[0].join("|"));
    await o.ctx.close();
  });

  await run("brands: the arrivals", async () => {
    const own = mock.handle; rich(mock);
    try {
      const { ctx, page } = await setup(browser, { width: 1280, height: 800 }, { hash: "#/brands", keepMock: true });
      await page.waitForSelector("#arr-table");
      const total = (await cells(page, "#arr-total"))[0], rows = await cells(page, "#arr-table tbody tr"), n = (s) => Number(s.replace(/ /g, "")), sum = (i) => rows.reduce((a, r) => a + n(r[i]), 0);
      check("arrivals: the total line adds up its rows, with the share sold", [1, 2, 3, 5].every((i) => n(total[i]) === sum(i)) && total[4] === Math.round(sum(3) / sum(1) * 100) + "%", total.join("|"));
      check("arrivals: the running month and year are outlines, the months to come are not there", await page.evaluate(() => { const g = (c, k) => document.querySelector("#" + c + ' g.bar[data-key="' + k + '"]'); return g("arr-chart-months", "2031-10").classList.contains("open") && !g("arr-chart-months", "2031-09").classList.contains("open") && g("arr-chart", "2031").classList.contains("open") && !g("arr-chart", "2030").classList.contains("open") && !g("arr-chart-months", "2031-11").querySelector(".main"); }));
      const year = await cells(page, "#arr-chart-values tbody tr"), m = await cells(page, "#arr-chart-months-values tbody tr");
      check("arrivals: the values under a chart hold all it shows, with a total", (await cells(page, "#arr-chart-values thead tr"))[0].join("|") === "Year|Arrived|Sold from them, units|Still on hand from them|Arrived, retail value, USD" && year[0].join("|") === "2022|120|112|8|1 080 000" && (await cells(page, "#arr-chart-values tfoot tr"))[0].join("|") === "Total|863|534|329|7 767 000"
        && m.length === 12 && m[10].join("|") === "Nov 2031|—|—|—|—", year[0].join("|") + " / " + (await cells(page, "#arr-chart-values tfoot tr")).join("|") + " / " + (m[10] || []).join("|"));
      await ctx.close();
    } finally { mock.handle = own; }
  });

  await run("brands: frames, order, table and blocks", async () => {
    const own = mock.handle; rich(mock, { scale: 12.3 });          // sums of eleven figures, twelve in the stock
    try {
      const { ctx, page, errors } = await setup(browser, { width: 1280, height: 800 }, { hash: "#/brands/2031", keepMock: true });
      await page.waitForSelector("#onhand-table");
      check("brands: the order: cards, the chart, the brands, two charts of arrivals, arrivals by brand beside what is on hand", (await page.$$eval("#screen-brands .heads, #screen-brands .frame", (ns) => ns.map((n) => n.id || n.className))).join() === "heads,br-chart-frame,br-table-frame,arr-chart-months-frame,arr-chart-frame,arr-table-frame,onhand-frame"
        && await page.evaluate(() => { const y = (id) => Math.round(document.querySelector(id).getBoundingClientRect().top); return y("#arr-chart-months-frame") === y("#arr-chart-frame") && y("#arr-table-frame") === y("#onhand-frame"); }));
      for (const lang of ["en", "ru"]) {
        await page.evaluate((l) => setLang(l), lang);
        for (const w of [1850, 1440, 1280, 1180, 1112, 1024, 834, 768, 600, 390, 360]) {
          await page.setViewportSize({ width: w, height: 800 }); await page.waitForTimeout(60);
          const bad = await framed(page, "#screen-brands"), tbl = await asTable(page, "#br-table"), arr = await asTable(page, "#arr-table");
          check("brands " + lang + " " + w + ": every block in a frame, nothing past it; the brands " + (w >= 1024 ? "a table" : "blocks") + ", the arrivals " + (w >= 768 ? "a table" : "blocks"), !bad && tbl === (w >= 1024) && arr === (w >= 768), bad || tbl + " " + arr);
        }
      }
      check("brands 360: every figure of a brand stands in its block with its name", await page.evaluate(() => [["#br-table", 9], ["#arr-table", 5]].every(([id, n]) => [...document.querySelectorAll(id + " tbody tr, " + id + " tfoot tr")].every((r) => { const c = [...r.querySelectorAll("td")]; return c.length === n && c.every((x) => x.getClientRects().length && x.dataset.label); }))));
      check("brands frames: no script errors", errors.length === 0, errors.join(" | "));
      await ctx.close();
    } finally { mock.handle = own; }
  });
  await run("brands: dollars that do not add up say so", async () => {
    const o = await setup(browser, { width: 1280, height: 900 }, { hash: "#/brands", patch: { brands: (d) => { d.brands.slice(0, 2).forEach((b) => { b.net = 6006000; }); d.brands.slice(2).forEach((b) => { b.net = 0; }); d.total.net = 12012000; return d; } }, wait: (p) => p.waitForSelector("#br-table") });
    check("brands: in so'm nothing is said about rounding", !(await o.page.$(".rounded")));
    await setCurrency(o.page, "usd");
    check("brands: 501 and 501 beside 1 001: the line says that sums are rounded", (await cells(o.page, "#br-total"))[0][1] === "1 001" && norm(await o.page.$eval("#br-table-frame .rounded", (n) => n.textContent).catch(() => "")) === "Rounded, so sums can differ by 1.", (await cells(o.page, "#br-total"))[0].join("|"));
    await o.ctx.close();
  });
};

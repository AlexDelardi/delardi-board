// The checks of the charts (charts.js): what is drawn for which figure, the one control, the widths. Run through qa/test.js: node qa/test.js charts
"use strict";
const { chromium } = require("playwright");
const { mock, check, norm, setup, loaded, noHScroll, chooseLang, setCurrency } = require("./lib"), { rich } = require("./fuller");

// Six invented months: sold, less given back than sold, more given back than sold, nothing, the running one, one to come.
const ROWS = [["2031-06", 400e6, 300e6], ["2031-07", 250e6, 0], ["2031-08", -120e6, 180e6], ["2031-09", 0, 90e6], ["2031-10", 310e6, 260e6], ["2031-11", null, 200e6]];
const put = (page, how) => page.evaluate(({ rows, how }) => {
  const main = document.querySelector("main"); main.textContent = "";
  const common = { id: "zz", title: "Zz sales", money: true, main: "This year", second: "Last year" };
  const r = rows.map(([k, v, v2]) => ({ key: k, label: monthName(k, true).split(" ")[0], name: monthName(k), v, v2, open: monthState(k) === "running" }));
  const made = { bars: () => barChart({ ...common, open: "October so far", rows: r, values: true, ...how.more }),
    plan: () => barChart({ ...common, second: null, plan: "Plan", rows: r.map((x) => ({ ...x, plan: x.v2 })), ...how.more }),
    line: () => lineChart({ id: "zz", title: "Zz sum", money: true, rows: r, series: [{ kind: "main", name: "This year", values: r.map((x) => x.v) }, { kind: "second", name: "Last year", values: r.map((x) => x.v2) }], ...how.more }),
    lying: () => lyingChart({ ...common, rows: r.map((x) => ({ key: x.key, name: "Zz House " + x.key, v: x.v || 0, v2: x.v2 })), left: (n, all) => "Showing " + n + " of " + all, ...how.more }) }[how.kind]();
  main.append(made); chartsDraw();
}, { rows: ROWS, how });
const rect = (page, key, cls) => page.evaluate(([k, c]) => { const n = document.querySelector('#zz .bar[data-key="' + k + '"] ' + c); if (!n) return null; const r = n.getBoundingClientRect(); return { t: Math.round(r.top), b: Math.round(r.bottom), h: Math.round(r.height), l: Math.round(r.left), r: Math.round(r.right), w: r.width }; }, [key, cls]);
const zeroAt = (page) => page.evaluate(() => Math.round(document.querySelector("#zz .axis.zero line").getBoundingClientRect().top));
const tip = async (page, id) => ((await page.isVisible("#" + id + " .chart-tip")) ? norm(await page.textContent("#" + id + " .chart-tip")) : null);

module.exports = async (run, browser) => {
  await run("charts: what is drawn", async () => {
    const { ctx, page, errors } = await setup(browser, { width: 1024, height: 768 });
    const steps = (values, whole) => page.evaluate(([v, w]) => axisSteps(v, w).ticks.join(), [values, whole]);
    check("axis: round steps with zero among them, at most five", (await steps([1300, 540])) === "0,500,1000" && (await steps([38, 20])) === "0,10,20,30" && (await steps([-120, 400])) === "0,200,400" && (await steps([-300, 90])) === "-300,-200,-100,0"
      && (await steps([0.6])) === "0,0.2,0.4,0.6000000000000001", [await steps([1300, 540]), await steps([38, 20]), await steps([-120, 400]), await steps([-300, 90]), await steps([0.6])].join(" / "));
    check("axis: counted things have no half steps, and nothing at all still has an axis", (await steps([2], true)) === "0,1,2" && (await steps([1], true)) === "0,1" && (await steps([0], true)).startsWith("0"), [await steps([2], true), await steps([1], true), await steps([0], true)].join(" / "));
    await put(page, { kind: "bars" });
    const z = await zeroAt(page), up = await rect(page, "2031-06", ".main"), under = await rect(page, "2031-08", ".main"), nil = await rect(page, "2031-09", ".main");
    check("bars: what was sold stands on the zero line, what was given back hangs under it", Math.abs(up.b - z) <= 1 && up.h > 60 && Math.abs(under.t - z) <= 1 && under.h > 15, JSON.stringify([z, up, under]));
    check("bars: both to the same scale", Math.abs(up.h / under.h - 400 / 120) < 0.2, up.h + " / " + under.h);
    check("bars: a month without sales is a thin mark on the line, a month to come is not there", nil.h === 2 && Math.abs(nil.b - z) <= 1 && (await rect(page, "2031-11", ".main")) === null && (await rect(page, "2031-11", ".second")).h > 20, JSON.stringify(nil));
    check("bars: last year stands at the left of this year, in sky; this year in navy", (await rect(page, "2031-06", ".second")).r <= up.l && (await page.evaluate(() => ["main", "second"].map((c) => getComputedStyle(document.querySelector('#zz .bar[data-key="2031-06"] .' + c)).fill).join("|"))) === "rgb(8, 41, 102)|rgb(143, 168, 204)");
    check("bars: the running month is an outline, no other", (await page.$$eval("#zz .main.open", (ns) => ns.map((n) => n.closest(".bar").dataset.key + getComputedStyle(n).fill + getComputedStyle(n).stroke).join())) === "2031-10rgb(255, 255, 255)rgb(8, 41, 102)");
    check("bars: the frame says the unit once, the axis has short figures", norm(await page.textContent("#zz-frame .h2")) === "Zz sales · million so'm" && (await page.$$eval("#zz .axis text", (ns) => ns.map((n) => n.textContent).sort().join())) === "0,200,400");
    check("bars: the values as a table under the chart, a dash for what is not there", (await page.$$eval("#zz-values tbody tr", (rs) => rs.map((r) => [...r.children].map((c) => c.textContent.replace(/\s/g, " ")).join("|")).join(" / "))).startsWith("June 2031|400 000 000|300 000 000 / July 2031|250 000 000|0 / August 2031|−120 000 000|180 000 000 / September 2031|0|90 000 000 / ")
      && (await page.$$eval("#zz-values tbody tr:last-child td", (cs) => cs.map((c) => c.textContent.replace(/\s/g, " ")).join("|"))) === "—|200 000 000");
    await put(page, { kind: "plan" });
    const plan = await rect(page, "2031-06", ".plan"), over = await rect(page, "2031-06", ".main");
    check("plan: a light, wider column behind the bar", plan.l < over.l && plan.r > over.r && plan.h < over.h && await page.evaluate(() => { const p = document.querySelector("#zz .plan"); return getComputedStyle(p).fill === "rgb(211, 220, 233)" && !!(p.compareDocumentPosition(p.closest(".bar").querySelector(".main")) & Node.DOCUMENT_POSITION_FOLLOWING); }));
    await put(page, { kind: "line" });
    check("lines: a line ends where its figures end, its last point marked, and goes under zero when it must", await page.evaluate(() => { const z = document.querySelector("#zz .axis.zero line").getBoundingClientRect().top, d = [...document.querySelectorAll("#zz .dot.main")];
      return d.length === 5 && d[2].getBoundingClientRect().top > z && document.querySelectorAll("#zz .dot.second").length === 6 && getComputedStyle(d[4]).visibility === "visible" && getComputedStyle(d[3]).visibility === "hidden"; }));
    await put(page, { kind: "lying" });
    check("lying pairs: one scale for all, less than nothing to the left of the shared zero, both values written out", await page.evaluate(() => { const b = (k, c) => document.querySelector('#zz [data-key="' + k + '"] .ly-bar.' + c).getBoundingClientRect();
      return Math.abs(b("2031-06", "main").width / b("2031-06", "second").width - 4 / 3) < 0.05 && Math.abs(b("2031-08", "main").right - b("2031-06", "main").left) < 1.5 && Math.abs(b("2031-08", "second").width / b("2031-06", "second").width - 0.6) < 0.05
        && document.querySelector('#zz [data-key="2031-08"] .ly-vals').textContent === "−120180"; }));
    check("charts: no script errors", errors.length === 0, errors.join(" | "));
    await ctx.close();
  });

  await run("charts: one control", async () => {
    const { ctx, page, errors } = await setup(browser, { width: 1024, height: 768 }, { hash: "#/year" });
    await page.waitForSelector("#yr-chart-net svg");
    check("control: each chart is one stop of the Tab key, not one for each mark", await page.evaluate(() => [...document.querySelectorAll(".chart")].every((c) => c.querySelectorAll('[tabindex="0"]').length === 1) && document.querySelectorAll(".chart").length === 4));
    const said = async () => norm(await page.getAttribute("#yr-chart-net", "aria-valuetext"));
    check("control: it has a role, a name, a place among so many and the words of the mark", (await page.getAttribute("#yr-chart-net", "role")) === "slider" && (await page.getAttribute("#yr-chart-net", "aria-valuemax")) === "12" && (await said()) === "December 2031: This year —, Last year 0 so'm", await said());
    await page.focus("#yr-chart-net");
    await page.keyboard.press("ArrowLeft"); await page.keyboard.press("ArrowLeft");
    check("control: the arrow keys go from mark to mark and are read out", (await said()) === "October 2031: This year 210 000 000 so'm, Last year 190 000 000 so'm, Plan 200 000 000 so'm" && /^October 2031/.test(await tip(page, "yr-chart-net")) && (await page.getAttribute("#yr-chart-net", "aria-valuenow")) === "10", await said());
    await page.keyboard.press("Home"); await page.keyboard.press("ArrowLeft");
    check("control: Home is the first and the way ends there", /^January 2031/.test(await said()));
    await page.keyboard.press("Escape");
    check("control: Escape puts the values away, the next arrow brings them back", (await tip(page, "yr-chart-net")) === null && (await page.keyboard.press("ArrowRight"), /^February 2031/.test(await tip(page, "yr-chart-net"))));
    await page.evaluate(() => renderAll());
    check("control: drawn again, the focus and the picked mark are where they were", (await page.evaluate(() => document.activeElement.id)) === "yr-chart-net" && /^February 2031/.test(await tip(page, "yr-chart-net")), await tip(page, "yr-chart-net"));
    await page.keyboard.press("Tab");
    check("control: Tab goes on, and the values go with it", (await page.evaluate(() => document.activeElement.id)) === "yr-chart-cum" && (await tip(page, "yr-chart-net")) === null && /^October 2031/.test(await tip(page, "yr-chart-cum")), await tip(page, "yr-chart-cum"));
    await page.evaluate(() => document.activeElement.blur());
    // the mouse, anywhere in the mark's column
    const b = await page.$eval("#yr-chart-tickets", (n) => { n.scrollIntoView({ block: "center" }); const r = n.getBoundingClientRect(), g = n.querySelector('[data-key="2031-06"] .hit').getBoundingClientRect(); return { x: g.left + 3, y: r.top + 20, out: r.left - 12 }; });
    await page.mouse.move(b.x, b.y);
    check("control: the mouse shows the nearest mark, not only one it stands on", /^June 2031This year1Last year—/.test(await tip(page, "yr-chart-tickets")), await tip(page, "yr-chart-tickets"));
    check("control: the values stay inside the chart", await page.evaluate(() => { const t = document.querySelector("#yr-chart-tickets .chart-tip").getBoundingClientRect(), p = document.querySelector("#yr-chart-tickets").getBoundingClientRect(); return t.left >= p.left - 1 && t.right <= p.right + 1 && t.top >= p.top - 1 && t.bottom <= p.bottom + 1; }));
    await page.mouse.move(b.out, b.y);
    check("control: and puts them away as it leaves", (await tip(page, "yr-chart-tickets")) === null);
    // the values as a table
    check("values: a table under the charts whose figures are in no table of the page, closed", (await page.$$eval(".chart details.fold", (ds) => ds.map((d) => d.id + ":" + d.open).join())) === "yr-chart-cum-values:false,yr-chart-tickets-values:false,yr-chart-atv-values:false");
    await page.click("#yr-chart-cum-values summary");
    check("values: opened, it has every month and every line", (await page.$$eval("#yr-chart-cum-values tbody tr", (rs) => rs.map((r) => [...r.children].map((c) => c.textContent.replace(/\s/g, " ")).join("|"))))[9] === "Oct 2031|230 000 000|190 000 000" && (await page.$$("#yr-chart-cum-values tbody tr")).length === 12,
      (await page.$$eval("#yr-chart-cum-values tbody tr", (rs) => rs.map((r) => [...r.children].map((c) => c.textContent).join("|"))))[9]);
    await page.waitForFunction(() => foldsOpen.has("yr-chart-cum-values"));      // the browser tells the page a moment after the press (toggle)
    await page.evaluate(() => renderAll());
    check("values: it stays open when the page is drawn again", await page.$eval("#yr-chart-cum-values", (d) => d.open));
    await page.evaluate(() => window.dispatchEvent(new Event("beforeprint")));
    const open = await page.$$eval(".chart details.fold", (ds) => ds.every((d) => d.open));
    const paper = await page.$eval("#yr-chart-net svg", (n) => Math.round(n.getBoundingClientRect().width));
    await page.evaluate(() => window.dispatchEvent(new Event("afterprint")));
    check("paper: a chart is drawn for the width of a sheet, afterwards as before", paper === 680 && (await page.$eval("#yr-chart-net svg", (n) => n.getBoundingClientRect().width === n.parentElement.clientWidth)), String(paper));
    check("values: on paper they are all open, afterwards as before", open && (await page.$$eval(".chart details.fold", (ds) => ds.map((d) => d.open).join())) === "true,false,false");
    check("control: no script errors", errors.length === 0, errors.join(" | "));
    await ctx.close();
  });

  await run("charts: a finger", async () => {
    const own = await chromium.launch(), touch = { newContext: (o) => own.newContext({ ...o, hasTouch: true, isMobile: true }) };
    const { ctx, page, errors } = await setup(touch, { width: 390, height: 844 }, { hash: "#/year" });
    await page.waitForSelector("#yr-chart-net svg");
    const at = (key, id) => page.$eval("#" + (id || "yr-chart-net"), (n, k) => { n.scrollIntoView({ block: "center" }); const g = n.querySelector('[data-key="' + k + '"] .hit').getBoundingClientRect(); return { x: g.left + g.width / 2, y: g.top + 30 }; }, key);
    let p = await at("2031-06");
    await page.touchscreen.tap(p.x, p.y); await page.waitForTimeout(60);
    check("finger: a tap shows the nearest mark, though its column is narrower than a finger", /^June 2031/.test(await tip(page, "yr-chart-net")), await tip(page, "yr-chart-net"));
    p = await at("2031-10");
    await page.touchscreen.tap(p.x, p.y); await page.waitForTimeout(60);
    check("finger: another tap, another mark", /^October 2031/.test(await tip(page, "yr-chart-net")));
    const cdp = await ctx.newCDPSession(page), to = await at("2031-03");
    await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x: p.x, y: to.y }] });
    for (let i = 1; i <= 6; i++) await cdp.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{ x: p.x + (to.x - p.x) * i / 6, y: to.y }] });
    await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
    await page.waitForTimeout(60);
    check("finger: moved across the chart it goes from mark to mark", /^March 2031/.test(await tip(page, "yr-chart-net")), await tip(page, "yr-chart-net"));
    const t = await page.$eval("#yr-net", (n) => { n.scrollIntoView({ block: "center" }); const r = n.getBoundingClientRect(); return { x: r.left + 20, y: r.top + 10 }; });
    await page.touchscreen.tap(t.x, t.y); await page.waitForTimeout(60);
    check("finger: a tap beside the chart puts the values away", (await tip(page, "yr-chart-net")) === null);
    check("finger: no script errors", errors.length === 0, errors.join(" | "));
    await ctx.close(); await own.close();
  });

  await run("charts: the widths", async () => {
    const { ctx, page, errors } = await setup(browser, { width: 1280, height: 800 }, { hash: "#/month" });
    await page.waitForSelector("#trend-chart svg");
    const drawn = () => page.$eval("#trend-chart", (n) => { const s = n.querySelector("svg"); return { svg: Math.round(s.getBoundingClientRect().width), own: n.clientWidth, box: Number(s.getAttribute("viewBox").split(" ")[2]), h: n.clientHeight, bars: n.querySelectorAll(".bar").length, font: getComputedStyle(n.querySelector("text")).fontSize, labels: [...n.querySelectorAll("text.tick")].map((t) => t.textContent) }; });
    const wide = await drawn();
    check("widths: drawn at the frame's own width, text at 11 px, every month named", wide.svg === wide.own && wide.box === wide.own && wide.own > 1100 && wide.font === "11px" && wide.labels.length === 13, JSON.stringify(wide));
    await page.setViewportSize({ width: 768, height: 1024 }); await page.waitForTimeout(120);
    const mid = await drawn();
    check("widths: the window turned, it is drawn again at the new width", mid.own < 740 && mid.box === mid.own && mid.svg === mid.own && mid.font === "11px" && (await noHScroll(page)), JSON.stringify(mid));
    await page.setViewportSize({ width: 390, height: 844 }); await page.waitForTimeout(120);
    const small = await drawn();
    check("widths: a phone: 200 px high, twelve months, every other one named and the last one always, and it says one is left out", small.h === 200 && small.box === small.own && small.bars === 12 && small.labels.length === 6 && small.labels[5] === "Oct"
      && (await page.textContent("#trend-chart-frame .chart-plot + .note")) === "Showing the last 12 of 13 months. Every month is in the table below." && norm(await page.textContent("#trend-chart-frame .phead .note")) === "Nov 2030 – Oct 2031", JSON.stringify(small));
    check("widths: with all of them there is no such line", (await page.setViewportSize({ width: 1024, height: 768 }), await page.waitForTimeout(120), !(await page.isVisible("#trend-chart-frame .chart-plot + .note"))));
    // the last month of the chart is not always the running one
    await page.click("#month-prev"); await page.waitForFunction(() => S.month === "2031-09" && S.doc && !S.busy);
    check("running: told by the calendar, not by its place: September is over and drawn full", (await page.$$("#trend-chart .open")).length === 0 && !/so far/.test(await page.textContent("#trend-chart-frame")));
    await setCurrency(page, "usd"); await chooseLang(page, "ru");
    check("unit: follows the currency and the language", norm(await page.textContent("#trend-chart-frame .h2")) === "Чистые продажи по месяцам · тыс. $", await page.textContent("#trend-chart-frame .h2"));
    await page.setViewportSize({ width: 390, height: 844 }); await page.waitForTimeout(120);
    await put(page, { kind: "lying", more: { mostPhone: 4 } });
    check("left out: a phone has the first few by name and says how many there are", (await page.$$("#zz .bar")).length === 4 && (await page.textContent("#zz-frame .chart-plot + .note")) === "Showing 4 of 6" && (await noHScroll(page)));
    check("widths: no script errors", errors.length === 0, errors.join(" | "));
    await ctx.close();
  });

  // "Show the values": long sums at every width, in both languages; the table folds before it has to scroll (P2-5)
  await run("values: long sums at every width", async () => {
    const own = mock.handle;
    for (const scale of [1, 10, 90]) {
      mock.handle = own; rich(mock, { scale });
      const { ctx, page } = await setup(browser, { width: 360, height: 900 }, { keepMock: true, hash: "#/year/2031", wait: (p) => p.waitForSelector("#yr-chart-cum svg") }), wide = [];
      for (const lang of ["en", "ru"]) {
        await chooseLang(page, lang);
        for (const [h, sel] of [["#/year/2031", "#yr-chart-cum svg"], ["#/brands/2031", "#arr-chart svg"]]) {
          await page.evaluate((x) => { location.hash = x; }, h); await page.waitForSelector(sel); await page.waitForTimeout(80);
          await page.$$eval(".chart details.fold", (ds) => ds.forEach((d) => { d.open = true; }));
          for (let w = 360; w <= 600; w += 16) {
            await page.setViewportSize({ width: w, height: 900 }); await page.waitForTimeout(25);
            wide.push(...await page.evaluate((at) => { const over = [...document.querySelectorAll("main .frame, main .fold, main .tbl")].filter((n) => n.scrollWidth > n.clientWidth + 1 || n.getBoundingClientRect().right > innerWidth).map((n) => at + " " + (n.id || n.className)); return document.documentElement.scrollWidth > innerWidth ? over.concat(at + " page") : over; }, lang + " " + h + " " + w));
          }
        }
      }
      check("values: nothing scrolls sideways from 360 to 600 px, sums times " + scale, wide.length === 0, wide.length + ": " + wide.slice(0, 4).join("; "));
      await ctx.close();
    }
    mock.handle = own;
  });

  // a line with a single point has nothing to be a line of: its dot is always drawn
  await run("lines: a single point", async () => {
    const { ctx, page } = await setup(browser, { width: 1000, height: 800 }, { hash: "#/year/2031", wait: (p) => p.waitForSelector("#yr-chart-cum svg") });
    const seen = await page.evaluate(() => { const rows = ["Jan", "Feb", "Mar"].map((m, i) => ({ key: "k" + i, label: m, name: m }));
      document.querySelector("#yr-chart-cum-frame").replaceWith(lineChart({ id: "zz-one", title: "Zz", money: true, rows, series: [{ kind: "main", name: "A", values: [1e8, 2e8, 3e8] }, { kind: "second", name: "B", values: [5e7, null, null] }, { kind: "plan", name: "C", values: [null, 9e7, null] }] })); chartsDraw();
      return ["main", "second", "plan"].map((k) => [...document.querySelectorAll("#zz-one circle.dot." + k)].filter((n) => getComputedStyle(n).visibility === "visible").length).join(); });
    check("lines: a series with one point shows its dot, the main one its last", seen === "1,1,1", seen);
    await ctx.close();
  });

  // Safari and Chrome put the print styles on before they say beforeprint: the plot has no height of its own by then
  await run("paper: a chart keeps its height", async () => {
    const { ctx, page } = await setup(browser, { width: 1280, height: 900 }, { hash: "#/year/2031", wait: (p) => p.waitForSelector("#yr-chart-cum svg") });
    const tall = () => page.$$eval("main .chart-plot svg", (ns) => ns.map((n) => n.getAttribute("height")).join());
    const was = await tall();
    await page.emulateMedia({ media: "print" }); await page.evaluate(() => window.dispatchEvent(new Event("beforeprint"))); const paper = await tall();
    await page.evaluate(() => window.dispatchEvent(new Event("afterprint"))); await page.emulateMedia({ media: null }); await page.waitForTimeout(100);
    check("paper: every chart as tall as on the screen, with its bars and lines", paper === was && /^2[26]0,/.test(paper) && (await tall()) === was, was + " / " + paper);
    await ctx.close();
  });
};

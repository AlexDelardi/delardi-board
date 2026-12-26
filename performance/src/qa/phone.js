// The checks of every screen upright on an iPad and on a phone. Run through qa/test.js: node qa/test.js phone
"use strict";
const { check, setup, handedOver, noHScroll, barParts, openMenu, closeMenu, chooseLang, shot } = require("./lib");

module.exports = async (run, browser) => {
  await run("new screens portrait", async () => {
    const { ctx, page, errors } = await setup(browser, { width: 768, height: 1024 }, { hash: "#/year" });
    await page.waitForSelector("#yr-net");
    await chooseLang(page, "ru");
    await page.waitForFunction(() => /С начала года/.test(document.querySelector("#year-period").textContent));
    check("RU 768 year: Russian, no sideways scroll, 44 px targets", /К тем же месяцам прошлого года/.test(await page.textContent("#yr-ly")) && (await noHScroll(page))
      && await page.evaluate(() => [...document.querySelectorAll(".month-picker .btn, #year-select, .kit-tab, #refresh")].every((n) => n.getBoundingClientRect().height >= 44)));
    await shot(page, "p07-year-ru-portrait", true);
    await page.click("#tab-brands"); await page.waitForSelector("#br-table");
    check("RU 768 brands: no sideways scroll", await noHScroll(page));
    await shot(page, "p08-brands-ru-portrait", true);
    await page.click("#tab-inputs"); await page.waitForSelector("#in-plan");
    check("RU 768 inputs, a month ahead: no sideways scroll", /Вводные за ноябрь 2031/.test(await page.textContent("#screen-inputs .title")) && (await noHScroll(page)));
    await page.$eval("header.kit-head [data-part=lock]", (b) => b.click());
    await handedOver(page);
    check("lock: the year, the brands and the inputs are gone from memory", await page.evaluate(() => S.yearDoc === null && S.brandDoc === null && S.inDoc === null && document.querySelector("#app").children.length === 0));
    check("new screens portrait: no script errors", errors.length === 0, errors.join(" | "));
    await ctx.close();
  });

  await run("phone", async () => {
    const { ctx, page, errors } = await setup(browser, { width: 390, height: 844 });
    const vis = (sel) => page.evaluate((q) => { const n = document.querySelector(q); if (!n) return false; const r = n.getBoundingClientRect(); return r.width > 0 && r.height > 0; }, sel);
    const pageFits = () => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1);
    const box = (sel) => page.$eval(sel, (n) => { const r = n.getBoundingClientRect(); return { top: r.top, bottom: r.bottom, left: r.left, right: r.right, h: r.height, w: r.width }; });
    check("phone: a slim header: wordmark, tool name and the menu button; language, lock and currency are behind it",
      (await barParts(page)) === "brand,title,burger" && (await page.getAttribute("header.kit-head .kit-burger", "aria-expanded")) === "false" && !(await vis(".kit-lang")) && !(await vis("[data-cur]")) && !(await vis("#kit-menu"))
      && (await box(".kit-head")).h <= 57, await barParts(page) + " " + JSON.stringify(await box(".kit-head")));
    const tabs = await page.$$eval(".kit-tab", (ts) => ts.map((t) => { const r = t.getBoundingClientRect(); return [Math.round(r.top), Math.round(r.width), Math.round(r.height)]; }));
    check("phone: five tabs on one row, each a 44 px target", tabs.length === 5 && new Set(tabs.map((t) => t[0])).size === 1 && tabs.every((t) => t[1] >= 44 && t[2] >= 44), JSON.stringify(tabs));
    check("phone: the period picker sits right under the title, as wide as the page, outside the pinned header", (await vis(".page-tools #month-select")) && !(await page.$(".top #month-select"))
      && (await box(".month-picker")).top >= (await box(".page-name")).bottom && (await box(".month-picker")).bottom <= 240 && (await box(".month-picker")).left === 16 && (await box(".month-picker")).right === 374, JSON.stringify(await box(".month-picker")));
    check("phone month: the page is no wider than the screen", await pageFits(), String(await page.evaluate(() => document.documentElement.scrollWidth)));
    check("phone: every control in view is a 44 px target", await page.evaluate(() => [...document.querySelectorAll("button, select, .kit-tab")].filter((n) => n.getBoundingClientRect().width > 0)
      .every((n) => n.getBoundingClientRect().height >= 44)), await page.evaluate(() => [...document.querySelectorAll("button, select, .kit-tab")].filter((n) => n.getBoundingClientRect().width > 0 && n.getBoundingClientRect().height < 44).map((n) => n.id || n.className).join()));
    // a wide table is blocks on a phone: nothing scrolls sideways, and every block carries the name of its row and all its figures
    const kpi = await page.$eval("#kpi", (t) => { const rows = [...t.querySelectorAll("tbody tr")], inside = (n) => { const r = n.getBoundingClientRect(); return r.width > 0 && r.left >= 0 && r.right <= innerWidth; };
      const slides = []; for (let n = t; n && n !== document.documentElement; n = n.parentElement) if (n.scrollWidth > n.clientWidth + 1 && getComputedStyle(n).overflowX !== "visible") slides.push(n.className || n.tagName);
      return { rows: rows.length, slides, out: rows.filter((r) => ![...r.children].every(inside)).map((r) => r.textContent) }; });
    check("phone: a wide table is blocks, each with the name of its row and all its figures, and nothing slides sideways", kpi.rows >= 16 && !kpi.slides.length && !kpi.out.length, JSON.stringify(kpi));
    // scrolled down: the tabs stay, the navy bar and the picker go
    await page.evaluate(() => window.scrollTo(0, 900));
    await page.waitForTimeout(100);
    const tb = await box(".kit-tabs");
    check("phone: scrolled down, only the tab row stays pinned", tb.top >= -1 && tb.top <= 1 && (await box(".kit-head")).bottom <= 1 && (await box(".month-picker")).bottom <= 0, JSON.stringify(tb));
    await page.evaluate(() => window.scrollTo(0, 0));
    // the menu
    await openMenu(page);
    check("phone: the menu opens with tools, sections, language, currency and lock", (await page.getAttribute("header.kit-head .kit-burger", "aria-expanded")) === "true" && (await vis("#kit-menu .kit-p-lang")) && (await vis("#kit-menu [data-part=switches] [data-cur=usd]"))
      && (await vis("#kit-menu [data-part=tools]")) && (await vis("#kit-menu [data-part=sections]")) && /Lock/.test(await page.textContent("#kit-menu [data-part=lock]")) && /Demo Director/.test(await page.textContent("#kit-menu [data-part=person]")));
    check("phone: the sections are the tabs, Month marked", (await page.$$eval("#kit-menu [data-part=sections] a", (ns) => ns.map((n) => n.textContent + (n.getAttribute("aria-current") === "page" ? "*" : "")).join())) === "Month*,Year,Brands,Incentive,Inputs");
    await page.click('#kit-menu [data-part=switches] [data-cur="usd"]');
    await page.waitForFunction(() => /\$17\s500/.test(document.querySelector("#hl-net .keynum").textContent));
    check("phone: choosing the currency applies it; the menu stays open, one panel, dollars pressed", (await page.$$("#kit-menu")).length === 1 && (await page.getAttribute("header.kit-head .kit-burger", "aria-expanded")) === "true"
      && (await page.getAttribute('#kit-menu [data-cur="usd"]', "aria-pressed")) === "true");
    await page.keyboard.press("Escape");
    check("phone: Escape closes the menu", !(await vis("#kit-menu")) && (await page.getAttribute("header.kit-head .kit-burger", "aria-expanded")) === "false");
    await openMenu(page);
    await page.waitForFunction(() => Math.round(document.querySelector("#kit-menu .kit-shell-panel").getBoundingClientRect().right) === window.innerWidth);
    check("phone: the menu is a panel from the right edge and the header keeps its height", await page.$eval("#kit-menu .kit-shell-panel", (m) => { const r = m.getBoundingClientRect(); return r.left >= window.innerWidth * 0.1 && r.top === 0 && Math.round(r.bottom) === window.innerHeight; })
      && (await page.$eval(".kit-head", (n) => Math.round(n.getBoundingClientRect().height))) === 56);
    await page.mouse.click(10, 400);
    check("phone: a tap beside the panel closes it", !(await vis("#kit-menu")));
    await openMenu(page); await page.click('#kit-menu [data-cur="uzs"]'); await closeMenu(page);
    // the year: charts drawn for the phone
    await page.click("#tab-year"); await page.waitForSelector("#yr-months");
    const ticks = await page.$$eval("#yr-chart-net text.tick", (ts) => ts.map((t) => t.getBoundingClientRect().height));
    check("phone year: chart labels are drawn at reading size, every other month, the last one always", ticks.length === 6 && Math.min(...ticks) >= 10 && (await page.$$eval("#yr-chart-net text.tick", (ts) => ts.map((t) => t.textContent).join())) === "Feb,Apr,Jun,Aug,Oct,Dec" && (await pageFits()) && !!(await page.$(".page-tools #year-select")), JSON.stringify(ticks.slice(0, 3)));
    check("phone year: the cumulative chart too", Math.min(...(await page.$$eval("#yr-chart-cum text.tick", (ts) => ts.map((t) => t.getBoundingClientRect().height)))) >= 10);
    await shot(page, "p09-year-phone", true);
    await page.click("#tab-brands"); await page.waitForSelector("#br-table");
    check("phone brands: fits, with the period switch and picker under the title", (await pageFits()) && (await vis(".page-tools #brand-mode")) && (await vis(".page-tools #month-select"))
      && Math.min(...(await page.$$eval("#br-chart .ly-name", (ts) => ts.map((t) => t.getBoundingClientRect().height)))) >= 13);
    await chooseLang(page, "ru");
    await page.waitForFunction(() => /Бренды/.test(document.querySelector("#screen-brands .title").textContent));
    const act = await box("#tab-brands");
    check("phone RU: the tab in use is in view, the bar stays slim, the tabs in two rows of 90 px at most", act.left >= 0 && act.right <= 391 && (await box(".kit-head")).h <= 57 && (await pageFits()) && (await box(".kit-tabs")).h <= 90, JSON.stringify([act, await box(".kit-tabs")]));
    await shot(page, "p10-brands-ru-phone", true);
    for (const r of ["incentive", "inputs", "month"]) { await page.evaluate((x) => { location.hash = "#/" + x; }, r); await page.waitForTimeout(300); check("phone RU " + r + ": the page is no wider than the screen", await pageFits()); }
    await shot(page, "p11-month-ru-phone", true);
    // turned on its side or opened on a tablet: the full header comes back
    await page.setViewportSize({ width: 844, height: 390 });
    await page.waitForSelector("header.kit-head [data-part=lock]");
    check("wider than a phone: the full header returns, the picker beside the title", (await barParts(page)) === "brand,rule,title,lock,burger" && Math.abs((await box(".month-picker")).top - (await box(".page-name .title")).top) < 24, await barParts(page));
    check("phone: no script errors", errors.length === 0, errors.join(" | "));
    await ctx.close();
  });
};

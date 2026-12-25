// The checks of what holds everywhere: every way out of a form asks, the last choice wins, one press is one save, the
// border of the day in Tashkent, the currency while something is typed, the rights, the scroll place, paper.
// Run through qa/test.js: node qa/test.js ways
"use strict";
const { mock, check, norm, setup, gates, openMenu, closeMenu, chooseLang, confirmOk, confirmCancel, callsOf, addrOf, setCurrency, asks, loaded } = require("./lib");

const NOW = "2031-10-17T08:00:00Z";
const W = { width: 1280, height: 850 };
module.exports = async (run, browser) => {
  // ---- 5.2, 1: the forms the block "unsaved typing" does not walk
  const FORMS = {
    payout: { hash: "#/incentive", type: async (p) => { await p.locator(".inc-paid").first().fill("999"); }, read: (p) => p.locator(".inc-paid").first().inputValue(), want: "999" },
    manager: { hash: "#/managers", type: async (p) => { await p.waitForSelector(".mgr-card"); await p.locator('[id^="mgr-edit-"]').first().click(); await p.fill("#mgr-f-note", "Zz typed"); }, read: (p) => p.inputValue("#mgr-f-note"), want: "Zz typed" },
    rule: { hash: "#/rules", type: async (p) => { await p.waitForSelector("#ws-form"); await p.selectOption("#ws-kind", "note"); await p.fill("#ws-pattern", "Zz typed"); }, read: (p) => p.inputValue("#ws-pattern"), want: "Zz typed" },
  };
  const OUT = {
    "a tab": (p) => p.click("#tab-year"),
    "a section in the menu": async (p) => { await openMenu(p); await p.click('#kit-menu a[href="#/year"]'); },
    "a tool in the menu": async (p) => { await openMenu(p); await p.locator('#kit-menu [data-kit-key^="tool:"]').first().click(); },
    "the wordmark": (p) => p.click("header.kit-head .kit-brand"),
    Lock: (p) => p.click("header.kit-head .kit-lock"),
    Back: (p) => p.evaluate(() => history.back()),
  };
  for (const [name, f] of Object.entries(FORMS)) await run("ways out: " + name, async () => {
    const { ctx, page, errors } = await setup(browser, W, { hash: "#/month", now: NOW, pass: "boss" });
    await page.evaluate((h) => { location.hash = h; }, f.hash);
    await page.waitForFunction((h) => location.hash.startsWith(h) && !document.querySelector("#mgr-loading, #doc-loading"), f.hash);
    await f.type(page);
    await page.waitForFunction(() => !!(history.state && history.state.kitUnsavedGuard));
    for (const [way, go] of Object.entries(OUT)) {
      await go(page); await page.waitForSelector(".kit-confirm");
      const n = await asks(page); await confirmCancel(page); await page.waitForTimeout(50);
      check(`ways out: ${name}: ${way} asks once, and Stay keeps the text and the place`, n === 1 && (await f.read(page)) === f.want && (await addrOf(page)) === f.hash && !(await gates(page)).length, [n, await f.read(page)].join());
      await page.waitForFunction(() => !!(history.state && history.state.kitUnsavedGuard));
    }
    check(`ways out: ${name}: a reload is held by the browser`, await page.evaluate(() => { const e = new Event("beforeunload", { cancelable: true }); window.dispatchEvent(e); return e.defaultPrevented; }));
    await chooseLang(page, "ru");
    check(`ways out: ${name}: the language changes, the text stays`, (await f.read(page)) === f.want);
    await page.setViewportSize({ width: 390, height: 844 }); await page.waitForTimeout(150);
    check(`ways out: ${name}: turned to a phone's width, the text stays`, (await f.read(page)) === f.want && errors.length === 0, errors.join(" | "));
    await ctx.close();
  });

  // ---- 5.2, 2: two choices, the first answered last
  await run("the last choice wins", async () => {
    const { ctx, page, net } = await setup(browser, W, { hash: "#/managers", now: NOW, pass: "boss", wait: (p) => p.waitForSelector(".mgr-card") });
    net.managers = [600, 20];
    await page.selectOption("#mgr-month-select", "2031-09"); await page.waitForTimeout(40);
    await page.selectOption("#mgr-month-select", "2031-10"); await page.waitForTimeout(800);
    check("the last choice wins: Managers", (await page.evaluate(() => S.mgr.doc.month)) === "2031-10-01" && !!(await page.$("#mgr-card-31")) && !(await page.$("#mgr-card-21")));
    await page.click("#tab-my"); await page.waitForSelector("#my-as");
    net.my = [600, 20];
    await page.evaluate((id) => { mySetAs(id); }, mock.PEOPLE[0].person_id); await page.waitForTimeout(40);
    await page.evaluate((id) => { mySetAs(id); }, mock.PEOPLE[1].person_id); await page.waitForTimeout(800);
    check("the last choice wins: View as", norm(await page.textContent("#my-name")) === "Zz Bee", await page.textContent("#my-name"));
    net.my = [600, 20];
    await page.selectOption("#my-month", "2031-06"); await page.waitForTimeout(40);
    await page.evaluate(() => { mySetMonth("2031-10"); }); await page.waitForTimeout(800);
    check("the last choice wins: the month of My performance", (await page.evaluate(() => S.my.doc.month)) === "2031-10-01" && (await page.inputValue("#my-month")) === "2031-10");
    await page.click("#tab-inputs"); await page.waitForSelector("#in-month-select");
    await page.selectOption("#in-month-select", "2031-08"); await page.waitForSelector("#in-plan");
    await page.evaluate(() => { S.inDoc = null; });
    net.month = [600, 20];
    await page.selectOption("#in-month-select", "2031-07"); await page.waitForTimeout(40);
    await page.selectOption("#in-month-select", "2031-09"); await page.waitForTimeout(800);
    check("the last choice wins: the month of Inputs", (await page.evaluate(() => S.inMonth)) === "2031-09" && /September 2031/.test(await page.textContent("h1")) && !!(await page.$("#in-plan")), await page.textContent("h1"));
    await ctx.close();
  });

  // ---- 5.2, 3
  await run("one press, one save", async () => {
    let o = await setup(browser, W, { hash: "#/inputs", now: NOW });
    await o.page.selectOption("#in-month-select", "2031-10"); await o.page.waitForSelector("#in-visits");
    o.net.save_month = 250; await o.page.fill("#in-visits", "18"); await o.page.dblclick("#in-save"); await o.page.waitForTimeout(500);
    check("one press, one save: Inputs, without a question", callsOf("save_month").length === 1, String(callsOf("save_month").length));
    await o.page.fill("#in-plan", "210 000 000"); await o.page.dblclick("#in-save"); await o.page.waitForSelector(".kit-confirm", { timeout: 4000 }).catch(() => {}); await o.page.waitForTimeout(150);
    check("one press, one save: Inputs, with a question: one question, nothing sent", (await asks(o.page)) === 1 && callsOf("save_month").length === 1);
    await o.ctx.close();
    o = await setup(browser, W, { hash: "#/incentive", now: NOW });
    o.net.save_payout = 250; await o.page.locator(".inc-paid").first().fill("123 000"); await o.page.locator(".inc-save").first().dblclick(); await confirmOk(o.page); await o.page.waitForTimeout(450);
    check("one press, one save: a payout", callsOf("save_payout").length === 1);
    await o.ctx.close();
    o = await setup(browser, W, { hash: "#/rules", now: NOW });
    await o.page.waitForSelector("#ws-form"); o.net.rule_add = 250;
    await o.page.selectOption("#ws-kind", "client"); await o.page.fill("#ws-pattern", "DLD-9102"); await o.page.selectOption("#ws-basis", "trade"); await o.page.dblclick("#ws-add"); await confirmOk(o.page); await o.page.waitForTimeout(500);
    check("one press, one save: Add rule", callsOf("rule_add").length === 1);
    await o.ctx.close();
  });

  // ---- 5.2, 4: 19:00 UTC is midnight in Tashkent
  await run("the border of the day in Tashkent", async () => {
    for (const [now, inp, mgr] of [["2031-12-31T18:59:00Z", "January 2032", "December 2031"], ["2031-12-31T19:01:00Z", "February 2032", "January 2032"]]) {
      const { ctx, page } = await setup(browser, W, { hash: "#/inputs", now, pass: "boss" });
      await page.waitForSelector("#in-month-select");
      const top = await page.$eval("#in-month-select", (n) => n.options[0].textContent);
      check("the border of the day in Tashkent: " + now + ": the list of Inputs goes to the month ahead", norm(top) === inp, top);
      await page.click("#tab-managers"); await page.waitForSelector("#mgr-month-select"); await page.waitForTimeout(80);
      const m = await page.$eval("#mgr-month-select", (n) => n.selectedOptions[0].textContent);
      check("the border of the day in Tashkent: " + now + ": Managers opens on the running month", norm(m) === mgr, m);
      await ctx.close();
    }
  });

  // ---- 5.2, 5 and 6
  await run("the currency: where it is and while something is typed", async () => {
    const { ctx, page } = await setup(browser, { width: 390, height: 844 }, { hash: "#/month", now: NOW, pass: "boss" });
    const n = {};
    for (const h of ["month", "year", "brands", "incentive", "inputs", "managers", "rules", "my"]) {
      await page.evaluate((x) => { location.hash = "#/" + x; }, h); await page.waitForTimeout(120);
      await openMenu(page); n[h] = await page.$$eval("#kit-menu [data-cur]", (x) => x.length); await closeMenu(page);
    }
    check("the currency switch is in the menu of the four tabs where it works, and of no other", ["month", "year", "brands", "incentive"].every((h) => n[h] === 2) && ["inputs", "managers", "rules", "my"].every((h) => n[h] === 0), JSON.stringify(n));
    await ctx.close();
    const o = await setup(browser, W, { hash: "#/incentive", now: NOW });
    await o.page.locator(".inc-paid").first().fill("999 000");
    await setCurrency(o.page, "usd");
    check("the currency changes while a payout is typed: the text stays, and Paid stays in so'm", (await o.page.locator(".inc-paid").first().inputValue()) === "999 000" && /so'm/.test(await o.page.textContent(".inc-pay label"))
      && (await o.page.evaluate(() => localStorage.getItem("perf_currency"))) === "usd" && /\$/.test(await o.page.textContent("#inc-store")));
    await o.ctx.close();
  });

  // ---- 5.2, 7: the stand-in is as strict as the service (qa/api-session.cjs proves the service itself), and a person of the floor asks for nothing else
  await run("the rights", async () => {
    mock.reset();
    const acts = [["month", { month: "2031-10" }], ["span"], ["year", { year: 2031 }], ["brands", { year: 2031 }], ["rules"], ["managers", {}], ["my", { as: mock.PEOPLE[1].person_id }],
      ["save_month", { month: "2031-10", inputs: {} }], ["save_payout", { month: "2031-10", seller: "Zz Ann" }], ["mark_ticket", { month: "2031-10", ticket_id: "10000000-0000-4000-8000-000000000001", mark: {} }],
      ["rule_add", { rule: { kind: "client", pattern: "DLD-9101", basis: "other" } }], ["rule_remove", { list: "basis", id: 1 }], ["save_manager_card", { card: { month: "2031-10", lines: [] } }], ["delete_manager_card", { card_id: 31 }]];
    const token = mock.signIn("ann").token, got = acts.map(([a, b]) => mock.handle(Object.assign({ action: a, token }, b))[0]);
    check("the rights: a person of the floor is refused everything but the own figures", got.every((s) => s === 403), got.join());
    const { ctx, page } = await setup(browser, W, { pass: "ann", now: NOW, wait: (p) => p.waitForSelector("#my-screen #my-name") });
    const seen = [];
    for (const h of ["month", "year", "brands", "incentive", "inputs", "managers", "rules", "my"]) { await page.evaluate((x) => { location.hash = "#/" + x; }, h); await page.waitForTimeout(60); seen.push(await page.evaluate(() => document.querySelector("main .screen").id)); }
    check("the rights: from every address the floor sees its own page, and the service is asked for ping and my only", seen.every((s) => s === "my-screen") && [...new Set(mock.calls.map((c) => c.action))].sort().join() === "my,ping", seen.join() + " " + [...new Set(mock.calls.map((c) => c.action))]);
    await ctx.close();
  });

  // ---- 5.2, 9
  await run("the first month does not come", async () => {
    const { ctx, page, net } = await setup(browser, W, { now: NOW, net: { month: ["500"] }, wait: (p) => p.waitForSelector("#month-err") });
    check("the first month does not come: the service's words, Try again, and the person stays signed in", /Something went wrong on the server/.test(await page.textContent("#month-err")) && !(await gates(page)).length && (await page.evaluate(() => !!sessionStorage.getItem("perf_session"))));
    await page.click("#month-err button"); await loaded(page);
    check("the first month does not come: Try again brings it", !!(await page.$("#kpi")) && callsOf("month").length === 1);
    await ctx.close();
  });

  // ---- 5.2, 10
  await run("the scroll place", async () => {
    const { ctx, page } = await setup(browser, { width: 1280, height: 600 }, { now: NOW });
    await page.locator(".tk-correct").last().scrollIntoViewIfNeeded();
    const y0 = await page.evaluate(() => scrollY);
    await page.locator(".tk-correct").last().click(); await page.selectOption("#tk-basis", "trade"); await page.click("#tk-save");
    await page.waitForSelector("#tk-dialog", { state: "detached" }); await page.waitForTimeout(80);
    const y1 = await page.evaluate(() => scrollY);
    check("the scroll place: kept after a corrected ticket", y0 > 300 && Math.abs(y1 - y0) < 60, [y0, y1].join());
    await page.evaluate(() => scrollTo(0, 500)); await page.waitForTimeout(50);
    await setCurrency(page, "usd"); await page.waitForTimeout(80);
    check("the scroll place: kept after the currency changes", Math.abs((await page.evaluate(() => scrollY)) - 500) < 60, String(await page.evaluate(() => scrollY)));
    await ctx.close();
  });

  // ---- 5.2, 11
  await run("on paper", async () => {
    for (const lang of ["en", "ru"]) {
      const { ctx, page } = await setup(browser, { width: 794, height: 1100 }, { now: NOW });
      if (lang === "ru") await chooseLang(page, "ru");
      await page.emulateMedia({ media: "print" });
      const cut = [];
      for (const h of ["month", "year", "brands", "incentive"]) { await page.evaluate((x) => { location.hash = "#/" + x; }, h); await page.waitForTimeout(200);
        cut.push(...await page.evaluate((h) => [...document.querySelectorAll("main table")].filter((t) => { const b = t.parentElement; return b.scrollWidth > b.clientWidth + 2 || t.getBoundingClientRect().right > innerWidth + 1; }).map((t) => h + " " + (t.id || t.className)), h)); }
      check("on paper: no table is cut on an upright A4, " + lang, cut.length === 0, cut.join());
      await ctx.close();
    }
  });
};

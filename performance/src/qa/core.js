// The checks of the page's core: opening, the places kept in a redraw, the saves, the age of the figures, the month of
// Inputs, the addresses, the dates and the percentages of a target. Run through qa/test.js: node qa/test.js core
"use strict";
const { mock, check, norm, setup, gates, handedOver, openMenu, confirmOk, confirmCancel, callsOf, setCurrency, focusOn, asks, loaded, toastOn, stayed, SESSION_KEY } = require("./lib");

const NOW = "2031-10-17T08:00:00Z", W = { width: 1280, height: 850 }, MIN = 60000;
const text = async (page, sel) => { const n = await page.$(sel); return n ? norm(await n.innerText()) : null; };
const place = (page) => page.evaluate(() => location.hash);
// the browser's date moves on by so many minutes
const later = async (page, from, min) => page.clock.setFixedTime(new Date(new Date(from).getTime() + min * MIN));
const idle = (page) => page.waitForFunction(() => !S.busy && !document.querySelector("[aria-busy=true], #month-loading, #doc-loading, #mgr-loading, #my-loading"));

module.exports = async (run, browser) => {
  // ---- P1: the page opens and the first calls fail
  await run("opening without connection", async () => {
    for (const [act, how, words] of [["ping", "abort", /No connection/], ["ping", "500", /Something went wrong on the server/], ["span", "abort", /No connection/], ["span", "500", /Something went wrong on the server/]]) {
      const { ctx, page, errors } = await setup(browser, W, { now: NOW, hash: "#/month", net: { [act]: [how] }, wait: (p) => p.waitForFunction(() => document.querySelector("#start-err") || (window.__gates || []).length) });
      check(`opening: ${act} ${how}: the words, Try again, and the person stays signed in`, words.test(await text(page, "#start-err")) && !(await gates(page)).length && (await page.evaluate((k) => !!sessionStorage.getItem(k), SESSION_KEY)), await text(page, "#start-err"));
      await page.click("#start-again"); await loaded(page);
      check(`opening: ${act} ${how}: Try again opens the page`, !!(await page.$("#kpi")) && !(await page.$("#start-err")) && errors.length === 0, errors.join(" | "));
      await ctx.close();
    }
    const { ctx, page } = await setup(browser, W, { now: NOW, net: { ping: ["401"] }, wait: handedOver });
    check("opening: a session that has ended still goes to the sign-in", (await gates(page)).join() === "performance" && (await page.evaluate((k) => sessionStorage.getItem(k), SESSION_KEY)) === null);
    await ctx.close();
    const f = await setup(browser, W, { now: NOW, pass: "floor", wait: handedOver });
    check("opening: a person without the right still goes to the home page", (await gates(f.page)).join() === "performance");
    await f.ctx.close();
  });

  // ---- P5, P16: a redraw takes nothing
  await run("a late answer takes nothing", async () => {
    let o = await setup(browser, W, { now: NOW, hash: "#/month" });
    o.net.year = 700; await o.page.click("#tab-year"); await o.page.waitForTimeout(60);
    await o.page.click("#tab-inputs"); await o.page.waitForSelector("#in-note"); await o.page.click("#in-note"); await o.page.keyboard.type("first half ");
    await o.page.waitForTimeout(800); await o.page.keyboard.type("second half");
    check("a late answer of another screen: the typing goes on in its box", (await o.page.inputValue("#in-note")) === "first half second half" && (await focusOn(o.page)) === "#in-note", await o.page.inputValue("#in-note"));
    // a redraw of this very screen: the caret stands in the middle of the text, and the marked part stays marked
    await o.page.evaluate(() => { const n = document.querySelector("#in-note"); n.setSelectionRange(3, 7); renderAll(); });
    check("a redraw keeps the box, the caret and the marked text", await o.page.evaluate(() => { const n = document.activeElement; return n.id === "in-note" && n.selectionStart === 3 && n.selectionEnd === 7 && n.isConnected; }));
    await o.ctx.close();
    o = await setup(browser, W, { now: NOW, hash: "#/incentive" });
    o.net.save_payout = 600; await o.page.locator(".inc-paid").nth(0).fill("123000"); await o.page.locator(".inc-save").nth(0).click(); await confirmOk(o.page);
    await o.page.locator(".inc-paid").nth(1).click(); await o.page.keyboard.type("45"); await o.page.waitForTimeout(750); await o.page.keyboard.type("6000");
    check("another person's payout is saved: the typing goes on in its box", (await o.page.locator(".inc-paid").nth(1).inputValue()) === "456 000" && callsOf("save_payout").length === 1, await o.page.locator(".inc-paid").nth(1).inputValue());
    // a box without an id of its own
    await o.page.locator(".inc-count").nth(2).click(); await o.page.keyboard.type("1"); await o.page.evaluate(() => renderAll()); await o.page.keyboard.type("2");
    check("a redraw keeps a box that has no id", (await o.page.locator(".inc-count").nth(2).inputValue()) === "12");
    await o.ctx.close();
  });
  await run("the keyboard keeps its place", async () => {
    const { ctx, page } = await setup(browser, W, { now: NOW, hash: "#/month", pass: "boss" });
    await page.focus("#month-prev"); await page.keyboard.press("Enter"); await idle(page);
    check("the keyboard: after the arrow beside the month", (await focusOn(page)) === "#month-prev", await focusOn(page));
    await page.focus("#month-select"); await page.keyboard.press("ArrowDown"); await idle(page);
    check("the keyboard: after a choice in the month list", (await focusOn(page)) === "#month-select" && (await page.evaluate(() => S.month)) === "2031-08", await focusOn(page));
    await page.focus("#tab-year"); await page.keyboard.press("Enter"); await page.waitForSelector("#yr-months");
    check("the keyboard: after a tab", (await focusOn(page)) === "#tab-year", await focusOn(page));
    await page.focus("#year-prev"); await page.keyboard.press("Enter"); await page.waitForSelector("#yr-months");
    check("the keyboard: an arrow that has come to its end leaves the focus on the list beside it", (await page.isDisabled("#year-prev")) && (await focusOn(page)) === "#year-select", await focusOn(page));
    await page.click("#tab-month"); await loaded(page); await page.selectOption("#month-select", "2031-10"); await page.waitForSelector(".tk-correct");
    await page.locator(".tk-correct").nth(1).focus(); await page.keyboard.press("Enter"); await page.waitForSelector("#tk-form"); await page.selectOption("#tk-basis", "trade"); await page.click("#tk-save"); await page.waitForSelector("#tk-dialog", { state: "detached" });
    check("the keyboard: after a corrected ticket, the ticket's own button", await page.evaluate(() => document.activeElement === document.querySelectorAll(".tk-correct")[1]), await focusOn(page));
    await setCurrency(page, "usd");
    check("the keyboard: the currency does not leave the focus on nothing", (await focusOn(page)) !== "nothing");
    await ctx.close();
  });

  // ---- P3, P4, P27, P35: the saves
  await run("while a save runs", async () => {
    const { ctx, page, net, errors } = await setup(browser, W, { now: NOW, hash: "#/inputs" });
    await page.selectOption("#in-month-select", "2031-10"); await page.waitForSelector("#in-visits");
    net.save_month = 700; await page.fill("#in-visits", "20"); await page.click("#in-save"); await page.waitForTimeout(60);
    check("while a save runs: every box of Inputs is off, so nothing typed can be lost", await page.$$eval("#inputs-form input, #inputs-form select, #inputs-form button", (n) => n.length > 8 && n.every((x) => x.matches(":disabled"))));
    await page.click("#tab-month"); await page.waitForTimeout(60);
    check("while a save runs: a tab asks nothing, says Still saving, and waits", (await asks(page)) === 0 && /Still saving/.test(await toastOn(page)) && !!(await page.$("#inputs-form")), await toastOn(page));
    await page.waitForSelector("#kpi");
    check("while a save runs: saved, and then the tab opens", mock.inputs["2031-10"].visits === 20 && callsOf("save_month").length === 1 && /^#\/month/.test(await place(page)));
    // the save fails while a tab waits
    await page.click("#tab-inputs"); await page.waitForSelector("#in-visits"); net.save_month = { ms: 500, then: "never" };
    await page.fill("#in-visits", "77"); await page.click("#in-save"); await page.waitForTimeout(60); await page.click("#tab-month"); await page.waitForTimeout(700);
    check("a save that fails keeps the person on the form, with the text and the reason", (await page.inputValue("#in-visits")) === "77" && /No connection/.test(await text(page, "#in-err")) && /^#\/inputs/.test(await place(page)), await text(page, "#in-err"));
    // the browser's Back and the menu wait as well
    net.save_month = { ms: 500, then: "refused" };
    await page.click("#in-save"); await page.waitForTimeout(60); await page.evaluate(() => history.back()); await page.waitForTimeout(900);
    check("a save that fails after Back: the form is back, with the text and the reason", (await asks(page)) === 0 && /Something went wrong/.test(await text(page, "#in-err")) && (await page.inputValue("#in-visits")) === "77" && /^#\/inputs/.test(await place(page)), [await place(page), await text(page, "#in-err")].join());
    net.save_month = 500; await page.click("#in-save"); await page.waitForTimeout(60);
    check("while a save runs: a reload is held by the browser", await page.evaluate(() => { const e = new Event("beforeunload", { cancelable: true }); window.dispatchEvent(e); return e.defaultPrevented; }));
    await page.click("header.kit-head .kit-lock"); await page.waitForTimeout(60);
    check("while a save runs: Lock waits too", !(await gates(page)).length && (await asks(page)) === 0);
    await handedOver(page);
    check("while a save runs: saved, then locked", mock.inputs["2031-10"].visits === 77 && errors.length === 0, errors.join(" | "));
    await ctx.close();
  });
  await run("while a save runs: the other forms", async () => {
    let o = await setup(browser, W, { now: NOW, hash: "#/incentive" });
    o.net.save_payout = { ms: 500, then: "never" }; await o.page.locator(".inc-paid").first().fill("123000"); await o.page.locator(".inc-save").first().click(); await confirmOk(o.page); await o.page.waitForTimeout(40);
    check("a payout: its boxes are off while it is saved, the others' are not", await o.page.evaluate(() => { const [a, b] = document.querySelectorAll(".inc-person"); return [...a.querySelectorAll("input,button")].every((x) => x.matches(":disabled")) && [...b.querySelectorAll("input,button")].every((x) => !x.matches(":disabled")); }));
    await o.page.click("#tab-month"); await o.page.waitForTimeout(700);
    check("a payout that is not saved: no question, the reason and the text are there", (await asks(o.page)) === 0 && /No connection/.test(await text(o.page, ".inc-err")) && (await o.page.locator(".inc-paid").first().inputValue()) === "123 000", await text(o.page, ".inc-err"));
    await o.ctx.close();
    o = await setup(browser, W, { now: NOW, hash: "#/managers", pass: "boss", wait: (p) => p.waitForSelector("#mgr-edit-31") });
    await o.page.click("#mgr-edit-31"); await o.page.fill("#mgr-f-note", "Zz nn"); o.net.save_manager_card = { ms: 500, then: "never" }; await o.page.click("#mgr-save"); await confirmOk(o.page); await o.page.waitForTimeout(40);
    check("a manager's card: its boxes are off while it is saved", await o.page.$$eval("#mgr-form input, #mgr-form select, #mgr-form button", (n) => n.length > 5 && n.every((x) => x.matches(":disabled"))));
    await o.page.click("#tab-month"); await o.page.waitForTimeout(700);
    check("a manager's card that is not saved: no question, the reason and the text are there", (await asks(o.page)) === 0 && /No connection/.test(await text(o.page, "#mgr-err")) && (await o.page.inputValue("#mgr-f-note")) === "Zz nn", await text(o.page, "#mgr-err"));
    await o.ctx.close();
    o = await setup(browser, W, { now: NOW, hash: "#/rules", wait: (p) => p.waitForSelector("#ws-form") });
    await o.page.selectOption("#ws-kind", "client"); await o.page.fill("#ws-pattern", "DLD-9102"); await o.page.selectOption("#ws-basis", "trade"); o.net.rule_add = { ms: 500, then: "never" }; await o.page.click("#ws-add");
    if (await o.page.waitForSelector(".kit-confirm", { timeout: 300 }).then(() => true, () => false)) await confirmOk(o.page);
    await o.page.waitForTimeout(40);
    check("a rule: its boxes are off while it is saved", await o.page.$$eval("#ws-form input, #ws-form select, #ws-form button", (n) => n.length > 3 && n.every((x) => x.matches(":disabled"))));
    await o.page.click("#tab-month"); await o.page.waitForTimeout(700);
    check("a rule that is not saved: the reason and the text are there", /No connection/.test(await text(o.page, "#ws-err")) && (await o.page.inputValue("#ws-pattern")) === "DLD-9102", await text(o.page, "#ws-err"));
    await o.ctx.close();
    o = await setup(browser, W, { now: NOW, hash: "#/month" });
    await o.page.locator(".tk-correct").first().click(); await o.page.selectOption("#tk-basis", "trade"); o.net.mark_ticket = { ms: 500, then: "never" }; await o.page.click("#tk-save"); await o.page.waitForTimeout(40);
    check("Correct ticket: its boxes are off while it is saved", await o.page.$$eval("#tk-form input, #tk-form select, #tk-save", (n) => n.length === 5 && n.every((x) => x.matches(":disabled"))));
    await o.page.keyboard.press("Escape"); await o.page.waitForTimeout(700);
    check("Correct ticket that is not saved: Escape waited, the reason and the choice are there", (await asks(o.page)) === 0 && /No connection/.test(await text(o.page, "#tk-err")) && (await o.page.inputValue("#tk-basis")) === "trade", await text(o.page, "#tk-err"));
    o.net.mark_ticket = 500; await o.page.click("#tk-save"); await o.page.waitForTimeout(40); await o.page.keyboard.press("Escape"); await o.page.waitForSelector("#tk-dialog", { state: "detached" });
    check("Correct ticket: saved while Escape waited, said, and closed", Object.keys(mock.marks).length === 1 && /is corrected/.test(await toastOn(o.page)), await toastOn(o.page));
    await o.ctx.close();
  });
  await run("after a save the other screens ask again", async () => {
    const { ctx, page } = await setup(browser, W, { now: NOW, hash: "#/month" });
    for (const [tab, sel] of [["year", "#yr-months"], ["brands", "#br-table"]]) { await page.click("#tab-" + tab); await page.waitForSelector(sel); }
    await page.click("#tab-inputs"); await page.waitForSelector("#in-rules-go"); await page.click("#in-rules-go"); await page.waitForSelector("#ws-marks");
    check("after a save: no ticket is corrected by hand yet", /^No ticket is corrected/.test(await text(page, "#ws-marks")));
    await page.click("#tab-month"); await page.waitForSelector(".tk-correct"); await page.locator(".tk-correct").nth(2).click(); await page.selectOption("#tk-basis", "trade"); await page.click("#tk-save"); await page.waitForSelector("#tk-dialog", { state: "detached" });
    const n = (a) => callsOf(a).length, y = n("year"), b = n("brands"), r = n("rules");
    await page.click("#mo-rules-go"); await page.waitForFunction(() => /1 ticket/.test((document.querySelector("#ws-marks") || {}).textContent));
    await page.click("#tab-year"); await page.waitForSelector("#yr-months"); await idle(page); await page.click("#tab-brands"); await page.waitForSelector("#br-table"); await idle(page);
    check("after a corrected ticket the rules, the year and the brands are asked for again, once", n("rules") === r + 1 && n("year") === y + 1 && n("brands") === b + 1, [n("rules") - r, n("year") - y, n("brands") - b].join());
    // Inputs of another month than the one on Month: Month shows the new target
    await page.click("#tab-inputs"); await page.waitForSelector("#in-plan"); await page.selectOption("#in-month-select", "2031-10"); await page.waitForSelector("#in-plan"); await page.click("#tab-month"); await page.waitForSelector("#month-select"); await page.selectOption("#month-select", "2031-09"); await idle(page);
    await page.click("#tab-inputs"); await page.waitForSelector("#in-plan"); await page.fill("#in-plan", "300 000 000"); await page.click("#in-save"); await confirmOk(page); await page.waitForFunction(() => /Saved/.test(document.querySelector("#in-saved-note").textContent));
    const m = n("month"); await page.click("#tab-month"); await page.waitForSelector("#kpi"); await idle(page);
    check("after a target is saved Month is asked for again when it is opened", n("month") > m, String(n("month") - m));
    await ctx.close();
  });
  await run("a refusal stays until it is closed", async () => {
    const { ctx, page, net } = await setup(browser, W, { now: NOW, hash: "#/rules", wait: (p) => p.waitForSelector(".ws-remove") });
    net.rule_remove = ["500", "abort"];
    await page.locator(".ws-remove").first().click(); await confirmOk(page); await page.waitForSelector("#toast-stay p"); await page.waitForTimeout(4600);
    check("a refusal stays: it is still there after 4.6 seconds, as an alert", (await stayed(page)).length === 1 && /Something went wrong/.test((await stayed(page))[0]) && (await page.getAttribute("#toast-stay", "role")) === "alert", (await stayed(page)).join(" | "));
    await page.locator(".ws-remove").first().click(); await confirmOk(page); await page.waitForFunction(() => document.querySelectorAll("#toast-stay p").length === 2);
    await page.locator("#toast-stay button").first().click(); await page.locator("#toast-stay button").first().click();
    check("a refusal goes when it is closed, each on its own", !(await page.$("#toast-stay")));
    await ctx.close();
  });

  // ---- P6: how old the figures are
  await run("the age of the figures", async () => {
    let sales = 210000000, last = "2031-10-01";
    const { ctx, page, net } = await setup(browser, W, { now: NOW, hash: "#/month", patch: { month: (d) => { d.cur.net = sales; return d; }, span: (d) => ({ first: d.first, last }) } });
    const n = (a) => callsOf(a).length;
    for (const [tab, sel] of [["year", "#yr-months"], ["brands", "#br-table"], ["incentive", "#inc-sellers"], ["month", "#kpi"]]) { await page.click("#tab-" + tab); await page.waitForSelector(sel); await idle(page);
      check("the age of the figures: " + tab + " says when they were read, in Tashkent time", /Figures at 13:00/.test(await text(page, "#figures-at")) && !!(await page.$("#refresh")), await text(page, "#figures-at")); }
    let before = ["month", "year", "brands"].map(n);
    await later(page, NOW, 9);
    for (const [tab, sel] of [["year", "#yr-months"], ["brands", "#br-table"], ["incentive", "#inc-sellers"], ["month", "#kpi"]]) { await page.click("#tab-" + tab); await page.waitForSelector(sel); }
    check("the age of the figures: under 10 minutes nothing is asked again", ["month", "year", "brands"].every((a, i) => n(a) === before[i]));
    // over 10 minutes: asked again when opened, the old ones on the screen meanwhile; a new month is in the list
    await page.click("#tab-year"); await page.waitForSelector("#yr-months");
    await later(page, NOW, 11); sales = 230000000; last = "2031-11-01"; net.month = 400;
    await page.click("#tab-month"); await page.waitForTimeout(80);
    check("the age of the figures: over 10 minutes the old ones stand while the new ones load", /210 000 000/.test(await text(page, "#hl-net")) && /Refreshing/.test(await text(page, "#refresh")) && !(await page.$("#month-loading")), await text(page, "#hl-net"));
    await idle(page);
    check("the age of the figures: the new ones, and their time", /230 000 000/.test(await text(page, "#hl-net")) && /Figures at 13:11/.test(await text(page, "#figures-at")), await text(page, "#figures-at"));
    await page.waitForFunction(() => document.querySelector("#month-select").options[0].value === "2031-11", null, { timeout: 2000 }).catch(() => {});
    check("the age of the figures: a month that has come is in the list without a reload", (await page.$eval("#month-select", (x) => x.options[0].value)) === "2031-11");
    // Refresh, and a Refresh that fails
    sales = 240000000; net.month = 0; await page.click("#refresh"); await page.waitForFunction(() => /240/.test(document.querySelector("#hl-net").textContent));
    check("Refresh asks at once", true);
    net.month = ["abort"]; await page.click("#refresh"); await page.waitForSelector("#figures-err");
    check("Refresh without connection: the figures stay, the reason is said", /240 000 000/.test(await text(page, "#hl-net")) && /No connection/.test(await text(page, "#figures-err")) && /Figures at 13:11/.test(await text(page, "#figures-at")));
    await page.click("#refresh"); await page.waitForSelector("#figures-err", { state: "detached" });
    check("Refresh again: the reason goes", /240 000 000/.test(await text(page, "#hl-net")));
    await ctx.close();
    // Refresh does not take what is typed
    const o = await setup(browser, W, { now: NOW, hash: "#/incentive" });
    await o.page.locator(".inc-paid").first().fill("777000"); o.net.month = 200; await o.page.click("#refresh"); await o.page.waitForTimeout(400);
    check("Refresh on Incentive keeps a payout that is being typed", (await o.page.locator(".inc-paid").first().inputValue()) === "777 000" && callsOf("month").length === 2);
    await o.ctx.close();
  });

  // ---- P2: the month Inputs opens on
  await run("the month of Inputs", async () => {
    const opens = async (now, prep, more) => { mock.reset(); if (prep) prep(); const o = await setup(browser, W, { keepMock: true, now, hash: "#/inputs", wait: (p) => p.waitForSelector("#in-plan"), ...more }); return o; };
    let o = await opens(NOW, () => { mock.inputs["2031-10"].plan_uzs = null; mock.inputs["2031-10"].sellers = []; });
    check("Inputs opens on the running month while it has no target", (await o.page.inputValue("#in-month-select")) === "2031-10", await o.page.inputValue("#in-month-select"));
    await o.page.fill("#in-plan", "200 000 000"); await o.page.click("#in-save"); await confirmOk(o.page); await o.page.waitForFunction(() => /Saved/.test(document.querySelector("#in-saved-note").textContent));
    check("Inputs stays on the month whose target was just saved", (await o.page.inputValue("#in-month-select")) === "2031-10");
    await o.ctx.close();
    o = await opens(NOW);
    check("Inputs opens on the month ahead once the running one has its target", (await o.page.inputValue("#in-month-select")) === "2031-11");
    // the month chosen survives a reload, also from another tab
    await o.page.selectOption("#in-month-select", "2031-07"); await o.page.waitForFunction(() => S.inDoc && S.inDoc.key === "2031-07" && S.inDoc.doc);
    await o.page.click("#tab-month"); await o.page.waitForSelector("#kpi"); await o.page.reload(); await loaded(o.page); await o.page.click("#tab-inputs"); await o.page.waitForSelector("#in-plan");
    check("Inputs: the chosen month survives a reload", (await o.page.inputValue("#in-month-select")) === "2031-07", await o.page.inputValue("#in-month-select"));
    await o.ctx.close();
    // 1 January, half past midnight in Tashkent; the last sale was in December, which has its target
    o = await opens("2031-12-31T19:30:00Z", () => { mock.inputs["2031-12"] = JSON.parse(JSON.stringify(mock.inputs["2031-10"])); }, { patch: { span: () => ({ first: "2030-10-01", last: "2031-12-01" }) } });
    check("on 1 January Inputs opens on January, which needs its target", (await o.page.inputValue("#in-month-select")) === "2032-01", await o.page.inputValue("#in-month-select"));
    await o.page.click("#tab-month"); await o.page.waitForSelector("#month-select");
    const top = await o.page.$eval("#month-select", (x) => x.options[0].value);
    await o.page.click("#tab-year"); await o.page.waitForSelector("#year-select");
    check("on 1 January Month offers January and Year the new year, before the first sale", top === "2032-01" && (await o.page.$eval("#year-select", (x) => x.options[0].value)) === "2032", top);
    await o.ctx.close();
    // Type it in
    const t = await setup(browser, W, { now: NOW, hash: "#/month" });
    await t.page.selectOption("#month-select", "2031-08"); await t.page.waitForSelector("#hl-plan a"); await t.page.click("#hl-plan a"); await t.page.waitForSelector("#in-plan");
    check("Type it in opens the month it stands on", (await t.page.inputValue("#in-month-select")) === "2031-08", await t.page.inputValue("#in-month-select"));
    await t.ctx.close();
  });

  // ---- P31, P32: the address
  await run("the address", async () => {
    let o = await setup(browser, W, { now: NOW, hash: "#/month", pass: "boss" });
    await o.page.selectOption("#month-select", "2031-06"); await idle(o.page);
    check("the address carries the month", (await place(o.page)) === "#/month/2031-06", await place(o.page));
    await o.page.selectOption("#month-select", "2030-10"); await idle(o.page); await o.page.click("#tab-year"); await o.page.waitForSelector("#yr-months");
    check("the address carries the year", (await place(o.page)) === "#/year/2031", await place(o.page));
    await o.page.selectOption("#year-select", "2030"); await o.page.waitForFunction(() => S.yearDoc && S.yearDoc.key === "2030" && S.yearDoc.doc);
    await o.page.goBack(); await o.page.waitForFunction(() => S.year === 2031); await o.page.goBack(); await o.page.waitForSelector("#kpi"); await idle(o.page);
    check("Back goes to the month that was there", (await o.page.evaluate(() => S.month)) === "2030-10" && /October 2030/.test(await text(o.page, "h1")));
    await o.page.goBack(); await idle(o.page);
    check("Back again: the month before it", (await o.page.evaluate(() => S.month)) === "2031-06" && (await o.page.inputValue("#month-select")) === "2031-06");
    await o.page.goBack(); await idle(o.page);
    check("Back once more: the month the page opened on", (await o.page.evaluate(() => S.month)) === "2031-10", await o.page.evaluate(() => S.month));
    await o.page.goForward(); await idle(o.page);
    check("Forward as well", (await o.page.evaluate(() => S.month)) === "2031-06");
    for (const [h, sel, want] of [["#/incentive/2031-10", "#screen-incentive", "2031-10"], ["#/brands/2031", "#screen-brands", "year 2031"], ["#/brands/2031-06", "#screen-brands", "month 2031-06"], ["#/inputs/2031-09", "#in-plan", "2031-09"], ["#/managers/2031-09", "#mgr-card-21", "2031-09"], ["#/my/2031-06", "#my-name", "2031-06"]]) {
      await o.page.evaluate((x) => { location.hash = x; }, h); await o.page.waitForSelector(sel); await idle(o.page); await o.page.waitForTimeout(40);
      const got = await o.page.evaluate(() => { const r = route().name; return r === "brands" ? S.brandMode + " " + (S.brandMode === "year" ? S.year : S.month) : r === "inputs" ? S.inMonth : r === "managers" ? S.mgr.month : r === "my" ? S.my.month : S.month; });
      check("an address with a period opens it: " + h, got === want && (await place(o.page)) === h, got + " " + (await place(o.page)));
    }
    await o.ctx.close();
    // a link opened afresh, one that cannot be opened, the old ones
    o = await setup(browser, W, { now: NOW, hash: "#/month/2031-06" });
    check("a link with a month opens on it", (await o.page.evaluate(() => S.month)) === "2031-06"); await o.ctx.close();
    o = await setup(browser, W, { now: NOW, hash: "#/month/2044-06" });
    check("a link with a month that is not there opens the newest", (await o.page.evaluate(() => S.month)) === "2031-10" && (await place(o.page)) === "#/month/2031-10", await place(o.page)); await o.ctx.close();
    o = await setup(browser, W, { now: NOW, hash: "#/year", wait: (p) => p.waitForSelector("#yr-months") });
    check("the old addresses open as before", (await o.page.evaluate(() => S.year)) === 2031);
    // the tab that is open, pressed again, adds no step to go back over
    const len = await o.page.evaluate(() => history.length); await o.page.click("#tab-year"); await o.page.waitForTimeout(80);
    check("the open tab pressed again adds no step", (await o.page.evaluate(() => history.length)) === len && (await place(o.page)) === "#/year/2031");
    await o.ctx.close();
    // an address typed by hand while something is typed
    o = await setup(browser, W, { now: NOW, hash: "#/inputs", wait: (p) => p.waitForSelector("#in-note") });
    const from = await place(o.page); await o.page.fill("#in-note", "Zz typed"); await o.page.waitForFunction(() => !!(history.state && history.state.kitUnsavedGuard));
    await o.page.evaluate(() => { location.hash = "#/month"; }); await o.page.waitForSelector(".kit-confirm"); await confirmCancel(o.page); await o.page.waitForTimeout(150);
    check("an address changed by hand asks; Stay keeps the text and the address", (await o.page.inputValue("#in-note")) === "Zz typed" && (await place(o.page)) === from, await place(o.page));
    await o.page.evaluate(() => { location.hash = "#/month"; }); await confirmOk(o.page); await o.page.waitForSelector("#kpi");
    check("an address changed by hand: Leave goes there", /^#\/month/.test(await place(o.page)) && (await asks(o.page)) === 0);
    await o.ctx.close();
  });

  // ---- P7 and the dates
  await run("running, over, not begun", async () => {
    const all = (d) => { d.through = d.year + "-12-01"; d.complete = true; d.months.forEach((m) => { m.in_period = true; }); return d; };
    const span = () => ({ first: "2030-10-01", last: "2031-12-01" });
    for (const [now, whole] of [["2031-12-24T08:00:00Z", false], ["2031-12-31T18:59:00Z", false], ["2031-12-31T19:01:00Z", true]]) {
      const { ctx, page } = await setup(browser, W, { now, hash: "#/year", patch: { span, year: all }, wait: (p) => p.waitForSelector("#yr-months") });
      await page.selectOption("#year-select", "2031").catch(() => {}); await page.waitForFunction(() => S.year === 2031 && document.querySelector("#yr-months"));
      const t = await text(page, "main");
      check(`the year at ${now}: ${whole ? "over, it is the whole year" : "running, whatever the service sends"}`, /The whole year/.test(t) === whole && /Net sales, the year/i.test(t) === whole);
      check(`the dates at ${now}: one helper for month and year`, await page.evaluate((w) => monthState("2031-12") === (w ? "over" : "running") && monthState("2031-11") === "over" && monthState("2032-02") === "ahead" && yearState(2031) === (w ? "over" : "running") && yearState(2032) === (w ? "running" : "ahead") && yearState(2030) === "over", whole));
      await ctx.close();
    }
  });

  // the way out through the menu, onto the screen that is open; Back under an open box; Back after a while
  await run("steps in the history", async () => {
    const { ctx, page } = await setup(browser, W, { now: NOW, hash: "#/month/2031-10" });
    const n = await page.evaluate(() => history.length);
    for (let i = 0; i < 2; i++) { await openMenu(page); await page.click('#kit-menu a[href="#/month"]'); await page.waitForTimeout(150); }
    check("the open screen chosen in the menu adds no step to go back over", (await page.evaluate(() => history.length)) === n && (await place(page)) === "#/month/2031-10" && !(await page.$("#kit-menu")), await page.evaluate(() => history.length) + " after " + n);
    await page.selectOption("#month-select", "2031-06"); await page.waitForFunction(() => S.doc && S.doc.month.startsWith("2031-06")); await page.selectOption("#month-select", "2031-10"); await page.waitForFunction(() => S.doc && S.doc.month.startsWith("2031-10"));
    await page.locator(".tk-correct").first().click(); await page.waitForSelector("#tk-dialog");
    await page.goBack(); await page.waitForFunction(() => S.month === "2031-06" && S.doc); await page.waitForTimeout(100);
    check("Back under an open Correct ticket box: the box goes with its month, the page can be used", !(await page.$("#tk-dialog")) && await page.evaluate(() => !document.querySelector("#app").inert));
    await page.selectOption("#month-select", "2031-10"); await page.waitForFunction(() => S.month === "2031-10" && S.doc);
    await page.selectOption("#month-select", "2031-09"); await page.waitForFunction(() => S.doc && S.doc.month.startsWith("2031-09")); await page.clock.setFixedTime(new Date(new Date(NOW).getTime() + 11 * 60000)); const c = callsOf("month").length;
    await page.goBack(); await page.waitForFunction(() => S.doc && S.doc.month.startsWith("2031-10")); await page.waitForTimeout(150);
    check("Back after a while: one question to the service, for the month on the screen", callsOf("month").slice(c).map((x) => x.month).join() === "2031-10", callsOf("month").slice(c).map((x) => x.month).join());
    await ctx.close();
  });
  await run("My performance: an address for a month that cannot be there", async () => {
    for (const [h, pass] of [["#/my/2044-06", "bee"], ["#/my/2031-11", "bee"], ["#/my/2019-01", "bee"], ["#/my/1999-01", "bee"], ["#/my/2019-01", "boss"]]) {
      const { ctx, page } = await setup(browser, W, { now: NOW, hash: h, pass, wait: (p) => p.waitForFunction(() => S.my && S.my.doc && !S.my.busy) });
      check("My performance: " + h + " as " + pass + " opens the running month, and the address says so", (await page.inputValue("#my-month")) === "2031-10" && !(await page.$$eval("#my-month option", (os) => os.map((x) => x.value))).includes(h.slice(5)) && ["#/my", "#/my/2031-10"].includes(await place(page)), (await page.inputValue("#my-month")) + " " + (await place(page)));
      await ctx.close();
    }
  });

  // ---- P10
  await run("a percentage of a target is never rounded up", async () => {
    const f = await setup(browser, W, { now: NOW });
    const got = await f.page.evaluate(() => [[12999999990, 13000000000], [1299999999, 1300000000], [99999999950, 100000000000], [846, 1000], [57, 100], [1300000000, 1300000000], [-5, 1000], [0, 7]].map(([a, b]) => fmtReached(a, b, 1)).concat([0.846, 0.57, 0.8499, 0.9999, 1, 1.15].map((x) => fmtReached(null, null, x))).join(" "));
    check("a target almost reached, with ten and eleven digits, is not 100%", got === "99.9% 99.9% 99.9% 84.6% 57.0% 100.0% −0.5% 0.0% 84.6% 57.0% 84.9% 99.9% 100.0% 115.0%", got);
    await f.ctx.close();
    const patch = { month: (d) => { const s = d.incentive.sellers[0]; Object.assign(s, { plan: 200000000, net: 169200000, attainment: 0.846, rate: 0, commission: 0 }); d.incentive.store = { net: 199990000, plan: 200000000, attainment: 1, guardrail: 0.96 }; d.cur.net = 199240000; d.plan = { plan: 200000000, attainment: 0.9962, gap: -760000 }; return d; },
      my: (d) => (d.state === "ok" ? Object.assign(d, { target_uzs: 200000000, sold_uzs: 199999000, to_go_uzs: 1000, to_go_usd: 0, attainment: 1 }) : d), year: (d) => { d.plan = { to_date: 200000000, full: 200000000, net_planned_months: 199999999, attainment: 1 }; return d; } };
    const o = await setup(browser, W, { now: NOW, hash: "#/incentive", patch });
    check("Incentive: 84.6% stays 84.6%, the store at 99.995% is 99.9%", / 84\.6% /.test(await text(o.page, "#inc-sellers tbody tr")) && /99\.9%/.test(await text(o.page, "#inc-store")), await text(o.page, "#inc-store"));
    await o.page.click("#tab-month"); await o.page.waitForSelector("#hl-plan");
    check("Month: 99.62% is 99.6%", /99\.6%/.test(await text(o.page, "#hl-plan")), await text(o.page, "#hl-plan"));
    await o.page.click("#tab-year"); await o.page.waitForSelector("#yr-plan");
    check("Year: one so'm short of the plan is not 100%", /99\.9%/.test(await text(o.page, "#yr-plan")), await text(o.page, "#yr-plan"));
    await o.ctx.close();
    const m = await setup(browser, W, { now: NOW, pass: "bee", patch, wait: (p) => p.waitForSelector("#my-done") });
    check("My performance: 1 000 so'm short of the target is 99.9% done", /^99\.9%/.test(await text(m.page, "#my-done")), await text(m.page, "#my-done"));
    check("the helper: cut, never up; from the sums where there are any", await m.page.evaluate(() => fmtReached(169999, 200000) === "84.9%" && fmtReached(200000, 200000) === "100.0%" && fmtReached(1, 0) === "—" && fmtReached(null, null, 0.8469) === "84.6%" && fmtReached(-1000, 200000) === "−0.5%"), await m.page.evaluate(() => [fmtReached(169999, 200000), fmtReached(-1000, 200000), fmtReached(null, null, 0.8469)].join()));
    await m.ctx.close();
  });
};

// The checks of what goes wrong beside a save: several saves in a row, what is typed while the page waits for one, a refusal
// with no form left to say it, a page that opens badly, a redraw while a word is being written. Run through qa/test.js:
//   node qa/test.js saves
"use strict";
const { mock, NOW, check, norm, setup, gates, handedOver, openMenu, chooseLang, confirmOk, confirmCancel, callsOf, asks, loaded, toastOn, stayed, SESSION_KEY, sessionFor, focusOn } = require("./lib");

const W = { width: 1280, height: 850 };
const text = async (page, sel) => { const n = await page.$(sel); return n ? norm(await n.innerText()) : null; };
const place = (page) => page.evaluate(() => location.hash);
const later = async (page, from, min) => page.clock.setFixedTime(new Date(new Date(from).getTime() + min * 60000));
const paid = (page, i) => page.locator(".inc-paid").nth(i);
const pay = async (page, i, sum) => { await paid(page, i).fill(sum); await page.locator(".inc-save").nth(i).click(); await confirmOk(page); };
const onFile = () => mock.inputs["2031-10"].sellers.map((s) => s.paid_uzs);

module.exports = async (run, browser) => {
  // ---- a payout that is refused while a second one waits behind it: nothing of it may go under the second one's "Saved."
  const OUT = { "a tab": (p) => p.click("#tab-year"), Back: (p) => p.evaluate(() => history.back()), Lock: (p) => p.click("header.kit-head .kit-lock"), "a tool in the menu": async (p) => { await openMenu(p); await p.locator('#kit-menu [data-kit-key^="tool:"]').first().click(); } };
  for (const [way, go] of Object.entries(OUT)) await run("two payouts, the first refused: " + way, async () => {
    const { ctx, page, net, errors } = await setup(browser, W, { hash: "#/month" });
    await page.click("#tab-incentive"); await page.waitForSelector(".inc-paid"); const was = onFile();
    net.save_payout = [{ ms: 1200, then: "refused" }, 200];
    await pay(page, 0, "111000"); await paid(page, 1).fill("222000"); await page.locator(".inc-save").nth(1).click();
    await go(page); await confirmOk(page); await page.waitForTimeout(700);      // the second one asks when the first is answered
    check(`two payouts, the first refused: ${way}: the person stays, with the sum typed and the reason`, /^#\/incentive/.test(await place(page)) && !(await gates(page)).length && (await paid(page, 0).inputValue()) === "111 000"
      && /Something went wrong/.test(await text(page, ".inc-err")) && (await asks(page)) === 0, [await place(page), await gates(page), await text(page, "main .inc-person")].join(" | "));
    check(`two payouts, the first refused: ${way}: the second is saved`, onFile()[0] === was[0] && onFile()[1] === 222000 && errors.length === 0, onFile().join() + errors.join());
    // corrected and saved again, the way is free
    net.save_payout = 0; await page.locator(".inc-save").nth(0).click(); await confirmOk(page); await page.waitForTimeout(100); await go(page); await page.waitForTimeout(400);      // the question comes once the month is read
    check(`two payouts, the first refused: ${way}: saved again, the way out is free`, onFile()[0] === 111000 && ((await gates(page)).length > 0 || !/^#\/incentive/.test(await place(page)) || page.url().indexOf("/performance/") < 0), [onFile(), page.url()].join());
    await ctx.close();
  });
  // ---- typed while "Still saving…" waits
  await run("typed while a way out waits", async () => {
    for (const [way, go] of Object.entries(OUT)) {
      const { ctx, page, net } = await setup(browser, W, { hash: "#/month" });
      await page.click("#tab-incentive"); await page.waitForSelector(".inc-paid");
      net.save_payout = 600; await pay(page, 0, "123000"); await go(page); await page.waitForTimeout(80);
      check(`typed while a way out waits: ${way}: Still saving is said`, /Still saving/.test(await toastOn(page)), await toastOn(page));
      await paid(page, 1).fill("777000"); await page.waitForSelector(".kit-confirm", { timeout: 4000 }).catch(() => {}); await page.waitForTimeout(150);
      const n = await asks(page); if (n) await confirmCancel(page);
      check(`typed while a way out waits: ${way}: it is asked about once, and Stay keeps it`, n === 1 && (await paid(page, 1).inputValue().catch(() => "gone")) === "777 000" && /^#\/incentive/.test(await place(page)) && !(await gates(page)).length, [n, await place(page)].join());
      if (n) { await go(page); await page.waitForSelector(".kit-confirm"); await confirmOk(page); await page.waitForTimeout(300); }
      check(`typed while a way out waits: ${way}: Leave goes, with one question`, (await asks(page).catch(() => 0)) === 0 && ((await gates(page).catch(() => [1])).length > 0 || !/#\/incentive/.test(page.url())), page.url());
      await ctx.close();
    }
    // what the person has said goodbye to is not asked about again after the wait; more typed since is
    const { ctx, page, net } = await setup(browser, W, { hash: "#/incentive" });
    net.save_payout = 700; await pay(page, 0, "123000"); await paid(page, 1).fill("5000"); await page.click("#tab-year"); await confirmOk(page); await page.waitForSelector("#yr-months");
    check("typed while a way out waits: said Leave before the wait: not asked a second time", (await asks(page)) === 0 && onFile()[0] === 123000);
    await ctx.close();
    // the browser's Back with a second payout typed: Leave drops that one, never the one on its way
    const o = await setup(browser, W, { hash: "#/month" });
    await o.page.click("#tab-incentive"); await o.page.waitForSelector(".inc-paid"); o.net.save_payout = { ms: 700, then: "refused" };
    await pay(o.page, 0, "111000"); await paid(o.page, 1).fill("5000"); await o.page.waitForFunction(() => !!(history.state && history.state.kitUnsavedGuard));
    await o.page.evaluate(() => history.back()); await confirmOk(o.page); await o.page.waitForTimeout(1000);
    check("typed while a way out waits: Back and Leave: a payout on its way that is refused is still there, with the reason", /^#\/incentive/.test(await place(o.page)) && (await paid(o.page, 0).inputValue().catch(() => "")) === "111 000" && /Something went wrong/.test(await text(o.page, ".inc-err")), await place(o.page));
    await o.ctx.close();
  });
  // ---- Correct ticket: Cancel while it is being saved is no way round the answer
  await run("Correct ticket: Cancel while it is saved", async () => {
    const { ctx, page, net } = await setup(browser, W, { hash: "#/month" });
    await page.locator(".tk-correct").first().click(); await page.selectOption("#tk-basis", "trade"); net.mark_ticket = { ms: 400, then: "refused" };
    await page.click("#tk-save"); await page.waitForTimeout(40); await page.click("#tk-cancel"); await page.waitForTimeout(80);
    check("Correct ticket: Cancel while it is saved waits, as Escape does", !!(await page.$("#tk-dialog")) && /Still saving/.test(await toastOn(page)));
    await page.waitForTimeout(600);
    check("Correct ticket: Cancel while it is saved: refused, the box stays with the choice and the reason", /Something went wrong/.test(await text(page, "#tk-err")) && (await page.inputValue("#tk-basis").catch(() => "")) === "trade" && !Object.keys(mock.marks).length, await text(page, "#tk-err"));
    net.mark_ticket = 300; await page.click("#tk-save").catch(() => {}); await page.waitForTimeout(40); await page.click("#tk-cancel").catch(() => {}); await page.waitForSelector("#tk-dialog", { state: "detached" });
    check("Correct ticket: Cancel while it is saved: saved, said, and closed", Object.keys(mock.marks).length === 1 && /is corrected/.test(await toastOn(page)), await toastOn(page));
    await ctx.close();
  });
  // ---- the time that stands beside old figures
  await run("the time of the figures after a save", async () => {
    const { ctx, page, net } = await setup(browser, W, { hash: "#/year", wait: (p) => p.waitForSelector("#yr-months") });
    await page.evaluate(() => { location.hash = "#/inputs/2031-10"; }); await page.waitForSelector("#in-visits"); await later(page, NOW, 7);
    await page.fill("#in-visits", "20"); await page.click("#in-save"); await page.waitForFunction(() => /Saved/.test(document.querySelector("#in-saved-note").textContent));
    net.year = { ms: 300, then: "abort" }; await page.click("#tab-year"); await page.waitForTimeout(80);
    check("the time of the figures: marked old by a save, they keep the time they were read", /Figures at 13:00/.test(await text(page, "#figures-at")) && /Refreshing/.test(await text(page, "#refresh")), await text(page, "#figures-at"));
    await page.waitForSelector("#figures-err");
    check("the time of the figures: the new ones do not come: the reason, and the time of those that stand", /from 13:00/.test(await text(page, "#figures-err")) && /Figures at 13:00/.test(await text(page, "#figures-at")), await text(page, "#figures-err"));
    net.year = 0; await page.click("#refresh"); await page.waitForSelector("#figures-err", { state: "detached" });
    check("the time of the figures: read again, the new time", /Figures at 13:07/.test(await text(page, "#figures-at")), await text(page, "#figures-at"));
    await ctx.close();
  });
  // ---- Try again when the page could not open
  await run("Try again at the opening", async () => {
    const { ctx, page, net, errors } = await setup(browser, W, { hash: "#/inputs/2031-10", net: { ping: ["abort"] }, wait: (p) => p.waitForSelector("#start-err") });
    net.ping = [400, 1500]; const n = callsOf("ping").length;
    await page.focus("#start-again"); await page.evaluate(() => { const b = document.querySelector("#start-again"); b.click(); b.click(); }); await page.waitForTimeout(60);
    check("Try again at the opening: it shows that it works", /Loading/.test(await text(page, "main")) && !!(await page.$("main [aria-busy=true]")) && !(await page.$("#start-again:not([disabled])")), await text(page, "main"));
    await page.waitForSelector("#in-note"); await page.click("#in-note"); await page.keyboard.type(" typed"); await page.waitForTimeout(1700);
    check("Try again at the opening: pressed twice it asks once, and what is typed afterwards stays", callsOf("ping").length === n + 1 && / typed$/.test(await page.inputValue("#in-note")) && errors.length === 0, callsOf("ping").length - n + " " + await page.inputValue("#in-note"));
    await ctx.close();
    const o = await setup(browser, W, { net: { ping: ["abort", { ms: 200, then: "abort" }] }, wait: (p) => p.waitForSelector("#start-err") });
    await o.page.focus("#start-again"); await o.page.keyboard.press("Enter"); await o.page.waitForTimeout(60); await o.page.waitForSelector("#start-err");
    check("Try again at the opening: no connection again: the reason and the button are back, with the keyboard on it", /No connection/.test(await text(o.page, "#start-err")) && (await focusOn(o.page)) === "#start-again", await focusOn(o.page));
    await o.ctx.close();
  });
  // ---- a right taken away while a save runs: the reason is said though the form is gone
  await run("the right goes while a save runs", async () => {
    let o = await setup(browser, W, { hash: "#/incentive" }); mock.revokeEdit(); await pay(o.page, 0, "111000"); await o.page.waitForFunction(() => S.canEdit === false && !document.querySelector(".inc-paid"));
    check("the right goes while a payout is saved: the reason stays on the page", (await stayed(o.page)).join() === "This account can no longer edit Performance, so nothing was saved.", (await stayed(o.page)).join()); await o.ctx.close();
    o = await setup(browser, W, { hash: "#/rules", wait: (p) => p.waitForSelector("#ws-form") }); mock.revokeEdit();
    await o.page.selectOption("#ws-kind", "client"); await o.page.fill("#ws-pattern", "DLD-9102"); await o.page.selectOption("#ws-basis", "trade"); await o.page.click("#ws-add"); await confirmOk(o.page); await o.page.waitForSelector("#ws-readonly");
    check("the right goes while a rule is added: the reason stays on the page", (await stayed(o.page)).join() === "This account can no longer edit Performance, so nothing was saved.", (await stayed(o.page)).join()); await o.ctx.close();
    o = await setup(browser, W, { hash: "#/managers", pass: "boss", wait: (p) => p.waitForSelector("#mgr-edit-31") }); await o.page.click("#mgr-edit-31"); await o.page.fill("#mgr-f-note", "Zz");
    await o.page.click("#mgr-save"); await o.page.waitForSelector(".kit-confirm"); mock.revokeManagers(); await confirmOk(o.page); await o.page.waitForFunction(() => !document.querySelector("#tab-managers"));
    check("the right goes while a card is saved: the reason stays on the page", /no longer has access to the managers' KPIs, so nothing was saved\.$/.test((await stayed(o.page)).join()), (await stayed(o.page)).join()); await o.ctx.close();
    // the right to see goes: nothing of the figures stays behind My performance
    o = await setup(browser, W, { hash: "#/month", pass: "boss" }); await o.page.click("#tab-year"); await o.page.waitForSelector("#yr-months"); mock.revokeView(); await o.page.click("#refresh"); await o.page.waitForSelector("#my-screen");
    check("the right to see goes: no figure of the other tabs stays in memory", (await o.page.evaluate(() => ["monthDoc", "yearDoc", "brandDoc", "inDoc", "rulesDoc", "mgr", "form", "pay", "span"].filter((k) => S[k]).join())) === "", await o.page.evaluate(() => ["monthDoc", "yearDoc", "brandDoc", "inDoc", "rulesDoc", "mgr", "form", "pay", "span"].filter((k) => S[k]).join()));
    await o.ctx.close();
  });
  await run("said when the page has gone on", async () => {
    const { ctx, page, net } = await setup(browser, W, { hash: "#/inputs/2031-10" });
    net.save_month = 500; await page.fill("#in-visits", "20"); await page.click("#in-save"); await page.click("#tab-year"); await page.waitForSelector("#yr-months"); await page.waitForTimeout(60);
    check("said when the page has gone on: the inputs are saved", /^Saved\./.test(await toastOn(page)), await toastOn(page));
    await ctx.close();
  });
  await run("a manager's card not saved, in Russian", async () => {
    const { ctx, page, net } = await setup(browser, W, { hash: "#/managers", pass: "boss", wait: (p) => p.waitForSelector("#mgr-edit-31") });
    await chooseLang(page, "ru"); await page.click("#mgr-edit-31"); await page.fill("#mgr-f-note", "Zz nn"); net.save_manager_card = ["refused"]; await page.click("#mgr-save"); await confirmOk(page); await page.waitForTimeout(150);
    check("a manager's card not saved, in Russian: the reason is in Russian", (await text(page, "#mgr-err")) === "Ошибка на сервере.", await text(page, "#mgr-err"));
    await ctx.close();
  });

  // ---- a word still being written, a list that is open: the redraw waits for them
  await run("a redraw waits for a word and for a list", async () => {
    const { ctx, page, net } = await setup(browser, W, { hash: "#/inputs/2031-10" });
    await page.fill("#in-note", ""); await page.click("#in-note"); const ime = await ctx.newCDPSession(page);
    await ime.send("Input.imeSetComposition", { text: "прив", selectionStart: 4, selectionEnd: 4 }); await page.evaluate(() => { S.span.last = "2031-11"; renderAll(); });
    await ime.send("Input.imeSetComposition", { text: "привет", selectionStart: 6, selectionEnd: 6 }); await ime.send("Input.insertText", { text: "привет" }); await page.waitForTimeout(80);
    check("a redraw while a word is being written: the word once, in the box and in what is saved", (await page.inputValue("#in-note")) === "привет" && (await page.evaluate(() => S.form.v.note)) === "привет" && (await focusOn(page)) === "#in-note", await page.inputValue("#in-note"));
    check("a redraw while a word is being written: drawn once the word is there", (await page.$eval("#in-month-select", (x) => x.options[0].value)) === "2031-12");
    await page.click("#tab-month"); await confirmOk(page); await loaded(page); await page.waitForTimeout(200); net.month = 400; await page.evaluate(() => { refreshNow(); }); await page.focus("#tab-month");
    const at = await page.locator("#month-select").boundingBox(); await page.mouse.move(at.x + 20, at.y + 20); await page.mouse.down(); await page.mouse.up(); await page.evaluate(() => { window.__sel = document.querySelector("#month-select"); }); await page.waitForTimeout(600);
    check("a late answer while a list is open: the list is not taken away", await page.evaluate(() => window.__sel.isConnected && S.monthDoc.busy === false));
    await page.keyboard.press("Escape"); await page.mouse.move(5, 500); await page.mouse.move(9, 505); await page.waitForTimeout(80);
    check("a late answer while a list is open: drawn once it is closed", /^Refresh$/.test(await text(page, "#refresh")), await text(page, "#refresh"));
    await ctx.close();
  });
  // ---- Inputs: a month chosen by hand is forgotten with the lock and with the month it was chosen in
  await run("a month chosen on Inputs is forgotten", async () => {
    const span = () => ({ first: "2030-10-01", last: "2031-12-01" }), DEC = "2031-12-28T08:00:00Z", JAN = "2031-12-31T20:00:00Z";
    const o = await setup(browser, W, { now: DEC, hash: "#/inputs", patch: { span }, wait: (p) => p.waitForSelector("#in-plan") });
    await o.page.selectOption("#in-month-select", "2031-11"); await o.page.waitForFunction(() => S.inDoc && S.inDoc.key === "2031-11" && S.inDoc.doc); await o.page.click("#tab-month"); await loaded(o.page);
    await o.page.clock.setFixedTime(new Date(JAN)); await o.page.click("#tab-inputs"); await o.page.waitForSelector("#in-plan");
    check("a month chosen on Inputs: the page open over the New Year goes to January", (await o.page.inputValue("#in-month-select")) === "2032-01", await o.page.inputValue("#in-month-select"));
    await o.ctx.close();
    const r = await setup(browser, W, { now: DEC, hash: "#/inputs", patch: { span }, wait: (p) => p.waitForSelector("#in-plan") });
    await r.page.selectOption("#in-month-select", "2031-11"); await r.page.waitForFunction(() => S.inDoc && S.inDoc.key === "2031-11" && S.inDoc.doc); await r.page.click("#tab-month"); await loaded(r.page);
    await r.page.clock.setFixedTime(new Date(JAN)); await r.page.evaluate(([k, v]) => sessionStorage.setItem(k, v), [SESSION_KEY, sessionFor("demo", JAN)]); await r.page.reload(); await loaded(r.page); await r.page.click("#tab-inputs"); await r.page.waitForSelector("#in-plan");
    check("a month chosen on Inputs: the same after a reload in the new month", (await r.page.inputValue("#in-month-select")) === "2032-01", await r.page.inputValue("#in-month-select"));
    await r.page.selectOption("#in-month-select", "2031-11"); await r.page.waitForFunction(() => S.inDoc && S.inDoc.key === "2031-11" && S.inDoc.doc); await r.page.click("#tab-month"); await loaded(r.page); await r.page.click("header.kit-head .kit-lock"); await handedOver(r.page);
    await r.page.evaluate(([k, v]) => sessionStorage.setItem(k, v), [SESSION_KEY, sessionFor("demo", JAN)]); await r.page.reload(); await loaded(r.page); await r.page.click("#tab-inputs"); await r.page.waitForSelector("#in-plan");
    check("a month chosen on Inputs: the next person after Lock starts from the running month's own rule", (await r.page.inputValue("#in-month-select")) === "2032-01", await r.page.inputValue("#in-month-select"));
    await r.ctx.close();
  });
};

// Client view.
//   node qa/test.js client
const { ok, open, unlock, count, settle, openMenu, PAGE, shipped, MODELS, menuSwitch, clientBar, leaveClient } = require("../page");

module.exports = async (browser) => {
  // ------------------------------------------------- client view
  {
    const { ctx, page, log, errors } = await open(browser);
    await unlock(page);
    const ring = MODELS.find((m) => m.retail_category === "ring" && m.colours && m.in_stock);
    // client view
    await menuSwitch(page, "Show to a client");
    ok(await clientBar(page), "client view says it is on");
    // the kit's client bar says it, once: the second line under it, with a way out of its own, is gone
    const under = await page.evaluate(() => ({ h: document.querySelector("#app > .top").offsetHeight, outs: [...document.querySelectorAll("button")].filter((n) => n.getClientRects().length && /leave/i.test(n.getAttribute("aria-label") || n.textContent)).length }));
    ok(under.h === 56 && under.outs === 1, "client view: one bar, with one way out, and nothing under it", under);
    ok(!(await page.$("header.kit-head .kit-burger")) && !(await page.$("#kit-menu")), "client view: no menu, so no way to the other tools");
    ok(!(await page.$("header.kit-head a")) && !(await page.$$eval("[href]", (ns) => ns.some((n) => /^\.\.\//.test(n.getAttribute("href"))))), "client view: the wordmark is no link, and nothing links to the tools home");
    ok(!(await page.isVisible(".hero p:has-text('in stock')")), "client view hides the stock counts on the start screen");
    await page.goto(PAGE + "#/list"); await page.waitForSelector(".cards .card");
    ok(await count(page, ".card .flagmark") === 0, "client view hides the TBC tags");
    ok(!(await page.$$eval("select.btn option", (os) => os.map((o) => o.value))).includes("completeness"), "client view drops the completeness sort");
    await page.goto(PAGE + "#/model/" + ring.model_id); await page.waitForSelector(".mp-top");
    ok(await count(page, ".tbc") === 0, "client view: no TBC on the model page");
    ok(await count(page, ".unv") === 0, "client view: no quality marks");
    ok(!(await page.isVisible("details.owner")), "client view: no owner's block");
    ok(await count(page, ".buyers") === 0, "client view: no 'Who bought it'");
    ok(!(await page.isVisible(".report-btn")), "client view: no report button");
    ok(!(await page.textContent(".mp-stock")).match(/piece/), "client view: no piece count");
    await page.goto(PAGE + "#/model/" + shipped.model_id); await page.waitForSelector(".mp-top");
    ok(await page.isVisible(".mp-stock .stock.transit") && !(await page.isVisible(".mp-transit")), "client view: In transit shows, the shipment details do not");
    await page.goto(PAGE + "#/model/" + ring.model_id); await page.waitForSelector(".mp-top");
    ok(await page.isVisible(".advisor .story"), "client view keeps the story");
    await page.reload(); await page.waitForSelector(".mp-top");
    ok(await clientBar(page), "client view survives a reload");
    await leaveClient(page);
    ok(!(await clientBar(page)), "leaving client view");
    ok(await count(page, ".tbc") > 0, "TBC is back after client view");

    // locking ends client view
    await menuSwitch(page, "Show to a client");
    ok(!(await page.$("header.kit-head [data-part=lock]")), "client view: no Lock in the bar (language and leave only)");
    await page.evaluate(() => lockDown());   // the idle lock
    await unlock(page);
    ok(!(await clientBar(page)), "the next person does not inherit client view");
    ok(errors.length === 0, "client view: no script errors", errors);
    await ctx.close();
  }

  // ------------------------------------------- client view: the browser's Back stays in the catalogue's client view
  {
    const HOME = new URL("../", PAGE).href;
    const { ctx, page, errors } = await open(browser, { viewport: { width: 390, height: 844 } });
    await ctx.route(HOME, (r) => r.fulfill({ status: 200, contentType: "text/html", body: "<!DOCTYPE html><title>home</title><p id=home>the tools</p>" }));
    await unlock(page); await page.waitForSelector(".cards .card");
    // the reviewer's way: the home page, the catalogue, the selection, client view from the menu
    const fresh = async () => {
      await page.goto(HOME); await page.waitForSelector("#home");
      await page.goto(PAGE + "#/"); await page.waitForSelector(".cards .card");
      await page.evaluate(() => { location.hash = "#/selection"; }); await page.waitForFunction(() => document.querySelector(".sel-empty, .sel-row"));
      await openMenu(page);
      await page.click("#kit-menu [data-part=switches] [aria-label='Show to a client']"); await settle(page);
    };
    const back = async () => { await page.evaluate(() => history.back()); await page.waitForTimeout(350); };
    const where = () => page.evaluate(() => typeof S === "undefined" ? { home: true, url: location.href }
      : { url: location.href, client: !!S.client, bar: !!document.querySelector(".kit-client [data-part=leave]"), menu: document.querySelectorAll(".kit-burger, #kit-menu").length,
          out: [...document.querySelectorAll("body [href]")].map((n) => n.getAttribute("href")).filter((x) => !x.startsWith("#")).length, sheet: !!document.querySelector(".sheet") });
    const inClient = (w) => !w.home && w.url.startsWith(PAGE) && w.client && w.bar && w.menu === 0 && w.out === 0;
    await fresh();
    ok(inClient(await where()), "client Back: client view is on", await where());
    const seen = [];
    for (let i = 0; i < 3; i++) { await back(); seen.push(await where()); }
    ok(seen.every(inClient), "client Back ×3: still the catalogue's client view, no menu, nothing out", seen);
    // from an overlay opened in client view: Back closes it, then stays
    await page.evaluate(() => { location.hash = "#/list"; }); await page.waitForSelector(".cards .card");
    await page.click(".listbar .btn:has-text('Filters')"); await page.waitForSelector(".sheet");
    const seen2 = [];
    for (let i = 0; i < 3; i++) { await back(); seen2.push(await where()); }
    ok(!seen2[0].sheet && seen2.every(inClient), "client Back ×3 from the filters: the panel closes, then client view stays", seen2);
    // leaving by the button: one tap, and no step of history is left behind to hold staff in
    await page.click("header.kit-head [data-part=leave]"); await settle(page);
    let w = await where();
    ok(!w.client && w.menu === 1, "client Back: the leave button still leaves in one tap", w);
    await fresh();
    await page.click("header.kit-head [data-part=leave]"); await settle(page);
    await back(); w = await where();
    ok(!w.home && w.url === PAGE + "#/" && !w.client, "after leaving: Back goes to the step before the selection, not a copy of it", w);
    await back(); w = await where();
    ok(w.home, "after leaving: and Back again reaches the home page", w);
    // a reload in client view keeps the hold
    await page.goto(PAGE + "#/"); await page.waitForSelector(".cards .card");
    await openMenu(page); await page.click("#kit-menu [data-part=switches] [aria-label='Show to a client']"); await settle(page);
    await page.reload(); await page.waitForSelector(".kit-client");
    const seen3 = [];
    for (let i = 0; i < 3; i++) { await back(); seen3.push(await where()); }
    ok(seen3.every(inClient), "client Back ×3 after a reload: still client view", seen3);
    ok(errors.length === 0, "client Back: no script errors", errors);
    await ctx.close();
  }
};

// Report an error, and the owner's review of the reports.
//   node qa/test.js reports
const { ok, open, unlock, count, settle, PAGE, API, MODELS, quiet } = require("../page");

module.exports = async (browser) => {
  // ------------------------------------ a report, and its review
  {
    const { ctx, page, log, errors } = await open(browser);
    await unlock(page);
    const ring = MODELS.find((m) => m.retail_category === "ring" && m.colours && m.in_stock);
    await page.goto(PAGE + "#/model/" + ring.model_id); await page.waitForSelector(".mp-top");
    // report an error
    await page.click(".report-btn");
    ok(await page.isVisible(".sheet.report"), "the report panel opens");
    await page.click(".sheet.report button[type=submit]");
    ok((await page.textContent(".sheet.report .err")).includes("Say what is wrong"), "an empty report is refused");
    await page.selectOption("#rep-field", "metal_colour");
    await page.fill("#rep-msg", "This one is rose gold.");
    await page.click(".sheet.report button[type=submit]");
    await page.waitForSelector(".sheet.report", { state: "detached" });
    const rep = log.filter((x) => x.action === "report_create").at(-1);
    ok(rep && rep.field_key === "metal_colour" && rep.message === "This one is rose gold." && rep.model_id === ring.model_id, "the report reaches the API", rep);
    ok((await page.textContent("#toast")).includes("report is in"), "the report is thanked");
    await page.click(".report-btn"); await page.goBack(); await settle(page);
    ok(!(await page.isVisible(".sheet.report")), "back closes the report panel");
    ok(await page.isVisible(".mp-top"), "and stays on the model page");

    // the owner's review
    await page.goto(PAGE + "#/"); await page.waitForSelector(".reports-link");
    ok((await page.textContent(".reports-link")).includes("1"), "the start screen counts the open reports");
    await page.click(".reports-link"); await page.waitForSelector(".rep");
    ok(await count(page, ".rep") === 1, "the report is listed");
    ok((await page.textContent(".rep")).includes("rose gold"), "with what was said");
    await page.click(".rep button:has-text('Fixed')"); await page.waitForSelector(".empty");
    ok(await count(page, ".rep") === 0, "a fixed report leaves the open list");
    await page.click(".seg a:has-text('Fixed')"); await page.waitForSelector(".rep");
    ok(await page.isVisible(".rep button:has-text('Reopen')"), "a fixed report can be reopened");
    await page.click(".rep .rep-model"); await page.waitForSelector(".mp-top");
    ok((await page.evaluate(() => location.hash)).includes(ring.model_id), "a report leads to its model");
    quiet(errors, "the reports");
    await ctx.close();
  }

  // ------------------------------------ what is typed in a report is not lost without a question (once), and a lock asks nothing
  for (const [vw, dev] of [["desk", {}], ["iPad", { viewport: { width: 810, height: 1080 }, touch: true }]]) {
    const T = (s) => "typed report " + vw + ": " + s;
    const { ctx, page, log, errors } = await open(browser, dev);
    await unlock(page);
    const ring = MODELS.find((m) => m.retail_category === "ring" && m.colours && m.in_stock), url = PAGE + "#/model/" + ring.model_id;
    await page.goto(PAGE + "#/list"); await page.waitForSelector(".cards .card");
    await page.goto(url); await page.waitForSelector(".mp-top");
    const TEXT = "Zz the size is wrong";
    const asked = () => count(page, ".kit-confirm"), panel = () => count(page, ".sheet.report");
    const type = async () => { if (!(await panel())) await page.click("#report-btn"); await page.fill("#rep-msg", TEXT); await page.evaluate(() => document.querySelector("#rep-msg").setSelectionRange(3, 3)); };
    const answer = async (stay) => { await page.waitForTimeout(320); await page.click(stay ? ".kit-confirm [data-kit-cancel]" : ".kit-confirm [data-kit-ok]"); await settle(page); };
    const len = await page.evaluate(() => history.length);
    const WAYS = { Escape: () => page.keyboard.press("Escape"), "a tap beside it": () => page.mouse.click(60, 600), Close: () => page.click(".sheet.report header .btn"), Cancel: () => page.click(".sheet.report footer .btn:has-text('Cancel')"), Back: () => page.evaluate(() => history.back()) };
    for (const [name, go] of Object.entries(WAYS)) {
      // nothing typed, or only spaces: closes at once
      await page.click("#report-btn"); await page.fill("#rep-msg", "  "); await go(); await settle(page);
      ok(await asked() === 0 && await panel() === 0, T(name + ": nothing typed, no question"));
      await type(); await go(); await settle(page);
      ok(await asked() === 1 && await panel() === 1, T(name + " asks"), [await asked(), await panel()]);
      // a second and a third Back while it is open: the same question, the same page
      await page.evaluate(() => history.back()); await settle(page); await page.evaluate(() => history.back()); await settle(page);
      ok(await asked() === 1 && page.url() === url, T(name + ": Back while it asks: one question, the same page"), [await asked(), page.url()]);
      await answer(true);
      const kept = await page.evaluate(() => { const t = document.querySelector("#rep-msg"); return t && [t.value, document.activeElement === t, t.selectionStart].join(); });
      ok(await asked() === 0 && kept === TEXT + ",true,3", T(name + ", Stay: the text, the focus and the cursor are as they were"), kept);
      await go(); await settle(page); await answer(false);
      ok(await asked() === 0 && await panel() === 0 && page.url() === url && await page.evaluate(() => !S.report && !document.querySelector("#app").inert), T(name + ", Leave: closed, on the same page"));
      ok(await page.evaluate(() => document.activeElement.id) === "report-btn", T(name + ", Leave: the focus is on the report button"), await page.evaluate(() => document.activeElement.className));
    }
    ok(await page.evaluate(() => history.length) <= len + 1, T("the history has not grown but for one step ahead"), [len, await page.evaluate(() => history.length)]);
    ok(!log.some((x) => x.action === "report_create"), T("nothing was sent"));
    await page.goBack(); await page.waitForSelector(".cards .card");
    ok(page.url() === PAGE + "#/list", T("and Back then leaves the page as ever"), page.url());
    await page.goto(url); await page.waitForSelector(".mp-top");

    // a page drawn again behind the panel leaves the typing alone
    await type(); await page.evaluate(() => { window.__t = document.activeElement; render(); });
    ok(await page.evaluate(() => { const t = document.querySelector("#rep-msg"); return t === window.__t && document.activeElement === t && t.selectionStart === 3; }), T("the page drawn again: the text, the focus and the cursor stay"));
    // it does not go: said in the panel, nothing lost, and it is sent on the second try
    const fail = (route) => (JSON.parse(route.request().postData()).action === "report_create" ? route.fulfill({ status: 500, contentType: "application/json", headers: { "Access-Control-Allow-Origin": "*" }, body: JSON.stringify({ error: "Something went wrong on the server." }) }) : route.fallback());
    await page.route(API, fail); await page.click(".sheet.report button[type=submit]"); await page.waitForSelector(".sheet.report .err-panel");
    ok((await page.textContent(".sheet.report .err-panel")).includes("The report was not sent.") && await page.inputValue("#rep-msg") === TEXT && await count(page, ".sheet.report button[aria-disabled]") === 0, T("a report that did not go: the panel says so and keeps the text"));
    await page.unroute(API, fail);
    // sent while the question is open: the question goes with the panel
    let free; const gate = new Promise((r) => { free = r; });
    const slow = async (route) => { if (JSON.parse(route.request().postData()).action === "report_create") await gate; return route.fallback(); };
    await page.route(API, slow); await page.click(".sheet.report button[type=submit]");
    ok((await page.textContent(".sheet.report button[type=submit]")) === "Sending…" && await count(page, ".sheet.report .err-panel") === 0, T("sending"));
    await page.keyboard.press("Escape"); await settle(page);
    ok(await asked() === 1, T("closing while it is sent asks"));
    free(); await page.waitForSelector(".sheet.report", { state: "detached" }); await settle(page);
    ok(await asked() === 0 && (await page.textContent("#toast")).includes("report is in") && log.filter((x) => x.action === "report_create").length === 1 && page.url() === url && !(await page.evaluate(() => document.querySelector("#app").inert)), T("it went meanwhile: the panel and the question are gone, sent once"), log.filter((x) => x.action === "report_create").length);
    await page.unroute(API, slow);

    // Lock: no question, nothing left behind; the same while a question is open
    for (const open2 of [false, true]) {
      await type(); if (open2) { await page.keyboard.press("Escape"); await settle(page); }
      await page.evaluate(() => lockDown()); await settle(page);
      ok(await asked() === 0 && await panel() === 0 && await page.evaluate(() => S.locked && !S.report && !kitLayerOpen()), T("a lock " + (open2 ? "over the question" : "with typing") + " asks nothing"));
      await unlock(page); await page.goto(url); await page.waitForSelector(".mp-top");
    }
    // Russian
    await page.evaluate(() => setLang("ru")); await page.click("#report-btn"); await page.click(".sheet.report button[type=submit]");
    ok((await page.textContent("#rep-err")) === "Опишите, что не так." && await page.getAttribute("#rep-msg", "aria-invalid") === "true" && await page.evaluate(() => document.activeElement.id) === "rep-msg", T("Russian: an empty report, said under the field"));
    await page.fill("#rep-msg", "Зз размер"); await page.keyboard.press("Escape"); await settle(page);
    ok((await page.textContent("#rep-err")) === "" && /^Закрыть без сохранения\?/.test(await page.textContent(".kit-confirm")) && !/[a-z]{3}/i.test((await page.textContent(".kit-confirm")).replace(/[а-яё]/gi, "")), T("Russian: the question"), await page.textContent(".kit-confirm"));
    await answer(false);
    quiet(errors, T("all of it"));
    await ctx.close();
  }

  // ------------------------------------ a double tap on a report's button counts once
  {
    const { ctx, page, log, errors } = await open(browser);
    await unlock(page);
    const id = MODELS[0].model_id, sent = () => log.filter((x) => x.action === "report_close").length;
    await page.evaluate(async (m) => { for (const t of ["one", "two", "three"]) await call("report_create", { model_id: m, variant_id: null, field_key: null, message: "Zz double " + t }); await loadRef(); }, id);
    await page.goto(PAGE + "#/reports"); await page.waitForSelector(".rep");
    for (const word of ["Fixed", "Not an error"]) {
      const was = sent(), left = await page.evaluate(() => S.ref.open_reports);
      await page.evaluate((w) => { const b = [...document.querySelectorAll(".rep")][0].querySelectorAll("button"); const n = [...b].find((x) => x.textContent === w); n.click(); n.click(); [...b].find((x) => x !== n).click(); }, word);
      await page.waitForTimeout(300);
      ok(sent() === was + 1 && await page.evaluate(() => S.ref.open_reports) === left - 1, `a double tap on ${word}: sent once, counted once`, [sent() - was, left, await page.evaluate(() => S.ref.open_reports)]);
    }
    // one that did not go can be pressed again
    const fail = (route) => (JSON.parse(route.request().postData()).action === "report_close" ? route.fulfill({ status: 500, contentType: "application/json", headers: { "Access-Control-Allow-Origin": "*" }, body: JSON.stringify({ error: "Busy." }) }) : route.fallback());
    await page.route(API, fail); await page.click(".rep button:has-text('Fixed') >> nth=0"); await page.waitForSelector("#toast.show.err"); await page.unroute(API, fail);
    const was = sent(); await page.click(".rep button:has-text('Fixed') >> nth=0"); await page.waitForTimeout(300);
    ok(sent() === was + 1, "a report that did not close can be closed again", sent() - was);
    ok(errors.length === 0, "a double tap: no script errors", errors);
    await ctx.close();
  }
};

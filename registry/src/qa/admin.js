// Admin.
// One of the files qa/test.js runs; alone:  node qa/test.js admin
const { mock, check, norm, CF, yes, no, cfInfo, rowsAre, setup, login, shot, niceDay } = require("./lib");

module.exports = async (run, browser) => {
  // ------------------------------------------------------------------ admin
  await run("admin", async () => {
    const a = await setup(browser, { width: 1024, height: 768 }, { login: false });
    await login(a.page, "rep");
    await a.page.waitForSelector("#screen-sale");
    check("admin: no tab without manage", !(await a.page.$("a.kit-tab[href='#/admin']")));
    await a.page.evaluate(() => { location.hash = "#/admin"; });
    await a.page.waitForTimeout(200);
    check("admin: the screen holds no switch without manage", !(await a.page.$("#mode-live")) && !(await a.page.$("#clear-training")));
    await a.ctx.close();

    const { ctx, page, errors } = await setup(browser, { width: 1024, height: 768 });
    await page.click("a.kit-tab[href='#/admin']");
    await page.waitForSelector("#screen-admin #mode-live");
    check("admin: training now", (await page.getAttribute("#mode-training", "aria-pressed")) === "true");
    check("admin: no go-live date yet", /not yet/i.test(await page.textContent("#go-live")));
    // a test sale and a suspended test sale, to clear
    const tok = await page.evaluate(() => JSON.parse(sessionStorage.getItem("sales_session")).token);
    const p = mock.state.pieces.find((x) => x.serial === "ZZ.00.30001");
    mock.handle({ action: "post", token: tok, expect_mode: "training", sale: { walk_in: true, seller: "Zz Rep A.", lines: [{ piece_id: p.piece_id, price_uzs: 31500000 }],
      payments: [{ method: "cash", amount: 31500000 }] } });
    const w = mock.state.pieces.find((x) => x.serial === "ZZ.00.40001");
    mock.handle({ action: "suspend", token: tok, expect_mode: "training", sale: { lines: [{ piece_id: w.piece_id, price_uzs: 245000000 }] } });
    await page.click("#clear-training");
    const ki = await cfInfo(page);
    check("admin: clear asks on the kit's confirm, same words, Clear them on a danger button, Cancel focused, no list", ki.title === "Clear every test sale?" &&
      ki.text.includes("Deletes every test ticket and every suspended test sale. Real (Live) sales are never touched.") && ki.text.includes("This cannot be undone.") &&
      ki.ok === "Clear them" && ki.danger && ki.focus && ki.rows.length === 0, JSON.stringify(ki));
    await no(page);
    check("admin: Cancel clears nothing", !mock.state.calls.some((c) => c.action === "clear_training") && !(await page.$("#clear-result")));
    await page.click("#clear-training");
    await yes(page);
    await page.waitForSelector("#clear-result");
    const cr = norm(await page.textContent("#clear-result"));
    check("admin: clear test sales shows what was cleared", /1 test ticket\b/.test(cr) && /1 suspended test sale\b/.test(cr), cr);
    await shot(page, "admin-1024x768");
    await page.click("#mode-live");
    const li = await cfInfo(page);
    check("admin: Live asks on the kit's confirm, Go Live on a danger button, Cancel focused", li.title === "Switch the till to Live?" && li.ok === "Go Live" && li.danger && li.focus, JSON.stringify(li));
    check("admin: Live's list of changes: the till mode, Training → Live", rowsAre(li, [["Till mode", "Training", "Live"]]), JSON.stringify(li.rows));
    const txt = norm(await page.textContent(CF));
    check("admin: Live asks to confirm and says what Live means", /real/i.test(txt) && /sold/i.test(txt) && /CRM/.test(txt), txt);
    await no(page);
    check("admin: saying no keeps training", !!(await page.$(".training-band")) && mock.state.mode === "training");
    await page.click("#mode-live");
    await yes(page);
    await page.waitForSelector(".training-band", { state: "detached" });
    check("admin: Live removes the TRAINING banner", mock.state.mode === "live" && !(await page.$(".training-band")));
    await page.waitForFunction((d) => (document.querySelector("#go-live") || {}).textContent.includes(d), niceDay(mock.tkDate(0))).catch(() => {});
    check("admin: the go-live date is shown", (await page.textContent("#go-live")).includes(niceDay(mock.tkDate(0))),
      await page.textContent("#go-live"));
    await page.click("a.kit-tab[href='#/tickets']");
    await page.waitForSelector("#screen-tickets tr.tk-row");
    check("admin: Live → no test-sales option in the ticket list", !(await page.$$eval("#tk-source option", (os) => os.map((o) => o.value))).includes("training"));
    check("admin: no script errors", errors.length === 0, errors.join(" | "));
    await ctx.close();
  });
};

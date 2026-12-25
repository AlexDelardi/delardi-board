// The Task tracker's checks: typed and not saved: every way out asks once. (node qa/test.js unsaved)
const { mock, yes, no, cfInfo, check, setup, gates, handedOver, loaded, callsOf, go } = require("./lib");

module.exports = async (run, browser) => {
  // ---- unsaved typing (ui/unsaved.js): the task form with a changed value asks once on every way out
  await run("unsaved typing", async () => {
    const { ctx, page, errors } = await setup(browser, { width: 1024, height: 768 }, { pass: "rep" });
    const unloadPrevented = () => page.evaluate(() => { const e = new Event("beforeunload", { cancelable: true }); window.dispatchEvent(e); return e.defaultPrevented; });
    // a click is sent to the element itself, as Enter on it with the keyboard would
    const tap = (sel) => page.evaluate((s) => document.querySelector(s).click(), sel);
    const confirms = () => page.evaluate(() => document.querySelectorAll(".kit-confirm").length);
    const open = async () => { await page.click("ul[data-group=overdue] .task-open"); await page.waitForSelector("#task-form"); };
    const kitQ = (i) => i.n === 1 && i.title === "Leave without saving?" && i.ok === "Leave" && i.cancel === "Stay" && i.focus;
    await open();
    check("unsaved: nothing typed: beforeunload is not prevented", (await unloadPrevented()) === false);
    await tap("#tab-team"); await page.waitForTimeout(150);
    check("unsaved: nothing typed: a tab goes at once", (await confirms()) === 0 && (await page.evaluate(() => location.hash)) === "#/team");
    await go(page, "#/my");
    if (!(await page.$("#task-form"))) await open();
    const place = await page.evaluate(() => location.hash);
    check("unsaved: the open task has its address", /^#\/my\/[0-9a-f-]{36}$/.test(place), place);
    const was = await page.inputValue("#t-title");
    await page.fill("#t-title", was + " Zz");
    check("unsaved: a changed title: beforeunload is prevented", (await unloadPrevented()) === true);
    await page.fill("#t-title", was);
    check("unsaved: typed back to what was loaded: not dirty (by value)", (await unloadPrevented()) === false);
    await page.fill("#t-title", "Zz typed");
    await page.focus("#t-title");
    // the tool's tab: asks once (a double tap gives one question); Stay keeps the text, the focus and the address
    await page.evaluate(() => { const a = document.querySelector("#tab-team"); a.click(); a.click(); });
    const q1 = await cfInfo(page);
    check("unsaved: a tab asks once, with the kit's question", kitQ(q1) && (await confirms()) === 1, q1);
    await no(page);
    check("unsaved: Stay on a tab keeps the text, the focus and the address", (await page.inputValue("#t-title")) === "Zz typed" && (await page.evaluate(() => document.activeElement && document.activeElement.id)) === "t-title" && (await page.evaluate(() => location.hash)) === place);
    // the wordmark, a tool in the burger, a section in the burger, Lock: each asks once; Stay stays
    for (const [name, how] of [["the wordmark", async () => tap("header.kit-head .kit-brand")],
      ["a tool in the burger", async () => { await tap("header.kit-head .kit-burger"); await page.waitForSelector("#kit-menu"); await tap('#kit-menu [data-kit-key^="tool:"]'); }],
      ["a section in the burger", async () => { await tap("header.kit-head .kit-burger"); await page.waitForSelector("#kit-menu"); await tap('#kit-menu [data-kit-key="sec:1"]'); }],
      ["Lock", async () => tap("header.kit-head [data-part=lock]")]]) {
      await how();
      const q = await cfInfo(page);
      check("unsaved: " + name + " asks once", kitQ(q), q);
      await no(page);
      check("unsaved: Stay on " + name + " keeps the text and the place", (await page.inputValue("#t-title")) === "Zz typed" && (await page.evaluate(() => location.hash)) === place && (await gates(page)).length === 0);
    }
    // opening another task asks too
    await page.evaluate(() => { openTask(tasksHere().find((t) => t.task_id !== S.panel.task.task_id).task_id); });
    check("unsaved: opening another task asks once", kitQ(await cfInfo(page)));
    await no(page);
    check("unsaved: Stay keeps the task being typed in", (await page.inputValue("#t-title")) === "Zz typed");
    // the open task's own ways out: another row of the list beside it, Close, Escape; each asks once, Stay keeps the panel and the text
    const other = () => page.click("#screen-my .task:not(.is-open) .task-open");
    for (const [name, how] of [["another row", other], ["Close", () => page.click("#panel-close")],
      ["Escape", async () => { await page.focus("#t-title"); await page.keyboard.press("Escape"); }]]) {
      await how();
      const q = await cfInfo(page);
      check("unsaved: " + name + " asks once", kitQ(q) && (await confirms()) === 1, q);
      await no(page);
      check("unsaved: Stay on " + name + " keeps the panel and the text", !!(await page.$("#task-panel")) && (await page.inputValue("#t-title")) === "Zz typed");
    }
    // Leave on a section: the typing is dropped, the panel closes, the section shows; nothing is saved
    await tap("header.kit-head .kit-burger"); await page.waitForSelector("#kit-menu"); await tap('#kit-menu [data-kit-key="sec:1"]');
    await cfInfo(page); await yes(page);
    await page.waitForFunction(() => location.hash === "#/team");
    await page.waitForTimeout(100);
    check("unsaved: Leave on a section goes there and drops the typing", !(await page.$("#task-panel")) && callsOf("save").length === 0 && (await confirms()) === 0);
    check("unsaved: after Leave nothing is dirty", (await unloadPrevented()) === false);
    // Leave on a tab
    await go(page, "#/my");
    await open(); await page.fill("#t-title", "Zz typed");
    await tap("#tab-done"); await cfInfo(page); await yes(page);
    await page.waitForFunction(() => location.hash === "#/done");
    await page.waitForTimeout(100);
    check("unsaved: Leave on a tab goes there and drops the typing", !(await page.$("#task-panel")) && (await unloadPrevented()) === false && (await confirms()) === 0);
    // Leave on another row: that task opens in its place, nothing is saved
    await go(page, "#/my");
    await open(); await page.fill("#t-title", "Zz typed");
    const typedIn = await page.evaluate(() => S.panel.id);
    await other(); await cfInfo(page); await yes(page);
    await page.waitForFunction((id) => S.panel && S.panel.task && S.panel.id !== id && document.querySelector("#t-title"), typedIn);
    check("unsaved: Leave on another row opens that task and saves nothing", callsOf("save").length === 0 && (await unloadPrevented()) === false && (await confirms()) === 0 && (await page.inputValue("#t-title")) !== "Zz typed");
    await page.click("#panel-close"); await page.waitForSelector("#task-panel", { state: "detached" });
    // the browser's Back: Stay keeps address and history; Leave goes back where Back would have gone, in one Back
    await go(page, "#/my");
    await open(); await page.fill("#t-title", "Zz typed"); await page.waitForTimeout(50);
    const before = await page.evaluate(() => ({ hash: location.hash, len: history.length }));
    await page.goBack().catch(() => {});
    check("unsaved: Back asks once", kitQ(await cfInfo(page)));
    await no(page); await page.waitForTimeout(100);
    const afterStay = await page.evaluate(() => ({ hash: location.hash, len: history.length }));
    check("unsaved: Stay on Back keeps the address, the history and the text", afterStay.hash === before.hash && afterStay.len === before.len && (await page.inputValue("#t-title")) === "Zz typed", { before, afterStay });
    await page.goBack().catch(() => {});
    await cfInfo(page); await yes(page);
    await page.waitForFunction(() => location.hash === "#/my");              // one Back from an open task: its list
    await page.waitForTimeout(150);
    check("unsaved: Leave on Back goes where one Back would have gone and drops the typing", !(await page.$("#task-panel")) && (await confirms()) === 0 && (await unloadPrevented()) === false);
    // a change made by a click alone (a Priority button): Back asks all the same
    await go(page, "#/my");
    await open();
    const prio = () => page.$eval("#t-priority [aria-pressed=true]", (n) => n.getAttribute("data-v"));
    const prio0 = await prio();
    await page.click("#t-priority [aria-pressed=false]");
    await page.waitForFunction((v) => { const n = document.querySelector("#t-priority [aria-pressed=true]"); return n && n.getAttribute("data-v") !== v; }, prio0);
    check("unsaved: a Priority button (a click alone) makes the task dirty", (await unloadPrevented()) === true);
    // the guard step is added a moment after the click (a timer); wait for it, as a person would be slower than that
    await page.waitForFunction(() => !!(history.state && history.state.kitUnsavedGuard));
    const beforePrio = await page.evaluate(() => ({ hash: location.hash, len: history.length }));
    await page.goBack().catch(() => {});
    check("unsaved: after a Priority button, Back asks once", kitQ(await cfInfo(page)));
    await no(page); await page.waitForTimeout(100);
    const afterPrio = await page.evaluate(() => ({ hash: location.hash, len: history.length }));
    check("unsaved: Stay on Back after a Priority button keeps the address, the history and the choice", afterPrio.hash === beforePrio.hash && afterPrio.len === beforePrio.len && (await prio()) !== prio0, { beforePrio, afterPrio });
    await page.goBack().catch(() => {});
    await cfInfo(page); await yes(page);
    await page.waitForFunction(() => location.hash === "#/my");
    await page.waitForTimeout(150);
    check("unsaved: Leave on Back after a Priority button goes back, closes the panel, saves nothing", !(await page.$("#task-panel")) && (await confirms()) === 0 && (await unloadPrevented()) === false && callsOf("save").length === 0);
    // after a save nothing asks; after a failed save it still asks
    await go(page, "#/my");
    await open(); await page.fill("#t-title", "Zz failed save");
    mock.failNext = "save";
    await page.click("#panel-save");
    await page.waitForSelector("#panel-err:not([hidden])");
    check("unsaved: after a failed save it is still dirty", (await unloadPrevented()) === true);
    await tap("#tab-team");
    check("unsaved: after a failed save a tab still asks", kitQ(await cfInfo(page)));
    await no(page);
    await page.click("#panel-save");
    await page.waitForSelector("#task-panel", { state: "detached" });
    check("unsaved: after a save nothing is dirty", (await unloadPrevented()) === false);
    await tap("#tab-team"); await page.waitForTimeout(150);
    check("unsaved: after a save a tab goes at once", (await confirms()) === 0 && (await page.evaluate(() => location.hash)) === "#/team");
    // Leave on Lock: locked, nothing saved
    await go(page, "#/my");
    await open(); await page.fill("#t-title", "Zz typed");
    const saves = callsOf("save").length;
    await tap("header.kit-head [data-part=lock]"); await cfInfo(page); await yes(page);
    await handedOver(page);
    check("unsaved: Leave on Lock locks and saves nothing", callsOf("save").length === saves && (await unloadPrevented()) === false);
    check("unsaved: no script errors", errors.length === 0, errors);
    await ctx.close();
  });
};

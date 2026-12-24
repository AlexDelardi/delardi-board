// The checks of unsaved typing: every way out asks. Run through qa/test.js: node qa/test.js unsaved
"use strict";
const { mock, check, BUILT, setup, gates, handedOver, loaded, callsOf, confirmOk } = require("./lib");

module.exports = async (run, browser) => {
  // The tool's own confirm box (it had no caller) is gone: a yes / no question would be the kit's kitConfirm.
  await run("kit confirm", async () => {
    check("kit confirm: the built page has no confirm box of its own", !BUILT.includes("confirm-dialog") && !BUILT.includes("function confirmBox") && BUILT.includes("function kitConfirm("));
  });
  // ---- unsaved typing (ui/unsaved.js): the month's inputs with a changed figure, and the Correct ticket sheet
  await run("unsaved typing", async () => {
    const { ctx, page, errors } = await setup(browser, { width: 1024, height: 768 }, { hash: "#/inputs" });
    const CF = ".kit-confirm";
    const yes = async () => { await page.waitForSelector(CF + " [data-kit-ok]"); await page.waitForTimeout(350); await page.click(CF + " [data-kit-ok]"); };
    const no = async () => { await page.waitForSelector(CF + " [data-kit-cancel]"); await page.click(CF + " [data-kit-cancel]"); await page.waitForSelector(CF, { state: "detached" }); };
    const q = async () => { await page.waitForSelector(CF); return page.evaluate(() => { const d = document.querySelector(".kit-confirm"), t = (n) => (n ? n.textContent : "").replace(/\s+/g, " ").trim();
      return { n: document.querySelectorAll(".kit-confirm").length, title: t(d.querySelector(".kit-dlg-title")), ok: t(d.querySelector("[data-kit-ok]")), cancel: t(d.querySelector("[data-kit-cancel]")), focus: document.activeElement === d.querySelector("[data-kit-cancel]") }; }); };
    const kitQ = (i) => i.n === 1 && i.title === "Leave without saving?" && i.ok === "Leave" && i.cancel === "Stay" && i.focus;
    const unloadPrevented = () => page.evaluate(() => { const e = new Event("beforeunload", { cancelable: true }); window.dispatchEvent(e); return e.defaultPrevented; });
    const confirms = () => page.evaluate(() => document.querySelectorAll(".kit-confirm").length);
    const tap = (sel) => page.evaluate((s) => document.querySelector(s).click(), sel);
    const hash = () => page.evaluate(() => location.hash);
    const val = (sel) => page.$eval(sel, (n) => n.value);
    await page.waitForSelector("#in-plan");
    await page.click("#in-month-prev");
    await page.waitForFunction(() => S.inMonth === "2031-10" && document.querySelector("#in-plan") && document.querySelector("#in-plan").value !== "");
    check("unsaved: nothing typed: beforeunload is not prevented", (await unloadPrevented()) === false);
    await page.click("#in-add");
    check("unsaved: an empty seller row added: nothing typed yet", (await unloadPrevented()) === false);
    await page.fill("#in-plan", "1");
    check("unsaved: a changed figure: beforeunload is prevented", (await unloadPrevented()) === true);
    await page.fill("#in-plan", "200000000");
    check("unsaved: typed back to what was loaded: not dirty (by value)", (await unloadPrevented()) === false);
    await page.fill("#in-plan", "Zz 1");
    await page.focus("#in-plan");
    // a tab (two fast taps: one question), the month switch, the wordmark, a tool and a section in the burger, Lock
    for (const [name, how] of [["a tab", () => page.evaluate(() => { const a = document.querySelector("#tab-month"); a.click(); a.click(); })],
      ["the month switch", () => tap("#in-month-next")],
      ["the month list", () => page.selectOption("#in-month-select", "2031-11")],
      ["the wordmark", () => tap("header.kit-head .kit-brand")],
      ["a tool in the burger", async () => { await tap("header.kit-head .kit-burger"); await page.waitForSelector("#kit-menu"); await tap('#kit-menu [data-kit-key^="tool:"]'); }],
      ["a section in the burger", async () => { await tap("header.kit-head .kit-burger"); await page.waitForSelector("#kit-menu"); await tap('#kit-menu [data-kit-key="sec:0"]'); }],
      ["Lock", () => tap("header.kit-head [data-part=lock]")]]) {
      await how();
      const i = await q();
      check("unsaved: " + name + " asks once", kitQ(i) && (await confirms()) === 1, JSON.stringify(i));
      await no();
      check("unsaved: Stay on " + name + " keeps the figure, the month and the place", (await val("#in-plan")) === "Zz 1" && (await val("#in-month-select")) === "2031-10"
        && (await page.evaluate(() => S.inMonth)) === "2031-10" && (await hash()) === "#/inputs" && (await gates(page)).length === 0);
    }
    check("unsaved: Stay gives the focus back to the figure", (await page.evaluate(() => document.activeElement && document.activeElement.id)) === "in-plan");
    // Leave on the month switch: the other month, the typing dropped
    await tap("#in-month-next"); await q(); await yes();
    await page.waitForFunction(() => S.inMonth === "2031-11");
    await page.waitForTimeout(100);
    check("unsaved: Leave on the month switch goes to that month and drops the typing", (await unloadPrevented()) === false && callsOf("save_month").length === 0);
    await page.click("#in-month-prev");
    await page.waitForFunction(() => S.inMonth === "2031-10" && document.querySelector("#in-plan") && document.querySelector("#in-plan").value !== "");
    check("unsaved: the month comes back as it is on file", (await val("#in-plan")) === "200000000");
    // Leave on a tab
    await page.fill("#in-plan", "Zz 1");
    await tap("#tab-month"); await q(); await yes();
    await page.waitForFunction(() => location.hash === "#/month"); await page.waitForTimeout(100);
    check("unsaved: Leave on a tab goes there, drops the typing, saves nothing", (await unloadPrevented()) === false && callsOf("save_month").length === 0 && (await confirms()) === 0);
    // the browser's Back
    await page.click("#tab-inputs"); await page.waitForSelector("#in-plan");
    await page.waitForFunction(() => S.inMonth === "2031-10" && document.querySelector("#in-plan").value !== "");
    await page.fill("#in-plan", "Zz 2"); await page.waitForTimeout(50);
    const before = await page.evaluate(() => ({ hash: location.hash, len: history.length }));
    await page.goBack().catch(() => {});
    check("unsaved: Back asks once", kitQ(await q()));
    await no(); await page.waitForTimeout(100);
    const afterStay = await page.evaluate(() => ({ hash: location.hash, len: history.length }));
    check("unsaved: Stay on Back keeps the address, the history and the figure", afterStay.hash === before.hash && afterStay.len === before.len && (await val("#in-plan")) === "Zz 2", JSON.stringify({ before, afterStay }));
    await page.goBack().catch(() => {});
    await q(); await yes();
    await page.waitForFunction(() => location.hash === "#/month"); await page.waitForTimeout(150);
    check("unsaved: Leave on Back goes where one Back would have gone and drops the typing", (await confirms()) === 0 && (await unloadPrevented()) === false);
    // a failed save still asks, a saved one does not
    await page.click("#tab-inputs"); await page.waitForSelector("#in-plan");
    await page.waitForFunction(() => S.inMonth === "2031-10" && document.querySelector("#in-plan").value !== "");
    await page.fill("#in-plan", "210 000 000");
    mock.failNext = "save_month";
    await page.click("#in-save"); await confirmOk(page);          // the store target changed: Save is confirmed first
    await page.waitForFunction(() => !document.querySelector("#in-err").hidden && !document.querySelector("#in-save").disabled);
    check("unsaved: after a failed save it is still dirty", (await unloadPrevented()) === true);
    await tap("#tab-month");
    check("unsaved: after a failed save a tab still asks", kitQ(await q()));
    await no();
    await page.click("#in-save"); await confirmOk(page);
    await page.waitForFunction(() => S.doc.inputs.plan_uzs === 210000000 && document.querySelector("#in-save") && !document.querySelector("#in-save").disabled);
    check("unsaved: after a save nothing is dirty", (await unloadPrevented()) === false);
    await tap("#tab-month"); await page.waitForTimeout(150);
    check("unsaved: after a save a tab goes at once", (await confirms()) === 0 && (await hash()) === "#/month");
    // the Correct ticket sheet
    await page.waitForSelector("#tickets .tk-correct");
    await page.click('#tickets tr[data-id$="01"] .tk-correct'); await page.waitForSelector("#tk-form");
    check("unsaved: the sheet with nothing typed: not dirty", (await unloadPrevented()) === false);
    await page.click("#tk-cancel"); await page.waitForTimeout(100);
    check("unsaved: the sheet with nothing typed: Cancel closes at once", (await confirms()) === 0 && !(await page.$("#tk-dialog")));
    await page.click('#tickets tr[data-id$="01"] .tk-correct'); await page.waitForSelector("#tk-form");
    await page.fill("#tk-note", "Zz why");
    check("unsaved: the sheet with a note typed: beforeunload is prevented", (await unloadPrevented()) === true);
    await page.focus("#tk-note");
    for (const [name, how] of [["its Close", () => page.click("#tk-dialog-close")], ["its scrim", () => page.mouse.click(10, 10)],
      ["a tab", () => tap("#tab-year")], ["Lock", () => tap("header.kit-head [data-part=lock]")]]) {
      await how();
      check("unsaved: the sheet: " + name + " asks once", kitQ(await q()));
      await no();
      check("unsaved: the sheet: Stay on " + name + " keeps it and the note", !!(await page.$("#tk-dialog")) && (await val("#tk-note")) === "Zz why" && (await hash()) === "#/month");
    }
    await page.click("#tk-dialog-close"); await q(); await yes();
    await page.waitForFunction(() => !document.querySelector("#tk-dialog"));
    check("unsaved: the sheet: Leave closes it and sends nothing", callsOf("mark_ticket").length === 0 && (await unloadPrevented()) === false);
    // Cancel is the explicit discard: with a note typed it closes at once, sends nothing, asks nothing
    await page.click('#tickets tr[data-id$="01"] .tk-correct'); await page.waitForSelector("#tk-form");
    await page.fill("#tk-note", "Zz why");
    await page.click("#tk-cancel"); await page.waitForTimeout(100);
    check("unsaved: the sheet: Cancel with a note typed closes at once, sends nothing, no question", (await confirms()) === 0 && !(await page.$("#tk-dialog"))
      && callsOf("mark_ticket").length === 0 && (await unloadPrevented()) === false);
    // Escape closes the sheet like its Close: at once with nothing typed, through the unsaved question otherwise
    const sheetCalls = callsOf("mark_ticket").length;
    await page.click('#tickets tr[data-id$="01"] .tk-correct'); await page.waitForSelector("#tk-form");
    check("escape: the focus goes into the sheet when it opens", await page.evaluate(() => document.activeElement === document.querySelector("#tk-dialog .modal")));
    await page.keyboard.press("Escape"); await page.waitForTimeout(100);
    check("escape: with nothing typed the sheet closes at once, asks nothing, sends nothing", !(await page.$("#tk-dialog")) && (await confirms()) === 0 && callsOf("mark_ticket").length === sheetCalls);
    check("escape: the focus goes back to the Correct button that opened the sheet", await page.evaluate(() => document.activeElement === document.querySelector('#tickets tr[data-id$="01"] .tk-correct')));
    await page.click('#tickets tr[data-id$="01"] .tk-correct'); await page.waitForSelector("#tk-form");
    await page.fill("#tk-note", "Zz why");
    await page.keyboard.press("Escape");
    check("escape: with a note typed it asks once", kitQ(await q()));
    await page.keyboard.press("Escape");
    await page.waitForSelector(CF, { state: "detached" }); await page.waitForTimeout(100);
    check("escape: Escape in the question means Stay: the sheet and the note are kept, and no second question opens", !!(await page.$("#tk-dialog")) && (await val("#tk-note")) === "Zz why" && (await confirms()) === 0);
    await page.focus("#tk-basis");
    await page.keyboard.press("Escape"); await page.waitForTimeout(100);
    check("escape: on a list of choices the key is the list's: the sheet stays and nothing is asked", !!(await page.$("#tk-dialog")) && (await confirms()) === 0);
    await page.focus("#tk-note");
    await page.keyboard.press("Escape"); await q(); await yes();
    await page.waitForFunction(() => !document.querySelector("#tk-dialog"));
    check("escape: Leave closes the sheet and sends nothing", callsOf("mark_ticket").length === sheetCalls && (await unloadPrevented()) === false);
    await page.keyboard.press("Escape"); await page.waitForTimeout(100);
    check("escape: with no sheet open the key does nothing", (await confirms()) === 0 && (await hash()) === "#/month" && !!(await page.$("#tickets")));
    // Back with the sheet typed in
    await page.click('#tickets tr[data-id$="01"] .tk-correct'); await page.waitForSelector("#tk-form");
    await page.fill("#tk-note", "Zz why"); await page.waitForTimeout(50);
    await page.goBack().catch(() => {});
    check("unsaved: the sheet: Back asks once", kitQ(await q()));
    await yes(); await page.waitForTimeout(200);
    check("unsaved: the sheet: Leave on Back closes it", !(await page.$("#tk-dialog")) && callsOf("mark_ticket").length === 0 && (await confirms()) === 0 && (await unloadPrevented()) === false);
    // a refused correction keeps it dirty
    await page.evaluate(() => { location.hash = "#/month"; }); await page.waitForSelector("#tickets .tk-correct");
    await page.click('#tickets tr[data-id$="01"] .tk-correct'); await page.waitForSelector("#tk-form");
    await page.fill("#tk-client", "nope"); await page.click("#tk-save");
    await page.waitForFunction(() => !document.querySelector("#tk-err").hidden);
    check("unsaved: the sheet: after a refused save it is still dirty", (await unloadPrevented()) === true);
    await page.fill("#tk-client", ""); await page.fill("#tk-note", "Zz why"); await page.click("#tk-save");
    await page.waitForFunction(() => !document.querySelector("#tk-dialog"));
    check("unsaved: the sheet: after a save nothing is dirty", (await unloadPrevented()) === false);
    // a change made by a click alone (Remove a seller): Back asks all the same
    const saves0 = callsOf("save_month").length;
    await page.click("#tab-inputs"); await page.waitForSelector("#in-plan");
    await page.waitForFunction(() => S.inMonth === "2031-10" && document.querySelector("#in-plan").value !== "");
    const sellers = () => page.evaluate(() => document.querySelectorAll("#in-split .in-p-remove").length);
    const n0 = await sellers();
    await page.click("#in-split .in-p-remove");
    await page.waitForFunction((n) => document.querySelectorAll("#in-split .in-p-remove").length === n - 1, n0);
    check("unsaved: Remove a seller (a click alone) makes the inputs dirty", n0 > 0 && (await unloadPrevented()) === true, String(n0));
    // the guard step is added a moment after the click (a timer); wait for it, as a person would be slower than that
    await page.waitForFunction(() => !!(history.state && history.state.kitUnsavedGuard));
    const beforeRm = await page.evaluate(() => ({ hash: location.hash, len: history.length }));
    await page.goBack().catch(() => {});
    check("unsaved: after Remove a seller, Back asks once", kitQ(await q()));
    await no(); await page.waitForTimeout(100);
    const afterRm = await page.evaluate(() => ({ hash: location.hash, len: history.length }));
    check("unsaved: Stay on Back after Remove keeps the address, the history and the removal", afterRm.hash === beforeRm.hash && afterRm.len === beforeRm.len && (await sellers()) === n0 - 1, JSON.stringify({ beforeRm, afterRm }));
    await page.goBack().catch(() => {});
    await q(); await yes();
    await page.waitForFunction(() => location.hash === "#/month"); await page.waitForTimeout(150);
    check("unsaved: Leave on Back after Remove goes back and drops the removal", (await confirms()) === 0 && (await unloadPrevented()) === false && callsOf("save_month").length === saves0);
    await page.click("#tab-inputs"); await page.waitForSelector("#in-plan");
    await page.waitForFunction(() => S.inMonth === "2031-10" && document.querySelector("#in-plan").value !== "");
    check("unsaved: the removed seller is back as on file", (await sellers()) === n0);
    await page.click("#tab-month"); await page.waitForFunction(() => location.hash === "#/month");
    // Leave on Lock from the inputs: locked, nothing saved
    await page.click("#tab-inputs"); await page.waitForSelector("#in-plan");
    await page.fill("#in-plan", "Zz 3");
    const saves = callsOf("save_month").length;
    await tap("header.kit-head [data-part=lock]"); await q(); await yes();
    await handedOver(page);
    check("unsaved: Leave on Lock locks and saves nothing", callsOf("save_month").length === saves && (await unloadPrevented()) === false);
    check("unsaved: no script errors", errors.length === 0, errors.join(" | "));
    await ctx.close();
  });
};

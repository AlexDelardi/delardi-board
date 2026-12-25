// Typed and not saved: every way out asks. (Run by qa/test.js.)
const { mock, yes, no, cfInfo, check, setup, gates, handedOver, loaded, callsOf, go, person, openCard } = require("./lib");

module.exports = async (run, browser) => {
  // ---- unsaved typing (ui/unsaved.js): the person form with a changed value, and a device name being typed
  await run("unsaved typing", async () => {
    const { ctx, page, errors } = await setup(browser, { width: 1280, height: 800 });
    const unloadPrevented = () => page.evaluate(() => { const e = new Event("beforeunload", { cancelable: true }); window.dispatchEvent(e); return e.defaultPrevented; });
    // a click sent to the element itself, as Enter on it with the keyboard would
    const tap = (sel) => page.evaluate((s) => document.querySelector(s).click(), sel);
    const confirms = () => page.evaluate(() => document.querySelectorAll(".kit-confirm").length);
    const kitQ = (i) => i.n === 1 && i.title === "Leave without saving?" && i.ok === "Leave" && i.cancel === "Stay" && i.focus;
    const hash = () => page.evaluate(() => location.hash), nina = "#/people/" + person("Zz Nina New").person_id;
    await go(page, "#/people");
    await openCard(page, "Zz Nina New");
    check("unsaved: nothing typed: beforeunload is not prevented", (await unloadPrevented()) === false);
    await page.click("#panel-close");
    await page.waitForTimeout(100);
    check("unsaved: nothing typed: Close closes at once", (await confirms()) === 0 && !(await page.$("#person-panel")));
    await openCard(page, "Zz Nina New");
    await page.fill("#p-role", "Zz typed");
    check("unsaved: a changed role: beforeunload is prevented", (await unloadPrevented()) === true);
    await page.fill("#p-role", "Sales Rep");
    check("unsaved: typed back to what was loaded: not dirty (by value)", (await unloadPrevented()) === false);
    await page.fill("#p-role", "Zz typed");
    await page.focus("#p-role");
    // the card's own ways out: Close, Escape, another person (in the list, or by script), See rights
    for (const [name, how] of [["Close", () => page.click("#panel-close")], ["Escape", () => page.keyboard.press("Escape")],
      ["another person in the list", () => page.click(`#who-list li[data-id="${person("Zz Lena Lead").person_id}"] .person-open`)],
      ["another person", () => page.evaluate(() => { goWho(allPeople().find((x) => x.name === "Zz Rita Rep").person_id, "people"); })],
      ["See rights", () => tap("#panel-rights")]]) {
      await how();
      const q = await cfInfo(page);
      check("unsaved: " + name + " asks once, with the kit's question", kitQ(q) && (await confirms()) === 1, q);
      await no(page);
      check("unsaved: Stay on " + name + " keeps the text, the focus and the panel", (await page.inputValue("#p-role")) === "Zz typed" && (await page.textContent("#panel-title")) === "Zz Nina New"
        && (await page.evaluate(() => document.activeElement && document.activeElement.id)) === "p-role" && (await hash()) === nina);
    }
    // the bar: a tab (two fast taps, one question), the wordmark, a tool and a section in the burger, Lock
    for (const [name, how] of [["a tab", () => page.evaluate(() => { const a = document.querySelector("#tab-rights"); a.click(); a.click(); })],
      ["the wordmark", () => tap("header.kit-head .kit-brand")],
      ["a tool in the burger", async () => { await tap("header.kit-head .kit-burger"); await page.waitForSelector("#kit-menu"); await tap('#kit-menu [data-kit-key^="tool:"]'); }],
      ["a section in the burger", async () => { await tap("header.kit-head .kit-burger"); await page.waitForSelector("#kit-menu"); await tap('#kit-menu [data-kit-key="sec:1"]'); }],
      ["Lock", () => tap("header.kit-head [data-part=lock]")]]) {
      await how();
      const q = await cfInfo(page);
      check("unsaved: " + name + " asks once", kitQ(q) && (await confirms()) === 1, q);
      await no(page);
      check("unsaved: Stay on " + name + " keeps the text and the place", (await page.inputValue("#p-role")) === "Zz typed" && (await hash()) === nina && (await gates(page)).length === 0);
    }
    // Leave on a tab: the typing is dropped, the panel closes, the tab shows, nothing is sent
    const saves = callsOf("save_person").length;
    await tap("#tab-rights"); await cfInfo(page); await yes(page);
    await page.waitForFunction(() => location.hash === "#/rights"); await page.waitForTimeout(100);
    check("unsaved: Leave on a tab goes there and drops the typing", !(await page.$("#person-panel")) && callsOf("save_person").length === saves && (await unloadPrevented()) === false && (await confirms()) === 0);
    // Leave on Close
    await go(page, "#/people");
    await openCard(page, "Zz Nina New"); await page.fill("#p-role", "Zz typed");
    await page.click("#panel-close"); await cfInfo(page); await yes(page);
    await page.waitForSelector("#person-panel", { state: "detached" });
    check("unsaved: Leave on Close closes and saves nothing", callsOf("save_person").length === saves && (await unloadPrevented()) === false);
    // adding: a typed name counts
    await page.click("#add-person"); await page.waitForSelector("#p-name");
    await page.fill("#p-name", "Zz New");
    await page.click("#panel-close");
    check("unsaved: a name typed in Add asks on Close", kitQ(await cfInfo(page)));
    await yes(page); await page.waitForSelector("#person-panel", { state: "detached" });
    // the browser's Back: Stay keeps address and history; Leave goes back where one Back would have gone
    await go(page, "#/rights"); await go(page, nina); await page.waitForSelector("#person-panel");
    await page.fill("#p-role", "Zz typed"); await page.waitForTimeout(50);
    const before = await page.evaluate(() => ({ hash: location.hash, len: history.length }));
    await page.goBack().catch(() => {});
    check("unsaved: Back asks once", kitQ(await cfInfo(page)));
    await no(page); await page.waitForTimeout(100);
    const afterStay = await page.evaluate(() => ({ hash: location.hash, len: history.length }));
    check("unsaved: Stay on Back keeps the address, the history and the text", afterStay.hash === before.hash && afterStay.len === before.len && (await page.inputValue("#p-role")) === "Zz typed", { before, afterStay });
    await page.goBack().catch(() => {});
    await cfInfo(page); await yes(page);
    await page.waitForFunction(() => location.hash === "#/rights"); await page.waitForTimeout(150);
    check("unsaved: Leave on Back goes where one Back would have gone and drops the typing", !(await page.$("#person-panel")) && (await confirms()) === 0 && (await unloadPrevented()) === false);
    // a failed save still asks; a saved one does not
    await go(page, "#/people");
    await openCard(page, "Zz Nina New"); await page.fill("#p-role", "Zz failed");
    mock.failNext = "save_person";
    await page.click("#panel-save"); await page.waitForSelector("#panel-err:not([hidden])");
    check("unsaved: after a failed save it is still dirty", (await unloadPrevented()) === true);
    await page.click("#panel-close");
    check("unsaved: after a failed save Close still asks", kitQ(await cfInfo(page)));
    await no(page);
    await page.click("#panel-save");
    await page.waitForFunction(() => document.querySelector("#toast").textContent === "Saved.");
    check("unsaved: after a save nothing is dirty", (await unloadPrevented()) === false);
    await tap("#tab-rights"); await page.waitForTimeout(150);
    check("unsaved: after a save a tab goes at once", (await confirms()) === 0 && (await hash()) === "#/rights");
    check("unsaved: the card stays behind on People", !(await page.$("#person-panel")));
    // a device name being typed
    await go(page, "#/devices"); await page.waitForSelector("#devices");
    const row = (id) => `#devices tr[data-id="${id}"]`;
    await page.click(row(12) + " .dev-name");
    await page.waitForSelector(row(12) + " input.dev-input");
    check("unsaved: a device name opened, nothing typed: not dirty", (await unloadPrevented()) === false);
    await page.fill(row(12) + " input.dev-input", "Zz desk");
    check("unsaved: a device name typed: beforeunload is prevented", (await unloadPrevented()) === true);
    await page.evaluate(() => { const a = document.querySelector("#tab-people"); a.click(); a.click(); });
    check("unsaved: a device name typed: a tab asks once", kitQ(await cfInfo(page)));
    await no(page);
    check("unsaved: Stay keeps the device name being typed, and its focus", (await page.inputValue(row(12) + " input.dev-input")) === "Zz desk" && (await page.evaluate(() => document.activeElement && document.activeElement.classList.contains("dev-input"))) && (await hash()) === "#/devices");
    await tap("header.kit-head [data-part=lock]");
    check("unsaved: a device name typed: Lock asks once", kitQ(await cfInfo(page)));
    await no(page);
    const renames = callsOf("device_rename").length;
    await tap("#tab-people"); await cfInfo(page); await yes(page);
    await page.waitForFunction(() => location.hash === "#/people"); await page.waitForTimeout(150);
    check("unsaved: Leave drops the device name, sends nothing", callsOf("device_rename").length === renames && (await unloadPrevented()) === false && (await confirms()) === 0);
    // Back with a device name typed
    await go(page, "#/devices"); await page.waitForSelector("#devices");
    await page.click(row(12) + " .dev-name"); await page.fill(row(12) + " input.dev-input", "Zz desk"); await page.waitForTimeout(50);
    await page.goBack().catch(() => {});
    check("unsaved: a device name typed: Back asks once", kitQ(await cfInfo(page)));
    await yes(page);
    await page.waitForFunction(() => location.hash === "#/people"); await page.waitForTimeout(150);
    check("unsaved: Leave on Back drops the device name and goes back", callsOf("device_rename").length === renames && (await confirms()) === 0 && (await unloadPrevented()) === false);
    // Leave on Lock with the person form typed: locked, nothing saved
    await openCard(page, "Zz Nina New"); await page.fill("#p-role", "Zz typed");
    const s2 = callsOf("save_person").length;
    await tap("header.kit-head [data-part=lock]"); await cfInfo(page); await yes(page);
    await handedOver(page);
    check("unsaved: Leave on Lock locks and saves nothing", callsOf("save_person").length === s2 && (await unloadPrevented()) === false);
    check("unsaved: no script errors", errors.length === 0, errors);
    await ctx.close();
  });
};

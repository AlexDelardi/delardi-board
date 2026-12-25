// The Task tracker's checks: Team: the columns, the filters, a card moved; what only a manager does. (node qa/test.js team)
const { mock, yes, no, cfInfo, check, setup, titles, callsOf, toastText, go, shot } = require("./lib");

module.exports = async (run, browser) => {
  await run("manager", async () => {
    const { ctx, page, errors } = await setup(browser, { width: 1280, height: 800 }, { pass: "lead" });
    await go(page, "#/team");
    check("team: one column per scope, in order, with counts", JSON.stringify(await page.$$eval(".col", (cs) => cs.map((c) => [c.getAttribute("data-scope"), c.querySelectorAll(".task").length])))
      === JSON.stringify([["operations", 2], ["crm", 1], ["brand", 1], ["aftersales", 2], ["sales", 2]]));
    check("team: the columns sit side by side on a desktop", await page.evaluate(() => { const c = [...document.querySelectorAll(".col")].map((x) => x.getBoundingClientRect()); return c.every((r, i) => i === 0 || (Math.abs(r.top - c[0].top) < 2 && r.left > c[i - 1].left)); }));
    check("team: done tasks are not on the board", !(await titles(page, "#cols")).includes("Old finished floor task"));
    await page.selectOption("#f-owner", "Zz Rita Rep");
    check("team: the owner filter includes tasks she helps with", (await titles(page, "#cols")).length === 6 && (await titles(page, "#cols")).includes("Collect the repaired bracelet"));
    await page.selectOption("#f-status", "waiting");
    check("team: the status filter narrows it", JSON.stringify(await titles(page, "#cols")) === JSON.stringify(["Collect the repaired bracelet"]));
    await page.selectOption("#f-status", "open"); await page.selectOption("#f-owner", ""); await page.selectOption("#f-pri", "high");
    check("team: the priority filter", (await titles(page, "#cols")).length === 2);
    await page.selectOption("#f-pri", "");
    await page.fill("#f-q", "showcase");
    check("team: search narrows as you type and keeps the cursor", JSON.stringify(await titles(page, "#cols")) === JSON.stringify(["Count the showcase stock"]) && await page.evaluate(() => document.activeElement.id === "f-q"));
    await page.fill("#f-q", "zzzz");
    check("team: nothing found is said in words", (await page.textContent("#team-empty")) === "Nothing matches these filters.");
    await page.fill("#f-q", "");
    // a manager gives a task to someone else, and archives
    await page.click("#new-task"); await page.waitForSelector("#task-form");
    check("manager: the owner list is everyone on the floor, and nobody", JSON.stringify(await page.$$eval("#t-owner option", (os) => os.map((o) => o.value))) === JSON.stringify(["", "Zz Lena Lead", "Zz Nina New", "Zz Rita Rep", "Zz Tessa Boss"]));
    await page.fill("#t-title", "Unpack the delivery"); await page.selectOption("#t-owner", "Zz Nina New"); await page.click("#panel-save");
    await page.waitForSelector("#task-panel", { state: "detached" });
    check("manager: a task given to someone else lands on the team board, not in my list", mock.tasks.some((t) => t.title === "Unpack the delivery" && t.owner === "Zz Nina New") && (await titles(page, "#cols")).includes("Unpack the delivery"));
    await page.click(".task:has-text('Unpack the delivery') .task-open"); await page.waitForSelector("#panel-archive");
    await page.click("#panel-archive");
    const ai = await cfInfo(page);
    check("manager: archive asks on the kit's confirm, same words, Archive on a primary button, Cancel focused", ai.n === 1 && ai.title === "Archive this task?" &&
      ai.text.includes("It leaves every list. It is kept, and a manager can restore it.") && ai.ok === "Archive" && ai.primary && !ai.danger && ai.cancel === "Cancel" && ai.focus && ai.rows.length === 0, ai);
    await no(page);
    check("manager: Cancel archives nothing and keeps the panel", callsOf("archive").length === 0 && !!(await page.$("#panel-archive")) && !mock.tasks.find((t) => t.title === "Unpack the delivery").archived);
    await page.click("#panel-archive"); await yes(page);
    await page.waitForSelector("#task-panel", { state: "detached" });
    check("manager: archiving asks first, then the task leaves every list", (await toastText(page)) === "Archived." && !(await titles(page, "#cols")).includes("Unpack the delivery") && mock.tasks.find((t) => t.title === "Unpack the delivery").archived);
    check("manager: no script errors", errors.length === 0, errors);
    await shot(page, "t02-team-desktop");
    await ctx.close();
  });

  await run("drag", async () => {
    const { ctx, page, errors } = await setup(browser, { width: 1280, height: 800 }, { pass: "lead" });
    const colTitles = (slug) => titles(page, `.col[data-scope="${slug}"]`);
    const count = (slug) => page.textContent(`.col[data-scope="${slug}"] .col-title .count`);
    const card = (title) => page.locator(`#cols .task:has-text("${title}")`);
    const col = (slug) => page.locator(`.col[data-scope="${slug}"]`);
    check("drag: my own list is not draggable", (await page.$$eval("#screen-my .task", (ts) => ts.filter((t) => t.draggable).length)) === 0);
    await go(page, "#/team");
    check("drag: every card on the Team board can be picked up", await page.$$eval("#cols .task", (ts) => ts.length === 8 && ts.every((t) => t.draggable)));
    check("drag: the board says how to move a card", (await page.textContent("#drag-hint")) === "Drag a card to another column to change its scope.");
    await card("Learn the new collection").dragTo(col("sales"));
    await page.waitForFunction(() => document.querySelector("#toast").textContent.includes("Moved"));
    check("drag: a card dropped on another column moves there", (await colTitles("sales")).includes("Learn the new collection") && !(await colTitles("brand")).includes("Learn the new collection"));
    check("drag: both counts follow", (await count("sales")) === "3" && (await count("brand")) === "0");
    check("drag: it is said in words", (await toastText(page)) === "Moved to Sales.");
    const sent = callsOf("save").slice(-1)[0];
    check("drag: only the scope is sent to the server", JSON.stringify(Object.keys(sent.task).sort()) === JSON.stringify(["scope_id", "task_id"]) && sent.task.scope_id === 5);
    check("drag: the server has it", mock.tasks.find((t) => t.title === "Learn the new collection").scope_id === 5);
    // onto a card in the target column works as well as onto the empty part
    await card("Learn the new collection").dragTo(card("Polish the window display"));
    await page.waitForFunction(() => document.querySelector("#toast").textContent === "Moved to Operations.");
    check("drag: dropping onto a card of the column counts as the column", (await colTitles("operations")).includes("Learn the new collection"));
    // an empty column takes a card
    await card("Learn the new collection").dragTo(col("brand"));
    await page.waitForFunction(() => document.querySelector("#toast").textContent === "Moved to Brand.");
    check("drag: an empty column takes a card", JSON.stringify(await colTitles("brand")) === JSON.stringify(["Learn the new collection"]));
    // the same column: nothing happens
    const before = callsOf("save").length;
    await card("Learn the new collection").dragTo(col("brand"));
    await page.waitForTimeout(150);
    check("drag: dropping a card where it already is saves nothing", callsOf("save").length === before);
    check("drag: no column is left marked after a drop", (await page.$$(".col.is-over, .task.is-dragging")).length === 0);
    // the server refuses: the card stays, and it is said
    mock.failNext = "save";
    await card("Learn the new collection").dragTo(col("crm"));
    await page.waitForFunction(() => document.querySelector("#toast").classList.contains("err") || document.querySelector("#toast").textContent.includes("wrong"));
    check("drag: a failed move leaves the card where it was", (await colTitles("brand")).includes("Learn the new collection") && !(await colTitles("crm")).includes("Learn the new collection"));
    // filters stay on after a move
    await page.selectOption("#f-owner", "Zz Rita Rep");
    await card("Check the strap order").dragTo(col("crm"));
    await page.waitForFunction(() => document.querySelector("#toast").textContent === "Moved to CRM.");
    check("drag: the filters stay as they were after a move", (await page.inputValue("#f-owner")) === "Zz Rita Rep" && (await colTitles("crm")).includes("Check the strap order") && !(await titles(page, "#cols")).includes("Count the showcase stock"));
    // opening a card by click still works
    await card("Check the strap order").locator(".task-open").click(); await page.waitForSelector("#task-form");
    check("drag: a click still opens the card, on its new scope", (await page.inputValue("#t-scope")) === "2");
    check("drag: no script errors", errors.length === 0, errors);
    await shot(page, "t09-team-drag");
    await ctx.close();
  });
  await run("drag rep", async () => {
    const { ctx, page, errors } = await setup(browser, { width: 1280, height: 800 }, { pass: "rep" });
    await go(page, "#/team");
    await page.locator('#cols .task:has-text("Count the showcase stock")').dragTo(page.locator('.col[data-scope="sales"]'));
    await page.waitForFunction(() => document.querySelector("#toast").textContent === "Moved to Sales.");
    check("drag: anyone on the ribbon may move a card, as in the task form", mock.tasks.find((t) => t.title === "Count the showcase stock").scope_id === 5);
    check("drag rep: no script errors", errors.length === 0, errors);
    await ctx.close();
  });
};

// The Task tracker's checks: Team: the columns, the filters, a card moved; what only a manager does. (node qa/test.js team)
const { mock, yes, no, cfInfo, check, setup, loaded, titles, callsOf, toastText, go, shot, undoText, doubleTap, focusIs, reading, edit } = require("./lib");

module.exports = async (run, browser) => {
  await run("searches have their magnifier", async () => {
    const { ctx, page } = await setup(browser, { width: 1280, height: 800 }, { hash: "#/team" }), bad = [];
    const glass = (id) => page.evaluate((id) => { const i = document.querySelector(id), f = i.getBoundingClientRect(), s = i.parentNode.querySelector("svg"), r = s && s.getBoundingClientRect(), box = i.closest(".filter, .field").getBoundingClientRect();
      return !r ? "none" : [r.left >= f.left && r.right <= f.left + parseFloat(getComputedStyle(i).paddingLeft), Math.abs(r.top + r.height / 2 - f.top - f.height / 2) < 2, r.width >= 16, f.height >= 44, Math.abs(f.width - box.width) < 2].join(); }, id);
    await page.waitForSelector("#f-q");
    for (const w of [390, 820, 1280]) { await page.setViewportSize({ width: w, height: 800 }); const g = await glass("#f-q"); if (g !== "true,true,true,true,true") bad.push(w + " Team " + g); }
    await page.click("#new-task"); await page.waitForSelector("#t-client-q");
    for (const w of [390, 820, 1280]) { await page.setViewportSize({ width: w, height: 800 }); await page.waitForSelector("#t-client-q"); const g = await glass("#t-client-q"); if (g !== "true,true,true,true,true") bad.push(w + " client " + g); }
    check("a magnifier stands in the search of Team and of the clients, before what is typed", bad.length === 0, bad);
    await ctx.close();
  });
  // What a filter says when nothing is chosen stands whole in its box, and its name over it too: each box is held against its own twin,
  // as wide as its words need. On an upright iPad and beside an open task the four stand two and two.
  await run("the filters say all of their words", async () => {
    for (const lang of ["ru", "en"]) {
      const { ctx, page, errors } = await setup(browser, { width: 1280, height: 900 }, { pass: "lead", hash: "#/team", lang });
      await page.waitForSelector("#f-q");
      const short = () => page.$$eval(".filters :is(select, input)", (ns) => ns.map((n) => {
        const twin = n.cloneNode(true); twin.removeAttribute("id"); twin.value = n.value; twin.style.cssText = "position:absolute;visibility:hidden;width:auto;field-sizing:content"; n.parentNode.append(twin);
        const need = twin.getBoundingClientRect().width, has = n.getBoundingClientRect().width, l = n.closest(".filter").querySelector(".lbl"); twin.remove();
        return has < need - .5 || l.scrollWidth > l.clientWidth ? n.id + " " + Math.round(has) + " of " + Math.round(need) + ", " + l.scrollWidth + " in " + l.clientWidth : ""; }).filter(Boolean).join("; "));
      const rows = () => page.$$eval(".filters .filter", (ns) => new Set(ns.map((n) => Math.round(n.getBoundingClientRect().bottom))).size), bad = [], two = [];
      const look = async (list, open) => { for (const w of list) { await page.setViewportSize({ width: w, height: 900 }); await page.waitForTimeout(60); const s = await short(); if (s) bad.push(w + open + ": " + s); if ([768, 1376].includes(w)) two.push(await rows()); } };
      await look([360, 390, 430, 480, 600, 680, 768, 820, 901, 1024, 1280, 1376, 1920], "");
      await page.click("#cols .task-open"); await page.waitForSelector("#task-read");
      await look([901, 1024, 1101, 1280, 1376, 1440, 1600], " beside a task");
      check("team filters, " + lang + ": nothing is cut at any width, also beside an open task", bad.length === 0, bad);
      check("team filters, " + lang + ": two and two at 768 px and beside a task at 1376 px, one row at 1376 px without it", two.join() === "2,1,2", two);
      check("team filters, " + lang + ": no script errors", errors.length === 0, errors);
      await ctx.close();
    }
  });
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
    check("team: nothing found is said in words, with no empty scopes under it", (await page.textContent("#team-empty .h2")) === "Nothing matches these filters." && !(await page.$$eval("#cols, .col, #drag-hint", (ns) => ns.some((n) => n.getClientRects().length))));
    await page.selectOption("#f-pri", "high");
    await page.click("#filters-clear");
    check("team: 'Clear filters' brings everything back, the keyboard on the first filter", (await page.textContent(".col[data-scope=sales] .count")) === "2" && (await titles(page, "#cols")).length === 8 && (await page.inputValue("#f-q")) === "" && (await page.inputValue("#f-pri")) === "" && !(await page.$("#team-empty")) && await focusIs(page, "#f-owner")
      && (await page.evaluate(() => sessionStorage.getItem("tasks_filters"))) === null);
    // a manager gives a task to someone else, and archives
    await page.click("#new-task"); await page.waitForSelector("#task-form");
    check("manager: the owner list is everyone on the floor, and nobody", JSON.stringify(await page.$$eval("#t-owner option", (os) => os.map((o) => o.value))) === JSON.stringify(["", "Zz Lena Lead", "Zz Nina New", "Zz Rita Rep", "Zz Tessa Boss"]));
    await page.fill("#t-title", "Unpack the delivery"); await page.selectOption("#t-owner", "Zz Nina New"); await page.click("#panel-save");
    await reading(page, "Unpack the delivery");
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
    await page.waitForSelector("#toast-stay p");
    check("drag: a failed move leaves the card where it was", (await colTitles("brand")).includes("Learn the new collection") && !(await colTitles("crm")).includes("Learn the new collection"));
    // filters stay on after a move
    await page.selectOption("#f-owner", "Zz Rita Rep");
    await card("Check the strap order").dragTo(col("crm"));
    await page.waitForFunction(() => document.querySelector("#toast").textContent === "Moved to CRM.");
    check("drag: the filters stay as they were after a move", (await page.inputValue("#f-owner")) === "Zz Rita Rep" && (await colTitles("crm")).includes("Check the strap order") && !(await titles(page, "#cols")).includes("Count the showcase stock"));
    // opening a card by click still works
    await card("Check the strap order").locator(".task-open").click(); await reading(page, "Check the strap order"); await edit(page);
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

  // ---- columns, or one list by scope
  await run("team columns and list", async () => {
    const cols = (page) => page.evaluate(() => { const c = [...document.querySelectorAll(".col")].filter((n) => n.getClientRects().length).map((n) => n.getBoundingClientRect()); return c.length > 1 && c.every((r) => Math.abs(r.top - c[0].top) < 2) ? "columns" : "list"; });
    const hint = (page) => page.$eval("#drag-hint", (n) => n.getClientRects().length > 0);
    const { ctx, page, errors } = await setup(browser, { width: 1100, height: 800 }, { pass: "lead", hash: "#/team" });
    check("team 1100: columns, with the hint", (await cols(page)) === "columns" && await hint(page));
    check("team 1100: every column in a frame of its own: a sky border, a navy top, its name on a filled band, all equally wide", await page.$$eval(".col", (cs) => cs.every((c) => { const s = getComputedStyle(c), h = getComputedStyle(c.querySelector(".col-title")); return s.borderLeftColor === "rgb(143, 168, 204)" && s.borderTopColor === "rgb(8, 41, 102)" && s.borderTopWidth === "3px" && h.backgroundColor === "rgb(211, 220, 233)" && Math.abs(c.offsetWidth - cs[0].offsetWidth) <= 1; })));
    await page.setViewportSize({ width: 1099, height: 800 });
    check("team 1099: one list by scope, without the hint", (await cols(page)) === "list" && !(await hint(page)));
    for (const w of [1280, 1920]) {
      await page.setViewportSize({ width: w, height: 900 });
      const alone = [await cols(page), await hint(page)].join();
      await page.click(".task:has-text('Check the strap') .task-open"); await page.waitForSelector("#task-read");
      const beside = [await cols(page), await hint(page)].join();
      await page.click("#panel-close"); await page.waitForSelector("#task-panel", { state: "detached" });
      check(`team ${w}: columns alone, one list beside an open task`, alone === "columns,true" && beside === "list,false" && (await cols(page)) === "columns", [alone, beside]);
    }
    // in the list a filter leaves out the scopes with nothing in them; the columns stay where they are, to drop a card on
    const heads = () => page.$$eval(".col-title", (ns) => ns.filter((n) => n.getClientRects().length).length);
    await page.selectOption("#f-status", "waiting");
    check("team: with a filter the columns stay", (await heads()) === 5);
    await page.setViewportSize({ width: 768, height: 1024 });
    check("team: with a filter the list has only the scopes that hold something", (await heads()) === 1);
    await page.selectOption("#f-status", "open");
    check("team: without one it has them all", (await heads()) === 5);
    check("team columns and list: no script errors", errors.length === 0, errors);
    await ctx.close();
    const t = await setup(browser, { width: 1366, height: 1024 }, { pass: "lead", hash: "#/team", touch: true });
    check("team: on a touch screen the same columns, without the hint about dragging", (await cols(t.page)) === "columns" && !(await hint(t.page)));
    await t.ctx.close();
  });

  await run("team owners", async () => {
    mock.reset();
    // one task of nobody, one of somebody who has left (no longer among the people), one finished task of another
    mock.tasks.find((t) => t.title === "Count the showcase stock").owner = null;
    mock.tasks.find((t) => t.title === "Learn the new collection").owner = "Zz Karina Gone";
    mock.tasks.find((t) => t.title === "Old finished floor task").owner = "Zz Oleg Gone";
    const { ctx, page, errors } = await setup(browser, { width: 1280, height: 800 }, { pass: "lead", keep: true, hash: "#/team" });
    const seen = () => titles(page, "#cols");
    check("owners: everyone, nobody, the people here, and apart from them who has left and still owns a task", JSON.stringify(await page.$$eval("#f-owner option", (os) => os.map((o) => o.textContent))) === JSON.stringify(["Everyone", "Nobody", "Zz Lena Lead", "Zz Nina New", "Zz Rita Rep", "Zz Tessa Boss", "Zz Karina Gone"])
      && (await page.$$eval("#f-owner optgroup", (g) => g.map((x) => x.label + ":" + x.textContent).join())) === "No access any more:Zz Karina Gone", await page.$$eval("#f-owner option", (os) => os.map((o) => o.textContent)));
    await page.selectOption("#f-owner", { label: "Nobody" });
    check("owners: Nobody finds the tasks without an owner", JSON.stringify(await seen()) === JSON.stringify(["Count the showcase stock"]));
    await page.reload(); await loaded(page);
    check("owners: Nobody is kept over a reload", (await page.$eval("#f-owner", (s) => s.selectedOptions[0].textContent)) === "Nobody" && (await seen()).length === 1);
    await page.selectOption("#f-owner", "Zz Karina Gone");
    check("owners: somebody who has left is found too", JSON.stringify(await seen()) === JSON.stringify(["Learn the new collection"]));
    await page.reload(); await loaded(page);
    check("owners: and kept over a reload", (await page.inputValue("#f-owner")) === "Zz Karina Gone" && (await seen()).length === 1);
    // her last task is given to somebody else: the filter still says whose tasks are shown
    mock.tasks.find((t) => t.title === "Learn the new collection").owner = "Zz Rita Rep";
    await page.click("#refresh"); await page.waitForSelector("#team-empty");
    check("owners: with nothing left the filter still names her", (await page.inputValue("#f-owner")) === "Zz Karina Gone");
    check("team owners: no script errors", errors.length === 0, errors);
    await ctx.close();
  });

  await run("team ticks", async () => {
    for (const [w, h, touch] of [[1280, 800, false], [1024, 768, true]]) {
      const { ctx, page, errors, net } = await setup(browser, { width: w, height: h }, { pass: "lead", hash: "#/team", touch });
      net.save = 60;
      const was = await titles(page, "#cols"), first = mock.tasks.find((t) => t.title === was[0]), status = first.status;
      await page.selectOption("#f-status", status);
      const list = await titles(page, "#cols");
      await doubleTap(page, "#cols .quick", 220); await undoText(page);
      check(`team ticks ${w}: a double tap finishes one task, its row stays, also under a filter by status`, callsOf("save").length === 1 && first.status === "done" && JSON.stringify(await titles(page, "#cols")) === JSON.stringify(list) && (await page.getAttribute("#cols .quick", "aria-checked")) === "true");
      check(`team ticks ${w}: a ticked card cannot be dragged, its scope counts one less`, !(await page.$eval("#cols .task", (n) => n.draggable)) && Number(await page.textContent(".col .count")) === (await page.$$(".col:first-child .task")).length - 1);
      await page.click(".kit-undo-btn"); await page.waitForFunction(() => document.querySelector(".kit-undo-text").textContent === "Undone.");
      check(`team ticks ${w}: Undo gives it back its status`, first.status === status && (await page.getAttribute("#cols .quick", "aria-checked")) === "false");
      check(`team ticks ${w}: no script errors`, errors.length === 0, errors);
      await ctx.close();
    }
  });

  await run("team paper", async () => {
    const { ctx, page, errors } = await setup(browser, { width: 1280, height: 800 }, { pass: "lead", hash: "#/team", lang: "ru" });
    const said = async () => { await page.emulateMedia({ media: "print" }); await page.setViewportSize({ width: 718, height: 1000 }); const t = await page.evaluate(() => [...document.querySelectorAll("#filters-said, .filters")].filter((n) => n.getClientRects().length).map((n) => n.innerText).join("|")); await page.emulateMedia({ media: null }); await page.setViewportSize({ width: 1280, height: 800 }); return t; };
    check("paper: with no filter set nothing is said of filters", (await said()) === "");
    await page.selectOption("#f-owner", { label: "Никто" }); await page.selectOption("#f-pri", "high"); await page.selectOption("#f-status", "waiting"); await page.fill("#f-q", "часы");
    check("paper: the filters that are set are said in words", (await said()) === "Ответственный: Никто · Статус: Ожидание · Приоритет: Высокий · Поиск: часы", await said());
    check("paper: on the screen the line is not shown", !(await page.$eval("#filters-said", (n) => n.getClientRects().length)));
    check("team paper: no script errors", errors.length === 0, errors);
    await ctx.close();
  });
};

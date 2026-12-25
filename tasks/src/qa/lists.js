// The Task tracker's checks: My tasks, Done, the two ribbons, what the rights show. (node qa/test.js lists)
const { mock, BUILT, yes, no, check, setup, login, loaded, titles, callsOf, toastText, go, shot, handedOver, other, taskOf, stayed, undoText, doubleTap, focusIs, reading, edit } = require("./lib");

const RING = "Call back about the ring size", WINDOW = "Polish the window display", QUOTE = "Send the watch quote", BRACELET = "Collect the repaired bracelet";
const rowOf = (title) => `main .task:has-text('${title}')`, box = (title) => rowOf(title) + " .quick";
const ticked = (page, title) => page.getAttribute(box(title), "aria-checked");
const gone = (page, title) => page.waitForFunction((t) => ![...document.querySelectorAll("main .task-title")].some((n) => n.textContent === t), title);
const finished = () => mock.tasks.filter((t) => t.status === "done" && !/^(Old|Zz old)/.test(t.title)).map((t) => t.title);

module.exports = async (run, browser) => {
  await run("my tasks", async () => {
    const { ctx, page, errors } = await setup(browser, { width: 1024, height: 768 }, { pass: "rep" });
    const groups = await page.$$eval("ul.tasks[data-group]", (us) => us.map((u) => [u.getAttribute("data-group"), u.children.length]));
    check("my: tasks fall into overdue, today, this week, later and no date", JSON.stringify(groups) === JSON.stringify([["overdue", 1], ["today", 1], ["week", 2], ["later", 1], ["none", 1]]), groups);
    check("my: a task I help with is mine too, and names its owner", (await titles(page, "ul[data-group=week]")).includes("Collect the repaired bracelet")
      && (await page.textContent("ul[data-group=week] .task:has-text('Collect the repaired') .who")) === "Zz Lena Lead + Zz Rita Rep");
    check("my: done tasks and other people's are not listed", !(await titles(page, "#screen-my")).some((t) => /Old finished|Count the showcase|VIP evening/.test(t)));
    check("my: the tab counts my open tasks", (await page.textContent("#tab-my .count")) === "6");
    const row = "ul[data-group=overdue] .task";
    const meta = await page.textContent(row + " .task-open");
    check("my: an overdue task shows its scope, priority, due day, checklist progress, comments and client", /CRM/.test(meta) && /High/.test(meta) && /due/.test(meta) && /1 of 2/.test(meta) && /1 comment/.test(meta) && /Zz Amira Stone/.test(meta), meta);
    const paint = await page.evaluate(() => { const c = (n, p) => getComputedStyle(n, p), side = (n, s) => [c(n)["border" + s + "Width"], c(n)["border" + s + "Color"]].join(" "), list = document.querySelector("#screen-my"), rows = document.querySelectorAll("ul[data-group=week] .task");
      return { page: c(document.body).backgroundColor, frame: [side(list, "Top"), side(list, "Left"), c(list).backgroundColor], rule: side(rows[0], "Bottom"), square: c(document.querySelector("h2[data-group=overdue]"), "::before").backgroundColor,
        red: [...document.querySelectorAll("#app *")].filter((n) => n.getClientRects().length && [c(n).color, c(n).borderLeftColor, c(n).borderTopColor, c(n).backgroundColor].includes("rgb(140, 47, 47)")).length }; });
    check("my: the list stands in a frame on a white page, its rows apart by a rule", paint.page === "rgb(255, 255, 255)" && JSON.stringify(paint.frame) === JSON.stringify(["3px rgb(8, 41, 102)", "1px rgb(143, 168, 204)", "rgb(255, 255, 255)"]) && paint.rule === "1px rgb(211, 220, 233)", paint);
    check("my: Overdue has a small navy square, and nothing in the list is red (red is for errors)", paint.square === "rgb(0, 26, 74)" && paint.red === 0, paint);
    check("my: an overdue date is marked late, in bold", await page.$eval(row + " .due", (n) => n.classList.contains("late") && getComputedStyle(n).fontWeight === "700"));
    check("my: today's task reads 'due today'", /due today/.test(await page.textContent("ul[data-group=today] .task-open")));
    check("my: a floor-only login has no ribbon switch; without the manage right no Archive tab", !(await page.$("#ribbon-switch")) && !(await page.$("#tab-archive")));
    // done from the row
    await page.click(row + " .quick");
    check("my: a tick marks it done and says so", (await undoText(page)) === "Done: Call back about the ring size" && (await page.textContent("#tab-my .count")) === "5");
    await page.evaluate(() => kitUndoClear());
    await page.waitForFunction(() => !document.querySelector("ul[data-group=overdue]"));
    check("my: the task leaves the list when the bar is gone", (await titles(page, "#screen-my")).length === 5);
    check("my: one request, the status alone", JSON.stringify(callsOf("save")[0].task) === JSON.stringify({ task_id: mock.tasks[0].task_id, status: "done" }), callsOf("save")[0]);
    await go(page, "#/done");
    check("done: the finished task is there, newest first, struck through", (await titles(page, "#screen-done"))[0] === "Call back about the ring size" && await page.$eval("#screen-done .task", (n) => n.classList.contains("is-done")));
    await page.click("#screen-done .task .quick");
    await page.waitForFunction(() => document.querySelectorAll("#screen-done .task").length === 1);
    check("done: Reopen puts it back", (await toastText(page)) === "Reopened." && mock.tasks[0].status === "todo");
    check("my tasks: no script errors", errors.length === 0, errors);
    await ctx.close();
  });

  await run("crm right", async () => {
    const { ctx, page, errors } = await setup(browser, { width: 1024, height: 768 }, { pass: "fresh" });
    await go(page, "#/team");
    const meta = await page.textContent(".task:has-text('Call back about the ring') .task-meta");
    check("no CRM access: a tag says a client is attached, without the name", /Client attached/.test(meta) && !/Amira/.test(meta), meta);
    check("no CRM access: two clients are counted, not named", /2 clients attached/.test(await page.textContent(".task:has-text('Collect the repaired') .task-meta")));
    await page.click(".task:has-text('Call back about the ring') .task-open"); await reading(page);
    check("no CRM access: the task as it is read explains it too", /CRM access/.test(await page.textContent("#t-clients")) && !(await page.$("#t-links")));
    await edit(page);
    check("no CRM access: the panel has no client search and explains why", !(await page.$("#t-client-q")) && /CRM access/.test(await page.textContent("#t-clients")));
    await page.fill("#t-notes", "seen"); await page.click("#panel-save");
    await reading(page);
    check("no CRM access: a save leaves the tags alone", !("clients" in callsOf("save")[0].task) && mock.tasks[0].clients.length === 1);
    check("crm right: no script errors", errors.length === 0, errors);
    await ctx.close();
  });

  await run("ribbons", async () => {
    const { ctx, page, errors } = await setup(browser, { width: 1280, height: 800 });
    check("ribbons: a login with both gets the switch, on Shop floor first", (await page.getAttribute("#ribbon-switch [data-ribbon=floor]", "aria-pressed")) === "true");
    await page.click("#ribbon-switch [data-ribbon=backoffice]");
    check("ribbons: Backoffice shows its own tasks, and the same tabs as the floor", (await titles(page, "#screen-my")).includes("Review the incentive scheme") && !(await titles(page, "#screen-my")).includes("Prepare the VIP evening list")
      && (await page.$$eval(".kit-tabs .kit-tab", (ns) => ns.map((n) => n.id).join())) === "tab-my,tab-team,tab-done,tab-archive");
    await go(page, "#/team");
    check("ribbons: Backoffice has its four scopes", JSON.stringify(await page.$$eval(".col-title", (hs) => hs.map((h) => h.firstChild.textContent))) === JSON.stringify(["Marketing", "Retail", "Operations", "Company Steering"]));
    check("ribbons: a sensitive task is marked for those who may see it", /Sensitive/.test(await page.textContent(".task:has-text('Owner salary review') .task-meta")));
    await page.click("#new-task"); await page.waitForSelector("#task-form");
    check("ribbons: a new Backoffice task offers the sensitive box and Backoffice people", !!(await page.$("#t-sensitive")) && JSON.stringify(await page.$$eval("#t-owner option", (os) => os.map((o) => o.value))) === JSON.stringify(["", "Zz Boris Back", "Zz Tessa Boss"]));
    await page.fill("#t-title", "Private thing"); await page.check("#t-sensitive"); await page.click("#panel-save");
    await reading(page, "Private thing");
    check("ribbons: sensitive goes with the save", callsOf("save")[0].task.sensitive === true && callsOf("save")[0].task.scope_id === 11);
    await page.click(".task:has-text('Review the incentive') .task-open"); await reading(page, "Review the incentive scheme");
    check("ribbons: a task carried from the Board says so in both languages and has no link to a page that is gone", (await page.textContent(".from-board")).trim() === "From the Weekly Board." && !(await page.$(".from-board a")) && !(await page.$('a[href*="board"]')) && !/Open the Weekly Board|earlier history is there|\.\.\/board\//.test(BUILT)
      && (await page.evaluate(() => { return RU["From the Weekly Board."] === "Перенесено с еженедельной доски."; })), await page.textContent(".from-board"));
    await page.click("#panel-close");
    await page.reload(); await loaded(page);
    check("ribbons: the ribbon is remembered for the session", (await page.getAttribute("#ribbon-switch [data-ribbon=backoffice]", "aria-pressed")) === "true");
    check("ribbons: no script errors", errors.length === 0, errors);
    await shot(page, "t03-backoffice-team");
    await ctx.close();
    // backoffice without the sensitive right
    const b = await setup(browser, { width: 1024, height: 768 }, { pass: "back" });
    await go(b.page, "#/team");
    check("ribbons: a Backoffice-only login sees no floor tasks, no switch, no sensitive task", !(await b.page.$("#ribbon-switch"))
      && JSON.stringify((await titles(b.page, "#cols")).sort()) === JSON.stringify(["Plan the gifting campaign", "Review the incentive scheme"]));
    await b.ctx.close();
  });

  // ---- a press on the box: one task, and 15 seconds to take it back
  await run("one press, one task", async () => {
    for (const [ms, gap, touch] of [[0, 180, false], [150, 180, true], [150, 300, false], [60, 450, true]]) {
      const { ctx, page, errors, net } = await setup(browser, { width: 1024, height: 768 }, { pass: "rep", touch });
      net.save = ms;
      await doubleTap(page, box(RING), gap);
      await page.waitForTimeout(400);
      check(`double tap: the answer after ${ms} ms, the second tap after ${gap} ms: one task is done, by one request`, finished().join() === RING && callsOf("save").length === 1 && !(await page.$("#task-panel")), [finished(), callsOf("save").length]);
      check(`double tap (${ms}, ${gap}): the row stands where it was, ticked, and so do the others`, (await titles(page, "#screen-my")).length === 6 && (await titles(page, "#screen-my"))[0] === RING && (await ticked(page, RING)) === "true" && (await ticked(page, WINDOW)) === "false");
      check(`double tap (${ms}, ${gap}): no script errors`, errors.length === 0, errors);
      await ctx.close();
    }
    // on a box that is ticked already: the task is taken back, and the second tap does not tick it again (before the answer, or after it)
    for (const [ms, gap, touch] of [[200, 120, true], [200, 280, true], [400, 200, false], [30, 250, false]]) {
      const { ctx, page, errors, net } = await setup(browser, { width: touch ? 390 : 1024, height: 780 }, { pass: "rep", touch });
      await page.click(box(RING)); await page.waitForFunction(() => !saveNow); await page.waitForTimeout(700);
      net.task = net.save = ms;
      await doubleTap(page, box(RING), gap);
      await page.waitForTimeout(300); await page.waitForFunction(() => !saveNow); await page.waitForTimeout(150);
      check(`double tap on a ticked box (${ms}, ${gap}): the task is taken back, and stays so`, finished().length === 0 && callsOf("save").length === 2 && (await ticked(page, RING)) === "false" && !(await page.$(".kit-undo-text")), [finished(), callsOf("save").length]);
      check(`double tap on a ticked box (${ms}, ${gap}): no script errors`, errors.length === 0, errors);
      await ctx.close();
    }
    // Reopen and Restore: the second tap meant for the row that has gone does nothing to the one that took its place
    mock.reset();
    for (let i = 0; i < 3; i++) mock.mk({ scope_id: 1, title: "Zz old " + i, owner: "Zz Rita Rep", status: "done", done_at: new Date(Date.now() - (i + 1) * 3600000).toISOString() });
    const d = await setup(browser, { width: 1024, height: 768 }, { pass: "rep", keep: true, hash: "#/done" });
    await doubleTap(d.page, box("Zz old 0"), 250); await d.page.waitForTimeout(300);
    check("double tap: Reopen opens one task again", mock.tasks.filter((t) => t.status === "done").length === 3 && taskOf("Zz old 0").status === "todo" && callsOf("save").length === 1);
    await gone(d.page, "Zz old 0");
    await d.ctx.close();
    mock.reset();
    for (const t of ["Check the strap order", WINDOW, QUOTE]) mock.archive(t, "Zz Lena Lead");
    const a = await setup(browser, { width: 1024, height: 768 }, { pass: "lead", keep: true, hash: "#/archive" });
    await a.page.waitForSelector("#archive-list");
    await doubleTap(a.page, "#archive-list .restore", 220); await a.page.waitForTimeout(300);
    check("double tap: Restore brings one task back", callsOf("archive").length === 1 && mock.tasks.filter((t) => t.archived).length === 2, callsOf("archive").length);
    await a.ctx.close();
  });

  await run("undo", async () => {
    const { ctx, page, errors, net } = await setup(browser, { width: 1024, height: 768 }, { pass: "rep", clock: new Date().toISOString() });
    const later = async (ms) => { await page.clock.fastForward(ms); await page.waitForTimeout(80); };
    check("tick: a box at the left of the row, 44 px, named for its task", await page.$eval(box(QUOTE), (b) => { const r = b.getBoundingClientRect(), t = b.closest(".task").querySelector(".task-title").getBoundingClientRect();
      return b.getAttribute("role") === "checkbox" && b.getAttribute("aria-label") === "Mark done: Send the watch quote" && r.width >= 44 && r.height >= 44 && r.right <= t.left; }));
    const at = (title) => page.$eval(rowOf(title), (n) => Math.round(n.getBoundingClientRect().top)), under = await at("Learn the new collection");
    await page.click(box(QUOTE));
    check("undo: a bar says which task is done and offers Undo", (await undoText(page)) === "Done: Send the watch quote" && (await page.textContent(".kit-undo-btn")) === "Undo" && taskOf(QUOTE).status === "done");
    check("undo: the row is ticked and struck, nothing under it has moved, the counts have gone down", (await ticked(page, QUOTE)) === "true" && (await page.$eval(rowOf(QUOTE) + " .task-title", (n) => getComputedStyle(n).textDecorationLine)) === "line-through"
      && (await at("Learn the new collection")) === under && (await page.textContent("#tab-my .count")) === "5" && (await page.textContent("h2[data-group=week] .count")) === "1");
    await later(14000);
    check("undo: after 14 seconds it is still offered, and the list has not moved", !!(await page.$(".kit-undo-btn")) && (await at("Learn the new collection")) === under);
    await page.click(".kit-undo-btn");
    await page.waitForFunction(() => document.querySelector(".kit-undo-text").textContent === "Undone.");
    check("undo: 'In progress' comes back, by the status alone", taskOf(QUOTE).status === "in_progress" && JSON.stringify(callsOf("save")[1].task) === JSON.stringify({ task_id: taskOf(QUOTE).task_id, status: "in_progress" }), callsOf("save")[1]);
    check("undo: the row is as it was", (await ticked(page, QUOTE)) === "false" && /In progress/.test(await page.textContent(rowOf(QUOTE))) && (await page.textContent("#tab-my .count")) === "6" && (await at("Learn the new collection")) === under);
    await later(4000);
    // nothing taken back: the row goes with the bar
    await page.focus(box(BRACELET)); await page.keyboard.press("Space");
    await undoText(page);
    check("undo: the space bar ticks too, and the keyboard stays on the box", taskOf(BRACELET).status === "done" && await page.evaluate(() => document.activeElement.getAttribute("role") === "checkbox" && /Collect the repaired/.test(document.activeElement.getAttribute("aria-label"))));
    await later(16000); await gone(page, BRACELET);
    check("undo: after 15 seconds the bar goes and the row with it; the keyboard is on the next box", !(await page.$(".kit-undo")) && await page.evaluate(() => /Send the watch quote/.test(document.activeElement.getAttribute("aria-label"))), await page.evaluate(() => document.activeElement.outerHTML.slice(0, 160)));
    // a second task while the first bar is up: the first stays done
    await later(1000);
    await page.click(box(RING)); await undoText(page);
    await page.click(box(WINDOW)); await page.waitForFunction(() => /Polish/.test(document.querySelector(".kit-undo-text").textContent));
    check("undo: a second task takes the bar, the first stays done, both rows stay in their places", (await page.$$(".kit-undo")).length === 1 && finished().sort().join() === [BRACELET, RING, WINDOW].sort().join() && (await titles(page, "#screen-my")).slice(0, 2).join() === [RING, WINDOW].join());
    await page.click(".kit-undo-btn"); await page.waitForFunction(() => document.querySelector(".kit-undo-text").textContent === "Undone.");
    check("undo: it takes back the second only", taskOf(WINDOW).status === "todo" && taskOf(RING).status === "done");
    await later(4000); await gone(page, RING);
    check("undo: then the first row goes", (await titles(page, "#screen-my"))[0] === WINDOW);
    // a press on the ticked box takes it back as well
    await later(1000);
    await page.click(box(QUOTE)); await undoText(page); await later(700);
    await page.click(box(QUOTE)); await page.waitForFunction(() => document.querySelector("#toast").textContent === "Undone.");
    check("undo: a press on the ticked box does the same, and the bar goes", taskOf(QUOTE).status === "in_progress" && !(await page.$(".kit-undo")) && (await ticked(page, QUOTE)) === "false");
    // it fails
    await later(700); await page.click(box(QUOTE)); await undoText(page);
    net.task = [undefined, "abort"]; net.save = ["abort"];                 // it is read first (what was it before?), then sent, then looked for
    await page.click(".kit-undo-btn"); await page.waitForSelector("#toast-stay p");
    check("undo: when it does not get through it is said, with the task's name, and the task is done", /^Send the watch quote: No connection\./.test((await stayed(page)).join()) && taskOf(QUOTE).status === "done" && !(await page.$(".kit-undo")), await stayed(page));
    await page.click("#toast-stay button");
    // another screen: the bar goes along, the list starts afresh
    await later(1000);
    await page.click(box(WINDOW)); await undoText(page);
    await page.click("#tab-team"); await page.waitForSelector("#screen-team");
    check("undo: on another screen it is still offered, and that list does not hold the task", !(await titles(page, "#cols")).includes(WINDOW) && !!(await page.$(".kit-undo-btn")));
    await page.click(".kit-undo-btn"); await page.waitForFunction(() => document.querySelector(".kit-undo-text").textContent === "Undone.");
    check("undo: and works there", taskOf(WINDOW).status === "todo" && (await titles(page, "#cols")).includes(WINDOW));
    await page.click(box(WINDOW)); await undoText(page);
    await page.evaluate(() => lockDown()); await handedOver(page); await page.waitForTimeout(50); await page.clock.fastForward(1000);
    check("undo: a lock ends the chance, and nothing of the task is kept", !(await page.$(".kit-undo")) && await page.evaluate(() => held.size === 0));
    check("undo: no script errors", errors.length === 0, errors);
    await ctx.close();
  });

  // Done, and another status before the first answer: the last press stands, and nothing says "Done" any more
  await run("the status pressed last", async () => {
    const start = async (title) => { const x = await setup(browser, { width: 1280, height: 800 }, { pass: "rep" }); await x.page.click(rowOf(title) + " .task-open"); await reading(x.page, title); return x; };
    const press = (page, v) => page.click(`#t-status [data-v=${v}]`), pressed = (page) => page.$eval("#t-status [aria-pressed=true]", (n) => n.getAttribute("data-v"));
    const bar = (page) => page.$eval(".kit-undo", (n) => n.textContent).catch(() => null), top = (page, title) => page.$eval(rowOf(title), (n) => Math.round(n.getBoundingClientRect().top)).catch(() => null);
    const looks = (page, title) => page.$eval(rowOf(title), (n) => [n.classList.contains("is-done"), n.querySelector(".quick").getAttribute("aria-checked")].join()).catch(() => null), PLAIN = "false,false";
    const still = async (page) => { await page.waitForFunction(() => !saveNow); await page.waitForTimeout(300); };
    // watched on every drawing: was the row away, or ticked, or a bar up, from now on?
    const watch = (page, title) => page.evaluate((t) => { const w = window.__saw = { away: 0, ticked: 0, bar: 0 }; const look = () => { const li = [...document.querySelectorAll("#list .task")].find((n) => n.textContent.includes(t)); if (!li) w.away++; else if (li.querySelector(".quick").getAttribute("aria-checked") === "true") w.ticked++; if (document.querySelector(".kit-undo")) w.bar++; window.__look = requestAnimationFrame(look); }; look(); }, title);
    const saw = (page) => page.evaluate(() => { cancelAnimationFrame(window.__look); return window.__saw; });
    for (const [from, how] of [["the open task", (page) => press(page, "done")], ["its row", (page) => page.click(box(RING))]]) for (const v of ["waiting", "todo"]) {
      const { ctx, page, errors, net } = await start(RING), y = await top(page, RING), under = await top(page, WINDOW), name = `Done in ${from}, then '${v}' at once`;
      net.save = [350, 250]; await how(page); await page.waitForTimeout(80);
      check(`${name}: Done shows in the row and in the open task first`, (await looks(page, RING)) === "true,true" && (await pressed(page)) === "done", [await looks(page, RING), await pressed(page)]);
      await press(page, v); await watch(page, RING); await still(page);
      const w = await saw(page);
      check(`${name}: no bar at any moment, the row never ticked and never away`, w.bar === 0 && w.ticked === 0 && w.away === 0, w);
      check(`${name}: it stands on file, in the open task and in its row, nothing has moved`, taskOf(RING).status === v && (await pressed(page)) === v && (await looks(page, RING)) === PLAIN && (await top(page, RING)) === y && (await top(page, WINDOW)) === under && (await page.textContent("#tab-my .count")) === "6", [taskOf(RING).status, await pressed(page), await looks(page, RING)]);
      check(`${name}: both were sent, in that order; no script errors`, callsOf("save").map((c) => c.task.status).join() === "done," + v && errors.length === 0, errors);
      await ctx.close();
    }
    // Done, Waiting, Done: the last one is Done again, with its bar, and Undo gives back what stood before it
    let { ctx, page, errors, net } = await start(RING);
    net.save = [200, 200, 200]; await press(page, "done"); await press(page, "waiting"); await press(page, "done"); await page.waitForTimeout(250);
    check("Done, Waiting, Done: it stands as pressed last while the first ones are answered", (await pressed(page)) === "done" && (await looks(page, RING)) === "true,true" && (await bar(page)) === null, [await pressed(page), await looks(page, RING), await bar(page)]);
    await still(page); await undoText(page);
    check("Done, Waiting, Done: done on file, one bar", taskOf(RING).status === "done" && (await page.textContent(".kit-undo-text")) === "Done: " + RING && (await looks(page, RING)) === "true,true");
    await page.click(".kit-undo-btn"); await still(page);
    check("Done, Waiting, Done, Undo: Waiting again, and 'Undone.'", taskOf(RING).status === "waiting" && (await page.textContent(".kit-undo-text")) === "Undone." && (await looks(page, RING)) === PLAIN, taskOf(RING).status);
    // the first is there, the second is not taken: done it is, and the row goes; said, with no Undo for it
    net.save = [200, "refused"]; net.task = ["refused"]; await press(page, "done"); await press(page, "todo"); await still(page);
    check("Done, then a status that is not taken: said; it is done, as on file, and its row has gone", taskOf(RING).status === "done" && (await pressed(page)) === "done" && (await stayed(page)).join().startsWith(RING + ": ") && (await top(page, RING)) === null, [await pressed(page), await stayed(page), await looks(page, RING)]);
    check("the status pressed last: no script errors", errors.length === 0, errors);
    await ctx.close();
    // the bar is up and the row held when the other status is pressed: the row stays in its place
    ({ ctx, page, errors, net } = await start(RING)); const y = await top(page, RING);
    await page.click(box(RING)); await undoText(page); net.save = [500]; await press(page, "waiting"); await watch(page, RING); await still(page); const w = await saw(page);
    check("the bar is up, then another status: the bar goes, the row stays where it is, not ticked", w.bar === 0 && w.away === 0 && w.ticked === 0 && (await top(page, RING)) === y && taskOf(RING).status === "waiting", w);
    // pressed as "Done" again from its row while the other status is on its way
    net.save = [300, 200]; await press(page, "in_progress"); await page.waitForTimeout(60); await page.click(box(RING)); await undoText(page); await still(page);
    check("another status, then the box of the row: done, with its bar", taskOf(RING).status === "done" && (await looks(page, RING)) === "true,true" && (await pressed(page)) === "done", [taskOf(RING).status, await looks(page, RING), await pressed(page)]);
    await ctx.close();
    // the form: a status chosen there and Save, behind a Done of the row
    ({ ctx, page, errors, net } = await start(RING)); await edit(page); await page.click("#t-status [data-v=in_progress]");
    net.save = [350]; await page.click(box(RING)); await page.waitForTimeout(60); await page.click("#panel-save"); await page.waitForSelector("#clash");
    check("Done in the row, then Save with another status in the form: asked which one, and no bar", (await bar(page)) === null && (await looks(page, RING)) !== "true,true", [await bar(page), await looks(page, RING)]);
    await page.waitForTimeout(350); await page.click('.kit-dlg-actions button:text-is("Keep mine")'); await still(page);
    check("Done in the row, then Save with another status: mine stands, no bar, no tick", taskOf(RING).status === "in_progress" && (await pressed(page)) === "in_progress" && (await bar(page)) === null && (await looks(page, RING)) === PLAIN, [taskOf(RING).status, await pressed(page), await bar(page), await looks(page, RING)]);
    check("the status pressed last, in the form: no script errors", errors.length === 0, errors);
    await ctx.close();
  });

  // The bar and the ticked row say what is so: they go when the task has become something else
  await run("the bar follows the task", async () => {
    const wide = { width: 1280, height: 800 }, none = async (page) => !(await page.$(".kit-undo")) && !(await page.evaluate(() => held.size));
    const refresh = async (page) => { await page.click("#refresh"); await page.waitForFunction(() => !S.loading); await page.waitForTimeout(250); };
    // nothing to undo: somebody has moved it on
    let { ctx, page, errors } = await setup(browser, wide, { pass: "rep" }), n = 0;
    await page.click(box(RING)); await undoText(page); other("lead", "save", { task: { task_id: taskOf(RING).task_id, status: "waiting" } }); n = callsOf("save").length;
    await page.click(".kit-undo-btn"); await page.waitForFunction((t) => (document.querySelector(".kit-undo-text") || {}).textContent !== t, "Done: " + RING); const says = await page.textContent(".kit-undo-text");
    check("Undo of a task that is not done any more: nothing is sent, and 'Undone.' is not said", says === "The task is not done any more. Nothing was changed." && callsOf("save").length === n && taskOf(RING).status === "waiting", says);
    check("... its row shows how it stands now", /Waiting/.test(await page.textContent(rowOf(RING))) && (await ticked(page, RING)) === "false");
    // the same by the box of the row
    await page.evaluate(() => kitUndoClear()); await page.waitForTimeout(600);
    await page.click(box(WINDOW)); await undoText(page); await page.waitForTimeout(600); other("lead", "save", { task: { task_id: taskOf(WINDOW).task_id, status: "in_progress" } });
    await page.click(box(WINDOW)); await page.waitForFunction(() => !saveNow); await page.waitForTimeout(100);
    check("... the same by the box of the row", (await toastText(page)) === "The task is not done any more. Nothing was changed." && !(await page.$(".kit-undo")), await toastText(page));
    // a Refresh brings the news before anybody presses Undo
    await page.waitForTimeout(600); await page.click(box(QUOTE)); await undoText(page); other("lead", "save", { task: { task_id: taskOf(QUOTE).task_id, status: "waiting" } }); await refresh(page);
    check("moved on by somebody else, Refresh: no bar, and the row as it stands", await none(page) && /Waiting/.test(await page.textContent(rowOf(QUOTE))) && (await ticked(page, QUOTE)) === "false", await ticked(page, QUOTE));
    await page.waitForTimeout(500); await page.click(box(QUOTE)); await undoText(page); await refresh(page);
    check("nothing has happened to it, Refresh: the bar and the ticked row stay", !!(await page.$(".kit-undo-btn")) && (await ticked(page, QUOTE)) === "true");
    other("lead", "archive", { task_id: taskOf(QUOTE).task_id, on: true }); await refresh(page);
    check("archived by somebody else, Refresh: the bar goes", await none(page) && !(await page.$(rowOf(QUOTE))));
    check("the bar follows: no script errors", errors.length === 0, errors);
    await ctx.close();
    // archived by me: from the open task, while the bar about it is up
    ({ ctx, page, errors } = await setup(browser, wide, { pass: "demo", hash: "#/team" }));
    await page.click(rowOf(RING) + " .task-open"); await reading(page, RING); await page.click("#t-status [data-v=done]"); await undoText(page);
    await page.click("#panel-archive"); await yes(page); await page.waitForSelector("#task-panel", { state: "detached" }); await page.waitForTimeout(100);
    check("Archive: the bar about that task goes with it", await none(page) && taskOf(RING).archived);
    // and not the bar about another one
    await page.waitForTimeout(600); await page.click(box(WINDOW)); await undoText(page); await page.click(rowOf(QUOTE) + " .task-open"); await reading(page, QUOTE); await page.click("#panel-archive"); await yes(page); await page.waitForSelector("#task-panel", { state: "detached" }); await page.waitForTimeout(100);
    check("Archive of another task leaves the bar", (await page.textContent(".kit-undo-text")) === "Done: " + WINDOW && (await ticked(page, WINDOW)) === "true");
    await page.click(".kit-undo-btn"); await page.waitForFunction(() => document.querySelector(".kit-undo-text").textContent === "Undone.");
    check("... and Undo works", taskOf(WINDOW).status === "todo");
    check("Archive and the bar: no script errors", errors.length === 0, errors);
    await ctx.close();
    // Russian
    ({ ctx, page } = await setup(browser, wide, { pass: "rep", lang: "ru" }));
    await page.click(box(RING)); await undoText(page); other("lead", "save", { task: { task_id: taskOf(RING).task_id, status: "waiting" } });
    await page.click(".kit-undo-btn"); await page.waitForFunction(() => !/^Готово: /.test(document.querySelector(".kit-undo-text").textContent));
    check("Undo of a task that is not done any more, in Russian", (await page.textContent(".kit-undo-text")) === "Задача уже не «Готово». Ничего не изменено.", await page.textContent(".kit-undo-text"));
    await ctx.close();
  });

  await run("undo and messages", async () => {
    // the bar, the lines that stay and the open task do not lie on each other
    for (const [w, h] of [[1280, 800], [768, 1024], [360, 640]]) {
      const { ctx, page, errors, net } = await setup(browser, { width: w, height: h }, { pass: "rep", touch: w < 1000, lang: "ru" });
      net.save = [{ say: [409, "That is not a status."] }];
      await page.click(box(RING)); await page.waitForSelector("#toast-stay p");
      check(`messages ${w}: a refused tick is told and taken off`, (await ticked(page, RING)) === "false" && taskOf(RING).status === "todo");
      await page.click(box(WINDOW)); await undoText(page); await page.waitForTimeout(300);
      const r = await page.evaluate(() => [".kit-undo", "#toast-stay"].map((s) => { const b = document.querySelector(s).getBoundingClientRect(); return [b.left, b.top, b.right, b.bottom].map(Math.round); }));
      check(`messages ${w}: the lines that stay stand above the bar, both whole on the screen`, r[1][3] <= r[0][1] && r[1][1] >= 0 && r[0][3] <= h && r[0][0] >= 0 && r[0][2] <= w, r);
      await page.click(rowOf(QUOTE) + " .task-open"); await page.waitForSelector("#task-read"); await page.waitForTimeout(300);
      const o = await page.evaluate(() => { const b = document.querySelector(".kit-undo").getBoundingClientRect(), p = document.querySelector("#task-panel"), q = p.getBoundingClientRect(); p.scrollTop = p.scrollHeight; const last = [...p.querySelectorAll("button, summary, textarea")].filter((n) => n.getClientRects().length).pop().getBoundingClientRect();
        return { bar: [b.left, b.top, b.right].map(Math.round), task: Math.round(q.left), last: Math.round(last.bottom) }; });
      check(`messages ${w}: beside an open task the bar stands under the list; over the page the task's last button can be brought above it`, w > 900 ? o.bar[2] <= o.task : o.last <= o.bar[1], o);
      check(`messages ${w}: no script errors`, errors.length === 0, errors);
      await ctx.close();
    }
  });

  await run("reopen", async () => {
    mock.reset();
    // finished by somebody else, long ago as far as the page knows: only the task's history says what it was
    for (const t of [QUOTE, BRACELET, WINDOW]) other("lead", "save", { task: { task_id: taskOf(t).task_id, status: "done" } });
    other("lead", "save", { task: { task_id: taskOf("Learn the new collection").task_id, status: "waiting" } });
    other("lead", "save", { task: { task_id: taskOf("Learn the new collection").task_id, status: "done" } });
    const { ctx, page, errors, net } = await setup(browser, { width: 1024, height: 768 }, { pass: "rep", keep: true, hash: "#/done" });
    const again = async (title) => { await page.waitForTimeout(550); await page.click(box(title)); await gone(page, title); return taskOf(title).status; };
    check("reopen: 'Waiting' comes back, as the history says", (await again("Learn the new collection")) === "waiting", taskOf("Learn the new collection").status);
    check("reopen: with nothing said about it, 'To do'", (await again(WINDOW)) === "todo");
    check("reopen: it is said, with no question and no bar", (await toastText(page)) === "Reopened." && !(await page.$(".kit-undo")));
    // the task is open beside the list: it follows, too, and the press on another status meanwhile stands
    await page.waitForTimeout(550); await page.click(rowOf("Old finished floor task") + " .task-open"); await reading(page, "Old finished floor task"); const o = taskOf("Old finished floor task"), stand = () => page.$eval("#t-status [aria-pressed=true]", (n) => n.getAttribute("data-v"));
    mock.logged(o.title, "changed", "Zz Lena Lead", { changed: ["status:waiting"] }); mock.logged(o.title, "changed", "Zz Lena Lead", { changed: ["status:done"] });
    await page.click(box(o.title)); await page.waitForFunction(() => !saveNow); await page.waitForTimeout(80);
    check("reopen, the task is open beside: it shows the status that came back", o.status === "waiting" && (await stand()) === "waiting", [o.status, await stand()]);
    await page.click("#t-status [data-v=done]"); await undoText(page); await page.evaluate(() => kitUndoClear()); await page.waitForTimeout(700);
    net.save = [250, 150]; await page.click(box(o.title)); await page.waitForTimeout(60); await page.click("#t-status [data-v=in_progress]"); await page.waitForFunction(() => !saveNow); await page.waitForTimeout(80);
    check("reopen, then another status at once: that one stands", o.status === "in_progress" && (await stand()) === "in_progress", [o.status, await stand()]);
    await page.click("#panel-close"); net.save = [];
    // finished and opened again in the meantime: nothing is sent
    other("lead", "save", { task: { task_id: taskOf(BRACELET).task_id, status: "in_progress" } });
    const n = callsOf("save").length;
    check("reopen: opened again by somebody else meanwhile: it stays as they left it", (await again(BRACELET)) === "in_progress" && callsOf("save").length === n);
    await page.waitForTimeout(550);
    net.task = [{ say: [409, "That task was not found."] }];
    await page.click(box(QUOTE)); await page.waitForSelector("#toast-stay p");
    check("reopen: refused as not to be seen: said without its name; the lists still hold it, so its row stands there with its button", (await stayed(page)).join() === "You can no longer see this task." && taskOf(QUOTE).status === "done" && !(await page.isDisabled(box(QUOTE))));
    check("reopen: no script errors", errors.length === 0, errors);
    await ctx.close();
  });

  await run("show more", async () => {
    mock.reset();
    for (let i = 0; i < 70; i++) mock.mk({ scope_id: (i % 5) + 1, title: "Zz old " + String(i).padStart(2, "0"), owner: "Zz Rita Rep", status: "done", done_at: new Date(Date.now() - (i + 1) * 3600000).toISOString() });
    const { ctx, page, errors } = await setup(browser, { width: 390, height: 780 }, { pass: "rep", keep: true, hash: "#/done" });
    const shown = async () => (await titles(page, "#screen-done")).length;
    check("show more: Done shows the newest 30 of 71, and says so", (await shown()) === 30 && (await titles(page, "#screen-done"))[0] === "Zz old 00" && (await page.textContent("#done-more")) === "Show more" && (await page.textContent("#done-count")) === "30 of 71", await shown());
    await page.click("#done-more");
    check("show more: 30 more under them, the keyboard on the first of them", (await shown()) === 60 && await page.evaluate(() => /Zz old 30/.test(document.activeElement.textContent)));
    await page.click(rowOf("Zz old 45") + " .task-open"); await page.waitForSelector("#task-read"); await page.click("#panel-close"); await page.waitForSelector("#task-panel", { state: "detached" });
    check("show more: a task opened and closed: the list is as long as it was", (await shown()) === 60);
    await page.click("#done-more");
    check("show more: then the rest, and nothing more to show", (await shown()) === 71 && !(await page.$("#done-more")) && !(await page.$("#done-count")));
    await page.click("#tab-my"); await page.waitForSelector("#screen-my"); await page.click("#tab-done"); await page.waitForSelector("#screen-done");
    check("show more: coming back to Done starts with 30 again", (await shown()) === 30);
    check("show more: no script errors", errors.length === 0, errors);
    await ctx.close();
  });
};

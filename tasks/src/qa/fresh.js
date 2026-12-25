// The Task tracker's checks: the lists are asked for again, and a redraw takes nothing from the person. (node qa/test.js fresh)
const { mock, check, setup, callsOf, go, other, taskOf, focusIs, stayed, reading, edit } = require("./lib");

const wide = { width: 1280, height: 800 };
const quiet = (page, ms = 200) => page.waitForTimeout(ms);
const names = (page) => page.$$eval("main .task-title", (n) => n.map((x) => x.textContent));
const give = (title, more) => other("demo", "save", { task: Object.assign({ scope_id: 1, title, owner: "Zz Rita Rep" }, more) });
const snaps = () => callsOf("snapshot").length;
const back = (page) => page.evaluate(() => { document.dispatchEvent(new Event("visibilitychange")); });      // the page comes back into sight
const at = (page) => page.textContent("#as-of");

module.exports = async (run, browser) => {
  await run("asked again", async () => {
    const { ctx, page, errors, net } = await setup(browser, wide, { pass: "rep", clock: "2031-10-14T06:10:00Z" });
    check("fresh: the screen says when the list was read, in Tashkent time", (await at(page)) === "As of 11:10", await at(page));
    give("Zz given in the morning");
    await page.click("#tab-team"); await quiet(page);
    check("fresh: a tab asks again: the new task is there", (await names(page)).includes("Zz given in the morning"));
    give("Zz given at noon");
    await back(page); await quiet(page);
    check("fresh: coming back to the page asks again", (await names(page)).includes("Zz given at noon"));
    // Refresh
    give("Zz given at two");
    await page.clock.fastForward("02:00");
    net.snapshot = 300;
    const n0 = snaps();
    await page.click("#refresh"); await quiet(page, 80);
    check("fresh: Refresh: the old list stays while it is asked", (await page.isDisabled("#refresh")) && (await page.textContent("#refresh")) === "Refreshing…" && (await names(page)).includes("Zz given at noon"));
    await page.waitForFunction(() => !document.querySelector("#refresh").disabled);
    check("fresh: Refresh brings the new task and the new time, with one request, and keeps the keyboard", (await names(page)).includes("Zz given at two") && (await at(page)) === "As of 11:12" && snaps() === n0 + 1 && await focusIs(page, "#refresh"), [await at(page), snaps() - n0]);
    // it does not come: the list stays, and why
    net.snapshot = ["abort"];
    await page.click("#refresh"); await page.waitForSelector("#stale-err");
    check("fresh: Refresh without a line: the list stays, and the page says so", (await names(page)).includes("Zz given at two") && (await page.textContent("#stale-err")) === "No connection. Check the Wi-Fi and try again. The list below is from 11:12.", await page.textContent("#stale-err"));
    await page.evaluate(() => setLang("ru"));
    check("fresh: in Russian", (await at(page)) === "На 11:12" && (await page.textContent("#refresh")) === "Обновить" && (await page.textContent("#stale-err")) === "Нет связи. Проверьте Wi-Fi и попробуйте ещё раз. Список ниже загружен в 11:12.", await page.textContent("#stale-err"));
    await page.evaluate(() => setLang("en"));
    delete net.snapshot;
    await page.click("#refresh"); await page.waitForSelector("#stale-err", { state: "detached" });
    check("fresh: the next Refresh takes the line away", (await names(page)).includes("Zz given at two"));
    check("fresh: no script errors", errors.length === 0, errors);
    await ctx.close();
  });

  await run("quietly", async () => {
    const { ctx, page, errors, net } = await setup(browser, wide, { pass: "rep", clock: "2031-10-14T06:10:00Z" });
    const pass = async (t) => { await page.clock.fastForward(t); await quiet(page, 120); };
    // a turn of the wheel, and the page has heard of it (the browser may tell it a moment later)
    const touch = async () => { const heard = page.evaluate(() => new Promise((r) => addEventListener("wheel", () => r(), { once: true, capture: true, passive: true }))); await page.waitForTimeout(20); await page.mouse.wheel(0, 1); await heard; };
    await quiet(page, 50); const n0 = snaps();
    await page.clock.fastForward("01:00"); await touch(); await pass("01:00");
    check("quietly: not asked again within a few minutes", snaps() === n0);
    give("Zz given quietly");
    await pass("03:00");
    check("quietly: after some minutes the list is asked again by itself", snaps() === n0 + 1 && (await names(page)).includes("Zz given quietly"), snaps() - n0);
    // the service counts every request as use of the session, so nobody there means no more requests: the session still ends
    await pass("05:00"); await pass("05:00"); await pass("05:00");
    check("quietly: nobody at the page: it stops asking, so the session can end", snaps() === n0 + 1, snaps() - n0);
    give("Zz while nobody looked");
    await touch(); await pass("00:31");
    check("quietly: somebody there again: asked at once", snaps() === n0 + 2 && (await names(page)).includes("Zz while nobody looked"), snaps() - n0);
    // it fails: nothing jumps, the time stays the old one
    net.snapshot = ["abort"];
    const was = await at(page);
    await page.clock.fastForward("01:00"); await touch(); await pass("04:00");
    check("quietly: a quiet request that fails says nothing, the time stays", snaps() === n0 + 2 && !(await page.$("#stale-err")) && (await at(page)) === was && (await stayed(page)).length === 0);
    check("quietly: no script errors", errors.length === 0, errors);
    await ctx.close();
  });

  await run("midnight", async () => {
    const { ctx, page, errors } = await setup(browser, wide, { pass: "rep", clock: "2031-10-14T18:58:00Z", keep: true });
    await ctx.close();
    mock.reset();
    // 23:58 in Tashkent on 14 October; the device may stand anywhere
    const m = await setup(browser, wide, { pass: "rep", clock: "2031-10-14T18:58:00Z", keep: true, hash: "#/my" });
    other("demo", "save", { task: { task_id: taskOf("Polish the window display").task_id, due_on: "2031-10-14" } });
    other("demo", "save", { task: { task_id: taskOf("Send the watch quote").task_id, due_on: "2031-10-15" } });
    await m.page.click("#refresh"); await quiet(m.page);
    const group = (t) => m.page.evaluate((t) => { const li = [...document.querySelectorAll("main .task")].find((n) => n.textContent.includes(t)); return li && li.closest("[data-group]").getAttribute("data-group"); }, t);
    check("midnight: before: today and this week", (await group("Polish the window")) === "today" && (await group("Send the watch")) === "week", [await group("Polish the window"), await group("Send the watch")]);
    await m.page.clock.fastForward("02:31"); await quiet(m.page);
    check("midnight: after midnight in Tashkent: overdue and today, with nobody touching anything", (await group("Polish the window")) === "overdue" && (await group("Send the watch")) === "today", [await group("Polish the window"), await group("Send the watch")]);
    check("midnight: no script errors", m.errors.length === 0 && errors.length === 0, m.errors);
    await m.ctx.close();
    // the open task: its Due follows the day, by the clock and also when the page comes back into sight after midnight
    for (const how of ["by the clock", "coming back"]) {
      mock.reset();
      const o = await setup(browser, wide, { pass: "rep", clock: "2031-10-14T18:58:00Z", keep: true, hash: "#/my" }), t = taskOf("Polish the window display");
      other("demo", "save", { task: { task_id: t.task_id, due_on: "2031-10-14" } }); await o.page.click("#refresh"); await quiet(o.page);
      await o.page.evaluate((id) => openTask(id), t.task_id); await reading(o.page);
      const due = () => o.page.$eval("#t-facts .fact:nth-child(2) dd", (n) => [n.textContent, n.classList.contains("strong")].join()); const before = await due();
      await o.page.fill("#t-comment", "Zz half a comment"); await o.page.evaluate(() => document.querySelector("#t-comment").setSelectionRange(3, 7));
      if (how === "coming back") await o.page.evaluate(() => { window.__clocked = byTheClock; byTheClock = () => {}; });
      await o.page.clock.fastForward("02:31"); if (how === "coming back") await back(o.page); await quiet(o.page);
      check(`midnight, the open task (${how}): 14 Oct is overdue, in bold and in words, as in its row`, before === "14 Oct 2031,false" && (await due()) === "14 Oct 2031, Overdue,true" && (await o.page.$eval(`.task[data-id="${t.task_id}"]`, (n) => n.classList.contains("is-late"))), [before, await due()]);
      check(`midnight, the open task (${how}): what is being typed stays, with the caret`, JSON.stringify(await o.page.evaluate(() => { const a = document.activeElement; return [a.id, a.value, a.selectionStart, a.selectionEnd]; })) === '["t-comment","Zz half a comment",3,7]' && o.errors.length === 0, o.errors);
      await o.ctx.close();
    }
  });

  // The right to see clients' names is taken away while a task is open: with the next refresh its names go, too
  await run("the right to clients' names goes", async () => {
    const RING = "Call back about the ring size", BRACELET = "Collect the repaired bracelet", u = mock.PASSCODES.rep;
    const refresh = async (page) => { await page.click("#refresh"); await page.waitForFunction(() => !S.loading && !saveNow); await quiet(page); };
    const NAMES = /Amira|Clara|Boris Stone|ZZC-/, seen = (page) => page.evaluate(() => { const p = S.panel, keep = [p.task, p.form, p.base, p.found, p.find]; return document.querySelector("#task-panel").innerText + [...document.querySelectorAll("#task-panel a, #task-panel input, #task-panel [aria-label]")].map((n) => [n.href, n.value, n.getAttribute("aria-label")].join(" ")).join(" ") + JSON.stringify(keep); });
    try {
      let { ctx, page, errors, net } = await setup(browser, wide, { pass: "rep" }); const t = taskOf(RING), open = (title) => page.evaluate((x) => { openTask(S.doc.tasks.find((y) => y.title === x).task_id); }, title);
      // read
      await open(RING); await reading(page, RING); const before = NAMES.test(await seen(page)); u.crm = false; net.task = "abort"; await refresh(page); net.task = undefined;
      check("names, read: they go from the open task, on the screen and in memory, also when it cannot be read again", before && !NAMES.test(await seen(page)) && /Client attached/.test(await page.textContent("#t-clients")) && !(await page.$("#t-links")), await page.textContent("#task-panel"));
      check("names, read: and the page does not take it for something typed", !(await page.evaluate(() => panelDirty())));
      await page.click("#panel-close");
      // in the form, with another field changed and a client being looked for
      u.crm = true; await refresh(page); await open(BRACELET); await reading(page, BRACELET); await edit(page); await page.fill("#t-notes", "Zz note"); await page.fill("#t-client-q", "Amira"); await page.waitForSelector("#t-found .found-pick");
      u.crm = false; await refresh(page); const b = taskOf(BRACELET);
      check("names, in the form: they go, the search too; what is typed stays", !NAMES.test(await seen(page)) && !(await page.$("#t-client-q")) && /2 clients attached/.test(await page.textContent("#t-clients")) && (await page.inputValue("#t-notes")) === "Zz note", await page.textContent("#task-panel"));
      await page.click("#panel-save"); await reading(page, BRACELET);
      check("names, in the form: Save sends the note alone, the clients stay on file", b.notes === "Zz note" && b.clients.length === 2 && Object.keys(callsOf("save").pop().task).sort().join() === "notes,task_id", callsOf("save").pop());
      await page.click("#panel-close");
      // a new task with a client chosen
      u.crm = true; await refresh(page); await page.click("#new-task"); await page.waitForSelector("#task-form"); await page.fill("#t-title", "Zz new"); await page.fill("#t-client-q", "Vale"); await page.click("#t-found .found-pick"); u.crm = false; await refresh(page);
      check("names, a new task: they go, the title stays", !NAMES.test(await seen(page)) && (await page.inputValue("#t-title")) === "Zz new", await page.textContent("#task-panel"));
      await page.click("#panel-save"); await reading(page, "Zz new"); check("names, a new task: it is added without a client", taskOf("Zz new").clients.length === 0);
      check("names: no script errors", errors.length === 0, errors);
      await ctx.close();
    } finally { u.crm = true; }
  });

  await run("a redraw takes nothing", async () => {
    const { ctx, page, errors, net } = await setup(browser, { width: 1280, height: 500 }, { pass: "rep" });
    for (let i = 0; i < 12; i++) give("Zz row " + i, { due_on: mock.day(3) });
    await page.click("#refresh"); await quiet(page);
    // the keyboard on a row, the page scrolled
    const id = taskOf("Zz row 9").task_id;
    await page.focus(`.task[data-id="${id}"] .task-open`);
    const y0 = await page.evaluate(() => { window.scrollBy(0, 40); return Math.round(window.scrollY); });
    give("Zz row late", { due_on: mock.day(3) });
    await back(page); await quiet(page);
    check("redraw: the keyboard stays on its row, the page where it was", (await names(page)).includes("Zz row late") && await focusIs(page, `.task[data-id="${id}"] .task-open`) && Math.abs((await page.evaluate(() => window.scrollY)) - y0) < 2, [y0, await page.evaluate(() => window.scrollY)]);
    // the row goes to another group: the keyboard goes with it
    other("demo", "save", { task: { task_id: id, due_on: mock.day(-1) } });
    await back(page); await quiet(page);
    check("redraw: the row moves to another group: the keyboard goes with it", await focusIs(page, `ul[data-group=overdue] .task[data-id="${id}"] .task-open`));
    // the search box of Team: the text, the caret, the marked part
    await go(page, "#/team"); await quiet(page);
    check("redraw: a new screen starts at its top", (await page.evaluate(() => window.scrollY)) === 0);
    await page.fill("#f-q", "Zz row"); await page.evaluate(() => { const n = document.querySelector("#f-q"); n.focus(); n.setSelectionRange(3, 5); });
    give("Zz row later still");
    await back(page); await quiet(page);
    check("redraw: the search keeps its text, the keyboard and what is marked", (await names(page)).includes("Zz row later still") && JSON.stringify(await page.evaluate(() => { const a = document.activeElement; return [a.id, a.value, a.selectionStart, a.selectionEnd]; })) === '["f-q","Zz row",3,5]');
    // a word being put together, or a card being dragged: the redraw waits
    await page.evaluate(() => document.querySelector("#f-q").dispatchEvent(new CompositionEvent("compositionstart", { bubbles: true })));
    give("Zz row while composing");
    await back(page); await quiet(page);
    const before = await names(page);
    await page.evaluate(() => document.querySelector("#f-q").dispatchEvent(new CompositionEvent("compositionend", { bubbles: true })));
    await quiet(page, 60);
    check("redraw: it waits while a word is being put together, then comes", !before.includes("Zz row while composing") && (await names(page)).includes("Zz row while composing"));
    await page.fill("#f-q", "");
    await page.evaluate(() => { const c = document.querySelector("main .task"); window.__card = c; c.dispatchEvent(new DragEvent("dragstart", { bubbles: true, dataTransfer: new DataTransfer() })); });
    give("Zz row while dragging");
    await back(page); await quiet(page);
    const held = await page.evaluate(() => window.__card.isConnected);
    await page.evaluate(() => window.__card.dispatchEvent(new DragEvent("dragend", { bubbles: true })));
    await quiet(page, 60);
    check("redraw: it waits while a card is dragged, then comes", held && (await names(page)).includes("Zz row while dragging"));
    check("redraw: no script errors", errors.length === 0, errors);
    await ctx.close();
  });

  await run("the open task and the news", async () => {
    const { ctx, page, errors, net } = await setup(browser, wide, { pass: "rep" });
    const t = taskOf("Call back about the ring size"), id = t.task_id;
    await page.evaluate((i) => openTask(i), id); await reading(page); await edit(page);
    await page.fill("#t-title", "Zz being typed"); await page.fill("#t-step", "Zz half a step"); await page.fill("#t-comment", "Zz half a comment");
    await page.evaluate(() => { const n = document.querySelector("#t-comment"); n.focus(); n.setSelectionRange(2, 4); document.querySelector("#task-panel").scrollTop = 120; });
    const top = await page.evaluate(() => document.querySelector("#task-panel").scrollTop);
    other("demo", "save", { task: { task_id: id, due_on: "2031-12-26", title: "Zz their title" } });
    other("demo", "comment", { task_id: id, body: "Zz she rang" });
    await back(page);
    await page.waitForFunction(() => [...document.querySelectorAll(".comment p")].some((n) => n.textContent === "Zz she rang"));
    check("open task: what others changed comes in, where nothing was typed", (await page.inputValue("#t-due")) === "2031-12-26");
    check("open task: everything typed stays", (await page.inputValue("#t-title")) === "Zz being typed" && (await page.inputValue("#t-step")) === "Zz half a step" && (await page.inputValue("#t-comment")) === "Zz half a comment");
    check("open task: the keyboard, the marked part and the scroll stay", JSON.stringify(await page.evaluate(() => { const a = document.activeElement; return [a.id, a.selectionStart, a.selectionEnd]; })) === '["t-comment",2,4]' && Math.abs((await page.evaluate(() => document.querySelector("#task-panel").scrollTop)) - top) < 2);
    await page.fill("#t-step", ""); await page.fill("#t-comment", "");
    await page.click("#panel-save"); await page.waitForSelector("#clash");
    check("open task: the title both changed is still asked about", (await page.textContent("#clash .theirs")) === "Zz their title");
    await page.keyboard.press("Escape"); await page.waitForSelector("#clash", { state: "detached" });
    // archived by somebody else: what is typed stays, Save says why it cannot
    other("lead", "archive", { task_id: id, on: true });
    await back(page); await quiet(page);
    check("open task: archived by somebody else: it stays open with the typing", (await page.inputValue("#t-title")) === "Zz being typed");
    check("open task: no script errors", errors.length === 0, errors);
    await ctx.close();
    // an answer read before a save does not put the old text back
    const s = await setup(browser, wide, { pass: "rep" });
    s.net.snapshot = [500];
    await back(s.page); await quiet(s.page, 60);
    await s.page.click(".task:has-text('Polish the window') .quick"); await quiet(s.page, 700);
    await s.page.evaluate(() => kitUndoClear()); await quiet(s.page, 300);      // the row is held until the undo bar is gone
    check("open task: a list read before 'Mark done' does not bring the task back", !(await names(s.page)).includes("Polish the window display") && taskOf("Polish the window display").status === "done", await names(s.page));
    check("open task: (2) no script errors", s.errors.length === 0, s.errors);
    await s.ctx.close();
  });
};

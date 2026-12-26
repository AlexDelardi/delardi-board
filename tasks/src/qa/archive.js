// The Task tracker's checks: the Archive of a manager. (node qa/test.js archive)
const {
  mock, CF, yes, no, check, setup, loaded, noHScroll, titles, callsOf, toastText, stayed, go, openMenu, closeMenu,
  chooseLang, shot, archRows, archList, focusIs, openTitle, taskOf, other,
} = require("./lib");

// A press right after the list has moved counts as the second tap of a double tap and does nothing: one that is meant comes later.
const apart = (page) => page.waitForTimeout(550);

module.exports = async (run, browser) => {
  // ---- the archive: managers only; Restore asks nothing (a "Neither" action: no confirm box, no undo bar)
  const seedArchive = () => {
    mock.reset();
    mock.archive("Check the strap order", "Zz Lena Lead", "2026-12-09T05:00:00.000Z");
    mock.archive("Count the showcase stock", "Zz Tessa Boss", "2026-11-03T05:00:00.000Z").owner = null;
    mock.archive("Learn the new collection");                                   // archived with no line in its history
    mock.archive("Plan the gifting campaign", "Zz Tessa Boss", "2026-12-01T05:00:00.000Z");   // Backoffice
  };

  await run("archive rights", async () => {
    seedArchive();
    const { ctx, page, errors } = await setup(browser, { width: 1024, height: 768 }, { pass: "rep", keep: true });
    check("archive: no tab without the manage right", !(await page.$("#tab-archive")) && (await page.$$eval(".kit-tabs .kit-tab", (ns) => ns.map((n) => n.id).join())) === "tab-my,tab-team,tab-done");
    await openMenu(page);
    check("archive: nor a section in the menu", !/archive/i.test(await page.$$eval("#kit-menu [data-part=sections] a", (ns) => ns.map((n) => n.getAttribute("href")).join())));
    await closeMenu(page);
    await go(page, "#/archive");
    await page.waitForFunction(() => location.hash === "#/my");
    await page.waitForFunction(() => (document.querySelector("h1.title") || {}).textContent === "My tasks");
    check("archive: the address typed by a non-manager goes to My tasks, and the archive is never asked for", !(await page.$("#screen-archive")) && callsOf("archived").length === 0);
    const refused = await page.evaluate(() => api("archived").then(() => "let in", (e) => e.status + " " + e.message));
    check("archive: the service refuses a non-manager in words", refused === "409 Only a manager can see the archive.", refused);
    check("archive rights: no script errors", errors.length === 0, errors);
    await ctx.close();
    // the address opened directly, before the tasks have loaded
    seedArchive();
    const d = await setup(browser, { width: 1024, height: 768 }, { pass: "rep", keep: true, hash: "#/archive" });
    await d.page.waitForFunction(() => location.hash === "#/my" && (document.querySelector("h1.title") || {}).textContent === "My tasks");
    check("archive: opened by its address, a non-manager lands on My tasks", callsOf("archived").length === 0);
    await d.ctx.close();
  });

  await run("archive list", async () => {
    seedArchive();
    const { ctx, page, errors } = await setup(browser, { width: 1024, height: 768 }, { pass: "lead", keep: true });
    check("archive: a manager has the tab, last, named Archive", (await page.$$eval(".kit-tabs .kit-tab", (ns) => ns.map((n) => n.id).join())) === "tab-my,tab-team,tab-done,tab-archive" && (await page.textContent("#tab-archive")) === "Archive");
    check("archive: archived tasks are in no live list", !(await page.evaluate(() => S.doc.tasks.some((t) => t.archived || /strap order|showcase stock|new collection/.test(t.title)))));
    await page.click("#tab-archive"); await archList(page);
    check("archive: the section opens on its own address, marked current", (await page.textContent("h1.title")) === "Archive" && (await page.evaluate(() => location.hash)) === "#/archive" && (await page.getAttribute("#tab-archive", "aria-current")) === "page" && !(await page.$("#new-task")));
    check("archive: one request, and nothing but the session in it", callsOf("archived").length === 1 && JSON.stringify(Object.keys(callsOf("archived")[0]).sort()) === '["action","token"]', callsOf("archived"));
    check("archive: what this manager may see, the newest archive first, one with no date last", JSON.stringify(await archRows(page)) === JSON.stringify(["Check the strap order", "Count the showcase stock", "Learn the new collection"]), await archRows(page));
    const row = (i) => `#archive-list .task >> nth=${i}`;
    const meta0 = await page.textContent(row(0) + " >> .task-meta");
    check("archive: a row shows ribbon and scope, the owner, who archived it and when (9 Dec 2026)", (await page.textContent(row(0) + " >> .where")) === "Shop floor / Aftersales" && (await page.textContent(row(0) + " >> .who")) === "Zz Rita Rep"
      && (await page.textContent(row(0) + " >> .arch")) === "Archived by Zz Lena Lead, 9 Dec 2026", meta0);
    check("archive: a task with no owner reads Nobody", (await page.textContent(row(1) + " >> .who")) === "Nobody" && (await page.textContent(row(1) + " >> .arch")) === "Archived by Zz Tessa Boss, 3 Nov 2026");
    check("archive: with no record of who and when, just Archived", (await page.textContent(row(2) + " >> .arch")) === "Archived");
    check("archive: a row is named by its title, owner and archive line", (await page.getAttribute(row(0) + " >> .task-open", "aria-label")) === "Check the strap order, Zz Rita Rep, Archived by Zz Lena Lead, 9 Dec 2026"
      && (await page.getAttribute(row(1) + " >> .task-open", "aria-label")) === "Count the showcase stock, Nobody, Archived by Zz Tessa Boss, 3 Nov 2026" && (await page.getAttribute(row(2) + " >> .task-open", "aria-label")) === "Learn the new collection, Zz Rita Rep, Archived",
      await page.getAttribute(row(0) + " >> .task-open", "aria-label"));
    check("archive: the date is one piece that does not wrap", (await page.textContent(row(0) + " >> .arch .when")) === "9 Dec 2026" && (await page.$eval(row(0) + " >> .arch .when", (n) => getComputedStyle(n).whiteSpace)) === "nowrap" && !(await page.$(row(2) + " >> .arch .when")));
    check("archive: every row has Restore, 44 px, named for its task; no Mark done", await page.$$eval("#archive-list .task", (ns) => ns.length === 3 && ns.every((n) => { const b = n.querySelectorAll("button.btn"); if (b.length !== 1) return false;
      const r = b[0].getBoundingClientRect(); return b[0].textContent === "Restore" && r.height >= 44 && r.width >= 44 && b[0].getAttribute("aria-label") === "Restore: " + n.querySelector(".task-title").textContent; })));
    check("archive: no cap line when everything is shown", !(await page.$("#archive-cap")));
    // opening one: the existing panel, read-only
    await page.click(row(0) + " >> .task-open"); await page.waitForSelector("#panel-archived");
    check("archive: a row opens the task in the panel, through the task action", callsOf("task").length === 1 && (await page.textContent("#task-name")) === "Check the strap order");
    check("archive: the panel says the task is archived, with Restore", (await page.textContent("#panel-archived span")) === "This task is archived. Restore it to change it." && (await page.textContent("#panel-restore")) === "Restore"
      && await page.$eval("#panel-restore", (b) => b.getBoundingClientRect().height >= 44));
    check("archive: the panel is read-only: no form, no field that is not disabled, nothing to edit, save, archive, add or comment", await page.evaluate(() => !document.querySelector("#task-form") && [...document.querySelectorAll("#task-panel :is(input, select, textarea)")].every((n) => n.matches(":disabled"))
      && !document.querySelector("#panel-edit, #t-status, #panel-save, #panel-archive, #t-comment, #t-comment-send, #t-step, #t-step-add, #t-client-q, .step-x, .chip-x") && !!document.querySelector("#t-comments") && !!document.querySelector("#t-history")));
    check("archive: the history names the archiving", /archived/.test(await page.textContent("#t-history")));
    await page.keyboard.press("Escape"); await page.waitForSelector("#task-panel", { state: "detached" });
    check("archive: the read-only panel closes without a question", !(await page.$(CF)) && callsOf("save").length === 0);
    // a failed restore: said as the page says other errors, the row stays
    mock.failNext = "archive";
    await apart(page); await page.click(row(0) + " >> .restore");
    await page.waitForSelector("#toast-stay p");
    check("archive: a failed restore says so and keeps the row, its button ready and focused", (await stayed(page)).join() === "Check the strap order: Something went wrong on the server." && (await archRows(page)).length === 3 && mock.tasks.find((t) => t.title === "Check the strap order").archived
      && !(await page.isDisabled(row(0) + " >> .restore")) && await focusIs(page, "#archive-list .task .restore"));
    // a double tap: one request; no confirm box, no undo bar
    const before = callsOf("archive").length;
    mock.delay.archive = 300;
    await page.evaluate(() => { const b = document.querySelector("#archive-list .task .restore"); b.click(); b.click(); });
    const loads = callsOf("snapshot").length;
    check("archive: Restore is disabled while it runs, and asks nothing", (await page.isDisabled(row(0) + " >> .restore")) && !(await page.$(CF)));
    await page.evaluate(() => restoreTask(document.querySelector("#archive-list .task").getAttribute("data-id")));   // and a third, past the button
    await page.waitForFunction(() => document.querySelectorAll("#archive-list .task").length === 2);
    delete mock.delay.archive;
    const sent = callsOf("archive").slice(before);
    check("archive: a double tap restores once, with on: false", sent.length === 1 && sent[0].on === false && sent[0].task_id === mock.tasks.find((t) => t.title === "Check the strap order").task_id, sent);
    check("archive: Restored. is said, with no confirm box and no undo bar", (await toastText(page)) === "Restored." && !(await page.$(CF)) && !(await page.$(".kit-undo")));
    check("archive: the row leaves the list and focus moves to the next row's Restore", JSON.stringify(await archRows(page)) === JSON.stringify(["Count the showcase stock", "Learn the new collection"]) && await focusIs(page, "#archive-list .task .restore"));
    check("archive: the task is back in the live tasks, without another load", !mock.tasks.find((t) => t.title === "Check the strap order").archived && callsOf("snapshot").length === loads
      && await page.evaluate(() => S.doc.tasks.filter((t) => t.title === "Check the strap order" && t.archived === false).length === 1));
    await go(page, "#/team");
    check("archive: and on the Team board again", (await titles(page, "#cols")).includes("Check the strap order"));
    await go(page, "#/archive"); await archList(page);
    check("archive: the section asks afresh each time it is opened", callsOf("archived").length === 2 && (await archRows(page)).length === 2);
    // Restore from the panel
    await page.click(row(1) + " >> .task-open"); await page.waitForSelector("#panel-restore");
    await page.click("#panel-restore");
    await page.waitForSelector("#task-panel", { state: "detached" });
    check("archive: Restore in the panel restores, closes the panel and takes the row away", (await toastText(page)) === "Restored." && !(await page.$(CF)) && JSON.stringify(await archRows(page)) === JSON.stringify(["Count the showcase stock"])
      && !mock.tasks.find((t) => t.title === "Learn the new collection").archived && await focusIs(page, "#archive-list .task .restore"));
    // the last one: the empty state, focus on the heading
    await apart(page); await page.click(row(0) + " >> .restore");
    await page.waitForSelector("#archive-empty");
    check("archive: with the last row gone it says Nothing is archived., focus on the heading", (await page.textContent("#archive-empty")) === "Nothing is archived." && !(await page.$("#archive-list")) && await focusIs(page, "#screen-archive h1.title"));
    await go(page, "#/team");
    check("archive: a task restored with no owner is on the board as nobody's", /Nobody/.test(await page.textContent(".task:has-text('Count the showcase stock') .who")));
    // archive from a live task's panel, then find it in the archive with today's date and my name
    await page.click(".task:has-text('Polish the window display') .task-open"); await page.waitForSelector("#panel-archive");
    check("archive: a live task's panel is as before: Edit, Archive, no archived line", !!(await page.$("#panel-edit")) && !(await page.$("#panel-archived")));
    await page.click("#panel-archive"); await yes(page);
    await page.waitForSelector("#task-panel", { state: "detached" });
    await page.click("#tab-archive"); await archList(page);
    const today = await page.evaluate(() => fmtDate(new Date().toISOString()));
    check("archive: a task archived just now is listed with my name and today's date", JSON.stringify(await archRows(page)) === JSON.stringify(["Polish the window display"]) && (await page.textContent(row(0) + " >> .arch")) === "Archived by Zz Lena Lead, " + today && /^\d{1,2} [A-Z][a-z]{2} \d{4}$/.test(today), today);
    // keyboard: the row and its Restore are both reached by Tab, Restore works from the keyboard
    await page.focus(row(0) + " >> .task-open"); await page.keyboard.press("Tab");
    check("archive: Tab goes from the row to its Restore", await focusIs(page, "#archive-list .task .restore"));
    await page.keyboard.press("Enter");
    await page.waitForSelector("#archive-empty");
    check("archive: Enter on Restore restores", (await toastText(page)) === "Restored." && !mock.tasks.find((t) => t.title === "Polish the window display").archived);
    check("archive list: no script errors", errors.length === 0, errors);
    await ctx.close();
  });

  await run("archive states", async () => {
    // loading, a failed load with Try again
    seedArchive();
    const { ctx, page, errors } = await setup(browser, { width: 1024, height: 768 }, { pass: "lead", keep: true });
    mock.delay.archived = 400;
    await go(page, "#/archive");
    check("archive: while it loads it says so", (await page.textContent("#archive-loading")) === "Loading the archive…" && (await page.getAttribute("#archive-loading", "role")) === "status");
    await archList(page);
    delete mock.delay.archived;
    await go(page, "#/my");
    mock.failNext = "archived";
    await go(page, "#/archive"); await page.waitForSelector("#archive-err");
    check("archive: a failed load says so and offers Try again", /Something went wrong on the server\./.test(await page.textContent("#archive-err")) && (await page.getAttribute("#archive-err", "role")) === "alert" && (await page.textContent("#archive-err .btn")) === "Try again");
    await page.click("#archive-err .btn"); await page.waitForSelector("#archive-list");
    check("archive: trying again loads the list", (await archRows(page)).length === 3);
    // the manage right taken away while the section is open: the refusal is shown as said
    mock.PASSCODES.lead.manage = false;
    await apart(page); await page.click("#archive-list .task .restore");
    await page.waitForSelector("#toast-stay p");
    check("archive: a refusal from the server is shown in its words, and the row stays", /: Only a manager can archive a task\.$/.test((await stayed(page)).join()) && (await archRows(page)).length === 3);
    mock.PASSCODES.lead.manage = true;
    check("archive states: no script errors", errors.length === 0, errors);
    await ctx.close();
    // empty from the start
    const e = await setup(browser, { width: 1024, height: 768 }, { pass: "lead", hash: "#/archive" });
    await e.page.waitForSelector("#archive-empty");
    check("archive: nothing archived says so", (await e.page.textContent("#archive-empty")) === "Nothing is archived." && !(await e.page.$("#archive-list")) && !(await e.page.$("#archive-cap")));
    await e.ctx.close();
    // more than the list holds: 203 archived, 200 shown
    mock.reset();
    for (let i = 0; i < 203; i++) { mock.mk({ scope_id: 1, title: "Zz old task " + String(i).padStart(3, "0"), owner: "Zz Rita Rep" }); mock.archive("Zz old task " + String(i).padStart(3, "0"), "Zz Lena Lead", new Date(Date.UTC(2026, 0, 1 + i, 5)).toISOString()); }
    const c = await setup(browser, { width: 1024, height: 768 }, { pass: "lead", keep: true, hash: "#/archive" });
    await c.page.waitForSelector("#archive-list");
    check("archive: at most 200 are shown, the newest first, and a quiet line says how many there are", (await archRows(c.page)).length === 200 && (await archRows(c.page))[0] === "Zz old task 202" && (await c.page.textContent("#archive-cap")) === "Showing the latest 200 of 203."
      && await c.page.$eval("#archive-cap", (n) => n.classList.contains("small")), await c.page.textContent("#archive-cap").catch(() => null));
    // a restore from a capped list: the list is fetched again, quietly, and a hidden task takes the freed place
    mock.delay.archived = 250;
    await apart(c.page); await c.page.click("#archive-list .task .restore");
    await c.page.waitForFunction(() => document.querySelectorAll("#archive-list .task").length === 199);
    check("archive: the line follows a restore at once, the list still on the screen", (await c.page.textContent("#archive-cap")) === "Showing the latest 199 of 202." && !(await c.page.$("#archive-loading")));
    await c.page.waitForFunction(() => document.querySelectorAll("#archive-list .task").length === 200);
    delete mock.delay.archived;
    check("archive: then the archive is asked for again: 200 shown once more, a hidden task among them, the line right", callsOf("archived").length === 2 && (await archRows(c.page))[0] === "Zz old task 201" && (await archRows(c.page))[199] === "Zz old task 002"
      && (await c.page.textContent("#archive-cap")) === "Showing the latest 200 of 202." && !(await c.page.$("#archive-loading")), [callsOf("archived").length, (await archRows(c.page))[199]]);
    check("archive: focus stays on the first row's Restore through the quiet refetch", await focusIs(c.page, "#archive-list .task .restore"));
    // down to what the list holds: no line, and no more refetching
    await apart(c.page); await c.page.click("#archive-list .task .restore"); await c.page.waitForFunction(() => document.querySelectorAll("#archive-list .task").length === 200 && document.querySelector("#archive-list .task-title").textContent === "Zz old task 200");
    await apart(c.page); await c.page.click("#archive-list .task .restore"); await c.page.waitForFunction(() => document.querySelector("#archive-list .task-title").textContent === "Zz old task 199" && !document.querySelector("#archive-cap"));
    const asked = callsOf("archived").length;
    await apart(c.page); await c.page.click("#archive-list .task .restore"); await c.page.waitForFunction(() => document.querySelectorAll("#archive-list .task").length === 199);
    await c.page.waitForTimeout(150);
    check("archive: with everything shown there is no line, and a restore asks for nothing more", asked === 4 && callsOf("archived").length === 4 && !(await c.page.$("#archive-cap")), [asked, callsOf("archived").length]);
    check("archive cap: no script errors", c.errors.length === 0, c.errors);
    await c.ctx.close();
  });

  await run("archive stale rows and races", async () => {
    // a rep's list still holds a task a manager has since archived: the panel says so, with no Restore
    mock.reset();
    const r = await setup(browser, { width: 1024, height: 768 }, { pass: "rep", keep: true });
    mock.archive("Check the strap order", "Zz Lena Lead", "2026-12-09T05:00:00.000Z");
    await r.page.click(".task:has-text('Check the strap order') .task-open"); await r.page.waitForSelector("#panel-archived");
    check("stale row: a non-manager reads only This task is archived., with no Restore", (await r.page.textContent("#panel-archived")) === "This task is archived." && !(await r.page.$("#panel-restore")) && !(await r.page.$("#panel-archived button")));
    check("stale row: and the panel is read-only for them too", await r.page.evaluate(() => !document.querySelector("#task-form") && [...document.querySelectorAll("#task-panel :is(input, select, textarea)")].every((n) => n.matches(":disabled")) && !document.querySelector("#panel-edit, #t-status, #panel-save, #panel-archive, #t-comment")));
    await r.page.click("#panel-close");
    await chooseLang(r.page, "ru");
    await r.page.click(".task:has-text('Check the strap order') .task-open"); await r.page.waitForSelector("#panel-archived");
    check("stale row (RU): Задача в архиве.", (await r.page.textContent("#panel-archived")) === "Задача в архиве." && !(await r.page.$("#panel-restore")));
    check("stale row: no script errors", r.errors.length === 0, r.errors);
    await r.ctx.close();

    // a manager's stale row on the Team board: Restore in the panel, and focus goes to the task's row
    mock.reset();
    const m = await setup(browser, { width: 1024, height: 768 }, { pass: "lead", keep: true, hash: "#/team" });
    mock.archive("Check the strap order", "Zz Lena Lead", "2026-12-09T05:00:00.000Z");
    await m.page.click(".task:has-text('Check the strap order') .task-open"); await m.page.waitForSelector("#panel-restore");
    check("stale row: a manager has the full line and Restore", (await m.page.textContent("#panel-archived span")) === "This task is archived. Restore it to change it.");
    await m.page.click("#panel-restore"); await m.page.waitForSelector("#task-panel", { state: "detached" });
    check("stale row: restored from a live list, focus is on the task's row", (await toastText(m.page)) === "Restored." && await m.page.evaluate(() => { const a = document.activeElement; return !!a && a.classList.contains("task-open") && /Check the strap order/.test(a.textContent); })
      && !mock.tasks.find((t) => t.title === "Check the strap order").archived, await m.page.evaluate(() => document.activeElement && document.activeElement.outerHTML.slice(0, 120)));
    // the row is not in this list (it is filtered away): focus goes to the section's heading
    mock.archive("Check the strap order", "Zz Lena Lead", "2026-12-09T06:00:00.000Z");
    await m.page.evaluate(() => openTask(S.doc.tasks.find((t) => t.title === "Check the strap order").task_id)); await m.page.waitForSelector("#panel-restore");
    await m.page.evaluate(() => { const t = S.doc.tasks.find((x) => x.title === "Check the strap order"); S.doc.tasks.splice(S.doc.tasks.indexOf(t), 1); renderAll(); });
    await m.page.evaluate(() => { const real = S.doc.tasks; S.doc.tasks = new Proxy(real, { get: (o, k) => (k === "push" ? () => 0 : o[k]) }); });   // the restored task stays out of this list
    await m.page.click("#panel-restore"); await m.page.waitForSelector("#task-panel", { state: "detached" });
    check("stale row: with no row to go to, focus is on the section's heading", await focusIs(m.page, "main h1.title") && (await m.page.textContent("main h1.title")) === "Team");
    check("stale row (manager): no script errors", m.errors.length === 0, m.errors);
    await m.ctx.close();

    // the race: the archive is asked for, a restore lands, and only then the list (read before the restore) comes back
    seedArchive();
    const { ctx, page, errors } = await setup(browser, { width: 1024, height: 768 }, { pass: "lead", keep: true, hash: "#/archive" });
    await archList(page);
    const id = mock.tasks.find((t) => t.title === "Check the strap order").task_id;
    await go(page, "#/my");
    mock.delay.archived = 500;
    await go(page, "#/archive"); await page.waitForSelector("#archive-loading");          // the service has read the list: the task is in it
    await page.evaluate((i) => restoreTask(i), id);                                       // and now the restore lands, before that answer
    await page.waitForFunction(() => document.querySelector("#toast").classList.contains("show"));
    await archList(page);
    delete mock.delay.archived;
    check("race: a list read before the restore does not bring the restored task back", (await toastText(page)) === "Restored." && JSON.stringify(await archRows(page)) === JSON.stringify(["Count the showcase stock", "Learn the new collection"])
      && !(await page.$("#archive-cap")) && await page.evaluate(() => S.archive.total === 2), await archRows(page));
    check("race: and the task is live once", await page.evaluate(() => S.doc.tasks.filter((t) => t.title === "Check the strap order").length === 1));
    // a restore in flight, leaving and coming back
    mock.delay.archive = 400;
    await apart(page); await page.click("#archive-list .task .restore");
    await go(page, "#/my"); await go(page, "#/archive"); await archList(page);
    check("race: back in the archive with the restore still on its way, the fresh list is shown", JSON.stringify(await archRows(page)) === JSON.stringify(["Learn the new collection"]));
    await page.waitForFunction(() => S.doc.tasks.some((t) => t.title === "Count the showcase stock"));
    delete mock.delay.archive;
    check("race: when it lands the list is as it was, the task live once, Restored. said", JSON.stringify(await archRows(page)) === JSON.stringify(["Learn the new collection"]) && (await toastText(page)) === "Restored."
      && await page.evaluate(() => S.doc.tasks.filter((t) => t.title === "Count the showcase stock").length === 1 && S.archive.total === 1));
    // archived again here: a later list is believed, and shows it
    await go(page, "#/team");
    await page.click(".task:has-text('Check the strap order') .task-open"); await page.waitForSelector("#panel-archive");
    await page.click("#panel-archive"); await yes(page); await page.waitForSelector("#task-panel", { state: "detached" });
    await go(page, "#/archive"); await archList(page);
    check("race: a task restored and then archived again is in the archive", (await archRows(page)).includes("Check the strap order"), await archRows(page));
    check("race: no script errors", errors.length === 0, errors);
    await ctx.close();

    // a task finished more than 60 days ago: restored, it is in no live list (they would not hold it either)
    mock.reset();
    mock.mk({ scope_id: 1, title: "Zz finished long ago", owner: "Zz Rita Rep", status: "done", done_at: new Date(Date.now() - 70 * 86400000).toISOString() });
    mock.mk({ scope_id: 1, title: "Zz finished lately", owner: "Zz Rita Rep", status: "done", done_at: new Date(Date.now() - 50 * 86400000).toISOString() });
    mock.archive("Zz finished long ago", "Zz Lena Lead", "2026-12-08T05:00:00.000Z");
    mock.archive("Zz finished lately", "Zz Lena Lead", "2026-12-07T05:00:00.000Z");
    const o = await setup(browser, { width: 1024, height: 768 }, { pass: "lead", keep: true, hash: "#/archive" });
    await o.page.waitForSelector("#archive-list");
    await apart(o.page); await o.page.click("#archive-list .task .restore"); await o.page.waitForFunction(() => document.querySelectorAll("#archive-list .task").length === 1);
    check("old done: restoring a task done over 60 days ago says Restored. and takes the row away", (await toastText(o.page)) === "Restored." && JSON.stringify(await archRows(o.page)) === JSON.stringify(["Zz finished lately"]) && !mock.tasks.find((t) => t.title === "Zz finished long ago").archived);
    check("old done: it is not put into the live tasks", await o.page.evaluate(() => !S.doc.tasks.some((t) => t.title === "Zz finished long ago")));
    await apart(o.page); await o.page.click("#archive-list .task .restore"); await o.page.waitForSelector("#archive-empty");
    check("old done: one done within 60 days is", await o.page.evaluate(() => S.doc.tasks.filter((t) => t.title === "Zz finished lately" && !t.archived).length === 1));
    await go(o.page, "#/done");
    check("old done: the Done list shows the recent one only", (await titles(o.page, "main")).includes("Zz finished lately") && !(await titles(o.page, "main")).includes("Zz finished long ago"), await titles(o.page, "main"));
    check("old done: no script errors", o.errors.length === 0, o.errors);
    await o.ctx.close();
  });

  await run("archive both ribbons", async () => {
    seedArchive();
    mock.archive("Owner salary review", "Zz Tessa Boss", "2026-12-02T05:00:00.000Z");            // sensitive
    const { ctx, page, errors } = await setup(browser, { width: 1280, height: 800 }, { keep: true });
    check("archive: the ribbon switch is on My tasks", !!(await page.$("#ribbon-switch")));
    await page.click("#tab-archive"); await archList(page);
    check("archive: one list for both ribbons, each row naming its ribbon; no ribbon switch there", !(await page.$("#ribbon-switch")) && JSON.stringify(await page.$$eval("#archive-list .where", (ns) => ns.map((n) => n.textContent)))
      === JSON.stringify(["Shop floor / Aftersales", "Backoffice / Company Steering", "Backoffice / Marketing", "Shop floor / Operations", "Shop floor / Brand"]), await page.$$eval("#archive-list .where", (ns) => ns.map((n) => n.textContent)));
    check("archive: a sensitive task is marked", /Sensitive/.test(await page.textContent("#archive-list .task:has-text('Owner salary review') .task-meta")));
    await apart(page); await page.click("#archive-list .task:has-text('Plan the gifting campaign') .restore");
    await page.waitForFunction(() => document.querySelectorAll("#archive-list .task").length === 4);
    await go(page, "#/team");
    check("archive: a Backoffice task restored from the floor's side is on its own ribbon only", !(await titles(page, "#cols")).includes("Plan the gifting campaign"));
    await page.click("#ribbon-switch [data-ribbon=backoffice]");
    check("archive: and there after the switch", (await titles(page, "#cols")).includes("Plan the gifting campaign"));
    check("archive both ribbons: no script errors", errors.length === 0, errors);
    await ctx.close();
    // a manager who may not see sensitive tasks, or the other ribbon, does not get them
    seedArchive();
    mock.archive("Owner salary review", "Zz Tessa Boss", "2026-12-02T05:00:00.000Z");
    const l = await setup(browser, { width: 1024, height: 768 }, { pass: "lead", keep: true, hash: "#/archive" });
    await l.page.waitForSelector("#archive-list");
    check("archive: a floor manager's archive holds floor tasks only", (await archRows(l.page)).length === 3 && !(await archRows(l.page)).some((t) => /salary|gifting/.test(t)));
    await l.ctx.close();
  });

  await run("archive russian", async () => {
    seedArchive();
    const { ctx, page, errors } = await setup(browser, { width: 1024, height: 768 }, { pass: "lead", keep: true, lang: "ru" });
    check("archive (RU): the tab is Архив", (await page.textContent("#tab-archive")) === "Архив");
    await openMenu(page);
    check("archive (RU): and the menu's section", (await page.textContent("#kit-menu [data-part=sections] a[href='#/archive']")) === "Архив");
    await closeMenu(page);
    await page.click("#tab-archive"); await archList(page);
    check("archive (RU): the heading, the row and the button", (await page.textContent("h1.title")) === "Архив" && (await page.textContent("#archive-list .task .where")) === "Бутик / Сервис"
      && (await page.textContent("#archive-list .task .arch")) === "Отправлено в архив: Zz Lena Lead, 9 дек 2026" && (await page.textContent("#archive-list .task .restore")) === "Вернуть"
      && (await page.textContent("#archive-list .task >> nth=1 >> .who")) === "Никто" && (await page.textContent("#archive-list .task >> nth=2 >> .arch")) === "В архиве", await page.textContent("#archive-list"));
    await page.click("#archive-list .task .task-open"); await page.waitForSelector("#panel-archived");
    check("archive (RU): the panel's line and button", (await page.textContent("#panel-archived span")) === "Задача в архиве. Верните её, чтобы изменить." && (await page.textContent("#panel-restore")) === "Вернуть");
    await page.click("#panel-restore"); await page.waitForSelector("#task-panel", { state: "detached" });
    check("archive (RU): Задача возвращена.", (await toastText(page)) === "Задача возвращена.");
    mock.PASSCODES.lead.manage = false;
    await apart(page); await page.click("#archive-list .task .restore");
    await page.waitForSelector("#toast-stay p");
    check("archive (RU): a refusal is in Russian", /: Убрать задачу в архив может только руководитель\.$/.test((await stayed(page)).join()));
    mock.PASSCODES.lead.manage = true;
    await apart(page); await page.click("#archive-list .task .restore"); await page.waitForFunction(() => document.querySelectorAll("#archive-list .task").length === 1);
    await apart(page); await page.click("#archive-list .task .restore"); await page.waitForSelector("#archive-empty");
    check("archive (RU): the empty state", (await page.textContent("#archive-empty")) === "В архиве пусто.");
    check("archive (RU): the words for the load, the cap line and the service's refusal", await page.evaluate(() => tr("Loading the archive…") === "Загружаем архив…" && tr("Showing the latest {n} of {total}.", { n: 200, total: 203 }) === "Показаны последние 200 из 203."
      && tr("Only a manager can see the archive.") === "Архив виден только руководителю."));
    await go(page, "#/team");
    await page.click(".task:has-text('Check the strap order') .task-open"); await page.waitForSelector("#panel-archive");
    check("archive (RU): the button that archives is still В архив", (await page.textContent("#panel-archive")) === "В архив");
    check("archive russian: no script errors", errors.length === 0, errors);
    await ctx.close();
  });

  // The form is open with something typed, and somebody else archives the task: it can be read and copied, nothing can be changed.
  await run("archived while the form is open", async () => {
    const RING = "Call back about the ring size", BRACELET = "Send the bracelet photos";
    // what can still be pressed or typed in, in the form and under it
    const live = (page) => page.evaluate(() => [...document.querySelectorAll("#task-panel :is(input, select, textarea, button)")].filter((n) => n.getClientRects().length && !n.disabled && !n.readOnly).map((n) => n.id || n.className));
    for (const [pass, w] of [["rep", 1280], ["demo", 1280], ["demo", 390]]) {
      const { ctx, page, errors } = await setup(browser, { width: w, height: 900 }, { pass }), t = taskOf(RING), who = pass + " " + w, had = t.checklist.length;
      t.clients = ["ZZC-0003"];
      await openTitle(page, RING);
      check(who + ": before it the form is open for work", (await live(page)).includes("t-notes") && (await page.$$("#task-form .step-x")).length === had && had > 0, await live(page));
      await page.fill("#t-notes", "Zz typed before"); await page.fill("#t-step", "Zz half a step"); await page.focus("#t-notes");
      other("demo", "archive", { task_id: t.task_id, on: true });
      await page.evaluate(() => loadTasks(true)); await page.waitForSelector("#panel-archived");
      const left = (await live(page)).filter((x) => !/^(panel-close|panel-cancel|panel-restore)$/.test(x) && !/btn subtle close/.test(x));
      check(who + ": archived: no field, choice, tick or button of the form can change anything, only Cancel" + (pass === "rep" ? "" : " and Restore"), left.length === 0 && !(await page.isDisabled("#panel-cancel")) && !!(await page.$("#panel-restore")) === (pass !== "rep"), left);
      const lines = await page.$$eval("#task-form :is(input:not([type=checkbox]), select, textarea)", (ns) => [...new Set(ns.filter((n) => n.getClientRects().length).map((n) => getComputedStyle(n).borderTopColor + " on " + getComputedStyle(n).backgroundColor))]);
      check(who + ": its fields all look alike: tinted, their line still slate, so it is seen", lines.join() === "rgb(91, 100, 120) on rgb(238, 241, 247)", lines.join());
      check(who + ": no step and no client can be taken away", !(await page.$(".step-x, .chip-x")) && (await page.$$("#task-form .step")).length === had);
      check(who + ": what was typed is still there, to be copied, with the caret in it", (await page.inputValue("#t-notes")) === "Zz typed before" && (await page.inputValue("#t-step")) === "Zz half a step" && await focusIs(page, "#t-notes") && (await page.evaluate(() => { const n = document.querySelector("#t-notes"); n.select(); return String(getSelection()) || n.value.slice(n.selectionStart, n.selectionEnd); })) === "Zz typed before");
      await page.keyboard.type("x"); await page.focus("#t-title"); await page.keyboard.press("Enter"); await page.focus("#t-step"); await page.keyboard.press("Enter"); await page.waitForTimeout(100);
      check(who + ": typing and Enter do nothing, nothing is sent", (await page.inputValue("#t-notes")) === "Zz typed before" && (await page.$$("#task-form .step")).length === had && callsOf("save").length === 0 && callsOf("tick").length === 0);
      if (pass === "demo") {
        await page.click("#panel-restore"); await page.waitForFunction(() => !document.querySelector("#panel-archived"));
        check(who + ": Restore: everything is open again", (await live(page)).includes("t-notes") && (await page.$$("#task-form .step-x")).length === had && (await page.$$("#task-form .chip-x")).length === 1 && !(await page.isDisabled("#panel-save")), await live(page));
        await page.click("#panel-save"); await page.waitForFunction(() => !document.querySelector("#task-form"));
        check(who + ": and Save sends the note, no step is lost", t.notes === "Zz typed before" && t.checklist.length === had && !t.archived, [t.notes, t.checklist.length]);
      } else {
        await page.click("#panel-cancel");
        check(who + ": Cancel leads back to reading, still archived", !(await page.$("#task-form")) && !!(await page.$("#panel-archived")));
      }
      check(who + ": archived while the form is open: no script errors", errors.length === 0, errors);
      await ctx.close();
    }
    // a client is being looked for at that moment: those found are not offered any more
    const { ctx, page } = await setup(browser, { width: 1280, height: 900 }, { pass: "demo", net: { client_search: 700 } }), t = taskOf(RING);
    await openTitle(page, RING); await page.fill("#t-notes", "Zz typed before"); await page.fill("#t-client-q", "Vale"); await page.waitForTimeout(350);
    other("demo", "archive", { task_id: t.task_id, on: true }); await page.evaluate(() => loadTasks(true)); await page.waitForSelector("#panel-archived"); await page.waitForTimeout(900);
    check("a client found after it was archived cannot be added", callsOf("client_search").length === 1 && !(await page.$("#t-found .found-pick:not(:disabled)")));
    await ctx.close();
  });

  // A sensitive task, and in "With" a name that may not stand there: archived meanwhile, nobody asks about it and nothing takes it away.
  // It is asked about once the task is back and saved.
  await run("archived while a name is typed", async () => {
    const SECRET = "Owner salary review", TESSA = "Zz Tessa Boss", BORIS = "Zz Boris Back", gone = async (page) => { other("demo", "archive", { task_id: taskOf(SECRET).task_id, on: true }); await page.evaluate(() => loadTasks(true)); };
    const box = (page) => page.inputValue("#t-helper"), asked = async (page) => { await page.waitForTimeout(400); return !!(await page.$(".kit-dlg")); }, ok = async (page) => { await page.click(".kit-dlg .btn.primary"); await page.waitForSelector(".kit-dlg", { state: "detached" }); };
    for (const lang of ["en", "ru"]) {
      const { ctx, page, errors } = await setup(browser, { width: 1280, height: 900 }, { pass: "demo", hash: "#/team", lang });
      await openTitle(page, SECRET); await page.focus("#t-helper"); await page.keyboard.type(BORIS);
      await gone(page); await page.waitForSelector("#panel-archived");
      await page.focus("#t-notes");
      check("a name typed, " + lang + ": archived meanwhile, the box is left: nobody asks, the name stays to be copied", !(await asked(page)) && (await box(page)) === BORIS, await box(page));
      await page.focus("#t-helper"); await page.keyboard.press("Enter");
      check("a name typed, " + lang + ": Enter in the shut form: the same", !(await asked(page)) && (await box(page)) === BORIS && callsOf("save").length === 0, await box(page));
      await page.click("#panel-restore"); await page.waitForFunction(() => !document.querySelector("#panel-archived"));
      check("a name typed, " + lang + ": Restore: the name still stands there", (await box(page)) === BORIS, await box(page));
      await page.click("#panel-save"); await page.waitForSelector("#wrong-person");
      check("a name typed, " + lang + ": then Save asks about it, nothing is sent", callsOf("save").length === 0); await ok(page);
      check("a name typed, " + lang + ": and the box is as it was before the name", (await box(page)) === "", await box(page));
      // the question is open already, and the task is archived under it
      await page.fill("#t-helper", BORIS); await page.focus("#t-notes"); await page.waitForSelector("#wrong-person");
      await gone(page); await page.waitForFunction(() => S.panel.task.archived); await ok(page); await page.waitForSelector("#panel-archived");
      check("a name typed, " + lang + ": archived under the question: OK leaves the name in the shut form", (await box(page)) === BORIS, await box(page));
      check("a name typed, " + lang + ": no script errors", errors.length === 0, errors);
      await ctx.close();
      mock.reset();
    }
    // the owner: a choice that is refused never comes into the form, so there is nothing to lose when the task is archived under the question
    const { ctx, page, errors } = await setup(browser, { width: 1280, height: 900 }, { pass: "demo", hash: "#/team" });
    await openTitle(page, SECRET); await page.fill("#t-notes", "Zz typed before"); await page.selectOption("#t-owner", BORIS); await page.waitForSelector("#wrong-person");
    await gone(page); await page.waitForFunction(() => S.panel.task.archived); await ok(page); await page.waitForSelector("#panel-archived");
    check("the owner's box: archived under the question: the owner is the one on file, the box is shut, the notes stay", (await page.inputValue("#t-owner")) === TESSA && await page.isDisabled("#t-owner") && (await page.inputValue("#t-notes")) === "Zz typed before", await page.inputValue("#t-owner"));
    check("the owner's box: no script errors", errors.length === 0, errors);
    await ctx.close();
  });

  for (const [w, h, label] of [[390, 844, "phone 390"], [820, 1180, "iPad portrait"]]) {
    await run("archive layout " + label, async () => {
      seedArchive();
      mock.tasks.find((t) => t.title === "Check the strap order").title = "Check the strap order with the supplier and write back to the workshop before the end of the month";
      const { ctx, page, errors } = await setup(browser, { width: w, height: h }, { pass: "lead", keep: true, touch: true, hash: "#/archive" });
      await page.waitForSelector("#archive-list");
      const small = (sel) => page.$$eval(sel, (xs) => xs.filter((x) => { const r = x.getBoundingClientRect(); return r.width > 0 && (r.height < 44 || r.width < 44); }).map((x) => (x.textContent || x.id || x.className).trim().slice(0, 24)));
      check("archive " + label + ": the list does not scroll sideways", await noHScroll(page));
      check("archive " + label + ": everything to tap is 44 px", (await small("#app button, #app a.kit-tab")).length === 0, await small("#app button, #app a.kit-tab"));
      check("archive " + label + ": Restore stays inside its row", await page.$$eval("#archive-list .task", (ns) => ns.every((n) => { const a = n.getBoundingClientRect(), b = n.querySelector(".restore").getBoundingClientRect(); return b.right <= a.right + 1 && b.left >= a.left; })));
      await page.click("#archive-list .task .task-open"); await page.waitForSelector("#panel-archived");
      check("archive " + label + ": the read-only panel fits, its Restore 44 px", await page.$eval("#task-panel", (n) => { const r = n.getBoundingClientRect(); return r.left >= 0 && r.right <= window.innerWidth + 1 && n.scrollWidth <= n.clientWidth + 1; })
        && (await small("#task-panel button")).length === 0, await small("#task-panel button"));
      await shot(page, "t13-archive-panel-" + w);
      await page.click("#panel-close");
      await shot(page, "t13-archive-" + w);
      check("archive layout " + label + ": no script errors", errors.length === 0, errors);
      await ctx.close();
    });
  }
};

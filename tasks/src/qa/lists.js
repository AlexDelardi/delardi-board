// The Task tracker's checks: My tasks, Done, the two ribbons, what the rights show. (node qa/test.js lists)
const { mock, BUILT, no, check, setup, login, loaded, titles, callsOf, toastText, go, shot } = require("./lib");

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
    const meta = await page.textContent(row + " .task-meta");
    check("my: an overdue task shows its scope, priority, due day, checklist progress, comments and client", /CRM/.test(meta) && /High/.test(meta) && /due/.test(meta) && /1 of 2/.test(meta) && /1 comment/.test(meta) && /Zz Amira Stone/.test(meta), meta);
    const paint = await page.evaluate(() => { const c = (n) => getComputedStyle(n); const row = document.querySelector("ul[data-group=today] .task"), late = document.querySelector("ul[data-group=overdue] .task");
      return { page: c(document.body).backgroundColor, card: c(row).backgroundColor, edge: c(row).borderLeftColor, late: c(late).borderLeftColor, gap: parseFloat(c(row.parentElement).rowGap) }; });
    check("my: tasks are white cards on a tinted page, set apart from each other", paint.page === "rgb(238, 241, 247)" && paint.card === "rgb(255, 255, 255)" && paint.gap >= 8, paint);
    check("my: a late task's edge is the alert colour, an ordinary one's is not", paint.late === "rgb(140, 47, 47)" && paint.edge !== paint.late, paint);
    check("my: an overdue date is marked late", await page.$eval(row + " .due", (n) => n.classList.contains("late")));
    check("my: today's task reads 'due today'", /due today/.test(await page.textContent("ul[data-group=today] .task-meta")));
    check("my: a floor-only login has no ribbon switch; without the manage right no Archive tab", !(await page.$("#ribbon-switch")) && !(await page.$("#tab-archive")));
    // done from the row
    await page.click(row + " .quick");
    await page.waitForFunction(() => !document.querySelector("ul[data-group=overdue]"));
    check("my: Mark done takes the task off the list and says so", (await toastText(page)) === "Done." && (await page.textContent("#tab-my .count")) === "5");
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
    await page.click(".task:has-text('Call back about the ring') .task-open"); await page.waitForSelector("#task-form");
    check("no CRM access: the panel has no client search and explains why", !(await page.$("#t-client-q")) && /CRM access/.test(await page.textContent("#t-clients")));
    await page.fill("#t-notes", "seen"); await page.click("#panel-save");
    await page.waitForSelector("#task-panel", { state: "detached" });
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
    await page.waitForSelector("#task-panel", { state: "detached" });
    check("ribbons: sensitive goes with the save", callsOf("save")[0].task.sensitive === true && callsOf("save")[0].task.scope_id === 11);
    await page.click(".task:has-text('Review the incentive') .task-open"); await page.waitForSelector("#task-form");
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
};

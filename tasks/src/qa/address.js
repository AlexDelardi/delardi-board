// The Task tracker's checks: a task has an address, Back closes it, a reload brings it back; the filters stay. (node qa/test.js address)
const { mock, yes, no, cfInfo, check, setup, login, loaded, handedOver, go, taskOf, callsOf, toastText, reading, edit } = require("./lib");

const wide = { width: 1280, height: 800 };
const RING = "Call back about the ring size", STOCK = "Count the showcase stock";
const quiet = (page, ms = 150) => page.waitForTimeout(ms);
const hash = (page) => page.evaluate(() => location.hash);
const hashIs = (page, h) => page.waitForFunction((x) => location.hash === x, h);
const closed = (page) => page.waitForSelector("#task-panel", { state: "detached" });
const opened = async (page, title) => { await page.waitForFunction((t) => S.panel && S.panel.task && S.panel.task.title === t && document.querySelector("#task-read"), title); };
const clickRow = async (page, title) => { await page.click(`main .task:has-text('${title}') .task-open`); await opened(page, title); };
const back = async (page) => { await page.evaluate(() => history.back()); await quiet(page); };
const isOpen = (page) => page.evaluate(() => !!document.querySelector("#task-panel"));
const here = (page) => page.evaluate(() => location.pathname);
// the panel lies over the list on today's page, beside it on the new one: the row is pressed as the keyboard would
const press = (page, title) => page.evaluate((t) => { [...document.querySelectorAll("main .task")].find((n) => n.textContent.includes(t)).querySelector(".task-open").click(); }, title);

module.exports = async (run, browser) => {
  await run("a task's address", async () => {
    const { ctx, page, errors, net } = await setup(browser, wide, { pass: "lead", hash: "#/done" });
    const ring = taskOf(RING).task_id, stock = taskOf(STOCK).task_id;
    await go(page, "#/team");
    const len = () => page.evaluate(() => history.length);
    const l0 = await len();
    await clickRow(page, RING);
    check("address: an open task has its own", (await hash(page)) === "#/team/" + ring && (await len()) === l0 + 1, await hash(page));
    await back(page);
    check("address: Back closes the task and leaves the list where it was", (await hash(page)) === "#/team" && !(await isOpen(page)) && !!(await page.$("#screen-team")));
    await page.evaluate(() => history.forward()); await opened(page, RING);
    check("address: Forward opens it again", (await hash(page)) === "#/team/" + ring);
    // another task in its place: Back still closes, it does not walk through every task that was open
    await press(page, STOCK); await opened(page, STOCK);
    check("address: another task takes its place", (await hash(page)) === "#/team/" + stock && (await len()) === l0 + 1);
    await back(page);
    check("address: Back then closes", (await hash(page)) === "#/team" && !(await isOpen(page)));
    // the × : no step is left behind that would open it again
    await clickRow(page, STOCK); await page.click("#panel-close"); await closed(page); await hashIs(page, "#/team"); await quiet(page);
    await back(page);
    check("address: after × Back goes to the screen before, not to the task", (await hash(page)) === "#/done" && !(await isOpen(page)), await hash(page));
    await page.evaluate(() => history.forward()); await quiet(page);
    // a save with typing (the kit keeps a step of its own in the history while something is typed)
    await go(page, "#/team"); await clickRow(page, STOCK);
    await edit(page); await page.fill("#t-notes", "Zz address"); await page.waitForFunction(() => history.state && history.state.kitUnsavedGuard);
    await page.click("#panel-save"); await reading(page, STOCK); await quiet(page);
    check("address: saved: the task stays open, under its address", (await hash(page)) === "#/team/" + stock && await isOpen(page), await hash(page));
    await page.click("#panel-close"); await closed(page); await hashIs(page, "#/team"); await quiet(page);
    await back(page);
    check("address: after a save and × too", (await hash(page)) !== "#/team/" + stock && !(await isOpen(page)), await hash(page));
    // typed, Leave for another task, Back: closed
    await go(page, "#/team"); await quiet(page); await clickRow(page, STOCK);
    await edit(page); await page.fill("#t-notes", "Zz dropped"); await page.waitForFunction(() => history.state && history.state.kitUnsavedGuard);
    await press(page, RING); await cfInfo(page); await yes(page); await opened(page, RING);
    check("address: typed, Leave for another task: its address", (await hash(page)) === "#/team/" + ring);
    await back(page);
    check("address: and Back closes it", (await hash(page)) === "#/team" && !(await isOpen(page)), await hash(page));
    // a tab with a task open: Back comes back to the task
    await clickRow(page, RING);
    await page.evaluate(() => document.querySelector("#tab-my").click()); await hashIs(page, "#/my"); await quiet(page);
    check("address: a tab closes the task on the way", !(await isOpen(page)));
    await back(page); await opened(page, RING);
    check("address: Back from there comes back to the open task", (await hash(page)) === "#/team/" + ring && !!(await page.$("#screen-team")));
    // Back while it saves: waits, and stays when the save fails
    await edit(page); await page.fill("#t-title", "Zz while it saves"); net.save = [{ ms: 350, then: "refused" }];
    await page.click("#panel-save"); await quiet(page, 60);
    await page.evaluate(() => history.back()); await quiet(page, 120);
    check("address: Back while it saves waits", (await isOpen(page)) && (await toastText(page)) === "Still saving…" && (await hash(page)) === "#/team/" + ring, await hash(page));
    await page.waitForSelector("#panel-err:not([hidden])");
    check("address: the save fails: the task stays with the text and its address", (await page.inputValue("#t-title")) === "Zz while it saves" && (await hash(page)) === "#/team/" + ring);
    net.save = [300];
    await page.click("#panel-save"); await quiet(page, 60); await page.evaluate(() => history.back());
    await closed(page); await hashIs(page, "#/team"); await quiet(page);
    check("address: it lands: closed, saved, on the list", taskOf("Zz while it saves") !== undefined && (await toastText(page)) === "Saved.");
    // the archive
    const gone = mock.archive("Learn the new collection", "Zz Lena Lead");
    await go(page, "#/archive"); await page.waitForSelector("#archive-list .task-open"); await page.click("#archive-list .task-open"); await page.waitForSelector("#panel-restore");
    check("address: an archived task has one too", (await hash(page)) === "#/archive/" + gone.task_id);
    await page.click("#panel-restore"); await closed(page); await hashIs(page, "#/archive");
    check("address: no script errors", errors.length === 0, errors);
    await ctx.close();
  });

  await run("opened by its address", async () => {
    const { ctx, page, errors } = await setup(browser, wide, { pass: "demo" });
    const ring = taskOf(RING).task_id, pay = taskOf("Owner salary review").task_id;
    await page.evaluate((i) => { location.hash = "#/team/" + i; }, ring); await opened(page, RING);
    await page.reload(); await opened(page, RING);
    check("by address: a reload opens the task again, with its list behind", (await hash(page)) === "#/team/" + ring && !!(await page.$("#screen-team .task")));
    await page.click("#panel-close"); await closed(page); await hashIs(page, "#/team");
    // straight from outside: × stays in the tool
    const d = await setup(browser, wide, { pass: "demo", keep: true, hash: "#/my/" + pay }); await opened(d.page, "Owner salary review");
    check("by address: a link straight to a task opens it, and the list shows its ribbon", (await d.page.getAttribute("[data-ribbon=backoffice]", "aria-pressed")) === "true" && !!(await d.page.$(`main .task[data-id="${pay}"]`)));
    await edit(d.page); await d.page.fill("#t-notes", "Zz typed on a link"); await d.page.waitForFunction(() => history.state && history.state.kitUnsavedGuard);
    await d.page.click("#panel-save"); await reading(d.page); await d.page.click("#panel-close"); await closed(d.page); await hashIs(d.page, "#/my"); await quiet(d.page);
    check("by address: closing such a task stays in the tool, on its list", (await here(d.page)).endsWith("/tasks/") && !!(await d.page.$("#screen-my")) && (await hash(d.page)) === "#/my");
    check("by address: (2) no script errors", d.errors.length === 0, d.errors);
    await d.ctx.close();
    // not there, not mine, not an address
    for (const [pass, id, name] of [["demo", "00000000-0000-4000-8000-00000000dead", "unknown"], ["lead", pay, "hidden"], ["demo", "zz-nonsense", "nonsense"]]) {
      const x = await setup(browser, wide, { pass, keep: true, hash: "#/my/" + id }); await x.page.waitForSelector("#panel-err");
      check("by address: " + name + ": said in words, the list beside it works", (await x.page.textContent("#panel-err")) === "That task was not found." && !!(await x.page.$("#screen-my")), await x.page.textContent("#panel-err"));
      await x.page.evaluate(() => setLang("ru"));
      check("by address: " + name + ": in Russian", (await x.page.textContent("#panel-err")) === "Задача не найдена.");
      await x.page.click("#panel-close"); await closed(x.page);
      check("by address: " + name + ": closed, on the list", (await hash(x.page)) === "#/my");
      check("by address: " + name + ": no script errors", x.errors.length === 0, x.errors);
      await x.ctx.close();
    }
    check("by address: no script errors", errors.length === 0, errors);
    await ctx.close();
  });

  await run("a new task's address", async () => {
    const { ctx, page, errors } = await setup(browser, wide, { pass: "rep" });
    await page.click("#new-task"); await page.waitForSelector("#task-form");
    check("new address: a new task has one", (await hash(page)) === "#/my/new");
    await back(page);
    check("new address: Back closes the empty form without a question", !(await isOpen(page)) && (await hash(page)) === "#/my");
    await page.click("#new-task"); await page.waitForSelector("#task-form");
    await page.reload(); await page.waitForSelector("#task-form");
    check("new address: a reload opens an empty form again", (await page.inputValue("#t-title")) === "" && (await hash(page)) === "#/my/new");
    await page.fill("#t-title", "Zz new one"); await page.fill("#t-step", "Zz pending");
    await page.click("#panel-save"); await page.waitForSelector("#t-step-pending");
    check("new address: saved and still open: the address is the task's", (await hash(page)) === "#/my/" + taskOf("Zz new one").task_id, await hash(page));
    await page.fill("#t-step", ""); await page.click("#panel-close"); await closed(page); await hashIs(page, "#/my"); await quiet(page);
    await page.click("#new-task"); await page.waitForSelector("#task-form"); await page.fill("#t-title", "Zz second one"); await page.waitForFunction(() => history.state && history.state.kitUnsavedGuard);
    // the typing, Back, Stay, then Save: one task, and the list
    await page.evaluate(() => history.back()); await cfInfo(page); await no(page);
    await page.click("#panel-save"); await reading(page, "Zz second one"); await quiet(page);
    check("new address: Back, Stay, Save: one task, open under its own address", mock.tasks.filter((t) => t.title === "Zz second one").length === 1 && (await hash(page)) === "#/my/" + taskOf("Zz second one").task_id, await hash(page));
    await back(page); await closed(page);
    check("new address: and Back leads to the list, not to an empty form", (await hash(page)) === "#/my" && !(await isOpen(page)), await hash(page));
    // pressed twice: the form that is open stays
    await page.click("#new-task"); await page.waitForSelector("#task-form"); await page.fill("#t-title", "Zz half");
    await page.evaluate(() => document.querySelector("#new-task").click()); await quiet(page);
    check("new address: 'New task' again keeps the form that is open", (await page.inputValue("#t-title")) === "Zz half" && !(await page.$(".kit-confirm")));
    check("new address: no script errors", errors.length === 0, errors);
    await ctx.close();
  });

  // Leave said about what is typed: the task goes with its address, or a reload would open it again (Codex on PR #133)
  await run("left with something typed", async () => {
    const { ctx, page, errors } = await setup(browser, wide, { pass: "demo" });
    const ring = taskOf(RING).task_id;
    const typing = async (text) => { await page.evaluate((i) => { location.hash = "#/team/" + i; }, ring); await opened(page, RING); await edit(page); await page.fill("#t-title", text); await page.waitForFunction(() => history.state && history.state.kitUnsavedGuard); };
    const other = (await page.getAttribute("[data-ribbon=floor]", "aria-pressed")) === "true" ? "backoffice" : "floor";
    await typing("Zz left for the other ribbon");
    await page.click("[data-ribbon=" + other + "]"); await cfInfo(page); await yes(page); await closed(page); await quiet(page);
    check("left: the other ribbon stands there, and the address is the list's", (await page.getAttribute("[data-ribbon=" + other + "]", "aria-pressed")) === "true" && (await hash(page)) === "#/team", await hash(page));
    await page.reload(); await loaded(page); await quiet(page);
    check("left: a reload keeps the other ribbon and opens no task", !(await isOpen(page)) && (await page.getAttribute("[data-ribbon=" + other + "]", "aria-pressed")) === "true" && (await hash(page)) === "#/team", await hash(page));
    await typing("Zz left by hand");
    await page.evaluate(() => { location.hash = "#/team"; }); await cfInfo(page); await yes(page); await closed(page); await quiet(page);
    check("left: the list's address typed by hand: the list, and its address", (await hash(page)) === "#/team" && !!(await page.$("#screen-team")), await hash(page));
    await page.reload(); await loaded(page); await quiet(page);
    check("left: a reload stays on the list", !(await isOpen(page)) && (await hash(page)) === "#/team", await hash(page));
    check("left: nothing was saved", !mock.tasks.some((t) => /^Zz left/.test(t.title)));
    check("left: no script errors", errors.length === 0, errors);
    await ctx.close();
  });

  await run("the filters stay", async () => {
    const { ctx, page, errors } = await setup(browser, wide, { pass: "lead", hash: "#/team" });
    await page.selectOption("#f-owner", "Zz Rita Rep"); await page.selectOption("#f-status", "in_progress"); await page.selectOption("#f-pri", ""); await page.fill("#f-q", "quote");
    await page.reload(); await loaded(page);
    const f = () => page.evaluate(() => ["#f-owner", "#f-status", "#f-pri", "#f-q"].map((s) => document.querySelector(s).value));
    check("filters: Team's filters and search are there after a reload", JSON.stringify(await f()) === JSON.stringify(["Zz Rita Rep", "in_progress", "", "quote"]) && (await page.$$("#cols .task")).length === 1, await f());
    const store = () => page.evaluate(() => Object.keys(sessionStorage).filter((k) => /quote|Rita/.test(sessionStorage.getItem(k))));
    check("filters: kept in this tab only", (await store()).length === 1 && await page.evaluate(() => !Object.keys(localStorage).some((k) => /quote/.test(localStorage.getItem(k)))));
    await page.evaluate(() => lockDown()); await handedOver(page);
    check("filters: a lock forgets them", (await store()).length === 0, await store());
    await login(page, "rep"); await loaded(page);
    check("filters: the next person starts with none", JSON.stringify(await f()) === JSON.stringify(["", "open", "", ""]), await f());
    check("filters: no script errors", errors.length === 0, errors);
    await ctx.close();
  });
};

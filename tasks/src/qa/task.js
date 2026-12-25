// The Task tracker's checks: one task: adding, changing, archiving. (node qa/test.js task)
const { mock, BUILT, CF, yes, no, cfInfo, check, setup, login, loaded, titles, callsOf, toastText, go } = require("./lib");

module.exports = async (run, browser) => {
  await run("new task", async () => {
    const { ctx, page, errors } = await setup(browser, { width: 1024, height: 768 }, { pass: "rep" });
    await page.click("#new-task");
    await page.waitForSelector("#task-form");
    check("new: the panel opens on an empty form, mine by default", (await page.inputValue("#t-title")) === "" && (await page.inputValue("#t-owner")) === "Zz Rita Rep");
    check("new: the scopes are the floor's five", JSON.stringify(await page.$$eval("#t-scope option", (os) => os.map((o) => o.textContent))) === JSON.stringify(["Operations", "CRM", "Brand", "Aftersales", "Sales"]));
    check("new: without the manage right the owner list is me alone", JSON.stringify(await page.$$eval("#t-owner option", (os) => os.map((o) => o.value))) === JSON.stringify(["Zz Rita Rep"]));
    check("new: no sensitive box and no archive on the floor", !(await page.$("#t-sensitive")) && !(await page.$("#panel-archive")));
    await page.click("#panel-save");
    check("new: a task needs a title", (await page.textContent("#panel-err")) === "Give the task a title." && callsOf("save").length === 0);
    await page.fill("#t-title", "Wrap the anniversary gift");
    await page.selectOption("#t-scope", "5");
    await page.fill("#t-due", mock.day(1));
    await page.click("#t-priority [data-v=high]");
    await page.fill("#t-notes", "Gold ribbon");
    await page.fill("#t-step", "Find the box"); await page.keyboard.press("Enter");
    await page.fill("#t-step", "Write the card"); await page.click("#t-step-add");
    check("new: steps are added by Enter or the button, and the title typed so far is kept", (await page.$$eval(".steps .step", (s) => s.length)) === 2 && (await page.inputValue("#t-title")) === "Wrap the anniversary gift");
    await page.fill("#t-client-q", "stone");
    await page.waitForSelector("#t-found .found-pick");
    check("new: client search offers the matches", (await page.$$eval("#t-found .found-pick", (b) => b.length)) === 2);
    await page.click("#t-found .found-pick >> nth=0");
    check("new: a picked client becomes a chip linking to the CRM card", (await page.getAttribute(".chips .chip a", "href")) === "../crm/#ZZC-0001" && (await page.textContent(".chips .chip a")) === "Zz Amira Stone");
    await page.fill("#t-piece", "ZZ-REF-1");
    await page.click("#panel-save");
    await page.waitForSelector("#task-panel", { state: "detached" });
    const sent = callsOf("save")[0].task;
    check("new: one save carries the whole task", sent.title === "Wrap the anniversary gift" && sent.scope_id === 5 && sent.owner === "Zz Rita Rep" && sent.due_on === mock.day(1) && sent.priority === "high" && sent.status === "todo"
      && sent.notes === "Gold ribbon" && sent.piece_ref === "ZZ-REF-1" && JSON.stringify(sent.clients) === '["ZZC-0001"]' && sent.checklist.length === 2 && !("task_id" in sent) && !("sensitive" in sent), sent);
    check("new: the task is in my list, under this week", (await toastText(page)) === "Task added." && (await titles(page, "ul[data-group=week]")).includes("Wrap the anniversary gift"));
    // leaving a changed form asks first
    await page.click("#new-task"); await page.waitForSelector("#task-form");
    await page.fill("#t-title", "Half written");
    await page.click("#panel-close");
    const li = await cfInfo(page);
    check("new: the question is the kit's unsaved question, Leave on a primary button, Stay focused", li.n === 1 && li.title === "Leave without saving?" &&
      li.text.includes("What you typed is not saved.") && li.ok === "Leave" && li.primary && !li.danger && li.cancel === "Stay" && li.focus && li.rows.length === 0, li);
    await no(page);
    check("new: closing a changed form asks, and 'Stay' keeps it", !!(await page.$("#task-form")) && (await page.inputValue("#t-title")) === "Half written");
    await page.keyboard.press("Escape"); await page.waitForSelector(CF); await yes(page);
    await page.waitForSelector("#task-panel", { state: "detached" });
    check("new: 'Leave' closes it without saving", callsOf("save").length === 1);
    check("new task: no script errors", errors.length === 0, errors);
    await ctx.close();
  });

  await run("edit", async () => {
    const { ctx, page, errors } = await setup(browser, { width: 1024, height: 768 }, { pass: "rep" });
    await page.click("ul[data-group=overdue] .task-open");
    await page.waitForSelector("#task-form");
    check("edit: the panel shows the task as it is", (await page.inputValue("#t-title")) === "Call back about the ring size" && (await page.inputValue("#t-scope")) === "2"
      && (await page.getAttribute("#t-priority [data-v=high]", "aria-pressed")) === "true" && (await page.getAttribute("#t-status [data-v=todo]", "aria-pressed")) === "true");
    check("edit: Save waits for a change", await page.isDisabled("#panel-save"));
    check("edit: comments and history are there", (await page.textContent(".comment-list .comment p")) === "She prefers a call after six" && !!(await page.$("#t-history")));
    // a tick goes at once
    await page.check(".steps .step >> nth=1 >> input");
    await page.waitForFunction(() => document.querySelectorAll(".steps .step.ticked").length === 2);
    check("edit: ticking a step is saved at once, by itself", callsOf("tick").length === 1 && callsOf("tick")[0].done === true && callsOf("save").length === 0 && await page.isDisabled("#panel-save"));
    // a comment goes at once
    await page.fill("#t-comment", "Called, no answer");
    await page.click("#t-comment-send");
    await page.waitForFunction(() => document.querySelectorAll(".comment-list .comment").length === 2);
    check("edit: a comment is added with its author", /Zz Rita Rep/.test(await page.textContent(".comment-list .comment >> nth=1")) && (await page.inputValue("#t-comment")) === "");
    // a change through Save
    await page.click("#t-status [data-v=waiting]");
    await page.fill("#t-helper", "Zz Nina New");
    check("edit: Save wakes on a change", !(await page.isDisabled("#panel-save")));
    await page.click("#panel-save");
    await page.waitForSelector("#task-panel", { state: "detached" });
    const sent = callsOf("save")[0].task;
    check("edit: the save names the task and carries the form", sent.task_id === mock.tasks[0].task_id && sent.status === "waiting" && sent.helper === "Zz Nina New" && (await toastText(page)) === "Saved.");
    check("edit: the row shows the new status, the tick and both comments", /Waiting/.test(await page.textContent("ul[data-group=overdue] .task-meta")) && /2 of 2/.test(await page.textContent("ul[data-group=overdue] .task-meta"))
      && /2 comments/.test(await page.textContent("ul[data-group=overdue] .task-meta")));
    // a refusal from the server is shown as said, and the form stays
    await go(page, "#/team");
    await page.click(".col[data-scope=operations] .task:has-text('Count the showcase') .task-open");
    await page.waitForSelector("#task-form");
    check("edit: someone else's task opens with its owner shown and me as the only other choice", JSON.stringify(await page.$$eval("#t-owner option", (os) => os.map((o) => o.value))) === JSON.stringify(["Zz Lena Lead", "Zz Rita Rep"]));
    await page.selectOption("#t-owner", "Zz Rita Rep"); await page.click("#panel-save");
    await page.waitForSelector("#task-panel", { state: "detached" });
    check("edit: anyone may take a task for themselves", mock.tasks.find((t) => t.title === "Count the showcase stock").owner === "Zz Rita Rep");
    // piece link
    await go(page, "#/my");
    await page.click(".task:has-text('Send the watch quote') .task-open"); await page.waitForSelector("#task-form");
    check("edit: a piece reference links to the Catalogue", (await page.getAttribute("#t-piece-link", "href")) === "../catalogue/#/list?q=ZZ-REF-9");
    mock.failNext = "save";
    await page.fill("#t-notes", "x"); await page.click("#panel-save");
    await page.waitForFunction(() => { const e = document.querySelector("#panel-err"); return e && !e.hidden; });
    check("edit: a failed save says so and keeps the form", (await page.textContent("#panel-err")) === "Something went wrong on the server." && (await page.inputValue("#t-notes")) === "x" && !(await page.isDisabled("#panel-save")));
    check("edit: no script errors", errors.length === 0, errors);
    await ctx.close();
  });

  // The confirms are the kit's: the tool's own box is gone; lock while one is open cancels it; Russian.
  await run("confirms on the kit", async () => {
    check("kit confirm: the built page has no confirm box of its own", !BUILT.includes("confirm-dialog") && !BUILT.includes("function confirmBox") && BUILT.includes("function kitConfirm("));
    const { ctx, page, errors } = await setup(browser, { width: 1280, height: 800 }, { pass: "lead" });
    await go(page, "#/team");
    await page.click("#new-task"); await page.waitForSelector("#task-form");
    await page.fill("#t-title", "Zz archive probe"); await page.selectOption("#t-owner", "Zz Nina New"); await page.click("#panel-save");
    await page.waitForSelector("#task-panel", { state: "detached" });
    await page.click(".task:has-text('Zz archive probe') .task-open"); await page.waitForSelector("#panel-archive");
    await page.click("#panel-archive");
    await page.waitForSelector(CF);
    await page.evaluate(() => lockDown());
    await page.waitForTimeout(400);
    check("kit confirm: lock while it is open closes it as Cancel, nothing is archived", !(await page.$(CF)) && callsOf("archive").length === 0 && !mock.tasks.find((t) => t.title === "Zz archive probe").archived);
    await login(page, "lead");
    await loaded(page);
    await go(page, "#/team");
    await page.evaluate(() => setLang("ru"));
    await page.click(".task:has-text('Zz archive probe') .task-open"); await page.waitForSelector("#panel-archive");
    await page.click("#panel-archive");
    const ru = await cfInfo(page);
    const want = await page.evaluate(() => [tr("Archive this task?"), tr("Archive")]);
    check("kit confirm (RU): archive in Russian, Отмена beside the verb", ru.title === want[0] && ru.ok === want[1] && ru.cancel === "Отмена" && /[а-я]/.test(ru.ok) && /[а-я]/.test(ru.title), { ru, want });
    await no(page);
    await page.fill("#t-title", "Zz изменено");
    await page.click("#panel-close");
    const lv = await cfInfo(page);
    const lw = ["Закрыть без сохранения?", "Закрыть", "Остаться"];
    check("kit confirm (RU): leave without saving in Russian", lv.title === lw[0] && lv.ok === lw[1] && lv.cancel === lw[2] && /[а-я]/.test(lv.cancel), { lv, lw });
    await no(page);
    check("kit confirm: no script errors", errors.length === 0, errors);
    await ctx.close();
  });
};

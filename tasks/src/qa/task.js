// The Task tracker's checks: one task: adding, changing, archiving; then reading it, its status, its steps, its form, the
// people who may hold a sensitive one, its history. (node qa/test.js task)
const { mock, BUILT, CF, yes, no, cfInfo, check, setup, login, loaded, titles, callsOf, toastText, go, reading, edit, taskOf, focusIs, noHScroll, other, stayed } = require("./lib");
const { rich } = require("./states");

const FIRST = "Call back about the ring size", WIDE = { width: 1280, height: 800 };
const row = (title) => `#list .task:has-text("${title}") .task-open`;
const open = async (page, title) => { await page.click(row(title)); await reading(page, title); };
const text = (page, sel) => page.$eval(sel, (n) => n.textContent.replace(/\s+/g, " ").trim());
const steps = (page) => page.$$eval(".steps .step", (n) => n.map((x) => x.querySelector(".step-l span").textContent + (x.querySelector("input").checked ? " +" : "")));
const facts = (page) => page.$$eval("#t-facts .fact", (n) => n.map((x) => [...x.children].map((c) => c.textContent).join(": ")));
const still = (page) => page.waitForFunction(() => !S.panel || (!S.panel.busy && !S.panel.setting && S.panel.sending === null && !S.panel.ticks.size && saveNow === null));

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
    check("new: a task needs a title: said under the title, the keyboard is there, nothing is sent", (await page.textContent("#t-title-err")) === "Give the task a title." && callsOf("save").length === 0
      && await focusIs(page, "#t-title") && await page.evaluate(() => document.querySelector("#t-title").nextElementSibling.id === "t-title-err" && document.querySelector("#t-title").getAttribute("aria-invalid") === "true" && document.querySelector("#panel-err").hidden));
    await page.type("#t-title", "W");
    check("new: with a title the word under it goes", !(await page.$("#t-title-err")) && (await page.getAttribute("#t-title", "aria-invalid")) !== "true");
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
    await reading(page, "Wrap the anniversary gift");
    check("new: added, it stands there to be read, under its own address", !(await page.$("#task-form")) && (await text(page, "#task-name")) === "Wrap the anniversary gift" && (await steps(page)).join() === "Find the box,Write the card"
      && (await page.evaluate(() => location.hash)) === "#/my/" + taskOf("Wrap the anniversary gift").task_id);
    const sent = callsOf("save")[0].task;
    check("new: one save carries the whole task", sent.title === "Wrap the anniversary gift" && sent.scope_id === 5 && sent.owner === "Zz Rita Rep" && sent.due_on === mock.day(1) && sent.priority === "high" && sent.status === "todo"
      && sent.notes === "Gold ribbon" && sent.piece_ref === "ZZ-REF-1" && JSON.stringify(sent.clients) === '["ZZC-0001"]' && sent.checklist.length === 2 && !("task_id" in sent) && !("sensitive" in sent), sent);
    check("new: the task is in my list, under this week", (await toastText(page)) === "Task added." && (await titles(page, "ul[data-group=week]")).includes("Wrap the anniversary gift"));
    // Back leads to the list, not to an empty form
    await page.goBack(); await page.waitForSelector("#task-panel", { state: "detached" }); await page.waitForTimeout(80);
    check("new: Back from there closes it: the list, no empty form", !(await page.$("#task-form")) && (await page.evaluate(() => location.hash)) === "#/my");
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
    await reading(page, FIRST); await edit(page);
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
    await reading(page, FIRST);
    check("edit: after Save the task is there to be read, with its new values", !(await page.$("#task-form")) && (await facts(page)).includes("Status: Waiting") && (await facts(page))[0] === "Owner: Zz Rita Rep + Zz Nina New", await facts(page));
    const sent = callsOf("save")[0].task;
    check("edit: the save names the task and carries the form", sent.task_id === mock.tasks[0].task_id && sent.status === "waiting" && sent.helper === "Zz Nina New" && (await toastText(page)) === "Saved.");
    check("edit: the row shows the new status, the tick and both comments", /Waiting/.test(await page.textContent("ul[data-group=overdue] .task-meta")) && /2 of 2/.test(await page.textContent("ul[data-group=overdue] .task-meta"))
      && /2 comments/.test(await page.textContent("ul[data-group=overdue] .task-meta")));
    // a refusal from the server is shown as said, and the form stays
    await go(page, "#/team");
    await page.click(".col[data-scope=operations] .task:has-text('Count the showcase') .task-open");
    await reading(page, "Count the showcase stock"); await edit(page);
    check("edit: someone else's task opens with its owner shown and me as the only other choice", JSON.stringify(await page.$$eval("#t-owner option", (os) => os.map((o) => o.value))) === JSON.stringify(["Zz Lena Lead", "Zz Rita Rep"]));
    await page.selectOption("#t-owner", "Zz Rita Rep"); await page.click("#panel-save");
    await reading(page, "Count the showcase stock");
    check("edit: anyone may take a task for themselves", mock.tasks.find((t) => t.title === "Count the showcase stock").owner === "Zz Rita Rep");
    // piece link
    await go(page, "#/my");
    await page.click(".task:has-text('Send the watch quote') .task-open"); await reading(page, "Send the watch quote");
    check("edit: a piece reference links to the Catalogue", (await page.getAttribute("#t-piece-link", "href")) === "../catalogue/#/list?q=ZZ-REF-9");
    await edit(page);
    check("edit: in the form too", (await page.getAttribute("#t-piece-link", "href")) === "../catalogue/#/list?q=ZZ-REF-9");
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
    await reading(page, "Zz archive probe");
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
    await edit(page); await page.fill("#t-title", "Zz изменено");
    await page.click("#panel-close");
    const lv = await cfInfo(page);
    const lw = ["Закрыть без сохранения?", "Закрыть", "Остаться"];
    check("kit confirm (RU): leave without saving in Russian", lv.title === lw[0] && lv.ok === lw[1] && lv.cancel === lw[2] && /[а-я]/.test(lv.cancel), { lv, lw });
    await no(page);
    check("kit confirm: no script errors", errors.length === 0, errors);
    await ctx.close();
  });

  // An open task is there to be read: all of it, and no form. Opening it changes nothing.
  await run("reading", async () => {
    mock.reset(); Object.assign(taskOf(FIRST), { helper: "Zz Lena Lead", notes: "Zz Line one\nZz line two", piece_ref: "ZZ-REF-1" });
    const { ctx, page, errors, net } = await setup(browser, WIDE, { pass: "demo", hash: "#/team", keep: true });
    await open(page, FIRST);
    check("reading: where it stands, its title; High is said once, among the facts", (await text(page, "#task-panel .crumb")) === "Shop floor / CRM" && (await text(page, "#task-name")) === FIRST && !(await page.$("#t-tags")) && (await facts(page))[2].includes("High"), await facts(page));
    const f = await facts(page);
    check("reading: owner with who helps, due (bold, it is overdue), priority, status", f[0] === "Owner: Zz Rita Rep + Zz Lena Lead" && /^Due: \d+ \w+ \d{4}, Overdue$/.test(f[1]) && f[2] === "Priority: High" && f[3] === "Status: To do"
      && await page.$eval("#t-facts .fact:nth-child(2) dd", (n) => n.classList.contains("strong")), f);
    check("reading: the client and the piece are links to their own tools", JSON.stringify(await page.$$eval("#t-links a", (n) => n.map((a) => [a.textContent, a.getAttribute("href")]))) === JSON.stringify([["Zz Amira Stone", "../crm/#ZZC-0001"], ["ZZ-REF-1", "../catalogue/#/list?q=ZZ-REF-1"]]));
    check("reading: the notes with their lines, the checklist with its count", (await page.textContent("#t-notes-read p")) === "Zz Line one\nZz line two" && await page.$eval("#t-notes-read p", (n) => getComputedStyle(n).whiteSpace === "pre-wrap") && (await text(page, "#t-checklist .phead")) === "Checklist1 of 2", await text(page, "#t-checklist .phead"));
    check("reading: no form, no box but a new step and a comment, nothing to remove a step with", !(await page.$("#task-form")) && !(await page.$(".step-x")) && JSON.stringify(await page.$$eval("#task-panel input:not([type=checkbox]), #task-panel textarea, #task-panel select", (n) => n.map((x) => x.id))) === '["t-step","t-comment"]');
    check("reading: opening it has changed nothing", mock.calls.every((c) => ["snapshot", "task"].includes(c.action)), mock.calls.map((c) => c.action));
    // comments: how many, the newest last
    await page.fill("#t-comment", "Zz second"); await page.click("#t-comment-send"); await still(page);
    check("reading: comments with their count, the newest last, Send empties the box", (await text(page, "#t-comments .phead")) === "Comments2" && (await page.$$eval(".comment-list .comment p", (n) => n.map((x) => x.textContent))).join() === "She prefers a call after six,Zz second" && (await page.inputValue("#t-comment")) === "", await text(page, "#t-comments .phead"));
    check("reading: under them the history, folded; who added it; Archive as a quiet button", !(await page.$eval("#t-history", (n) => n.open)) && /^Added by Zz Tessa Boss, \d/.test(await text(page, ".added-by")) && await page.$eval("#panel-archive", (n) => n.classList.contains("quiet")));
    await page.click("#panel-close");
    await page.evaluate(() => { S.ribbon = "backoffice"; renderAll(); });
    await open(page, "Review the incentive scheme");
    check("reading: a task from the Weekly Board says so; nothing is shown that it has not", /From the Weekly Board\.$/.test(await text(page, ".added-by")) && !(await page.$("#t-tags, #t-links, #t-notes-read, .steps")) && (await text(page, "#t-comments")).includes("No comments yet."));
    // without the CRM right: that a client is there, no name, no link; a task done is not late
    check("reading: no script errors", errors.length === 0 && !Object.keys(net).length, errors);
    await ctx.close();
    mock.reset(); Object.assign(taskOf(FIRST), { status: "done", done_at: new Date().toISOString() });
    const n = await setup(browser, WIDE, { pass: "fresh", hash: "#/my/" + taskOf(FIRST).task_id, keep: true }); await reading(n.page, FIRST);
    check("reading: without the CRM right: 'Client attached', no name and no link; no Archive", (await text(n.page, "#t-clients")).startsWith("Client attached") && !(await n.page.$("#t-links")) && !(await n.page.$("#panel-archive")) && !(await n.page.textContent("#task-panel")).includes("Amira"));
    check("reading: what is done is neither late nor marked High", !(await n.page.$("#t-tags")) && !(await n.page.$eval("#t-facts .fact:nth-child(2) dd", (x) => x.classList.contains("strong"))) && !(await facts(n.page))[1].includes("Overdue"));
    await n.ctx.close();
  });

  // The status under the facts goes at once, alone; "Done" can be taken back
  await run("status at once", async () => {
    const { ctx, page, errors, net, traffic } = await setup(browser, WIDE, { pass: "demo", hash: "#/team" });
    const now = () => page.$eval("#t-status [aria-pressed=true]", (n) => n.getAttribute("data-v")), press = (v) => page.click(`#t-status [data-v=${v}]`), id = taskOf(FIRST).task_id;
    await open(page, FIRST); net.save = 200;
    await press("in_progress");
    check("status: it stands as pressed before the answer is there", await page.evaluate(() => S.panel.setting === "in_progress" && S.panel.task.status === "todo") && (await now()) === "in_progress" && (await facts(page))[3] === "Status: In progress");
    await still(page);
    check("status: only the status is sent, once; the row of the list follows", JSON.stringify(callsOf("save").map((c) => c.task)) === JSON.stringify([{ task_id: id, status: "in_progress" }]) && taskOf(FIRST).status === "in_progress" && (await toastText(page)) === "Saved." && /In progress/.test(await page.textContent(`#list .task[data-id="${id}"]`)), callsOf("save"));
    check("status: no undo for it, the keyboard is still on the button", !(await page.$(".kit-undo")) && await focusIs(page, "#t-status [data-v=in_progress]"));
    await press("in_progress"); await still(page);
    check("status: the one it has already sends nothing", callsOf("save").length === 1);
    // three presses faster than the service: one after the other, the last one stands
    await press("todo"); await press("waiting"); await press("done");
    check("status: pressed quickly: the last one stands at once", (await now()) === "done");
    await still(page);
    check("status: pressed quickly: they went one after the other, and the last one is on file", callsOf("save").slice(1).map((c) => c.task.status).join() === "todo,waiting,done" && traffic.max === 1 && taskOf(FIRST).status === "done" && (await now()) === "done");
    await page.waitForFunction(() => (document.querySelector(".kit-undo-text") || {}).textContent);
    check("status: Done says so, with Undo", (await page.textContent(".kit-undo-text")) === "Done: " + FIRST);
    net.save = null;
    await page.click(".kit-undo button"); await page.waitForFunction(() => document.querySelector("#t-status [data-v=waiting]").getAttribute("aria-pressed") === "true");
    check("status: Undo gives back the status it had before, and sends only that", JSON.stringify(callsOf("save").pop().task) === JSON.stringify({ task_id: id, status: "waiting" }) && taskOf(FIRST).status === "waiting" && (await facts(page))[3] === "Status: Waiting");
    // Undo works when the task is closed by then, too
    await press("done"); await still(page); await page.click("#panel-close"); await page.waitForSelector("#task-panel", { state: "detached" });
    await page.click(".kit-undo button"); await page.waitForFunction((x) => S.doc.tasks.find((t) => t.task_id === x).status === "waiting", id);
    check("status: Undo after the task was closed: it is back in the list as it was", taskOf(FIRST).status === "waiting" && !!(await page.$(row(FIRST))) && !(await page.$("#task-panel")));
    // the next action ends the chance to take it back
    await open(page, FIRST); await press("done"); await still(page); await page.waitForSelector(".kit-undo"); await press("todo"); await still(page);
    check("status: another status after Done: that one stands, the bar is gone", taskOf(FIRST).status === "todo" && !(await page.$(".kit-undo")));
    // not taken: it stands as it is on file, and what went wrong is said with the task's name
    net.save = "refused"; net.task = "refused"; await press("waiting"); await still(page);
    check("status: refused: back to what is on file, said with the task's name", (await now()) === "todo" && taskOf(FIRST).status === "todo" && (await stayed(page)).some((x) => x.startsWith(FIRST + ": Something went wrong on the server.")), await stayed(page));
    net.task = null; net.save = "lost"; await press("waiting"); await still(page); net.save = null;
    check("status: the answer was lost: the page looks, and it stands", (await now()) === "waiting" && taskOf(FIRST).status === "waiting" && (await stayed(page)).length <= 1);
    // while the comment is being written
    await page.fill("#t-comment", "Zz half"); net.save = 150; await page.focus("#t-comment"); await page.evaluate(() => document.querySelector("#t-status [data-v=todo]").click()); await still(page);
    check("status: a comment being written stays, with the keyboard in it", (await page.inputValue("#t-comment")) === "Zz half" && await focusIs(page, "#t-comment"));
    check("status: no script errors", errors.length === 0, errors);
    await ctx.close();
    // Russian, and who has no manage right may do it too
    const r = await setup(browser, { width: 390, height: 844 }, { pass: "rep", lang: "ru", hash: "#/my/" + taskOf(FIRST).task_id, touch: true }); await reading(r.page, FIRST);
    await r.page.tap("#t-status [data-v=done]"); await r.page.waitForFunction(() => (document.querySelector(".kit-undo-text") || {}).textContent);
    check("status (RU, phone): Готово with Undo", (await r.page.textContent(".kit-undo-text")) === "Готово: " + FIRST && (await r.page.textContent(".kit-undo button")).startsWith("Отменить"), await r.page.textContent(".kit-undo"));
    // the bar lies over nothing that has to be read or pressed: the end of the task can be scrolled above it
    await r.page.evaluate(() => { document.querySelector("#task-panel").scrollTop = 1e6; });
    check("status (phone): the end of the task comes clear of the bar", await r.page.evaluate(() => { const n = [...document.querySelectorAll("#task-panel .added-by")].pop().getBoundingClientRect(), b = document.querySelector(".kit-undo").getBoundingClientRect(); return n.bottom <= b.top && b.left >= 0 && b.right <= innerWidth; }),
      await r.page.evaluate(() => [[...document.querySelectorAll("#task-panel .added-by")].pop().getBoundingClientRect().bottom, document.querySelector(".kit-undo").getBoundingClientRect().top]));
    await r.ctx.close();
    mock.reset(); const long = taskOf(FIRST); long.title = "Zz " + "long title ".repeat(17).trim();
    const b = await setup(browser, WIDE, { pass: "demo", hash: "#/team", keep: true }); await open(b.page, long.title); await b.page.click("#t-status [data-v=done]"); await b.page.waitForFunction(() => (document.querySelector(".kit-undo-text") || {}).textContent);
    check("status: a long title is cut in the bar, so that it stays one low bar", (await b.page.textContent(".kit-undo-text")).length <= 50 && (await b.page.textContent(".kit-undo-text")).endsWith("…") && await b.page.$eval(".kit-undo", (n) => n.offsetHeight <= 90), await b.page.$eval(".kit-undo", (n) => [n.offsetHeight, n.textContent]));
    check("status (beside the list): the bar stands over the list, not over the task", await b.page.evaluate(() => { const r = document.querySelector(".kit-undo").getBoundingClientRect(); return r.left >= 0 && r.right <= document.querySelector("#task-panel").getBoundingClientRect().left; }));
    await b.ctx.close();
  });

  // "Done" chosen in the form and saved: the same bar and the same held row as "Done" in the reading view
  await run("Done in the form", async () => {
    mock.reset();
    const id = taskOf(FIRST).task_id, box = `#list .task[data-id="${id}"] .tick`, STOCK = "Count the showcase stock";
    const bar = async (page) => { await page.waitForFunction(() => (document.querySelector(".kit-undo-text") || {}).textContent); return page.evaluate(() => [document.querySelector(".kit-undo-text").textContent, document.querySelector(".kit-undo-btn").textContent]); };
    const rows = (page) => page.$$eval("#list .task", (n) => n.map((x) => x.getAttribute("data-id")).join()), said = (page) => page.evaluate(() => { const n = document.querySelector("#toast"); return n.classList.contains("show") ? n.textContent : ""; });
    const done = async (page, fields) => { await edit(page); await page.click("#t-status [data-v=done]"); for (const [k, v] of Object.entries(fields || {})) await page.fill(k, v); await page.click("#panel-save"); };
    const last = () => JSON.stringify(callsOf("save").pop().task), back = async (page, v) => { await page.click(".kit-undo-btn"); await page.waitForFunction((x) => document.querySelector(`#t-status [data-v=${x}]`).getAttribute("aria-pressed") === "true", v); await still(page); };
    for (const [w, h] of [[1280, 800], [390, 844]]) {
      const { ctx, page, errors, net } = await setup(browser, { width: w, height: h }, { pass: "demo", hash: "#/team" }), at = "Done in the form " + w + ": ";
      other("demo", "save", { task: { task_id: id, status: "in_progress" } }); await page.reload(); await loaded(page);
      const was = await rows(page);
      await open(page, FIRST); await done(page); await reading(page, FIRST);
      check(at + "the bar of 'Done', with Undo and its clock, and no 'Saved.'", (await bar(page)).join() === "Done: " + FIRST + ",Undo" && /^1[45] s$/.test(await page.textContent(".kit-undo-secs")) && (await said(page)) === "" && taskOf(FIRST).status === "done", [await bar(page), await said(page)]);
      check(at + "its row is held in its place, ticked", (await page.getAttribute(box, "aria-checked").catch(() => null)) === "true" && (await rows(page)) === was);
      check(at + "read as done, the keyboard is on Edit", (await facts(page))[3] === "Status: Done" && await focusIs(page, "#panel-edit"));
      await back(page, "in_progress");
      check(at + "Undo: the status it had, only that is sent; the row is as it was", last() === JSON.stringify({ task_id: id, status: "in_progress" }) && taskOf(FIRST).status === "in_progress" && (await rows(page)) === was && (await page.getAttribute(box, "aria-checked")) === "false", last());
      // more than the status: the others stay saved, and the button says what it takes back
      await done(page, { "#t-title": "Zz her ring", "#t-notes": "Zz size 52" }); await reading(page, "Zz her ring");
      check(at + "with other fields: the button takes back only 'Done', and says so", (await bar(page)).join() === "Done: Zz her ring,Undo Done" && (await said(page)) === "" && taskOf("Zz her ring").status === "done", [await bar(page), await said(page)]);
      check(at + "with other fields: the row is held with the new title", (await page.getAttribute(box, "aria-checked").catch(() => null)) === "true" && (await page.textContent(`#list .task[data-id="${id}"] .task-title`)) === "Zz her ring" && (await rows(page)) === was);
      await back(page, "in_progress");
      check(at + "with other fields: they stay, the status comes back alone", last() === JSON.stringify({ task_id: id, status: "in_progress" }) && taskOf("Zz her ring").notes === "Zz size 52" && (await text(page, "#task-name")) === "Zz her ring", last());
      // typed on while it was on its way: both are said, one above the other, and Undo leaves the typing alone
      await page.waitForSelector(".kit-undo", { state: "detached" });
      net.save = [400]; await done(page); await page.fill("#t-notes", "Zz size 52 or 53"); await page.waitForFunction(() => !S.panel.busy && !saveNow);
      await bar(page); await page.waitForTimeout(260);
      check(at + "typed on meanwhile: the bar, and above it that the newer edits are not saved", (await said(page)) === "Earlier changes saved. Save again for the latest edits." && await page.evaluate(() => { const a = document.querySelector("#toast").getBoundingClientRect(), b = document.querySelector(".kit-undo").getBoundingClientRect(); return a.bottom <= b.top; }), await said(page));
      await back(page, "in_progress");
      check(at + "typed on meanwhile: Undo leaves the form and its typing, the status in it follows", !!(await page.$("#task-form")) && (await page.inputValue("#t-notes")) === "Zz size 52 or 53" && taskOf("Zz her ring").status === "in_progress" && await page.isVisible("#head-unsaved"));
      await page.click("#panel-save"); await reading(page);
      check(at + "typed on meanwhile: then Save sends the rest only", last() === JSON.stringify({ task_id: id, notes: "Zz size 52 or 53" }), last());
      // not taken: nothing is held and there is no bar; then it is taken, but nobody hears of it: looked for, and the bar comes
      net.save = [{ then: "refused" }]; await done(page); await page.waitForSelector("#panel-err:not([hidden])");
      check(at + "refused: no bar, no tick, the form stays", !(await page.$(".kit-undo")) && (await page.getAttribute(box, "aria-checked")) === "false" && !!(await page.$("#task-form")));
      net.save = ["lost"]; await page.click("#panel-save"); await reading(page);
      check(at + "the answer was lost, and it is found: the bar", (await bar(page)).join() === "Done: Zz her ring,Undo" && (await page.getAttribute(box, "aria-checked").catch(() => null)) === "true");
      // the next action ends the chance; a Save that does not touch the status has no bar; a new task that is done has none either
      await edit(page); await page.fill("#t-notes", "Zz n"); await page.click("#panel-save"); await reading(page);
      check(at + "another Save on a task that is done: no bar, 'Saved.'", !(await page.$(".kit-undo")) && (await said(page)) === "Saved.");
      await page.click("#panel-close"); await page.waitForSelector("#task-panel", { state: "detached" }); await page.click("#new-task"); await page.waitForSelector("#task-form");
      await page.fill("#t-title", "Zz done already"); await page.click("#t-status [data-v=done]"); await page.click("#panel-save"); await reading(page, "Zz done already");
      check(at + "a new task that is done: 'Task added.', no bar", !(await page.$(".kit-undo")) && (await said(page)) === "Task added.");
      // the way out waits for the Save: the bar comes along, and nothing goes on saying "Still saving"
      await page.click("#panel-close"); await page.waitForSelector("#task-panel", { state: "detached" }); await open(page, STOCK);
      net.save = [300]; await done(page); await page.waitForTimeout(40); await page.evaluate(() => document.querySelector("#panel-close").click()); await page.waitForSelector("#task-panel", { state: "detached" });
      check(at + "closed while it saves: the bar is there over the list, the row is held", (await bar(page)).join() === "Done: " + STOCK + ",Undo" && (await said(page)) === "" && (await page.getAttribute(`#list .task[data-id="${taskOf(STOCK).task_id}"] .tick`, "aria-checked").catch(() => null)) === "true", [await bar(page), await said(page)]);
      check(at + "no script errors", errors.length === 0, errors);
      await ctx.close(); mock.reset();
    }
    const r = await setup(browser, { width: 360, height: 740 }, { pass: "rep", lang: "ru", hash: "#/my/" + id }); await reading(r.page, FIRST);
    await done(r.page, { "#t-notes": "Zz n", "#t-comment": "Zz не отправлен" }); await reading(r.page, FIRST);
    const b = await bar(r.page); await r.page.waitForTimeout(260);
    check("Done in the form (RU, 360): the bar's words; the message about the comment stands above it", b.join() === "Готово: " + FIRST + ",Вернуть из готовых" && (await said(r.page)) === "Задача сохранена. Комментарий не отправлен." && await r.page.evaluate(() => { const q = (s) => document.querySelector(s).getBoundingClientRect(), a = q("#toast"), u = q(".kit-undo"), n = q(".kit-undo-btn"); return a.bottom <= u.top && a.top >= q(".panel-head").bottom && n.right <= innerWidth && n.height >= 44; }), [b, await said(r.page)]);
    await r.ctx.close(); mock.reset();
  });

  // Steps in reading: a tick and a new step go at once, alone
  await run("steps at once", async () => {
    const { ctx, page, errors, net, traffic } = await setup(browser, WIDE, { pass: "demo", hash: "#/team" });
    const add = async (s) => { await page.fill("#t-step", s); await page.press("#t-step", "Enter"); }, id = taskOf(FIRST).task_id, bodies = () => taskOf(FIRST).checklist.map((c) => c.body).join();
    await open(page, FIRST); net.save = 200;
    await add("Zz One");
    check("steps: a new one stands there at once, marked as on its way, and cannot be ticked yet", (await steps(page)).join() === "Find the size +,Call,Zz One" && (await text(page, ".step-waits")) === "Adding…" && await page.isDisabled(".steps .step:last-child input") && (await page.inputValue("#t-step")) === "" && await focusIs(page, "#t-step"));
    await still(page);
    check("steps: only the steps are sent; then it is there for good", callsOf("save").length === 1 && Object.keys(callsOf("save")[0].task).sort().join() === "checklist,task_id" && bodies() === "Find the size,Call,Zz One" && !(await page.$(".step-waits")) && !(await page.isDisabled(".steps .step:last-child input")) && (await text(page, "#t-checklist .phead")) === "Checklist1 of 3");
    check("steps: the caret stays in the box for the next one", await focusIs(page, "#t-step"));
    await add("Zz Two"); await add("Zz Three"); await add("Zz Four"); await page.type("#t-step", "Zz Fi"); await still(page);
    check("steps: several quickly: each is there once, in order, never two at once on the way", bodies() === "Find the size,Call,Zz One,Zz Two,Zz Three,Zz Four" && (await steps(page)).length === 6 && traffic.max === 1, bodies());
    check("steps: what is being typed meanwhile stays, with the caret at its end", (await page.inputValue("#t-step")) === "Zz Fi" && await focusIs(page, "#t-step") && (await page.$eval("#t-step", (n) => n.selectionStart)) === 5);
    await page.fill("#t-step", "");
    // a tick, by itself
    await page.check(".steps .step:nth-child(2) input"); await still(page);
    check("steps: a tick goes at once and the count follows", callsOf("tick").length === 1 && (await text(page, "#t-checklist .phead")) === "Checklist2 of 6" && taskOf(FIRST).checklist[1].done);
    // not taken: it stays, says so, and goes on Try again
    net.save = ["refused"]; const n0 = callsOf("save").length;
    await add("Zz Five"); await page.waitForSelector("#panel-err");
    check("steps: not taken: it stays, 'Not added yet', the reason and Try again", (await text(page, ".step-waits")) === "Not added yet" && (await text(page, "#panel-err p")).startsWith("Something went wrong on the server.") && !bodies().includes("Five"), await text(page, "#panel-err p"));
    await page.click("#panel-close");
    check("steps: closing then asks, as for anything typed and not saved", (await cfInfo(page)).title === "Leave without saving?"); await no(page);
    await page.click("#panel-err button"); await still(page);
    check("steps: Try again adds it, once", bodies().endsWith("Zz Four,Zz Five") && !(await page.$("#panel-err")) && !(await page.$(".step-waits")) && callsOf("save").length === n0 + 1);
    // the answer is lost and the page cannot look: it says so, and the next press makes no second one
    net.save = ["lost"]; net.task = [null, "abort"];
    await add("Zz Six"); await page.waitForSelector("#panel-err");
    check("steps: no answer: it may have been added, and that is said", (await text(page, "#panel-err p")).includes("It may have been saved.") && bodies().endsWith("Zz Six"));
    await page.click("#panel-err button"); await still(page);
    check("steps: Try again after that does not add it twice", bodies().split(",").filter((x) => x === "Zz Six").length === 1 && (await steps(page)).filter((x) => x === "Zz Six").length === 1 && !(await page.$("#panel-err")), bodies());
    // the service takes 40
    taskOf(FIRST).checklist = Array.from({ length: 40 }, (_, i) => ({ item_id: 7000 + i, body: "Zz " + (i + 1), done: false })); taskOf(FIRST).updated_at = new Date().toISOString();
    await page.evaluate(() => { askAgain(); }); await page.waitForFunction(() => document.querySelectorAll(".steps .step").length === 40);
    await add("Zz Too many"); await page.waitForSelector("#panel-err");
    check("steps: more than 40: the service's own word", (await text(page, "#panel-err p")) === "A checklist takes up to 40 steps." && taskOf(FIRST).checklist.length === 40);
    // taking one away is the form's, and goes with Save
    await edit(page);
    check("steps: in the form the step that was not taken still stands there, and each can be removed", (await steps(page)).pop() === "Zz Too many" && (await page.$$(".step-x")).length === 41);
    await page.click(".steps .step:nth-child(1) .step-x"); check("steps: removing one in the form is not sent before Save", taskOf(FIRST).checklist.length === 40);
    await page.click("#panel-save"); await reading(page, FIRST); await still(page);
    check("steps: Save takes one away and adds the other", taskOf(FIRST).checklist.length === 40 && taskOf(FIRST).checklist[0].body === "Zz 2" && taskOf(FIRST).checklist[39].body === "Zz Too many" && callsOf("save").pop().task.task_id === id);
    check("steps: no script errors", errors.length === 0, errors);
    await ctx.close();
  });

  // Edit puts the form in the place of the first frame; Save and Cancel lead back
  await run("edit and cancel", async () => {
    const { ctx, page, errors } = await setup(browser, WIDE, { pass: "demo", hash: "#/team" });
    await open(page, FIRST); await edit(page);
    check("form: it stands in the place of what was read, the comments stay under it; the keyboard is in the title", !(await page.$("#task-read")) && !!(await page.$("#task-panel .task-main #task-form")) && !!(await page.$("#t-comments")) && !(await page.$("#panel-edit")) && await focusIs(page, "#t-title"));
    check("form: Save and Cancel stand in one row", await page.evaluate(() => { const [a, b] = ["#panel-save", "#panel-cancel"].map((s) => document.querySelector(s).getBoundingClientRect()); return Math.abs(a.top - b.top) < 1 && a.right <= b.left; }));
    await page.fill("#t-comment", "Zz half a comment");
    await page.click("#panel-cancel");
    check("form: Cancel with nothing typed in the form asks nothing; the comment being written stays; the keyboard is on Edit", !(await page.$(CF)) && !!(await page.$("#task-read")) && (await page.inputValue("#t-comment")) === "Zz half a comment" && await focusIs(page, "#panel-edit"));
    await edit(page);
    await page.fill("#t-title", "Zz other"); await page.click("#t-priority [data-v=normal]"); await page.fill("#t-step", "Zz step"); await page.press("#t-step", "Enter"); await page.fill("#t-step", "Zz half a step");
    await page.click("#panel-cancel");
    check("form: Cancel with something typed asks nothing either (guideline, Unsaved typing)", !(await page.$(CF)) && !!(await page.$("#task-read")));
    check("form: Cancel: the comment and the step being written stay in their boxes", (await page.inputValue("#t-comment")) === "Zz half a comment" && (await page.inputValue("#t-step")) === "Zz half a step");
    await page.click("#panel-close"); check("form: Cancel: closing then asks about those two", (await cfInfo(page)).title === "Leave without saving?"); await no(page);
    await page.fill("#t-comment", ""); await page.fill("#t-step", "");
    check("form: Cancel: it is read again as it is on file, nothing was sent", (await text(page, "#task-name")) === FIRST && (await facts(page))[2] === "Priority: High" && (await steps(page)).length === 2 && callsOf("save").length === 0);
    await edit(page); check("form: opened again it is as on file", (await page.inputValue("#t-title")) === FIRST && await page.isDisabled("#panel-save"));
    // a tick in the form goes at once, and is no reason to ask
    await page.check(".steps .step:nth-child(2) input"); await still(page); await page.click("#panel-cancel");
    check("form: a tick there went at once; Cancel asks nothing and it stays ticked", !(await page.$(CF)) && callsOf("tick").length === 1 && (await steps(page)).join() === "Find the size +,Call +");
    // Enter in the title saves, a pasted line break becomes a blank
    await edit(page); await page.fill("#t-title", "Zz one\nZz two"); check("form: a line break in the title becomes a blank", (await page.inputValue("#t-title")) === "Zz one Zz two");
    await page.press("#t-title", "Enter"); await reading(page, "Zz one Zz two");
    check("form: Enter in the title saves", taskOf("Zz one Zz two") && callsOf("save").length === 1 && JSON.stringify(Object.keys(callsOf("save")[0].task).sort()) === '["task_id","title"]');
    await page.click("#panel-close");
    // a comment that was begun and not sent: after Save the keyboard is in it, and the line that says so is in sight
    await open(page, "Zz one Zz two"); await page.fill("#t-comment", "Zz draft"); await edit(page); await page.fill("#t-notes", "Zz note"); await page.click("#panel-save"); await reading(page, "Zz one Zz two"); await page.waitForSelector("#t-comment-pending");
    check("form: saved with a comment not sent yet: said, and in sight", await focusIs(page, "#t-comment") && await page.evaluate(() => { const r = document.querySelector("#t-comment-pending").getBoundingClientRect(), b = document.querySelector("#task-panel").getBoundingClientRect(); return r.top >= b.top + 59 && r.bottom <= b.bottom + 1; }));
    await page.fill("#t-comment", ""); await page.click("#panel-close");
    // a new task: Cancel closes it, whatever is typed; × asks
    const saves = callsOf("save").length;
    await page.click("#new-task"); await page.waitForSelector("#task-form"); await page.click("#panel-cancel"); await page.waitForSelector("#task-panel", { state: "detached" });
    check("form: a new task with nothing typed: Cancel closes it", !(await page.$(CF)));
    await page.click("#new-task"); await page.waitForSelector("#task-form"); await page.fill("#t-title", "Zz x"); await page.click("#panel-close");
    check("form: a new task with something typed: × asks", (await cfInfo(page)).title === "Leave without saving?"); await no(page);
    await page.fill("#t-step", "Zz half a step"); await page.click("#panel-cancel"); await page.waitForSelector("#task-panel", { state: "detached" });
    check("form: a new task with something typed: Cancel closes it without a question, back on the list", !(await page.$(CF)) && (await page.evaluate(() => location.hash)) === "#/team" && callsOf("save").length === saves);
    // added, and × at once: the list, and no empty form behind it
    await page.click("#new-task"); await page.waitForSelector("#task-form"); await page.fill("#t-title", "Zz new and gone"); await page.click("#panel-save"); await reading(page, "Zz new and gone"); await page.click("#panel-close");
    await page.waitForSelector("#task-panel", { state: "detached" }); await page.waitForTimeout(120);
    check("form: a new task saved, then ×: the list, no empty form", !(await page.$("#task-form")) && (await page.evaluate(() => location.hash)) === "#/team" && !!(await page.$(row("Zz new and gone"))));
    check("form: no script errors", errors.length === 0, errors);
    await ctx.close();
  });

  // A step added in reading that was not taken: Edit and Cancel leave it where it stood, with the reason and Try again
  await run("a step not added yet, Edit and Cancel", async () => {
    const { ctx, page, errors, net } = await setup(browser, WIDE, { pass: "rep" }), t = taskOf(FIRST), bodies = () => t.checklist.map((c) => c.body).join(), ON = "Find the size,Call";
    const add = async (s) => { await page.fill("#t-step", s); await page.press("#t-step", "Enter"); }, waits = () => page.$$eval(".step", (n) => n.filter((x) => x.querySelector(".step-waits")).map((x) => x.querySelector(".step-l").textContent + ": " + x.querySelector(".step-waits").textContent).join());
    const why = () => page.$eval("#panel-err", (n) => (n.hidden ? null : n.textContent)).catch(() => null), cancel = async () => { await page.click("#panel-cancel"); await page.waitForSelector("#task-read"); };
    await open(page, FIRST);
    // refused
    net.save = ["refused"]; await add("Zz one"); await still(page); const reason = await why();
    await edit(page); await page.fill("#t-notes", "Zz dropped"); await add("Zz typed in the form"); await cancel(); await still(page);
    check("a step not added: Edit, Cancel: it stands there as before, with the reason; what was typed in the form is dropped", (await waits()) === "Zz one: Not added yet" && !!reason && (await why()) === reason && (await steps(page)).join() === "Find the size +,Call,Zz one" && !(await page.$("#t-notes-read")), [await waits(), reason, await why()]);
    await edit(page); await page.click(".step:has-text('Zz one') .step-x"); await cancel();
    check("a step not added: taken away in the form, then Cancel: it is back", (await waits()) === "Zz one: Not added yet" && (await why()) === reason, await steps(page));
    await page.click("#panel-close"); check("a step not added: closing still asks", (await cfInfo(page)).title === "Leave without saving?"); await no(page);
    await page.click("#panel-err button"); await still(page);
    check("a step not added: Try again adds it, once", bodies() === ON + ",Zz one" && !(await waits()) && !(await why()), bodies());
    await edit(page); await cancel(); check("a step that was added since: Edit and Cancel add no other", (await steps(page)).length === 3 && !(await waits()) && callsOf("save").length === 1);
    // it is on file, and nobody knows: Cancel looks
    net.save = ["lost"]; net.task = [undefined, "abort"]; await add("Zz two"); await still(page); await edit(page); await cancel(); await still(page); await page.waitForTimeout(150);
    check("a step in doubt: Edit, Cancel: found on file, it stands there once", bodies() === ON + ",Zz one,Zz two" && (await steps(page)).join() === "Find the size +,Call,Zz one,Zz two" && !(await waits()) && !(await why()), [bodies(), await steps(page), await why()]);
    // nor can it be looked for after Cancel
    net.save = ["lost"]; net.task = [undefined, "abort", "abort"]; await add("Zz three"); await still(page); await edit(page); await cancel(); await still(page); await page.waitForTimeout(150);
    check("a step in doubt, and no line after Cancel: not added yet, with the reason", (await waits()) === "Zz three: Not added yet" && ((await why()) || "").includes("It may have been saved."), [await waits(), await why()]);
    await page.click("#panel-err button"); await still(page);
    check("a step in doubt: Try again adds no second one", bodies().split(",").filter((x) => x === "Zz three").length === 1 && (await steps(page)).filter((x) => x === "Zz three").length === 1 && !(await why()), bodies());
    // the form's own Save is lost with the step in it; Cancel
    net.save = ["refused"]; await add("Zz four"); await still(page); await edit(page); await page.fill("#t-notes", "Zz note"); net.save = ["lost"]; net.task = [undefined, "abort"]; await page.click("#panel-save"); await still(page); await cancel(); await still(page); await page.waitForTimeout(150);
    check("Save in the form is in doubt, Cancel: read again as it is on file, with the step once", t.notes === "Zz note" && (await text(page, "#t-notes-read p")) === "Zz note" && (await steps(page)).filter((x) => x === "Zz four").length === 1 && !(await waits()) && !(await why()), [await steps(page), await why()]);
    // on its way when Edit is pressed: refused, then Cancel; and a second one that had not gone yet
    net.save = [{ ms: 250, then: "refused" }]; await add("Zz five"); await edit(page); await still(page); await cancel(); await still(page);
    check("a step on its way when Edit is pressed, not taken: it stands there after Cancel, with the reason", (await waits()) === "Zz five: Not added yet" && !!(await why()), [await waits(), await why()]);
    await page.click("#panel-err button"); await still(page);
    net.save = [250]; await add("Zz six"); await add("Zz seven"); await edit(page); await still(page); await cancel(); await still(page); await page.waitForTimeout(100); await still(page);
    check("two steps quickly, then Edit and Cancel: both are on file, once", bodies().endsWith(",Zz five,Zz six,Zz seven") && !(await waits()) && !(await why()), [bodies(), await steps(page), await why()]);
    // Save in the form: what was taken away there stays away
    net.save = ["refused"]; await add("Zz eight"); await still(page); await edit(page); await page.click(".step:has-text('Zz eight') .step-x"); await page.fill("#t-notes", "Zz other note"); await page.click("#panel-save"); await page.waitForSelector("#task-read"); await still(page);
    await edit(page); await cancel(); check("taken away in the form and saved: it does not come back", !/eight/.test((await steps(page)).join() + bodies()) && t.notes === "Zz other note" && !(await why()), await steps(page));
    check("a step not added: no script errors", errors.length === 0, errors);
    await ctx.close();
  });

  await run("the date", async () => {
    mock.reset(); taskOf("Polish the window display").due_on = "2019-05-01";
    const { ctx, page, errors } = await setup(browser, WIDE, { pass: "demo", hash: "#/team", keep: true });
    const WHY = "Check the date: it needs a day, a month and a year from 2020 to 2099.";
    await open(page, FIRST); await edit(page);
    await page.fill("#t-due", "2026-12-25"); check("date: said in words under the box", (await page.textContent("#t-due-words")) === "Friday, 25 Dec 2026", await page.textContent("#t-due-words"));
    // the year typed with two digits
    await page.fill("#t-due", "0026-12-30"); check("date: the year 26 gets no words", (await page.textContent("#t-due-words")) === "");
    await page.click("#panel-save");
    check("date: the year 26 is not saved: said under the box, the keyboard is there", (await page.textContent("#t-due-err")) === WHY && await focusIs(page, "#t-due") && callsOf("save").length === 0 && await page.evaluate(() => document.querySelector("#t-due").nextElementSibling.id === "t-due-err"));
    await page.fill("#t-due", "2100-01-01"); await page.click("#panel-save"); check("date: nor the year 2100", !!(await page.$("#t-due-err")) && callsOf("save").length === 0);
    // half a date: the browser gives the page an empty value, it must not count as "no date"
    await page.fill("#t-due", ""); await page.focus("#t-due"); await page.keyboard.type("12"); await page.click("#panel-save");
    check("date: half a date is not taken for none; what stands in the box stays", (await page.textContent("#t-due-err")) === WHY && await page.$eval("#t-due", (n) => n.validity.badInput) && callsOf("save").length === 0);
    await page.fill("#t-title", ""); await page.click("#panel-save");
    check("date: two fields wrong: both are said, the keyboard is in the first", !!(await page.$("#t-due-err")) && !!(await page.$("#t-title-err")) && await focusIs(page, "#t-title"));
    // a day far ahead: one that has gone by reads "Overdue" as well
    await page.fill("#t-title", FIRST); await page.fill("#t-due", "2098-12-30"); check("date: corrected, the word goes", !(await page.$("#t-due-err")) && !(await page.$("#t-title-err")));
    await page.click("#panel-save"); await reading(page, FIRST);
    check("date: saved", taskOf(FIRST).due_on === "2098-12-30" && (await facts(page))[1] === "Due: 30 Dec 2098", await facts(page));
    await edit(page); await page.fill("#t-due", ""); await page.click("#panel-save"); await reading(page, FIRST); check("date: taken away", taskOf(FIRST).due_on === null && (await facts(page))[1] === "Due: No date");
    // an old date that nobody touches does not stand in the way
    await page.click("#panel-close"); await open(page, "Polish the window display"); await edit(page); await page.fill("#t-notes", "Zz note"); await page.click("#panel-save"); await reading(page, "Polish the window display");
    check("date: an old one that nobody touched is let be", taskOf("Polish the window display").notes === "Zz note" && taskOf("Polish the window display").due_on === "2019-05-01");
    await page.evaluate(() => setLang("ru")); await edit(page); await page.fill("#t-due", "2026-12-25"); const ru = await page.textContent("#t-due-words"); await page.fill("#t-due", "0026-12-25"); await page.click("#panel-save");
    check("date (RU): the words and what is wrong", /^Пятница, 25 дек/.test(ru) && (await page.textContent("#t-due-err")) === "Проверьте дату: нужны день, месяц и год от 2020 до 2099.", ru);
    check("date: no script errors", errors.length === 0, errors);
    await ctx.close();
  });

  // A sensitive task is not given to somebody who cannot see it: said in a window at once, and the box goes back
  await run("who may hold a sensitive task", async () => {
    const SECRET = "Owner salary review", PLAN = "Plan the gifting campaign", BORIS = "Zz Boris Back", SAYS = BORIS + " cannot see sensitive tasks. Choose another person.";
    const here = async (page, title) => { await page.evaluate((x) => openTask(S.doc.tasks.find((t) => t.title === x).task_id), title); await reading(page, title); await edit(page); };
    const win = async (page) => { await page.waitForSelector("#wrong-person"); return page.$eval(".kit-dlg", (d) => [d.querySelector(".kit-dlg-title").textContent, d.querySelector("#wrong-person").textContent, [...d.querySelectorAll(".kit-dlg-actions button, .kit-dlg button.btn")].map((b) => b.textContent).filter((x, i, a) => a.indexOf(x) === i).join()]); };
    const ok = async (page) => { await page.click(".kit-dlg .btn.primary"); await page.waitForSelector(".kit-dlg", { state: "detached" }); };
    const { ctx, page, errors } = await setup(browser, WIDE, { pass: "demo", hash: "#/team" });
    await here(page, SECRET);
    await page.focus("#t-owner"); await page.selectOption("#t-owner", BORIS);
    const w = await win(page); check("sensitive: choosing somebody who cannot see it opens the window at once", w[1] === SAYS && w[2].includes("OK"), w);
    await ok(page);
    check("sensitive: after OK the box is back, nothing is sent, nothing to save", (await page.inputValue("#t-owner")) === "Zz Tessa Boss" && await page.isDisabled("#panel-save") && callsOf("save").length === 0 && await focusIs(page, "#t-owner"));
    await page.selectOption("#t-owner", BORIS); await win(page); await page.keyboard.press("Escape"); await page.waitForSelector(".kit-dlg", { state: "detached" });
    check("sensitive: Escape does the same", (await page.inputValue("#t-owner")) === "Zz Tessa Boss" && !!(await page.$("#task-form")));
    await page.selectOption("#t-owner", ""); check("sensitive: nobody may be chosen", !(await page.$(".kit-dlg")));
    await page.uncheck("#t-sensitive"); await page.selectOption("#t-owner", BORIS); check("sensitive: without the mark the same person may be chosen", !(await page.$(".kit-dlg")) && (await page.inputValue("#t-owner")) === BORIS);
    await page.check("#t-sensitive"); check("sensitive: the mark put back while that person is the owner: the window again", (await win(page))[1] === SAYS); await ok(page);
    check("sensitive: after OK the mark is off", !(await page.isChecked("#t-sensitive")) && (await page.inputValue("#t-owner")) === BORIS);
    await page.click("#panel-save"); await reading(page, SECRET); check("sensitive: what is allowed is saved", taskOf(SECRET).owner === BORIS && taskOf(SECRET).sensitive === false);
    // the mark on a task he holds already
    await here(page, PLAN); await page.check("#t-sensitive"); check("sensitive: marking a task whose owner cannot see it: the window", (await win(page))[1] === SAYS); await ok(page);
    check("sensitive: the mark is off again, nothing is sent", !(await page.isChecked("#t-sensitive")) && await page.isDisabled("#panel-save") && !taskOf(PLAN).sensitive);
    await page.click("#panel-close");
    // a new task
    await page.evaluate(() => { S.ribbon = "backoffice"; renderAll(); }); await page.click("#new-task"); await page.waitForSelector("#task-form"); await page.fill("#t-title", "Zz secret"); await page.check("#t-sensitive"); await page.selectOption("#t-owner", BORIS);
    check("sensitive: a new task: the same window", (await win(page))[1] === SAYS); await ok(page);
    await page.click("#panel-save"); await reading(page, "Zz secret"); check("sensitive: the new task is added with the owner it had", taskOf("Zz secret").owner === "Zz Tessa Boss" && taskOf("Zz secret").sensitive && (await text(page, "#t-tags")) === "Sensitive");
    await page.evaluate(() => setLang("ru")); await edit(page); await page.selectOption("#t-owner", BORIS);
    const r = await win(page); check("sensitive (RU)", r[1] === BORIS + " не видит конфиденциальные задачи. Выберите другого человека." && r[2].includes("Понятно") && /[а-я]/.test(r[0]), r); await ok(page);
    check("sensitive: no script errors", errors.length === 0, errors);
    await ctx.close();

    // the service as it was before: it tells nobody who can see them, and takes it; then the new one, that refuses what the page did not know
    mock.reset(); mock.before = true;
    const o = await setup(browser, WIDE, { pass: "demo", hash: "#/team", keep: true });
    await here(o.page, SECRET); await o.page.selectOption("#t-owner", BORIS);
    check("sensitive: not known who can see them: no window, as before", !(await o.page.$(".kit-dlg")) && (await o.page.inputValue("#t-owner")) === BORIS);
    await o.page.fill("#t-notes", "Zz note"); mock.before = false; await o.page.click("#panel-save");
    check("sensitive: the service refuses it: the same window, with the name", (await win(o.page))[1] === SAYS && !taskOf(SECRET).notes); await ok(o.page);
    check("sensitive: the owner is back, the rest of the typing stays in the form", (await o.page.inputValue("#t-owner")) === "Zz Tessa Boss" && (await o.page.inputValue("#t-notes")) === "Zz note" && await o.page.evaluate(() => document.querySelector("#panel-err").hidden));
    await o.page.click("#panel-save"); await reading(o.page, SECRET); check("sensitive: Save then takes the rest", taskOf(SECRET).notes === "Zz note" && taskOf(SECRET).owner === "Zz Tessa Boss");
    await here(o.page, PLAN); await o.page.check("#t-sensitive"); await o.page.click("#panel-save"); await win(o.page); await ok(o.page);
    check("sensitive: refused because of the mark: the mark is off again", !(await o.page.isChecked("#t-sensitive")) && (await o.page.inputValue("#t-owner")) === BORIS);
    check("sensitive: no script errors with the older service", o.errors.length === 0, o.errors);
    await o.ctx.close();
  });

  // "With" follows the same rule. It is typed, so it is asked about when the person leaves the box or presses Save
  await run("who may be with a sensitive task", async () => {
    const SECRET = "Owner salary review", PLAN = "Plan the gifting campaign", TESSA = "Zz Tessa Boss", BORIS = "Zz Boris Back", OLGA = "Zz Olga Sees", says = (who) => who + " cannot see sensitive tasks. Choose another person.";
    const here = async (page, title) => { await page.evaluate((x) => openTask(S.doc.tasks.find((t) => t.title === x).task_id), title); await reading(page, title); await edit(page); };
    const said = async (page) => { await page.waitForSelector("#wrong-person"); return page.$eval(".kit-dlg", (d) => [d.querySelector(".kit-dlg-title").textContent, d.querySelector("#wrong-person").textContent]); };
    const ok = async (page) => { await page.click(".kit-dlg .btn.primary"); await page.waitForSelector(".kit-dlg", { state: "detached" }); };
    const quiet = async (page) => { await page.waitForTimeout(400); return !(await page.$(".kit-dlg")); };
    const box = (page) => page.inputValue("#t-helper"), saves = () => callsOf("save").length;
    mock.PASSCODES.zzOlga = { name: OLGA, floor: false, backoffice: true, manage: false, sensitive: true, crm: false };          // one more who may see them
    try {
      const { ctx, page, errors } = await setup(browser, WIDE, { pass: "demo", hash: "#/team" });
      await here(page, SECRET);
      await page.focus("#t-helper"); await page.keyboard.type(BORIS); check("with: nothing is asked while the name is typed", await quiet(page) && (await box(page)) === BORIS);
      await page.keyboard.press("Tab");
      const w = await said(page); check("with: leaving the box: the same window, with the name", w[0] === "Not the right person" && w[1] === says(BORIS), w); await ok(page);
      check("with: after OK the box is as it was, the keyboard is in it, nothing is sent, nothing to save", (await box(page)) === "" && await focusIs(page, "#t-helper") && await page.isDisabled("#panel-save") && saves() === 0);
      await page.fill("#t-helper", " " + OLGA.toLowerCase() + " "); await page.focus("#t-notes"); check("with: somebody who may see it: no window, capitals and spaces do not count", await quiet(page));
      await page.fill("#t-helper", BORIS); await page.click("#panel-save");
      check("with: Save with such a name: the window, nothing is sent", (await said(page))[1] === says(BORIS) && saves() === 0); await ok(page);
      check("with: the name before it is back, not the one on file", (await box(page)).trim() === OLGA.toLowerCase());
      await page.fill("#t-helper", "Zz Away"); await page.keyboard.press("Enter");
      check("with: Enter, and a name that is nobody on the list: the same", (await said(page))[1] === says("Zz Away") && saves() === 0); await page.keyboard.press("Escape"); await page.waitForSelector(".kit-dlg", { state: "detached" });
      check("with: Escape does what OK does", (await box(page)).trim() === OLGA.toLowerCase() && !!(await page.$("#task-form")));
      await page.fill("#t-helper", BORIS); await page.click("#t-priority [data-v=high]"); check("with: another button of the form: asked too", (await said(page))[1] === says(BORIS)); await ok(page);
      check("with: what else was changed stays", (await page.getAttribute("#t-priority [data-v=high]", "aria-pressed")) === "true" && (await box(page)).trim() === OLGA.toLowerCase());
      await page.fill("#t-helper", BORIS); await page.click("#panel-cancel"); await reading(page, SECRET); check("with: Cancel asks nothing", await quiet(page) && !(await page.$("#task-form")) && saves() === 0);
      // a name pasted with a tab or a hard space at its end (from a table, from a message): the plain name is what goes out
      for (const [tail, what] of [["\t", "a tab"], ["\u00a0", "a hard space"]]) {
        await edit(page); await page.fill("#t-helper", OLGA + tail); await page.click("#panel-save");
        await page.waitForFunction(() => !document.querySelector("#task-form") || document.querySelector(".kit-dlg")); const no = await page.$(".kit-dlg"); if (no) { await ok(page); await page.click("#panel-cancel"); await reading(page, SECRET); }
        check("with: a name pasted with " + what + " at its end is taken as the name", !no && taskOf(SECRET).helper === OLGA && callsOf("save").pop().task.helper === OLGA, [!!no, callsOf("save").pop().task.helper]);
        await edit(page); await page.fill("#t-helper", ""); await page.click("#panel-save"); await reading(page, SECRET);
      }
      await edit(page); await page.fill("#t-helper", OLGA); await page.click("#panel-save"); await reading(page, SECRET); check("with: what is allowed is saved", taskOf(SECRET).helper === OLGA && (await facts(page))[0] === "Owner: " + TESSA + " + " + OLGA, await facts(page));
      // the mark taken off: any name; and put back while such a name stands there
      await edit(page); await page.uncheck("#t-sensitive"); await page.fill("#t-helper", BORIS); await page.focus("#t-notes"); check("with: without the mark the same name may stand there", await quiet(page) && (await box(page)) === BORIS);
      await page.check("#t-sensitive"); check("with: the mark put back: the window", (await said(page))[1] === says(BORIS)); await ok(page);
      check("with: after OK the mark is off, the name stays", !(await page.isChecked("#t-sensitive")) && (await box(page)) === BORIS);
      await page.click("#panel-save"); await reading(page, SECRET); check("with: a plain task with him is saved", taskOf(SECRET).helper === BORIS && taskOf(SECRET).sensitive === false);
      // the owner and the helper wrong at once: one window with both names
      taskOf(PLAN).helper = "Zz Karina Gone"; await page.evaluate(() => loadTasks(true)); await page.waitForFunction((x) => S.doc.tasks.some((t) => t.helper === x), "Zz Karina Gone");
      await here(page, PLAN); await page.check("#t-sensitive");
      const two = await said(page); check("with: both cannot see it: both are named in one window", two[0] === "Not the right people" && two[1] === BORIS + " and Zz Karina Gone cannot see sensitive tasks. Choose other people.", two); await ok(page);
      check("with: the mark is off, both names stay, nothing is sent", !(await page.isChecked("#t-sensitive")) && (await page.inputValue("#t-owner")) === BORIS && (await box(page)) === "Zz Karina Gone" && !taskOf(PLAN).sensitive);
      await page.fill("#t-helper", BORIS.toUpperCase()); await page.check("#t-sensitive"); check("with: the same person twice is named once", (await said(page))[1] === says(BORIS)); await ok(page);
      await page.click("#panel-cancel"); await reading(page, PLAN); await page.click("#panel-close");
      // a task that stands that way already: the other fields are saved, and "With" is asked about only when it is changed
      taskOf(SECRET).sensitive = true; await page.evaluate(() => loadTasks(true)); await page.waitForFunction((x) => S.doc.tasks.some((t) => t.title === x && t.sensitive && t.helper), SECRET);
      await here(page, SECRET); await page.focus("#t-helper"); await page.fill("#t-notes", "Zz other field"); const calm = await quiet(page); await page.click("#panel-save"); await reading(page, SECRET);
      check("with: a task that stands that way: another field is saved, nobody asks", calm && taskOf(SECRET).notes === "Zz other field" && taskOf(SECRET).helper === BORIS && taskOf(SECRET).sensitive);
      await edit(page); await page.fill("#t-helper", "Zz Lena Lead"); await page.focus("#t-notes"); check("with: changed to another who cannot: the window", (await said(page))[1] === says("Zz Lena Lead")); await ok(page);
      check("with: the box is as it was", (await box(page)) === BORIS && await page.isDisabled("#panel-save"));
      await page.fill("#t-helper", ""); await page.click("#panel-save"); await reading(page, SECRET); check("with: nobody is always fine", taskOf(SECRET).helper === null && taskOf(SECRET).sensitive);
      // a new task, and Russian
      await page.click("#panel-close"); await page.evaluate(() => { S.ribbon = "backoffice"; renderAll(); setLang("ru"); }); await page.click("#new-task"); await page.waitForSelector("#task-form"); await page.fill("#t-title", "Zz secret"); await page.check("#t-sensitive");
      await page.fill("#t-helper", BORIS); await page.click("#panel-save");
      const r = await said(page); check("with (RU): a new task: the same window", r[0] === "Это не тот человек" && r[1] === BORIS + " не видит конфиденциальные задачи. Выберите другого человека.", r); await ok(page);
      await page.uncheck("#t-sensitive"); await page.selectOption("#t-owner", BORIS); await page.fill("#t-helper", "Zz Lena Lead"); await page.check("#t-sensitive");
      const rr = await said(page); check("with (RU): both", rr[0] === "Это не те люди" && rr[1] === BORIS + " и Zz Lena Lead не видят конфиденциальные задачи. Выберите других людей.", rr); await ok(page);
      await page.selectOption("#t-owner", TESSA); await page.fill("#t-helper", OLGA + "\u00a0"); await page.check("#t-sensitive"); await page.click("#panel-save"); await reading(page, "Zz secret");
      check("with: the new task is added, the hard space after the name left out", taskOf("Zz secret").sensitive && taskOf("Zz secret").helper === OLGA && saves() > 0);
      check("with: no script errors", errors.length === 0, errors);
      await ctx.close();

      // not known who can see them (the service before 6.6): no window; then the service refuses what the page did not know
      mock.reset(); mock.before = true;
      const o = await setup(browser, WIDE, { pass: "demo", hash: "#/team", keep: true });
      await here(o.page, SECRET); await o.page.fill("#t-helper", BORIS); await o.page.focus("#t-notes"); check("with: not known who can see them: no window", await quiet(o.page) && (await box(o.page)) === BORIS);
      await o.page.fill("#t-notes", "Zz note"); mock.before = false; await o.page.click("#panel-save");
      check("with: the service refuses it: the same window, with this name and not the owner's", (await said(o.page))[1] === says(BORIS) && !taskOf(SECRET).notes); await ok(o.page);
      check("with: the box is as on file, the rest of the typing stays", (await box(o.page)) === "" && (await o.page.inputValue("#t-owner")) === TESSA && (await o.page.inputValue("#t-notes")) === "Zz note" && await o.page.evaluate(() => document.querySelector("#panel-err").hidden));
      await o.page.click("#panel-save"); await reading(o.page, SECRET); check("with: Save then takes the rest", taskOf(SECRET).notes === "Zz note" && taskOf(SECRET).helper === null);
      // named by somebody else while the form is open, and marked here
      taskOf(PLAN).owner = TESSA; await o.page.evaluate(() => loadTasks(true)); await o.page.waitForFunction((x) => S.doc.tasks.some((t) => t.title === x && t.owner === "Zz Tessa Boss"), PLAN);
      await here(o.page, PLAN); await o.page.check("#t-sensitive"); taskOf(PLAN).helper = BORIS; await o.page.click("#panel-save");
      check("with: named by somebody else meanwhile: the service refuses the mark, the window names him", (await said(o.page))[1] === says(BORIS)); await ok(o.page);
      check("with: the mark is off again, his name stays", !(await o.page.isChecked("#t-sensitive")) && (await box(o.page)) === BORIS && !taskOf(PLAN).sensitive);
      check("with: no script errors with the older service", o.errors.length === 0, o.errors);
      await o.ctx.close();

      // the service of slice 6.6, that holds the rule for the owner alone: the page asks all the same, and what it takes is saved
      mock.reset(); mock.before = "with";
      const m = await setup(browser, WIDE, { pass: "demo", hash: "#/team", keep: true });
      await here(m.page, SECRET); await m.page.fill("#t-helper", BORIS); await m.page.focus("#t-notes"); check("with: the service before this step: the page asks by itself", (await said(m.page))[1] === says(BORIS)); await ok(m.page);
      await m.page.fill("#t-helper", OLGA); await m.page.click("#panel-save"); await reading(m.page, SECRET); check("with: and saves what is allowed", taskOf(SECRET).helper === OLGA && m.errors.length === 0, m.errors);
      await m.ctx.close();
    } finally { delete mock.PASSCODES.zzOlga; }
  });

  await run("history in words", async () => {
    mock.reset();
    mock.logged(FIRST, "created", "Zz Tessa Boss", { changed: ["created"] }); mock.logged(FIRST, "carried_over", "Zz Tessa Boss", { topic: 4 }); mock.logged(FIRST, "changed", "Zz Rita Rep", { changed: ["notes", "status:in_progress", "checklist"] });
    mock.logged(FIRST, "changed", "Zz Rita Rep", { changed: ["due", "piece", "sensitive", "helper", "zz_new_code"] }); mock.logged(FIRST, "zz_new_action", "Zz Rita Rep", null); mock.logged(FIRST, "changed", "Zz Rita Rep", { changed: "zz" }); mock.logged(FIRST, "restored", "Zz Lena Lead", null);
    const { ctx, page, errors, net } = await setup(browser, WIDE, { pass: "demo", hash: "#/team", keep: true });
    const lines = () => page.$$eval("#t-history li", (n) => n.map((x) => x.textContent.split(" · ").slice(1).join(" · ")));
    await open(page, FIRST); await page.click("#t-history summary"); await page.waitForTimeout(80);
    const en = await lines();
    check("history: in words, the newest first; a name this page does not know is left out", JSON.stringify(en) === JSON.stringify(["Zz Lena Lead · restored", "Zz Rita Rep · changed", "Zz Rita Rep · changed", "Zz Rita Rep · changed: due date, piece, sensitive mark, who helps",
      "Zz Rita Rep · changed: notes, status (In progress), checklist", "Zz Tessa Boss · brought over from the Weekly Board", "Zz Tessa Boss · created"]), en);
    // unfolded it stays so, and has the newest line after a change
    await page.click("#t-status [data-v=waiting]"); await page.waitForFunction(() => /Waiting/.test((document.querySelector("#t-history li") || {}).textContent));
    check("history: a change made here is there at once, and it stays unfolded", (await lines())[0] === "Zz Tessa Boss · changed: status (Waiting)" && await page.$eval("#t-history", (n) => n.open));
    await page.evaluate(() => setLang("ru")); await page.waitForTimeout(50);
    const ru = await lines(); check("history (RU): no English word and no code", ru.length === 8 && !/[a-z_]{2,}/i.test(ru.join(" ").replace(/Zz \w+ \w+/g, "")) && /^Zz Tessa Boss · изменено: статус \([А-я ]+\)$/.test(ru[0]), ru);
    await page.evaluate(() => setLang("en")); await page.click("#t-history summary"); await page.waitForTimeout(50); net.task = "refused"; await page.click("#t-history summary");
    await page.waitForFunction(() => document.querySelector("#t-history").textContent.includes("could not be read")); check("history: the newest could not be read: said there, the rest stays", (await lines()).length === 8 && (await page.textContent("#t-history p")) === "The newest changes could not be read.");
    check("history: no script errors", errors.length === 0, errors);
    await ctx.close();
  });

  await run("not loaded", async () => {
    let { ctx, page, errors, net } = await setup(browser, WIDE, { pass: "demo", hash: "#/team", net: { task: ["abort", "refused"] } });
    await page.click(row(FIRST)); await page.waitForSelector("#panel-err");
    check("not loaded: said, with Try again; no form, no Edit", (await page.$$eval("#task-panel button", (b) => b.map((x) => x.textContent))).join() === "×,Try again" && !(await page.$("#task-form")), await text(page, "#task-panel"));
    await page.click("#panel-err button"); await page.waitForFunction(() => S.panel && !S.panel.busy); check("not loaded: again not: said again", /Something went wrong/.test(await text(page, "#panel-err")));
    await page.click("#panel-err button"); await reading(page, FIRST); check("not loaded: Try again opens it", (await text(page, "#task-name")) === FIRST);
    await page.click("#panel-close"); await go(page, "#/team/zz-no-such-task"); await page.waitForSelector("#panel-err");
    check("not loaded: an address that is no task: said, no Try again, as it would not help", (await text(page, "#panel-err")) === "That task was not found.");
    check("not loaded: no script errors", errors.length === 0, errors);
    await ctx.close();
    // New task before the lists are there, or when they did not come
    mock.reset(); mock.failNext = "snapshot";
    const s = await setup(browser, WIDE, { pass: "demo", keep: true, login: false }); ctx = s.ctx; page = s.page;
    await login(page, "demo"); await page.waitForSelector("#new-task"); await page.click("#new-task"); await page.waitForSelector("#task-panel");
    check("no lists: New task has no form without scopes, but the reason and Try again", !(await page.$("#task-form")) && (await text(page, "#panel-err button")) === "Try again");
    await page.click("#panel-err button"); await page.waitForSelector("#task-form"); check("no lists: Try again brings the lists and the form", (await page.$$("#t-scope option")).length > 0 && (await page.inputValue("#t-owner")) === "Zz Tessa Boss");
    await page.fill("#t-title", "Zz after all"); await page.click("#panel-save"); await reading(page, "Zz after all"); check("no lists: and it can be saved", !!taskOf("Zz after all"));
    check("no lists: no script errors", s.errors.length === 0, s.errors);
    await ctx.close();
  });

  await run("archived", async () => {
    mock.reset(); mock.archive("Check the strap order", "Zz Tessa Boss"); mock.archive(FIRST, "Zz Tessa Boss");
    const { ctx, page, errors } = await setup(browser, WIDE, { pass: "demo", hash: "#/archive", keep: true });
    await page.waitForSelector("#archive-list .task-open"); await page.click("#archive-list .task:has-text('Check the strap order') .task-open"); await reading(page, "Check the strap order");
    check("archived: said, with Restore; nothing else to press or fill in", !!(await page.$("#panel-restore")) && !(await page.$("#panel-edit, #t-status, #t-step, #t-comment, #panel-archive")));
    check("archived: no label over nothing", !(await page.$$eval("#task-panel .lbl, #task-panel h3", (n) => n.map((x) => x.textContent))).some((x) => ["Checklist", "Clients", "Notes"].includes(x)));
    await page.click("#panel-close"); await page.click(`#archive-list .task:has-text("${FIRST}") .task-open`); await reading(page, FIRST);
    check("archived: its steps are there to be read, not ticked", (await steps(page)).length === 2 && (await page.$$(".steps input:not([disabled])")).length === 0);
    await page.click("#panel-restore"); await page.waitForSelector("#task-panel", { state: "detached" }); await go(page, "#/my/" + taskOf(FIRST).task_id); await reading(page, FIRST);
    check("archived: restored it can be changed again", !taskOf(FIRST).archived && !!(await page.$("#t-status")) && !!(await page.$("#panel-edit")) && !(await page.$("#panel-archived")));
    check("archived: no script errors", errors.length === 0, errors);
    await ctx.close();
  });

  // At every width, with long texts and in both languages: nothing is cut, nothing scrolls sideways, everything can be pressed
  for (const [w, h] of [[360, 720], [390, 844], [768, 1024], [1024, 768], [1101, 800], [1280, 800], [1920, 1000]]) {
    await run("whole at " + w, async () => {
      mock.reset(); const t = rich(mock);
      const { ctx, page, errors } = await setup(browser, { width: w, height: h }, { pass: "demo", hash: "#/my/" + t.task_id, keep: true, touch: w < 1101 });
      const cut = () => page.evaluate(() => {
        const side = document.querySelector("#task-panel"), out = [], sr = side.getBoundingClientRect();
        if (document.documentElement.scrollWidth > innerWidth || side.scrollWidth > side.clientWidth) out.push("sideways");
        for (const n of side.querySelectorAll("*")) {
          if (!n.getClientRects().length || n.closest(".sr-only") || n.tagName === "OPTION") continue;
          const r = n.getBoundingClientRect(), s = getComputedStyle(n), who = n.tagName + "#" + n.id + "." + n.className;
          if (r.left < sr.left - 1 || r.right > sr.right + 1) out.push("outside " + who);
          if (n.matches(".line-box, .btn, h2, h3, dd, dt, p, .tag, .step-l span") && s.display !== "inline" && (n.scrollWidth > n.clientWidth + 1 || (n.scrollHeight > n.clientHeight + 1 && n.matches(".line-box, .btn")))) out.push("cut " + who);
          if (n.matches("button, .btn, a, input:not([type=checkbox]), select, textarea, summary, .step-l, .check") && r.height < 43.5) out.push("low " + who + " " + r.height);
          if (n.matches("button, a") && r.width < 43.5) out.push("narrow " + who + " " + r.width);
          if ([...n.childNodes].some((c) => c.nodeType === 3 && c.data.trim()) && parseFloat(s.fontSize) < 11) out.push("small " + who);
        }
        return out;
      });
      const rows = (sel) => page.$$eval(sel, (n) => new Set(n.map((x) => Math.round(x.getBoundingClientRect().top))).size);
      for (const lang of ["en", "ru"]) {
        await page.evaluate((l) => setLang(l), lang); await reading(page, t.title); await page.waitForTimeout(60);
        const a = await cut(); check(`whole at ${w} (${lang}): read`, a.length === 0, a);
        const n = await rows("#t-facts .fact"); check(`whole at ${w} (${lang}): the facts stand ${w >= 1101 ? "four across" : "two across"}`, n === (w >= 1101 ? 1 : 2), n);
        check(`whole at ${w} (${lang}): Edit and × are in sight wherever the task is scrolled to`, await page.evaluate(() => {
          const p = document.querySelector("#task-panel"), seen = (s) => { const r = document.querySelector(s).getBoundingClientRect(), on = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2); return r.top >= 0 && r.bottom <= innerHeight && !!on && !!on.closest(s); };
          return [1e6, 0].every((y) => { p.scrollTop = y; return ["#panel-edit", "#panel-close"].every(seen); });
        }));
        await edit(page); await page.waitForTimeout(60);
        const b = await cut(); check(`whole at ${w} (${lang}): the form`, b.length === 0, b);
        check(`whole at ${w} (${lang}): the title's box shows the whole title, Save and Cancel in one row`, await page.$eval("#t-title", (x) => x.scrollHeight <= x.clientHeight && x.value.length > 100) && (await rows("#panel-save, #panel-cancel")) === 1);
        await page.click("#panel-cancel"); await page.waitForSelector("#task-read");
      }
      check("whole at " + w + ": no script errors", errors.length === 0, errors);
      await ctx.close();
    });
  }
};

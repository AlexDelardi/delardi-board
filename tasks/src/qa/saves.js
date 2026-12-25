// The Task tracker's checks: saving beside somebody else, a way out while a save runs, an answer that never came. (node qa/test.js saves)
const { mock, yes, no, cfInfo, check, setup, callsOf, toastText, go, other, taskOf, stayed, undoText, reading, edit, readTitle, openTitle, clash, answer } = require("./lib");

const RING = "Call back about the ring size", STOCK = "Count the showcase stock";
// after Save the task is read again, with its new values
const saved = (page) => reading(page);
const closed = (page) => page.waitForSelector("#task-panel", { state: "detached" });
const sent = () => callsOf("save").map((c) => c.task);
const row = (page, title) => page.evaluate((t) => { const x = S.doc.tasks.find((y) => y.title === t); return x && { owner: x.owner, status: x.status, due: x.due_on, notes: x.notes, steps: x.checklist.map((c) => c.body) }; }, title);
const CLASH = "#clash";
const quiet = (page, ms = 250) => page.waitForTimeout(ms);
const noQuestion = (page) => page.evaluate(() => !document.querySelector(".kit-dlg"));
const wide = { width: 1280, height: 800 };

module.exports = async (run, browser) => {
  await run("save beside somebody else", async () => {
    const { ctx, page, errors, net } = await setup(browser, wide, { pass: "rep" });
    const t = taskOf(RING), id = t.task_id;
    // Tessa changes the date, the status, the notes and the owner, and adds a step, while Rita has the task open
    await openTitle(page, RING);
    other("demo", "save", { task: { task_id: id, due_on: mock.day(6), status: "in_progress", notes: "Zz she is abroad", owner: "Zz Nina New", checklist: t.checklist.concat({ item_id: null, body: "Ask for the size card" }) } });
    await page.fill("#t-title", "Call back about the ring");
    await page.click("#panel-save"); await saved(page);
    check("beside: only the field that was typed in is sent", JSON.stringify(sent()) === JSON.stringify([{ task_id: id, title: "Call back about the ring" }]), sent());
    check("beside: what somebody else changed meanwhile stands", t.due_on === mock.day(6) && t.status === "in_progress" && t.notes === "Zz she is abroad" && t.owner === "Zz Nina New" && t.checklist.length === 3 && t.title === "Call back about the ring", t);
    check("beside: the list has both: the new title and their status", JSON.stringify(await row(page, "Call back about the ring")) === JSON.stringify({ owner: "Zz Nina New", status: "in_progress", due: mock.day(6), notes: "Zz she is abroad", steps: ["Find the size", "Call", "Ask for the size card"] }), await row(page, "Call back about the ring"));
    check("beside: no question, 'Saved.'", await noQuestion(page) && (await toastText(page)) === "Saved.");
    // B6: a note on a task whose owner changed meanwhile is no change of owner
    await openTitle(page, STOCK);
    other("lead", "save", { task: { task_id: taskOf(STOCK).task_id, owner: "Zz Nina New" } });
    await page.fill("#t-notes", "Zz second drawer too");
    await page.click("#panel-save"); await saved(page);
    check("beside: a note on a task given to another person meanwhile is saved, the owner stays theirs", taskOf(STOCK).notes === "Zz second drawer too" && taskOf(STOCK).owner === "Zz Nina New");
    // the steps: one added here, one added and one ticked there; one taken away here
    const s = taskOf("Polish the window display");
    other("lead", "save", { task: { task_id: s.task_id, checklist: ["Zz one", "Zz two", "Zz three"].map((body) => ({ body })) } });
    await page.reload(); await page.waitForFunction(() => S.doc);
    await openTitle(page, s.title);
    other("lead", "save", { task: { task_id: s.task_id, checklist: s.checklist.filter((c) => c.body !== "Zz three").concat({ body: "Zz theirs" }) } });
    other("lead", "tick", { item_id: s.checklist[1].item_id, done: true });
    await page.click(".step:has-text('Zz one') .step-x");
    await page.fill("#t-step", "Zz mine"); await page.click("#t-step-add");
    await page.click("#panel-save"); await saved(page);
    check("beside: steps: mine added, mine taken away, theirs stays, what they took away stays away", s.checklist.map((c) => c.body).join() === "Zz two,Zz theirs,Zz mine", s.checklist.map((c) => c.body));
    check("beside: steps: their tick stands", s.checklist[0].done === true);
    check("beside: steps: nothing else was sent with them", Object.keys(sent().slice(-1)[0]).join() === "task_id,checklist", sent().slice(-1)[0]);
    // the clients: each adds one
    const w = taskOf("Send the watch quote");
    await openTitle(page, w.title);
    other("lead", "save", { task: { task_id: w.task_id, clients: ["ZZC-0001"] } });
    await page.fill("#t-client-q", "Vale"); await page.click("#t-found .found-pick");
    await page.click("#panel-save"); await saved(page);
    check("beside: clients: both stay", w.clients.join() === "ZZC-0001,ZZC-0003", w.clients);
    // nothing on file changed: a save still sends only its field, and never "checklist" (History said so on every save)
    await openTitle(page, w.title);
    await page.click("#t-priority [data-v=high]"); await page.click("#panel-save"); await saved(page);
    check("beside: a button changed: only that field", Object.keys(sent().slice(-1)[0]).join() === "task_id,priority");
    // archived meanwhile: refused as the service says it, the typing stays
    await openTitle(page, w.title);
    other("lead", "archive", { task_id: w.task_id, on: true });
    await page.fill("#t-notes", "Zz too late"); await page.click("#panel-save");
    await page.waitForSelector("#panel-err:not([hidden])");
    check("beside: archived meanwhile: said, and the typing stays", (await page.textContent("#panel-err")) === "This task is archived. Restore it to change it." && (await page.inputValue("#t-notes")) === "Zz too late");
    await page.click("#panel-close"); await cfInfo(page); await yes(page); await closed(page);
    // it could not be read first: nothing is sent
    const n = sent().length;
    await openTitle(page, STOCK);
    net.task = ["abort"];
    await page.fill("#t-notes", "Zz no line"); await page.click("#panel-save");
    await page.waitForSelector("#panel-err:not([hidden])");
    check("beside: the task could not be read first: nothing is sent, the reason and the typing are there", sent().length === n && (await page.textContent("#panel-err")).startsWith("No connection.") && (await page.inputValue("#t-notes")) === "Zz no line");
    await page.click("#panel-save"); await saved(page);
    check("beside: pressed again: saved", taskOf(STOCK).notes === "Zz no line" && sent().length === n + 1);
    check("beside: no script errors", errors.length === 0, errors);
    await ctx.close();
  });

  await run("the same field changed by two", async () => {
    const { ctx, page, errors } = await setup(browser, wide, { pass: "rep" });
    const t = taskOf(RING), id = t.task_id;
    await openTitle(page, RING);
    other("demo", "save", { task: { task_id: id, due_on: "2031-12-26", status: "waiting" } });
    await page.fill("#t-due", "2031-12-28"); await page.fill("#t-notes", "Zz my note");
    await page.click("#panel-save");
    const q = await clash(page);
    check("two: one question, it names the field, what they wrote and what I wrote", q.title === "Somebody else changed this too" && JSON.stringify(q.rows) === JSON.stringify([["Due", "26 Dec 2031", "28 Dec 2031"]]) && q.buttons.join() === "Back,Take theirs,Keep mine", q);
    check("two: it says who and when", /^While you had the task open, it was saved by Zz Tessa Boss, \d{1,2} \w{3} \d{4}, \d\d:\d\d\.$/.test(q.says), q.says);
    check("two: nothing is sent while it is open", sent().length === 0);
    // Escape: back to the form, nothing sent, nothing lost
    await page.keyboard.press("Escape"); await page.waitForSelector(CLASH, { state: "detached" });
    check("two: Escape goes back to the form with everything typed", sent().length === 0 && (await page.inputValue("#t-due")) === "2031-12-28" && (await page.inputValue("#t-notes")) === "Zz my note" && !(await page.isDisabled("#panel-save")));
    await page.click("#panel-save"); await clash(page);
    await answer(page, "Take theirs"); await saved(page);
    check("two: 'Take theirs': their date stands, my note is saved", t.due_on === "2031-12-26" && t.notes === "Zz my note" && Object.keys(sent()[0]).join() === "task_id,notes", sent());
    // keep mine; two fields at once
    await openTitle(page, RING);
    other("demo", "save", { task: { task_id: id, title: "Zz their title", priority: "normal" } });
    await page.fill("#t-title", "Zz my title");
    await page.click("#t-status [data-v=in_progress]");
    other("lead", "save", { task: { task_id: id, status: "todo" } });
    await page.click("#panel-save");
    const q2 = await clash(page);
    check("two: two fields stand in one question", JSON.stringify(q2.rows) === JSON.stringify([["Title", "Zz their title", "Zz my title"], ["Status", "To do", "In progress"]]), q2.rows);
    check("two: the last one who saved is named", q2.says.includes("Zz Lena Lead"), q2.says);
    await answer(page, "Keep mine"); await saved(page);
    check("two: 'Keep mine': mine is saved, what I left alone stays theirs", t.title === "Zz my title" && t.status === "in_progress" && t.priority === "normal" && Object.keys(sent().slice(-1)[0]).join() === "task_id,title,status", sent().slice(-1)[0]);
    // the same value from both: no question
    await openTitle(page, "Zz my title");
    const n = sent().length;
    other("demo", "save", { task: { task_id: id, piece_ref: "ZZ-REF-5" } });
    await page.fill("#t-piece", "ZZ-REF-5 "); await page.click("#panel-save"); await saved(page);
    check("two: the same value from both: no question, nothing to send, 'Saved.'", await noQuestion(page) && sent().length === n && t.piece_ref === "ZZ-REF-5" && (await toastText(page)) === "Saved.");
    // take theirs with nothing else typed
    await openTitle(page, "Zz my title");
    other("demo", "save", { task: { task_id: id, helper: "" , notes: "" } });
    await page.fill("#t-notes", "Zz my note, longer"); await page.click("#panel-save");
    const q3 = await clash(page);
    check("two: an empty field reads as empty", JSON.stringify(q3.rows) === JSON.stringify([["Notes", "(empty)", "Zz my note, longer"]]), q3.rows);
    await answer(page, "Take theirs"); await saved(page);
    check("two: 'Take theirs' with nothing else typed: nothing is sent, and the page says what stands", sent().length === n && !t.notes && (await toastText(page)) === "Nothing to save. The task stays as it is.", await toastText(page));
    // in Russian, given to two people
    await page.evaluate(() => setLang("ru"));
    await openTitle(page, STOCK);
    other("lead", "save", { task: { task_id: taskOf(STOCK).task_id, owner: "" } });
    await page.selectOption("#t-owner", "Zz Rita Rep"); await page.click("#panel-save");
    const q4 = await clash(page);
    check("two: in Russian", q4.title === "Это изменили и вы, и кто-то ещё" && JSON.stringify(q4.rows) === JSON.stringify([["Ответственный", "Никто", "Zz Rita Rep"]]) && q4.buttons.join() === "Назад,Взять их вариант,Оставить моё" && !/[A-Za-z]{3,}/.test(q4.says.replace("Zz Lena Lead", "")), q4);
    check("two: no sideways scroll in the question", await page.evaluate(() => { const d = document.querySelector(".kit-dlg"); return d.scrollWidth <= d.clientWidth; }));
    await answer(page, "Оставить моё"); await saved(page);
    check("two: no script errors", errors.length === 0, errors);
    await ctx.close();
  });

  await run("a way out while a save runs", async () => {
    const { ctx, page, errors, net, traffic } = await setup(browser, wide, { pass: "lead" });
    await go(page, "#/team");
    const title = () => page.$$eval("main .task-title", (n) => n.map((x) => x.textContent));
    const hash = () => page.evaluate(() => location.hash);
    // the menu's links and the bar lie beside the open task or under it: pressed as the keyboard would
    const tap = (sel) => page.evaluate((x) => document.querySelector(x).click(), sel);
    await openTitle(page, STOCK);
    await page.fill("#t-title", "Zz closed while it saved");
    net.save = 500;
    await page.click("#panel-save"); await quiet(page, 100);
    await tap("#panel-close"); await quiet(page, 50);
    check("way out: closing while it saves waits and says so", await noQuestion(page) && (await page.$("#task-panel")) !== null && (await toastText(page)) === "Still saving…", await toastText(page));
    check("way out: the browser's own warning is on meanwhile", await page.evaluate(() => { const e = new Event("beforeunload", { cancelable: true }); window.dispatchEvent(e); return e.defaultPrevented; }));
    await closed(page);
    check("way out: then it is closed, said, and the list has the new text", (await toastText(page)) === "Saved." && (await title()).includes("Zz closed while it saved") && !(await title()).includes(STOCK));
    // refused: the person stays with the text and the reason
    await openTitle(page, "Zz closed while it saved");
    net.save = { ms: 400, then: "refused" };
    await page.fill("#t-title", "Zz never saved"); await page.click("#panel-save"); await quiet(page, 80);
    await tap("#tab-done");
    await page.waitForSelector("#panel-err:not([hidden])"); await quiet(page, 100);
    check("way out: the save fails: the tab is not opened, the text and the reason are there", (await hash()).startsWith("#/team") && (await page.inputValue("#t-title")) === "Zz never saved" && (await page.textContent("#panel-err")) === "Something went wrong on the server.", await hash());
    // the tab again, with a save that lands: goes there and tells it there
    net.save = 300;
    await page.click("#panel-save"); await quiet(page, 60);
    await tap("#tab-done");
    await page.waitForFunction(() => location.hash === "#/done"); await quiet(page, 80);
    check("way out: a tab waits for the save, then opens, and the result is told there", !(await page.$("#task-panel")) && taskOf("Zz never saved") !== undefined && (await toastText(page)) === "Saved.");
    // more typed while the way out waits: asked about, once
    await go(page, "#/team"); await openTitle(page, "Zz never saved");
    await page.fill("#t-notes", "Zz first"); await page.click("#panel-save"); await quiet(page, 60);
    await tap("#tab-done"); await page.fill("#t-notes", "Zz first and second");
    const q = await cfInfo(page);
    check("way out: typed while it waits: the unsaved question, after the save has landed", q.title === "Leave without saving?" && taskOf("Zz never saved").notes === "Zz first", q);
    await no(page);
    check("way out: Stay keeps the newer text and the place", (await page.inputValue("#t-notes")) === "Zz first and second" && (await hash()).startsWith("#/team"));
    await page.click("#panel-save"); await saved(page);
    // a comment on its way: the same
    await openTitle(page, "Zz never saved");
    net.comment = 400;
    await page.fill("#t-comment", "Zz on its way"); await page.click("#t-comment-send"); await quiet(page, 60);
    await tap("#panel-close"); await quiet(page, 40);
    check("way out: a comment on its way is waited for, not asked about", await noQuestion(page) && !!(await page.$("#task-panel")) && (await toastText(page)) === "Still saving…");
    await closed(page);
    check("way out: the row counts the comment", /1 comment/.test(await page.textContent(".task:has-text('Zz never saved') .task-meta")));
    // it fails: stays, with the text
    await openTitle(page, "Zz never saved");
    net.comment = [{ ms: 300, then: "refused" }];
    await page.fill("#t-comment", "Zz fails on its way"); await page.click("#t-comment-send"); await quiet(page, 60);
    await tap("#panel-close"); await quiet(page, 500);
    check("way out: the comment fails: the task stays open with the text and the reason", (await page.inputValue("#t-comment")) === "Zz fails on its way" && (await page.textContent("#t-comment-err")).startsWith("Something went wrong on the server."));
    delete net.comment;
    await page.fill("#t-comment", "");
    // one request at a time: Save and Send pressed one after the other
    traffic.max = 0;
    net.save = 200; net.comment = 200;
    await page.fill("#t-notes", "Zz one by one"); await page.fill("#t-comment", "Zz second in line");
    await page.click("#panel-save"); await page.click("#t-comment-send");
    await page.waitForFunction(() => S.panel && !S.panel.busy && S.panel.sending === null && !S.panel.running);
    check("way out: Save and Send: one request at a time, both done", traffic.max === 1 && taskOf("Zz never saved").notes === "Zz one by one" && callsOf("comment").slice(-1)[0].body === "Zz second in line" && (await page.inputValue("#t-comment")) === "", traffic);
    await page.click("#panel-close"); await closed(page);
    delete net.save; delete net.comment;
    // a menu link to another tool waits too
    await openTitle(page, "Zz never saved");
    net.save = 400;
    await page.fill("#t-notes", "Zz then the menu"); await page.click("#panel-save"); await quiet(page, 60);
    const before = await page.evaluate(() => location.pathname);
    await tap("header.kit-head .kit-brand"); await quiet(page, 80);
    check("way out: the way home waits while it saves", (await page.evaluate(() => location.pathname)) === before && (await toastText(page)) === "Still saving…");
    await page.waitForURL((u) => !u.pathname.endsWith("/tasks/"));
    check("way out: then it goes home, with the task saved", taskOf("Zz never saved").notes === "Zz then the menu");
    check("way out: no script errors", errors.length === 0, errors);
    await ctx.close();
  });

  await run("told on another screen", async () => {
    const { ctx, page, errors, net } = await setup(browser, wide, { pass: "rep" });
    net.save = [{ ms: 300 }];
    await page.click(".task:has-text('Polish the window') .quick"); await quiet(page, 40);
    await go(page, "#/team"); await quiet(page, 450);
    check("elsewhere: 'Mark done' and another tab at once: told there, and gone from that list", (await undoText(page)) === "Done: Polish the window display" && !(await page.$(".task:has-text('Polish the window')")));
    net.save = [{ ms: 300, then: "refused" }];
    await quiet(page, 550);                          // a press right after the rows have moved counts as the second tap of a double tap
    await page.click(".task:has-text('Check the strap') .quick"); await quiet(page, 40);
    await go(page, "#/done"); await quiet(page, 450);
    check("elsewhere: it fails: said there, with the task's name, until it is closed", JSON.stringify(await stayed(page)) === JSON.stringify(["Check the strap order: Something went wrong on the server."]), await stayed(page));
    check("elsewhere: the task is still open", taskOf("Check the strap order").status === "todo");
    check("elsewhere: no script errors", errors.length === 0, errors);
    await ctx.close();
  });

  await run("an answer that never came", async () => {
    const { ctx, page, errors, net } = await setup(browser, wide, { pass: "rep" });
    const all = (title) => mock.tasks.filter((t) => t.title === title), snaps = () => callsOf("snapshot").length;
    const add = async (title) => { await page.click("#new-task"); await page.waitForSelector("#task-form"); await page.fill("#t-title", title); await page.fill("#t-step", "Zz a step"); await page.click("#t-step-add"); await page.click("#panel-save"); };
    // stored, the answer lost: the page looks and finds it
    net.save = ["lost"];
    await add("Zz lost answer"); await saved(page);
    check("lost: a new task stored without an answer is found: 'Task added.', once", all("Zz lost answer").length === 1 && callsOf("save").length === 1 && (await toastText(page)) === "Task added.");
    check("lost: it is in the list with its steps", JSON.stringify((await row(page, "Zz lost answer")).steps) === '["Zz a step"]');
    // the look does not get through either: said, and the second press looks before it sends
    net.save = ["lost"]; net.snapshot = ["abort"];
    await add("Zz lost twice"); await page.waitForSelector("#panel-err:not([hidden])");
    const why = await page.textContent("#panel-err");
    check("lost: the look fails too: said, with what a second press does", why.startsWith("No connection.") && why.endsWith("It may have been saved. Press again: the page looks first, so nothing is saved twice."), why);
    await page.click("#panel-save"); await saved(page);
    check("lost: the second press finds it and sends nothing", all("Zz lost twice").length === 1 && callsOf("save").length === 2 && (await toastText(page)) === "Task added.", [all("Zz lost twice").length, callsOf("save").length, await toastText(page)]);
    // it never got there: the second press sends it
    net.save = ["abort"];
    await add("Zz never got there"); await page.waitForSelector("#panel-err:not([hidden])");
    const s0 = snaps();
    await page.click("#panel-save"); await saved(page);
    check("lost: what never got there is sent by the second press, after a look", all("Zz never got there").length === 1 && snaps() > s0);
    // the same title on purpose, with every answer there: two tasks
    await add("Zz never got there"); await saved(page);
    check("lost: the same title again on purpose is a second task", all("Zz never got there").length === 2);
    // a change of a task: stored, the answer lost
    await openTitle(page, RING);
    net.save = ["lost"];
    await page.fill("#t-notes", "Zz stored all the same"); await page.fill("#t-step", "Zz new step"); await page.click("#t-step-add");
    await page.click("#panel-save"); await saved(page);
    check("lost: a change stored without an answer is found: 'Saved.'", taskOf(RING).notes === "Zz stored all the same" && taskOf(RING).checklist.filter((c) => c.body === "Zz new step").length === 1 && (await toastText(page)) === "Saved.");
    // and with the look lost too: the second press does not add the step again
    await openTitle(page, RING);
    net.save = ["lost"]; net.task = [undefined, "abort"];
    await page.fill("#t-step", "Zz newer step"); await page.click("#t-step-add");
    await page.click("#panel-save"); await page.waitForSelector("#panel-err:not([hidden])");
    await page.click("#panel-save"); await saved(page);
    check("lost: the second press does not add the step a second time", taskOf(RING).checklist.filter((c) => c.body === "Zz newer step").length === 1, taskOf(RING).checklist);
    // a comment: stored, the answer lost
    await openTitle(page, RING);
    const mine = (b) => page.$$eval(".comment-list .comment p", (n, b) => n.filter((x) => x.textContent === b).length, b);
    net.comment = ["lost"];
    await page.fill("#t-comment", "Zz heard once"); await page.click("#t-comment-send");
    await page.waitForFunction(() => document.querySelector("#t-comment").value === "" && S.panel.sending === null);
    check("lost: a comment stored without an answer is found, once, and the box is empty", (await mine("Zz heard once")) === 1 && callsOf("comment").length === 1 && !(await page.$("#t-comment-err")));
    net.comment = ["lost"]; net.task = ["abort"];
    await page.fill("#t-comment", "Zz heard twice?"); await page.click("#t-comment-send");
    await page.waitForSelector("#t-comment-err");
    const cw = await page.textContent("#t-comment-err");
    check("lost: the look fails too: the text stays and the box says why", (await page.inputValue("#t-comment")) === "Zz heard twice?" && cw.startsWith("No connection.") && cw.includes("the page looks first"), cw);
    await page.click("#t-comment-send");
    await page.waitForFunction(() => document.querySelector("#t-comment").value === "" && S.panel.sending === null);
    check("lost: Send again finds it and sends nothing", (await mine("Zz heard twice?")) === 1 && callsOf("comment").length === 2 && !(await page.$("#t-comment-err")));
    // the same words on purpose
    await page.fill("#t-comment", "Zz heard twice?"); await page.click("#t-comment-send");
    await page.waitForFunction(() => document.querySelector("#t-comment").value === "" && S.panel.sending === null);
    check("lost: the same words again on purpose are a second comment", (await mine("Zz heard twice?")) === 2);
    // never got there, then other words: sent as they are now
    net.comment = ["abort"];
    await page.fill("#t-comment", "Zz first words"); await page.click("#t-comment-send"); await page.waitForSelector("#t-comment-err");
    await page.fill("#t-comment", "Zz other words"); await page.click("#t-comment-send");
    await page.waitForFunction(() => document.querySelector("#t-comment").value === "" && S.panel.sending === null);
    check("lost: what never got there is not there, the newer words are, once", (await mine("Zz first words")) === 0 && (await mine("Zz other words")) === 1);
    await page.click("#panel-close"); await closed(page);
    // a button of the list
    net.save = ["lost"];
    await page.click(".task:has-text('Polish the window') .quick");
    check("lost: 'Mark done' stored without an answer: done, and no error", (await undoText(page)) === "Done: Polish the window display" && taskOf("Polish the window display").status === "done" && (await stayed(page)).length === 0);
    check("lost: no script errors", errors.length === 0, errors);
    await ctx.close();
  });

  // The person goes while nobody knows whether the last save is on file: the lists are read again, so that they show what is
  await run("left without an answer", async () => {
    const MAYBE = "The new task may have been saved. Look for it in the list before you add it again.", added = (title) => mock.tasks.filter((t) => t.title === title).length;
    let { ctx, page, errors, net } = await setup(browser, wide, { pass: "rep" });
    const listed = (title) => page.$$eval("#list .task-title", (n, t) => n.filter((x) => x.textContent === t).length, title), said = () => page.$$eval("#toast-stay p", (n) => n.map((x) => x.textContent));
    const settled = async () => { await quiet(page, 80); await page.waitForFunction(() => !saveNow && !S.loading); await quiet(page); };
    // a new task: how: "lost" (stored) or "abort" (never got there); the look after it does not get through either
    const fresh = async (title, how) => { await page.click("#new-task"); await page.waitForSelector("#task-form"); await page.fill("#t-title", title); net.save = [how]; net.snapshot = ["abort"]; await page.click("#panel-save"); await page.waitForSelector("#panel-err:not([hidden])"); };
    const leave = async () => { await page.click("#panel-close"); await yes(page); await closed(page); };
    await fresh("Zz stored, Cancel", "lost"); await page.click("#panel-cancel"); await closed(page); await settled();
    check("left: a new task that is stored, Cancel: it stands in the list, and that is said", added("Zz stored, Cancel") === 1 && (await listed("Zz stored, Cancel")) === 1 && (await toastText(page)) === "Task added." && !(await said()).length, [await listed("Zz stored, Cancel"), await toastText(page), await said()]);
    await fresh("Zz stored, left", "lost"); await leave(); await settled();
    check("left: the same with × and Leave", (await listed("Zz stored, left")) === 1 && !(await said()).length, await said());
    await fresh("Zz never there", "abort"); await page.click("#panel-cancel"); await closed(page); await settled();
    check("left: one that never got there: not in the list, and nothing is said", added("Zz never there") === 0 && (await listed("Zz never there")) === 0 && !(await said()).length, await said());
    // to another screen: only the answer that counts is looked at
    await fresh("Zz stored, a tab", "lost"); net.snapshot.push(300); await page.click("#tab-team"); await yes(page); await page.waitForSelector("#screen-team"); await settled(); await quiet(page, 300);
    check("left: a tab and Leave: it stands in the list there", (await listed("Zz stored, a tab")) === 1 && !(await said()).length, [await listed("Zz stored, a tab"), await said()]);
    // to another task of the list
    await fresh("Zz stored, a row", "lost"); await page.click("#list .task:has-text('Count the showcase') .task-open"); await yes(page); await reading(page, STOCK); await settled();
    check("left: another task and Leave: it stands in the list beside that one", (await listed("Zz stored, a row")) === 1 && !!(await page.$("#task-read")), await listed("Zz stored, a row"));
    // the line is still away: said once, in one sentence, until it is closed; and the next Refresh shows it
    await page.click("#panel-close"); await closed(page); await fresh("Zz no line", "lost"); net.snapshot = ["abort"]; await page.click("#panel-cancel"); await closed(page); await settled();
    check("left: the lists do not come either: one plain sentence", JSON.stringify(await said()) === JSON.stringify([MAYBE]) && (await listed("Zz no line")) === 0, await said());
    await page.click("#refresh"); await settled();
    check("left: Refresh shows it", (await listed("Zz no line")) === 1 && (await said()).length === 1);
    await page.click("#toast-stay button");
    // a task that is on file
    const t = taskOf(RING);
    await openTitle(page, RING); net.save = ["lost"]; net.task = [undefined, "abort"]; await page.fill("#t-title", "Zz ring, new name"); await page.click("#panel-save"); await page.waitForSelector("#panel-err:not([hidden])"); await leave(); await settled();
    check("left: a change that is stored, × and Leave: its row shows it", t.title === "Zz ring, new name" && (await listed("Zz ring, new name")) === 1, await listed("Zz ring, new name"));
    // Cancel reads the task again; × before that answer is there
    await openTitle(page, "Zz ring, new name"); net.save = ["lost"]; net.task = [undefined, "abort", 400]; await page.fill("#t-title", "Zz ring, newer name"); await page.click("#panel-save"); await page.waitForSelector("#panel-err:not([hidden])"); await page.click("#panel-cancel"); await page.click("#panel-close"); await closed(page); await settled(); await quiet(page, 300);
    check("left: Cancel, then × at once: its row shows it all the same", (await listed("Zz ring, newer name")) === 1, await listed("Zz ring, newer name"));
    // a step added in reading
    await readTitle(page, "Zz ring, newer name"); net.save = ["lost"]; net.task = [undefined, "abort"]; await page.fill("#t-step", "Zz one more"); await page.click("#t-step-add"); await page.waitForSelector("#panel-err"); await leave(); await settled();
    check("left: a step that is stored, × and Leave: its row counts it", /Steps: 1 of 3/.test(await page.textContent("#list .task:has-text('Zz ring, newer name')")), await page.textContent("#list .task:has-text('Zz ring, newer name')"));
    // a comment
    await readTitle(page, "Zz ring, newer name"); net.comment = ["lost"]; net.task = ["abort"]; await page.fill("#t-comment", "Zz words"); await page.click("#t-comment-send"); await page.waitForSelector("#t-comment-err"); await leave(); await settled();
    check("left: a comment that is stored, × and Leave: its row counts it", /2 comments/.test(await page.textContent("#list .task:has-text('Zz ring, newer name')")), await page.textContent("#list .task:has-text('Zz ring, newer name')"));
    // nothing in doubt: nothing more is asked
    const n = callsOf("snapshot").length; await openTitle(page, "Zz ring, newer name"); await page.fill("#t-notes", "Zz dropped"); await leave(); await settled();
    check("left: with nothing in doubt the lists are not asked again", callsOf("snapshot").length === n);
    check("left: no script errors", errors.length === 0, errors);
    await ctx.close();
    // Russian; and a lock in between: nothing is kept, nothing is said
    ({ ctx, page, net } = await setup(browser, wide, { pass: "rep", lang: "ru" }));
    await fresh("Zz no line", "lost"); net.snapshot = ["abort"]; await page.click("#panel-cancel"); await closed(page); await settled();
    check("left, in Russian", (await said()).join() === "Новая задача, возможно, сохранилась. Поищите её в списке, прежде чем добавлять снова.", await said());
    await page.click("#toast-stay button"); await fresh("Zz locked", "lost"); net.snapshot = [{ ms: 300, then: "abort" }]; await page.click("#panel-cancel"); await closed(page); await page.evaluate(() => lockDown()); await quiet(page, 500);
    check("left, then locked: nothing is said and nothing is kept", !(await said()).length && await page.evaluate(() => leftNew.length === 0));
    await ctx.close();
  });
};

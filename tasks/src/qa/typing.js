// The Task tracker's checks: the comment box and the step field, a save and a send at the same time, the toast beside the open task. (node qa/test.js typing)
const { mock, yes, no, cfInfo, check, setup, login, handedOver, titles, callsOf, toastText, go, reading, edit } = require("./lib");

module.exports = async (run, browser) => {
  // ------------------------------------------- U1-2: typing in the comment box and the "Add a step" field survives
  // Both live in the panel's state (memory only): a redraw puts them back with the focus and the caret; they count as
  // unsaved typing; Save never sends a comment and stays open while one is pending; Send clears only what it sent.
  await run("typing survives", async () => {
    const { ctx, page, errors } = await setup(browser, { width: 1024, height: 768 }, { pass: "lead" });
    const t0 = mock.tasks[0].task_id, t1 = mock.tasks.find((t) => t.title === "Count the showcase stock").task_id;
    const openId = async (id) => { await page.evaluate((i) => openTask(i), id); await page.waitForFunction((i) => S.panel && S.panel.id === i, id); await reading(page); await edit(page); await page.waitForSelector("#t-comment"); };
    const vals = () => page.evaluate(() => [document.querySelector("#t-comment") ? document.querySelector("#t-comment").value : null, document.querySelector("#t-step") ? document.querySelector("#t-step").value : null]);
    const same = (v, c, s) => v[0] === c && v[1] === s;
    const unloadPrevented = () => page.evaluate(() => { const e = new Event("beforeunload", { cancelable: true }); window.dispatchEvent(e); return e.defaultPrevented; });
    const kitQ = (i) => i.n === 1 && i.title === "Leave without saving?" && i.ok === "Leave" && i.cancel === "Stay";
    const confirms = () => page.evaluate(() => document.querySelectorAll(".kit-confirm").length);
    const C = "Zz the client said Friday", ST = "Zz bring the polish";
    // in both typing orders: the comment then the step, the step then the comment
    for (const [order, first, second] of [["comment first", ["#t-comment", C], ["#t-step", ST]], ["step first", ["#t-step", ST], ["#t-comment", C]]]) {
      await openId(t0);
      if (order === "comment first") {
        await page.fill("#t-comment", C);
        // add a step, then remove it: the comment stays
        await page.fill("#t-step", "Zz extra step"); await page.click("#t-step-add");
        await page.click(".steps .step:has-text('Zz extra step') .step-x");
        check("typing: " + order + ": adding and removing a step keeps the comment", same(await vals(), C, ""), await vals());
        await page.fill("#t-step", ST);
      } else { await page.fill(...first); await page.fill(...second); }
      // a redraw from elsewhere (removing a saved step)
      await page.click(".steps .step >> nth=0 >> .step-x");
      check("typing: " + order + ": removing a step keeps both texts", same(await vals(), C, ST), await vals());
      // a tick answered while the person types on: the text, the focus and the caret come back
      mock.delay.tick = 300;
      await page.check(".steps .step >> nth=0 >> input");
      await page.focus("#t-comment");
      await page.evaluate(() => { const n = document.querySelector("#t-comment"); n.setSelectionRange(3, 5); });
      await page.waitForFunction(() => S.panel && S.panel.task && S.panel.task.checklist.some((c) => c.done && c.body === "Call"));
      await page.waitForTimeout(50);
      delete mock.delay.tick;
      const fc = await page.evaluate(() => { const a = document.activeElement; return [a && a.id, a && a.selectionStart, a && a.selectionEnd]; });
      check("typing: " + order + ": a tick answered meanwhile keeps both texts", same(await vals(), C, ST), await vals());
      check("typing: " + order + ": and puts the focus and the caret back where they were", fc[0] === "t-comment" && fc[1] === 3 && fc[2] === 5, fc);
      // a failed validation
      await page.fill("#t-title", ""); await page.click("#panel-save");
      await page.waitForSelector("#t-title-err");
      check("typing: " + order + ": a failed validation keeps both texts", same(await vals(), C, ST) && callsOf("save").length === 0, await vals());
      // cancel closing
      await page.click("#panel-close"); await cfInfo(page); await no(page);
      check("typing: " + order + ": Stay on closing keeps both texts", same(await vals(), C, ST), await vals());
      await page.click("#panel-close"); await cfInfo(page); await yes(page);
      await page.waitForSelector("#task-panel", { state: "detached" });
      await openId(t0);
      check("typing: " + order + ": Leave drops both texts", same(await vals(), "", ""), await vals());
      await page.click("#panel-close"); await page.waitForSelector("#task-panel", { state: "detached" });
    }
    // only a comment, or only a step, counts as unsaved typing: every way out asks
    for (const [what, sel] of [["a comment", "#t-comment"], ["a step", "#t-step"]]) {
      await openId(t0);
      await page.fill(sel, "Zz pending");
      check("typing: " + what + " alone: beforeunload is prevented", (await unloadPrevented()) === true);
      for (const [name, how] of [["×", () => page.click("#panel-close")], ["another row of the list", () => page.click("#list .task:not(.is-open) .task-open")],
        ["Escape", async () => { await page.focus(sel); await page.keyboard.press("Escape"); }],
        ["opening another task", () => page.evaluate((i) => { openTask(i); }, t1)]]) {
        await how();
        const q = await cfInfo(page);
        check("typing: " + what + " alone: " + name + " asks", kitQ(q) && (await confirms()) === 1, q);
        await no(page);
        check("typing: " + what + " alone: Stay on " + name + " keeps it", (await page.inputValue(sel)) === "Zz pending" && (await page.evaluate((id) => S.panel.task.task_id === id, t0)));
      }
      await page.waitForFunction(() => !!(history.state && history.state.kitUnsavedGuard));
      const before = await page.evaluate(() => location.hash);
      await page.goBack().catch(() => {});
      check("typing: " + what + " alone: Back asks", kitQ(await cfInfo(page)));
      await no(page); await page.waitForTimeout(100);
      check("typing: " + what + " alone: Stay on Back keeps it and the address", (await page.inputValue(sel)) === "Zz pending" && (await page.evaluate(() => location.hash)) === before);
      await page.click("#panel-close"); await cfInfo(page); await yes(page);
      await page.waitForSelector("#task-panel", { state: "detached" });
      check("typing: " + what + " alone: after Leave nothing is dirty", (await unloadPrevented()) === false);
    }
    // a failed Send keeps everything
    await openId(t0);
    const nComments = () => page.$$eval(".comment-list .comment", (n) => n.length);
    const c0 = await nComments();
    await page.fill("#t-comment", "Zz will fail"); await page.fill("#t-step", "Zz step kept");
    mock.failNext = "comment";
    await page.click("#t-comment-send");
    await page.waitForFunction(() => !document.querySelector("#t-comment-send").disabled);
    check("typing: a failed Send keeps the comment and the step, says why, and Send works again", same(await vals(), "Zz will fail", "Zz step kept") && (await page.textContent("#t-comment-err")) === "Something went wrong on the server." && (await nComments()) === c0);
    // typing during Send stays; a redraw meanwhile does not wake Send (one request only)
    mock.delay.comment = 500; mock.delay.tick = 50;
    await page.fill("#t-comment", "Zz part one");
    const sends0 = callsOf("comment").length;
    await page.click("#t-comment-send");
    await page.focus("#t-comment"); await page.keyboard.press("End"); await page.keyboard.type(" and part two");
    await page.check(".steps .step >> nth=1 >> input");
    await page.waitForTimeout(150);
    check("typing: while Send runs, Send stays disabled after a redraw", await page.isDisabled("#t-comment-send"));
    await page.click("#t-comment-send", { force: true }).catch(() => {});
    await page.waitForFunction((n) => document.querySelectorAll(".comment-list .comment").length === n, c0 + 1);
    await page.waitForTimeout(100);
    delete mock.delay.comment; delete mock.delay.tick;
    check("typing: Send clears only the text it sent; what was typed meanwhile stays", (await page.inputValue("#t-comment")) === "and part two" && (await page.inputValue("#t-step")) === "Zz step kept", await vals());
    check("typing: one comment request, the comment as sent", callsOf("comment").length === sends0 + 1 && callsOf("comment").slice(-1)[0].body === "Zz part one"
      && (await page.textContent(".comment-list .comment >> nth=-1")).includes("Zz part one"));
    // typing put in front of the text on its way: only the sent part leaves the box
    mock.delay.comment = 400;
    await page.fill("#t-comment", "Zz head");
    await page.click("#t-comment-send");
    await page.focus("#t-comment"); await page.keyboard.press("Home"); await page.keyboard.type("Zz before "); await page.keyboard.press("End"); await page.keyboard.type(" and after");
    await page.waitForFunction((n) => document.querySelectorAll(".comment-list .comment").length === n, c0 + 2);
    await page.waitForTimeout(50);
    check("typing: text typed before the part on its way stays, the sent part leaves", (await page.inputValue("#t-comment")) === "Zz before and after", await page.inputValue("#t-comment"));
    // the part on its way was itself changed: the box is kept as it is
    await page.fill("#t-comment", "Zz edit me");
    await page.click("#t-comment-send");
    await page.fill("#t-comment", "Zz edit you");
    await page.waitForFunction((n) => document.querySelectorAll(".comment-list .comment").length === n, c0 + 3);
    await page.waitForTimeout(50);
    delete mock.delay.comment;
    check("typing: the sent part changed meanwhile: the box is kept", (await page.inputValue("#t-comment")) === "Zz edit you" && callsOf("comment").slice(-1)[0].body === "Zz edit me", await page.inputValue("#t-comment"));
    await page.click("#panel-close"); await cfInfo(page); await yes(page); await page.waitForSelector("#task-panel", { state: "detached" });
    // Save with pending text: the task is saved, the panel stays, the lines say what is pending; Save never sends a comment
    await openId(t0);
    await page.click("#t-status [data-v=waiting]");
    await page.fill("#t-comment", "Zz not yet"); await page.fill("#t-step", "Zz half step");
    const saves0 = callsOf("save").length, sends1 = callsOf("comment").length;
    await page.click("#panel-save");
    await page.waitForSelector("#t-comment-pending");
    check("typing: Save with pending text saves the task and stays open", callsOf("save").length === saves0 + 1 && callsOf("comment").length === sends1 && !!(await page.$("#task-panel"))
      && mock.tasks[0].status === "waiting" && (await toastText(page)) === "Task saved. The comment is not sent, the step is not added.", await toastText(page));
    check("typing: the lines say 'Comment not sent yet' and 'Step not added yet'", (await page.textContent("#t-comment-pending")) === "Comment not sent yet" && (await page.textContent("#t-step-pending")) === "Step not added yet");
    check("typing: the texts stay, and the saved form is the new baseline", same(await vals(), "Zz not yet", "Zz half step") && !(await page.$("#task-form")) && !!(await page.$("#task-read"))
      && (await page.evaluate(() => formKey(S.panel.form) === S.panel.orig)));
    check("typing: the lines are announced once (role=status) when Save says so", (await page.getAttribute("#t-comment-pending", "role")) === "status" && (await page.getAttribute("#t-step-pending", "role")) === "status");
    await page.evaluate(() => setLang("ru"));
    check("typing: the lines in Russian, the texts kept through the language switch", (await page.textContent("#t-comment-pending")) === "Комментарий ещё не отправлен" && (await page.textContent("#t-step-pending")) === "Шаг ещё не добавлен" && same(await vals(), "Zz not yet", "Zz half step"));
    await page.evaluate(() => setLang("en"));
    await page.check(".steps .step >> nth=0 >> input");
    await page.waitForFunction(() => S.panel.task.checklist[0].done && document.querySelector("#t-comment-pending"));
    check("typing: a redraw keeps the lines but does not announce them again", !!(await page.$("#t-comment-pending")) && !!(await page.$("#t-step-pending"))
      && (await page.getAttribute("#t-comment-pending", "role")) === null && (await page.getAttribute("#t-step-pending", "role")) === null);
    const saves1 = callsOf("save").length;
    await page.click("#t-step-add");
    check("typing: adding the step takes its line away", !(await page.$("#t-step-pending")) && !!(await page.$("#t-comment-pending")));
    await page.click("#t-comment-send");
    await page.waitForSelector("#t-comment-pending", { state: "detached" });
    check("typing: sending the comment takes its line away", (await page.inputValue("#t-comment")) === "");
    // both sent: new typing gets no line until another Save
    await page.fill("#t-comment", "Zz fresh text"); await page.fill("#t-step", "Zz fresh step");
    await page.uncheck(".steps .step >> nth=0 >> input");
    await page.waitForFunction(() => !S.panel.task.checklist[0].done);
    await page.waitForTimeout(50);
    check("typing: once both are sent or added, new typing shows no 'not sent yet' line", !(await page.$("#t-comment-pending")) && !(await page.$("#t-step-pending")));
    await page.fill("#t-comment", ""); await page.fill("#t-step", "");
    check("typing: the step added in reading is saved, once", mock.tasks[0].checklist.filter((c) => c.body === "Zz half step").length === 1 && callsOf("save").length === saves1 + 1 && callsOf("save").slice(-1)[0].task.checklist.length === mock.tasks[0].checklist.length);
    await edit(page); await page.click("#t-priority [aria-pressed=false]"); await page.click("#panel-save"); await reading(page);
    check("typing: with nothing pending Save goes back to reading and says nothing is pending", !(await page.$("#t-comment-pending, #t-step-pending, #t-save-pending, #task-form")) && callsOf("save").length === saves1 + 2);
    // a new task with a pending step: Save twice makes one task, and the saved steps are not added again
    await page.click("#new-task"); await page.waitForSelector("#task-form");
    await page.fill("#t-title", "Zz one task only");
    await page.fill("#t-step", "Zz saved step"); await page.click("#t-step-add");
    await page.fill("#t-step", "Zz pending step");
    mock.delay.save = 200;
    await page.dblclick("#panel-save");
    await page.waitForSelector("#t-step-pending");
    delete mock.delay.save;
    const made = () => mock.tasks.filter((t) => t.title === "Zz one task only");
    check("typing: a new task with a pending step: one save, the panel stays on the task now saved", made().length === 1 && (await page.evaluate((id) => S.panel && S.panel.task && S.panel.task.task_id === id, made()[0] && made()[0].task_id))
      && (await page.inputValue("#t-step")) === "Zz pending step" && (await toastText(page)) === "Task saved. The step is not added.", await toastText(page));
    await edit(page); await page.click("#t-priority [data-v=high]");
    await page.click("#panel-save"); await reading(page);
    check("typing: a second Save changes that task, it does not make another, and its step is not doubled", made().length === 1 && made()[0].priority === "high"
      && made()[0].checklist.filter((c) => c.body === "Zz saved step").length === 1 && callsOf("save").slice(-1)[0].task.task_id === made()[0].task_id);
    await edit(page); await page.click("#t-step-add"); await page.click("#panel-save"); await reading(page);
    check("typing: add the step and save: both steps on the one task", made().length === 1 && made()[0].checklist.map((c) => c.body).join("|") === "Zz saved step|Zz pending step");
    // Archive asks first when text is pending; cancelling keeps it
    await openId(t1);
    await page.fill("#t-comment", "Zz before archive");
    await page.click("#panel-archive");
    check("typing: Archive with pending text asks the unsaved question first", kitQ(await cfInfo(page)));
    await no(page);
    check("typing: Stay: nothing archived, the text stays", callsOf("archive").length === 0 && (await page.inputValue("#t-comment")) === "Zz before archive");
    await page.click("#panel-archive"); await cfInfo(page); await yes(page);
    const aq = await cfInfo(page);
    check("typing: Leave goes on to the archive question", aq.title === "Archive this task?", aq);
    await no(page);
    check("typing: cancelling the archive keeps the text", callsOf("archive").length === 0 && (await page.inputValue("#t-comment")) === "Zz before archive");
    await page.click("#panel-close"); await cfInfo(page); await yes(page); await page.waitForSelector("#task-panel", { state: "detached" });
    // Send and Save pressed one after the other, in both orders (one request at a time): one comment, the task saved
    const rowMeta = () => page.textContent(".task:has-text('Count the showcase stock') .task-meta");
    for (const [label, dc, ds, st, stl] of [["Send ends after Save", 500, 100, "waiting", "Waiting"], ["Send ends before Save", 100, 500, "in_progress", "In progress"]]) {
      await openId(t1);
      await page.click("#t-status [data-v=" + st + "]");
      const before = (await page.$$eval(".comment-list .comment", (n) => n.length));
      const s0 = callsOf("comment").length;
      mock.delay.comment = dc; mock.delay.save = ds;
      await page.fill("#t-notes", "Zz notes " + label);
      await page.fill("#t-comment", "Zz during save " + label);
      if (dc > ds) { await page.click("#panel-save"); await page.click("#t-comment-send"); } else { await page.click("#t-comment-send"); await page.click("#panel-save"); }
      if (dc > ds) {
        await page.waitForFunction(() => S.panel && !S.panel.busy && document.querySelector("#t-comment-pending"));
        check("typing: " + label + ": while the comment is on its way the line says 'Sending…', not 'not sent yet'", (await page.textContent("#t-comment-pending")) === "Sending…", await page.textContent("#t-comment-pending"));
      }
      await page.waitForTimeout(800);
      check("typing: " + label + ": the list row shows the status as saved", (await rowMeta()).includes(stl) && (await page.evaluate((a) => S.doc.tasks.find((t) => t.task_id === a[0]).status === a[1], [t1, st])), await rowMeta());
      if (dc > ds) check("typing: " + label + ": the panel keeps the task as saved", await page.evaluate((st) => S.panel.task.status === st, st));
      delete mock.delay.comment; delete mock.delay.save;
      await reading(page);
      const shown = await page.$$eval(".comment-list .comment p", (n) => n.map((x) => x.textContent));
      check("typing: " + label + ": one comment request, shown once, the task saved", callsOf("comment").length === s0 + 1 && shown.filter((x) => x === "Zz during save " + label).length === 1
        && shown.length === before + 1 && mock.tasks.find((t) => t.task_id === t1).notes === "Zz notes " + label, shown);
      check("typing: " + label + ": the box is empty, nothing pending: × closes at once", (await page.inputValue("#t-comment")) === "" && !(await page.$("#t-comment-pending")));
      await page.click("#panel-close"); await page.waitForSelector("#task-panel", { state: "detached" });
    }
    // A step pending, Save held on its way, a comment sent meanwhile: it waits for its turn, and both are there
    {
      await openId(t1);
      const before = await page.$$eval(".comment-list .comment", (n) => n.length);
      const rowN = () => page.evaluate((i) => S.doc.tasks.find((t) => t.task_id === i).comments, t1);
      const n0 = await rowN();
      const s0 = callsOf("comment").length;
      await page.fill("#t-notes", "Zz notes held save");
      await page.fill("#t-step", "Zz step held save");
      mock.delay.save = 700;
      await page.click("#panel-save");
      await page.waitForFunction(() => S.panel && S.panel.busy);
      await page.fill("#t-comment", "Zz sent during held save");
      await page.click("#t-comment-send");
      check("typing: held Save: the comment waits for its turn", callsOf("comment").length === s0 && (await page.evaluate(() => S.panel.busy && S.panel.sending !== null)));
      await page.waitForFunction(() => S.panel && !S.panel.busy && S.panel.sending === null && document.querySelector("#t-comment").value === "");
      delete mock.delay.save;
      const shown = await page.$$eval(".comment-list .comment p", (n) => n.map((x) => x.textContent));
      check("typing: held Save landing after a comment: the panel keeps the comment in its list and count",
        shown.filter((x) => x === "Zz sent during held save").length === 1 && shown.length === before + 1 && (await page.evaluate(() => S.panel.task.comments)) === before + 1, shown);
      check("typing: held Save landing after a comment: the comment box stays empty, nothing said pending for it, one request",
        (await page.inputValue("#t-comment")) === "" && callsOf("comment").length === s0 + 1 && (await page.evaluate(() => !S.panel.told.comment && S.panel.told.step)));
      check("typing: held Save landing after a comment: the list row's comment count is not lowered", (await rowN()) === n0 + 1
        && (await page.textContent(".task:has-text('Count the showcase stock') .task-meta")).includes((n0 + 1) + " comment"), [n0, await rowN()]);
      check("typing: held Save landing after a comment: the task saved", mock.tasks.find((t) => t.task_id === t1).notes === "Zz notes held save" && (await page.evaluate(() => S.panel.task.notes)) === "Zz notes held save");
      await page.fill("#t-step", "");
      await page.click("#panel-close"); await page.waitForSelector("#task-panel", { state: "detached" });
    }
    // Send finishing after switching tasks: nothing lands in the other task, and the comment is not sent twice
    await openId(t0);
    const s2 = callsOf("comment").length;
    mock.delay.comment = 500;
    await page.fill("#t-comment", "Zz late comment");
    await page.click("#t-comment-send");
    await page.evaluate((i) => { openTask(i); }, t1);
    // what is on its way is not asked about: the way out waits for it
    await page.waitForFunction((i) => S.panel && S.panel.task && S.panel.task.task_id === i, t1);
    check("typing: Send ending before a switch: nobody was asked, the switch waited", (await confirms()) === 0 && callsOf("comment").length === s2 + 1);
    await page.waitForTimeout(200);
    delete mock.delay.comment;
    check("typing: Send ending after a switch: the other task shows neither the comment nor the text", (await page.inputValue("#t-comment")) === ""
      && !(await page.$$eval(".comment-list .comment p", (n) => n.map((x) => x.textContent))).includes("Zz late comment") && (await page.evaluate((i) => S.panel.task.task_id === i, t1)));
    await page.click("#panel-close"); await page.waitForSelector("#task-panel", { state: "detached" });
    await openId(t0);
    check("typing: and the first task has it once, sent once", callsOf("comment").length === s2 + 1 && (await page.$$eval(".comment-list .comment p", (n) => n.filter((x) => x.textContent === "Zz late comment").length)) === 1);
    await page.click("#panel-close"); await page.waitForSelector("#task-panel", { state: "detached" });
    // Send still on its way, then Archive: the late answer does not bring the task back
    await openId(t1);
    mock.delay.comment = 2500;
    await page.fill("#t-comment", "Zz late archive");
    await page.click("#t-comment-send");
    await page.click("#panel-archive");
    await page.waitForFunction(() => { const d = document.querySelector(".kit-confirm .kit-dlg-title"); return d && d.textContent === "Archive this task?"; });
    await yes(page);
    await page.waitForSelector("#task-panel", { state: "detached" });
    await page.waitForTimeout(2600);
    delete mock.delay.comment;
    const inMy = (await titles(page, "main")).includes("Count the showcase stock");
    await go(page, "#/team");
    const inTeam = (await titles(page, "main")).includes("Count the showcase stock");
    await go(page, "#/my");
    check("typing: Send answered after Archive: the task is in neither My tasks nor Team", mock.tasks.find((t) => t.task_id === t1).archived && !inMy && !inTeam
      && !(await page.evaluate((i) => S.doc.tasks.some((t) => t.task_id === i), t1)), [inMy, inTeam]);
    check("typing: nothing typed is written to browser storage", await page.evaluate(() => { const all = []; for (const s of [localStorage, sessionStorage]) for (let i = 0; i < s.length; i++) all.push(s.getItem(s.key(i))); return !all.some((v) => /Zz (the client|bring|pending|will fail|part|not yet|half|late|before archive)/.test(v || "")); }));
    check("typing survives: no script errors", errors.length === 0, errors);
    await ctx.close();
  });

  // ------------------------------------------- UX-03 (GPT): Send keeps every edit made while it runs; Save keeps typing
  // made while it runs; the toast stays off the open panel's fields; Archive's two questions keep every draft.
  await run("ux-03", async () => {
    const { ctx, page, errors } = await setup(browser, { width: 1024, height: 768 }, { pass: "lead" });
    const t1 = mock.tasks.find((t) => t.title === "Count the showcase stock").task_id;
    const openId = async (id) => { await page.evaluate((i) => openTask(i), id); await page.waitForFunction((i) => S.panel && S.panel.id === i, id); await reading(page); await edit(page); await page.waitForSelector("#t-comment"); };
    const nC = () => page.$$eval(".comment-list .comment", (n) => n.length);
    await openId(t1);
    // F7: the text sent, then edits while it is on its way (keyboard, as a person types); what the box must hold after it lands
    const key = (k) => async () => { await page.keyboard.press(k); };
    const type = (s) => async () => { await page.keyboard.type(s); };
    const fill = (s) => async () => { await page.fill("#t-comment", s); };
    // a change made by script (undo, autocorrect, an IME commit): no selection to go by, only the text before and after
    const script = (s) => async () => { await page.evaluate((v) => { const n = document.querySelector("#t-comment"); n.value = v; n.dispatchEvent(new Event("input", { bubbles: true })); }, s); };
    const cases = [
      ["GPT's case: the whole text replaced by one holding the sent text", "OK", [fill("BOOK pickup")], "BOOK pickup"],
      ["the whole text replaced with the keyboard", "OK", [key("Control+A"), type("BOOK pickup")], "BOOK pickup"],
      ["the same text typed again after it", "OK", [key("End"), type(" OK OK")], "OK OK"],
      ["the same text typed again in front of it", "OK", [key("Home"), type("OK ")], "OK "],
      ["a letter typed in front that repeats its first letter", "OK", [key("Home"), type("O")], "O"],
      ["a letter typed inside the sent text", "OK", [key("Home"), key("ArrowRight"), type("O")], "OOK"],
      ["the sent text's last letter deleted and typed again", "OK", [key("End"), key("Backspace"), type("K")], "OK"],
      ["a new line and more text after it", "OK", [key("End"), key("Enter"), type("next")], "next"],
      ["a space added inside the sent text", "OK OK", [key("Home"), key("ArrowRight"), key("ArrowRight"), type(" ")], "OK  OK"],
      ["typed in front and after", "head", [key("Home"), type("Zz before "), key("End"), type(" and after")], "Zz before and after"],
      ["nothing typed", "OK", [], ""],
      // P3-1: by script, text added at the sent text's edge cannot be placed for sure: the box is kept exactly
      ["a change by script from \"a\" to \"a ba\"", "a", [script("a ba")], "a ba"],
      // P3-2: the blank after the sent text goes only when it stood at the start or after a blank
      ["a letter typed right in front and a blank and a word after", "OK", [key("Home"), type("x"), key("End"), type(" y")], "x y"],
    ];
    for (const [label, sent, edits, want] of cases) {
      await page.fill("#t-comment", sent);
      await page.focus("#t-comment");
      const c0 = await nC();
      mock.delay.comment = 400;
      await page.click("#t-comment-send");
      await page.focus("#t-comment");
      for (const e of edits) await e();
      await page.waitForFunction((n) => document.querySelectorAll(".comment-list .comment").length === n, c0 + 1);
      delete mock.delay.comment;
      const v = await page.inputValue("#t-comment");
      check("ux-03 send: " + label + ": the box holds " + JSON.stringify(want), v === want && callsOf("comment").slice(-1)[0].body === sent, v);
    }
    // a failed Send: the text is kept exactly, with what was typed meanwhile
    await page.fill("#t-comment", "OK");
    mock.delay.comment = 400; mock.failNext = "comment";
    const c1 = await nC();
    await page.click("#t-comment-send");
    await page.focus("#t-comment"); await page.keyboard.press("Home"); await page.keyboard.type("OK ");
    await page.waitForFunction(() => !document.querySelector("#t-comment-send").disabled);
    delete mock.delay.comment;
    check("ux-03 send: a failed Send keeps the text exactly, with what was typed meanwhile", (await page.inputValue("#t-comment")) === "OK OK" && (await nC()) === c1, await page.inputValue("#t-comment"));
    // after a failed Send, a second Send of the whole text clears it all
    await page.click("#t-comment-send");
    await page.waitForFunction((n) => document.querySelectorAll(".comment-list .comment").length === n, c1 + 1);
    check("ux-03 send: then Send again: the whole text goes and the box is empty", (await page.inputValue("#t-comment")) === "" && callsOf("comment").slice(-1)[0].body === "OK OK");
    await page.click("#panel-close"); await page.waitForSelector("#task-panel", { state: "detached" });

    // F8: typing into the form while Save runs, with nothing pending: the panel stays, dirty against what was saved
    await openId(t1);
    await page.fill("#t-title", "Zz First title");
    mock.delay.save = 400;
    await page.click("#panel-save");
    await page.fill("#t-title", "Zz Unsent title");
    await page.waitForTimeout(700);
    delete mock.delay.save;
    const st = await page.evaluate(() => S.panel && !S.panel.busy ? { title: document.querySelector("#t-title") && document.querySelector("#t-title").value, dirty: panelDirty(),
      saveOn: !document.querySelector("#panel-save").disabled, base: S.panel.orig === formKey(formOf(S.panel.task)), taskTitle: S.panel.task.title } : null);
    check("ux-03 save: a title typed while Save runs: the panel stays open with it, Save on", !!st && st.title === "Zz Unsent title" && st.dirty && st.saveOn, st);
    check("ux-03 save: a line under Save says the changes made while saving are not saved yet", (await page.textContent("#t-save-pending").catch(() => null)) === "Changes made while saving are not saved yet"
      && (await page.getAttribute("#t-save-pending", "role").catch(() => null)) === "status");
    await page.evaluate(() => setLang("ru"));
    check("ux-03 save: the line in Russian", (await page.textContent("#t-save-pending").catch(() => null)) === "Изменения, сделанные во время сохранения, ещё не сохранены");
    await page.evaluate(() => setLang("en"));
    check("ux-03 save: the saved task is the clean baseline", !!st && st.base && st.taskTitle === "Zz First title" && mock.tasks.find((t) => t.task_id === t1).title === "Zz First title" && (await toastText(page)) === "Earlier changes saved. Save again for the latest edits.", st);
    await page.click("#panel-close");
    const q = await cfInfo(page);
    check("ux-03 save: closing then asks the unsaved question", q.title === "Leave without saving?", q);
    await no(page);
    await page.click("#panel-save"); await reading(page);
    check("ux-03 save: a second Save saves the newer title, and the task is read again", mock.tasks.find((t) => t.task_id === t1).title === "Zz Unsent title");
    // a step added to the checklist while Save runs
    await openId(t1);
    await page.fill("#t-notes", "Zz notes before the step");
    mock.delay.save = 400;
    await page.click("#panel-save");
    await page.fill("#t-step", "Zz step during save"); await page.click("#t-step-add");
    await page.waitForTimeout(700);
    delete mock.delay.save;
    const st2 = await page.evaluate(() => S.panel && !S.panel.busy ? { steps: S.panel.form.checklist.map((c) => [c.body, c.item_id]), dirty: panelDirty(), shown: !!document.querySelector("#task-panel"),
      notes: document.querySelector("#t-notes").value } : null);
    check("ux-03 save: a step added while Save runs: the panel stays with the step, not yet saved", !!st2 && st2.shown && st2.dirty && st2.steps.some((s) => s[0] === "Zz step during save" && s[1] === null)
      && st2.notes === "Zz notes before the step" && mock.tasks.find((t) => t.task_id === t1).notes === "Zz notes before the step"
      && !mock.tasks.find((t) => t.task_id === t1).checklist.some((c) => c.body === "Zz step during save"), st2);
    await page.click("#panel-save"); await reading(page);
    check("ux-03 save: Save again: the step is saved once and the task is read", mock.tasks.find((t) => t.task_id === t1).checklist.filter((c) => c.body === "Zz step during save").length === 1);
    // nothing typed while Save runs: the form goes
    await openId(t1);
    await page.fill("#t-notes", "Zz plain save");
    mock.delay.save = 200;
    await page.click("#panel-save"); await reading(page);
    delete mock.delay.save;
    check("ux-03 save: nothing typed while Save runs: the form closes", mock.tasks.find((t) => t.task_id === t1).notes === "Zz plain save");
    // Save staying open only for a pending comment says nothing about changes made while saving
    await openId(t1);
    await page.fill("#t-notes", "Zz save with a comment"); await page.fill("#t-comment", "Zz comment kept");
    await page.click("#panel-save");
    await page.waitForSelector("#t-comment-pending");
    check("ux-03 save: open for a pending comment only: no 'changes made while saving' line", !(await page.$("#t-save-pending")));
    await page.fill("#t-comment", "");
    await page.click("#panel-close"); await page.waitForSelector("#task-panel", { state: "detached" });

    // Archive's two questions: cancelling either keeps every draft (a field, a pending step, a pending comment)
    await openId(t1);
    const drafts = () => page.evaluate(() => [document.querySelector("#t-title").value, document.querySelector("#t-step").value, document.querySelector("#t-comment").value]);
    await page.fill("#t-title", "Zz archive draft title"); await page.fill("#t-step", "Zz archive draft step"); await page.fill("#t-comment", "Zz archive draft comment");
    const want = JSON.stringify(["Zz archive draft title", "Zz archive draft step", "Zz archive draft comment"]);
    const a0 = callsOf("archive").length;
    await page.click("#panel-archive"); await cfInfo(page); await no(page);
    check("ux-03 archive: Stay on the unsaved question keeps every draft", JSON.stringify(await drafts()) === want && callsOf("archive").length === a0, await drafts());
    await page.click("#panel-archive"); await cfInfo(page); await yes(page);
    const aq = await cfInfo(page);
    await no(page);
    check("ux-03 archive: Cancel on the archive question keeps every draft", aq.title === "Archive this task?" && JSON.stringify(await drafts()) === want && callsOf("archive").length === a0 && !!(await page.$("#task-panel")), await drafts());
    await page.click("#panel-close"); await cfInfo(page); await yes(page); await page.waitForSelector("#task-panel", { state: "detached" });
    check("ux-03: no script errors", errors.length === 0, errors);
    await ctx.close();
  });

  // What Save says while something typed is still not saved, and the word for it in the pinned head: on a phone and beside the list
  await run("saved, and typed on", async () => {
    const W = { en: ["Earlier changes saved. Save again for the latest edits.", "Not saved yet", "Task saved. The comment is not sent.", "Task saved. The step is not added.", "Task saved. The comment is not sent, the step is not added.", "Saved."],
      ru: ["Предыдущие изменения сохранены. Сохраните новые правки ещё раз.", "Ещё не сохранено", "Задача сохранена. Комментарий не отправлен.", "Задача сохранена. Пункт не добавлен.", "Задача сохранена. Комментарий не отправлен, пункт не добавлен.", "Сохранено."] };
    for (const [w, h, lang] of [[390, 844, "en"], [360, 740, "ru"], [768, 1024, "ru"], [1280, 800, "en"], [1024, 768, "ru"]]) {
      const { ctx, page, errors, net } = await setup(browser, { width: w, height: h }, { pass: "lead", lang }), T = W[lang], at = "typed on " + w + " " + lang + ": ";
      const t = mock.tasks.find((x) => x.title === "Count the showcase stock"), openIt = async () => { await page.evaluate((i) => openTask(i), t.task_id); await reading(page); };
      const landed = () => page.waitForFunction(() => S.panel && !S.panel.busy && !saveNow);
      // the word in the head: shown, whole, inside the head; the message: shown, whole, off the head and off the field in use
      const flag = () => page.evaluate(() => { const n = document.querySelector("#head-unsaved"), h = document.querySelector(".panel-head").getBoundingClientRect(); if (!n || !n.getClientRects().length) return ""; const r = n.getBoundingClientRect(); return n.scrollWidth <= n.clientWidth + 1 && r.top >= h.top && r.bottom <= h.bottom && r.left >= h.left && r.right <= innerWidth ? n.textContent : "cut: " + n.textContent; });
      const said = async () => { await page.waitForTimeout(250); return page.evaluate(() => { const n = document.querySelector("#toast"), r = n.getBoundingClientRect(), hit = (q) => { const x = document.querySelector(q); if (!x) return false; const b = x.getBoundingClientRect(); return r.left < b.right && b.left < r.right && r.top < b.bottom && b.top < r.bottom; };
        return n.classList.contains("show") && r.top >= 0 && r.left >= 0 && r.bottom <= innerHeight && r.right <= innerWidth && n.scrollWidth <= n.clientWidth && n.scrollHeight <= n.clientHeight && !hit(".panel-head") && !hit("#t-title") ? n.textContent : "badly: " + n.textContent; }); };
      await openIt(); await edit(page);
      await page.fill("#t-title", "Zz first version");
      check(at + "typing alone puts no word in the head", (await flag()) === "");
      net.save = [400];
      await page.click("#panel-save"); await page.fill("#t-title", "Zz second version"); await landed();
      const head = () => page.evaluate(() => ["#panel-close", ".panel-head"].map((q) => { const r = document.querySelector(q).getBoundingClientRect(); return [r.left, r.top, r.width, r.height].map(Math.round).join(); }).join(" "));
      check(at + "only the first is on file, and the message says that newer edits are not saved", t.title === "Zz first version" && (await page.inputValue("#t-title")) === "Zz second version" && (await said()) === T[0], await said());
      check(at + "the head says so too", (await flag()) === T[1], await flag());
      const h1 = await head();
      await page.evaluate(() => { document.querySelector("#task-panel").scrollTop = 1e6; }); await page.waitForTimeout(60);
      check(at + "in sight at the end of the form as well", (await flag()) === T[1], await flag());
      await page.evaluate(() => { document.querySelector("#task-panel").scrollTop = 0; });
      await page.fill("#t-title", "Zz first version");
      check(at + "typed back to what is on file: the word goes, and the head stays as it was", (await flag()) === "" && !(await page.$("#t-save-pending:not([hidden])")) && (await head()) === h1, [await flag(), await head(), h1]);
      await page.fill("#t-title", "Zz third version");
      check(at + "typed again: it is back", (await flag()) === T[1] && !!(await page.$("#t-save-pending:not([hidden])")));
      net.save = [{ ms: 200, then: "refused" }]; net.task = undefined;
      await page.click("#panel-save");
      check(at + "it stays while the next Save runs", (await page.evaluate(() => S.panel.busy)) && (await flag()) === T[1]);
      await landed();
      check(at + "and when that one fails", (await flag()) === T[1] && !!(await page.$("#panel-err:not([hidden])")));
      await page.click("#panel-save"); await reading(page);
      check(at + "saved: the plain word, and nothing in the head", t.title === "Zz third version" && (await said()) === T[5] && (await flag()) === "", await said());
      // Cancel drops the typing: a later Edit starts afresh
      await edit(page); net.save = [300];
      await page.fill("#t-notes", "Zz one"); await page.click("#panel-save"); await page.fill("#t-notes", "Zz one and two"); await landed();
      check(at + "a note typed on: the same", (await flag()) === T[1] && (await toastText(page)) === T[0]);
      await page.click("#panel-cancel"); await reading(page);
      const gone = await flag(); await edit(page); await page.fill("#t-notes", "Zz other"); await page.waitForTimeout(30);
      check(at + "after Cancel, and in the next Edit, the head says nothing", gone === "" && (await flag()) === "", [gone, await flag()]);
      // a comment, a step, both
      for (const [n, c, s] of [[2, "Zz a comment", ""], [3, "", "Zz a step"], [4, "Zz a comment", "Zz a step"]]) {
        await page.fill("#t-notes", "Zz with " + n); await page.fill("#t-comment", c); await page.fill("#t-step", s);
        await page.click("#panel-save"); await reading(page);
        const says = await said();
        check(at + "pending: " + T[n], says === T[n] && (await flag()) === "" && await page.evaluate((x) => x.every((q) => !!document.querySelector(q)), [c && "#t-comment-pending", s && "#t-step-pending"].filter(Boolean)), says);
        await page.fill("#t-comment", ""); await page.fill("#t-step", ""); await edit(page);
      }
      check(at + "no script errors", errors.length === 0, errors);
      await ctx.close(); mock.reset();
    }
    // the same after a status pressed in reading, and for a new task
    const { ctx, page, errors, net } = await setup(browser, { width: 390, height: 844 }, { pass: "lead" });
    const t = mock.tasks.find((x) => x.title === "Count the showcase stock"), landed = () => page.waitForFunction(() => S.panel && !S.panel.busy && !S.panel.setting && !saveNow);
    await page.evaluate((i) => openTask(i), t.task_id); await reading(page);
    net.save = [400]; await page.click("#t-status [data-v=waiting]"); await edit(page); await page.fill("#t-title", "Zz typed meanwhile"); await landed();
    check("typed on: a status pressed in reading lands while the form is changed: not 'Saved.'", t.status === "waiting" && (await toastText(page)) === W.en[0] && await page.isVisible("#head-unsaved"), await toastText(page));
    await page.click("#panel-save"); await reading(page); await page.click("#panel-close"); await page.waitForSelector("#task-panel", { state: "detached" });
    await page.click("#new-task"); await page.waitForSelector("#task-form"); await page.fill("#t-title", "Zz new one"); net.save = [400];
    await page.click("#panel-save"); await page.fill("#t-title", "Zz new one, longer"); await landed();
    check("typed on: a new task: the same words, and it is there once", mock.tasks.filter((x) => x.title === "Zz new one").length === 1 && (await toastText(page)) === W.en[0] && await page.isVisible("#head-unsaved"), await toastText(page));
    await page.click("#panel-save"); await reading(page, "Zz new one, longer");
    // a comment that is on its way is not "not sent"
    await edit(page); await page.fill("#t-notes", "Zz n"); await page.fill("#t-comment", "Zz on its way"); net.save = [200]; net.comment = [200];
    await page.click("#panel-save"); await page.click("#t-comment-send"); await page.waitForFunction(() => !S.panel.busy);
    check("typed on: a comment that is on its way: 'Saved.'", (await toastText(page)) === "Saved.", await toastText(page));
    await landed();
    check("typed on: no script errors", errors.length === 0, errors);
    await ctx.close(); mock.reset();
  });

  // What is said after a Save while the panel stays open: never over the panel's fields or its head (portrait iPad, and a phone)
  for (const [w, h] of [[768, 1024], [744, 1133], [390, 844]]) {
    await run("ux-03 toast " + w, async () => {
      const { ctx, page, errors } = await setup(browser, { width: w, height: h }, { pass: "lead" });
      const t1 = mock.tasks.find((t) => t.title === "Count the showcase stock").task_id;
      await page.evaluate((i) => openTask(i), t1); await reading(page); await edit(page);
      await page.click("#t-status [data-v=waiting]");
      await page.fill("#t-comment", "Zz not sent");
      await page.click("#panel-save");
      await page.waitForSelector("#t-comment-pending");
      await page.waitForTimeout(300);
      const r = await page.evaluate(() => {
        const box = (n) => { const b = n.getBoundingClientRect(); return { l: b.left, t: b.top, r: b.right, b: b.bottom }; };
        const hit = (a, b) => a.l < b.r && b.l < a.r && a.t < b.b && b.t < a.b;
        const t = document.querySelector("#toast"), tb = box(t);
        const fields = [...document.querySelectorAll("#task-panel input, #task-panel textarea, #task-panel select, #task-panel button, #t-comment-pending, #t-step-pending")]
          .filter((n) => n.getClientRects().length && n.id !== "panel-close");
        const vh = window.innerHeight;
        return { shown: t.classList.contains("show") && getComputedStyle(t).opacity === "1" && t.textContent === "Task saved. The comment is not sent.", head: hit(tb, box(document.querySelector(".panel-head"))),
          inView: tb.t >= 0 && tb.b <= vh && tb.l >= 0 && tb.r <= window.innerWidth,
          comment: hit(tb, box(document.querySelector("#t-comment"))) || hit(tb, box(document.querySelector("#t-comment-pending"))),
          // a field under the toast that is in sight there (not scrolled under the panel's heading)
          over: fields.filter((n) => { const b = box(n); if (!(b.b > 0 && b.t < vh && hit(tb, b))) return false;
            const x = (Math.max(b.l, tb.l) + Math.min(b.r, tb.r)) / 2, y = (Math.max(b.t, tb.t) + Math.min(b.b, tb.b)) / 2, top = document.elementFromPoint(x, y);
            return !!top && (n === top || n.contains(top)); }).map((n) => n.id || n.className || n.tagName),
          commentInView: box(document.querySelector("#t-comment")).b <= vh, toast: tb };
      });
      check("ux-03 toast " + w + ": what is saved and what is not is shown, in view, clear of the head", r.shown && r.inView && !r.head, r);
      check("ux-03 toast " + w + ": it does not cover the comment box or its 'not sent yet' line", !r.comment, r);
      check("ux-03 toast " + w + ": it covers none of the panel's fields or buttons", r.over.length === 0, r);
      const cl = await page.evaluate(() => { const a = document.querySelector("#toast").getBoundingClientRect(), b = document.querySelector("#panel-close").getBoundingClientRect();
        return a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom ? [a.left, a.right, b.left, b.right] : null; });
      check("ux-03 toast " + w + ": it does not cover the close button", !cl, cl);
      // scrolled the other way: still over none of them
      await page.evaluate(() => { document.querySelector("#task-panel").scrollTop = 0; });
      await page.waitForTimeout(50);
      const r2 = await page.evaluate(() => {
        const box = (n) => n.getBoundingClientRect();
        const tb = box(document.querySelector("#toast")), vh = window.innerHeight;
        return [...document.querySelectorAll("#task-panel input, #task-panel textarea, #task-panel select, #task-panel button")].filter((n) => n.getClientRects().length && n.id !== "panel-close")
          .filter((n) => { const b = box(n); if (!(b.bottom > 0 && b.top < vh && tb.left < b.right && b.left < tb.right && tb.top < b.bottom && b.top < tb.bottom)) return false;
            const top = document.elementFromPoint((Math.max(b.left, tb.left) + Math.min(b.right, tb.right)) / 2, (Math.max(b.top, tb.top) + Math.min(b.bottom, tb.bottom)) / 2);
            return !!top && (n === top || n.contains(top)); }).map((n) => n.id || n.tagName);
      });
      check("ux-03 toast " + w + ": with the panel scrolled to the top, still over none of them", r2.length === 0, r2);
      // with no panel open the toast is where the kit puts it: centred at the bottom
      await page.click("#panel-close"); await cfInfo(page); await yes(page); await page.waitForSelector("#task-panel", { state: "detached" });
      await page.evaluate(() => toast("Zz plain"));
      const c = await page.evaluate(() => { const b = document.querySelector("#toast").getBoundingClientRect(); return [Math.abs((b.left + b.right) / 2 - window.innerWidth / 2) < 2, Math.abs(window.innerHeight - b.bottom - 24) < 2]; });
      check("ux-03 toast " + w + ": with no panel, the kit's place: centred at the bottom", c[0] && c[1], c);
      check("ux-03 toast " + w + ": no script errors", errors.length === 0, errors);
      await ctx.close();
    });
  }
  // A long error in Russian on a phone with the panel open: at the foot, whole, over neither the heading nor the Title field;
  // the text is there for a reader and in the title. The panel scrolls a field into view below the heading.
  await run("ux-03 toast long error 390", async () => {
    const { ctx, page, errors } = await setup(browser, { width: 390, height: 844 }, { pass: "lead", lang: "ru" });
    const t1 = mock.tasks.find((t) => t.title === "Count the showcase stock").task_id;
    await page.evaluate((i) => openTask(i), t1); await reading(page); await edit(page);
    const long = "Не удалось сохранить задачу: сервер не ответил вовремя. Проверьте соединение с интернетом и попробуйте ещё раз через минуту.";
    await page.evaluate((m) => toast(m), long);
    await page.waitForTimeout(250);
    const r = await page.evaluate(() => {
      const box = (n) => n.getBoundingClientRect(), t = document.querySelector("#toast"), tb = box(t), hb = box(document.querySelector("#task-panel .panel-head"));
      const ti = box(document.querySelector("#t-title")), cb = box(document.querySelector("#panel-close"));
      const hit = (a, b) => a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;
      return { text: t.textContent, title: t.getAttribute("title"), h: tb.height, headBottom: hb.bottom, bottom: tb.bottom, overTitle: hit(tb, ti), overClose: hit(tb, cb), top: tb.top, whole: t.scrollWidth <= t.clientWidth && t.scrollHeight <= t.clientHeight };
    });
    check("ux-03 toast long error 390: the whole text is kept (text and title)", r.text === long && r.title === long, r);
    check("ux-03 toast long error 390: under the heading, whole, in view", r.top >= r.headBottom && r.whole && r.bottom <= 844 && r.h <= 120, r);
    check("ux-03 toast long error 390: over neither the Title field nor the close button", !r.overTitle && !r.overClose, r);
    const sp = await page.evaluate(() => [parseFloat(getComputedStyle(document.querySelector("#task-panel")).scrollPaddingTop) || 0, document.querySelector("#task-panel .panel-head").getBoundingClientRect().height]);
    check("ux-03 panel 390: scroll-padding-top keeps a focused field clear of the sticky heading", sp[0] >= sp[1] - 1, sp);
    // the same as an error: it stays until it is closed, whole, and still covers neither
    await page.evaluate((m) => { document.querySelector("#toast").classList.remove("show"); toastStay(m); }, long);
    await page.waitForTimeout(3300);
    const e = await page.evaluate(() => {
      const box = (n) => n.getBoundingClientRect(), t = document.querySelector("#toast-stay"), tb = box(t), hit = (b) => tb.left < b.right && b.left < tb.right && tb.top < b.bottom && b.top < tb.bottom;
      const p = t.querySelector("p"), x = box(t.querySelector("button"));
      return { text: p.textContent, whole: p.scrollWidth <= p.clientWidth && p.scrollHeight <= p.clientHeight + 1 && t.scrollHeight <= t.clientHeight + 1, inView: tb.left >= 0 && tb.right <= innerWidth && tb.bottom <= innerHeight, x: [x.width, x.height],
        over: hit(box(document.querySelector("#t-title"))) || hit(box(document.querySelector("#panel-close"))) };
    });
    check("ux-03 error 390: after 3 s it is still there, the whole text to be read, with a × of 44 px", e.text === long && e.whole && e.inView && e.x[0] >= 44 && e.x[1] >= 44, e);
    check("ux-03 error 390: over neither the Title field nor the close button", !e.over, e);
    await page.click("#toast-stay button");
    check("ux-03 error 390: × closes it", !(await page.$("#toast-stay")));
    check("ux-03 toast long error 390: no script errors", errors.length === 0, errors);
    await ctx.close();
  });

  await run("typing and the lock", async () => {
    const { ctx, page, errors } = await setup(browser, { width: 1024, height: 768 }, { pass: "lead" });
    const t0 = mock.tasks[0].task_id;
    const tap = (sel) => page.evaluate((s) => document.querySelector(s).click(), sel);
    await page.evaluate((i) => openTask(i), t0); await page.waitForSelector("#t-comment");
    await page.fill("#t-comment", "Zz private note"); await page.fill("#t-step", "Zz private step");
    mock.delay.comment = 500;
    await page.click("#t-comment-send");
    await tap("header.kit-head [data-part=lock]"); await cfInfo(page); await yes(page);
    await handedOver(page);
    await page.waitForTimeout(600);
    delete mock.delay.comment;
    check("lock: the panel and the typing are gone, a late answer shows nothing", !(await page.$("#task-panel")) && (await page.evaluate(() => S.panel === null && !document.body.textContent.includes("Zz private"))));
    check("lock: nothing typed is in browser storage", await page.evaluate(() => { const all = []; for (const s of [localStorage, sessionStorage]) for (let i = 0; i < s.length; i++) all.push(s.getItem(s.key(i))); return !all.some((v) => /Zz private/.test(v || "")); }));
    await login(page, "rep");
    await page.waitForFunction(() => typeof S !== "undefined" && !S.locked && S.doc);
    await page.evaluate((i) => openTask(i), t0); await page.waitForSelector("#t-comment");
    check("lock: another person sees an empty comment box and step field", (await page.inputValue("#t-comment")) === "" && (await page.inputValue("#t-step")) === "" && !(await page.$("#t-comment-pending, #t-step-pending")));
    check("lock: no script errors", errors.length === 0, errors);
    await ctx.close();
  });

  // A new task puts the caret into the title by itself, and only when no other box has been chosen by then.
  await run("a new task's first box", async () => {
    const { ctx, page, errors } = await setup(browser, { width: 1280, height: 860 }, { pass: "rep" });
    const on = () => page.evaluate(() => document.activeElement.id);
    await page.click("#new-task"); await page.waitForSelector("#task-form"); await page.waitForTimeout(80);
    check("first box: the caret is in the title", (await on()) === "t-title", await on());
    await page.click("#panel-close"); await page.waitForSelector("#task-panel", { state: "detached" }); await page.waitForTimeout(80);
    await page.evaluate(() => { document.querySelector("#new-task").click(); return new Promise((done) => { const look = () => { const n = document.querySelector("#t-step"); if (!n) return void setTimeout(look, 0); n.focus(); done(); }; look(); }); });
    await page.waitForTimeout(80);
    check("first box: another one chosen at once keeps the caret", (await on()) === "t-step", await on());
    await page.keyboard.type("Zz a step");
    check("first box: what is typed goes where the caret was put", (await page.inputValue("#t-step")) === "Zz a step" && (await page.inputValue("#t-title")) === "", [await page.inputValue("#t-step"), await page.inputValue("#t-title")]);
    check("first box: no script errors", errors.length === 0, errors);
    await ctx.close();
  });
};

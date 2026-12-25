// The Task tracker's checks: an answer that is late, that never came, and what somebody else did meanwhile, for every request that
// changes something (the table in README.md, "Late, lost, changed meanwhile"). (node qa/test.js late)
const { mock, yes, no, cfInfo, check, setup, callsOf, toastText, go, login, loaded, other, taskOf, stayed, undoText, reading, edit, readTitle, openTitle, clash, answer } = require("./lib");

const RING = "Call back about the ring size", WINDOW = "Polish the window display", GIFTS = "Plan the gifting campaign", SALARY = "Owner salary review";
const GONE = "You can no longer see this task.";
const wide = { width: 1280, height: 800 };
const sent = () => callsOf("save").map((c) => c.task);
const quiet = (page, ms = 250) => page.waitForTimeout(ms);
// nothing on its way any more, for the open task and for the page
const still = (page) => page.waitForFunction(() => !saveNow && (!S.panel || (!S.panel.busy && !S.panel.running)));
const closed = (page) => page.waitForSelector("#task-panel", { state: "detached" });
const val = (page, sel) => page.inputValue(sel, { timeout: 1000 }).catch(() => null);
const text = (page, sel) => page.$eval(sel, (n) => n.textContent.replace(/\s+/g, " ").trim()).catch(() => null);
const steps = (page) => page.$$eval(".steps .step-l", (n) => n.map((x) => x.textContent + (x.querySelector("input").checked ? " +" : "")));
const bodies = (t) => t.checklist.map((c) => c.body + (c.done ? " +" : "")).join();
const facts = (page) => page.$$eval("#t-facts .fact dd", (n) => n.map((x) => x.textContent));
const visible = (page) => page.evaluate(() => document.body.innerText + " " + [...document.querySelectorAll("input, textarea, [aria-label], [title]")].map((n) => [n.value, n.getAttribute("aria-label"), n.title].join(" ")).join(" "));
const addStep = async (page, s) => { await page.fill("#t-step", s); await page.click("#t-step-add"); };
const refresh = async (page) => { await page.click("#refresh"); await page.waitForFunction(() => !S.loading); await quiet(page, 200); };
const theirs = (t, more) => t.checklist.concat({ item_id: null, body: more });
// A word put together in the box in use, as a phone's or a Russian keyboard does it: each state of it, and then it is finished.
const compose = async (page, cdp, states, ms = 60) => { for (const s of states) { await cdp.send("Input.imeSetComposition", { text: s, selectionStart: s.length, selectionEnd: s.length }); await page.waitForTimeout(ms); } };
const finish = async (page, cdp, word) => { await cdp.send("Input.insertText", { text: word }); await quiet(page, 200); };

module.exports = async (run, browser) => {
  // Save is pressed while another answer of the same task is on its way
  await run("a save behind another answer", async () => {
    let { ctx, page, errors, net } = await setup(browser, wide, { pass: "rep" }), t = taskOf(RING);
    const tessa = () => other("demo", "save", { task: { task_id: t.task_id, due_on: "2031-12-26", helper: "Zz Lena Lead", notes: "Zz their note", status: "waiting", checklist: theirs(t, "Zz theirs") } });
    const stands = () => t.due_on === "2031-12-26" && t.helper === "Zz Lena Lead" && t.notes === "Zz their note" && t.status === "waiting" && t.checklist.some((c) => c.body === "Zz theirs");
    // a tick
    await openTitle(page, RING); tessa(); net.tick = [400];
    await page.fill("#t-title", "Zz my title"); await page.click(".step:has-text('Call') input"); await page.click("#panel-save"); await still(page);
    check("behind a tick: only my title is sent", JSON.stringify(sent()) === JSON.stringify([{ task_id: t.task_id, title: "Zz my title" }]), sent());
    check("behind a tick: everything somebody else changed stands, and my tick", stands() && t.title === "Zz my title" && t.checklist[1].done, t);
    check("behind a tick: 'Saved.', and the task is read with both our values", (await toastText(page)) === "Saved." && !!(await page.$("#task-read")) && (await text(page, "#task-name")) === "Zz my title" && (await facts(page))[1] === "26 Dec 2031" && (await steps(page)).join() === "Find the size +,Call +,Zz theirs", [await facts(page), await steps(page)]);
    await ctx.close();
    // a comment
    ({ ctx, page, net } = await setup(browser, wide, { pass: "rep" })); t = taskOf(RING);
    await openTitle(page, RING); tessa(); net.comment = [400];
    await page.fill("#t-title", "Zz my title"); await page.fill("#t-comment", "Zz hello"); await page.click("#t-comment-send"); await page.click("#panel-save"); await still(page);
    check("behind a comment: only my title is sent, everything of theirs stands", JSON.stringify(sent()) === JSON.stringify([{ task_id: t.task_id, title: "Zz my title" }]) && stands(), sent());
    check("behind a comment: no line that something is not saved yet", !(await page.$("#t-save-pending")) && !!(await page.$("#task-read")));
    await ctx.close();
    // one person alone: "Mark done" in the list, then Save in the form
    ({ ctx, page, net } = await setup(browser, wide, { pass: "rep" })); t = taskOf(RING);
    await openTitle(page, RING); net.save = [400];
    await page.fill("#t-notes", "Zz my note"); await page.click(".task:has-text('ring size') .quick"); await page.click("#panel-save"); await still(page);
    check("behind 'Mark done': it stays done, and the note is saved", t.status === "done" && t.notes === "Zz my note" && JSON.stringify(Object.keys(sent()[1])) === '["task_id","notes"]', sent());
    await ctx.close();
    // a status pressed in reading, then Edit and Save
    ({ ctx, page, net } = await setup(browser, wide, { pass: "rep" })); t = taskOf(RING);
    await readTitle(page, RING); net.save = [400];
    await page.click("#t-status [data-v=in_progress]"); await edit(page); await page.fill("#t-notes", "Zz my note"); await page.click("#panel-save"); await still(page);
    check("behind a status: it stands, and the note is saved", t.status === "in_progress" && t.notes === "Zz my note" && Object.keys(sent()[1]).join() === "task_id,notes", sent());
    // both have changed the same field, and the answer of a tick brings theirs before my Save goes: asked about all the same
    await edit(page); net.tick = [300];
    other("demo", "save", { task: { task_id: t.task_id, due_on: "2031-12-26" } });
    await page.fill("#t-due", "2031-12-28"); await page.click(".step:has-text('Call') input"); await page.click("#panel-save");
    const q = await clash(page);
    check("behind a tick: a field both have changed is asked about", JSON.stringify(q.rows) === JSON.stringify([["Due", "26 Dec 2031", "28 Dec 2031"]]), q.rows);
    await answer(page, "Keep mine"); await still(page);
    check("behind a tick: 'Keep mine' keeps mine", t.due_on === "2031-12-28");
    // typed while Save runs into a field that somebody else has changed since: asked about at the next Save, not written over
    await edit(page); net.save = [500];
    other("demo", "save", { task: { task_id: t.task_id, notes: "Zz their newer note" } });
    await page.fill("#t-title", "Zz ring"); await page.click("#panel-save"); await quiet(page, 150);
    await page.fill("#t-notes", "Zz my note, longer"); await still(page);
    check("typed while it saves: the form stays with it, and says that it is not saved", (await val(page, "#t-notes")) === "Zz my note, longer" && !!(await page.$("#t-save-pending")) && t.title === "Zz ring" && t.notes === "Zz their newer note");
    await page.click("#panel-save");
    const q2 = await clash(page).catch(() => ({ rows: null }));
    check("typed while it saves: what somebody else wrote there meanwhile is asked about", JSON.stringify(q2.rows) === JSON.stringify([["Notes", "Zz their newer note", "Zz my note, longer"]]), q2.rows);
    if (q2.rows) { await answer(page, "Take theirs"); await still(page); }
    check("typed while it saves: 'Take theirs' leaves theirs", t.notes === "Zz their newer note");
    // a new step that is ticked while it is being added
    await edit(page); net.save = [400];
    await addStep(page, "Zz ticked at once"); await page.click("#panel-save"); await quiet(page, 80);
    await page.click(".step:has-text('Zz ticked at once') input"); await still(page); await quiet(page); await still(page);
    check("a new step ticked while it is being saved: the tick is kept, here and on file", bodies(t).endsWith("Zz ticked at once +") && (await steps(page)).pop() === "Zz ticked at once +", [bodies(t), await steps(page)]);
    check("behind another answer: no script errors", errors.length === 0, errors);
    await ctx.close();
  });

  // An answer lands while a word is being put together, or while a list of choices is open
  await run("typing while an answer waits", async () => {
    let { ctx, page, errors, net } = await setup(browser, wide, { pass: "rep" }), t = taskOf(RING), c = await ctx.newCDPSession(page);
    await openTitle(page, RING); net.tick = [400];
    await page.click(".step:has-text('Call') input"); await page.fill("#t-title", ""); await page.focus("#t-title");
    await compose(page, c, ["З", "За", "Зам"]); await quiet(page, 500); await compose(page, c, ["Заме", "Замет"]);
    check("a word in the title, a tick is answered: the word goes on in its box", (await val(page, "#t-title")) === "Замет");
    await finish(page, c, "Заметка");
    check("a word in the title, a tick is answered: it is there whole, in the box and in the state", (await val(page, "#t-title")) === "Заметка" && (await page.evaluate(() => S.panel.form.title)) === "Заметка", await val(page, "#t-title"));
    check("a word in the title: the tick is there too, and Save is on", (await steps(page))[1] === "Call +" && !(await page.isDisabled("#panel-save")));
    // the notes: their text arrives with the answer while the first letters of mine stand in the box
    other("demo", "save", { task: { task_id: t.task_id, notes: "Zz their note" } });
    net.tick = [300]; await page.click(".step:has-text('Find the size') input"); await page.focus("#t-notes");
    await compose(page, c, ["М", "Мо"]); await quiet(page, 400); await finish(page, c, "Моё");
    check("a word in the notes: it stays, whatever has come in", (await val(page, "#t-notes")) === "Моё");
    await page.click("#panel-save");
    const q = await clash(page).catch(() => ({ rows: null }));
    check("a word in the notes: theirs is asked about, not written over", JSON.stringify(q.rows) === JSON.stringify([["Notes", "Zz their note", "Моё"]]), q.rows);
    if (q.rows) { await answer(page, "Keep mine"); await still(page); }
    check("a word in the notes: then mine is saved", t.notes === "Моё" && t.title === "Заметка", [t.notes, t.title]);
    // a word begun in the form while Save runs
    await edit(page); net.save = [400];
    await page.fill("#t-title", "Zz t"); await page.click("#panel-save"); await page.focus("#t-notes"); await page.keyboard.press("Control+End");
    await compose(page, c, [" д", " да", " дал", " даль", " дальш", " дальше"], 100); await finish(page, c, " дальше"); await still(page);
    check("a word begun while Save runs: the form stays open with it", (await val(page, "#t-notes")) === "Моё дальше" && t.title === "Zz t", await val(page, "#t-notes"));
    await page.click("#panel-save"); await still(page);
    check("a word begun while Save runs: the next Save takes it", t.notes === "Моё дальше", t.notes);
    // a client being looked for while a tick is answered
    await edit(page); net.tick = [300]; net.client_search = [200]; await page.click(".step:has-text('Call') input"); await page.fill("#t-client-q", "Vale"); await still(page); await quiet(page, 700);
    check("a client being looked for while a tick is answered: the words stay, and who was found is shown", (await val(page, "#t-client-q")) === "Vale" && (await text(page, "#t-found")) === "Zz Clara ValeZZC-0003", [await val(page, "#t-client-q"), await text(page, "#t-found")]);
    net.tick = [500]; net.client_search = [600]; await page.click(".step:has-text('Call') input"); await page.fill("#t-client-q", "Boris"); await still(page); await quiet(page, 700);
    check("a client being looked for: the answer comes after the redraw: shown all the same", (await text(page, "#t-found")) === "Zz Boris StoneZZC-0002", await text(page, "#t-found"));
    await page.click("#t-found .found-pick"); check("a client picked: the search is empty again", (await val(page, "#t-client-q")) === "" && !(await text(page, "#t-found")));
    await page.click("#panel-cancel");
    // the comment on its way, and the next words
    net.comment = [400]; await page.fill("#t-comment", "Zz one"); await page.click("#t-comment-send"); await page.focus("#t-comment"); await page.keyboard.press("End");
    await compose(page, c, [" д", " дв", " два"], 60); await quiet(page, 400); await compose(page, c, [" два с", " два сл"]); await finish(page, c, " два слова"); await still(page);
    check("the next words of a comment while one is sent: they stay, and the sent ones do not come back", (await val(page, "#t-comment")).trim() === "два слова", await val(page, "#t-comment"));
    // a way out while a word stands open and an answer waits for it: it is not held up
    await page.fill("#t-comment", ""); net.tick = [200]; await edit(page); await page.click(".step:has-text('Call') input"); await page.focus("#t-comment"); await compose(page, c, ["З"]); await quiet(page, 400);
    await page.evaluate(() => { const n = document.querySelector("#t-comment"); n.value = ""; n.dispatchEvent(new Event("input", { bubbles: true })); location.hash = "#/team"; });
    await page.waitForFunction(() => location.hash === "#/team" && !document.querySelector("#task-panel"), null, { timeout: 3000 }).catch(() => {});
    check("a way out while a word stands open: it goes on", !(await page.$("#task-panel")) && (await page.evaluate(() => location.hash)) === "#/team");
    check("a word: no script errors", errors.length === 0, errors);
    await ctx.close();
    // a list of choices is open
    ({ ctx, page, errors, net } = await setup(browser, wide, { pass: "rep" })); t = taskOf(RING);
    await openTitle(page, RING); net.tick = [500];
    await page.click(".step:has-text('Call') input"); await page.evaluate(() => { document.querySelector("#t-scope").scrollIntoView({ block: "center" }); });
    const box = await page.locator("#t-scope").boundingBox(); await page.mouse.move(box.x + 20, box.y + 20); await page.mouse.down(); await page.mouse.up(); await quiet(page, 700);
    await page.evaluate(() => { const s = document.querySelector("#t-scope"); s.value = "1"; for (const ev of ["input", "change"]) s.dispatchEvent(new Event(ev, { bubbles: true })); }); await quiet(page);
    check("a list open while a tick is answered: the choice stands", (await val(page, "#t-scope")) === "1" && (await page.evaluate(() => S.panel.form.scope_id)) === 1 && !(await page.isDisabled("#panel-save")), await val(page, "#t-scope"));
    await page.click("#panel-save"); await still(page);
    check("a list open while a tick is answered: and it is saved", t.scope_id === 1 && t.checklist[1].done);
    // a space typed at the end of a word while an answer lands
    await edit(page); net.tick = [250]; await page.click(".step:has-text('Find the size') input"); await page.focus("#t-title"); await page.keyboard.press("End"); await page.keyboard.type(" "); await still(page); await page.keyboard.type("now");
    check("a space typed at the end while an answer lands stays", (await val(page, "#t-title")) === RING + " now", await val(page, "#t-title"));
    check("a list: no script errors", errors.length === 0, errors);
    await ctx.close();
  });

  await run("a comment with a line break at its end", async () => {
    const { ctx, page, errors, net } = await setup(browser, wide, { pass: "rep" }), t = taskOf(RING);
    const shown = (b) => page.$$eval(".comment-list .comment p", (n, b) => n.filter((x) => x.textContent.trim() === b).length, b);
    await readTitle(page, RING);
    net.comment = ["lost"]; await page.fill("#t-comment", "Zz heard once\n"); await page.click("#t-comment-send"); await still(page);
    check("line break: stored without an answer: it is found, the box is empty", (await shown("Zz heard once")) === 1 && (await val(page, "#t-comment")) === "" && !(await page.$("#t-comment-err")), [await shown("Zz heard once"), await val(page, "#t-comment")]);
    await page.fill("#t-comment", "");
    net.comment = ["lost"]; net.task = ["abort"]; await page.fill("#t-comment", "\nZz heard twice?\n\n"); await page.click("#t-comment-send"); await page.waitForSelector("#t-comment-err");
    await page.click("#t-comment-send"); await still(page);
    check("line break: Send again finds it, once", (await shown("Zz heard twice?")) === 1 && callsOf("comment").length === 2, [await shown("Zz heard twice?"), callsOf("comment").length]);
    // found by a Refresh instead: the box is empty and nothing is in doubt any more
    net.comment = ["lost"]; net.task = ["abort"]; await page.fill("#t-comment", "Zz found by Refresh"); await page.click("#t-comment-send"); await page.waitForSelector("#t-comment-err"); await still(page); await refresh(page);
    check("a lost comment, Refresh: it is in the list, not in the box, and no reason stands there", (await shown("Zz found by Refresh")) === 1 && (await val(page, "#t-comment")) === "" && !(await page.$("#t-comment-err")), [await val(page, "#t-comment"), await text(page, "#t-comment-err")]);
    check("line break: no script errors", errors.length === 0 && t.title === RING, errors);
    await ctx.close();
  });

  await run("a lost save, then the lists are read again", async () => {
    let { ctx, page, errors, net } = await setup(browser, wide, { pass: "rep" }), t = taskOf(RING);
    // in the form, then Refresh
    await openTitle(page, RING); net.save = ["lost"]; net.task = [undefined, "abort"];
    await addStep(page, "Zz new step"); await page.fill("#t-notes", "Zz new note"); await page.click("#panel-save"); await page.waitForSelector("#panel-err:not([hidden])"); await still(page);
    await refresh(page);
    check("lost, Refresh: the step stands there once", (await steps(page)).join() === "Find the size +,Call,Zz new step", await steps(page));
    check("lost, Refresh: it is on file, so the reason goes, it says 'Saved.', and there is nothing left to save", (await page.isDisabled("#panel-save")) && !(await page.$("#panel-err:not([hidden])")) && (await toastText(page)) === "Saved.", await text(page, "#panel-err"));
    await page.fill("#t-notes", "Zz newer note"); await page.click("#panel-save"); await still(page);
    check("lost, Refresh, Save: one step on file", bodies(t) === "Find the size +,Call,Zz new step" && t.notes === "Zz newer note", bodies(t));
    // in reading, then coming back to the page
    net.save = ["lost"]; net.task = [undefined, "abort"];
    await addStep(page, "Zz read step"); await page.waitForSelector("#panel-err"); await still(page);
    await page.evaluate(() => document.dispatchEvent(new Event("visibilitychange"))); await page.waitForFunction(() => !S.loading); await quiet(page);
    check("lost in reading, back on the page: once, no reason and no 'Not added yet'", (await steps(page)).slice(3).join() === "Zz read step" && !(await page.$("#panel-err")) && !(await page.$(".step-waits")), await steps(page));
    await addStep(page, "Zz one more"); await still(page);
    check("lost in reading: the next step adds only itself", bodies(t) === "Find the size +,Call,Zz new step,Zz read step,Zz one more", bodies(t));
    // it never got there: Refresh takes nothing away
    net.save = ["abort"]; await edit(page); await addStep(page, "Zz not there"); await page.fill("#t-notes", "Zz not there"); await page.click("#panel-save"); await page.waitForSelector("#panel-err:not([hidden])"); await still(page); await refresh(page);
    check("never got there, Refresh: all typed is there, Save is on", (await steps(page)).pop() === "Zz not there" && (await val(page, "#t-notes")) === "Zz not there" && !(await page.isDisabled("#panel-save")));
    await page.click("#panel-save"); await still(page);
    check("never got there, Refresh, Save: once", t.checklist.filter((c) => c.body === "Zz not there").length === 1 && t.notes === "Zz not there");
    // a tick, answered by the time the save is lost: the same step ticked afterwards is not lost with the merge
    await edit(page); net.save = ["lost"]; net.task = [undefined, "abort"];
    await addStep(page, "Zz ticked later"); await page.click("#panel-save"); await page.waitForSelector("#panel-err:not([hidden])"); await still(page);
    await page.click(".step:has-text('Zz ticked later') input"); await refresh(page); await still(page); await quiet(page);
    check("lost, ticked, Refresh: one step, ticked, here and on file", (await steps(page)).filter((s) => s.startsWith("Zz ticked later")).join() === "Zz ticked later +" && t.checklist.filter((c) => c.body === "Zz ticked later" && c.done).length === 1, [await steps(page), bodies(t)]);
    check("lost, Refresh: no script errors", errors.length === 0, errors);
    await ctx.close();
  });

  await run("put back after a lost save", async () => {
    const { ctx, page, errors, net } = await setup(browser, wide, { pass: "rep" }), t = taskOf(RING), was = t.due_on;
    await openTitle(page, RING); net.save = ["lost"]; net.task = [undefined, "abort"];
    await page.fill("#t-due", "2031-12-28"); await page.fill("#t-client-q", "Vale"); await page.click("#t-found .found-pick"); await page.click("#panel-save"); await page.waitForSelector("#panel-err:not([hidden])"); await still(page);
    check("put back: the first Save is on file, nobody knows", t.due_on === "2031-12-28" && t.clients.length === 2);
    await page.fill("#t-due", was); await page.click(".chip:has-text('Vale') .chip-x"); await page.fill("#t-notes", "Zz note"); await page.click("#panel-save"); await still(page);
    check("put back: the date and the clients are as the form says, with the note", t.due_on === was && t.clients.join() === "ZZC-0001" && t.notes === "Zz note", [t.due_on, t.clients, t.notes]);
    check("put back: 'Saved.', and that is what is read", (await toastText(page)) === "Saved." && t.due_on === await page.evaluate(() => S.panel.task.due_on));
    // put back, and nothing else to save: the file may still hold what was sent, so Save is on
    await edit(page); net.save = ["lost"]; net.task = [undefined, "abort"];
    await page.fill("#t-due", "2031-12-27"); await page.click("#panel-save"); await page.waitForSelector("#panel-err:not([hidden])"); await still(page);
    await page.fill("#t-due", was); check("put back, nothing else typed: Save stays on", !(await page.isDisabled("#panel-save")));
    if (!(await page.isDisabled("#panel-save"))) { await page.click("#panel-save"); await still(page); }
    check("put back, nothing else typed: Save puts it back on file too", t.due_on === was, t.due_on);
    // the same with a Refresh in between, and a colleague's change of something else
    await edit(page); net.save = ["lost"]; net.task = [undefined, "abort"];
    await page.fill("#t-due", "2031-12-29"); await page.click("#panel-save"); await page.waitForSelector("#panel-err:not([hidden])"); await still(page);
    await page.fill("#t-due", was); other("demo", "save", { task: { task_id: t.task_id, helper: "Zz Lena Lead" } }); await refresh(page);
    check("put back, Refresh: the form keeps what I put back", (await val(page, "#t-due")) === was && !(await page.isDisabled("#panel-save")), await val(page, "#t-due"));
    await page.click("#panel-save"); await still(page);
    check("put back, Refresh, Save: as the form says, without a question; theirs stands", t.due_on === was && t.helper === "Zz Lena Lead" && !(await page.$("#clash")), t.due_on);
    check("put back: no script errors", errors.length === 0, errors);
    await ctx.close();
  });

  await run("while the question is open", async () => {
    const { ctx, page, errors, net } = await setup(browser, wide, { pass: "rep" }), t = taskOf(RING), id = t.task_id;
    await openTitle(page, RING);
    other("demo", "save", { task: { task_id: id, due_on: "2031-12-26" } });
    await page.fill("#t-due", "2031-12-28"); await addStep(page, "Zz mine"); await page.click("#panel-save"); await clash(page);
    other("demo", "save", { task: { task_id: id, notes: "Zz their note", checklist: theirs(t, "Zz theirs") } }); other("demo", "tick", { item_id: t.checklist[1].item_id, done: true });
    await answer(page, "Keep mine"); await still(page);
    check("question: a step and a tick made while it stood open stay", bodies(t) === "Find the size +,Call +,Zz theirs,Zz mine" && t.due_on === "2031-12-28" && t.notes === "Zz their note", bodies(t));
    check("question: the task is read with all of it", (await steps(page)).join() === "Find the size +,Call +,Zz theirs,Zz mine" && (await text(page, "#t-notes-read p")) === "Zz their note", await steps(page));
    // the same field once more, while it stood open: asked once more, with the new value
    await edit(page); other("demo", "save", { task: { task_id: id, due_on: "2031-11-01", priority: "normal" } });
    await page.fill("#t-due", "2031-11-20"); await page.fill("#t-helper", "Zz Nina New"); await page.click("#panel-save"); await clash(page);
    other("lead", "save", { task: { task_id: id, due_on: "2031-11-05", helper: "Zz Lena Lead" } });
    await answer(page, "Keep mine");
    const q = await clash(page).catch(() => ({ rows: null, says: "" }));
    check("question: the field changed again: asked again with the newest value; and one that is new to it", JSON.stringify(q.rows) === JSON.stringify([["With", "Zz Lena Lead", "Zz Nina New"], ["Due", "5 Nov 2031", "20 Nov 2031"]]) && q.says.includes("Zz Lena Lead"), q);
    if (q.rows) { await answer(page, "Take theirs"); await still(page); }
    check("question: 'Take theirs' leaves the newest", t.due_on === "2031-11-05" && t.helper === "Zz Lena Lead", [t.due_on, t.helper]);
    // Back: the form with what I typed, and with what has come in
    await edit(page); other("demo", "save", { task: { task_id: id, notes: "Zz notes of theirs", title: "Zz ring" } });
    await page.fill("#t-notes", "Zz notes of mine"); await page.click("#panel-save"); await clash(page); await answer(page, "Back"); await still(page);
    check("question: Back: mine stands in the form, the rest is as on file, nothing was sent", (await val(page, "#t-notes")) === "Zz notes of mine" && (await val(page, "#t-title")) === "Zz ring" && t.notes === "Zz notes of theirs" && !(await page.isDisabled("#panel-save")));
    // the line goes before it is read again: said, nothing is sent
    const n = sent().length; await page.click("#panel-save"); await clash(page); net.task = ["abort"]; await answer(page, "Keep mine"); await page.waitForSelector("#panel-err:not([hidden])"); await still(page);
    check("question: no line after the answer: said, nothing sent, the typing stays", sent().length === n && (await text(page, "#panel-err")).startsWith("No connection.") && (await val(page, "#t-notes")) === "Zz notes of mine");
    await page.click("#panel-save"); await clash(page); await answer(page, "Keep mine"); await still(page);
    check("question: pressed again: mine is saved", t.notes === "Zz notes of mine");
    check("question: no script errors", errors.length === 0, errors);
    await ctx.close();
  });

  await run("a new task that has moved before the second press", async () => {
    let { ctx, page, errors, net } = await setup(browser, wide, { pass: "rep" });
    const all = (title) => mock.tasks.filter((t) => t.title === title);
    const add = async (title) => { net.save = ["lost"]; net.snapshot = ["abort"]; await page.click("#new-task"); await page.waitForSelector("#task-form"); await page.fill("#t-title", title); await addStep(page, "Zz a step"); await page.click("#panel-save"); await page.waitForSelector("#panel-err:not([hidden])"); await still(page); };
    // I marked it done in the list myself
    await add("Zz new one"); await refresh(page); await quiet(page, 600); await page.click(".task:has-text('Zz new one') .quick"); await still(page);
    await page.click("#panel-save"); await still(page);
    check("new, done in the list, Add again: one task on file, and it stays done", all("Zz new one").length === 1 && all("Zz new one")[0].status === "done" && all("Zz new one")[0].checklist.length === 1, all("Zz new one"));
    check("new, Add again: 'Task added.', it is open under its own address", (await toastText(page)) === "Task added." && (await page.evaluate(() => location.hash)) === "#/my/" + all("Zz new one")[0].task_id, await page.evaluate(() => location.hash));
    await page.click("#panel-close"); await closed(page);
    // a colleague changed three things on it, and I changed one more in the form
    await add("Zz second one"); const t = all("Zz second one")[0];
    other("lead", "save", { task: { task_id: t.task_id, priority: "high", owner: "Zz Nina New", title: "Zz second one, urgent", checklist: theirs(t, "Zz theirs") } });
    await page.fill("#t-notes", "Zz more"); await page.click("#panel-save"); await still(page);
    check("new, changed by somebody else, Add again: one task on file with both", mock.tasks.filter((x) => x.title.startsWith("Zz second one")).length === 1 && t.priority === "high" && t.owner === "Zz Nina New" && t.notes === "Zz more" && bodies(t) === "Zz a step,Zz theirs", [mock.tasks.filter((x) => x.title.startsWith("Zz second one")).length, t]);
    await page.click("#panel-close"); await closed(page);
    // the same words on another task of mine, made on another device meanwhile, are not taken for it
    net.save = ["abort"]; net.snapshot = ["abort"]; await page.click("#new-task"); await page.waitForSelector("#task-form"); await page.fill("#t-title", "Zz third one"); await page.click("#panel-save"); await page.waitForSelector("#panel-err:not([hidden])"); await still(page);
    other("rep", "save", { task: { scope_id: 1, title: "Zz another one", owner: "Zz Rita Rep" } });
    await page.click("#panel-save"); await still(page);
    check("new, never got there: another new task of mine is not taken for it", all("Zz third one").length === 1 && all("Zz another one").length === 1);
    check("new: no script errors", errors.length === 0, errors);
    await ctx.close();
  });

  // Somebody else has taken the open task out of this person's sight
  await run("the open task goes", async () => {
    let { ctx, page, errors, net } = await setup(browser, wide, { pass: "back" }), t = taskOf(GIFTS);
    t.notes = "Zz old secret"; await page.evaluate(() => loadTasks()); await quiet(page);
    const hide = () => other("demo", "save", { task: { task_id: t.task_id, owner: "Zz Tessa Boss", sensitive: true, notes: "Zz new secret" } });
    const show = () => { t.sensitive = false; t.owner = "Zz Boris Back"; t.updated_at = new Date().toISOString(); };
    // read, nothing typed
    await readTitle(page, GIFTS); hide(); await refresh(page);
    check("gone: it is said in words", (await text(page, "#panel-gone")) === "You can no longer see this task. Somebody changed who may see it. Ask a manager if you still need it.", await text(page, "#panel-gone"));
    let all = await visible(page);
    check("gone: none of its text is on the page any more", !/gifting|secret/.test(all) && !(await page.$("#task-read, #t-comments, #panel-edit")), all.slice(0, 400));
    check("gone: nothing of it is kept in the page either", await page.evaluate(() => !/gifting|secret/.test(JSON.stringify([S.panel, S.doc]))));
    await page.click("#panel-close"); await closed(page);
    check("gone: × closes it without a question", !(await page.$(".kit-dlg")));
    // with something typed: what was typed stays, the rest goes
    show(); await refresh(page); await openTitle(page, GIFTS); await page.focus("#t-notes"); await page.keyboard.press("Control+End"); await page.keyboard.type(", then Zz bring the boxes");
    await addStep(page, "Zz order ribbons"); await page.fill("#t-step", "Zz half a step"); await page.fill("#t-comment", "Zz a comment\nin two lines");
    hide(); await refresh(page);
    const kept = await page.$$eval("#panel-kept > div", (n) => n.map((x) => [x.querySelector("dt").textContent, x.querySelector("dd").textContent])).catch(() => null);
    check("gone: what I had typed is still there, and only that", JSON.stringify(kept) === JSON.stringify([["Notes", "secret, then Zz bring the boxes"], ["Checklist", "Zz order ribbons"], ["Checklist", "Zz half a step"], ["Comments", "Zz a comment\nin two lines"]]) || JSON.stringify(kept) === JSON.stringify([["Notes", "then Zz bring the boxes"], ["Checklist", "Zz order ribbons"], ["Checklist", "Zz half a step"], ["Comments", "Zz a comment\nin two lines"]]), kept);
    all = await visible(page); check("gone: with typing: the title and the old notes are gone", !/gifting|old secret|new secret/.test(all), all.slice(0, 600));
    await page.click("#panel-close");
    check("gone: closing asks, as for anything typed", (await cfInfo(page)).title === "Leave without saving?"); await no(page);
    check("gone: Stay keeps it", !!(await page.$("#panel-kept")));
    // back in sight: opened again from its row
    show(); await refresh(page); await page.evaluate(() => { document.querySelector("#list .task[data-id='" + S.panel.id + "'] .task-open") || go; }).catch(() => {});
    await page.evaluate(() => { location.hash = "#/team"; }); await yes(page); await quiet(page); await readTitle(page, GIFTS);
    check("gone, then back in sight: it opens again", (await text(page, "#task-name")) === GIFTS);
    // the service refuses first: Send, a status, Save
    await page.fill("#t-comment", "Zz too late"); hide(); await page.click("#t-comment-send"); await page.waitForSelector("#panel-gone").catch(() => {});
    check("gone: Send is refused: the task is closed to me, my words stay", (await text(page, "#panel-kept")) === "CommentsZz too late" && !(await page.$("#task-read")) && !/gifting/.test(await visible(page)), await text(page, "#task-panel"));
    await page.click("#panel-close"); await yes(page); await closed(page);
    show(); await refresh(page); await openTitle(page, GIFTS); await page.fill("#t-title", "Zz my new title"); hide(); await page.click("#panel-save"); await page.waitForSelector("#panel-gone").catch(() => {});
    check("gone: Save is refused: my new title stays, the task is closed to me", (await text(page, "#panel-kept")) === "TitleZz my new title" && !(await page.$("#task-form")), await text(page, "#panel-kept"));
    await quiet(page); check("gone: its row has left the list, and no line repeats its name", !/gifting/.test(await visible(page)));
    await page.click("#panel-close"); await yes(page); await closed(page);
    // while the question about two changes stands open
    show(); await refresh(page); await openTitle(page, GIFTS); other("demo", "save", { task: { task_id: t.task_id, notes: "Zz their secret" } }); await page.fill("#t-notes", "Zz mine"); await page.click("#panel-save"); await clash(page); hide();
    await page.evaluate(() => { askAgain(); }); await page.waitForSelector("#panel-gone").catch(() => {});
    check("gone: a question open over it goes too", !(await page.$("#clash")) && !/secret|gifting/.test(await visible(page)) && (await text(page, "#panel-kept")) === "Notesmine", await text(page, "#task-panel"));
    // a button of the list on a task that has gone
    await page.click("#panel-close"); await yes(page); await closed(page); show(); await refresh(page); await go(page, "#/team"); await quiet(page, 700); hide();
    await page.click(".task:has-text('gifting') .quick"); await still(page); await quiet(page, 400);
    check("gone: 'Mark done' on its row: said without its name, and the row goes", (await stayed(page)).join() === GONE && !(await page.$(".task:has-text('gifting')")), await stayed(page));
    check("gone: no script errors", errors.length === 0, errors);
    await ctx.close();
    // Russian, on a phone: nothing in English
    ({ ctx, page, errors, net } = await setup(browser, { width: 390, height: 844 }, { pass: "back", lang: "ru", touch: true, hash: "#/my" })); t = taskOf(GIFTS); await page.evaluate((id) => { openTask(id); }, t.task_id); await reading(page); await page.fill("#t-comment", "Зз слова"); hide(); await page.evaluate(() => { askAgain(); }); await page.waitForSelector("#panel-gone").catch(() => {});
    check("gone (phone): it is read from its top", await page.$eval("#task-panel", (n) => n.scrollTop === 0));
    check("gone (RU, phone): in Russian, nothing sideways", !/[A-Za-z]{3,}/.test((await text(page, "#task-panel .task-main")) || "English") && await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1 && document.querySelector("#task-panel").scrollWidth <= document.querySelector("#task-panel").clientWidth), await text(page, "#task-panel .task-main"));
    await ctx.close();
  });

  // What was said about it by its name goes as well: the lines that stay, the bar with Undo
  await run("none of its words stay", async () => {
    let { ctx, page, errors, net } = await setup(browser, wide, { pass: "back" }), t = taskOf(GIFTS);
    const NAMES = /gifting|Zz secret/, all = async () => (await visible(page)) + await page.evaluate(() => JSON.stringify([S.panel, S.doc, [...held.values()]]) + document.body.innerText + (document.querySelector("#toast") || {}).title);
    const hide = () => { t.sensitive = true; t.updated_at = new Date().toISOString(); }, show = async () => { t.sensitive = false; t.status = "waiting"; t.updated_at = new Date().toISOString(); await refresh(page); };
    const hasBar = () => page.$(".kit-undo").then(Boolean), shut = async () => { for (const b of await page.$$("#toast-stay button")) await b.click(); };
    other("demo", "save", { task: { task_id: t.task_id, owner: "", checklist: [{ body: "Zz secret step one" }, { body: "Zz secret step two" }] } }); await refresh(page); await page.click("#tab-team"); await still(page); await quiet(page);
    // two ticks: the second one is still waiting when the first is refused
    await readTitle(page, GIFTS); net.tick = [250]; hide(); await page.click(".step:has-text('step one') input"); await page.click(".step:has-text('step two') input"); await still(page); await quiet(page);
    check("no words: two ticks refused: the open task says it, and no line names a step", ((await text(page, "#panel-gone")) || "").startsWith(GONE) && !(await stayed(page)).length && !NAMES.test(await all()), await stayed(page));
    await shut(); await page.click("#panel-close"); await closed(page);
    // the same with a tick, a comment and a status one behind the other, and something typed
    await show(); await readTitle(page, GIFTS); await page.fill("#t-comment", "Zz my words"); net.tick = [200]; hide(); await page.click(".step:has-text('step one') input"); await page.click("#t-comment-send"); await page.click("#t-status [data-v=done]"); await still(page); await quiet(page);
    check("no words: a tick, a comment and Done refused: no line, no bar, and my own words are still there", !(await stayed(page)).length && !(await hasBar()) && (await text(page, "#panel-kept")) === "CommentsZz my words" && !NAMES.test(await all()), [await stayed(page), await text(page, "#panel-kept")]);
    await shut(); await page.click("#panel-close"); await yes(page); await closed(page);
    // and nothing goes on waiting for it: a row that is ticked next leaves with its bar
    await show(); await quiet(page, 600); await page.click(".task:has-text('incentive') .quick"); await undoText(page); await page.evaluate(() => kitUndoClear()); await quiet(page, 500);
    check("no words: a row ticked after that leaves with its bar", !(await page.$(".task:has-text('incentive')")));
    // a line that is there already, from before
    await quiet(page, 600); net.save = ["abort"]; net.task = ["abort"]; await page.click(".task:has-text('gifting') .quick"); await still(page); const before = await stayed(page); hide(); await refresh(page); await quiet(page);
    check("no words: a line from before goes with the next Refresh", before.length === 1 && before[0].startsWith(GIFTS + ": No connection.") && !(await stayed(page)).length && !NAMES.test(await all()), [before, await stayed(page)]);
    // the bar is up
    await shut(); await show(); await quiet(page, 600); await page.click(".task:has-text('gifting') .quick"); await undoText(page); hide(); await refresh(page);
    check("no words: the bar goes with the next Refresh, and the row", !(await hasBar()) && !NAMES.test(await all()));
    // Undo is refused
    await show(); await quiet(page, 600); await page.click(".task:has-text('gifting') .quick"); await undoText(page); hide(); await page.click(".kit-undo-btn"); await still(page); await quiet(page);
    check("no words: Undo refused: said without its name, no bar", (await stayed(page)).join() === GONE && !(await hasBar()) && !NAMES.test(await all()), await stayed(page));
    check("no words: no script errors", errors.length === 0, errors);
    await ctx.close();
    // a line about a task that this person may still see stays: archived, or refused for another reason
    ({ ctx, page, errors, net } = await setup(browser, wide, { pass: "rep" }));
    other("lead", "archive", { task_id: taskOf(WINDOW).task_id, on: true }); await page.click(".task:has-text('Polish the window') .quick"); await still(page); await quiet(page, 600);
    net.save = ["abort"]; net.task = ["abort"]; await page.click(".task:has-text('ring size') .quick"); await still(page); net.task = []; await refresh(page); await quiet(page);
    const lines = await stayed(page);
    check("a line about a task that can still be seen stays, also an archived one", lines.length === 2 && lines[0].startsWith(WINDOW + ": This task is archived.") && lines[1].startsWith(RING + ": No connection."), lines);
    net.task = "abort"; await refresh(page); check("... and while nobody can be asked", (await stayed(page)).length === 2);
    check("a line stays: no script errors", errors.length === 0, errors);
    await ctx.close();
  });

  await run("archived or given away meanwhile", async () => {
    let { ctx, page, errors } = await setup(browser, wide, { pass: "rep" }), t = taskOf(RING);
    // read: it says so, and it is read only
    await readTitle(page, RING); other("lead", "archive", { task_id: t.task_id, on: true }); await refresh(page);
    check("archived: the open task says so and can only be read", (await text(page, "#panel-archived")) === "This task is archived." && !(await page.$("#panel-edit, #t-status, #t-step, #t-comment")) && (await toastText(page)) === "This task is archived.", await text(page, "#panel-archived"));
    await page.click("#panel-close"); await closed(page); other("lead", "archive", { task_id: t.task_id, on: false }); await refresh(page);
    // a comment being written: it can still be sent
    await readTitle(page, RING); await page.fill("#t-comment", "Zz half"); other("lead", "archive", { task_id: t.task_id, on: true }); await refresh(page);
    check("archived: a comment being written stays in its box", (await val(page, "#t-comment")) === "Zz half" && !!(await page.$("#panel-archived")));
    await page.click("#t-comment-send"); await still(page);
    check("archived: it is sent, and the box goes", (await text(page, ".comment-list .comment:last-child p")) === "Zz half" && !(await page.$("#t-comment")));
    await page.click("#panel-close"); await closed(page); other("lead", "archive", { task_id: t.task_id, on: false }); await refresh(page);
    // given to somebody else
    await readTitle(page, RING); other("lead", "save", { task: { task_id: t.task_id, owner: "Zz Nina New" } }); await refresh(page);
    check("given away: said in words, in the task; its row has left My tasks", (await text(page, "#panel-note")) === "Zz Nina New has this task now." && (await facts(page))[0] === "Zz Nina New" && !(await page.$("#screen-my .task:has-text('ring size')")), await text(page, "#panel-note"));
    other("lead", "save", { task: { task_id: t.task_id, owner: "" } }); await refresh(page); check("given to nobody: my name is not on it, that is no news", (await facts(page))[0] === "Nobody");
    other("lead", "save", { task: { task_id: t.task_id, owner: "Zz Rita Rep" } }); await refresh(page); check("given back: the line goes", !(await page.$("#panel-note")));
    await edit(page); await page.fill("#t-notes", "Zz typed"); other("lead", "save", { task: { task_id: t.task_id, owner: "" } }); await refresh(page);
    check("given away while I write: said over the form, the typing stays", (await text(page, "#panel-note")) === "Nobody has this task now." && (await val(page, "#t-notes")) === "Zz typed", await text(page, "#panel-note"));
    check("archived, given away: no script errors", errors.length === 0, errors);
    await ctx.close();
    // a manager with typing in the form: Restore from there, and nothing typed is lost
    ({ ctx, page, errors } = await setup(browser, wide, { pass: "demo", hash: "#/team" })); t = taskOf(RING);
    await openTitle(page, RING); await page.fill("#t-notes", "Zz typed by Tessa"); other("lead", "archive", { task_id: t.task_id, on: true }); await refresh(page);
    check("archived while I write: said over the form with Restore; the typing stays, Save is off", (await text(page, "#panel-archived")) === "This task is archived. Restore it to change it.Restore" && (await val(page, "#t-notes")) === "Zz typed by Tessa" && await page.isDisabled("#panel-save"), await text(page, "#panel-archived"));
    if (await page.$("#panel-restore")) await page.click("#panel-restore"); await still(page); await quiet(page);
    check("archived while I write: Restore: back in the list, the typing still there", !t.archived && (await val(page, "#t-notes")) === "Zz typed by Tessa" && !(await page.$("#panel-archived")) && !!(await page.$("#list .task:has-text('ring size')")));
    if (await page.$("#panel-save")) { await page.click("#panel-save"); await still(page); }
    check("archived while I write: then Save saves it", t.notes === "Zz typed by Tessa");
    check("archived while I write: no script errors", errors.length === 0, errors);
    await ctx.close();
  });

  await run("typing while Archive is on its way", async () => {
    const { ctx, page, errors, net } = await setup(browser, wide, { pass: "demo", hash: "#/team" }), t = taskOf(RING);
    await openTitle(page, RING); net.archive = [600]; await page.click("#panel-archive"); await yes(page); await quiet(page, 80);
    await page.fill("#t-notes", "Zz typed meanwhile"); await page.fill("#t-comment", "Zz comment typed"); await still(page); await quiet(page);
    check("archive, typed meanwhile: it is archived, and the task stays open with the typing", t.archived && (await val(page, "#t-notes")) === "Zz typed meanwhile" && (await val(page, "#t-comment")) === "Zz comment typed", await val(page, "#t-notes"));
    check("archive, typed meanwhile: said, with Restore, and that the comment is not sent", (await toastText(page)) === "Archived." && !!(await page.$("#panel-restore")) && (await text(page, "#t-comment-pending")) === "Comment not sent yet", await text(page, "#t-comment-pending"));
    await page.click("#panel-close"); check("archive, typed meanwhile: closing asks", (await cfInfo(page)).title === "Leave without saving?"); await yes(page); await closed(page);
    // what the person has said Leave about goes with the task
    await openTitle(page, WINDOW); await page.fill("#t-notes", "Zz dropped"); net.archive = [300]; await page.click("#panel-archive"); await yes(page); await page.waitForFunction(() => /Archive this task/.test((document.querySelector(".kit-dlg-title") || {}).textContent)); await yes(page); await still(page); await quiet(page);
    check("archive: what was agreed to be dropped goes, the task closes", taskOf(WINDOW).archived && !(await page.$("#task-panel")) && (await toastText(page)) === "Archived.");
    check("archive: no script errors", errors.length === 0, errors);
    await ctx.close();
  });

  await run("a lock closes the windows", async () => {
    let { ctx, page, errors } = await setup(browser, wide, { pass: "demo" });
    await page.evaluate(() => setRibbon("backoffice")); await openTitle(page, SALARY); other("demo", "save", { task: { task_id: taskOf(SALARY).task_id, notes: "Zz secret theirs" } });
    await page.fill("#t-notes", "Zz secret mine"); await page.click("#panel-save"); await clash(page);
    await page.evaluate(() => lockDown()); await quiet(page);
    check("lock: the question about two changes goes, no text of a task is left", !(await page.$(".kit-dlg")) && !/secret|salary/i.test(await visible(page)));
    await login(page, "demo"); await loaded(page); await quiet(page);
    check("lock: and what was typed is spoken of afterwards", (await stayed(page)).join().startsWith("The page was locked before what you typed was saved."), await stayed(page));
    await page.evaluate(() => setRibbon("backoffice")); await openTitle(page, SALARY); await page.selectOption("#t-owner", "Zz Boris Back"); await page.waitForSelector("#wrong-person");
    await page.evaluate(() => lockDown()); await quiet(page);
    check("lock: the window about the wrong person goes too", !(await page.$(".kit-dlg")) && !/Boris/.test(await visible(page)));
    check("lock: no script errors", errors.length === 0, errors);
    await ctx.close();
  });

  // The other requests: Undo, a tick, a list that is out of date
  await run("the rest of the requests", async () => {
    let { ctx, page, errors, net } = await setup(browser, wide, { pass: "rep" }), t = taskOf(WINDOW);
    // Undo gives back the status the task had when it was finished, not the one of an old list
    other("lead", "save", { task: { task_id: t.task_id, status: "waiting" } });
    await page.click(".task:has-text('Polish the window') .quick"); await undoText(page); await page.click(".kit-undo-btn"); await still(page);
    check("undo: the status somebody else had set before 'Done' comes back", t.status === "waiting", t.status);
    // and it leaves alone what somebody has done with the task since
    await quiet(page, 700); await page.click(".task:has-text('Polish the window') .quick"); await undoText(page); other("lead", "save", { task: { task_id: t.task_id, status: "in_progress" } });
    await page.click(".kit-undo-btn"); await still(page);
    check("undo: moved on by somebody else since: it stays as it is", t.status === "in_progress", t.status);
    // the same from the open task: one way for both
    await readTitle(page, WINDOW); await page.click("#t-status [data-v=done]"); await undoText(page);
    check("done in the open task: its row is held, ticked, as from the list", await page.$eval(".task:has-text('Polish the window') .quick", (n) => n.getAttribute("aria-checked") === "true"));
    await page.click(".task:has-text('Polish the window') .quick"); await still(page); await quiet(page, 700); await page.click(".task:has-text('Polish the window') .quick").catch(() => {}); await still(page); await quiet(page);
    if (t.status !== "done") { await page.click("#t-status [data-v=done]"); await undoText(page); }
    other("lead", "save", { task: { task_id: t.task_id, status: "waiting" } }); await page.click(".kit-undo-btn"); await still(page);
    check("done in the open task: Undo leaves alone what somebody has done since", t.status === "waiting" && await page.$eval("#t-status [aria-pressed=true]", (n) => n.getAttribute("data-v")) === "waiting", t.status);
    // a tick on a step that somebody has taken away
    const r = taskOf(RING); await readTitle(page, RING); other("lead", "save", { task: { task_id: r.task_id, checklist: r.checklist.slice(0, 1) } });
    await page.click(".step:has-text('Call') input"); await still(page); await quiet(page, 300);
    check("tick on a step that is no longer there: said so, and the list follows", (await stayed(page)).join() === "Call: This step is no longer in the checklist." && (await steps(page)).join() === "Find the size +", [await stayed(page), await steps(page)]);
    // an archived task in an old list
    other("lead", "archive", { task_id: taskOf("Check the strap order").task_id, on: true }); await page.click(".task:has-text('Check the strap') .quick"); await still(page); await quiet(page, 400);
    check("'Mark done' on a task archived meanwhile: said, and the row goes", (await stayed(page)).pop() === "Check the strap order: This task is archived. Restore it to change it." && !(await page.$(".task:has-text('Check the strap')")), await stayed(page));
    check("the rest: no script errors", errors.length === 0, errors);
    await ctx.close();
  });

  // A tick, a status, a dropped card, Archive and Restore reach the service and their answer does not come back
  await run("the small requests without an answer", async () => {
    const { ctx, page, errors, net } = await setup(browser, wide, { pass: "lead" }), t = taskOf(WINDOW), MAY = "It may have been saved.";
    const board = (slug) => page.locator(`.col[data-scope="${slug}"]`), drop = async (slug) => { await page.locator("#cols .task:has-text('Polish the window')").dragTo(board(slug)); await still(page); await quiet(page, 100); };
    const none = async () => (await stayed(page)).length === 0, may = async () => (await stayed(page)).pop() || "";
    await go(page, "#/team"); net.save = ["lost"]; const n0 = sent().length; await drop("brand");
    check("card moved, no answer: looked for and found: it is there, sent once", (await toastText(page)) === "Moved to Brand." && await board("brand").locator(".task:has-text('Polish the window')").count() === 1 && sent().length === n0 + 1 && await none(), await toastText(page));
    net.save = ["lost"]; net.task = ["abort"]; await drop("sales");
    check("card moved, nor could it be looked for: 'It may have been saved' is said", (await may()).includes(MAY), await may());
    await drop("sales"); check("card moved: dropped once more it stands", t.scope_id === 5 && await board("sales").locator(".task:has-text('Polish the window')").count() === 1, t.scope_id);
    const r = taskOf(RING); await page.evaluate((id) => openTask(id), r.task_id); await page.waitForSelector("#task-read");
    const box = ".step:has-text('Call') input", done = () => r.checklist.find((c) => c.body === "Call").done, v = (x) => page.$eval(`#t-status [data-v=${x}]`, (n) => n.getAttribute("aria-pressed") === "true");
    net.tick = ["lost"]; await page.click(box); await still(page);
    check("tick, no answer: looked for and found", done() && await page.isChecked(box) && callsOf("tick").length === 1);
    net.tick = ["lost"]; net.task = ["abort"]; const s0 = (await stayed(page)).length; await page.click(box); await still(page);
    check("tick, nor could it be looked for: said", (await visible(page)).includes(MAY) && !done(), await stayed(page));
    if (await page.isChecked(box)) await page.click(box); await still(page); check("tick: pressed once more it stands", !done() && !(await page.isChecked(box)));
    net.save = ["lost"]; await page.click("#t-status [data-v=waiting]"); await still(page);
    check("status, no answer: looked for and found", r.status === "waiting" && await v("waiting"));
    net.save = ["lost"]; net.task = ["abort"]; await page.click("#t-status [data-v=in_progress]"); await still(page);
    check("status, nor could it be looked for: said", (await visible(page)).includes(MAY));
    await page.click("#t-status [data-v=in_progress]"); await still(page); check("status: pressed once more it stands", r.status === "in_progress" && await v("in_progress"));
    net.archive = ["lost"]; net.task = ["abort"]; await page.click("#panel-archive"); await yes(page); await still(page);
    check("Archive, nor could it be looked for: said, and the task stays open", (await visible(page)).includes(MAY) && !!(await page.$("#task-panel")));
    if (await page.$("#panel-archive")) { net.archive = ["lost"]; await page.click("#panel-archive"); await yes(page); } await closed(page).catch(() => {}); await still(page);
    check("Archive, no answer: looked for and found, and the task closes", r.archived && !(await page.$("#task-panel")) && (await toastText(page)) === "Archived.", await toastText(page));
    await go(page, "#/archive"); const back = "#archive-list .task:has-text('Call back about') .restore"; await page.waitForSelector(back);
    net.archive = ["lost"]; net.task = ["abort"]; await page.click(back); await still(page);
    check("Restore, nor could it be looked for: said, and the row stays", (await may()).includes(MAY) && !!(await page.$(back)), await may());
    net.archive = ["lost"]; await page.click(back); await still(page); await quiet(page);
    check("Restore, no answer: looked for and found, and the row goes", !r.archived && !(await page.$(back)));
    check("small requests: no script errors", errors.length === 0, errors);
    await ctx.close();
  });

  // Opened, and its row ticked before the task has come: the answer is older than the tick, and the task is read again
  await run("opened and ticked", async () => {
    const { ctx, page, errors, net } = await setup(browser, { width: 1280, height: 800 }, { pass: "rep" });
    const t = taskOf("Check the strap order"), li = `#list li[data-id="${t.task_id}"]`;
    net.save = [100]; net.task = [600];
    await page.click(li + " .task-open"); await page.waitForTimeout(30); await page.click(li + " .quick");
    await reading(page, "Check the strap order"); await page.waitForTimeout(400);
    check("ticked before the open task has come: it says Done, as the file and the bar do", t.status === "done" && (await page.$eval("#t-status [aria-pressed=true]", (n) => n.getAttribute("data-status") || n.textContent)).toLowerCase() === "done" && (await undoText(page) || "").startsWith("Done:"), [t.status, await page.$eval("#t-status [aria-pressed=true]", (n) => n.textContent)]);
    check("opened and ticked: no script errors", errors.length === 0, errors);
    await ctx.close();
  });

  // The stand-in keeps the service's own limits, or a check here would prove nothing (api/index.ts taskIn, db/functions/tsk_save.sql, tsk_comment.sql)
  await run("the stand-in's limits", async () => {
    mock.reset();
    const token = mock.signIn("demo").token, call = (action, body) => mock.handle(Object.assign({ action, token }, body)), id = taskOf(RING).task_id, save = (task) => call("save", { task: Object.assign({ task_id: id }, task) });
    const long = (n) => "Zz " + "x".repeat(n - 3);
    let r = save({ title: long(250), helper: long(90), notes: long(8100), piece_ref: long(90), checklist: [{ item_id: null, body: long(310) }, { item_id: null, body: "  " }] })[1];
    check("limits: a text that is too long is cut: title 200, with 80, notes 8,000, piece 80, a step 300; an empty step is left out", r.title.length === 200 && r.helper.length === 80 && r.notes.length === 8000 && r.piece_ref.length === 80 && r.checklist.length === 1 && r.checklist[0].body.length === 300, [r.title.length, r.helper.length, r.notes.length, r.piece_ref.length, r.checklist.length]);
    r = save({ notes: "\n Zz note \n", helper: "  Zz H  " })[1];
    check("limits: spaces at the ends go, line breaks stay", r.notes === "\n Zz note \n" && r.helper === "Zz H", [r.notes, r.helper]);
    r = call("comment", { task_id: id, body: "  Zz said\n" })[1];
    check("limits: a comment: spaces go, the line break stays", r.comment_list.pop().body === "Zz said\n");
    const refused = (x) => x[0] + " " + x[1].error;
    check("limits: a comment over 4,000 characters is refused", refused(call("comment", { task_id: id, body: long(4001) })) === "400 A comment can be at most 4,000 characters.");
    check("limits: more than 40 steps, more than 30 clients, half a date are refused", refused(save({ checklist: Array.from({ length: 41 }, () => ({ body: "Zz" })) })) === "400 A checklist takes up to 40 steps." && refused(save({ clients: Array.from({ length: 31 }, () => "ZZC-0001") })) === "400 A task takes up to 30 clients." && refused(save({ due_on: "2026-13-01" })) === "400 The due date must be a date.");
    check("limits: an id that is none is refused", refused(call("task", { task_id: "zz" })) === "400 That is not a valid task reference." && refused(call("tick", { item_id: 0, done: true })) === "400 That is not a valid checklist step." && refused(call("archive", { task_id: id, on: "yes" })) === "400 on must be true or false.");
    r = save({ status: "done" })[1]; check("limits: done and changed are one moment", r.done_at === r.updated_at);
    for (let i = 0; i < 45; i++) save({ status: i % 2 ? "todo" : "waiting" });
    check("limits: the history ends after 40 lines", call("task", { task_id: id })[1].history.length === 40);
    mock.reset();
  });
};

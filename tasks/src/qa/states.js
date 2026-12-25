// The screens of the page with the steps that lead to them, on invented data, in the shape of a state of qa/lib/v4tools.cjs
// ({ name, hash, tab, here, pass?, prep, act }): its open(browser, { tool: "tasks", state, lang, w, h }) takes one of these as
// it is, and state(name) here gives one by its name. qa/shots.js takes pictures of them.
// here: what only this state draws (all of them). tab: the address of the marked tab. prep: a change to the stand-in first.
// kind: "panel" with its scope for a box over the page, "menu" for the menu. errs: the stand-in answers 500 on purpose, and
// noDoc: so the tasks never come. rich(m) fills the stand-in up: many tasks, long titles, every status, a task of nobody, one
// task with everything in it.
"use strict";

// ---- steps
const wait = (sel) => (page) => page.waitForSelector(sel);
const click = (sel) => (page) => page.evaluate((s) => { const n = document.querySelector(s); if (!n) throw new Error("no " + s + " to click"); n.click(); }, sel);
const fill = (sel, text) => (page) => page.fill(sel, text);
const steps = (...fns) => async (page, m) => { for (const f of fns) await f(page, m); };

// ---- the fuller data
const LONG = "Zz Подготовить для клиентки подборку украшений с сапфирами к юбилею свадьбы, согласовать цены и доставку с поставщиком до пятницы";
const WORD = "ZZ-ОченьДлинныйАртикулБезПробелов-0123456789-ABCDEFGHIJ-0987654321";
const FIRST = "00000000-0000-4000-8000-000000000001";          // the stand-in's first task: the one with everything in it
const TITLES = ["Zz Call the client about the bracelet", "Zz Order the new boxes", LONG, "Zz Move the watch to the safe"];
function rich(m) {
  for (let i = 0; i < 24; i++) m.mk({ scope_id: (i % 5) + 1, title: TITLES[i % 4] + " " + (i + 1), owner: ["Zz Rita Rep", "Zz Tessa Boss", "Zz Lena Lead", null][i % 4],
    helper: i % 3 ? null : "Zz Nina New", due_on: [m.day(-9), m.day(0), m.day(4), m.day(60), null][i % 5], priority: i % 4 ? "normal" : "high", status: ["todo", "in_progress", "waiting"][i % 3],
    clients: i % 5 ? [] : ["ZZC-0001", "ZZC-0002", "ZZC-0003"], checklist: i % 6 ? [] : [{ body: "Zz First", done: true }, { body: "Zz Second" }] });
  for (let i = 0; i < 9; i++) m.mk({ scope_id: (i % 5) + 1, title: "Zz finished " + TITLES[i % 4], owner: ["Zz Rita Rep", "Zz Tessa Boss"][i % 2], status: "done", done_at: new Date(new Date(m.day(-i * 6) + "T09:00:00Z").getTime()).toISOString() });
  const t = m.tasks[0], boss = { action: "comment", token: m.signIn("demo").token, task_id: t.task_id };
  Object.assign(t, { owner: "Zz Tessa Boss", title: LONG, notes: "Zz First line of the notes.\nSecond line, with the details of the wish.\nThird line.\nFourth line.\nFifth line that stands outside a box of four.", piece_ref: WORD,
    clients: ["ZZC-0001", "ZZC-0002", "ZZC-0003"], helper: "Zz Очень Длинное Имя Помощника Двойная-Фамилия" });
  t.checklist = Array.from({ length: 12 }, (_, i) => ({ item_id: 9000 + i, body: i === 3 ? LONG : "Zz Step number " + (i + 1), done: i < 5 }));
  m.handle({ ...boss, body: "Zz The client writes that she would rather come on Friday after six, with her sister. Please have both rings ready, the certificate and the smaller box." });
  m.handle({ ...boss, body: "Zz Done.\nSecond line of the comment." });
  m.handle({ action: "save", token: boss.token, task: { task_id: t.task_id, status: "in_progress" } });
  m.calls.length = 0;
  return t;
}

// ---- the ways to a state
const open = (sel) => steps(wait(sel + " .task-open"), click(sel + " .task-open"), wait("#task-read"));
const edit = steps(click("#panel-edit"), wait("#task-form"));
const first = open(".task"), full = open('.task[data-id="' + FIRST + '"]');
const newTask = steps(wait("#new-task"), click("#new-task"), wait("#task-form"));
const choose = (sel, value) => (page) => page.selectOption(sel, value);
const SECRET = "00000000-0000-4000-8000-000000000012";         // the stand-in's sensitive one, on Backoffice
const SECRETLY = { hash: "#/my/" + SECRET, tab: "#/my", prep: (m) => { Object.assign(m.tasks[11], { due_on: m.day(2), notes: "Zz Seen by those with the right only." }); } };
// somebody else moves the date of the open task
const theirs = async (page, m) => { const id = await page.evaluate(() => S.panel.id); m.handle({ action: "save", token: m.signIn("lead").token, task: { task_id: id, due_on: "2026-12-26" } }); };
// Zz Tessa Boss does something to the open task, and the lists are asked for again
const does = (action, change) => async (page, m) => { const id = await page.evaluate(() => S.panel.id), token = m.signIn("demo").token; m.handle({ action, token, ...(action === "save" ? { task: { task_id: id, ...change } } : { task_id: id, ...change }) }); const t = m.tasks.find((x) => x.task_id === id); t.updated_at = new Date(Date.parse(t.updated_at) + 1000).toISOString(); };      // the clock stands still in these states
const again = (page) => page.evaluate(() => { askAgain(); });
const three = (m) => { m.archive("Old finished floor task", "Zz Tessa Boss"); m.archive("Learn the new collection", "Zz Lena Lead"); m.archive("Plan the gifting campaign"); };
const none = (m) => { m.tasks.length = 0; };

const st = (name, here, more) => { const at = "#/" + name.split("-")[0]; return { name, hash: at, tab: at, here: [].concat(here), kind: "page", ...more }; };
const over = (name, here, scope, act, more) => ({ name, hash: "#/my", here: [].concat(here), kind: "panel", scope, act, ...more });
const STATES = [
  st("my", "#screen-my li.task"),
  st("my-full", "#screen-my li.task", { prep: rich }),
  st("my-empty", "#my-empty", { prep: none }),
  st("my-rep", "#screen-my li.task", { pass: "rep" }),
  st("team", "#cols .task-open"),
  st("team-full", "#cols .task-open", { prep: rich }),
  st("team-back", "#cols .col", { pass: "back" }),
  st("team-none", "#team-empty", { act: steps(wait("#f-q"), fill("#f-q", "zzzz"), wait("#team-empty")) }),
  st("done", "#screen-done li.task"),
  st("done-empty", "#done-empty", { prep: none }),
  st("archive", "#archive-list li.task", { prep: three }),
  st("archive-empty", "#archive-empty"),
  st("error", "#doc-err", { hash: "#/my", tab: "#/my", prep: (m) => { m.failNext = "snapshot"; }, errs: true, noDoc: true }),
  // one task
  over("task", "#task-read", "#task-panel", first),
  over("task-full", "#task-read", "#task-panel", full, { prep: rich }),
  over("task-new", "#task-form", "#task-panel", newTask),
  over("task-new-error", "#t-title-err", "#task-panel", steps(newTask, click("#panel-save"), wait("#t-title-err"))),
  over("task-nocrm", "#task-read", "#task-panel", first, { hash: "#/team", pass: "fresh" }),
  over("task-archived", "#panel-archived", "#task-panel", steps(wait(".task-open"), click(".task-open"), wait("#panel-archived")), { hash: "#/archive", prep: (m) => { m.archive("Learn the new collection", "Zz Lena Lead"); } }),
  over("task-pending", "#t-comment-pending", "#task-panel", steps(first, edit, fill("#t-comment", "Zz draft"), fill("#t-title", "Zz title"), click("#panel-save"), wait("#t-comment-pending"))),
  over("ask-archive", ".kit-confirm", ".kit-confirm", steps(first, click("#panel-archive"), wait(".kit-confirm"))),
  over("ask-leave", ".kit-confirm", ".kit-confirm", steps(first, edit, fill("#t-title", "Zz x"), click("#panel-close"), wait(".kit-confirm"))),
  { name: "menu", hash: "#/my", here: ["#screen-my li.task"], kind: "menu", scope: "#kit-menu", act: steps(wait(".kit-burger"), click(".kit-burger"), wait("#kit-menu .kit-shell-panel")) },
  // the open task: its form, what is said at a field, the window for a sensitive task, the question about two changes, a step that did
  // not go, a task that did not load, New task while there are no lists
  over("task-edit", "#task-form", "#task-panel", steps(first, edit)),
  over("task-edit-full", "#task-form", "#task-panel", steps(full, edit), { prep: rich }),
  over("task-edit-date", "#t-due-err", "#task-panel", steps(first, edit, fill("#t-due", "0026-12-30"), click("#panel-save"), wait("#t-due-err"))),
  over("task-sensitive", "#t-tags", "#task-panel", wait("#task-read"), SECRETLY),
  over("task-back", "#task-read", "#task-panel", first, { pass: "back" }),
  over("ask-person", "#wrong-person", ".kit-dlg", steps(wait("#task-read"), edit, choose("#t-owner", "Zz Boris Back"), wait("#wrong-person")), SECRETLY),
  over("ask-persons", "#wrong-person", ".kit-dlg", steps(wait("#task-read"), edit, click("#t-sensitive"), wait("#wrong-person")), { hash: SECRETLY.hash, tab: SECRETLY.tab, prep: (m) => { Object.assign(m.tasks[11], { due_on: m.day(2), sensitive: false, owner: "Zz Boris Back", helper: "Zz Очень Длинное Имя Помощника Двойная-Фамилия" }); } }),
  over("ask-clash", "#clash", ".kit-dlg", steps(first, edit, fill("#t-due", "2026-12-28"), theirs, click("#panel-save"), wait("#clash"))),
  over("task-done", ".kit-undo", "#task-panel", steps(first, click('#t-status [data-v="done"]'), wait(".kit-undo"), (page) => page.waitForFunction(() => document.querySelector(".kit-undo-text").textContent))),
  over("task-step-failed", "#t-checklist .step-waits", "#task-panel", steps(first, fill("#t-step", "Zz Find the box"), (page, m) => { m.failNext = "task"; }, click("#t-step-add"), wait("#panel-err")), { errs: true }),
  over("task-history", "#t-history[open]", "#task-panel", steps(full, click("#t-history summary"), wait("#t-history[open]"), (page) => page.evaluate(() => document.querySelector("#t-history").scrollIntoView())), { prep: rich }),
  over("task-gone", "#panel-err", "#task-panel", steps(wait(".task-open"), (page, m) => { m.failNext = "task"; }, click(".task-open"), wait("#panel-err")), { errs: true }),
  // what somebody else did to the open task: nobody here may see it any more, with and without something typed; it was given away; it
  // was archived while its form was open
  over("task-closed", "#panel-gone", "#task-panel", steps(first, does("save", { sensitive: true, owner: "Zz Tessa Boss" }), again, wait("#panel-gone")), { pass: "back", refuses: true }),
  over("task-closed-typed", "#panel-kept", "#task-panel", steps(first, edit, fill("#t-title", LONG), fill("#t-notes", "Zz Bring the boxes.\nSecond line of the note."), fill("#t-step", "Zz Half a step"), fill("#t-comment", WORD), does("save", { sensitive: true, owner: "Zz Tessa Boss" }), again, wait("#panel-kept")), { pass: "back", refuses: true }),
  over("task-given", "#panel-note", "#task-panel", steps(first, does("save", { owner: "Zz Nina New" }), again, wait("#panel-note")), { pass: "rep" }),
  over("task-edit-archived", "#panel-archived", "#task-panel", steps(first, edit, fill("#t-notes", "Zz Typed"), does("archive", { on: true }), again, wait("#panel-archived")), { hash: "#/team" }),
  over("task-new-nolist", "#panel-err", "#task-panel", steps(wait("#new-task"), click("#new-task"), wait("#panel-err")), { prep: (m) => { m.failNext = "snapshot"; }, errs: true, noDoc: true }),
];
// ---- the lists (T2) and Team (T4)
const finished = (m) => { rich(m); for (let i = 0; i < 40; i++) m.mk({ scope_id: (i % 5) + 1, title: "Zz finished " + TITLES[i % 4], owner: "Zz Rita Rep", status: "done", done_at: new Date(Date.now() - (i + 1) * 9 * 3600000).toISOString() }); };
const left = (m) => { rich(m); for (const t of m.tasks) if (t.owner === "Zz Lena Lead") t.owner = "Zz Karina Gone"; };
const tick = (n) => steps(wait(".tick"), (page) => page.evaluate((i) => document.querySelectorAll(".tick")[i].click(), n), wait(".kit-undo-text:not(:empty)"));
STATES.push(
  st("my-undo", ["#screen-my li.task", ".kit-undo"], { prep: rich, act: tick(1) }),
  st("done-full", ["#screen-done li.task", "#done-more"], { prep: finished }),
  st("done-reopened", ["#screen-done li.task:not(.is-done)"], { prep: finished, act: steps(wait("#screen-done .quick"), click("#screen-done .quick"), wait("#screen-done li.task:not(.is-done)")) }),
  st("team-undo", ["#cols .task-open", ".kit-undo"], { prep: rich, act: tick(1) }),
  st("team-waiting", "#cols .task-open", { act: steps(wait("#f-status"), choose("#f-status", "waiting"), wait("#cols.is-filtered")) }),
  st("team-gone", "#cols .task-open", { prep: left, act: steps(wait("#f-owner"), choose("#f-owner", "Zz Karina Gone"), wait("#cols.is-filtered")) }),
  over("team-task", ["#cols .task-open", "#task-read"], "#task-panel", steps(wait("#cols .task-open"), click("#cols .task-open"), wait("#task-read")), { hash: "#/team", prep: rich }),
  over("task-undo", ["#task-read", ".kit-undo"], "#task-panel", steps(tick(1), click(".task-open"), wait("#task-read")), { prep: rich }),
);
const state = (name) => { const s = STATES.find((x) => x.name === name); if (!s) throw new Error("qa/states.js has no state " + name); return s; };

module.exports = STATES;
module.exports.state = state;
module.exports.rich = rich;

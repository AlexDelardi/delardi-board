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
const open = (sel) => steps(wait(sel + " .task-open"), click(sel + " .task-open"), wait("#task-form"));
const first = open(".task"), full = open('.task[data-id="' + FIRST + '"]');
const newTask = steps(wait("#new-task"), click("#new-task"), wait("#task-form"));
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
  over("task", "#task-form", "#task-panel", first),
  over("task-full", "#task-form", "#task-panel", full, { prep: rich }),
  over("task-new", "#task-form", "#task-panel", newTask),
  over("task-new-error", "#panel-err", "#task-panel", steps(newTask, click("#panel-save"), wait("#panel-err:not([hidden])"))),
  over("task-nocrm", "#task-form", "#task-panel", first, { hash: "#/team", pass: "fresh" }),
  over("task-archived", "#panel-archived", "#task-panel", steps(wait(".task-open"), click(".task-open"), wait("#panel-archived")), { hash: "#/archive", prep: (m) => { m.archive("Learn the new collection", "Zz Lena Lead"); } }),
  over("task-pending", "#t-comment-pending", "#task-panel", steps(first, fill("#t-comment", "Zz draft"), fill("#t-title", "Zz title"), click("#panel-save"), wait("#t-comment-pending"))),
  over("ask-archive", ".kit-confirm", ".kit-confirm", steps(first, click("#panel-archive"), wait(".kit-confirm"))),
  over("ask-leave", ".kit-confirm", ".kit-confirm", steps(first, fill("#t-title", "Zz x"), click("#panel-close"), wait(".kit-confirm"))),
  { name: "menu", hash: "#/my", here: ["#screen-my li.task"], kind: "menu", scope: "#kit-menu", act: steps(wait(".kit-burger"), click(".kit-burger"), wait("#kit-menu .kit-shell-panel")) },
];
// ---- the lists (T2) and Team (T4)
const finished = (m) => { rich(m); for (let i = 0; i < 40; i++) m.mk({ scope_id: (i % 5) + 1, title: "Zz finished " + TITLES[i % 4], owner: "Zz Rita Rep", status: "done", done_at: new Date(Date.now() - (i + 1) * 9 * 3600000).toISOString() }); };
const left = (m) => { rich(m); for (const t of m.tasks) if (t.owner === "Zz Lena Lead") t.owner = "Zz Karina Gone"; };
const tick = (n) => steps(wait(".tick"), (page) => page.evaluate((i) => document.querySelectorAll(".tick")[i].click(), n), wait(".kit-undo-text:not(:empty)"));
const choose = (sel, value) => (page) => page.selectOption(sel, value);
STATES.push(
  st("my-undo", ["#screen-my li.task", ".kit-undo"], { prep: rich, act: tick(1) }),
  st("done-full", ["#screen-done li.task", "#done-more"], { prep: finished }),
  st("done-reopened", ["#screen-done li.task:not(.is-done)"], { prep: finished, act: steps(wait("#screen-done .quick"), click("#screen-done .quick"), wait("#screen-done li.task:not(.is-done)")) }),
  st("team-undo", ["#cols .task-open", ".kit-undo"], { prep: rich, act: tick(1) }),
  st("team-waiting", "#cols .task-open", { act: steps(wait("#f-status"), choose("#f-status", "waiting"), wait("#cols.is-filtered")) }),
  st("team-gone", "#cols .task-open", { prep: left, act: steps(wait("#f-owner"), choose("#f-owner", "Zz Karina Gone"), wait("#cols.is-filtered")) }),
  over("team-task", ["#cols .task-open", "#task-form"], "#task-panel", steps(wait("#cols .task-open"), click("#cols .task-open"), wait("#task-form")), { hash: "#/team", prep: rich }),
  over("task-undo", ["#task-form", ".kit-undo"], "#task-panel", steps(tick(1), click(".task-open"), wait("#task-form")), { prep: rich }),
);
const state = (name) => { const s = STATES.find((x) => x.name === name); if (!s) throw new Error("qa/states.js has no state " + name); return s; };

module.exports = STATES;
module.exports.state = state;
module.exports.rich = rich;

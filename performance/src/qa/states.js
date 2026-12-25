// Screens of the page that take a few steps to reach, on the fuller data of qa/fuller.js, in the shape of a state of
// qa/lib/v4tools.cjs ({ name, hash, tab, here, pass?, local?, prep, act }): its open(browser, { tool: "performance", state,
// lang, w, h }) takes one of these as it is, and state(name) here gives one by its name. qa/shots.js takes pictures of them.
// here: what only this state draws (all of them). tab: the address of the marked tab (null: none is). prep: a change to the
// stand-in first. kind: "panel" with its scope for a box over the page, "menu" for the menu.
// More than v4tools reads: errs: the stand-in answers 500, or nothing, on purpose; refuses: it answers 409 on purpose.
"use strict";
const { rich } = require("./fuller");

// ---- steps
const wait = (sel) => (page) => page.waitForSelector(sel);
const click = (sel) => async (page) => { await page.locator(sel).first().click(); };
const fill = (sel, text) => async (page) => { await page.locator(sel).first().fill(text); };
const steps = (...fns) => async (page, m) => { for (const f of fns) if (f) await f(page, m); };
const month = (ym, sel) => async (page) => { await page.waitForSelector(sel || "#month-select"); await page.selectOption(sel || "#month-select", ym); await page.waitForFunction(() => !S.busy); await page.waitForTimeout(60); };
const inOctober = steps(wait("#in-month-select"), (page) => page.selectOption("#in-month-select", "2031-10"), wait("#in-split"));   // the month that has a target split
const menuOpen = steps(wait(".kit-burger"), click(".kit-burger"), wait("#kit-menu .kit-shell-panel"));

// ---- what a state changes in the stand-in
const full = (opts) => (m) => { rich(m, opts); };
const answers = (action, status, error) => (m) => { rich(m); const h = m.handle; m.handle = (b) => (b.action === action ? [status, { error }] : h(b)); };
const fails = (action) => answers(action, 500, "Something went wrong on the server.");

const st = (name, tab, here, more) => ({ name, hash: "#/" + name.split("-")[0], tab: tab === null ? null : "#/" + (tab || name.split("-")[0]), here, prep: full(), kind: "page", ...more });
const over = (name, tab, here, scope, act, more) => st(name, tab, here, { kind: "panel", scope, act, ...more });
const STATES = [
  // the month
  st("month", 0, "#kpi", { tables: 3 }),
  st("month-usd", 0, "#kpi", { local: { perf_currency: "usd" } }),
  st("month-viewer", 0, "#kpi", { pass: "viewer" }),
  st("month-neg", 0, "#kpi", { prep: full({ neg: true }) }),
  st("month-empty", 0, "#tickets-none", { act: month("2031-03") }),
  st("month-error", 0, "#month-err", { prep: fails("month"), errs: true }),
  over("month-ticket", 0, "#tk-form", "#tk-dialog", steps(wait(".tk-correct"), click(".tk-correct"), wait("#tk-form"))),
  over("month-unsaved", 0, ".kit-dlg", ".kit-dlg", steps(wait(".tk-correct"), click(".tk-correct"), fill("#tk-note", "Zz why"), click("#tk-dialog-close"), wait(".kit-dlg"))),
  // the year
  st("year", 0, "#yr-months", { tables: 1 }),
  st("year-neg", 0, "#yr-months", { prep: full({ neg: true }) }),
  st("year-prev", 0, "#yr-months", { act: steps(wait("#year-select"), (page) => page.selectOption("#year-select", "2030"), wait("#yr-months")) }),
  st("year-usd", 0, "#yr-months", { local: { perf_currency: "usd" } }),
  st("year-error", 0, "#doc-err", { prep: fails("year"), errs: true }),
  // the brands
  st("brands", 0, "#br-table", { tables: 2 }),
  st("brands-year", 0, "#br-table", { act: steps(wait('[data-mode="year"]'), click('[data-mode="year"]'), wait("#br-table")) }),
  st("brands-neg", 0, "#br-table", { prep: full({ neg: true }) }),
  st("brands-empty", 0, "#br-none", { act: steps(month("2031-03"), wait("#br-none")) }),
  st("brands-error", 0, "#doc-err", { prep: fails("brands"), errs: true }),
  // the incentive
  st("incentive", 0, "#inc-sellers", { tables: 2 }),
  st("incentive-usd", 0, "#inc-sellers", { local: { perf_currency: "usd" } }),
  st("incentive-viewer", 0, "#inc-sellers", { pass: "viewer" }),
  st("incentive-none", 0, "#inc-none", { act: month("2031-03") }),
  st("incentive-err", 0, ".inc-err:not([hidden])", { act: steps(wait(".inc-count"), fill(".inc-count", "x"), click(".inc-save"), wait(".inc-err:not([hidden])")) }),
  over("incentive-confirm", 0, ".kit-confirm", ".kit-dlg", steps(wait(".inc-count"), fill(".inc-count", "2"), fill(".inc-paid", "5 000 000"), click(".inc-save"), wait(".kit-confirm"))),
  // the inputs
  st("inputs", 0, "#in-split", { act: inOctober }),
  st("inputs-next", 0, "#inputs-form", { act: steps(month("2031-11", "#in-month-select"), wait("#inputs-form")) }),
  st("inputs-viewer", 0, "#inputs-values", { pass: "viewer", act: inOctober }),
  st("inputs-off", 0, "#in-sum.off", { act: steps(inOctober, fill(".in-p-share", "40"), wait("#in-sum.off")) }),
  st("inputs-err", 0, "#in-err:not([hidden])", { act: steps(inOctober, fill("#in-visits", "five"), click("#in-save"), wait("#in-err:not([hidden])")) }),
  st("inputs-undo", 0, ".kit-undo", { act: steps(inOctober, click(".in-p-remove"), wait(".kit-undo")) }),
  over("inputs-confirm", 0, ".kit-confirm", ".kit-dlg", steps(inOctober, fill("#in-plan", "1400000000"), click("#in-save"), wait(".kit-confirm"))),
  st("inputs-legacy", 0, "#in-convert", { prep: (m) => m.seedLegacy("2031-10"), act: steps(month("2031-10", "#in-month-select"), wait("#in-convert")) }),
  // the managers' cards
  st("managers", 0, ".mgr-card", { tables: 1 }),
  st("managers-past", 0, "#mgr-card-21", { act: steps(wait("#mgr-month-prev"), click("#mgr-month-prev"), wait("#mgr-card-21")) }),
  st("managers-empty", 0, "#mgr-empty", { act: steps(wait("#mgr-month-select"), (page) => page.selectOption("#mgr-month-select", "2031-08"), wait("#mgr-empty")) }),
  st("managers-edit", 0, "#mgr-form", { act: steps(wait("#mgr-edit-31"), click("#mgr-edit-31"), wait("#mgr-form")) }),
  over("managers-delete", 0, ".kit-confirm", ".kit-dlg", steps(wait("#mgr-delete-31"), click("#mgr-delete-31"), wait(".kit-confirm"))),
  // one person's own page
  st("my", 0, "#my-name"),
  st("my-as", 0, "#my-preview", { act: steps(wait("#my-as"), (page) => page.selectOption("#my-as", { index: 2 }), wait("#my-preview")) }),
  st("my-seller", 0, "#my-togo", { pass: "ann" }),
  st("my-reached", 0, "#my-togo", { pass: "ann", prep: full({ reached: true }) }),
  st("my-noelig", 0, "#my-noelig", { pass: "ann", prep: full({ noelig: true }) }),
  // whose sale it is
  st("rules", "inputs", "#ws-basis-list li"),
  st("rules-form", "inputs", "#ws-err:not([hidden])", { act: steps(wait("#ws-kind"), (page) => page.selectOption("#ws-kind", "seller"), wait("#ws-person"), click("#ws-add"), wait("#ws-err:not([hidden])")) }),
  st("rules-viewer", "inputs", "#ws-readonly", { pass: "viewer" }),
  over("rules-remove", "inputs", ".kit-confirm", ".kit-dlg", steps(wait(".ws-remove"), click(".ws-remove"), wait(".kit-confirm"))),
  // the menu
  st("menu", "month", "#kpi", { hash: "#/month", kind: "menu", scope: "#kit-menu", act: menuOpen }),
  st("menu-managers", "managers", ".mgr-card", { hash: "#/managers", kind: "menu", scope: "#kit-menu", act: menuOpen }),
];
const state = (name) => { const s = STATES.find((x) => x.name === name); if (!s) throw new Error("qa/states.js has no state " + name); return s; };

module.exports = STATES;
module.exports.state = state;

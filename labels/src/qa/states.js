// The screens of the page with the steps that lead to them, on invented data, in the shape of a state of qa/lib/v4tools.cjs
// ({ name, hash, tab, here, kind, scope?, prep?, act?, errs? }): its open(browser, { tool: "labels", state, lang, w, h })
// takes one of these as it is, and state(name) here gives one by its name. qa/list.js opens each of them.
// here: what only this state draws (all of them). tab: null, the page has one screen and no tabs. prep: a change to the
// stand-in first. kind: "page", or "menu" with its scope for the menu. errs: the stand-in answers 500 on purpose.
"use strict";

// ---- steps
const wait = (sel) => (page) => page.waitForSelector(sel);
const click = (sel) => (page) => page.evaluate((s) => { const n = document.querySelector(s); if (!n) throw new Error("no " + s + " to click"); n.click(); }, sel);
const fill = (sel, text) => (page) => page.fill(sel, text);
const steps = (...fns) => async (page, m) => { for (const f of fns) await f(page, m); };
const still = (page) => page.waitForFunction(() => !S.loading && !qTimer);
const show = (which, sel) => steps(wait("#which"), click(`#which [data-which="${which}"]`), wait(sel), still);

const ROW = "#pieces tbody tr[data-id]";
const st = (name, here, more) => ({ name, hash: "", tab: null, here: [].concat(here), kind: "page", ...more });
const STATES = [
  st("list", [ROW, "#pieces .tag.line"]),                                                   // "No tag yet": what the page opens on
  st("list-all", [ROW, "#pieces .tag.done"], { act: show("all", "#pieces .tag.done") }),            // all in store: every state of a piece and of a tag
  st("list-price-changed", [ROW, "#pieces .tag.act"], { act: show("price_changed", "#pieces .tag.act") }),
  st("list-empty", "#list-empty", { act: steps(wait("#q"), fill("#q", "zzzz"), wait("#list-empty"), still) }),
  st("list-many", [ROW, "#list-cap"], { prep: (m) => { m.upTo(612); } }),                   // more than the 500 a list takes
  st("list-error", "#list-err", { prep: (m) => { m.failNext = "list"; }, errs: true }),
  { name: "menu", hash: "", tab: null, here: [ROW], kind: "menu", scope: "#kit-menu", act: steps(wait(".kit-burger"), click(".kit-burger"), wait("#kit-menu .kit-shell-panel")) },
];
const state = (name) => { const s = STATES.find((x) => x.name === name); if (!s) throw new Error("qa/states.js has no state " + name); return s; };

module.exports = STATES;
module.exports.state = state;

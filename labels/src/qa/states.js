// The screens of the page with the steps that lead to them, on invented data, in the shape of a state of qa/lib/v4tools.cjs
// ({ name, hash, tab, here, kind, scope?, prep?, act?, errs? }): its open(browser, { tool: "labels", state, lang, w, h })
// takes one of these as it is, and state(name) here gives one by its name. qa/list.js opens the screens of the list,
// qa/printing.js what opens over them.
// here: what only this state draws (all of them). tab: null, the page has one screen and no tabs. prep: a change to the
// stand-in first. kind: "page"; "menu" with its scope for the menu; "panel" with its scope for what lies over the page: the
// preview of the tags (#print-view) and the question after a print (the kit's dialog). errs: the stand-in answers 500 on purpose.
"use strict";

const ROW = "#pieces tbody tr[data-id]";

// ---- steps
const wait = (sel) => (page) => page.waitForSelector(sel);
const click = (sel) => (page) => page.evaluate((s) => { const n = document.querySelector(s); if (!n) throw new Error("no " + s + " to click"); n.click(); }, sel);
const fill = (sel, text) => (page) => page.fill(sel, text);
const steps = (...fns) => async (page, m) => { for (const f of fns) await f(page, m); };
const still = (page) => page.waitForFunction(() => !S.loading && !qTimer);
const show = (which, sel) => steps(wait("#which"), click(`#which [data-which="${which}"]`), wait(sel), still);
// the first n pieces of the list ticked, and their tags in the preview (the page reads its list again before it draws them)
const tick = (n) => async (page) => { for (let i = 1; i <= n; i++) await click(`${ROW}:nth-child(${i}) .c-pick input`)(page); };
const preview = (n) => steps(wait(ROW), still, tick(n), click("#to-print"), wait("#print-view .lbl-tag"));
const dumbbell = steps(wait("#layout"), click('#layout [data-layout="dumbbell_56x13"]'));
// Print, with a stand-in for the browser's print window that closes at once: the question is there. A button of the question
// that records takes no press in its first 300 ms.
const printed = steps(preview(3), (page) => page.evaluate(() => { window.print = () => window.dispatchEvent(new Event("afterprint")); }), click("#print-go"), wait("#ask-printed"));
const pause = (page) => page.waitForTimeout(350);

const st = (name, here, more) => ({ name, hash: "", tab: null, here: [].concat(here), kind: "page", ...more });
const over = (name, here, scope, act, more) => ({ name, hash: "", tab: null, here: [].concat(here), kind: "panel", scope, act, ...more });
const STATES = [
  st("list", [ROW, "#pieces .tag.line"]),                                                   // "No tag yet": what the page opens on
  st("list-all", [ROW, "#pieces .tag.done"], { act: show("all", "#pieces .tag.done") }),            // all in store: every state of a piece and of a tag
  st("list-price-changed", [ROW, "#pieces .tag.act"], { act: show("price_changed", "#pieces .tag.act") }),
  st("list-empty", "#list-empty", { act: steps(wait("#q"), fill("#q", "zzzz"), wait("#list-empty"), still) }),
  st("list-many", [ROW, "#list-cap"], { prep: (m) => { m.upTo(612); } }),                   // more than the 500 a list takes
  st("list-error", "#list-err", { prep: (m) => { m.failNext = "list"; }, errs: true }),
  { name: "menu", hash: "", tab: null, here: [ROW], kind: "menu", scope: "#kit-menu", act: steps(wait(".kit-burger"), click(".kit-burger"), wait("#kit-menu .kit-shell-panel")) },
  // the preview: three tags of 58 x 31 mm; three dumbbells; nine dumbbells, two of them with a note (no price, a material without a word)
  over("preview-58", "#print-view .lbl-tag.tag_58x31", "#print-view", preview(3)),
  over("preview-dumbbell", "#print-view .lbl-tag.dumbbell_56x13", "#print-view", steps(dumbbell, preview(3))),
  over("preview-notes", "#print-notes li", "#print-view", steps(dumbbell, preview(9))),
  // after the print window: the question; the batch, to tick what printed; a record that failed
  over("ask-printed", "#ask-printed", ".kit-dlg", printed),
  over("ask-some", "#ask-some", ".kit-dlg", steps(printed, click(".kit-dlg-actions .btn:nth-child(2)"), wait("#ask-some"))),
  over("record-failed", "#record-err", ".kit-dlg", steps(printed, pause, click(".kit-dlg-actions .btn.primary"), wait("#record-err")), { prep: (m) => { m.failNext = "record"; }, errs: true }),
];
const state = (name) => { const s = STATES.find((x) => x.name === name); if (!s) throw new Error("qa/states.js has no state " + name); return s; };

module.exports = STATES;
module.exports.state = state;

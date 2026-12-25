// The screens of the page with the steps that lead to them, on invented data, in the shape of a state of qa/lib/v4tools.cjs
// ({ name, hash, tab, here, pass?, prep, act }): its open(browser, { tool: "access", state, lang, w, h }) takes one of these as
// it is, and state(name) here gives one by its name. qa/looks.js runs through them (node qa/test.js looks).
// here: what only this state draws (all of them). tab: the address of the marked tab. prep: a change to the stand-in first.
// kind: "panel" with its scope for a box over the page. errs: the stand-in answers 500, or nothing, on purpose; refuses: 409.
// rich(m) fills the stand-in up: sixty people, long names, every kind of passcode.
"use strict";

// ---- steps
const wait = (sel) => (page) => page.waitForSelector(sel);
const click = (sel) => async (page) => { await page.waitForSelector(sel); await page.evaluate((s) => document.querySelector(s).click(), sel); };
const fill = (sel, text) => async (page) => { await page.waitForSelector(sel); await page.fill(sel, text); };
const steps = (...fns) => async (page, m) => { for (const f of fns) await f(page, m); };
// yes to the question; its button takes no tap for the first moment
const yes = async (page) => { await page.waitForSelector(".kit-confirm [data-kit-ok]"); await page.waitForTimeout(350); await page.click(".kit-confirm [data-kit-ok]"); };

// ---- the stand-in's people by number (qa/mock.js)
const id = (n) => "00000000-0000-4000-8000-" + String(n).padStart(12, "0");
const TESSA = 1, LENA = 2, RITA = 3, NINA = 4, PETER = 5, GARY = 6, QA = 7;
const of = (m, n) => m.people.find((p) => p.person_id === id(n));

// ---- the fuller data
const LONG = "Zz Александра-Виктория Константинопольская-Задунайская Старшая", WORD = "ZzОченьДлинноеИмяБезЕдиногоПробелаДляПроверкиШирины";
const ROLES = ["Sales Rep", "Head of Sales and Client Relations, Boutique and Private Appointments", "Старший консультант", "Accountant", ""];
function rich(m) {
  const token = m.signIn("demo").token;
  for (let i = 0; i < 53; i++) {
    m.handle({ action: "save_person", token, person: { name: i === 4 ? LONG : i === 9 ? WORD : "Zz Person " + String(i + 1).padStart(2, "0") } });
    const p = m.people[m.people.length - 1];
    Object.assign(p, { role: ROLES[i % 5] || null, rep: i % 3 ? null : "Zz P. " + (i + 1), sells: i % 3 === 0, active: i % 6 !== 5, last_login: i % 4 ? "2031-02-1" + (i % 9) + "T08:00:00Z" : null, passcode: ["viewable", "earlier", "none"][i % 11 === 10 ? 2 : i % 2] });
    m.RIGHTS.forEach((k, n) => { p.rights[k] = k !== "can_manage_access" && (n * 7 + i) % 5 < 2; });
  }
  Object.assign(of(m, NINA), { role: ROLES[1], rep: LONG.slice(0, 40) });
  m.calls.length = 0;
}
// somebody else, who may manage access too, changes the same person
const theirs = (person) => async (page, m) => { m.handle({ action: "save_person", token: m.signIn("nolog").token, person }); };
const noCode = (m) => { Object.assign(of(m, GARY), { passcode: "none", passcode_set_at: null }); };
const adminCode = (m) => { Object.assign(of(m, PETER), { passcode: "viewable", passcode_set_at: "2031-03-02T09:00:00Z" }); };
const noAnswer = (m) => { m.lost.save_person = "drop"; m.lost.snapshot = "drop"; };
const browsers = (m) => { Object.assign(m.devices[2], { created_by: "Zz Lena Lead", people: ["Zz Lena Lead", "Zz Rita Rep"] }); };

const people = (name, n, here, more) => ({ name, hash: "#/people" + (n ? "/" + (typeof n === "number" ? id(n) : n) : ""), tab: "#/people", here: [].concat(here), kind: "page", ...more });
const over = (name, n, here, scope, act, more) => people(name, n, here, { kind: "panel", scope, act, ...more });
const STATES = [
  people("people", 0, ["#who-list", "#one-none"]),
  people("people-full", 0, ["#who-list", "#one-none"], { prep: rich }),
  people("people-search-none", 0, "#people-none", { act: steps(fill("#who-q", "zzzz"), wait("#people-none")), from: 720 }),
  people("person", RITA, ["#person-panel", "#pass-show", "#panel-switch"]),
  people("person-long", NINA, ["#person-panel", "#panel-switch"], { prep: rich }),
  people("person-long-name", 12, ["#person-panel"], { prep: rich }),
  people("person-me", TESSA, "#person-panel"),
  people("person-off", GARY, ["#person-panel", "#panel-handover"]),
  people("person-no-code", GARY, ["#person-panel", "#switch-first"], { prep: noCode }),
  people("person-test", QA, "#person-panel"),
  people("person-admin", PETER, "#person-panel", { prep: adminCode }),
  people("person-no-rights", NINA, ["#person-panel", "#no-rights"], { prep: (m) => { const p = of(m, NINA); for (const k of m.RIGHTS) p.rights[k] = false; } }),
  people("person-typed", RITA, "#panel-cancel", { act: fill("#p-role", "Zz Senior Sales Rep") }),
  people("person-saving", RITA, "#p-role:disabled", { prep: (m) => { m.delay.save_person = 6000; }, act: steps(fill("#p-role", "Zz Senior Sales Rep"), click("#panel-save"), wait("#p-role:disabled")) }),
  people("person-not-known", RITA, "#person-form #panel-unsure", { errs: true, act: steps(fill("#p-role", "Zz Senior Sales Rep"), async (page, m) => { noAnswer(m); }, click("#panel-save"), wait("#panel-unsure")) }),
  people("person-switch-not-known", RITA, "#switch-box #panel-unsure", { errs: true, act: steps(click("#panel-switch"), wait(".kit-choice-sel"), (page) => page.selectOption(".kit-choice-sel", "none"), async (page, m) => { m.lost.switch_off = "drop"; m.lost.snapshot = "drop"; }, yes, wait("#panel-unsure")) }),
  people("person-refused", NINA, "#panel-err", { refuses: true, act: steps(fill("#p-rep", "Zz Rita R."), click("#panel-save"), wait("#panel-err:not([hidden])")) }),
  people("person-clash", RITA, "#panel-clash", { refuses: true, act: steps(fill("#p-role", "Zz Senior Sales Rep"), theirs({ person_id: id(RITA), role: "Zz Private Appointments" }), click("#panel-save"), wait("#panel-clash")) }),
  people("code-shown", RITA, ["#pass-out", "#pass-hides"], { act: steps(click("#pass-show"), wait("#pass-out")) }),
  people("add", "new", "#p-name"),
  people("add-error", "new", '#p-name[aria-invalid="true"]', { act: steps(wait("#p-name"), click("#panel-save"), wait('#p-name[aria-invalid="true"]')) }),
  over("add-done", "new", ["#code-dialog", "#code-rights"], "#code-dialog .modal", steps(fill("#p-name", "Zz Omar Fresh"), click("#panel-save"), wait("#code-dialog"))),
  over("code-new", RITA, "#code-dialog", "#code-dialog .modal", steps(click("#pass-new"), yes, wait("#code-dialog"))),
  over("code-own", TESSA, '#code-dialog[data-own="1"]', "#code-dialog .modal", steps(click("#pass-new"), yes, wait("#code-dialog"))),
  over("ask-code", RITA, ".kit-confirm", ".kit-confirm", steps(click("#pass-new"), wait(".kit-confirm"))),
  over("ask-off", LENA, ".kit-confirm", ".kit-confirm", steps(click("#panel-switch"), wait(".kit-confirm")), { prep: browsers }),
  over("ask-on", GARY, ".kit-confirm", ".kit-confirm", steps(click("#panel-switch"), wait(".kit-confirm"))),
  over("ask-leave", RITA, ".kit-confirm", ".kit-confirm", steps(fill("#p-role", "Zz Senior"), click("#panel-close"), wait(".kit-confirm"))),
];
const state = (name) => { const s = STATES.find((x) => x.name === name); if (!s) throw new Error("no state " + name); return s; };
module.exports = { STATES, state, rich, id };

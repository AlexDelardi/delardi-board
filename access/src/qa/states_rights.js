// The states of Rights and its history, on invented data, in the shape of a state of qa/lib/v4tools.cjs (as in tasks/src/qa/states.js):
// its open(browser, { tool: "access", state, lang, w, h }) takes one of these as it is. Used by qa/rights.js and qa/history.js.
//   node qa/states_rights.js <folder> [states] [widths] [languages]        pictures; FULL=1: the whole page
"use strict";
const wait = (sel) => (page) => page.waitForSelector(sel);
const click = (sel) => (page) => page.evaluate((s) => { const n = document.querySelector(s); if (!n) throw new Error("no " + s + " to click"); n.click(); }, sel);
const steps = (...fns) => async (page, m) => { for (const f of fns) await f(page, m); };
const has = (key) => steps(wait("#who-right"), (page) => page.selectOption("#who-right", key), wait("#who-has-n"));

const LONG = "Zz Александра-Екатерина Константинопольская-Преображенская", ROLE = "Zz Заместитель директора по розничным продажам и обслуживанию особых клиентов";
const of = (m, name) => m.people.find((p) => p.name === name);
// 60 people, long names and roles, every kind of line in the history, and more of them than one reading brings
function rich(m) {
  const base = of(m, "Zz Rita Rep"), acts = [["right", "can_void_sales", "false", "true"], ["right", "can_refund_sales", "true", "false"], ["profile", "role", null, ROLE], ["profile", "sells", "false", "true"], ["active", "active", "true", "false"], ["passcode"], ["passcode_view"], ["add", "role", null, "Zz Seller"], ["right", "can_view_cost", "true", "false"]];
  for (let i = 0; m.people.length < 60; i++) m.people.push(JSON.parse(JSON.stringify({ ...base, person_id: "00000000-0000-4000-8000-" + String(500 + i).padStart(12, "0"), name: i ? "Zz Person " + String(i).padStart(2, "0") : LONG, role: i % 7 ? "Sales Rep" : ROLE, active: i % 5 !== 3 })));
  for (let i = 0; i < 420; i++) {
    const p = m.people[[1, 2, 7, 3, 2][i % 5]], [action, field, o, n] = acts[i % acts.length];
    m.history.unshift({ log_id: 100 + i, at: new Date(Date.UTC(2031, 1, 4, 6) + i * 5400e3).toISOString(), actor: i % 3 ? "Zz Tessa Boss" : LONG, person_id: p.person_id, person: p.name, action, field: field || null, old_value: o === undefined ? null : o, new_value: n === undefined ? null : n });
  }
}
const give = (name, keys, on = true) => (m) => { for (const k of keys) of(m, name).rights[k] = on; };
const at = (name) => (m) => "#/rights/" + of(m, name).person_id;
const all = (...fns) => (m) => fns.forEach((f) => f(m));
const lose = (page) => page.evaluate(() => { const f = window.fetch; window.fetch = (...a) => { const b = JSON.parse(a[1].body); return b.action === "set_right" || (b.action === "snapshot" && window.__lost) ? (window.__lost = true, Promise.reject(new TypeError("lost"))) : f(...a); }; });
const st = (name, here, more) => Object.assign({ name, here: [].concat(here), tab: "#/rights", hash: "#/rights", frames: 3 }, more);
const STATES = [
  st("rights-nobody", "#one-none"),
  st("rights-lead", "#rights-host", { hash: at("Zz Lena Lead"), prep: give("Zz Lena Lead", ["can_edit_stock", "can_view_performance", "can_edit_performance"]) }),
  st("rights-own", "#rights-host .locked", { hash: at("Zz Tessa Boss") }),
  st("rights-off", "#rights-off", { hash: at("Zz Gone Gary"), prep: give("Zz Gone Gary", ["can_view_crm", "can_post_sales", "can_view_catalogue"]) }),
  st("rights-rich", "#rights-host", { hash: at(LONG), prep: all(rich, (m) => give(LONG, ["can_post_sales"])(m)) }),
  st("rights-paper", "#rights-off", { hash: at(LONG), prep: (m) => { const p = of(m, "Zz Gone Gary"); Object.assign(p, { name: LONG, role: ROLE }); p.rights.can_post_sales = p.rights.can_view_crm = true; } }),
  st("rights-unsure", ".unsure", { hash: at("Zz Peter Peek"), prep: give("Zz Peter Peek", ["can_edit_performance"]), act: steps(wait("#rights-host"), lose, click('[data-right="can_view_performance"]'), wait(".kit-confirm"), (page) => page.waitForTimeout(350), click(".kit-confirm [data-kit-ok]"), wait(".unsure .again")) }),
  st("rights-ask", ".kit-confirm", { hash: at("Zz Lena Lead"), prep: give("Zz Lena Lead", ["can_edit_stock"]), act: steps(wait("#rights-host"), click('[data-right="can_manage_stock"]'), wait(".kit-confirm")) }),
  st("rights-who", "#who-has-n", { hash: at("Zz Lena Lead"), prep: all(rich, give("Zz Gone Gary", ["can_manage_stock"])), act: has("can_manage_stock") }),
  st("rights-who-none", "#who-has-n", { prep: (m) => { for (const p of m.people) p.rights.can_import_crm = false; }, act: has("can_import_crm") }),
  st("history-all", "#history-older", { prep: rich }),
  st("history-one", "#history .h-line", { hash: at("Zz Rita Rep"), prep: rich, act: steps(wait("#history"), (page) => page.evaluate(() => document.querySelector("#rights-history").scrollIntoView())) }),
];
module.exports = STATES;
module.exports.state = (name) => STATES.find((s) => s.name === name) || (() => { throw new Error("qa/states_rights.js has no state " + name); })();
Object.assign(module.exports, { rich, LONG, ROLE });

if (require.main === module) (async () => {
  const T = require("../../../qa/lib/v4tools.cjs"), { chromium } = require("playwright"), fs = require("fs"), path = require("path");
  const [dir, names, widths, langs] = process.argv.slice(2), pick = (s, list) => (!s || s === "all" ? list : s.split(","));
  if (!dir) { console.error("node qa/states_rights.js <folder> [states] [widths] [languages]"); process.exit(2); }
  fs.mkdirSync(dir, { recursive: true });
  const browser = await chromium.launch();
  let bad = 0;
  for (const name of pick(names, STATES.map((s) => s.name))) for (const lang of pick(langs, ["en", "ru"])) for (const w of pick(widths, ["390", "820", "1280"]).map(Number)) {
    const state = module.exports.state(name), o = await T.open(browser, { tool: "access", state, lang, w, h: w < 600 ? 844 : w < 1000 ? 1180 : 800 });
    const wide = await o.page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
    if (o.errors.length || wide > 0) { bad++; console.log([name, w, lang].join("-") + ": " + o.errors.join(" | ") + (wide > 0 ? " " + wide + " px too wide" : "")); }
    await o.page.screenshot({ path: path.join(dir, [name, w, lang].join("-") + ".png"), fullPage: !!process.env.FULL });
    await o.close();
  }
  await browser.close();
  process.exit(bad ? 1 : 0);
})();
